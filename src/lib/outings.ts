import type { HatsaDb } from './db'
import { nl } from './progress'
import type { Outing } from './types'
import { time } from './overview'

const NAMES: Record<string, string> = {
  running: 'Hardlopen', cycling: 'Fietsen', walking: 'Wandelen', lap_swimming: 'Zwemmen', open_water_swimming: 'Zwemmen', swimming: 'Zwemmen', yoga: 'Yoga', pilates: 'Pilates',
  rowing: 'Roeien', indoor_rowing: 'Roeien', kayaking: 'Kajakken', tennis: 'Tennis', padel: 'Padel', soccer: 'Voetbal', ice_skating: 'Schaatsen', inline_skating: 'Skaten',
  resort_skiing: 'Skiën', resort_skiing_snowboarding_ws: 'Wintersport', resort_snowboarding: 'Snowboarden', stand_up_paddleboarding: 'Suppen', elliptical: 'Crosstrainer', hiit: 'HIIT', bouldering: 'Boulderen',
}
export const sportName = (sport: string) => NAMES[sport] ?? 'Activiteit'
/** Sporten met een eigen plek in Stats en het overzicht; de rest telt samen. */
export const MAIN_SPORTS = ['running', 'cycling', 'walking']
/** Dit log je al in Hatsa! zelf en zou dus dubbel in beeld komen. */
const IN_GYM = ['strength_training', 'indoor_cardio', 'stair_climbing', 'stairmaster']

export async function outings(db: HatsaDb, userId?: string): Promise<Outing[]> {
  const all = await (userId ? db.external_activities.where('user_id').equals(userId) : db.external_activities.toCollection()).toArray()
  return all.filter((a) => !a.deleted_at && !IN_GYM.includes(a.sport)).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
}

export const km = (a: Outing) => Number(a.distance_m ?? 0) / 1000
export const minutes = (a: Outing) => (a.duration_s ?? 0) / 60
/** Minuten per kilometer; null als de afstand te klein is om iets te zeggen. */
export const pace = (a: Outing) => (km(a) >= 0.1 && a.duration_s ? minutes(a) / km(a) : null)
export const speed = (a: Outing) => (km(a) >= 0.1 && a.duration_s ? km(a) / (a.duration_s / 3600) : null)
export const paceText = (p: number) => { const s = Math.round(p * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} /km` }
export const kmText = (n: number) => `${nl(n, n < 100 ? 2 : 0)} km`

export function facts(a: Outing, all = false): [label: string, value: string][] {
  const p = pace(a), v = speed(a), up = Number(a.elevation_m ?? 0), out: [string, string][] = []
  if (km(a) > 0) out.push(['Afstand', kmText(km(a))])
  if (a.duration_s) out.push(['Tijd', time(minutes(a))])
  if (a.sport === 'running' && p) out.push(['Tempo', paceText(p)])
  if (a.sport === 'cycling' && v) out.push(['Snelheid', `${nl(v)} km/u`])
  if (up >= 1 && (all || out.length < 3)) out.push(['Hoogtemeters', nl(up, 0)])
  if (all && a.avg_hr) out.push(['Gemiddelde hartslag', String(a.avg_hr)])
  if (all && a.max_hr) out.push(['Hoogste hartslag', String(a.max_hr)])
  return out
}

type OutingMetric = { name: string; unit: string; value: (a: Outing) => number | null; label: (n: number) => string; hint?: string }
const distance: OutingMetric = { name: 'Afstand', unit: 'km', value: (a) => km(a) || null, label: kmText }
const duration: OutingMetric = { name: 'Tijd', unit: 'min', value: (a) => minutes(a) || null, label: time }
const climb: OutingMetric = { name: 'Hoogte', unit: 'm', value: (a) => (a.elevation_m == null ? null : Number(a.elevation_m)), label: (n) => `${nl(n, 0)} hoogtemeters` }
export const outingMetrics = (sport: string): OutingMetric[] =>
  sport === 'running' ? [distance, { name: 'Tempo', unit: 'min per km', value: pace, label: paceText, hint: 'Lager is sneller' }, duration]
    : sport === 'cycling' ? [distance, { name: 'Snelheid', unit: 'km/u', value: speed, label: (n) => `${nl(n)} km/u` }, climb] : [distance, duration]
