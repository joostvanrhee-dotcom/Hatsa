import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { A, B, freshDb, uid } from './harness'

let t: Awaited<ReturnType<typeof freshDb>>
const DENIED = /permission denied|row-level security/

async function solo(user: string) {
  const w = uid(), we = uid(), s = uid()
  await t.as(user, `insert into workouts (id, user_id, title, started_at) values ($1, $2, 'Legday', now())`, [w, user])
  await t.as(user, `insert into workout_exercises (id, workout_id, exercise_id) select $1, $2, id from exercises where slug = 'squat'`, [we, w])
  await t.as(user, `insert into workout_sets (id, workout_exercise_id, weight_kg, reps) values ($1, $2, 60.5, 8)`, [s, we])
  return { w, we, s }
}

async function joint() {
  const j = uid(), wa = uid(), wb = uid(), we = uid(), s = uid()
  await t.as(A, `insert into joint_sessions (id, created_by, partner_id) values ($1, $2, $3)`, [j, A, B])
  await t.as(A, `insert into workouts (id, user_id, joint_id, started_at) values ($1, $2, $4, now()), ($3, $5, $4, now())`, [wa, A, wb, j, B])
  await t.as(A, `insert into workout_exercises (id, workout_id, exercise_id) select $1, $2, id from exercises where slug = 'squat'`, [we, wb])
  await t.as(A, `insert into workout_sets (id, workout_exercise_id, weight_kg, reps) values ($1, $2, 40, 10)`, [s, we])
  return { j, wa, wb, we, s }
}

beforeEach(async () => { t = await freshDb() }, 60_000)
afterEach(() => t.db.close())

describe('accounts', () => {
  it('geeft elk account een profiel en eigen sjablonen', async () => {
    const p = await t.as(A, `select display_name from profiles order by display_name`)
    expect(p.rows.map((r) => r.display_name)).toEqual(['Anna', 'Bo'])
    const s = await t.as(A, `select t.name, count(*)::int n from templates t join template_exercises e on e.template_id = t.id where user_id = $1 group by t.name, t.position order by t.position`, [B])
    expect(s.rows.map((r) => [r.name, r.n])).toEqual([['Legday', 7], ['Upper body', 7], ['Full body', 6], ['Core', 5], ['Stairmaster', 1], ['Incline walking', 1]])
  })
  it('werkt ook als de accounts er eerder waren dan de migratie', async () => {
    const t2 = await freshDb({ usersBefore: true })
    expect((await t2.as(A, `select * from templates where user_id = $1`, [A])).rows).toHaveLength(6)
  })
  it('weigert een derde account', async () => {
    await expect(t.db.exec(`insert into auth.users (id, email) values ('${uid()}', 'c@example.com')`)).rejects.toThrow(/al twee accounts/)
  })
  it('een account zonder profiel ziet niets', async () => {
    await solo(A)
    const x = uid()
    for (const tbl of ['profiles', 'exercises', 'templates', 'workouts', 'workout_sets'])
      expect((await t.as(x, `select * from ${tbl}`)).rows).toEqual([])
  })
  it('een account met trainingen kan niet per ongeluk worden verwijderd', async () => {
    await solo(A)
    await expect(t.db.exec(`delete from auth.users where id = '${A}'`)).rejects.toThrow(/foreign key/)
    await t.db.exec(`delete from auth.users where id = '${B}'`)
  })
})

