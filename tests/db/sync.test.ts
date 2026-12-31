import 'fake-indexeddb/auto'
import { existsSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HatsaDb } from '../../src/lib/db'
import { Sync } from '../../src/lib/sync'
import { NO_VALUES, activeWorkout, addExercise, discard, finish, load, previousSets, remove, saveSet, startWorkout, twin } from '../../src/lib/training'
import type { FullWorkout } from '../../src/lib/training'
import { choices, editExercise } from '../../src/lib/exercises'
import { addComment, commentNotices, commentsOn, markSeen, removeComment } from '../../src/lib/comments'
import { imported, parse, plan, run, undo } from '../../src/lib/importer'
import { FakeSupabase, sessionFor } from '../fakeSupabase'
import { A, B, freshDb } from './harness'

let t: Awaited<ReturnType<typeof freshDb>>, server: FakeSupabase
let phones: HatsaDb[] = []

function phone(user: string) {
  const net = { mode: 'aan' as 'aan' | 'uit' | 'antwoord kwijt', only: '' }
  const store = new Map([['s', JSON.stringify(sessionFor(user))]])
  const client = createClient('https://test.supabase.co', 'sb_publishable_test', {
    auth: { storageKey: 's', autoRefreshToken: false, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v) }, removeItem: (k) => { store.delete(k) } } },
    global: { fetch: async (input, init) => {
      const r = new Request(input, init)
      const hit = net.mode !== 'aan' && (!net.only || r.url.includes(net.only))
      if (hit && net.mode === 'uit') throw new TypeError('fetch failed')
      const buf = new Uint8Array(await r.arrayBuffer()), text = new TextDecoder().decode(buf)
      const out = await server.handle({ method: r.method, url: r.url, headers: Object.fromEntries(r.headers), body: text })
      if (hit) throw new TypeError('antwoord kwijt')
      return new Response(out.status === 204 ? null : JSON.stringify(out.body), { status: out.status, headers: { 'content-type': 'application/json' } })
    } },
  })
  const db = new HatsaDb(user + '-' + Math.random()); Object.assign(db, { userId: user }); phones.push(db)
  return { db, net, sync: new Sync(db, client), user }
}
type Phone = ReturnType<typeof phone>

const kg = (weight_kg: number, reps: number) => ({ ...NO_VALUES, weight_kg, reps })
const full = async (p: Phone, id: string) => (await load(p.db, [(await p.db.workouts.get(id))!]))[0]
const squat = async (p: Phone) => (await p.db.exercises.filter((e) => e.name === 'Squat').first())!.id
const count = async (table: string, where = 'true') => Number((await t.db.query<{ n: number }>(`select count(*) n from ${table} where ${where}`)).rows[0].n)
const start = async (p: Phone, partnerId?: string) => startWorkout(p.db, { title: 'Legday', exerciseIds: [await squat(p)], partnerId })

beforeEach(async () => { t = await freshDb(); server = new FakeSupabase(t.as); phones = [] })
afterEach(async () => { for (const p of phones) await p.delete(); await t.db.close() })

it('haalt oefeningen en sjablonen op', async () => {
  const p = phone(A); await p.sync.run()
  expect(p.sync.state).toBe('idle')
  expect(await p.db.exercises.count()).toBe(47)
  expect(await p.db.templates.where('user_id').equals(A).count()).toBe(6)
})

it('training zonder internet komt later volledig en één keer aan', async () => {
  const p = phone(A); await p.sync.run(); p.net.mode = 'uit'
  const id = await start(p)
  for (let i = 0; i < 4; i++) { await saveSet(p.db, (await full(p, id)).items[0], kg(80 + i, 8)); await p.sync.run() }
  await finish(p.db, [await full(p, id)])
  expect(p.sync.state).toBe('offline'); expect(await count('workouts')).toBe(0); expect(await p.db.pending()).toBe(6)
  p.net.mode = 'aan'; await Promise.all([p.sync.run(), p.sync.run()]); await p.sync.run()
  expect([await count('workouts', 'ended_at is not null'), await count('workout_exercises'), await count('workout_sets')]).toEqual([1, 1, 4])
  expect(await p.db.pending()).toBe(0)
})

