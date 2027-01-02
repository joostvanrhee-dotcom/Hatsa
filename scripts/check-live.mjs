// Controleert de echte database als bezoeker zonder login, met alleen de openbare sleutel.
// 1. houdt het gratis project actief (elke aanroep is een databasevraag)
// 2. slaat alarm als registratie openstaat of een tabel leesbaar is voor bezoekers
import { readFileSync } from 'node:fs'
const { supabaseUrl: url, supabasePublishableKey: key } = JSON.parse(readFileSync(new URL('../src/config.json', import.meta.url)))
if (!url) { console.log('Nog geen database gekoppeld, niets te controleren.'); process.exit(0) }

const get = (path, init = {}) =>
  fetch(url + path, { ...init, headers: { apikey: key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000) })
const problems = []
const check = (ok, text) => { console.log(ok ? 'goed ' : 'FOUT ', text); if (!ok) problems.push(text) }

const ping = await get('/rest/v1/rpc/ping', { method: 'POST', body: '{}' })
check(ping.ok && (await ping.json()) === true, 'database antwoordt')

const tables = ['profiles', 'exercises', 'templates', 'template_exercises', 'joint_sessions', 'workouts',
  'workout_exercises', 'workout_sets', 'workout_photos', 'body_weights', 'external_activities', 'comments', 'period_marks', 'notices']
await Promise.all(tables.map(async (t) => {
  const r = await get(`/rest/v1/${t}?select=id&limit=1`)
  const body = await r.json().catch(() => ({}))
  check((r.status === 401 || r.status === 403) && body.code === '42501', `${t} is dicht voor bezoekers`)
}))

const route = await get('/rest/v1/rpc/garmin_route_file', { method: 'POST', body: '{"p_id":"00000000-0000-4000-8000-000000000000"}' })
check(!route.ok, 'routes zijn dicht voor bezoekers')

const splits = await get('/rest/v1/rpc/garmin_splits_save', { method: 'POST', body: '{"p_id":"00000000-0000-4000-8000-000000000000","p_splits":[]}' })
check(!splits.ok, 'kilometers zijn dicht voor bezoekers')

const coachKey = await get('/rest/v1/rpc/coach_key_new', { method: 'POST', body: '{}' })
check(!coachKey.ok, 'coach-sleutels zijn dicht voor bezoekers')
const coach = await get('/rest/v1/rpc/coach_read', { method: 'POST', body: '{"p_key":"onbekend","p_from":"2026-01-01","p_to":"2026-01-02"}' })
check(coach.status === 404 || (coach.ok && (await coach.json()) === null), coach.status === 404 ? 'coach staat nog niet in de database' : 'coach leest niets zonder geldige sleutel')

const push = await get('/rest/v1/rpc/push_status', { method: 'POST', body: '{"p_endpoint":""}' })
check(!push.ok, 'meldingen zijn dicht voor bezoekers')

const settings = await (await get('/auth/v1/settings')).json()
check(settings.disable_signup === true, 'openbare registratie staat uit')
check(settings.external?.anonymous_users !== true, 'anoniem inloggen staat uit')

const files = await get('/storage/v1/object/list/photos', { method: 'POST', body: '{"prefix":""}' })
const list = await files.json().catch(() => null)
check(!files.ok || (Array.isArray(list) && list.length === 0), 'foto-opslag toont niets aan bezoekers')

if (problems.length) process.exit(1)
