import { dayKey, mondayOf, shift } from './dates'
import { km, minutes, pace } from './outings'
import { previous } from './overview'
import type { Outing } from './types'

/** Telt mee als loop: minstens een kilometer, en een tempo dat bij lopen hoort. Garmin noemt soms ook een traplooptoestel hardlopen. */
export const isRun = (a: Outing) => { const p = pace(a); return a.sport === 'running' && km(a) >= 1 && p !== null && p >= 2.5 && p <= 15 }

/** Meters per hartslag: hoe ver je komt op dezelfde inspanning. */
export const economy = (a: Outing) => (a.avg_hr && a.duration_s ? Number(a.distance_m) / (a.avg_hr * minutes(a)) : null)

export function summary(list: Outing[]) {
  const total = (l: Outing[], f: (a: Outing) => number) => l.reduce((t, a) => t + f(a), 0), far = total(list, km), long = total(list, minutes)
  const beats = list.filter((a) => a.avg_hr && a.duration_s), heart = total(beats, minutes)
  const hr = heart ? total(beats, (a) => a.avg_hr! * minutes(a)) / heart : null
  return { runs: list.length, km: far, minutes: long, pace: far ? long / far : null, hr, economy: hr ? (total(beats, km) * 1000) / (hr * heart) : null, longest: Math.max(0, ...list.map(km)) }
}

/** Hoeveel procent verder per hartslag dan eerst. Loopjes met veel wandelpauzes (trager dan 9:00 per km) vertekenen dat; zonder twee gewone loopjes aan beide kanten valt er niets te zeggen. */
export function change(now: Outing[], then: Outing[]) {
  const [a, b] = [now, then].map((l) => l.filter((x) => x.avg_hr && pace(x)! <= 9))
  return a.length < 2 || b.length < 2 ? null : (summary(a).economy! / summary(b).economy! - 1) * 100
}

export type Span = '3 maanden' | '1 jaar' | 'Alles'
export type Bucket = { key: string; kind: 'week' | 'maand' | 'jaar'; km: number; runs: number }
/** Balken per week, maand of jaar. De hele pagina rekent vanaf het begin van de eerste balk, zodat alles bij elkaar klopt. */
export function buckets(runs: Outing[], span: Span, today: string): { from: string; bars: Bucket[] } {
  const keys: string[] = []
  let kind: Bucket['kind'] = 'maand'
  if (span === '3 maanden') { kind = 'week'; for (let i = 12; i >= 0; i--) keys.push(shift(mondayOf(today), -7 * i)) } else {
    const now = today.slice(0, 7), first = runs.map((a) => dayKey(a.started_at).slice(0, 7)).sort()[0] ?? now
    if (span === '1 jaar') for (let i = 11; i >= 0; i--) keys.push(previous(now, -i))
    else for (let m = first; m <= now; m = previous(m, 1)) keys.push(m)
    if (keys.length > 18) { kind = 'jaar'; keys.splice(0, keys.length, ...new Set(keys.map((k) => k.slice(0, 4)))) }
  }
  const bars = new Map(keys.map((key) => [key, { key, kind, km: 0, runs: 0 }]))
  for (const a of runs) {
    const day = dayKey(a.started_at), bar = bars.get(kind === 'week' ? mondayOf(day) : day.slice(0, kind === 'maand' ? 7 : 4))
    if (bar) { bar.km += km(a); bar.runs++ }
  }
  return { from: `${keys[0]}-01-01`.slice(0, 10), bars: [...bars.values()] }
}

/** Snelste aaneengesloten hele kilometers binnen één loop. */
export function fastest(runs: Outing[], length: number): { run: Outing; seconds: number } | null {
  let best: { run: Outing; seconds: number } | null = null
  for (const run of runs) {
    const s = (run.splits ?? []).filter(([m]) => m === 1000).map(([, t]) => t)
    for (let i = 0; i + length <= s.length; i++) {
      const seconds = s.slice(i, i + length).reduce((a, b) => a + b, 0)
      if (!best || seconds < best.seconds) best = { run, seconds }
    }
  }
  return best
}

const ZONES = ['Heel rustig', 'Rustig', 'Matig', 'Stevig', 'Voluit']
/** Tijd per hartslagzone, met de gemiddelde hartslag van elke kilometer. Grenzen op 60, 70, 80 en 90% van de hoogst gemeten hartslag. */
export function zones(runs: Outing[], top: number) {
  const edge = [0, 0.6, 0.7, 0.8, 0.9].map((p) => Math.round(top * p)), seconds = [0, 0, 0, 0, 0]
  for (const [, s, hr] of runs.flatMap((a) => a.splits ?? [])) if (hr) seconds[edge.findLastIndex((e) => hr >= e)] += s
  const all = seconds.reduce((a, b) => a + b, 0)
  return all ? ZONES.map((name, i) => ({ name: `${i + 1}. ${name}`, range: i === 0 ? `onder ${edge[1]}` : i === 4 ? `vanaf ${edge[4]}` : `${edge[i]} tot ${edge[i + 1]}`, minutes: seconds[i] / 60, part: seconds[i] / all })) : []
}

/** Tweede helft vergeleken met de eerste, bij loopjes van minstens 4 hele kilometers. Min is sneller. */
export function halves(runs: Outing[]) {
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, pairs: { pace: number; hr: number | null }[] = []
  for (const a of runs) {
    const s = (a.splits ?? []).filter(([m]) => m === 1000), n = Math.floor(s.length / 2)
    if (n < 2) continue
    const one = s.slice(0, n), two = s.slice(-n), beats = [...one, ...two].every((x) => x[2])
    pairs.push({ pace: mean(two.map((x) => x[1])) - mean(one.map((x) => x[1])), hr: beats ? mean(two.map((x) => x[2]!)) - mean(one.map((x) => x[2]!)) : null })
  }
  if (!pairs.length) return null
  const beats = pairs.flatMap((p) => (p.hr === null ? [] : [p.hr]))
  return { runs: pairs.length, faster: pairs.filter((p) => p.pace < 0).length, pace: mean(pairs.map((p) => p.pace)), hr: beats.length ? mean(beats) : null }
}

export const DISTANCES: [string, number, number][] = [['Tot 5 km', 0, 5], ['5 tot 10 km', 5, 10], ['Vanaf 10 km', 10, Infinity]]
export const clock = (seconds: number) => {
  const s = Math.round(seconds), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}
