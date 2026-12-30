-- Hatsa, migratie 0001: tabellen, beveiliging, startdata.
-- Draait in één transactie: bij een fout verandert er niets.
begin;

-- ---------------------------------------------------------------- tabellen
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  share_weight boolean not null default false,
  created_at timestamptz not null default now()
);

-- owner_id null = standaardoefening, voor iedereen gelijk
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  slug text unique,
  name text not null check (char_length(name) between 1 and 80),
  muscle_group text not null check (muscle_group in
    ('borst','rug','schouders','biceps','triceps','quadriceps','hamstrings','billen','kuiten','core','cardio','overig')),
  kind text not null check (kind in ('weight_reps','bodyweight_reps','duration','stairmaster','incline_walk')),
  per_dumbbell boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.templates (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  position integer not null default 0
);

-- Een gezamenlijke sessie op één telefoon: koppelt twee workouts
create table public.joint_sessions (
  id uuid primary key,
  created_by uuid not null references public.profiles (id) on delete restrict,
  partner_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  check (created_by <> partner_id)
);

-- id's komen van de telefoon, zodat opnieuw versturen nooit een dubbele geeft.
-- on delete restrict: een account met trainingen kan niet per ongeluk weg.
create table public.workouts (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete restrict,
  joint_id uuid references public.joint_sessions (id) on delete restrict,
  created_by uuid not null references public.profiles (id) on delete restrict,
  template_id uuid references public.templates (id) on delete set null,
  title text not null default '' check (char_length(title) <= 80),
  notes text not null default '' check (char_length(notes) <= 4000),
  started_at timestamptz not null,
  ended_at timestamptz check (ended_at >= started_at),
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (joint_id, user_id)
);
create index workouts_user_started on public.workouts (user_id, started_at desc);

create table public.workout_exercises (
  id uuid primary key,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  position integer not null default 0,
  skipped boolean not null default false,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_exercises_workout on public.workout_exercises (workout_id);
create index workout_exercises_exercise on public.workout_exercises (exercise_id);

-- Eén rij per set; bij cardio is één rij één blok.
create table public.workout_sets (
  id uuid primary key,
  workout_exercise_id uuid not null references public.workout_exercises (id) on delete cascade,
  position integer not null default 0,
  weight_kg numeric(6,2) check (weight_kg between 0 and 1000),
  reps integer check (reps between 0 and 1000),
  duration_s integer check (duration_s between 0 and 86400),
  level numeric(4,1) check (level between 0 and 100),
  floors integer check (floors between 0 and 10000),
  speed_kmh numeric(4,1) check (speed_kmh between 0 and 50),
  incline_pct numeric(4,1) check (incline_pct between 0 and 50),
  logged_at timestamptz not null default now(),
  entered_by uuid not null references public.profiles (id) on delete restrict,
  updated_by uuid not null references public.profiles (id) on delete restrict,
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_sets_exercise on public.workout_sets (workout_exercise_id);

create table public.workout_photos (
  id uuid primary key,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  storage_path text not null unique,
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  check (storage_path like user_id::text || '/%')
);
create index workout_photos_workout on public.workout_photos (workout_id);

create table public.body_weights (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete restrict,
  measured_on date not null,
  weight_kg numeric(5,2) not null check (weight_kg between 20 and 400),
  created_at timestamptz not null default now(),
  unique (user_id, measured_on)
);

-- Hardlopen, fietsen enz.: nu zelf ingevoerd, later ook uit Garmin
create table public.external_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  source text not null check (source in ('manual','garmin')),
  external_id text not null,
  sport text not null,
  started_at timestamptz not null,
  duration_s integer check (duration_s >= 0),
  distance_m numeric check (distance_m >= 0),
  elevation_m numeric,
  avg_hr integer,
  max_hr integer,
  raw jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);
create index external_activities_user_started on public.external_activities (user_id, started_at desc);

-- ---------------------------------------------------------------- hulpfuncties
create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()));
$$;

create function public.is_joint_member(p_joint uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.joint_sessions
    where id = p_joint and p_user in (created_by, partner_id));
$$;

create function public.can_write_workout(p_workout uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workouts w
    where w.id = p_workout
      and (w.user_id = (select auth.uid())
        or (w.joint_id is not null and public.is_joint_member(w.joint_id, (select auth.uid())))));
