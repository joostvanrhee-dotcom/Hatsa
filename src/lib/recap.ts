import { dayKey, shift } from './dates'
import type { HatsaDb } from './db'
import { km, MAIN_SPORTS, outings } from './outings'
import { activeTimes, monthDays, previous, streak } from './overview'
import { progress } from './progress'
import { setsOf, type FullWorkout } from './training'
import type { Exercise, Outing } from './types'

export type Notice = { month: string; from: string; unread: boolean }
const readKey = (month: string) => `gelezen-${month}`

/** Eén melding per afgelopen maand waarin iets gedaan is, nieuwste eerst. Alleen de laatste kan nog ongelezen zijn. */
export function noticesFor(times: string[], today: string, read: Set<string>): Notice[] {
  const now = today.slice(0, 7), last = previous(now)
  return [...new Set(times.map((t) => dayKey(t).slice(0, 7)))].filter((m) => m < now).sort().reverse()
    .map((month) => ({ month, from: `${previous(month, 1)}-01`, unread: month === last && !read.has(readKey(month)) }))
}
export async function notices(db: HatsaDb): Promise<Notice[]> {
  const mine = await db.workouts.where('user_id').equals(db.userId).filter((w) => !!w.ended_at && !w.deleted_at).toArray()
  // Ook 'pulled' lezen: zo wordt na elke synchronisatie opnieuw gekeken, en dus ook na middernacht
  const read = new Set(await db.meta.where('key').anyOf('pulled', readKey(previous(dayKey(new Date()).slice(0, 7)))).primaryKeys())
  return noticesFor([...mine, ...(await outings(db, db.userId))].map((x) => x.started_at), dayKey(new Date()), read)
}
export const markRead = (db: HatsaDb, month: string) => db.meta.put({ key: readKey(month), value: new Date().toISOString() })

/** Wat er in een maand opviel, naast de totalen. */
export function recap(list: FullWorkout[], out: Outing[], month: string) {
  const inMonth = (x: { started_at: string }) => dayKey(x.started_at).startsWith(month), now = list.filter(inMonth), outside = out.filter(inMonth)
  const { days } = monthDays(month), end = days[days.length - 1]
  const seen = new Map<string, { exercise: Exercise; before: FullWorkout | null; times: FullWorkout[] }>()
  for (const w of list) if (dayKey(w.started_at) <= end) for (const i of w.items) if (i.sets.length) {
    const s = seen.get(i.exercise.id) ?? { exercise: i.exercise, before: null, times: [] }
    if (!inMonth(w)) s.before = w; else if (!s.times.includes(w)) s.times.push(w)
    seen.set(i.exercise.id, s)
  }
  const done = [...seen.values()].filter((s) => s.times.length).sort((a, b) => b.times.length - a.times.length || a.exercise.name.localeCompare(b.exercise.name))
  const better = done.map((s) => ({ exercise: s.exercise, ...progress(s.exercise.kind, [...(s.before ? [s.before] : []), ...s.times].map((w) => w.items.filter((i) => i.exercise.id === s.exercise.id).flatMap((i) => i.sets))) }))
    .filter((p) => p.state === 'beter')
  return {
    workouts: now, days: new Set([...now, ...outside].map((x) => dayKey(x.started_at))).size, of: days.length,
    favourite: done[0] && done[0].times.length > 1 ? { name: done[0].exercise.name, times: done[0].times.length } : null,
    better, longest: outside.filter((a) => MAIN_SPORTS.includes(a.sport) && km(a) > 0).sort((a, b) => km(b) - km(a))[0] ?? null,
    streak: streak(activeTimes(list.filter((w) => setsOf(w).length > 0), out).filter((t) => dayKey(t) <= end), `${shift(end, 0)}T12:00:00Z`),
  }
}
