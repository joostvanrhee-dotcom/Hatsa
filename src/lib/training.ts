import type { HatsaDb } from './db'
import { heaviest, nl } from './progress'
import type { Exercise, Kind, SetValues, Workout, WorkoutExercise, WorkoutSet } from './types'

// ------------------------------------------------------------ rekenen (zonder database)
export type FieldKey = keyof SetValues
export type FieldDef = { key: FieldKey; label: string; step: number; max: number; decimals: number; factor?: number; optional?: boolean }

export const isCardio = (k: Kind) => k === 'stairmaster' || k === 'incline_walk'
export const setWord = (k: Kind) => (isCardio(k) ? 'Blok' : 'Set')

export function fieldsFor(e: Pick<Exercise, 'kind' | 'per_dumbbell'>): FieldDef[] {
  const minutes: FieldDef = { key: 'duration_s', label: 'minuten', step: 1, max: 600, decimals: 1, factor: 60 }
  switch (e.kind) {
    case 'weight_reps': return [
      { key: 'weight_kg', label: e.per_dumbbell ? 'kg per dumbbell' : 'kg', step: e.per_dumbbell ? 1 : 2.5, max: 1000, decimals: 2 },
      { key: 'reps', label: 'reps', step: 1, max: 1000, decimals: 0 }]
    case 'bodyweight_reps': return [
      { key: 'reps', label: 'reps', step: 1, max: 1000, decimals: 0 },
      { key: 'weight_kg', label: 'extra kg', step: 2.5, max: 1000, decimals: 2, optional: true }]
    case 'assisted_reps': return [
      { key: 'weight_kg', label: 'kg hulp', step: 2.5, max: 1000, decimals: 2 }, { key: 'reps', label: 'reps', step: 1, max: 1000, decimals: 0 }]
    case 'duration': return [{ key: 'duration_s', label: 'seconden', step: 5, max: 7200, decimals: 0 }]
    case 'stairmaster': return [minutes, { key: 'level', label: 'level', step: 1, max: 100, decimals: 1 },
      { key: 'floors', label: 'verdiepingen, mag leeg', step: 1, max: 10000, decimals: 0, optional: true }]
    case 'incline_walk': return [minutes, { key: 'speed_kmh', label: 'km/u', step: 0.5, max: 50, decimals: 1 },
      { key: 'incline_pct', label: '% helling', step: 0.5, max: 50, decimals: 1 }]
  }
}

export const NO_VALUES: SetValues = { weight_kg: null, reps: null, duration_s: null, level: null, floors: null, speed_kmh: null, incline_pct: null }
export const valuesOf = (s: SetValues): SetValues => ({
  weight_kg: s.weight_kg, reps: s.reps, duration_s: s.duration_s, level: s.level, floors: s.floors, speed_kmh: s.speed_kmh, incline_pct: s.incline_pct,
})

/** Klaar om op te slaan: alles ingevuld en geen nullen waar dat niets betekent. */
export const complete = (e: Pick<Exercise, 'kind' | 'per_dumbbell'>, v: SetValues) =>
  fieldsFor(e).every((f) => f.optional || (v[f.key] !== null && (v[f.key]! > 0 || f.key === 'weight_kg' || f.key === 'incline_pct')))

/** Waarden voor set nummer `index`: die van vorige keer, tenzij je vandaag al iets anders deed. */
export function suggest(kind: Kind, index: number, today: SetValues[], previous: SetValues[]): SetValues {
  const start: SetValues = { ...NO_VALUES, ...(kind.endsWith('_reps') ? { reps: 10 } : {}), ...(kind === 'duration' ? { duration_s: 30 } : {}) }
  const before = previous[index] ?? previous[previous.length - 1]
  const last = today[index - 1], lastBefore = previous[index - 1] ?? previous[previous.length - 1]
  if (!last) return before ? valuesOf(before) : start
  if (!before) return valuesOf(last)
  const out = { ...NO_VALUES }
  for (const k of Object.keys(out) as FieldKey[]) out[k] = last[k] !== lastBefore[k] ? last[k] : before[k]
  return out
}

