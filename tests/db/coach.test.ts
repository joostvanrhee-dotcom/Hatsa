import { beforeEach, expect, it } from 'vitest'
// @ts-expect-error gewoon JavaScript, zodat het zonder bouwstap op de Mac draait
import { report, skill } from '../../coach/hatsa.mjs'
import { A, B, freshDb, uid } from './harness'

let t: Awaited<ReturnType<typeof freshDb>>
beforeEach(async () => { t = await freshDb() })
const DENIED = /permission denied/, FORM = /^hatsa_[0-9a-f]{64}$/
const make = async (who = A) => String((await t.as(who, `select public.coach_key_new() r`)).rows[0].r)
const read = async (key: string | null, from = '2026-01-01', to = '2026-01-31') => (await t.as('anon', `select public.coach_read($1, $2, $3) r`, [key, from, to])).rows[0].r
const status = async (who = A) => (await t.as(who, `select public.coach_key_status() r`)).rows[0]?.r ?? null
async function workout(who: string, title: string, start = '2026-01-10T10:00:00Z', more = '', ended = true) {
  const w = uid(), x = uid()
  await t.db.query(`insert into workouts (id, user_id, created_by, title, notes, started_at, ended_at) values ($1, $2, $2, $3, $4, $5, case when $6 then $5::timestamptz + interval '1 hour' end)`, [w, who, title, more, start, ended])
  await t.db.query(`insert into workout_exercises (id, workout_id, exercise_id) select $1, $2, id from exercises where kind = 'weight_reps' and not per_dumbbell order by slug limit 1`, [x, w])
  for (const [i, kg] of [50, 60].entries()) await t.db.query(`insert into workout_sets (id, workout_exercise_id, position, weight_kg, reps, entered_by, updated_by) values ($1, $2, $3, $4, 10, $5, $5)`, [uid(), x, i, kg, who])
  return { w, x }
}

