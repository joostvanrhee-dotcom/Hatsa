import { expect, it } from 'vitest'
import { facts, outingMetrics, paceText, sportName } from './outings'
import type { Outing } from './types'

const a = (sport: string, distance_m: number | null, duration_s: number | null, more = {}) => ({ id: 'x', user_id: 'u', sport, started_at: '2026-12-20T08:00:00Z', distance_m, duration_s, elevation_m: null, avg_hr: null, max_hr: null, deleted_at: null, ...more }) as Outing
it('hardlopen, fietsen en wandelen tonen wat ertoe doet', () => {
  expect(facts(a('running', 5000, 1659))).toEqual([['Afstand', '5 km'], ['Tijd', '28 min'], ['Tempo', '5:32 /km']])
  expect(facts(a('cycling', 42195, 5400, { elevation_m: 210 }))).toEqual([['Afstand', '42,2 km'], ['Tijd', '1 u 30'], ['Snelheid', '28,1 km/u']])
  expect(facts(a('walking', 3210, 2400, { elevation_m: 14.6 }))).toEqual([['Afstand', '3,21 km'], ['Tijd', '40 min'], ['Hoogtemeters', '15']])
  expect(facts(a('running', 5000, 1659, { avg_hr: 150, max_hr: 171 }), true).slice(3)).toEqual([['Gemiddelde hartslag', '150'], ['Hoogste hartslag', '171']])
})
it('zonder afstand of duur geen onzin, en afronden geeft nooit 60 seconden', () => {
  expect(facts(a('yoga', 0, 1800))).toEqual([['Tijd', '30 min']]); expect(facts(a('running', 20, 600))).toEqual([['Afstand', '0,02 km'], ['Tijd', '10 min']]); expect(facts(a('running', null, null))).toEqual([])
  expect(paceText(5.9999)).toBe('6:00 /km'); expect([sportName('running'), sportName('kitesurfing')]).toEqual(['Hardlopen', 'Activiteit'])
  expect(outingMetrics('running')[1].value(a('running', 0, 100))).toBeNull()
})
