-- Hatsa!, migratie 0012: een coach mag meelezen met een eigen sleutel.
-- Voegt alleen dingen toe; bestaande gegevens blijven zoals ze zijn.
begin;

do $$ begin
  if to_regclass('private.push_done') is null then raise exception 'Draai eerst migratie 0011, daarna deze.'; end if;
end $$;

-- Hooguit één sleutel per persoon. De sleutel zelf staat hier niet, alleen een afdruk om hem te herkennen.
create table private.coach_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  key_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table private.coach_keys enable row level security;

-- Een nieuwe sleutel maakt de vorige ongeldig. Dit is de enige keer dat hij te zien is.
create function public.coach_key_new() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k text := 'hatsa_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_member() then raise insufficient_privilege; end if;
  insert into private.coach_keys (user_id, key_hash) values (auth.uid(), sha256(convert_to(k, 'UTF8')))
    on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null;
  return k;
end $$;

create function public.coach_key_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('created_at', created_at, 'last_used_at', last_used_at) from private.coach_keys where user_id = auth.uid()
$$;

create function public.coach_key_off() returns void
language sql volatile security definer set search_path = '' as $$
  delete from private.coach_keys where user_id = auth.uid()
$$;

-- Alleen lezen, en alleen wat hieronder staat: nooit iets van de ander, foto's, reacties, route of het vinkje ongesteld.
-- Een onbekende sleutel geeft null.
create function public.coach_read(p_key text, p_from date, p_to date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid; t0 timestamptz; t1 timestamptz;
begin
  update private.coach_keys set last_used_at = now() where key_hash = sha256(convert_to(coalesce(p_key, ''), 'UTF8')) returning user_id into me;
  if me is null then return null; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then raise exception 'Kies een periode van hooguit een jaar.' using errcode = '22023'; end if;
  t0 := p_from::timestamp at time zone 'Europe/Amsterdam'; t1 := (p_to + 1)::timestamp at time zone 'Europe/Amsterdam';
  return jsonb_build_object(
    'workouts', coalesce((select jsonb_agg(jsonb_build_object(
        'title', w.title, 'notes', w.notes, 'started_at', w.started_at, 'ended_at', w.ended_at,
        'exercises', coalesce((select jsonb_agg(jsonb_build_object(
            'name', e.name, 'muscle_group', e.muscle_group, 'kind', e.kind, 'per_dumbbell', e.per_dumbbell, 'skipped', x.skipped,
            'sets', coalesce((select jsonb_agg(jsonb_build_object(
                'weight_kg', s.weight_kg, 'reps', s.reps, 'duration_s', s.duration_s, 'level', s.level,
                'floors', s.floors, 'speed_kmh', s.speed_kmh, 'incline_pct', s.incline_pct) order by s.position, s.id)
              from public.workout_sets s where s.workout_exercise_id = x.id and s.deleted_at is null), '[]')) order by x.position, x.id)
          from public.workout_exercises x join public.exercises e on e.id = x.exercise_id
          where x.workout_id = w.id and x.deleted_at is null), '[]')) order by w.started_at)
      from public.workouts w
      where w.user_id = me and w.deleted_at is null and w.ended_at is not null and w.started_at >= t0 and w.started_at < t1), '[]'),
    'activities', coalesce((select jsonb_agg(jsonb_build_object(
        'sport', a.sport, 'started_at', a.started_at, 'duration_s', a.duration_s, 'distance_m', a.distance_m,
        'elevation_m', a.elevation_m, 'avg_hr', a.avg_hr, 'max_hr', a.max_hr, 'splits', a.splits) order by a.started_at)
      from public.external_activities a
      where a.user_id = me and a.deleted_at is null and a.started_at >= t0 and a.started_at < t1), '[]'));
end $$;

revoke all on function public.coach_key_new(), public.coach_key_status(), public.coach_key_off(), public.coach_read(text, date, date) from public, anon, authenticated;
grant execute on function public.coach_key_new(), public.coach_key_status(), public.coach_key_off() to authenticated;
-- De coach heeft geen login; zonder geldige sleutel komt er niets uit
grant execute on function public.coach_read(text, date, date) to anon;

commit;