describe('bezoeker zonder login', () => {
  it('kan geen enkele tabel lezen of beschrijven', async () => {
    const tables = (await t.db.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public'`)).rows
    expect(tables.length).toBe(14)
    for (const { tablename } of tables) {
      await expect(t.as('anon', `select 1 from ${tablename}`), tablename).rejects.toThrow(DENIED)
      await expect(t.as('anon', `delete from ${tablename}`), tablename).rejects.toThrow(DENIED)
    }
  })
  it('kan alleen ping aanroepen, en coach_read dat zonder sleutel niets geeft', async () => {
    expect((await t.as('anon', `select ping() as ok`)).rows[0].ok).toBe(true)
    const fns = (await t.db.query<{ f: string }>(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`)).rows
    expect(fns.map((r) => r.f).sort()).toEqual(['coach_read(text,date,date)', 'ping()'])
  })
  it('ziet geen foto\'s', async () => {
    await t.as(A, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${A}/w/1.jpg`])
    expect((await t.as('anon', `select * from storage.objects`)).rows).toEqual([])
  })
  it('RLS staat op elke tabel aan', async () => {
    expect((await t.db.query(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and relkind = 'r' and not relrowsecurity`)).rows).toEqual([])
  })
})

describe('elkaars trainingen', () => {
  it('A leest de training van B, maar kan er niets aan wijzigen', async () => {
    const { w, we, s } = await solo(B)
    expect((await t.as(A, `select weight_kg from workout_sets where id = $1`, [s])).rows[0].weight_kg).toBe('60.50')
    expect((await t.as(A, `update workouts set title = 'x' where id = $1`, [w])).count).toBe(0)
    expect((await t.as(A, `update workout_exercises set skipped = true where id = $1`, [we])).count).toBe(0)
    expect((await t.as(A, `update workout_sets set reps = 1 where id = $1`, [s])).count).toBe(0)
    await expect(t.as(A, `delete from workouts where id = $1`, [w])).rejects.toThrow(DENIED)
    await expect(t.as(A, `insert into workout_sets (id, workout_exercise_id, reps) values ($1, $2, 1)`, [uid(), we])).rejects.toThrow(DENIED)
    await expect(t.as(A, `insert into workouts (id, user_id, started_at) values ($1, $2, now())`, [uid(), B])).rejects.toThrow(DENIED)
  })
  it('A kan een training van B niet kapen via een upsert', async () => {
    const { w } = await solo(B)
    await expect(t.as(A, `insert into workouts (id, user_id, title, started_at) values ($1, $2, 'x', now())
      on conflict (id) do update set title = excluded.title, user_id = excluded.user_id`, [w, A])).rejects.toThrow(DENIED)
  })
  it('A kan een losse training van B niet achteraf gezamenlijk maken', async () => {
    const { w } = await solo(B); const { j } = await joint()
    expect((await t.as(A, `update workouts set joint_id = $2 where id = $1`, [w, j])).count).toBe(0)
  })
  it('sjablonen, oefeningen en profiel van de ander zijn alleen-lezen', async () => {
    expect((await t.as(A, `update templates set name = 'x' where user_id = $1`, [B])).count).toBe(0)
    expect((await t.as(A, `delete from template_exercises where template_id in (select id from templates where user_id = $1)`, [B])).count).toBe(0)
    expect((await t.as(A, `update exercises set name = 'x'`)).count).toBe(0)
    expect((await t.as(A, `update profiles set share_weight = true where id = $1`, [B])).count).toBe(0)
  })
  it('foto\'s: beiden lezen, alleen eigen map schrijven', async () => {
    await t.as(B, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${B}/w/1.jpg`])
    expect((await t.as(A, `select * from storage.objects`)).rows).toHaveLength(1)
    await expect(t.as(A, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [`${B}/w/2.jpg`])).rejects.toThrow(DENIED)
    expect((await t.as(A, `delete from storage.objects`)).count).toBe(0)
  })
})

describe('gezamenlijke sessie', () => {
  it('A voert sets van B in; zichtbaar wie dat deed', async () => {
    const { s, wb } = await joint()
    const r = await t.as(B, `select w.user_id, s.entered_by from workout_sets s join workout_exercises e on e.id = s.workout_exercise_id join workouts w on w.id = e.workout_id where s.id = $1`, [s])
    expect(r.rows[0]).toEqual({ user_id: B, entered_by: A })
    expect((await t.as(A, `update workout_sets set reps = 12 where id = $1`, [s])).count).toBe(1)
    expect((await t.as(A, `update workouts set ended_at = now() + interval '1 hour' where id = $1`, [wb])).count).toBe(1)
  })
  it('B kan een door A gemaakte rij opnieuw opslaan; herkomst blijft A', async () => {
    const { s, we, wb, j } = await joint()
    await t.as(B, `insert into workout_sets (id, workout_exercise_id, reps, entered_by, updated_by) values ($1, $2, 11, $3, $3)
      on conflict (id) do update set reps = excluded.reps, entered_by = excluded.entered_by`, [s, we, B])
    expect((await t.as(B, `select reps, entered_by, updated_by from workout_sets where id = $1`, [s])).rows[0]).toEqual({ reps: 11, entered_by: A, updated_by: B })
    await t.as(B, `insert into workouts (id, user_id, joint_id, title, started_at) values ($1, $2, $3, 'Benen', now())
      on conflict (id) do update set title = excluded.title, created_by = excluded.created_by`, [wb, B, j])
    expect((await t.as(B, `select title, created_by from workouts where id = $1`, [wb])).rows[0]).toEqual({ title: 'Benen', created_by: A })
  })
  it('geeft geen toegang tot andere sessies van B', async () => {
    const { we } = await joint(); const other = await solo(B); const own = await solo(A)
    expect((await t.as(A, `update workout_sets set reps = 1 where id = $1`, [other.s])).count).toBe(0)
    // een set verhuizen naar een andere sessie heeft geen effect
    await t.as(A, `update workout_sets set workout_exercise_id = $2 where id = $1`, [own.s, we])
    expect((await t.as(A, `select workout_exercise_id x from workout_sets where id = $1`, [own.s])).rows[0].x).toBe(own.we)
  })
  it('A kan de sessie van B niet verwijderen, B zelf wel', async () => {
    const { wb } = await joint()
    const del = `update workouts set deleted_at = now(), client_updated_at = now() where id = $1`
    const get = async () => (await t.as(B, `select deleted_at from workouts where id = $1`, [wb])).rows[0].deleted_at
    await t.as(A, del, [wb]); expect(await get()).toBeNull()
    await t.as(B, del, [wb]); expect(await get()).not.toBeNull()
  })
})

describe('synchroniseren', () => {
  const up = `insert into workout_sets (id, workout_exercise_id, reps, client_updated_at) values ($1, $2, $3, now() - $4::interval)
    on conflict (id) do update set reps = excluded.reps, client_updated_at = excluded.client_updated_at`
  it('twee keer versturen geeft één set', async () => {
    const { we } = await solo(A); const id = uid()
    await t.as(A, up, [id, we, 5, '1 minute']); await t.as(A, up, [id, we, 5, '1 minute'])
    expect((await t.as(A, `select count(*)::int n from workout_sets where id = $1`, [id])).rows[0].n).toBe(1)
  })
  it('een oude wijziging overschrijft geen nieuwere', async () => {
    const { we } = await solo(A); const id = uid()
    await t.as(A, up, [id, we, 8, '1 minute']); await t.as(A, up, [id, we, 5, '1 hour'])
    expect((await t.as(A, `select reps from workout_sets where id = $1`, [id])).rows[0].reps).toBe(8)
  })
  it('een telefoon met een klok in de toekomst blokkeert latere wijzigingen niet', async () => {
    const { we } = await solo(A); const id = uid()
    await t.as(A, up, [id, we, 8, '-2 days']); await t.as(A, up, [id, we, 9, '0 seconds'])
    expect((await t.as(A, `select reps from workout_sets where id = $1`, [id])).rows[0].reps).toBe(9)
  })
})

describe('privé en extern', () => {
  it('lichaamsgewicht is alleen zichtbaar als de ander deelt', async () => {
    await t.as(B, `insert into body_weights (id, user_id, measured_on, weight_kg) values ($1, $2, '2027-01-01', 70)`, [uid(), B])
    const see = async () => (await t.as(A, `select * from body_weights`)).rows.length
    expect(await see()).toBe(0)
    await t.as(B, `update profiles set share_weight = true where id = $1`, [B]); expect(await see()).toBe(1)
    expect((await t.as(A, `update body_weights set weight_kg = 60`)).count).toBe(0)
    await t.as(B, `update profiles set share_weight = false where id = $1`, [B]); expect(await see()).toBe(0)
  })
  it('zelf ingevoerde activiteiten wel, Garmin-rijen niet te schrijven vanuit de app', async () => {
    const ins = `insert into external_activities (user_id, source, external_id, sport, started_at) values ($1, $2, 'x1', 'running', now())`
    await t.as(A, ins, [A, 'manual'])
    await expect(t.as(A, ins, [A, 'manual'])).rejects.toThrow(/unique/)
    await expect(t.as(A, ins, [A, 'garmin'])).rejects.toThrow(DENIED)
    await expect(t.as(A, ins, [B, 'manual'])).rejects.toThrow(DENIED)
    expect((await t.as(B, `select sport from external_activities`)).rows).toHaveLength(1)
    await expect(t.as(B, `select raw from external_activities`)).rejects.toThrow(DENIED)
  })
})

it('reacties: allebei lezen, alleen eigen reacties schrijven en wissen', async () => {
  const [w, c] = [uid(), uid()]
  await t.as(B, `insert into workouts (id, user_id, title, started_at) values ($1, $2, 'Legday', now())`, [w, B])
  const add = (who: string, id: string, by: string, body: string, on: string | null = w) => t.as(who, `insert into comments (id, user_id, workout_id, body, written_at) values ($1, $2, $3, $4, now() + interval '1 day')`, [id, by, on, body])
  await add(A, c, A, 'Lekker bezig')
  await expect(add(A, uid(), B, 'namens Bo')).rejects.toThrow(DENIED); await expect(add('anon', uid(), A, 'x')).rejects.toThrow(DENIED); await expect(t.as('anon', `select * from comments`)).rejects.toThrow(DENIED)
  for (const bad of ['', '   ', 'a'.repeat(501)]) await expect(add(A, uid(), A, bad)).rejects.toThrow()
  await expect(add(A, uid(), A, 'nergens bij', null)).rejects.toThrow()
  expect((await t.as(B, `select body, written_at <= now() ok from comments`)).rows).toEqual([{ body: 'Lekker bezig', ok: true }])
  // Bo kan de reactie van Anna niet aanpassen of wissen, en Anna de tekst niet meer veranderen
  await t.as(B, `update comments set body = 'nep', deleted_at = now()`); await t.as(A, `update comments set body = 'anders'`)
  expect((await t.db.query<any>(`select body, deleted_at from comments`)).rows).toEqual([{ body: 'Lekker bezig', deleted_at: null }]); await expect(t.as(A, `delete from comments`)).rejects.toThrow(DENIED)
  await t.as(A, `update comments set deleted_at = now()`); await t.as(A, `update comments set deleted_at = null, body = 'terug'`)
  const [row] = (await t.db.query<any>(`select body, deleted_at from comments`)).rows; expect(row.body).toBe(''); expect(row.deleted_at).not.toBeNull()
})

it('ongesteld: alleen zelf te lezen en te schrijven, ook niet door de ander bij een gezamenlijke training', async () => {
  const [w, x, j, wa, wb] = [uid(), uid(), uid(), uid(), uid()]
  for (const [id, who] of [[w, B], [x, A]]) await t.as(who, `insert into workouts (id, user_id, started_at) values ($1, $2, now())`, [id, who])
  await t.as(A, `insert into joint_sessions (id, created_by, partner_id) values ($1, $2, $3)`, [j, A, B]); await t.as(A, `insert into workouts (id, user_id, joint_id, started_at) values ($1, $2, $4, now()), ($3, $5, $4, now())`, [wa, A, wb, j, B])
  const mark = (who: string, id: string, user: string) => t.as(who, `insert into period_marks (id, user_id, active) values ($1, $2, true)`, [id, user])
  await mark(B, w, B); await mark(B, wb, B)
  for (const [who, id, user] of [[A, x, B], [A, wb, A], [A, wb, B], [B, x, B], ['anon', w, B]]) await expect(mark(who, id, user)).rejects.toThrow()
  expect((await t.as(A, `select * from period_marks`)).rows).toEqual([]); expect((await t.as(B, `select id from period_marks`)).rows).toHaveLength(2); await expect(t.as('anon', `select * from period_marks`)).rejects.toThrow(DENIED)
  await t.as(A, `update period_marks set active = false`); expect((await t.db.query<any>(`select count(*)::int n from period_marks where active`)).rows[0].n).toBe(2)
  await t.as(B, `update period_marks set active = false, client_updated_at = now() - interval '1 day' where id = $1`, [w]); await expect(t.as(B, `delete from period_marks`)).rejects.toThrow(DENIED)
  expect((await t.db.query<any>(`select active from period_marks where id = $1`, [w])).rows[0].active).toBe(true) // een oude wijziging wint nooit
})
