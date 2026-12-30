import { expect, it } from 'vitest'
import { heaviest, metricsFor, progress } from './progress'
import type { Kind, SetValues } from './types'
const N: SetValues = { weight_kg: null, reps: null, duration_s: null, level: null, floors: null, speed_kmh: null, incline_pct: null }
const s = (weight_kg: number | null, reps: number | null, n = 3) => Array<SetValues>(n).fill({ ...N, weight_kg, reps })
const t = (duration_s: number, v: Partial<SetValues> = {}) => [{ ...N, duration_s, ...v }]
it.each<[Kind, SetValues[][], string, string]>([
  ['weight_reps', [], 'onbekend', 'Nog niet gedaan in deze periode'],
  ['weight_reps', [s(80, 8)], 'onbekend', 'Eén keer in deze periode'],
  ['weight_reps', [s(80, 8), s(82.5, 6)], 'beter', '2,5 kg zwaarder'],
  ['weight_reps', [s(80, 8), s(80, 9)], 'beter', '1 rep meer met hetzelfde gewicht'],
  ['weight_reps', [s(80, 8, 2), s(80, 8, 3)], 'beter', '50% meer volume'],
  ['weight_reps', [s(20, 6), s(18, 12)], 'beter', '80% meer volume'],
  ['weight_reps', [s(80, 8), s(80, 8)], 'gelijk', 'Gelijk gebleven'],
  ['weight_reps', [s(80, 8), s(75, 8)], 'minder', '5 kg lichter'],
  ['weight_reps', [s(80, 8), s(80, 7)], 'minder', '1 rep minder'],
  ['weight_reps', [s(80, 8, 3), s(80, 8, 2)], 'minder', '33% minder volume'],
  ['weight_reps', [s(10, null, 1), s(10, 12)], 'gelijk', 'Gelijk gebleven'],
  ['weight_reps', [s(8, null, 1), s(9, null, 1)], 'beter', '1 kg zwaarder'],
  ['weight_reps', [s(0, 10), s(0, 10)], 'gelijk', 'Gelijk gebleven'],
  ['assisted_reps', [s(32, 12), s(27, 12)], 'beter', '5 kg minder hulp'],
  ['assisted_reps', [s(27, 12), s(32, 8)], 'minder', '5 kg meer hulp'],
  ['bodyweight_reps', [s(null, 8), s(null, 10)], 'beter', '2 reps meer'],
  ['duration', [t(30), t(45)], 'beter', '15 sec langer'],
  ['stairmaster', [t(1200, { level: 8 }), t(1500, { level: 9 })], 'beter', '5 min langer en 1 level hoger'],
  ['incline_walk', [t(1800, { speed_kmh: 5, incline_pct: 10 }), t(1800, { speed_kmh: 5, incline_pct: 12 })], 'beter', '2% steiler'],
  ['incline_walk', [t(1800, { speed_kmh: 5, incline_pct: 10 }), t(1200, { speed_kmh: 5, incline_pct: 10 })], 'minder', '10 min korter'],
])('%s %#', (kind, points, state, text) => expect(progress(kind, points)).toEqual({ state, text }))
it('zwaarste set en waarden voor de grafiek', () => {
  const sets = [...s(50, 6, 1), ...s(55, 5, 1), ...s(55, 6, 1)], [weight, volume] = metricsFor('weight_reps')
  expect(heaviest('weight_reps', sets)).toMatchObject({ weight_kg: 55, reps: 6 }); expect([weight.value(sets), weight.label(sets), volume.value(sets)]).toEqual([55, '55 kg x 6', 905])
  expect(volume.value(s(10, null))).toBeNull() // onbekend is niet nul
  expect(metricsFor('assisted_reps')[0].value([...s(32, 12, 1), ...s(27, 8, 1)])).toBe(27)
  const walk = [{ ...N, duration_s: 300, speed_kmh: 4.5, incline_pct: 5 }, { ...N, duration_s: 900, speed_kmh: 5.5, incline_pct: 15 }]
  expect(metricsFor('incline_walk').map((m) => m.value(walk))).toEqual([20, 1.75, 5.3, 12.5])
})
