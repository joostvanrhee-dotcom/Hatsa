import { expect, it } from 'vitest'
import { direction } from './motion'

it('schermen schuiven de logische kant op, en niet dubbel bij terugvegen', () => {
  expect(direction('/', '/stats', false, false)).toBe('verder'); expect(direction('/profiel', '/stats', false, false)).toBe('terug')
  expect(direction('/', '/sessie/1', false, false)).toBe('verder'); expect(direction('/training/1', '/klaar/1', false, false)).toBe('verder'); expect(direction('/klaar/1', '/', false, false)).toBe('terug')
  expect(direction('/sessie/1', '/', true, false)).toBeNull(); expect(direction('/oefening/1', '/oefeningen', true, true)).toBe('terug'); expect(direction('/maand/1', '/meldingen', false, true)).toBe('terug'); expect(direction('/', '/', false, false)).toBeNull()
})