it('een kwijtgeraakt antwoord geeft geen dubbele sets, bij elke stap', async () => {
  const p = phone(A); await p.sync.run()
  const id = await start(p); await saveSet(p.db, (await full(p, id)).items[0], kg(80, 8))
  for (const only of ['/workouts', '/workout_exercises', '/workout_sets']) { p.net.mode = 'antwoord kwijt'; p.net.only = only; await p.sync.run(); expect(p.sync.state).toBe('offline') }
  p.net.mode = 'aan'; await p.sync.run()
  expect([await count('workouts'), await count('workout_exercises'), await count('workout_sets')]).toEqual([1, 1, 1]); expect(await p.db.pending()).toBe(0)
})

it('een wijziging tijdens het versturen gaat niet verloren', async () => {
  const p = phone(A); await p.sync.run()
  const id = await start(p); await saveSet(p.db, (await full(p, id)).items[0], kg(80, 8))
  const busy = p.sync.run(); const set = (await full(p, id)).items[0].sets[0]
  await saveSet(p.db, (await full(p, id)).items[0], kg(85, 8), set.id)
  await busy; await p.sync.run()
  expect(await count('workout_sets', 'weight_kg = 85')).toBe(1); expect((await full(p, id)).items[0].sets[0].weight_kg).toBe(85)
})

it('de ander ziet de training, ook als die pas uren later binnenkomt', async () => {
  const a = phone(A), b = phone(B); await a.sync.run(); await b.sync.run()
  a.net.mode = 'uit'; const old = await start(a)
  await saveSet(a.db, (await full(a, old)).items[0], kg(80, 8))
  await a.db.workouts.update(old, { client_updated_at: '2026-01-01T00:00:00Z', started_at: '2026-01-01T00:00:00Z' })
  await start(b); await b.sync.run(); await b.sync.run()
  a.net.mode = 'aan'; await a.sync.run(); await b.sync.run()
  expect((await full(b, old)).items[0].sets[0].weight_kg).toBe(80)
})

it('gezamenlijke sessie op één telefoon levert beide accounts de juiste sets', async () => {
  const a = phone(A), b = phone(B); await a.sync.run(); await b.sync.run(); a.net.mode = 'uit'
  const id = await start(a, B), me = await a.db.workouts.get(id)
  const pair = async (p: Phone): Promise<[FullWorkout, FullWorkout]> => {
    const ws = await load(p.db, await p.db.workouts.where('joint_id').equals(me!.joint_id!).toArray())
    return [ws.find((w) => w.user_id === A)!, ws.find((w) => w.user_id === B)!]
  }
  for (let i = 0; i < 3; i++) {
    const [mine, theirs] = await pair(a)
    await saveSet(a.db, mine.items[0], kg(90, 8)); await saveSet(a.db, twin(mine.items[0], theirs)!, kg(50, 10))
  }
  const bench = (await a.db.exercises.filter((e) => e.name === 'Bench Press').first())!.id
  await addExercise(a.db, await pair(a), bench)
  await finish(a.db, await pair(a)); a.net.mode = 'aan'; await a.sync.run(); await b.sync.run()
  const [mine, theirs] = await pair(b)
  expect(mine.items[0].sets.map((s) => [s.weight_kg, s.entered_by])).toEqual(Array(3).fill([90, A]))
  expect(theirs.items[0].sets.map((s) => [s.weight_kg, s.entered_by])).toEqual(Array(3).fill([50, A]))
  expect(theirs.items).toHaveLength(2); expect(await activeWorkout(b.db)).toBeNull()
  // B verbetert daarna een set in de eigen training, en A ziet dat
  await saveSet(b.db, theirs.items[0], kg(52.5, 10), theirs.items[0].sets[0].id); await b.sync.run(); await a.sync.run()
  expect((await pair(a))[1].items[0].sets[0]).toMatchObject({ weight_kg: 52.5, entered_by: A, updated_by: B })
  expect(b.sync.state).toBe('idle')
})

