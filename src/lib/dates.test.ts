import { expect, it } from 'vitest'
import { dayKey, dayText, daysBetween, mondayOf, weekOf } from './dates'
it('rekent in Nederlandse tijd', () => { expect(dayKey('2026-12-31T23:30:00Z')).toBe('2027-01-01'); expect(dayKey('2027-07-01T22:30:00Z')).toBe('2027-07-02') })
it('week loopt door over de jaarwisseling', () => {
  expect(mondayOf('2027-01-01')).toBe('2026-12-28')
  expect(weekOf(['2026-12-29T10:00:00Z', '2027-01-03T22:30:00Z', '2027-01-03T23:30:00Z'], '2027-01-01T10:00:00Z').map((d) => d.done)).toEqual([false, true, false, false, false, false, true])
})
it('zomertijd verschuift geen dag', () => { expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2); expect(mondayOf('2027-03-28')).toBe('2027-03-22') })
it('leesbare dag', () => {
  const now = '2027-01-02T10:00:00Z'
  expect([dayText(now, now), dayText('2027-01-01T10:00:00Z', now), dayText('2026-12-29T10:00:00Z', now), dayText('2026-12-01T10:00:00Z', now)]).toEqual(['Vandaag', 'Gisteren', 'Dinsdag', '1 dec 2026'])
})
