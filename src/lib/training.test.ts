import { describe, expect, it } from 'vitest'
import { NO_VALUES, complete, finishTimes, incline, highlights, setText, suggest, summary, type FullWorkout, volumeOf } from './training'

const s = (weight_kg: number | null, reps: number | null) => ({ ...NO_VALUES, weight_kg, reps })
describe('voorstel voor de volgende set', () => {
  const prev = [s(80, 8), s(85, 6), s(85, 5)]
  it('begint met vorige keer', () => expect(suggest('weight_reps', 0, [], prev)).toEqual(prev[0]))
  it('volgt vorige keer zolang je hetzelfde doet', () => expect(suggest('weight_reps', 1, [s(80, 8)], prev)).toEqual(prev[1]))
  it('houdt een aangepast gewicht vast, reps volgen vorige keer', () => expect(suggest('weight_reps', 1, [s(82.5, 8)], prev)).toEqual(s(82.5, 6)))
  it('extra set herhaalt de laatste', () => expect(suggest('weight_reps', 3, [s(80, 8), s(85, 6), s(85, 5)], prev)).toEqual(prev[2]))
  it('eerste keer ooit: gewicht leeg, daarna de vorige set', () => {
    expect(suggest('weight_reps', 0, [], [])).toEqual(s(null, 10)); expect(suggest('weight_reps', 1, [s(40, 12)], [])).toEqual(s(40, 12))
  })
})
it('kan pas opslaan als het klopt', () => {
  const e = { kind: 'weight_reps' as const, per_dumbbell: false }
  expect([complete(e, s(null, 8)), complete(e, s(80, 0)), complete(e, s(0, 8)), complete(e, s(80, 8))]).toEqual([false, false, true, true])
})
it('rekent afstand, hoogtemeters en volume', () => {
  const r = incline({ ...NO_VALUES, duration_s: 1800, speed_kmh: 5, incline_pct: 12 })
  expect(r.distance).toBeCloseTo(2500); expect(r.climb).toBeCloseTo(297.9, 1)
  expect(volumeOf([s(80, 8), s(null, 12)])).toBe(640); expect(setText('weight_reps', s(62.25, 8))).toBe('62,25 kg x 8')
})
describe('afronden', () => {
  const at = (iso: string) => ({ logged_at: iso, duration_s: null }), T = (h: string) => `2027-01-04T${h}:00.000Z`
  it('gewoon', () => expect(finishTimes(T('10:00'), [at(T('10:50'))], 0, Date.parse(T('11:00')))).toEqual({ started_at: T('10:00'), ended_at: T('11:00') }))
  it('vergeten: laatste set telt', () => expect(finishTimes(T('10:00'), [at(T('10:50'))], 0, Date.parse(T('23:00'))).ended_at).toBe(T('10:50')))
  it('cardio achteraf', () => expect(finishTimes(T('11:00'), [at(T('11:00'))], 1800, Date.parse(T('11:00')))).toEqual({ started_at: T('10:30'), ended_at: T('11:00') }))
})

it('korte regel per oefening', () => {
  expect(summary('weight_reps', [s(50, 6), s(55, 5), s(55, 6)])).toBe('3 sets, tot 55 kg x 6')
  expect(summary('weight_reps', [s(40, 12), s(40, 12)])).toBe('2 sets, 40 kg x 12')
  expect(summary('assisted_reps', [s(32, 12), s(27, 8)])).toBe('2 sets, tot 27 kg hulp x 8')
  expect(summary('weight_reps', [s(10, null)])).toBe('10 kg')
  expect(summary('incline_walk', [{ ...NO_VALUES, duration_s: 300 }, { ...NO_VALUES, duration_s: 120 }])).toBe('2 blokken, 7 min')
})
it('cijfers op de kaart: alleen wat bekend is', () => {
  const w = (kind: string, sets: object[], min = 0) => ({ started_at: '2027-01-04T10:00:00Z', ended_at: new Date(Date.parse('2027-01-04T10:00:00Z') + min * 60000).toISOString(), items: [{ exercise: { kind }, sets }] }) as unknown as FullWorkout
  expect(highlights(w('weight_reps', [s(50, 10), s(50, 10)], 48))).toEqual([['Duur', '48 min'], ['Sets', '2'], ['Volume', '1.000 kg']])
  expect(highlights(w('weight_reps', [s(10, null)]))).toEqual([['Sets', '1']])
  expect(highlights(w('incline_walk', [{ ...NO_VALUES, duration_s: 1800, speed_kmh: 5, incline_pct: 12 }]))).toEqual([['Duur', '30 min'], ['Afstand', '2,5 km'], ['Hoogtemeters', '298']])
})
