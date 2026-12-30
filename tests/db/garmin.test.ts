import { beforeEach, expect, it } from 'vitest'
import { A, B, freshDb } from './harness'

let t: Awaited<ReturnType<typeof freshDb>>
beforeEach(async () => { t = await freshDb() })
const DENIED = /permission denied/
const act = (id: number, type = 'running', start = '2026-12-20 08:00:00', more = {}) =>
  ({ activityId: id, activityName: 'Dorpsstraat Hardlopen', startTimeGMT: start, activityType: { typeKey: type }, duration: 1800.4, distance: 5000.5, elevationGain: 12, averageHR: 150, maxHR: 171, startLatitude: 52.1, ...more })
const answer = (match: string, status: number, content: unknown) => t.db.query(
  `insert into extensions.answers values ($1, $2, $3) on conflict (match) do update set status = excluded.status, content = excluded.content`, [match, status, typeof content === 'string' ? content : JSON.stringify(content)])
const connect = async (who = A, key = 'sleutel-123') => (await t.as(who, `select public.garmin_connect($1) r`, [key])).rows[0].r
const status = async (who = A) => (await t.as(who, `select public.garmin_status() r`)).rows[0]?.r ?? null
const sync = () => t.db.exec(`select private.garmin_sync_all()`)
const rows = async () => (await t.db.query<Record<string, any>>(`select * from external_activities where deleted_at is null order by external_id::bigint`)).rows
const good = async (recent: object[], history: object[] = []) => { await answer('key/token', 200, '"token-abc"'); await answer('start=0&limit=20', 200, recent); await answer('start=0&limit=100', 200, history); await answer(`start=${history.length}&limit=100`, 200, history.length ? [] : history) }

it('koppelen haalt meteen het nieuwste op, daarna de geschiedenis, nooit dubbel', async () => {
  await good([act(3), act(2, 'road_biking')], [act(3), act(2, 'road_biking'), act(1, 'walking', '2020-05-01 10:00:00')])
  expect(await status()).toBeNull(); expect(await connect()).toBeNull(); expect(await rows()).toHaveLength(2)
  await sync(); await sync(); const r = await rows()
  expect(r.map((x) => [x.external_id, x.sport])).toEqual([['1', 'walking'], ['2', 'cycling'], ['3', 'running']])
  expect(r[2]).toMatchObject({ user_id: A, source: 'garmin', duration_s: 1800, avg_hr: 150, max_hr: 171, raw: null }); expect(+r[2].started_at).toBe(Date.parse('2026-12-20T08:00:00Z')); expect(Number(r[2].distance_m)).toBe(5000.5)
  expect(await status()).toMatchObject({ error: null, history_done: true }); expect(JSON.stringify(r)).not.toContain('Dorpsstraat')
  // ongewijzigd: geen nieuwe stempel, dus telefoons halen niets opnieuw op
  const stamp = r[2].server_updated_at; await sync(); expect((await rows())[2].server_updated_at).toEqual(stamp)
  expect((await t.db.query<{ n: number }>(`select count(*)::int n from extensions.calls where method = 'POST'`)).rows[0].n).toBe(1)
})
it('gewijzigd en verwijderd bij Garmin komt ook hier door', async () => {
  await good([act(3, 'running', '2026-12-22 08:00:00'), act(2, 'running', '2026-12-21 08:00:00'), act(1)]); await connect(); await sync()
  await answer('start=0&limit=20', 200, [act(3, 'walking', '2026-12-22 08:00:00'), act(1)]); await sync()
  expect((await rows()).map((x) => [x.external_id, x.sport])).toEqual([['1', 'running'], ['3', 'walking']])
})
it('de sleutel is nergens op te vragen, ook niet door de ander of bij fouten', async () => {
  await good([act(1)]); await connect()
  for (const who of [A, B, 'anon']) {
    for (const q of [`select * from vault.secrets`, `select * from vault.decrypted_secrets`, `select * from private.garmin_accounts`, `select private.garmin_sync_all()`]) await expect(t.as(who, q)).rejects.toThrow(DENIED)
  }
  expect(JSON.stringify(await status())).not.toMatch(/sleutel|token-abc/); expect(await status(B)).toBeNull()
  for (const f of [`garmin_connect('sleutel-123')`, 'garmin_status()', 'garmin_disconnect()']) await expect(t.as('anon', `select public.${f}`)).rejects.toThrow(DENIED)
  await t.db.exec(`delete from extensions.answers`); expect(await connect(A, 'sleutel-456')).toBe('unreachable')
  expect((await t.as(B, `select sport from external_activities`)).rows).toHaveLength(1)
})
it('foute, verlopen of te drukke sleutel: duidelijke reden, bestaande gegevens blijven', async () => {
  await answer('key/token', 401, 'x'); expect(await connect()).toBe('key'); expect(await status()).toBeNull(); expect(await connect(A, 'met spatie erin')).toBe('key')
  await good([act(1)]); expect(await connect()).toBeNull()
  // token ingetrokken: één keer vernieuwen, dan pas opgeven
  await answer('start=0&limit=20', 401, 'x'); await answer('key/token', 401, 'x'); await sync(); expect(await status()).toMatchObject({ error: 'key' }); expect(await rows()).toHaveLength(1)
  const calls = async () => (await t.db.query<{ n: number }>(`select count(*)::int n from extensions.calls`)).rows[0].n, before = await calls(); await sync(); expect(await calls()).toBe(before)
  await good([act(1), act(2)]); expect(await connect(A, 'nieuwe-sleutel')).toBeNull(); expect(await status()).toMatchObject({ error: null }); expect(await rows()).toHaveLength(2)
  await answer('start=0&limit=20', 429, ''); await sync(); expect(await status()).toMatchObject({ error: 'busy' })
})
it('een onverwacht antwoord wist niets', async () => {
  await good([act(1)]); await connect()
  for (const odd of ['<html>', '{}', '[{"x":1}]', '[]']) { await answer('start=0&limit=20', 200, odd); await sync(); expect(await rows()).toHaveLength(1); expect((await status()).error).toBe(odd === '[]' ? null : 'format') }
})
it('ontkoppelen vergeet de sleutel en laat activiteiten staan', async () => {
  await good([act(1)]); await connect(); await t.as(A, `select public.garmin_disconnect()`)
  expect(await status()).toBeNull(); expect((await t.db.query(`select * from vault.secrets`)).rows).toHaveLength(0); expect(await rows()).toHaveLength(1)
})
it('sporten herkennen', async () => {
  const of = async (s: string) => (await t.db.query<{ r: string }>(`select private.garmin_sport($1) r`, [s])).rows[0].r
  expect(await Promise.all(['trail_running', 'treadmill_running', 'virtual_run', 'indoor_cycling', 'mountain_biking', 'virtual_ride', 'hiking', 'casual_walking', 'motorcycling', 'lap_swimming', 'strength_training'].map(of)))
    .toEqual(['running', 'running', 'running', 'cycling', 'cycling', 'cycling', 'walking', 'walking', 'motorcycling', 'lap_swimming', 'strength_training'])
})