$$;

create function public.can_write_workout_exercise(p_we uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_exercises we
    where we.id = p_we and public.can_write_workout(we.workout_id));
$$;

create function public.owns_template(p_template uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.templates
    where id = p_template and user_id = (select auth.uid()));
$$;

create function public.shares_weight(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select share_weight from public.profiles where id = p_user), false);
$$;

-- Voor de dagelijkse controle: raakt de database, geeft geen gegevens prijs.
create function public.ping() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exercises);
$$;

-- ---------------------------------------------------------------- bewakers
-- Herkomst ligt vast, en een oude wijziging overschrijft nooit een nieuwere.
create function public.guard_workout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  new.client_updated_at := least(new.client_updated_at, now());
  if tg_op = 'INSERT' then
    if me is not null then
      new.created_by := me;
      if new.user_id <> me then new.deleted_at := null; end if;
    end if;
    return new;
  end if;
  if new.client_updated_at < old.client_updated_at then return old; end if;
  new.id := old.id;
  new.user_id := old.user_id;
  new.joint_id := old.joint_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  -- alleen de eigenaar verwijdert zijn of haar sessie
  if me is not null and me <> old.user_id then new.deleted_at := old.deleted_at; end if;
  return new;
end $$;

create function public.guard_workout_exercise() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.client_updated_at := least(new.client_updated_at, now());
  if tg_op = 'INSERT' then return new; end if;
  if new.client_updated_at < old.client_updated_at then return old; end if;
  new.id := old.id;
  new.workout_id := old.workout_id;
  return new;
end $$;

create function public.guard_workout_set() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  new.client_updated_at := least(new.client_updated_at, now());
  if tg_op = 'INSERT' then
    if me is not null then new.entered_by := me; new.updated_by := me; end if;
    return new;
  end if;
  if new.client_updated_at < old.client_updated_at then return old; end if;
  new.id := old.id;
  new.workout_exercise_id := old.workout_exercise_id;
  new.entered_by := old.entered_by;
  new.updated_by := coalesce(me, new.updated_by);
  return new;
end $$;

create trigger guard before insert or update on public.workouts
  for each row execute function public.guard_workout();
create trigger guard before insert or update on public.workout_exercises
  for each row execute function public.guard_workout_exercise();
create trigger guard before insert or update on public.workout_sets
  for each row execute function public.guard_workout_set();

-- ---------------------------------------------------------------- standaardoefeningen
insert into public.exercises (id, slug, name, muscle_group, kind, per_dumbbell)
select md5('hatsa:' || slug)::uuid, slug, name, muscle_group, kind, per_dumbbell
from (values
  ('squat','Squat','quadriceps','weight_reps',false),
  ('leg-press','Leg Press','quadriceps','weight_reps',false),
  ('romanian-deadlift','Romanian Deadlift','hamstrings','weight_reps',false),
  ('leg-extension','Leg Extension','quadriceps','weight_reps',false),
  ('seated-leg-curl','Seated Leg Curl','hamstrings','weight_reps',false),
  ('lying-leg-curl','Lying Leg Curl','hamstrings','weight_reps',false),
  ('hip-thrust','Hip Thrust','billen','weight_reps',false),
  ('standing-calf-raise','Standing Calf Raise','kuiten','weight_reps',false),
  ('deadlift','Deadlift','rug','weight_reps',false),
  ('bench-press','Bench Press','borst','weight_reps',false),
  ('incline-dumbbell-press','Incline Dumbbell Press','borst','weight_reps',true),
  ('dumbbell-chest-press','Dumbbell Chest Press','borst','weight_reps',true),
  ('cable-chest-fly','Cable Chest Fly','borst','weight_reps',false),
  ('lat-pulldown','Lat Pulldown','rug','weight_reps',false),
  ('pull-up','Pull-up','rug','bodyweight_reps',false),
  ('barbell-row','Barbell Row','rug','weight_reps',false),
  ('dumbbell-row','Dumbbell Row','rug','weight_reps',true),
  ('seated-cable-row','Seated Cable Row','rug','weight_reps',false),
  ('face-pull','Face Pull','schouders','weight_reps',false),
  ('overhead-press','Overhead Press','schouders','weight_reps',false),
  ('dumbbell-shoulder-press','Dumbbell Shoulder Press','schouders','weight_reps',true),
  ('lateral-raise','Lateral Raise','schouders','weight_reps',true),
  ('tricep-pushdown','Tricep Pushdown','triceps','weight_reps',false),
  ('dumbbell-curl','Dumbbell Curl','biceps','weight_reps',true),
  ('barbell-curl','Barbell Curl','biceps','weight_reps',false),
  ('hammer-curl','Hammer Curl','biceps','weight_reps',true),
  ('plank','Plank','core','duration',false),
  ('cable-crunch','Cable Crunch','core','weight_reps',false),
  ('hanging-leg-raise','Hanging Leg Raise','core','bodyweight_reps',false),
  ('russian-twist','Russian Twist','core','bodyweight_reps',false),
  ('dead-bug','Dead Bug','core','bodyweight_reps',false),
  ('stairmaster','Stairmaster','cardio','stairmaster',false),
  ('incline-walking','Incline walking','cardio','incline_walk',false)
) as v (slug, name, muscle_group, kind, per_dumbbell);

