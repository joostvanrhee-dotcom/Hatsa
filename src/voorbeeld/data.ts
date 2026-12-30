// Verzonnen trainingen, alleen voor de ontwerpvoorbeelden. Zit niet in de echte app.
import type { Point } from '../lib/progress'
export type Who = string
// De echte naam staat in .env.local en komt niet in de openbare repository.
export const partner: string = import.meta.env.VITE_VOORBEELD_PARTNER ?? 'Lisa'
export const people = ['Joost', partner]
export const today = new Date(); today.setHours(12, 0, 0, 0)
export const ago = (days: number) => new Date(+today - days * 864e5)

type Ex = { name: string; kg: Record<Who, number>; step: number; reps: number; sets: number; start: number }
const ex = (name: string, j: number, l: number, step: number, reps: number, sets: number, start: number): Ex =>
  ({ name, kg: { Joost: j, [partner]: l }, step, reps, sets, start })
export const legday = [
  ex('Squat', 90, 50, 2.5, 8, 4, 0.72), ex('Leg Press', 160, 100, 5, 10, 3, 0.75), ex('Romanian Deadlift', 80, 45, 2.5, 8, 3, 0.8),
  ex('Leg Extension', 55, 35, 2.5, 12, 3, 0.85), ex('Seated Leg Curl', 50, 30, 2.5, 12, 3, 1), ex('Hip Thrust', 100, 80, 5, 10, 3, 0.7),
  ex('Standing Calf Raise', 60, 40, 5, 12, 3, 0.9),
]
const upper = [ex('Bench Press', 75, 32.5, 2.5, 8, 4, 0.8), ex('Lat Pulldown', 65, 40, 2.5, 10, 3, 0.85), ex('Lateral Raise', 10, 6, 1, 12, 3, 0.8)]

export const exercises = [...legday, ...upper]
export function history(who: Who, e: Ex): Point[] {
  const n = 46
  return Array.from({ length: n }, (_, i) => {
    const f = i / (n - 1), base = e.kg[who]
    const raw = base * (e.start + (1 - e.start) * Math.pow(f, 0.8))
    const weight = i === n - 1 ? base : Math.round(raw / e.step) * e.step
    const reps = e.reps - 1 + ((i * 7 + e.name.length) % 3 === 0 ? 0 : 1)
    const last = i === n - 1 ? e.reps : reps
    return { date: ago((n - 1 - i) * 7.7 + 1), weight, reps: last, volume: weight * last * e.sets }
  })
}

export const sessions: { who: Who; title: string; minutes: number; days: number; detail: string }[] = [
  { who: 'Joost', title: 'Legday', minutes: 68, days: 1, detail: '7 oefeningen, 22 sets, 14.980 kg' },
  { who: partner, title: 'Legday', minutes: 68, days: 1, detail: '7 oefeningen, 22 sets, 9.120 kg' },
  { who: partner, title: 'Stairmaster', minutes: 25, days: 2, detail: 'Level 8, 92 verdiepingen' },
  { who: 'Joost', title: 'Upper body', minutes: 55, days: 3, detail: '7 oefeningen, 21 sets, 8.460 kg' },
  { who: 'Joost', title: 'Incline walking', minutes: 40, days: 5, detail: '3,7 km, 440 hoogtemeters' },
  { who: partner, title: 'Full body', minutes: 61, days: 6, detail: '6 oefeningen, 19 sets, 6.240 kg' },
]
export const trained = (who: Who, d: Date) => {
  const days = Math.round((+today - +d) / 864e5)
  return days >= 1 && [1, 3, 5].includes((days + (who === partner ? 1 : 0)) % 7 || 7)
}
export const dayLabel = (days: number) =>
  days === 0 ? 'Vandaag' : days === 1 ? 'Gisteren' : ago(days).toLocaleDateString('nl-NL', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase())
