-- Hatsa!, migratie 0007: meldingen op de telefoon.
-- Een herinnering als je een paar dagen niets deed, en reacties van de ander.
-- Voegt alleen dingen toe; bestaande gegevens blijven zoals ze zijn.
begin;

-- ---------------------------------------------------------------- niet bereikbaar vanuit de app
-- Het adres van een telefoon: wie dat kent kan er niets mee zonder de sleutel uit de kluis.
create table private.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  tested_at timestamptz,
  created_at timestamptz not null default now()
);
create table private.push_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  remind boolean not null default true,
  days integer not null default 3 check (days between 1 and 30),
  hour integer not null default 18 check (hour between 0 and 23),
  comments boolean not null default true,
  since date not null default (now() at time zone 'Europe/Amsterdam')::date,
  reminded_on date
);
create table private.push_queue (
  id bigint generated always as identity primary key,
  device_id uuid not null references private.push_devices (id) on delete cascade,
  kind text not null check (kind in ('comment', 'remind', 'test')),
  comment_id uuid references public.comments (id) on delete cascade,
  days integer,
  tries integer not null default 0,
  send_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table private.push_key (
  one boolean primary key default true check (one),
  public_key text not null,
  secret_id uuid not null
);
alter table private.push_devices enable row level security;
alter table private.push_settings enable row level security;
alter table private.push_queue enable row level security;
alter table private.push_key enable row level security;

create function private.push_http(p_body jsonb, out status integer, out content text)
language plpgsql security definer set search_path = '' as $$
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '20000');
  select r.status, r.content into status, content from extensions.http((
    'POST', 'https://hatsa.pages.dev/api/push', array[]::extensions.http_header[], 'application/json', p_body::text)::extensions.http_request) r;
exception when others then
  -- geen details bewaren: daar zou de sleutel in kunnen staan
  status := 0; content := null;
end $$;

-- Maakt één keer een sleutel. De geheime helft gaat meteen de kluis in en is via de app niet op te vragen.
create function private.push_make_key() returns boolean
language plpgsql security definer set search_path = '' as $$
declare r record; j jsonb;
begin
  perform pg_advisory_xact_lock(727407);
  if exists (select 1 from private.push_key) then return true; end if;
  r := private.push_http('{"do":"keys"}');
  if r.status is distinct from 200 then return false; end if;
  j := r.content::jsonb;
  if j ->> 'publicKey' !~ '^[\w-]{87}$' or j ->> 'privateKey' !~ '^[\w-]{43}$' or j ->> 'publicKey' is null or j ->> 'privateKey' is null then return false; end if;
  insert into private.push_key (public_key, secret_id) values (j ->> 'publicKey', vault.create_secret(j ->> 'privateKey', 'hatsa-push'));
  return true;
exception when invalid_text_representation then return false;
end $$;

-- Zet herinneringen klaar. Zelfde regels als de streak: training met sets, hardlopen of fietsen.
create function private.push_remind(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare s private.push_settings; here timestamp := p_now at time zone 'Europe/Amsterdam'; today date := here::date; last date;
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
    insert into private.push_queue (device_id, kind, days) select d.id, 'remind', today - last from private.push_devices d where d.user_id = s.user_id;
    update private.push_settings set reminded_on = today where user_id = s.user_id;
  end loop;
end $$;

-- Wat er in de melding staat. null = niet meer nodig, bijvoorbeeld omdat de reactie verwijderd is.
create function private.push_message(p_kind text, p_comment uuid, p_days integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'test' then jsonb_build_object('title', 'Het werkt', 'body', 'Meldingen van Hatsa! komen op deze telefoon aan.', 'path', '/profiel', 'tag', 'test')
    when 'remind' then jsonb_build_object('title', case when p_days = 1 then 'Gisteren niet getraind' else format('Al %s dagen niet getraind', p_days) end, 'body', 'Tijd voor een training. Hatsa!', 'path', '/trainen', 'tag', 'herinnering')
    else (select jsonb_build_object(
        'title', format('%s reageerde bij %s', p.display_name, case when w.id is not null then coalesce(nullif(w.title, ''), 'Training')
          else case a.sport when 'running' then 'Hardlopen' when 'cycling' then 'Fietsen' when 'walking' then 'Wandelen' else 'je activiteit' end end),
        'body', left(c.body, 200), 'path', case when w.id is not null then '/sessie/' || w.id else '/activiteit/' || a.id end || '?reacties=1', 'tag', c.id)
      from public.comments c join public.profiles p on p.id = c.user_id
        left join public.workouts w on w.id = c.workout_id and w.deleted_at is null
        left join public.external_activities a on a.id = c.activity_id and a.deleted_at is null
      where c.id = p_comment and c.deleted_at is null and (w.id is not null or a.id is not null)) end;
$$;

-- Verstuurt wat klaarstaat. Mislukt het, dan nog een paar keer met steeds meer tijd ertussen.
create function private.push_send() returns void
language plpgsql security definer set search_path = '' as $$
declare ids bigint[]; devices uuid[]; messages jsonb; k private.push_key; r record; results jsonb; i integer; code integer;
begin
  delete from private.push_queue where tries >= 5 or created_at < now() - case when kind = 'comment' then interval '12 hours' else interval '2 hours' end;
  delete from private.push_queue where private.push_message(kind, comment_id, days) is null;
  select array_agg(q.id order by q.id), array_agg(q.device_id order by q.id), jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth,
      'ttl', case when q.kind = 'comment' then 86400 else 7200 end, 'data', private.push_message(q.kind, q.comment_id, q.days)) order by q.id)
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

