import type { HatsaDb } from './db'
import { NO_VALUES, setText } from './training'
import type { Exercise, SetValues, Workout } from './types'

/** Bestandsvorm voor oude trainingen. `check` = onduidelijk; wordt alleen meegenomen als je hem aanvinkt. */
export type ImportExercise = { slug: string; sets: Partial<SetValues>[]; check?: string }
export type ImportSession = { date: string; title: string; notes?: string; minutes?: number; exercises: ImportExercise[] }
export type ImportFile = { format: 'hatsa-import'; version: 1; source: string; people: Record<string, ImportSession[]> }

export type PlannedLine = { key: string; exercise: Exercise; sets: SetValues[]; text: string; check?: string }
export type PlannedSession = { id: string; date: string; title: string; notes: string; minutes: number; state: 'nieuw' | 'bestaat'; lines: PlannedLine[] }

/** Vast id uit een tekst: hetzelfde bestand geeft altijd dezelfde id's, dus nooit dubbelen. */
async function fixedId(text: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hatsa-import|${text}`))).slice(0, 16)
  h[6] = (h[6] & 0x0f) | 0x80; h[8] = (h[8] & 0x3f) | 0x80
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

const LIMITS: Record<keyof SetValues, number> = { weight_kg: 1000, reps: 1000, duration_s: 86400, level: 100, floors: 10000, speed_kmh: 50, incline_pct: 50 }

export function parse(text: string): ImportFile {
  const bad = (why: string): never => { throw new Error(why) }
  let f: ImportFile
  try { f = JSON.parse(text) } catch { return bad('Dit is geen importbestand van Hatsa!.') }
  if (f?.format !== 'hatsa-import' || f.version !== 1 || !f.source || !f.people) return bad('Dit is geen importbestand van Hatsa!.')
  for (const sessions of Object.values(f.people)) for (const s of sessions) {
    if (!/^\d{4}-\d\d-\d\d$/.test(s.date) || Number.isNaN(Date.parse(s.date)) || !s.exercises?.length) bad(`Training zonder geldige datum of oefening: ${s.date}`)
    if (s.minutes !== undefined && !(s.minutes > 0 && s.minutes <= 1440)) bad(`Onmogelijke duur op ${s.date}`)
    for (const e of s.exercises) for (const v of e.sets) for (const [k, n] of Object.entries(v))
      if (!(k in LIMITS) || (n !== null && (typeof n !== 'number' || n < 0 || n > LIMITS[k as keyof SetValues]))) bad(`Onmogelijke waarde op ${s.date}: ${k} ${n}`)
  }
  return f
}

export async function plan(db: HatsaDb, file: ImportFile, person: string): Promise<PlannedSession[]> {
  const catalog = new Map((await db.exercises.toArray()).map((e) => [e.slug, e]))
  return Promise.all((file.people[person] ?? []).map(async (s) => {
    const id = await fixedId(`${db.userId}|${file.source}|${s.date}`), old = await db.workouts.get(id)
    const lines = s.exercises.map((e, i) => {
      const exercise = catalog.get(e.slug)
      if (!exercise) throw new Error(`Onbekende oefening: ${e.slug}. Maak eerst verbinding met internet.`)
      const sets = e.sets.map((v) => ({ ...NO_VALUES, ...v }))
      return { key: `${id}|${i}`, exercise, sets, check: e.check, text: sets.map((x) => setText(exercise.kind, x)).join(', ') }
    })
    return { id, date: s.date, title: s.title, notes: s.notes ?? '', minutes: s.minutes ?? 0, state: old && !old.deleted_at ? 'bestaat' as const : 'nieuw' as const, lines }
  }))
}

const EPOCH = { client_updated_at: new Date(0).toISOString(), deleted_at: null }

/** Slaat alleen nieuwe trainingen op, in één keer of helemaal niet. Bestaande blijven precies zoals ze zijn. */
export async function run(db: HatsaDb, batch: string, sessions: PlannedSession[], checked: Set<string>) {
  const rows = await Promise.all(sessions.filter((s) => s.state === 'nieuw').map(async (s) => {
    const lines = s.lines.filter((l) => !l.check || checked.has(l.key))
    return { s, lines: await Promise.all(lines.map(async (l) => ({ l, id: await fixedId(l.key), sets: await Promise.all(l.sets.map(async (v, k) => ({ v, id: await fixedId(`${l.key}|${k}`) }))) }))) }
  }))
  let made = 0
  await db.transaction('rw', db.workouts, db.workout_exercises, db.workout_sets, async () => {
    // change() geeft een nieuwe tijd, zodat ook een eerder teruggedraaide import weer terugkomt
    const put = async (t: 'workouts' | 'workout_exercises' | 'workout_sets', id: string, row: object) => {
      if (!(await db.rows(t).get(id))) await db.rows(t).add({ ...EPOCH, ...row, id, _dirty: 1, _rev: 0 } as never)
      await db.change(t, id, { ...row, deleted_at: null })
    }
    for (const { s, lines } of rows) {
      if (!lines.length) continue
      made++
      const at = new Date(`${s.date}T11:00:00Z`).toISOString()
      const w: Partial<Workout> = { user_id: db.userId, joint_id: null, created_by: db.userId, template_id: null, title: s.title, notes: s.notes, started_at: at, ended_at: new Date(Date.parse(at) + s.minutes * 60_000).toISOString(), import_batch: batch }
      await put('workouts', s.id, w)
      const keep = new Set(lines.map((x) => x.id))
      for (const old of await db.workout_exercises.where('workout_id').equals(s.id).toArray()) if (!keep.has(old.id) && !old.deleted_at) await db.change('workout_exercises', old.id, { deleted_at: new Date().toISOString() })
      for (const [position, { l, id, sets }] of lines.entries()) {
        await put('workout_exercises', id, { workout_id: s.id, exercise_id: l.exercise.id, position, skipped: false })
        const ids = new Set(sets.map((x) => x.id))
        for (const old of await db.workout_sets.where('workout_exercise_id').equals(id).toArray()) if (!ids.has(old.id) && !old.deleted_at) await db.change('workout_sets', old.id, { deleted_at: new Date().toISOString() })
        for (const [k, x] of sets.entries()) await put('workout_sets', x.id, { workout_exercise_id: id, position: k, ...x.v, logged_at: at, entered_by: db.userId, updated_by: db.userId })
      }
    }
  })
  return made
}

export const imported = (db: HatsaDb) => db.workouts.where('user_id').equals(db.userId).filter((w) => !!w.import_batch && !w.deleted_at).toArray()

export async function undo(db: HatsaDb) {
  await db.transaction('rw', db.workouts, async () => {
    for (const w of await imported(db)) await db.change('workouts', w.id, { deleted_at: new Date().toISOString() })
  })
}