/** Afstand en hoogtemeters op een hellende loopband (helling in procenten van de horizontale afstand). */
export function incline(s: SetValues) {
  const distance = ((s.speed_kmh ?? 0) / 3.6) * (s.duration_s ?? 0)
  return { distance, climb: distance * Math.sin(Math.atan((s.incline_pct ?? 0) / 100)) }
}

const minutesText = (sec: number | null) => `${nl((sec ?? 0) / 60)} min`
export function setText(kind: Kind, s: SetValues): string {
  switch (kind) {
    case 'weight_reps': return `${nl(s.weight_kg ?? 0, 2)} kg${s.reps === null ? '' : ` x ${s.reps}`}`
    case 'assisted_reps': return `${nl(s.weight_kg ?? 0, 2)} kg hulp${s.reps === null ? '' : ` x ${s.reps}`}`
    case 'bodyweight_reps': return `${s.reps ?? 0} reps${s.weight_kg ? ` + ${nl(s.weight_kg, 2)} kg` : ''}`
    case 'duration': return `${s.duration_s ?? 0} sec`
    case 'stairmaster': return `${minutesText(s.duration_s)}, level ${nl(s.level ?? 0)}${s.floors ? `, ${s.floors} verd.` : ''}`
    case 'incline_walk': return `${minutesText(s.duration_s)}, ${nl(s.speed_kmh ?? 0)} km/u, ${nl(s.incline_pct ?? 0)}%`
  }
}

/** Gewicht x reps. Bij dumbbells telt het ingevoerde gewicht, dus per dumbbell. Hulpgewicht telt niet mee. */
export const workoutVolume = (w: FullWorkout) => volumeOf(w.items.filter((i) => i.exercise.kind !== 'assisted_reps').flatMap((i) => i.sets))
export const volumeOf = (sets: SetValues[]) => sets.reduce((t, s) => t + (s.weight_kg ?? 0) * (s.reps ?? 0), 0)

