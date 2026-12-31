-- Hatsa!, migratie 0006: reageren onder elkaars trainingen en activiteiten.
-- Voegt alleen een tabel toe; bestaande gegevens blijven zoals ze zijn.
begin;

create table public.comments (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete restrict,
  workout_id uuid references public.workouts (id) on delete cascade,
  activity_id uuid references public.external_activities (id) on delete cascade,
  body text not null,
  written_at timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now(),
  check (num_nonnulls(workout_id, activity_id) = 1),
  check (char_length(body) <= 500 and (deleted_at is not null or btrim(body) <> ''))
);
create index comments_server_updated on public.comments (server_updated_at, id);
create index comments_workout on public.comments (workout_id);
create index comments_activity on public.comments (activity_id);

-- Een reactie ligt vast: alleen verwijderen kan nog, en dan verdwijnt ook de tekst.
create function public.guard_comment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.deleted_at is not null or new.deleted_at is null then return old; end if;
    new.id := old.id;
    new.user_id := old.user_id;
    new.workout_id := old.workout_id;
    new.activity_id := old.activity_id;
    new.written_at := old.written_at;
  end if;
  new.written_at := least(new.written_at, now());
  new.client_updated_at := least(new.client_updated_at, now());
  if new.deleted_at is not null then new.body := ''; end if;
  return new;
end $$;
revoke all on function public.guard_comment() from public, anon, authenticated;

create trigger guard before insert or update on public.comments
  for each row execute function public.guard_comment();
create trigger stamp before insert or update on public.comments
  for each row execute function public.stamp_server_time();

revoke all on public.comments from public, anon, authenticated;
grant select, insert, update on public.comments to authenticated;
grant all on public.comments to service_role;

alter table public.comments enable row level security;
create policy lezen on public.comments for select to authenticated using ((select public.is_member()));
create policy toevoegen on public.comments for insert to authenticated with check (user_id = (select auth.uid()));
create policy wijzigen on public.comments for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

commit;
