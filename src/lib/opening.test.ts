import { expect, it } from 'vitest'
import { greeting, LINES, standing } from './opening'

const at = (t: string) => new Date(t), now = at('2026-01-15T12:00:00Z') // donderdag
it('begroeting volgt de Nederlandse tijd, ook in de zomer', () => {
  expect(['2026-01-15T04:59:00Z', '2026-01-15T05:00:00Z', '2026-01-15T11:00:00Z', '2026-07-15T16:00:00Z', '2026-01-15T23:30:00Z'].map((t) => greeting(at(t)))).toEqual(['Goedenacht', 'Goedemorgen', 'Goedemiddag', 'Goedenavond', 'Goedenacht'])
})
it('stand van zaken: vandaag, deze week, nieuwe week, lang geleden of nog niets', () => {
  expect(standing([], now)).toBeNull()
  expect(standing(['2026-01-15T08:00:00Z'], now)).toBe('Vandaag al getraind. Lekker bezig.')
  expect(standing(['2026-01-06T08:00:00Z', '2026-01-15T08:00:00Z'], now)).toBe('Vandaag al getraind, en 2 weken op rij. Lekker bezig.')
  expect(standing(['2026-01-12T08:00:00Z', '2026-01-14T08:00:00Z'], now)).toBe('Deze week al 2 keer getraind.')
  expect(standing(['2026-01-06T08:00:00Z', '2026-01-11T08:00:00Z'], at('2026-01-12T12:00:00Z'))).toBe('Een nieuwe week.')
  expect(standing(['2026-01-01T08:00:00Z'], now)).toBe('14 dagen rust gehad. Je bent er klaar voor.')
})
it('geen dubbele regels', () => expect(new Set(LINES).size).toBe(LINES.length))