it('weggooien van een gezamenlijke sessie laat bij de ander geen lopende training achter', async () => {
  const a = phone(A), b = phone(B); await a.sync.run()
  const id = await start(a, B), j = (await a.db.workouts.get(id))!.joint_id!
  await a.sync.run(); await discard(a.db, await load(a.db, await a.db.workouts.where('joint_id').equals(j).toArray())); await a.sync.run(); await b.sync.run()
  expect(await activeWorkout(a.db)).toBeNull(); expect(await activeWorkout(b.db)).toBeNull(); expect(a.sync.refused).toBe(0)
})

it('één geweigerde rij houdt de rest niet tegen', async () => {
  const p = phone(A); await p.sync.run(); const id = await start(p)
  await saveSet(p.db, (await full(p, id)).items[0], kg(80, 8)); await saveSet(p.db, (await full(p, id)).items[0], kg(9999, 8))
  await p.sync.run()
  expect(p.sync.state).toBe('error'); expect(p.sync.refused).toBe(1); expect(await count('workout_sets')).toBe(1); expect(await p.db.pending()).toBe(1)
})

it('verwijderen, eigen oefening, sjabloon en vorige keer', async () => {
  const p = phone(A), b = phone(B); await p.sync.run(); await b.sync.run()
  const first = await start(p); await saveSet(p.db, (await full(p, first)).items[0], kg(80, 8)); await finish(p.db, [await full(p, first)])
  await new Promise((r) => setTimeout(r, 5))
  const second = await start(p), w = await full(p, second)
  expect((await previousSets(p.db, w, w.items[0].exercise_id)).map((s) => s.weight_kg)).toEqual([80])
  expect(await previousSets(p.db, { ...w, user_id: B }, w.items[0].exercise_id)).toEqual([])
  await remove(p.db, 'workouts', first)
  expect(await previousSets(p.db, w, w.items[0].exercise_id)).toEqual([])
  const ex = { id: crypto.randomUUID(), owner_id: A, name: 'Landmine Press', muscle_group: 'schouders', kind: 'weight_reps', per_dumbbell: false, archived: false }
  await p.db.add('exercises', ex); await p.sync.run(); await p.db.change('exercises', ex.id, { name: 'Landmine' }); await p.sync.run(); await b.sync.run()
  expect((await b.db.exercises.get(ex.id))!.name).toBe('Landmine')
  const core = (await p.db.templates.filter((x) => x.name === 'Core' && x.user_id === A).first())!
  await p.db.templates.delete(core.id); await p.db.tombstones.put({ id: core.id, table: 'templates' })
  await p.sync.run(); await b.sync.run()
  expect(await p.db.templates.get(core.id)).toBeUndefined(); expect(await count('templates')).toBe(11)
  expect((await b.db.workouts.get(first))!.deleted_at).not.toBeNull(); expect(p.sync.refused).toBe(0)
})

it('een foto wacht op internet en komt één keer aan', async () => {
  const p = phone(A); await p.sync.run(); const id = await start(p), path = `${A}/${id}/f.jpg`
  await p.db.blobs.put({ path, blob: new Blob(['foto'], { type: 'image/jpeg' }) })
  await p.db.add('workout_photos', { id: crypto.randomUUID(), workout_id: id, user_id: A, storage_path: path, width: 1, height: 1 } as { id: string })
  p.net.mode = 'antwoord kwijt'; p.net.only = '/storage/'; await p.sync.run(); expect(p.sync.state).toBe('offline')
  p.net.mode = 'aan'; await p.sync.run()
  expect([p.sync.state, server.files.size, await count('workout_photos')]).toEqual(['idle', 1, 1])
})

