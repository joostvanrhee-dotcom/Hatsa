-- Hatsa!, migratie 0004: de route van een activiteit, voor het kaartje.
-- Voegt alleen dingen toe; bestaande trainingen en activiteiten blijven zoals ze zijn.
begin;

-- null = nog niet opgehaald, leeg = geen route (bijvoorbeeld binnen), anders een vereenvoudigde lijn
alter table public.external_activities add column route text check (length(route) <= 20000 and route ~ '^[?-~]*$');
grant select (route) on public.external_activities to authenticated;

-- Verwijderd bij Garmin? Dan bewaart Hatsa! ook de route niet langer.
create function public.forget_route() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then new.route := null; end if;
  return new;
end $$;
revoke all on function public.forget_route() from public, anon, authenticated;
create trigger forget_route before update on public.external_activities for each row execute function public.forget_route();

-- Haalt het originele bestand (zip) van één eigen activiteit op. De telefoon leest er de route uit; het bestand zelf wordt niet bewaard.
create function public.garmin_route_file(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a private.garmin_accounts; ext text; code integer; body text; file text;
begin
  select external_id into ext from public.external_activities
    where id = p_id and user_id = auth.uid() and source = 'garmin' and deleted_at is null;
  if ext is null or ext !~ '^[0-9]+$' then raise insufficient_privilege; end if;
  select * into a from private.garmin_accounts where user_id = auth.uid();
  if a.user_id is null then return '{"error":"key"}'; end if;
  -- een verlopen token vernieuwt de geplande taak vanzelf
  if a.token_until < now() or a.pause_until > now() then return '{"error":"busy"}'; end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '6000');
    select r.status, r.content into code, body from extensions.http((
      'GET', 'https://personal.connectapi.garmin.com/download-service/files/activity/' || ext,
      array[('Authorization', 'Bearer ' || private.garmin_secret(a.token_id))::extensions.http_header, ('Accept', 'application/zip, application/x-zip-compressed, application/octet-stream')::extensions.http_header],
      null, null)::extensions.http_request) r;
    if code = 200 then file := encode(extensions.text_to_bytea(body), 'base64'); end if;
  exception when others then
    -- geen details doorgeven: daar zou de sleutel in kunnen staan
    code := 0;
  end;
  if code = 200 then return jsonb_build_object('file', file); end if;
  if code = 404 then return '{"error":"none"}'; end if;
  if code = 429 then update private.garmin_accounts set pause_until = now() + interval '1 hour', last_error = 'busy' where user_id = a.user_id; end if;
  return jsonb_build_object('error', private.garmin_reason(code));
end $$;

create function public.garmin_route_save(p_id uuid, p_route text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.external_activities set route = p_route
    where id = p_id and user_id = auth.uid() and source = 'garmin' and deleted_at is null and p_route is not null;
  if not found then raise insufficient_privilege; end if;
end $$;

revoke all on function public.garmin_route_file(uuid), public.garmin_route_save(uuid, text) from public, anon, authenticated;
grant execute on function public.garmin_route_file(uuid), public.garmin_route_save(uuid, text) to authenticated;

-- Nieuwe stempel, zodat de telefoons deze activiteiten opnieuw ophalen en weten dat de route nog ontbreekt
update public.external_activities set sport = sport where source = 'garmin';

commit;
