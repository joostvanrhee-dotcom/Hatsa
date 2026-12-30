export type Point = { date: Date; weight: number; reps: number; volume: number }

export const nl = (n: number, digits = 1) => n.toLocaleString('nl-NL', { maximumFractionDigits: digits })

/** Vergelijkt de eerste en laatste training in een periode. Bewust zonder (geschatte) 1RM. */
export function progress(points: Point[]): { better: boolean; text: string } {
  if (points.length === 0) return { better: false, text: 'Nog niet gedaan in deze periode' }
  if (points.length === 1) return { better: false, text: 'Eerste keer in deze periode' }
  const a = points[0], b = points[points.length - 1]
  const kg = b.weight - a.weight, reps = b.reps - a.reps
  if (kg > 0) return { better: true, text: `${nl(kg)} kg zwaarder` }
  if (kg === 0 && reps > 0) return { better: true, text: `${reps} ${reps === 1 ? 'rep' : 'reps'} meer met hetzelfde gewicht` }
  if (b.volume > a.volume) return { better: true, text: `${nl(((b.volume - a.volume) / a.volume) * 100, 0)}% meer volume` }
  if (kg === 0 && reps === 0 && b.volume === a.volume) return { better: false, text: 'Gelijk gebleven' }
  return { better: false, text: kg < 0 ? `${nl(-kg)} kg lichter` : 'Iets minder dan aan het begin' }
}
