-- Hatsa!, migratie 0009: elke zondag om 22.00 uur een melding voor de nieuwe week.
-- Voor iedereen die meldingen aan heeft staan. Voegt alleen dingen toe.
begin;

alter table private.push_queue drop constraint push_queue_kind_check;
alter table private.push_queue add constraint push_queue_kind_check check (kind in ('comment', 'remind', 'test', 'week'));

-- Welke zondagen al geweest zijn, zodat hij nooit dubbel komt
create table private.push_weeks (day date primary key);
alter table private.push_weeks enable row level security;

create function private.push_week(p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = '' as $$
declare here timestamp := p_now at time zone 'Europe/Amsterdam';
begin
  if extract(isodow from here) <> 7 or extract(hour from here) <> 22 then return; end if;
  insert into private.push_weeks (day) values (here::date) on conflict do nothing;
  if not found then return; end if;
  insert into private.push_queue (device_id, kind) select id, 'week' from private.push_devices;
end $$;
revoke all on function private.push_week(timestamptz) from public, anon, authenticated;

-- Zelfde als in 0007, met de tekst voor zondag erbij
create or replace function private.push_message(p_kind text, p_comment uuid, p_days integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'test' then jsonb_build_object('title', 'Het werkt', 'body', 'Meldingen van Hatsa! komen op deze telefoon aan.', 'path', '/profiel', 'tag', 'test')
    when 'week' then jsonb_build_object('title', 'NIEUWE WEEK, TOEV TOEV TOEV', 'body', 'DIE SCHIJVEN DOOR HET DAK HEEN', 'path', '/trainen', 'tag', 'week')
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

create or replace function private.push_tick() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_make_key();
  perform private.push_remind();
  perform private.push_week();
  perform private.push_send();
end $$;

commit;
