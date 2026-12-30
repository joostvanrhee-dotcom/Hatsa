import { expect, it } from 'vitest'
import { progress } from './progress'
const p = (weight: number, reps: number, volume = weight * reps * 3) => ({ date: new Date(), weight, reps, volume })
it.each([
  [[], false, 'Nog niet gedaan in deze periode'],
  [[p(80, 8)], false, 'Eerste keer in deze periode'],
  [[p(80, 8), p(82.5, 6)], true, '2,5 kg zwaarder'],
  [[p(80, 8), p(80, 9)], true, '1 rep meer met hetzelfde gewicht'],
  [[p(80, 8, 1000), p(80, 8, 1200)], true, '20% meer volume'],
  [[p(80, 8), p(80, 8)], false, 'Gelijk gebleven'],
  [[p(80, 8), p(75, 8)], false, '5 kg lichter'],
])('%#', (points, better, text) => expect(progress(points as never)).toEqual({ better, text }))
