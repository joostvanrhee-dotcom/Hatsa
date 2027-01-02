import { dayKey, daysBetween, mondayOf } from './dates'
import { streak, streakText } from './overview'

/** Eén regel per keer opstarten, op volgorde, dus nooit twee keer dezelfde achter elkaar. */
export const LINES = [
  'Je hoeft geen zin te hebben. Je hoeft alleen te gaan.', 'Guts guts guts!', 'Eén set is altijd beter dan geen set.', 'Good things come to those who sweat.', 'Begin klein, maar begin.',
  'Toev toev toev!', 'Sterk word je op de dagen dat het tegenzit.', 'Die schijven door het dak heen!', 'Niemand kreeg ooit spijt van een training.', 'Nog eentje. En dan nog eentje.',
]
export const TURN_KEY = 'hatsa-opening-beurt'
export function nextLine() {
  const turn = Number(localStorage.getItem(TURN_KEY)) || 0
  localStorage.setItem(TURN_KEY, String((turn + 1) % LINES.length))
  return LINES[turn % LINES.length]
}

export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return hour < 6 ? 'Goedenacht' : hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond'
}

/** Hoe je ervoor staat, uit je eigen trainingen. Null als er nog niets is gedaan. */
export function standing(times: string[], now = new Date()): string | null {
  if (!times.length) return null
  const today = dayKey(now), days = times.map((t) => dayKey(t)), rest = daysBetween([...days].sort().at(-1)!, today), week = days.filter((d) => mondayOf(d) === mondayOf(today)).length, row = streak(times, now)
  const weeks = row > 1 ? streakText(row) : null
  if (rest <= 0) return `Vandaag al getraind${weeks ? `, en ${weeks}` : ''}. Lekker bezig.`
  if (rest >= 4) return `${rest} dagen rust gehad. Je bent er klaar voor.`
  return `${week ? `Deze week al ${week} keer getraind` : 'Een nieuwe week'}${weeks ? `, ${weeks}` : ''}.`
}
