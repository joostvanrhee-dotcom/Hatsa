import { expect, it } from 'vitest'
import { noticesFor, recap } from './recap'
import type { FullWorkout } from './training'
import type { Outing } from './types'

const w = (date: string, name: string, kg: number, reps = 8) => ({ id: date + name, started_at: `${date}T18:00:00Z`, items: [{ exercise: { id: name, name, kind: 'weight_reps' }, sets: [{ weight_kg: kg, reps, duration_s: null }] }] }) as unknown as FullWorkout
const run = (date: string, m: number) => ({ id: date, sport: 'running', started_at: `${date}T08:00:00Z`, distance_m: m, duration_s: 1800 }) as Outing

it('melding pas als de maand voorbij is, en alleen de laatste is nieuw', () => {
  const t = ['2026-09-10T10:00:00Z', '2026-11-03T10:00:00Z', '2026-12-05T10:00:00Z', '2026-12-31T22:59:00Z'], of = (today: string, read: string[] = []) => noticesFor(t, today, new Set(read)).map((n) => `${n.month}${n.unread ? '*' : ''}`)
  expect(of('2026-12-31')).toEqual(['2026-11*', '2026-09']); expect(of('2027-01-01')).toEqual(['2026-12*', '2026-11', '2026-09']); expect(of('2027-01-01', ['gelezen-2026-12'])).toEqual(['2026-12', '2026-11', '2026-09'])
  // Niets gedaan in januari: geen melding, en oude worden niet weer nieuw
  expect(of('2027-02-01')).toEqual(['2026-12', '2026-11', '2026-09']); expect(noticesFor(t, '2027-01-01', new Set())[0].from).toBe('2027-01-01'); expect(noticesFor([], '2027-01-01', new Set())).toEqual([])
  // 31 december 23.30 uur in Nederland hoort nog bij december, een uur later niet meer
  expect(noticesFor(['2026-12-31T23:30:00Z'], '2027-01-15', new Set())).toEqual([])
})
it('vat een maand samen en vergelijkt met de keer ervoor', () => {
  const r = recap([w('2026-10-28', 'Squat', 40), w('2026-11-03', 'Squat', 45), w('2026-11-10', 'Squat', 50), w('2026-11-10', 'Row', 30), w('2026-12-02', 'Squat', 90)], [run('2026-11-10', 5000), run('2026-11-17', 8000), run('2026-12-03', 20000)], '2026-11')
  expect(r).toMatchObject({ days: 3, of: 30, favourite: { name: 'Squat', times: 2 }, streak: 0 }); expect(r.better.map((b) => [b.exercise.name, b.text])).toEqual([['Squat', '10 kg zwaarder']]); expect(r.longest?.distance_m).toBe(8000); expect(r.workouts).toHaveLength(3)
  expect(recap([w('2026-11-20', 'Squat', 40), w('2026-11-28', 'Squat', 40)], [], '2026-11')).toMatchObject({ better: [], longest: null, streak: 2 })
})
