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
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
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