-- ---------------------------------------------------------------- nieuwe accounts
create function public.seed_templates(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t record; v_id uuid;
begin
  for t in select * from (values
    (1,'Legday',array['squat','leg-press','romanian-deadlift','leg-extension','seated-leg-curl','hip-thrust','standing-calf-raise']),
    (2,'Upper body',array['bench-press','lat-pulldown','dumbbell-shoulder-press','seated-cable-row','lateral-raise','tricep-pushdown','dumbbell-curl']),
    (3,'Full body',array['squat','bench-press','barbell-row','romanian-deadlift','overhead-press','plank']),
    (4,'Core',array['plank','cable-crunch','hanging-leg-raise','russian-twist','dead-bug']),
    (5,'Stairmaster',array['stairmaster']),
    (6,'Incline walking',array['incline-walking'])
  ) as v (pos, name, slugs) loop
    insert into public.templates (user_id, name, position)
      values (p_user, t.name, t.pos) returning id into v_id;
    insert into public.template_exercises (template_id, exercise_id, position)
      select v_id, e.id, s.ord
      from unnest(t.slugs) with ordinality as s (slug, ord)
      join public.exercises e on e.slug = s.slug;
  end loop;
end $$;

-- Maximaal twee accounts. Vangnet voor als registratie ooit per ongeluk openstaat.
create function public.create_profile(p_user uuid, p_email text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727401);
  if (select count(*) from public.profiles) >= 2 then
    raise exception 'Hatsa heeft al twee accounts';
  end if;
  insert into public.profiles (id, display_name) values (p_user,
    left(coalesce(nullif(trim(p_name), ''), nullif(initcap(split_part(split_part(p_email, '@', 1), '.', 1)), ''), 'Naam'), 40));
  perform public.seed_templates(p_user);
end $$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.create_profile(new.id, new.email, new.raw_user_meta_data ->> 'name');
  return new;
end $$;

create trigger hatsa_new_user after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts die al bestonden voordat deze migratie draaide
do $$
declare u record;
begin
  for u in select id, email, raw_user_meta_data ->> 'name' as name from auth.users order by created_at loop
    perform public.create_profile(u.id, u.email, u.name);
  end loop;
end $$;

-- ---------------------------------------------------------------- rechten
-- Alles dicht, daarna alleen openzetten wat nodig is. Bezoekers (anon) krijgen niets.
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on function public.ping() to anon, authenticated;
grant execute on function public.is_member(), public.is_joint_member(uuid, uuid),
  public.can_write_workout(uuid), public.can_write_workout_exercise(uuid),
  public.owns_template(uuid), public.shares_weight(uuid) to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, share_weight) on public.profiles to authenticated;
