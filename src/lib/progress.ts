import type { Kind, SetValues } from './types'

export const nl = (n: number, digits = 1) => n.toLocaleString('nl-NL', { maximumFractionDigits: digits })
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits
const sum = (sets: SetValues[], f: (s: SetValues) => number) => sets.reduce((t, s) => t + f(s), 0)
const seconds = (s: SetValues) => s.duration_s ?? 0
const metres = (s: SetValues) => ((s.speed_kmh ?? 0) / 3.6) * seconds(s)
/** Gemiddelde over de blokken, gewogen naar tijd. */
const average = (sets: SetValues[], f: (s: SetValues) => number) => (sum(sets, seconds) ? sum(sets, (s) => f(s) * seconds(s)) / sum(sets, seconds) : 0)

/** De zwaarste set: meeste kilo's, daarna meeste reps of tijd. Bij hulpgewicht zijn minder kilo's zwaarder. */
export function heaviest(kind: Kind, sets: SetValues[]): SetValues {
  const w = (s: SetValues) => (kind === 'assisted_reps' ? -1 : 1) * (s.weight_kg ?? 0), size = (s: SetValues) => s.reps ?? s.duration_s ?? 0
  return [...sets].sort((a, b) => w(b) - w(a) || size(b) - size(a))[0]
}
/** Onbekende reps (oude trainingen) zijn niet nul: dan is er geen totaal. */
const whole = (sets: SetValues[], f: (s: SetValues) => number) => (sets.some((s) => s.reps === null) ? null : sum(sets, f))
const volume = (sets: SetValues[]) => whole(sets, (s) => (s.weight_kg ?? 0) * s.reps!)
const reps = (sets: SetValues[]) => whole(sets, (s) => s.reps!)
const times = (s: SetValues) => (s.reps === null ? '' : ` x ${s.reps}`)

export type Metric = { name: string; unit: string; value: (sets: SetValues[]) => number | null; label: (sets: SetValues[]) => string; hint?: string }
const minutes: Metric = { name: 'Duur', unit: 'min', value: (s) => round(sum(s, seconds) / 60), label: (s) => `${nl(sum(s, seconds) / 60)} min` }

/** Wat er per soort oefening in een grafiek kan. De eerste is de belangrijkste. Bewust nergens een (geschatte) 1RM. */
export function metricsFor(kind: Kind): Metric[] {
  const top = (s: SetValues[]) => heaviest(kind, s)
  const totalReps: Metric = { name: 'Alle reps', unit: 'reps', value: reps, label: (s) => `${nl(reps(s) ?? 0, 0)} reps samen` }
  switch (kind) {
    case 'weight_reps': return [
      { name: 'Gewicht', unit: 'kg', value: (s) => top(s).weight_kg, label: (s) => `${nl(top(s).weight_kg ?? 0, 2)} kg${times(top(s))}` },
      { name: 'Volume', unit: 'kg', value: volume, label: (s) => `${nl(volume(s) ?? 0, 0)} kg volume` }]
    case 'assisted_reps': return [
      { name: 'Hulp', unit: 'kg', value: (s) => top(s).weight_kg, label: (s) => `${nl(top(s).weight_kg ?? 0, 2)} kg hulp${times(top(s))}`, hint: 'Lager is sterker' }, totalReps]
    case 'bodyweight_reps': return [
      { name: 'Beste set', unit: 'reps', value: (s) => Math.max(...s.map((x) => x.reps ?? 0)), label: (s) => `${Math.max(...s.map((x) => x.reps ?? 0))} reps` }, totalReps]
    case 'duration': return [
      { name: 'Beste set', unit: 'sec', value: (s) => Math.max(...s.map(seconds)), label: (s) => `${Math.max(...s.map(seconds))} sec` },
      { name: 'Samen', unit: 'sec', value: (s) => sum(s, seconds), label: (s) => `${sum(s, seconds)} sec samen` }]
    case 'stairmaster': return [minutes,
      { name: 'Level', unit: 'level', value: (s) => round(average(s, (x) => x.level ?? 0)), label: (s) => `Level ${nl(average(s, (x) => x.level ?? 0))}` }]
    case 'incline_walk': return [minutes,
      { name: 'Afstand', unit: 'km', value: (s) => round(sum(s, metres) / 1000, 2), label: (s) => `${nl(sum(s, metres) / 1000, 2)} km` },
      { name: 'Snelheid', unit: 'km/u', value: (s) => round(average(s, (x) => x.speed_kmh ?? 0)), label: (s) => `Gemiddeld ${nl(average(s, (x) => x.speed_kmh ?? 0))} km/u` },
      { name: 'Helling', unit: '%', value: (s) => round(average(s, (x) => x.incline_pct ?? 0)), label: (s) => `Gemiddeld ${nl(average(s, (x) => x.incline_pct ?? 0))}%` }]
  }
}

