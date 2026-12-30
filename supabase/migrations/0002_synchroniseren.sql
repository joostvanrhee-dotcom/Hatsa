-- Hatsa!, migratie 0002: slim synchroniseren, openingsfoto en import.
-- Voegt alleen kolommen en oefeningen toe; bestaande gegevens blijven zoals ze zijn.
begin;

-- Moment waarop de server een rij kreeg. Zo haalt een telefoon alleen op wat nieuw is,
-- ook als de andere telefoon uren zonder internet zat.
alter table public.workouts add column server_updated_at timestamptz not null default now();
alter table public.workout_exercises add column server_updated_at timestamptz not null default now();
alter table public.workout_sets add column server_updated_at timestamptz not null default now();
create index workouts_server_updated on public.workouts (server_updated_at, id);
create index workout_exercises_server_updated on public.workout_exercises (server_updated_at, id);
create index workout_sets_server_updated on public.workout_sets (server_updated_at, id);

create function public.stamp_server_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := now();
  return new;
end $$;
revoke all on function public.stamp_server_time() from public, anon, authenticated;

-- 'stamp' komt alfabetisch na 'guard' en draait dus als laatste
create trigger stamp before insert or update on public.workouts
  for each row execute function public.stamp_server_time();
create trigger stamp before insert or update on public.workout_exercises
  for each row execute function public.stamp_server_time();
create trigger stamp before insert or update on public.workout_sets
  for each row execute function public.stamp_server_time();

-- Openingsfoto: ieder beheert die van zichzelf, de feed toont de nieuwste van de twee
alter table public.profiles
  add column opening_path text check (opening_path like id::text || '/%'),
  add column opening_caption text not null default '' check (char_length(opening_caption) <= 80),
  add column opening_updated_at timestamptz;
grant update (opening_path, opening_caption, opening_updated_at) on public.profiles to authenticated;

-- Import van oude trainingen: herkenbaar, zodat hij in één keer terug te draaien is
alter table public.workouts add column import_batch text check (char_length(import_batch) <= 80);

-- Oefening met hulpgewicht: minder kilo's is sterker
alter table public.exercises drop constraint exercises_kind_check;
alter table public.exercises add constraint exercises_kind_check check (kind in
  ('weight_reps','bodyweight_reps','assisted_reps','duration','stairmaster','incline_walk'));

insert into public.exercises (id, slug, name, muscle_group, kind, per_dumbbell)
select md5('hatsa:' || slug)::uuid, slug, name, muscle_group, kind, per_dumbbell
from (values
  ('assisted-pull-up','Assisted Pull-up','rug','assisted_reps',false),
  ('vertical-traction','Vertical Traction','rug','weight_reps',false),
  ('back-extension','Back Extension','rug','weight_reps',false),
  ('rear-delt-fly','Rear Delt Fly','schouders','weight_reps',false),
  ('machine-shoulder-press','Machine Shoulder Press','schouders','weight_reps',false),
  ('cable-curl','Cable Curl','biceps','weight_reps',false),
  ('tricep-cable-extension','Tricep Cable Extension','triceps','weight_reps',false),
  ('split-squat','Split Squat','quadriceps','weight_reps',false),
  ('walking-lunge','Walking Lunge','quadriceps','weight_reps',false),
  ('step-lunge','Step Lunge','quadriceps','weight_reps',false),
  ('hip-adduction','Hip Adduction','billen','weight_reps',false),
  ('hip-abduction','Hip Abduction','billen','weight_reps',false),
  ('glute-hyperextension','Glute Hyperextension','billen','weight_reps',false),
  ('single-leg-calf-raise','Single-leg Calf Raise','kuiten','weight_reps',false)
) as v (slug, name, muscle_group, kind, per_dumbbell);

commit;