it('import: geen dubbelen, onduidelijk alleen na akkoord, terug te draaien en opnieuw te doen', async () => {
  const p = phone(A), b = phone(B); await p.sync.run()
  const file = parse(JSON.stringify({ format: 'hatsa-import', version: 1, source: 'test', people: { Anna: [
    { date: '2026-01-09', title: 'Legday', exercises: [{ slug: 'squat', sets: [{ weight_kg: 40, reps: 10 }, { weight_kg: 45, reps: 8 }] }, { slug: 'walking-lunge', sets: [{ weight_kg: 10 }] }, { slug: 'plank', sets: [{ duration_s: 30 }], check: 'onzeker' }] },
    { date: '2026-01-14', title: 'Upper body', minutes: 45, exercises: [{ slug: 'assisted-pull-up', sets: [{ weight_kg: 27, reps: 8 }] }] }] } }))
  const go = async (checked: string[] = []) => { const s = await plan(p.db, file, 'Anna'); const n = await run(p.db, 'test', s, new Set(checked)); await p.sync.run(); return n }
  const live = () => count('workout_sets s join workout_exercises e on e.id = s.workout_exercise_id join workouts w on w.id = e.workout_id', 's.deleted_at is null and e.deleted_at is null and w.deleted_at is null')
  expect(await go()).toBe(2); expect(await live()).toBe(4); expect(p.sync.refused).toBe(0)
  expect(await count('workouts', "ended_at - started_at = interval '45 minutes'")).toBe(1)
  expect(await go()).toBe(0); expect([await count('workouts'), await live()]).toEqual([2, 4])
  await undo(p.db); await p.sync.run(); expect(await live()).toBe(0)
  const plank = (await plan(p.db, file, 'Anna'))[0].lines[2].key
  expect(await go([plank])).toBe(2); expect([await count('workouts'), await live(), (await imported(p.db)).length]).toEqual([2, 5, 2])
  await b.sync.run(); expect(await b.db.workouts.count()).toBe(2)
  expect(() => parse('{"format":"iets"}')).toThrow(/geen importbestand/)
})

it('oefening aanpassen: oude sets blijven, sjabloon gaat mee, terug kan ook, de ander merkt niets', async () => {
  const p = phone(A), b = phone(B); await p.sync.run(); await b.sync.run()
  const calf = (await p.db.exercises.toArray()).find((e) => e.slug === 'standing-calf-raise')!, legs = (await p.db.template_exercises.toArray()).filter((t) => t.exercise_id === calf.id)
  const template = (await p.db.templates.toArray()).find((t) => t.user_id === A && legs.some((l) => l.template_id === t.id))!
  const log = async (exerciseId: string, v: object) => {
    const id = await startWorkout(p.db, { title: 'x', exerciseIds: [exerciseId] }), get = async () => (await load(p.db, [(await p.db.workouts.get(id))!]))[0]
    await saveSet(p.db, (await get()).items[0], { ...NO_VALUES, ...v }); await finish(p.db, [await get()]); return get
  }
  const old = await log(calf.id, { weight_kg: 40, reps: 12 }), base = { name: calf.name, muscle_group: calf.muscle_group, per_dumbbell: false }
  const running = await startWorkout(p.db, { title: 'nu', exerciseIds: [calf.id] })
  const mine = await editExercise(p.db, calf.id, { ...base, kind: 'duration' }); await p.sync.run(); expect(p.sync.refused).toBe(0)
  expect(mine).not.toBe(calf.id); expect((await old()).items[0]).toMatchObject({ exercise_id: calf.id, sets: [{ weight_kg: 40, reps: 12 }] })
  expect((await p.db.workout_exercises.where('workout_id').equals(running).first())!.exercise_id).toBe(mine)
  const used = async (t: string) => (await p.db.template_exercises.where('template_id').equals(t).toArray()).map((x) => x.exercise_id)
  expect(await used(template.id)).toContain(mine); expect(await used(template.id)).not.toContain(calf.id)
  await b.sync.run(); const seen = async (x: typeof p, id: string) => choices(await x.db.exercises.toArray(), id).filter((e) => e.name === calf.name).map((e) => e.id)
  expect([await seen(p, A), await seen(b, B)]).toEqual([[mine], [calf.id]])
  expect((await b.db.template_exercises.toArray()).filter((t) => t.exercise_id === calf.id).length).toBe(1)
  // alleen hernoemen: geschiedenis verhuist mee
  await log(mine, { duration_s: 45 }); expect(await editExercise(p.db, mine, { ...base, name: 'Calf hold', kind: 'duration' })).toBe(mine)
  await editExercise(p.db, mine, { ...base, kind: 'duration' }); expect(await editExercise(p.db, mine, { ...base, kind: 'weight_reps' })).toBe(calf.id)
  expect(await seen(p, A)).toEqual([calf.id]); expect(await used(template.id)).toContain(calf.id)
  const renamed = await editExercise(p.db, calf.id, { ...base, name: 'Kuiten staand', kind: 'weight_reps' }); expect((await old()).items[0].exercise_id).toBe(renamed)
  await p.sync.run(); expect([p.sync.state, p.sync.refused, await p.db.pending()]).toEqual(['idle', 0, 0])
})