create function private.push_tick() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_make_key();
  perform private.push_remind();
  perform private.push_send();
end $$;

-- Reactie geplaatst: klaarzetten voor de ander. Een probleem hier mag de reactie zelf nooit tegenhouden.
create function private.push_comment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into private.push_queue (device_id, kind, comment_id)
    select d.id, 'comment', new.id from private.push_devices d join private.push_settings s on s.user_id = d.user_id where s.comments and d.user_id <> new.user_id;
  return null;
exception when others then return null;
end $$;
create trigger melden after insert on public.comments for each row when (new.deleted_at is null) execute function private.push_comment();

-- ---------------------------------------------------------------- knoppen in de app
create function public.push_status(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('key', (select public_key from private.push_key),
      'on', exists (select 1 from private.push_devices where user_id = auth.uid() and endpoint = p_endpoint),
      'remind', coalesce(s.remind, true), 'days', coalesce(s.days, 3), 'hour', coalesce(s.hour, 18), 'comments', coalesce(s.comments, true))
    from (select 1) x left join private.push_settings s on s.user_id = auth.uid());
end $$;

create function public.push_on(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://(([a-z0-9-]+\.)*(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)|fcm\.googleapis\.com)/[!-~]+$'
    or p_p256dh is null or p_p256dh !~ '^[\w-]{87}$' or p_auth is null or p_auth !~ '^[\w-]{22}$' then raise check_violation; end if;
  -- Zelfde telefoon, ander account: dan horen de oude meldingen daar niet meer
  delete from private.push_devices where endpoint = p_endpoint and user_id <> me;
  insert into private.push_devices (user_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  insert into private.push_settings (user_id) values (me) on conflict do nothing;
  delete from private.push_devices where user_id = me and id not in (select id from private.push_devices where user_id = me order by (endpoint = p_endpoint) desc, created_at desc limit 5);
end $$;

create function public.push_set(p_remind boolean, p_days integer, p_hour integer, p_comments boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  insert into private.push_settings (user_id, remind, days, hour, comments) values (auth.uid(), p_remind, p_days, p_hour, p_comments)
    on conflict (user_id) do update set remind = excluded.remind, days = excluded.days, hour = excluded.hour, comments = excluded.comments;
end $$;

create function public.push_off(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from private.push_devices where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Proefmelding, hooguit één per halve minuut
create function public.push_test(p_endpoint text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare d uuid;
begin
  update private.push_devices set tested_at = now() where endpoint = p_endpoint and user_id = auth.uid()
    and (tested_at is null or tested_at < now() - interval '30 seconds') returning id into d;
  if d is null then return false; end if;
  insert into private.push_queue (device_id, kind) values (d, 'test');
  return true;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.push_status(text), public.push_on(text, text, text), public.push_set(boolean, integer, integer, boolean), public.push_off(text), public.push_test(text) from public, anon, authenticated;
grant execute on function public.push_status(text), public.push_on(text, text, text), public.push_set(boolean, integer, integer, boolean), public.push_off(text), public.push_test(text) to authenticated;

select cron.schedule('hatsa-meldingen', '* * * * *', 'select private.push_tick()');
-- De planner houdt van elke keer een regel bij; na een week mogen die weg
select cron.schedule('hatsa-opruimen', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

commit;
