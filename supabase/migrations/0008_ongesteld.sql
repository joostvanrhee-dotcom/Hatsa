-- Hatsa!, migratie 0008: bij een training aanvinken dat je ongesteld bent.
-- Gevoelig, dus een eigen tabel die alleen de persoon zelf kan lezen. Voegt alleen dingen toe.
begin;

create table public.period_marks (
  id uuid primary key references public.workouts (id) on delete cascade, -- de training
  user_id uuid not null references public.profiles (id) on delete cascade,
  active boolean not null,
  client_updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);
create index period_marks_server_updated on public.period_marks (server_updated_at, id);

create function public.guard_period_mark() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.client_updated_at := least(new.client_updated_at, now());
  if tg_op = 'UPDATE' then
    if new.client_updated_at < old.client_updated_at then return old; end if;
    new.id := old.id;
    new.user_id := old.user_id;
  end if;
  return new;
end $$;
revoke all on function public.guard_period_mark() from public, anon, authenticated;
create trigger guard before insert or update on public.period_marks
  for each row execute function public.guard_period_mark();
create trigger stamp before insert or update on public.period_marks
  for each row execute function public.stamp_server_time();

revoke all on public.period_marks from public, anon, authenticated;
grant select, insert, update on public.period_marks to authenticated;
grant all on public.period_marks to service_role;

-- Anders dan bij trainingen: ook lezen kan alleen de persoon zelf
alter table public.period_marks enable row level security;
create policy lezen on public.period_marks for select to authenticated using (user_id = (select auth.uid()));
create policy toevoegen on public.period_marks for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (select 1 from public.workouts w where w.id = period_marks.id and w.user_id = (select auth.uid())));
create policy wijzigen on public.period_marks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

commit;
