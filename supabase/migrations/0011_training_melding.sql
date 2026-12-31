-- Hatsa!, migratie 0011: een melding als de ander een training heeft gedaan.
-- Voegt alleen dingen toe; bestaande gegevens blijven zoals ze zijn.
begin;

do $$ begin
  if to_regclass('public.notices') is null then raise exception 'Draai eerst migratie 0010, daarna deze.'; end if;
end $$;

alter table private.push_settings add column workouts boolean not null default true;

-- Wat al gemeld is, zodat een training nooit twee keer komt
create table private.push_done (id uuid primary key);
alter table private.push_done enable row level security;
-- Wat er al stond, wordt niet alsnog gemeld
insert into private.push_done (id) select id from public.workouts where ended_at is not null union all select id from public.external_activities;

-- Kijkt elke minuut wat er klaar is. Niet meteen bij het afronden: de sets komen soms iets later binnen dan de training.
create function private.push_workouts(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; p record; n uuid;
begin
  for r in
    select w.id, w.user_id, coalesce(nullif(btrim(w.title), ''), 'Training') as what, '/sessie/' || w.id as path, w.ended_at as at
      from public.workouts w
      -- Samen getraind of geïmporteerd: dan is er niets te melden
      where w.ended_at > p_now - interval '24 hours' and w.ended_at <= p_now + interval '10 minutes'
        and w.deleted_at is null and w.joint_id is null and w.import_batch is null
        and exists (select 1 from public.workout_exercises e join public.workout_sets v on v.workout_exercise_id = e.id
          where e.workout_id = w.id and e.deleted_at is null and v.deleted_at is null)
    union all
    -- Zelfde sporten als de streak
    select a.id, a.user_id, case a.sport when 'running' then 'Hardlopen' else 'Fietsen' end
        || case when a.distance_m >= 100 then ', ' || replace(to_char(a.distance_m / 1000, 'FM99990.00'), '.', ',') || ' km' else '' end,
        '/activiteit/' || a.id, a.started_at
      from public.external_activities a
      where a.started_at > p_now - interval '24 hours' and a.started_at <= p_now and a.deleted_at is null and a.sport in ('running', 'cycling')
    order by at
  loop
    insert into private.push_done (id) values (r.id) on conflict do nothing;
    continue when not found;
    for p in select o.id, m.display_name as who from public.profiles o join public.profiles m on m.id = r.user_id where o.id <> r.user_id loop
      insert into public.notices (user_id, title, body, path) values (p.id, left(p.who || ' heeft getraind', 100), r.what, r.path) returning id into n;
      insert into private.push_queue (device_id, kind, notice_id)
        select d.id, 'message', n from private.push_devices d join private.push_settings s on s.user_id = d.user_id where d.user_id = p.id and s.workouts;
    end loop;
  end loop;
end $$;

create or replace function private.push_tick() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_make_key();
  perform private.push_remind();
  perform private.push_week();
  perform private.push_workouts();
  perform private.push_send();
end $$;
revoke all on all functions in schema private from public, anon, authenticated;

create or replace function public.push_status(p_endpoint text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('key', (select public_key from private.push_key),
      'on', exists (select 1 from private.push_devices where user_id = auth.uid() and endpoint = p_endpoint),
      'remind', coalesce(s.remind, true), 'days', coalesce(s.days, 3), 'hour', coalesce(s.hour, 18), 'comments', coalesce(s.comments, true), 'workouts', coalesce(s.workouts, true))
    from (select 1) x left join private.push_settings s on s.user_id = auth.uid());
end $$;

-- Een telefoon met een oudere versie van de app stuurt p_workouts niet mee; dan blijft die keuze zoals hij was.
drop function public.push_set(boolean, integer, integer, boolean);
create function public.push_set(p_remind boolean, p_days integer, p_hour integer, p_comments boolean, p_workouts boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  insert into private.push_settings as s (user_id, remind, days, hour, comments, workouts) values (auth.uid(), p_remind, p_days, p_hour, p_comments, coalesce(p_workouts, true))
    on conflict (user_id) do update set remind = excluded.remind, days = excluded.days, hour = excluded.hour, comments = excluded.comments, workouts = coalesce(p_workouts, s.workouts);
end $$;
revoke all on function public.push_status(text), public.push_set(boolean, integer, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.push_status(text), public.push_set(boolean, integer, integer, boolean, boolean) to authenticated;

commit;