it('de coach leest alleen de eigen, afgeronde trainingen, zonder gevoelige dingen', async () => {
  const mine = await workout(A, 'Van Anna', undefined, 'ging goed'); await workout(B, 'Van Bo'); await workout(A, 'Nog bezig', undefined, '', false)
  const gone = await workout(A, 'Gewist'); await t.db.query(`update workouts set deleted_at = now() where id = $1`, [gone.w])
  await t.as(A, `insert into period_marks (id, user_id, active) values ($1, $2, true)`, [mine.w, A])
  await t.as(B, `insert into comments (id, user_id, workout_id, body, written_at) values ($1, $2, $3, 'geheime reactie', now())`, [uid(), B, mine.w])
  await t.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, route, splits) values ($1, 'garmin', '1', 'running', '2026-01-11T10:00:00Z', 1800, 5000, 'geheim', '[[1000,360,150]]'), ($2, 'garmin', '2', 'cycling', '2026-01-11T10:00:00Z', 1800, 9000, '', '[]')`, [A, B])
  const key = await make(); expect(key).toMatch(FORM); const r = await read(key)
  expect(r.workouts.map((w: { title: string }) => w.title)).toEqual(['Van Anna']); expect(r.workouts[0].exercises[0].sets.map((s: { weight_kg: number }) => s.weight_kg)).toEqual([50, 60])
  expect(r.activities.map((a: { sport: string }) => a.sport)).toEqual(['running'])
  expect(Object.keys(r.workouts[0]).sort()).toEqual(['ended_at', 'exercises', 'notes', 'started_at', 'title']); expect(JSON.stringify(r)).not.toMatch(/geheim|active|user_id|Bo/)
  expect((await read(await make(B))).workouts.map((w: { title: string }) => w.title)).toEqual(['Van Bo'])
})
it('samen getraind: alleen het eigen deel', async () => {
  const j = uid(), a = await workout(A, 'Deel Anna'), b = await workout(B, 'Deel Bo')
  await t.db.query(`insert into joint_sessions (id, created_by, partner_id) values ($1, $2, $3)`, [j, A, B])
  await t.db.exec(`alter table workouts disable trigger user`); await t.db.query(`update workouts set joint_id = $1 where id in ($2, $3)`, [j, a.w, b.w]); await t.db.exec(`alter table workouts enable trigger user`)
  expect((await read(await make())).workouts.map((w: { title: string }) => w.title)).toEqual(['Deel Anna'])
})
it('zonder geldige sleutel niets; vernieuwen en intrekken werken meteen', async () => {
  await workout(A, 'x'); const old = await make()
  for (const k of [null, '', 'hatsa_', 'hatsa_' + '0'.repeat(64), old + ' ']) expect(await read(k)).toBeNull()
  expect(await status()).toMatchObject({ last_used_at: null }); await read(old); expect((await status()).last_used_at).not.toBeNull()
  const fresh = await make(); expect(fresh).not.toBe(old); expect(await read(old)).toBeNull(); expect((await read(fresh)).workouts).toHaveLength(1)
  await t.as(B, `select public.coach_key_off()`); expect(await read(fresh)).not.toBeNull()
  await t.as(A, `select public.coach_key_off()`); expect(await read(fresh)).toBeNull(); expect(await status()).toBeNull()
})
it('de sleutel staat nergens leesbaar en bezoekers kunnen er geen maken', async () => {
  const key = await make(); expect(JSON.stringify((await t.db.query(`select *, encode(key_hash, 'hex') h from private.coach_keys`)).rows)).not.toContain(key.slice(6)); expect(JSON.stringify(await status())).not.toContain('hash'); expect(await status(B)).toBeNull()
  for (const f of ['coach_key_new()', 'coach_key_status()', 'coach_key_off()']) await expect(t.as('anon', `select public.${f}`)).rejects.toThrow(DENIED)
  for (const who of [A, B, 'anon']) await expect(t.as(who, `select * from private.coach_keys`)).rejects.toThrow(DENIED)
  await expect(t.as('10000000-0000-4000-8000-00000000ffff', `select public.coach_key_new()`)).rejects.toThrow()
})
it('periode: Nederlandse dagen, hooguit een jaar', async () => {
  await workout(A, 'laat', '2026-01-31T22:30:00Z'); await workout(A, 'net februari', '2026-01-31T23:30:00Z'); const key = await make()
  expect((await read(key)).workouts.map((w: { title: string }) => w.title)).toEqual(['laat'])
  for (const [a, b] of [['2026-02-01', '2026-01-01'], ['2024-01-01', '2026-01-01']]) await expect(read(key, a, b)).rejects.toThrow(/hooguit een jaar/)
})
it('leesbare tekst voor de coach', () => {
  const ex = (name: string, kind: string, sets: object[], more = {}) => ({ name, muscle_group: 'rug', kind, per_dumbbell: false, skipped: false, sets, ...more })
  const data = { workouts: [{ title: 'Rug', notes: 'zwaar\ndagje', started_at: '2026-01-10T10:00:00Z', ended_at: '2026-01-10T11:00:00Z', exercises: [
    ex('Row', 'weight_reps', [{ weight_kg: 22.5, reps: 10 }, { weight_kg: 20, reps: null }], { per_dumbbell: true }), ex('Pull-up', 'assisted_reps', [{ weight_kg: 30, reps: 8 }]), ex('Trap', 'stairmaster', [{ duration_s: 600, level: 5 }]), ex('Curl', 'weight_reps', [], { skipped: true })] }],
    activities: [{ sport: 'running', started_at: '2026-01-11T10:00:00Z', duration_s: 1800, distance_m: 5000, avg_hr: 150, splits: [[1000, 360, 150], [500, 200, null]] }] }
  const text = report(data)
  for (const s of ['22,5 kg per dumbbell x 10 reps | 20 kg per dumbbell x reps onbekend', '30 kg hulp x 8 reps', '10:00, niveau 5', 'Curl (rug): overgeslagen', 'Rug, 60 min', 'Notitie: zwaar dagje', '5 km, 30:00, 6:00 per km', '6:00 @150, 6:40 (laatste 500 m)']) expect(text).toContain(s)
  expect(text.indexOf('Hardlopen')).toBeLessThan(text.indexOf('Row')); expect(report(data, 'pull')).not.toMatch(/Row|Hardlopen/); expect(report(data, 'squat')).toBe('Niets gevonden in deze periode.')
  expect(skill("/map met 's/hatsa.mjs")).toContain(`node '/map met '\\''s/hatsa.mjs' trainingen`)
})