// Alleen op de computer waar het privébestand staat
it.skipIf(!existsSync('prive/hatsa-import.json'))('het echte importbestand komt voor beide personen volledig aan', async () => {
  const file = parse(readFileSync('prive/hatsa-import.json', 'utf8')), names = Object.keys(file.people)
  for (const [i, user] of [A, B].entries()) {
    const p = phone(user); await p.sync.run()
    const s = await plan(p.db, file, names[i]), all = new Set(s.flatMap((x) => x.lines.map((l) => l.key)))
    expect(await run(p.db, file.source, s, all)).toBe(file.people[names[i]].length); await p.sync.run()
    expect([p.sync.state, p.sync.refused, await p.db.pending()]).toEqual(['idle', 0, 0])
    expect(await count('workout_sets s join workout_exercises e on e.id = s.workout_exercise_id join workouts w on w.id = e.workout_id', `w.user_id = '${user}'`)).toBe(file.people[names[i]].flatMap((x) => x.exercises.flatMap((e) => e.sets)).length)
  }
})

it('reactie zonder internet komt later één keer aan, geeft de ander een melding en is weer te wissen', async () => {
  const a = phone(A), b = phone(B); await a.sync.run(); await b.sync.run()
  const id = await start(b), on = { workout_id: id }; await saveSet(b.db, (await full(b, id)).items[0], kg(50, 8)); await finish(b.db, [await full(b, id)]); await b.sync.run(); await a.sync.run()
  a.net.mode = 'uit'; await addComment(a.db, on, '  Knap gedaan!  '); await addComment(a.db, on, '   '); await a.sync.run(); expect(await a.db.pending()).toBe(1)
  a.net.mode = 'antwoord kwijt'; await a.sync.run(); a.net.mode = 'aan'; await a.sync.run(); expect(await a.db.pending()).toBe(0); expect(await count('comments')).toBe(1)
  await b.sync.run(); expect(await commentNotices(a.db)).toEqual([]); expect(await commentNotices(b.db)).toMatchObject([{ by: A, about: 'Legday', body: 'Knap gedaan!', to: `/sessie/${id}?reacties=1`, unread: true }])
  await markSeen(b.db, await commentsOn(b.db, on)); expect((await commentNotices(b.db))[0].unread).toBe(false)
  await removeComment(a.db, (await commentsOn(a.db, on))[0].id); await a.sync.run(); await b.sync.run(); expect(await commentNotices(b.db)).toEqual([]); expect(await count('comments', `body <> ''`)).toBe(0)
})
it('zonder migratie 0006 werkt de rest gewoon', async () => {
  await t.db.exec('drop table public.comments cascade'); const p = phone(A); await p.sync.run(); expect(p.sync.state).toBe('idle'); expect(await p.db.meta.get('reacties-aan')).toBeUndefined()
})