export type Progress = { state: 'beter' | 'gelijk' | 'minder' | 'onbekend'; text: string }
const more = (n: number, one: string, many: string) => `${nl(n)} ${n === 1 ? one : many}`

/** Vergelijkt de eerste en de laatste training in een periode, in één korte zin. */
export function progress(kind: Kind, points: SetValues[][]): Progress {
  if (points.length === 0) return { state: 'onbekend', text: 'Nog niet gedaan in deze periode' }
  if (points.length === 1) return { state: 'onbekend', text: 'Eén keer in deze periode' }
  const a = points[0], b = points[points.length - 1]

  if (kind === 'stairmaster' || kind === 'incline_walk') {
    const diff = (f: (s: SetValues[]) => number) => round(f(b) - f(a)), avg = (f: (s: SetValues) => number) => diff((s) => round(average(s, f)))
    const parts: [number, string, string][] = [[diff((s) => sum(s, seconds) / 60), 'min langer', 'min korter'], ...(kind === 'stairmaster'
      ? [[avg((s) => s.level ?? 0), 'level hoger', 'level lager']] as [number, string, string][]
      : [[avg((s) => s.incline_pct ?? 0), '% steiler', '% vlakker'], [avg((s) => s.speed_kmh ?? 0), 'km/u sneller', 'km/u langzamer']] as [number, string, string][])]
    const say = (n: number, word: string) => `${nl(Math.abs(n))}${word.startsWith('%') ? '' : ' '}${word}`
    const up = parts.filter((p) => p[0] > 0), down = parts.filter((p) => p[0] < 0)
    if (up.length) return { state: 'beter', text: up.slice(0, 2).map((p) => say(p[0], p[1])).join(' en ') }
    if (down.length) return { state: 'minder', text: say(down[0][0], down[0][2]) }
    return { state: 'gelijk', text: 'Gelijk gebleven' }
  }
  if (kind === 'duration') {
    const best = (s: SetValues[]) => Math.max(...s.map(seconds)), d = best(b) - best(a), t = sum(b, seconds) - sum(a, seconds)
    if (d > 0) return { state: 'beter', text: `${d} sec langer` }
    if (d === 0 && t > 0) return { state: 'beter', text: `${t} sec meer in totaal` }
    return d === 0 && t === 0 ? { state: 'gelijk', text: 'Gelijk gebleven' } : { state: 'minder', text: d < 0 ? `${-d} sec korter` : `${-t} sec minder in totaal` }
  }

  const help = kind === 'assisted_reps', x = heaviest(kind, a), y = heaviest(kind, b)
  const kg = round(((y.weight_kg ?? 0) - (x.weight_kg ?? 0)) * (help ? -1 : 1), 2), known = x.reps !== null && y.reps !== null, r = known ? y.reps! - x.reps! : 0
  const work = kind === 'weight_reps' ? volume : reps, va = work(a), vb = work(b), noun = kind === 'weight_reps' ? 'volume' : 'reps'
  if (kg > 0) return { state: 'beter', text: `${nl(kg, 2)} kg ${help ? 'minder hulp' : kind === 'bodyweight_reps' ? 'extra gewicht erbij' : 'zwaarder'}` }
  if (kg === 0 && r > 0) return { state: 'beter', text: `${more(r, 'rep', 'reps')} meer${kind === 'bodyweight_reps' ? '' : help ? ' met dezelfde hulp' : ' met hetzelfde gewicht'}` }
  if (va && vb && vb > va) return { state: 'beter', text: `${nl(Math.max(1, ((vb - va) / va) * 100), 0)}% meer ${noun}` }
  if (kg < 0) return { state: 'minder', text: `${nl(-kg, 2)} kg ${help ? 'meer hulp' : kind === 'bodyweight_reps' ? 'minder extra gewicht' : 'lichter'}` }
  if (r < 0) return { state: 'minder', text: `${more(-r, 'rep', 'reps')} minder` }
  if (va !== null && vb !== null && vb < va) return { state: 'minder', text: `${nl(Math.max(1, ((va - vb) / va) * 100), 0)}% minder ${noun}` }
  return { state: 'gelijk', text: 'Gelijk gebleven' }
}
