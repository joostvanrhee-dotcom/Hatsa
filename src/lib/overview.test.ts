import { expect, it } from 'vitest'
import { activeTimes, compare, monthDays, previous, streak, streakText, time, totals } from './overview'
import type { FullWorkout } from './training'

const on = (...days: string[]) => days.map((d) => `${d}T12:00:00Z`)
const w = (day: string, sets = 1, kind = 'weight_reps') => ({ started_at: `${day}T12:00:00Z`, items: [{ exercise: { kind }, sets: Array(sets).fill({ weight_kg: kind === 'weight_reps' ? 50 : null, reps: 10, duration_s: 600 }) }] }) as unknown as FullWorkout

it('streak: niets, één week, lopende week breekt niet, lege week wel', () => {
  expect(streak([], '2026-12-30T12:00:00Z')).toBe(0)
  expect(streak(on('2026-12-28'), '2026-12-30T12:00:00Z')).toBe(1)
  expect(streak(on('2026-12-14', '2026-12-27'), '2026-12-30T12:00:00Z')).toBe(2)
  expect(streak(on('2026-12-20'), '2026-12-30T12:00:00Z')).toBe(0)
  expect(streak(on('2026-12-01', '2026-12-15', '2026-12-22', '2026-12-23', '2026-12-29'), '2026-12-30T12:00:00Z')).toBe(3)
  expect([streakText(1), streakText(6)]).toEqual(['1 week', '6 weken op rij'])
})
it('streak: over de jaarwisseling, ook met week 53', () => {
  expect(streak(on('2026-12-17', '2026-12-24', '2026-12-31', '2027-01-05'), '2027-01-06T12:00:00Z')).toBe(4)
  expect(streak(on('2027-01-01'), '2026-12-28T12:00:00Z')).toBe(1)
})
it('streak: zomertijd, wintertijd en middernacht in Nederland', () => {
  expect(streak(on('2027-03-22', '2027-03-28', '2027-03-29', '2027-04-05'), '2027-04-06T12:00:00Z')).toBe(3)
  expect(streak(on('2026-10-19', '2026-10-26', '2026-11-02'), '2026-11-03T12:00:00Z')).toBe(3)
  // zondag 23.30 UTC is in Nederland al maandag
  expect(streak(['2026-12-20T23:30:00Z'], '2026-12-30T12:00:00Z')).toBe(1); expect(streak(['2026-12-20T22:30:00Z'], '2026-12-30T12:00:00Z')).toBe(0)
})
it('streak: een week met alleen hardlopen of fietsen telt, wandelen en een lege training niet', () => {
  const gym = [w('2026-12-10'), w('2026-12-29')], out = (sport: string) => [{ started_at: '2026-12-16T09:00:00Z', sport: 'running' }, { started_at: '2026-12-23T09:00:00Z', sport }]
  expect(streak(activeTimes(gym, out('cycling')), '2026-12-30T12:00:00Z')).toBe(4)
  expect(streak(activeTimes(gym, out('walking')), '2026-12-30T12:00:00Z')).toBe(1)
  expect(streak(activeTimes([w('2026-12-29', 0)]), '2026-12-30T12:00:00Z')).toBe(0)
})
it('vergelijken: een lopende periode met hetzelfde deel van de vorige', () => {
  const list = [w('2025-12-05'), w('2025-12-31'), w('2026-11-05'), w('2026-11-20'), w('2026-12-03')], n = (p: string, t: string) => { const c = compare(list, p, t); return [c.now.length, c.then.length, c.running, c.comparable] }
  expect(n('2026-12', '2026-12-10')).toEqual([1, 1, true, true]); expect(n('2026-12', '2027-01-02')).toEqual([1, 2, false, true])
  expect(n('2026', '2026-12-10')).toEqual([3, 1, true, true]); expect(n('2025', '2026-12-10')).toEqual([2, 0, false, false])
  expect([previous('2026-01'), previous('2026-12', 1), previous('2026')]).toEqual(['2025-12', '2027-01', '2025'])
})
it('maandrooster, ook in een schrikkeljaar, en totalen', () => {
  const grid = (m: string) => { const g = monthDays(m); return [g.blank, g.days.length] }
  expect(['2026-12', '2027-02', '2028-02', '2027-03', '2026-10'].map(grid)).toEqual([[1, 31], [0, 28], [1, 29], [0, 31], [3, 31]])
  expect(totals([w('2026-12-01', 3), w('2026-12-02', 2, 'stairmaster')])).toEqual({ workouts: 2, sets: 5, volume: 1500, cardio: 20 })
  expect([time(45), time(59.7), time(119.8)]).toEqual(['45 min', '1 u 00', '2 u 00'])
})
