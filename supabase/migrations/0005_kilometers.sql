-- Hatsa!, migratie 0005: tempo en hartslag per kilometer bij hardlopen.
-- Voegt alleen dingen toe; bestaande trainingen en activiteiten blijven zoals ze zijn.
begin;

-- null = nog niet uitgerekend, [] = niet bekend, anders per kilometer [meters, seconden, hartslag of null]
alter table public.external_activities add column splits jsonb check (jsonb_typeof(splits) = 'array' and length(splits::text) <= 20000);
grant select (splits) on public.external_activities to authenticated;

-- Verwijderd bij Garmin? Dan bewaart Hatsa! ook de route en kilometers niet langer.
create or replace function public.forget_route() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then new.route := null; new.splits := null; end if;
  return new;
end $$;

create function public.garmin_splits_save(p_id uuid, p_splits jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.external_activities set splits = p_splits
    where id = p_id and user_id = auth.uid() and source = 'garmin' and deleted_at is null and p_splits is not null;
  if not found then raise insufficient_privilege; end if;
end $$;
revoke all on function public.garmin_splits_save(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.garmin_splits_save(uuid, jsonb) to authenticated;

-- Nieuwe stempel, zodat de telefoons weten dat de kilometers nog ontbreken
update public.external_activities set sport = sport where source = 'garmin' and sport = 'running';

commit;
