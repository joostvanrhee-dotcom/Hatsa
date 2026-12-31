import { expect, it } from 'vitest'
import { fitFile, ROUND, runFile, zipFile } from '../../tests/fit'
import { decode, encode, fitPoints, mapView, readFile, readFit, routeOf, splitsOf, simplify, unzipFit, type Point } from './route'

it('leest gps-punten uit het bestand en slaat lege punten over', async () => {
  for (const big of [false, true]) { const p = fitPoints(fitFile(ROUND, big)); expect(p).toHaveLength(90); expect(p[7][0]).toBeCloseTo(ROUND[7][0], 6); expect(p[7][1]).toBeCloseTo(ROUND[7][1], 6) }
  for (const packed of [true, false]) expect(Buffer.from((await unzipFit(zipFile('1.fit', fitFile(ROUND), packed)))!).equals(fitFile(ROUND))).toBe(true)
})
it('zonder gps een lege route, bij een kapot bestand een fout', async () => {
  expect(await routeOf(zipFile('1.fit', fitFile([])).toString('base64'))).toBe(''); expect(await routeOf(zipFile('1.gpx', Buffer.from('<gpx/>')).toString('base64'))).toBe('')
  await expect(routeOf(Buffer.from('<html>geen zip, maar een foutpagina</html>').toString('base64'))).rejects.toThrow(); await expect(routeOf(zipFile('1.fit', Buffer.from('geen fit, wel genoeg tekst')).toString('base64'))).rejects.toThrow()
})
it('de lijn blijft binnen een paar meter gelijk en blijft kort', async () => {
  // bekend voorbeeld uit de beschrijving van dit formaat
  const known: Point[] = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]; expect(encode(known)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@'); expect(decode(encode(known))).toEqual(known)
  const text = await routeOf(zipFile('1.fit', fitFile(ROUND)).toString('base64')); expect(text).toMatch(/^[?-~]+$/); expect(decode(text).length).toBeLessThan(90); expect(decode(text)[0][0]).toBeCloseTo(ROUND[0][0], 5)
  const long: Point[] = Array.from({ length: 40_000 }, (_, i) => [52 + i / 1e5 + Math.sin(i / 9) / 900, 5 + Math.cos(i / 7) / 900]); const from = performance.now(); expect(simplify(long).length).toBe(600); expect(performance.now() - from).toBeLessThan(3000); expect(encode(simplify(long)).length).toBeLessThan(20_000)
})
it('de hele route past op de kaart, ook als hij heel kort of heel lang is', () => {
  for (const p of [ROUND, [[52.1, 5.1], [52.1, 5.1]], [[50, 3], [53.5, 7.2]]] as Point[][]) {
    const m = mapView(p, 480, 280); for (const [x, y] of m.line) { expect(x).toBeGreaterThanOrEqual(33); expect(x).toBeLessThanOrEqual(447); expect(y).toBeGreaterThanOrEqual(33); expect(y).toBeLessThanOrEqual(247) }
    expect(m.zoom).toBeLessThanOrEqual(16); expect(m.tiles.length).toBeLessThanOrEqual(9)
  }
})
it('tempo en hartslag per kilometer, zonder de pauze mee te tellen', async () => {
  const paces = [350, 330, 320], { splits, route } = await readFile(zipFile('1.fit', runFile([...paces, 340])).toString('base64')); expect(route).not.toBe('')
  expect(splits.map((s) => s[0])).toEqual([1000, 1000, 1000, 1000]); splits.slice(0, 3).forEach((s, i) => expect(Math.abs(s[1] - paces[i])).toBeLessThanOrEqual(1)); expect(splits.map((s) => s[2])).toEqual([140, 145, 150, 155])
  const { track } = readFit(runFile([350, 330])); expect(track[track.length - 1].t).toBe(680)
})
it('laatste stukje, ontbrekende afstand en één grote sprong', () => {
  const s = (t: number, d: number, hr: number | null = null) => ({ t, d, hr }); expect(splitsOf([])).toEqual([]); expect(splitsOf([s(0, 0), s(30, 90)])).toEqual([])
  expect(splitsOf([s(0, 0), s(300, 1000), s(420, 1400)])).toEqual([[1000, 300, null], [400, 120, null]]); expect(splitsOf([s(0, 0), s(900, 3000, 150)])).toEqual([[1000, 300, 150], [1000, 300, 150], [1000, 300, 150]])
  expect(readFit(fitFile(ROUND)).track).toEqual([])
})
