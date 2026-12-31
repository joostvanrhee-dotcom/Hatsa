import type { HatsaDb } from './db'
import type { WorkoutSet } from './types'

/** Staat pas aan als de database het vinkje kent (migratie 0008). */
export const PERIOD_READY = 'ongesteld-klaar'
const TRACK = 'ongesteld-bijhouden'

/** Wil deze persoon het bijhouden? Zonder keuze telt of er al eens iets is aangevinkt, bijvoorbeeld op een nieuwe telefoon. */
export async function tracking(db: HatsaDb): Promise<boolean | null> {
  if (!(await db.meta.get(PERIOD_READY))) return null
  const choice = (await db.meta.get(TRACK))?.value
  return choice ? choice === '1' : (await db.period_marks.toArray()).some((m) => m.active)
}
export const setTracking = (db: HatsaDb, on: boolean) => db.meta.put({ key: TRACK, value: on ? '1' : '0' })

export async function setMark(db: HatsaDb, workoutId: string, active: boolean) {
  if (await db.period_marks.get(workoutId)) return db.change('period_marks', workoutId, { active })
  await db.add('period_marks', { id: workoutId, user_id: db.userId, active, client_updated_at: new Date().toISOString() } as { id: string })
}
export const marked = async (db: HatsaDb, workoutId: string) => !!(await db.period_marks.get(workoutId))?.active

/** Was je ongesteld toen je deze sets deed? */
export async function markedThen(db: HatsaDb, before: WorkoutSet[]) {
  const e = before.length ? await db.workout_exercises.get(before[0].workout_exercise_id) : null
  return !!e && marked(db, e.workout_id)
}
