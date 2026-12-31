-- Hatsa!, migratie 0003: activiteiten uit Garmin, via de officiële Garmin Connect Personal API.
-- Voegt alleen dingen toe; bestaande trainingen blijven zoals ze zijn.
begin;

create extension if not exists http with schema extensions;
create extension if not exists pg_cron;
create extension if not exists supabase_vault with schema vault cascade;

alter table public.external_activities add column server_updated_at timestamptz not null default now();
alter table public.external_activities add column deleted_at timestamptz;
create index external_activities_server_updated on public.external_activities (server_updated_at, id);
create trigger stamp before insert or update on public.external_activities
  for each row execute function public.stamp_server_time();
grant select (server_updated_at, deleted_at) on public.external_activities to authenticated;

-- ---------------------------------------------------------------- niet bereikbaar vanuit de app
create schema private;
revoke all on schema private from public, anon, authenticated;

-- De sleutel zelf staat versleuteld in de kluis (vault); hier alleen de verwijzing ernaar.
create table private.garmin_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  key_id uuid not null,
  token_id uuid not null,
  token_until timestamptz not null,
  connected_at timestamptz not null default now(),
  last_ok timestamptz,
  last_error text,
  pause_until timestamptz,
  history_offset integer not null default 0,
  history_done boolean not null default false
);
alter table private.garmin_accounts enable row level security;

create function private.garmin_http(p_method text, p_path text, p_auth text, p_ms integer,
  out status integer, out content text)
language plpgsql security definer set search_path = '' as $$
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', p_ms::text);
  select r.status, r.content into status, content from extensions.http((
    p_method, 'https://personal.connectapi.garmin.com' || p_path,
    array[('Authorization', p_auth)::extensions.http_header, ('Accept', case when p_method = 'POST' then '*/*' else 'application/json' end)::extensions.http_header],
    -- de http-module weigert een POST zonder inhoud, ook als die leeg mag zijn
    case when p_method = 'POST' then 'application/json' end, case when p_method = 'POST' then '' end)::extensions.http_request) r;
exception when others then
  -- geen details bewaren: daar zou de sleutel in kunnen staan
  status := 0; content := null;
end $$;

create function private.garmin_reason(p_status integer) returns text language sql immutable set search_path = '' as $$
  select case when p_status in (400, 401, 403) then 'key' when p_status = 429 then 'busy' else 'unreachable' end;
$$;

-- Hardlopen, fietsen en wandelen krijgen één naam; andere sporten houden die van Garmin.
create function private.garmin_sport(p_type text) returns text language sql immutable set search_path = '' as $$
  select case
    when p_type ~ '(^|_)run(ning)?($|_)' then 'running'
    when p_type ~ '(cycling|biking|cyclocross|_ride$|^bmx$)' and p_type !~ '^motor' then 'cycling'
    when p_type ~ '((^|_)walk(ing)?($|_)|^hiking$|^rucking$)' then 'walking'
    else coalesce(nullif(p_type, ''), 'other') end;
$$;

-- Bewaart een pagina met activiteiten. Geen route, plaats of naam: alleen wat de app toont.
create function private.garmin_store(p_user uuid, p_page jsonb, p_recent boolean, out seen integer, out fresh integer)
language plpgsql security definer set search_path = '' as $$
declare oldest timestamptz; ids text[];
begin
  if jsonb_typeof(p_page) is distinct from 'array' then raise exception 'format'; end if;
  seen := jsonb_array_length(p_page);
  with a as (
    select distinct on (e ->> 'activityId') e ->> 'activityId' id, private.garmin_sport(e -> 'activityType' ->> 'typeKey') sport,
      (e ->> 'startTimeGMT')::timestamp at time zone 'UTC' started,
      greatest(0, round((e ->> 'duration')::numeric))::integer duration, greatest(0, (e ->> 'distance')::numeric) distance,
      (e ->> 'elevationGain')::numeric elevation, round((e ->> 'averageHR')::numeric)::integer hr, round((e ->> 'maxHR')::numeric)::integer top
    from jsonb_array_elements(p_page) e where e ->> 'activityId' is not null and e ->> 'startTimeGMT' is not null
  ), put as (
    insert into public.external_activities as x (user_id, source, external_id, sport, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr)
    select p_user, 'garmin', id, sport, started, duration, distance, elevation, hr, top from a
    on conflict (user_id, source, external_id) do update set sport = excluded.sport, started_at = excluded.started_at, duration_s = excluded.duration_s,
      distance_m = excluded.distance_m, elevation_m = excluded.elevation_m, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr, deleted_at = null
    where (x.sport, x.started_at, x.duration_s, x.distance_m, x.elevation_m, x.avg_hr, x.max_hr, x.deleted_at) is distinct from
      (excluded.sport, excluded.started_at, excluded.duration_s, excluded.distance_m, excluded.elevation_m, excluded.avg_hr, excluded.max_hr, null)
    returning (xmax = 0) as is_new
  )
  select (select min(started) from a), (select array_agg(id) from a), (select count(*) from put where is_new) into oldest, ids, fresh;
  if seen > 0 and ids is null then raise exception 'format'; end if;
  -- Bij Garmin verwijderd? Dan ook hier weg.
  if p_recent and ids is not null then
    update public.external_activities set deleted_at = now()
    where user_id = p_user and source = 'garmin' and deleted_at is null and started_at > oldest and external_id <> all (ids);
  end if;
