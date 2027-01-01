import { expect, it } from 'vitest'
import { buckets, change, clock, economy, fastest, halves, isRun, summary, zones } from './running'
import type { Outing } from './types'

const run = (day: string, distance_m: number, duration_s: number, more = {}) => ({ id: day, user_id: 'u', sport: 'running', started_at: `${day}T09:00:00Z`, distance_m, duration_s, elevation_m: null, avg_hr: null, max_hr: null, deleted_at: null, ...more }) as Outing
it('traplooptoestel, heel korte en lege activiteiten tellen niet als loop; rennen met wandelpauzes wel', () => {
  expect([run('2026-01-01', 500, 1800), run('2026-01-02', 3000, 9000), run('2026-01-03', 900, 300), run('2026-01-04', 0, 0), run('2026-01-05', 4000, 3000), run('2026-01-06', 6000, 2400), run('2026-01-07', 6000, 2400, { sport: 'cycling' })].map(isRun)).toEqual([false, false, false, false, true, true, false])
})
it('gemiddelden wegen naar afstand en tijd, en hartslag telt alleen waar hij bekend is', () => {
  const s = summary([run('2026-12-01', 5000, 1500, { avg_hr: 150 }), run('2026-12-03', 10000, 3600, { avg_hr: 160 }), run('2026-12-05', 5000, 1500)])
  expect(s).toMatchObject({ runs: 3, km: 20, minutes: 110, pace: 5.5, longest: 10 }); expect(s.hr).toBeCloseTo((150 * 25 + 160 * 60) / 85); expect(s.economy).toBeCloseTo(15000 / (150 * 25 + 160 * 60))
  expect(economy(run('2026-12-01', 5000, 1500, { avg_hr: 150 }))).toBeCloseTo(1.333, 3); expect(summary([])).toMatchObject({ runs: 0, pace: null, hr: null, economy: null, longest: 0 })
})
it('balken per week, maand of jaar, ook over de jaarwisseling en in Nederlandse tijd', () => {
  const list = [run('2026-12-28', 5000, 1500), run('2027-01-01', 3000, 900), run('2026-10-05', 4000, 1200), run('2026-10-04', 9000, 3000)], w = buckets(list, '3 maanden', '2027-01-01')
  expect(w.from).toBe('2026-10-05'); expect(w.bars).toHaveLength(13); expect(w.bars.at(-1)).toMatchObject({ key: '2026-12-28', km: 8, runs: 2 }); expect(w.bars[0].km).toBe(4)
  const y = buckets(list, '1 jaar', '2027-01-01'); expect(y.from).toBe('2026-02-01'); expect(y.bars).toHaveLength(12); expect(y.bars.slice(-4).map((b) => b.km)).toEqual([13, 0, 5, 3])
  expect(buckets(list, 'Alles', '2027-01-01').bars.map((b) => b.key)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']); const old = buckets([...list, run('2024-03-01', 5000, 1500)], 'Alles', '2027-01-01'); expect(old.from).toBe('2024-01-01'); expect(old.bars.map((b) => [b.key, b.km])).toEqual([['2024', 5], ['2025', 0], ['2026', 18], ['2027', 3]])
})
const a = run('2026-12-01', 5400, 1600, { splits: [[1000, 320, 140], [1000, 300, 150], [1000, 290, 160], [1000, 310, 170], [400, 80, 190]] }), b = run('2026-12-02', 2000, 590, { splits: [[1000, 280, null], [1000, 310, null]] })
it('snelste aaneengesloten kilometers, zonder het losse laatste stuk', () => {
  expect(fastest([a, b], 1)).toEqual({ run: b, seconds: 280 }); expect(fastest([a, b], 3)).toEqual({ run: a, seconds: 900 }); expect(fastest([a, b], 5)).toBeNull(); expect(fastest([run('2026-12-03', 5000, 1500)], 1)).toBeNull()
  expect([clock(899.6), clock(3599.7), clock(3725)]).toEqual(['15:00', '1:00:00', '1:02:05'])
})
it('zones tellen samen op tot alles, grenswaarde hoort bij de hogere zone; helften vergelijken', () => {
  const z = zones([a, b], 200); expect(z.map((x) => Math.round(x.minutes * 60))).toEqual([0, 0, 620, 600, 80]); expect(z.reduce((t, x) => t + x.part, 0)).toBeCloseTo(1); expect(z[2].range).toBe('140 tot 160'); expect(zones([b], 200)).toEqual([])
  expect(halves([a, b])).toEqual({ runs: 1, faster: 1, pace: -10, hr: 20 }); expect(halves([b])).toBeNull()
})
it('conclusie over conditie: alleen uit gewone loopjes, en pas bij twee aan beide kanten', () => {
  const r = (s: number, hr: number | null = 150) => run('2026-12-01', 5000, s, { avg_hr: hr }), walk = r(4000)
  expect(change([r(1500), r(1500)], [r(1650), r(1650), walk])).toBeCloseTo(10); expect(change([r(1500), r(1500)], [r(1650), walk])).toBeNull(); expect(change([r(1500), r(1500, null)], [r(1650), r(1650)])).toBeNull()
})
