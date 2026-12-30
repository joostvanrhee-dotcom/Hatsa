import type { HatsaDb } from './db'
import type { Exercise, Kind } from './types'

export const GROUPS = ['borst', 'rug', 'schouders', 'biceps', 'triceps', 'quadriceps', 'hamstrings', 'billen', 'kuiten', 'core', 'cardio', 'overig']
export const KINDS: Record<string, [Kind, boolean]> = {
  'Gewicht en reps': ['weight_reps', false], 'Dumbbells en reps': ['weight_reps', true], 'Lichaamsgewicht en reps': ['bodyweight_reps', false],
  'Hulpgewicht en reps': ['assisted_reps', false], 'Seconden per set': ['duration', false],
}
export const kindName = (e: Pick<Exercise, 'kind' | 'per_dumbbell'>) => Object.keys(KINDS).find((k) => KINDS[k][0] === e.kind && KINDS[k][1] === e.per_dumbbell) ?? 'Cardio'
export type ExerciseValues = Pick<Exercise, 'name' | 'muscle_group' | 'kind' | 'per_dumbbell'>
const key = (name: string) => name.trim().toLowerCase()

/** Eén oefening per naam: eerst je eigen versie, dan de standaard, dan die van de ander. */
export function choices(all: Exercise[], userId: string): Exercise[] {
  const rank = (e: Exercise) => (e.owner_id === userId ? 0 : e.owner_id === null ? 1 : 2), best = new Map<string, Exercise>()
  for (const e of all) if (!e.archived) { const old = best.get(key(e.name)); if (!old || rank(e) < rank(old)) best.set(key(e.name), e) }
  return [...best.values()]
}

/** Rijen in trainingen met deze oefening waar echt sets bij staan. */
export async function logged(db: HatsaDb, exerciseId: string) {
  const rows = (await db.workout_exercises.where('exercise_id').equals(exerciseId).toArray()).filter((r) => !r.deleted_at)
  const sets = (await db.workout_sets.where('workout_exercise_id').anyOf(rows.map((r) => r.id)).toArray()).filter((s) => !s.deleted_at)
  const ids = new Set(sets.map((s) => s.workout_exercise_id))
  return { rows, ids }
}

/**
 * Past een oefening aan zonder oude sets te veranderen. Standaardoefeningen zijn van jullie allebei, dus dan komt er een eigen versie.
 * Zelfde manier van loggen: je geschiedenis verhuist mee. Andere manier: oude sets blijven bij de oude versie.
 */
export async function editExercise(db: HatsaDb, id: string, values: ExerciseValues): Promise<string> {
  return db.transaction('rw', [db.exercises, db.template_exercises, db.templates, db.workouts, db.workout_exercises, db.workout_sets], async () => {
    const old = (await db.exercises.get(id))!, own = old.owner_id === db.userId, next = { ...values, name: values.name.trim() }
    const same = old.kind === next.kind && old.per_dumbbell === next.per_dumbbell
    if (same && old.name === next.name && old.muscle_group === next.muscle_group) return id
    const { rows, ids } = await logged(db, id)
    if (own && (same || !ids.size)) { await db.change('exercises', id, next); return id }

    // Terug naar een vorm die er al was? Dan die weer gebruiken, met de geschiedenis erbij.
    const known = (await db.exercises.toArray()).find((e) => e.id !== id && (e.owner_id === db.userId || (e.owner_id === null && e.muscle_group === next.muscle_group))
      && key(e.name) === key(next.name) && e.kind === next.kind && e.per_dumbbell === next.per_dumbbell)
    const to = known?.id ?? crypto.randomUUID()
    if (!known) await db.add('exercises', { id: to, owner_id: db.userId, ...next, archived: false } as { id: string })
    else if (known.owner_id) await db.change('exercises', to, { ...next, archived: false })
    if (own) await db.change('exercises', id, { archived: true })

    const mine = new Set((await db.templates.where('user_id').equals(db.userId).toArray()).map((t) => t.id))
    for (const t of await db.template_exercises.toArray()) if (t.exercise_id === id && mine.has(t.template_id)) await db.change('template_exercises', t.id, { exercise_id: to })
    const workouts = new Map((await db.workouts.bulkGet([...new Set(rows.map((r) => r.workout_id))])).filter((w) => !!w).map((w) => [w.id, w]))
    const myJoint = new Set([...workouts.values()].filter((w) => w.user_id === db.userId && w.joint_id && !w.ended_at).map((w) => w.joint_id))
    // Samen bezig: alleen wisselen als geen van beiden al een set heeft, zodat jullie rijen bij elkaar blijven.
    const started = new Set(rows.filter((r) => ids.has(r.id)).map((r) => workouts.get(r.workout_id)?.joint_id).filter((j) => !!j))
    for (const r of rows) {
      const w = workouts.get(r.workout_id)
      if (!w) continue
      const running = !w.ended_at && !ids.has(r.id) && (w.joint_id ? myJoint.has(w.joint_id) && !started.has(w.joint_id) : w.user_id === db.userId)
      const history = same && w.user_id === db.userId && !!w.ended_at
      if (running || history) await db.change('workout_exercises', r.id, { exercise_id: to })
    }
    return to
  })
}