end $$;

create function private.garmin_secret(p_id uuid) returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where id = p_id;
$$;

-- Haalt nieuwe activiteiten op en, in stukken, de geschiedenis. Geeft null bij succes, anders de reden.
create function private.garmin_sync(p_user uuid, p_pages integer, p_ms integer) returns text
language plpgsql security definer set search_path = '' as $$
declare a private.garmin_accounts; r record; s record; reason text; renewed boolean := false; page integer := 0; from_row integer; size integer;
begin
  select * into a from private.garmin_accounts where user_id = p_user for update skip locked;
  if not found then return null; end if;
  while page <= p_pages and reason is null loop
    exit when page > 0 and a.history_done;
    if a.token_until < now() then
      r := private.garmin_http('POST', '/personalapitoken-service/personal-api/personal-api-key/token', 'ApiKey ' || private.garmin_secret(a.key_id), p_ms);
      if r.status is distinct from 200 then reason := private.garmin_reason(r.status); exit; end if;
      perform vault.update_secret(a.token_id, btrim(r.content, E' \n\r\t"'));
      a.token_until := now() + interval '20 hours'; renewed := true;
    end if;
    from_row := case when page = 0 then 0 else a.history_offset end; size := case when page = 0 then 20 else 100 end;
    r := private.garmin_http('GET', format('/activitylist-service/activities/search/activities?start=%s&limit=%s', from_row, size), 'Bearer ' || private.garmin_secret(a.token_id), p_ms);
    if r.status = 401 and not renewed then a.token_until := '-infinity'; continue; end if;
    if r.status is distinct from 200 then reason := private.garmin_reason(r.status); exit; end if;
    begin
      s := private.garmin_store(p_user, r.content::jsonb, page = 0);
    exception when others then reason := 'format'; exit;
    end;
    if page = 0 then
      -- Alles nieuw? Dan is er langer niets opgehaald en kan er een gat zitten.
      if s.seen > 0 and s.fresh = s.seen then a.history_offset := 0; a.history_done := false; end if;
    else
      a.history_offset := a.history_offset + s.seen; a.history_done := s.seen = 0;
    end if;
    page := page + 1;
  end loop;
  update private.garmin_accounts set token_until = a.token_until, history_offset = a.history_offset, history_done = a.history_done, last_error = reason,
    last_ok = case when reason is null then now() else last_ok end,
    pause_until = case reason when 'key' then now() + interval '1 day' when 'busy' then now() + interval '1 hour' end
  where user_id = p_user;
  return reason;
end $$;

create function private.garmin_sync_all() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  for u in select user_id from private.garmin_accounts where pause_until is null or pause_until < now() loop perform private.garmin_sync(u, 5, 20000); end loop;
end $$;

-- ---------------------------------------------------------------- knoppen in de app
-- Bewaart de sleutel alleen als Garmin hem accepteert. Hij is daarna nergens meer op te vragen.
create function public.garmin_connect(p_key text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); k text := btrim(p_key, E' \n\r\t'); r record; a private.garmin_accounts;
begin
  if me is null or not public.is_member() then raise insufficient_privilege; end if;
  if k is null or length(k) not between 8 and 4000 or k !~ '^[!-~]+$' then return 'key'; end if;
  r := private.garmin_http('POST', '/personalapitoken-service/personal-api/personal-api-key/token', 'ApiKey ' || k, 3500);
  if r.status is distinct from 200 then return private.garmin_reason(r.status); end if;
  select * into a from private.garmin_accounts where user_id = me;
  if found then
    perform vault.update_secret(a.key_id, k); perform vault.update_secret(a.token_id, btrim(r.content, E' \n\r\t"'));
    update private.garmin_accounts set token_until = now() + interval '20 hours', connected_at = now(), last_error = null, pause_until = null where user_id = me;
  else
    insert into private.garmin_accounts (user_id, key_id, token_id, token_until) values
      (me, vault.create_secret(k, 'garmin-' || gen_random_uuid()), vault.create_secret(btrim(r.content, E' \n\r\t"'), 'garmin-' || gen_random_uuid()), now() + interval '20 hours');
  end if;
  perform private.garmin_sync(me, 0, 3500);
  return null;
end $$;

create function public.garmin_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('connected_at', connected_at, 'last_ok', last_ok, 'error', last_error, 'history_done', history_done)
  from private.garmin_accounts where user_id = (select auth.uid());
$$;

-- Vergeet de sleutel. Activiteiten die al opgehaald zijn, blijven staan.
create function public.garmin_disconnect() returns void language plpgsql security definer set search_path = '' as $$
declare a private.garmin_accounts;
begin
  delete from private.garmin_accounts where user_id = auth.uid() returning * into a;
  if a.user_id is null then return; end if;
  -- eerst onbruikbaar maken, dan weggooien
  perform vault.update_secret(a.key_id, 'gewist'); perform vault.update_secret(a.token_id, 'gewist');
  begin delete from vault.secrets where id in (a.key_id, a.token_id); exception when insufficient_privilege then null; end;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.garmin_connect(text), public.garmin_status(), public.garmin_disconnect() from public, anon, authenticated;
grant execute on function public.garmin_connect(text), public.garmin_status(), public.garmin_disconnect() to authenticated;

select cron.schedule('hatsa-garmin', '*/15 * * * *', 'select private.garmin_sync_all()');

commit;