/** Geïmporteerde trainingen hebben geen duur: begin en eind zijn dan gelijk. */
export function durationText(w: Pick<Workout, 'started_at' | 'ended_at'>): string | null {
  if (w.ended_at && Date.parse(w.ended_at) === Date.parse(w.started_at)) return null
  const min = Math.max(1, Math.round((Date.parse(w.ended_at ?? new Date().toISOString()) - Date.parse(w.started_at)) / 60_000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} u ${String(min % 60).padStart(2, '0')}`
}

const total = (sets: SetValues[], f: (s: SetValues) => number) => sets.reduce((t, s) => t + f(s), 0)

/** Eén regel per oefening voor de feed. Bij verschillende sets staat de zwaarste er, met "tot" ervoor. */
export function summary(kind: Kind, sets: SetValues[]): string {
  if (sets.length === 1) return setText(kind, sets[0])
  if (isCardio(kind)) return `${sets.length} blokken, ${minutesText(total(sets, (s) => s.duration_s ?? 0))}`
  const text = setText(kind, heaviest(kind, sets))
  return `${sets.length} sets, ${sets.every((s) => setText(kind, s) === text) ? '' : 'tot '}${text}`
}

/** De cijfers bovenaan een kaart in de feed; alleen wat er echt bekend is. */
export function highlights(w: FullWorkout): [label: string, value: string][] {
  const cardio = w.items.filter((i) => isCardio(i.exercise.kind)).flatMap((i) => i.sets), strength = setsOf(w).length - cardio.length
  const seconds = total(cardio, (s) => s.duration_s ?? 0), duration = durationText(w) ?? (seconds && !strength ? minutesText(seconds) : null)
  const out: [string, string][] = duration ? [['Duur', duration]] : []
  if (strength) {
    const volume = workoutVolume(w)
    out.push(['Sets', String(strength)]); if (volume) out.push(['Volume', `${nl(volume, 0)} kg`])
  } else {
    const distance = total(cardio, (s) => incline(s).distance), climb = total(cardio, (s) => incline(s).climb), floors = total(cardio, (s) => s.floors ?? 0)
    if (distance) out.push(['Afstand', `${nl(distance / 1000, 2)} km`])
    if (climb >= 1) out.push(['Hoogtemeters', nl(climb, 0)]); else if (floors) out.push(['Verdiepingen', String(floors)])
  }
  return out
}

/** Eindtijd en begintijd bij afronden. Vergeten af te ronden? Dan telt de laatste set. */
export function finishTimes(startedAt: string, sets: Pick<WorkoutSet, 'logged_at' | 'duration_s'>[], cardioSeconds: number, now = Date.now()) {
  const last = Math.max(Date.parse(startedAt), ...sets.map((s) => Date.parse(s.logged_at)))
  const end = now - last > 2 * 3600_000 ? last : Math.max(now, Date.parse(startedAt))
  // Cardio achteraf ingevoerd: de training duurde minstens zo lang als de cardio zelf.
  const start = Math.min(Date.parse(startedAt), end - cardioSeconds * 1000)
  return { started_at: new Date(start).toISOString(), ended_at: new Date(end).toISOString() }
}

// ------------------------------------------------------------ lezen
export type FullExercise = WorkoutExercise & { exercise: Exercise; sets: WorkoutSet[] }
export type FullWorkout = Workout & { items: FullExercise[] }
const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) => a.position - b.position || a.id.localeCompare(b.id)

export async function load(db: HatsaDb, workouts: Workout[]): Promise<FullWorkout[]> {
  const we = (await db.workout_exercises.where('workout_id').anyOf(workouts.map((w) => w.id)).toArray()).filter((e) => !e.deleted_at)
  const [sets, exercises] = await Promise.all([
    db.workout_sets.where('workout_exercise_id').anyOf(we.map((e) => e.id)).toArray(), db.exercises.bulkGet([...new Set(we.map((e) => e.exercise_id))])])
  const catalog = new Map(exercises.filter((e) => !!e).map((e) => [e.id, e]))
  return workouts.map((w) => ({
    ...w,
    items: we.filter((e) => e.workout_id === w.id && catalog.has(e.exercise_id)).sort(byPosition).map((e) => ({
      ...e, exercise: catalog.get(e.exercise_id)!, sets: sets.filter((s) => s.workout_exercise_id === e.id && !s.deleted_at).sort(byPosition),
    })),
  }))
}
export const setsOf = (w: FullWorkout) => w.items.flatMap((i) => i.sets)

/** Lopende training van dit account, ook als de ander die samen is gestart. */
export async function activeWorkout(db: HatsaDb) {
  const mine = await db.workouts.where('user_id').equals(db.userId).filter((w) => !w.ended_at && !w.deleted_at).toArray()
  return mine.sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null
}

/** Sets van de vorige keer dat deze persoon deze oefening deed. */
export async function previousSets(db: HatsaDb, w: Workout, exerciseId: string): Promise<WorkoutSet[]> {
  const we = (await db.workout_exercises.where('exercise_id').equals(exerciseId).toArray()).filter((e) => !e.deleted_at && e.workout_id !== w.id)
  const workouts = (await db.workouts.bulkGet([...new Set(we.map((e) => e.workout_id))]))
    .filter((x) => !!x).filter((x) => x.user_id === w.user_id && !x.deleted_at && Date.parse(x.started_at) < Date.parse(w.started_at))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
  for (const x of workouts) {
    const ids = we.filter((e) => e.workout_id === x.id).sort(byPosition).map((e) => e.id)
    const sets = (await db.workout_sets.where('workout_exercise_id').anyOf(ids).toArray()).filter((s) => !s.deleted_at)
    if (sets.length) return sets.sort((a, b) => ids.indexOf(a.workout_exercise_id) - ids.indexOf(b.workout_exercise_id) || byPosition(a, b))
  }
  return []
}

// ------------------------------------------------------------ schrijven
const stamp = () => ({ client_updated_at: new Date().toISOString(), deleted_at: null })

export async function startWorkout(db: HatsaDb, o: { templateId?: string; title: string; exerciseIds: string[]; partnerId?: string }) {
  const mine = crypto.randomUUID(), joint = o.partnerId ? crypto.randomUUID() : null, started_at = new Date().toISOString()
  await db.transaction('rw', db.joint_sessions, db.workouts, db.workout_exercises, async () => {
    if (joint) await db.add('joint_sessions', { id: joint, created_by: db.userId, partner_id: o.partnerId } as { id: string })
    for (const user_id of [db.userId, ...(o.partnerId ? [o.partnerId] : [])]) {
      const id = user_id === db.userId ? mine : crypto.randomUUID()
      const w: Workout = { id, user_id, joint_id: joint, created_by: db.userId, template_id: o.templateId ?? null, title: o.title, notes: '', started_at, ended_at: null, ...stamp() }
      await db.add('workouts', w)
      for (const [position, exercise_id] of o.exerciseIds.entries()) await addRow(db, id, exercise_id, position)
    }
  })
  return mine
}

async function addRow(db: HatsaDb, workout_id: string, exercise_id: string, position: number) {
  const row: WorkoutExercise = { id: crypto.randomUUID(), workout_id, exercise_id, position, skipped: false, ...stamp() }
  await db.add('workout_exercises', row)
  return row.id
}

/** Voegt een oefening toe aan het eind, bij een gezamenlijke sessie voor allebei. */
export async function addExercise(db: HatsaDb, workouts: FullWorkout[], exerciseId: string) {
  const position = Math.max(-1, ...workouts.flatMap((w) => w.items.map((i) => i.position))) + 1
  await db.transaction('rw', db.workout_exercises, async () => { for (const w of workouts) await addRow(db, w.id, exerciseId, position) })
  return position
}

/** Dezelfde oefening bij de ander in een gezamenlijke sessie. */
export const twin = (item: FullExercise, other: FullWorkout | undefined) =>
  other?.items.find((i) => i.position === item.position && i.exercise_id === item.exercise_id)

export async function moveExercise(db: HatsaDb, workouts: FullWorkout[], item: FullExercise, by: -1 | 1) {
  await db.transaction('rw', db.workout_exercises, async () => {
    for (const w of workouts) {
      const i = w.items.findIndex((x) => x.position === item.position && x.exercise_id === item.exercise_id), a = w.items[i], b = w.items[i + by]
      if (!a || !b) continue
      await db.change('workout_exercises', a.id, { position: b.position })
      await db.change('workout_exercises', b.id, { position: a.position })
    }
  })
}

export async function saveSet(db: HatsaDb, item: FullExercise, values: SetValues, setId?: string) {
  if (setId) return db.change('workout_sets', setId, { ...values, updated_by: db.userId })
  const row: WorkoutSet = {
    id: crypto.randomUUID(), workout_exercise_id: item.id, position: Math.max(-1, ...item.sets.map((s) => s.position)) + 1,
    ...values, logged_at: new Date().toISOString(), entered_by: db.userId, updated_by: db.userId, ...stamp(),
  }
  await db.add('workout_sets', row)
}

export const remove = (db: HatsaDb, table: 'workouts' | 'workout_exercises' | 'workout_sets', id: string) =>
  db.change(table, id, { deleted_at: new Date().toISOString() })

export async function finish(db: HatsaDb, workouts: FullWorkout[]) {
  await db.transaction('rw', db.workouts, async () => {
    for (const w of workouts) {
      const cardio = w.items.filter((i) => isCardio(i.exercise.kind)).flatMap((i) => i.sets).reduce((t, s) => t + (s.duration_s ?? 0), 0)
      await db.change('workouts', w.id, finishTimes(w.started_at, setsOf(w), cardio))
    }
  })
}

/** Gooit een lopende training weg. Die van de ander kan alleen de ander verwijderen; die ronden we af. */
export async function discard(db: HatsaDb, workouts: FullWorkout[]) {
  await finish(db, workouts.filter((w) => w.user_id !== db.userId))
  for (const w of workouts) if (w.user_id === db.userId) await remove(db, 'workouts', w.id)
}

/** Alle afgeronde trainingen van iemand waar iets in staat, oudste eerst. */
export async function finished(db: HatsaDb, userId: string) {
  const list = (await db.workouts.where('user_id').equals(userId).toArray()).filter((w) => w.ended_at && !w.deleted_at)
  return (await load(db, list)).filter((w) => setsOf(w).length).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
}