grant select, insert on public.exercises to authenticated;
grant update (name, muscle_group, kind, per_dumbbell, archived) on public.exercises to authenticated;
grant select, insert, update, delete on public.templates, public.template_exercises to authenticated;
grant select, insert on public.joint_sessions to authenticated;
-- sessies en sets verwijderen gaat via deleted_at, dus geen delete-recht
grant select, insert, update on public.workouts, public.workout_exercises, public.workout_sets to authenticated;
grant select, insert, delete on public.workout_photos to authenticated;
grant select, insert, update, delete on public.body_weights to authenticated;
-- 'raw' is niet leesbaar vanuit de app: daar kan later bijvoorbeeld locatie in zitten
grant select (id, user_id, source, external_id, sport, started_at, duration_s, distance_m,
  elevation_m, avg_hr, max_hr, created_at) on public.external_activities to authenticated;
grant insert (id, user_id, source, external_id, sport, started_at, duration_s, distance_m, elevation_m)
  on public.external_activities to authenticated;
grant update (id, user_id, source, external_id, sport, started_at, duration_s, distance_m, elevation_m)
  on public.external_activities to authenticated;
grant delete on public.external_activities to authenticated;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.exercises enable row level security;
alter table public.templates enable row level security;
alter table public.template_exercises enable row level security;
alter table public.joint_sessions enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_sets enable row level security;
alter table public.workout_photos enable row level security;
alter table public.body_weights enable row level security;
alter table public.external_activities enable row level security;

create policy lezen on public.profiles for select to authenticated using ((select public.is_member()));
create policy wijzigen on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy lezen on public.exercises for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.exercises for insert to authenticated
  with check (owner_id = (select auth.uid()) and slug is null);
create policy wijzigen on public.exercises for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy lezen on public.templates for select to authenticated using ((select public.is_member()));
create policy schrijven on public.templates for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy lezen on public.template_exercises for select to authenticated using ((select public.is_member()));
create policy schrijven on public.template_exercises for all to authenticated
  using (public.owns_template(template_id)) with check (public.owns_template(template_id));

create policy lezen on public.joint_sessions for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.joint_sessions for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy lezen on public.workouts for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.workouts for insert to authenticated with check (
  (user_id = (select auth.uid()) and joint_id is null)
  or (public.is_joint_member(joint_id, (select auth.uid())) and public.is_joint_member(joint_id, user_id)));
create policy wijzigen on public.workouts for update to authenticated
  using (user_id = (select auth.uid()) or public.is_joint_member(joint_id, (select auth.uid())))
  with check (user_id = (select auth.uid()) or public.is_joint_member(joint_id, (select auth.uid())));

create policy lezen on public.workout_exercises for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.workout_exercises for insert to authenticated
  with check (public.can_write_workout(workout_id));
create policy wijzigen on public.workout_exercises for update to authenticated
  using (public.can_write_workout(workout_id)) with check (public.can_write_workout(workout_id));

create policy lezen on public.workout_sets for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.workout_sets for insert to authenticated
  with check (public.can_write_workout_exercise(workout_exercise_id));
create policy wijzigen on public.workout_sets for update to authenticated
  using (public.can_write_workout_exercise(workout_exercise_id))
  with check (public.can_write_workout_exercise(workout_exercise_id));

create policy lezen on public.workout_photos for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.workout_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_write_workout(workout_id));
create policy verwijderen on public.workout_photos for delete to authenticated
  using (user_id = (select auth.uid()));

create policy lezen on public.body_weights for select to authenticated
  using (user_id = (select auth.uid()) or ((select public.is_member()) and public.shares_weight(user_id)));
create policy toevoegen on public.body_weights for insert to authenticated with check (user_id = (select auth.uid()));
create policy wijzigen on public.body_weights for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy verwijderen on public.body_weights for delete to authenticated using (user_id = (select auth.uid()));

-- Garmin-rijen schrijft straks alleen de server; de app beheert alleen eigen invoer
create policy lezen on public.external_activities for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.external_activities for insert to authenticated
  with check (user_id = (select auth.uid()) and source = 'manual');
create policy wijzigen on public.external_activities for update to authenticated
  using (user_id = (select auth.uid()) and source = 'manual')
  with check (user_id = (select auth.uid()) and source = 'manual');
create policy verwijderen on public.external_activities for delete to authenticated
  using (user_id = (select auth.uid()) and source = 'manual');

-- ---------------------------------------------------------------- foto-opslag (afgeschermd)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg']);

create policy hatsa_fotos_lezen on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_member()));
create policy hatsa_fotos_toevoegen on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select public.is_member())
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy hatsa_fotos_verwijderen on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
