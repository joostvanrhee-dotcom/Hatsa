-- Hatsa!, migratie 0010: berichten, herinneringen en de zondagmelding ook volledig in het scherm Meldingen.
-- Voegt alleen dingen toe; bestaande gegevens blijven zoals ze zijn.
begin;

do $$ begin
  if to_regclass('private.push_weeks') is null then raise exception 'Draai eerst migratie 0009, daarna deze.'; end if;
end $$;

-- Alleen de server schrijft hier; ieder leest alleen de eigen berichten.
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  body text not null default '' check (char_length(body) <= 1000),
  path text not null check (path like '/%'),
  created_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);
create index notices_server_updated on public.notices (server_updated_at, id);
create trigger stamp before insert or update on public.notices
  for each row execute function public.stamp_server_time();
revoke all on public.notices from public, anon, authenticated;
grant select on public.notices to authenticated;
grant all on public.notices to service_role;
alter table public.notices enable row level security;
create policy lezen on public.notices for select to authenticated using (user_id = (select auth.uid()));

alter table private.push_queue add column notice_id uuid references public.notices (id) on delete cascade;
alter table private.push_queue drop constraint push_queue_kind_check;
alter table private.push_queue add constraint push_queue_kind_check check (kind in ('comment', 'remind', 'test', 'week', 'message'));

create function private.push_data(p_kind text, p_comment uuid, p_days integer, p_notice uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p_notice is null then private.push_message(p_kind, p_comment, p_days)
    else (select jsonb_build_object('title', title, 'body', left(body, 500), 'path', path, 'tag', id) from public.notices where id = p_notice) end;
$$;

-- Zet een bericht bij iedereen in Meldingen, en op elke telefoon waar meldingen aan staan.
create function private.notice_all(p_kind text, p_title text, p_body text, p_path text, p_push boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  with n as (insert into public.notices (user_id, title, body, path) select id, p_title, p_body, p_path from public.profiles returning id, user_id)
  insert into private.push_queue (device_id, kind, notice_id) select d.id, p_kind, n.id from n join private.push_devices d on d.user_id = n.user_id where p_push;
end $$;

create or replace function private.push_remind(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare s private.push_settings; here timestamp := p_now at time zone 'Europe/Amsterdam'; today date := here::date; last date; n uuid;
begin
  for s in select * from private.push_settings x where x.remind and x.hour = extract(hour from here)
      and x.reminded_on is distinct from today and exists (select 1 from private.push_devices d where d.user_id = x.user_id) for update skip locked loop
    select max((t.at at time zone 'Europe/Amsterdam')::date) into last from (
      select w.started_at as at from public.workouts w where w.user_id = s.user_id and w.deleted_at is null and exists (
        select 1 from public.workout_exercises e join public.workout_sets v on v.workout_exercise_id = e.id
        where e.workout_id = w.id and e.deleted_at is null and v.deleted_at is null)
      union all
      select a.started_at from public.external_activities a where a.user_id = s.user_id and a.deleted_at is null and a.sport in ('running', 'cycling')) t;
    last := coalesce(last, s.since);
    -- Eerst genoeg dagen niets gedaan, en daarna pas weer na evenveel dagen
    continue when today - last < s.days or (s.reminded_on > last and today - s.reminded_on < s.days);
    insert into public.notices (user_id, title, body, path) values (s.user_id, format('Al %s dagen niet getraind', today - last), 'Tijd voor een training. Hatsa!', '/trainen') returning id into n;
    insert into private.push_queue (device_id, kind, notice_id) select d.id, 'remind', n from private.push_devices d where d.user_id = s.user_id;
    update private.push_settings set reminded_on = today where user_id = s.user_id;
  end loop;
end $$;

create or replace function private.push_week(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare here timestamp := p_now at time zone 'Europe/Amsterdam';
begin
  if extract(isodow from here) <> 7 or extract(hour from here) <> 22 then return; end if;
  insert into private.push_weeks (day) values (here::date) on conflict do nothing;
  if not found then return; end if;
  perform private.notice_all('week', 'NIEUWE WEEK, TOEV TOEV TOEV', 'DIE SCHIJVEN DOOR HET DAK HEEN', '/trainen');
end $$;

create or replace function private.push_send() returns void
language plpgsql security definer set search_path = '' as $$
declare ids bigint[]; devices uuid[]; messages jsonb; k private.push_key; r record; results jsonb; i integer; code integer;
begin
  delete from private.push_queue where tries >= 5 or created_at < now() - case when kind in ('comment', 'message') then interval '12 hours' else interval '2 hours' end;
  delete from private.push_queue where private.push_data(kind, comment_id, days, notice_id) is null;
  select array_agg(q.id order by q.id), array_agg(q.device_id order by q.id), jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth,
      'ttl', case when q.kind in ('comment', 'message') then 86400 else 7200 end, 'data', private.push_data(q.kind, q.comment_id, q.days, q.notice_id)) order by q.id)
    into ids, devices, messages
    from (select * from private.push_queue where send_after <= now() order by id limit 20 for update skip locked) q join private.push_devices d on d.id = q.device_id;
  if ids is null then return; end if;
  if not private.push_make_key() then return; end if;
  select * into k from private.push_key;
  r := private.push_http(jsonb_build_object('publicKey', k.public_key, 'privateKey', (select decrypted_secret from vault.decrypted_secrets where id = k.secret_id), 'messages', messages));
  begin
    if r.status = 200 then results := r.content::jsonb -> 'results'; end if;
  exception when invalid_text_representation then results := null;
  end;
  for i in 1 .. array_length(ids, 1) loop
    code := coalesce((results ->> (i - 1))::integer, 0);
    if code between 200 and 299 then delete from private.push_queue where id = ids[i];
    -- 404 en 410: deze telefoon wil geen meldingen meer
    elsif code in (404, 410) then delete from private.push_devices where id = devices[i];
    else update private.push_queue set tries = tries + 1, send_after = now() + interval '1 minute' * power(2, tries) where id = ids[i];
    end if;
  end loop;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;

commit;
