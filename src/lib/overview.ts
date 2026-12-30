import { dayKey, mondayOf, shift } from './dates'
import { nl } from './progress'
import { isCardio, setsOf, workoutVolume, type FullWorkout } from './training'

/** Sporten buiten de gym die meetellen voor de streak. Pas ze alleen hier aan. */
export const COUNTED_SPORTS = ['running', 'cycling']
type Outside = { started_at: string; sport: string }

/** Momenten die meetellen: elke training met sets, en hardlopen of fietsen. */
export const activeTimes = (workouts: FullWorkout[], outside: Outside[] = []) => [
  ...workouts.filter((w) => setsOf(w).length > 0).map((w) => w.started_at), ...outside.filter((a) => COUNTED_SPORTS.includes(a.sport)).map((a) => a.started_at)]

/** Aantal weken op rij (ma t/m zo) met iets gedaan. De lopende week breekt de reeks pas als die voorbij is. */
export function streak(times: string[], now: Date | string = new Date()) {
  const weeks = new Set(times.map((t) => mondayOf(dayKey(t))))
  let week = mondayOf(dayKey(now)), n = 0
  if (!weeks.has(week)) week = shift(week, -7)
  for (; weeks.has(week); week = shift(week, -7)) n++
  return n
}
export const streakText = (n: number) => (n === 1 ? '1 week' : `${n} weken op rij`)

export function totals(list: FullWorkout[]) {
  const sets = list.flatMap(setsOf).length
  const cardio = list.flatMap((w) => w.items).filter((i) => isCardio(i.exercise.kind)).flatMap((i) => i.sets)
  return { workouts: list.length, sets, volume: list.reduce((t, w) => t + workoutVolume(w), 0), cardio: cardio.reduce((t, s) => t + (s.duration_s ?? 0), 0) / 60 }
}

/** Vorige maand (jjjj-mm) of vorig jaar (jjjj). */
export function previous(period: string, by = -1) {
  const [y, m] = period.split('-').map(Number)
  if (!m) return String(y + by)
  const n = y * 12 + m - 1 + by
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
}

/** Trainingen in een maand of jaar, met de periode ervoor. Loopt de periode nog, dan telt van de vorige ook maar het deel tot dezelfde dag. */
export function compare<T extends { started_at: string }>(list: T[], period: string, today: string) {
  const running = today.startsWith(period), before = previous(period), rest = today.slice(period.length)
  const key = (w: T) => dayKey(w.started_at)
  return {
    running, before,
    now: list.filter((w) => key(w).startsWith(period)),
    then: list.filter((w) => key(w).startsWith(before) && (!running || key(w).slice(before.length) <= rest)),
    /** Zonder eerdere trainingen valt er niets te vergelijken. */
    comparable: list.some((w) => key(w) < period),
  }
}

/** Dagen van een maand, met het aantal lege plekken voor de eerste (week begint op maandag). */
export function monthDays(month: string) {
  const first = `${month}-01`, days: string[] = []
  for (let d = first; d.startsWith(month); d = shift(d, 1)) days.push(d)
  return { blank: Number((+new Date(`${first}T12:00:00Z`) - +new Date(`${mondayOf(first)}T12:00:00Z`)) / 864e5), days }
}
export const dateText = (key: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${key.length === 7 ? `${key}-01` : key}T12:00:00Z`).toLocaleDateString('nl-NL', { timeZone: 'UTC', ...o })

export const time = (min: number) => (min < 59.5 ? `${nl(min, 0)} min` : `${Math.floor(Math.round(min) / 60)} u ${String(Math.round(min) % 60).padStart(2, '0')}`)
export const mass = (kg: number) => (kg < 10_000 ? `${nl(kg, 0)} kg` : `${nl(kg / 1000)} ton`)
export const count = (n: number, outside = false) => `${n} ${outside ? (n === 1 ? 'activiteit' : 'activiteiten') : n === 1 ? 'training' : 'trainingen'}`
