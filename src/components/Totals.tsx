import { compare, count, dateText, mass, time, totals } from '../lib/overview'
import { km, MAIN_SPORTS, minutes, sportName } from '../lib/outings'
import { nl } from '../lib/progress'
import type { FullWorkout } from '../lib/training'
import type { Outing } from '../lib/types'

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export const nameOf = (period: string, year = true) => (period.length === 4 ? period : dateText(period, { month: 'long', ...(year ? { year: 'numeric' } : {}) }))

/** Totalen van een maand of jaar, naast de periode ervoor. */
export function Totals({ list, out, period, today }: { list: FullWorkout[]; out: Outing[]; period: string; today: string }) {
  const c = compare(list, period, today), o = compare(out, period, today), now = totals(c.now), then = totals(c.then), outside = out.length > 0, comparable = c.comparable || o.comparable
  const number = c.now.length + o.now.length, difference = number - c.then.length - o.then.length
  const sum = (l: Outing[], sport: string, of: (a: Outing) => number) => l.filter((a) => a.sport === sport).reduce((t, a) => t + of(a), 0)
  const others = (l: Outing[]) => l.filter((a) => !MAIN_SPORTS.includes(a.sport)).reduce((t, a) => t + minutes(a), 0)
  const lines = ([[outside ? 'In de gym' : 'Trainingen', now.workouts, then.workouts, String], ['Sets', now.sets, then.sets, String], ['Volume', now.volume, then.volume, mass], ['Cardio', now.cardio, then.cardio, time],
    ...MAIN_SPORTS.map((s) => [sportName(s), sum(o.now, s, km), sum(o.then, s, km), (n: number) => `${nl(n)} km`] as const), ['Andere sporten', others(o.now), others(o.then), time]] as const)
    .filter(([, a, b]) => a > 0 || (comparable && b > 0))
  const until = c.running ? ` tot en met ${period.length === 4 ? dateText(today, { day: 'numeric', month: 'long' }) : `de ${Number(today.slice(8))}e`}` : ''
  return (
    <section className="card" aria-label="Totalen">
      <div><p className="headline">{number ? count(number, outside) : outside ? 'Geen activiteiten' : 'Geen trainingen'}</p>
        {comparable && <p className="muted">{difference ? `${Math.abs(difference)} ${difference > 0 ? 'meer' : 'minder'} dan in` : 'Evenveel als in'} {nameOf(c.before, c.before.slice(0, 4) !== period.slice(0, 4))}{until}</p>}</div>
      {lines.length > 0 && <table className="compare"><thead><tr><td /><th scope="col">{cap(nameOf(period, false))}</th>{comparable && <th scope="col">{cap(nameOf(c.before, false))}</th>}</tr></thead>
        <tbody>{lines.map(([label, a, b, f]) => <tr key={label}><th scope="row">{label}</th><td>{f(a)}</td>{comparable && <td>{f(b)}</td>}</tr>)}</tbody></table>}
    </section>
  )
}
