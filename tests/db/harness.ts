import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

export const A = '00000000-0000-4000-8000-00000000000a'
export const B = '00000000-0000-4000-8000-00000000000b'
type Who = string | 'anon'

// Nabootsing van het deel van Supabase waar de migraties op leunen.
// Inclusief de ruime standaardrechten van oudere projecten: het strengste geval.
const supabaseStub = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  grant usage on schema auth, storage to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  -- Kluis, planner en internet: genoeg om de Garmin-koppeling na te spelen
  create schema vault; create schema cron; create schema extensions;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text) returns uuid language sql as $$ insert into vault.secrets (secret, name) values ($1, $2) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as $$ update vault.secrets set secret = $2 where id = $1 $$;
  create function cron.schedule(name text, at text, command text) returns bigint language sql as $$ select 1::bigint $$;
  create type extensions.http_header as (field varchar, value varchar);
  create type extensions.http_request as (method varchar, uri varchar, headers extensions.http_header[], content_type varchar, content varchar);
  create table extensions.calls (n serial, method text, uri text, auth text, body text);
  create table extensions.answers (match text primary key, status integer, content text);
  create function extensions.http_set_curlopt(a varchar, b varchar) returns boolean language plpgsql as $$ begin if a <> 'CURLOPT_TIMEOUT_MS' then raise exception 'onbekende optie'; end if; return true; end $$;
  create function extensions.http(r extensions.http_request) returns table (status integer, content text) language plpgsql as $$ begin
    if r.method = 'POST' and (r.content is null or r.content_type is null) then raise exception 'http_request.content is NULL'; end if;
    insert into extensions.calls (method, uri, auth, body) values (r.method, r.uri, (r.headers)[1].value, r.content);
    return query select a.status, a.content from extensions.answers a where r.uri like '%' || a.match || '%' limit 1;
    if not found then raise exception 'timeout met geheim %', (r.headers)[1].value; end if;
  end $$;
  -- het echte antwoord is binair; hier staat het als base64 in de tabel
  create function extensions.text_to_bytea(data text) returns bytea language sql as $$ select decode(data, 'base64') $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`

// Eén keer opbouwen, daarna per test een schone kopie: veel sneller, even streng.
const templates = new Map<boolean, Promise<PGlite>>()
export async function freshDb(opts: { usersBefore?: boolean } = {}) {
  const key = !!opts.usersBefore
  if (!templates.has(key)) templates.set(key, build(opts))
  const db = (await (await templates.get(key)!).clone()) as PGlite
  return { db, as: actor(db) }
}

async function build(opts: { usersBefore?: boolean }) {
  const db = new PGlite()
  await db.exec(supabaseStub)
  const addUsers = () => db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${A}', 'anna.test@example.com', '{}'), ('${B}', 'b@example.com', '{"name":"Bo"}')`)
  if (opts.usersBefore) await addUsers()
  const dir = new URL('../../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8').replace(/^create extension .*$/gm, ''))
  if (!opts.usersBefore) await addUsers()
  return db
}

/** Voert SQL uit zoals de API dat zou doen voor deze gebruiker. */
function actor(db: PGlite) {
  return async function as(who: Who, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.sub', $1, true)`, [who === 'anon' ? '' : who])
      await tx.exec(`set local role ${who === 'anon' ? 'anon' : 'authenticated'}`)
      const r = await tx.query<Record<string, any>>(sql, params)
      return { rows: r.rows, count: r.affectedRows ?? 0 }
    })
  }
}

let n = 0
export const uid = () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
