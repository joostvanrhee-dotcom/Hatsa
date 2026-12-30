import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PersonSwitch } from '../components/PersonSwitch'
import { Segments } from '../components/Segments'
import { Back, Empty, Screen } from '../components/ui'
import { dayKey } from '../lib/dates'
import { activeTimes, compare, count, dateText, mass, monthDays, previous, streak, streakText, time, totals } from '../lib/overview'
import { useStore } from '../lib/store'
import { finished } from '../lib/training'
import { km, MAIN_SPORTS, minutes, outings, sportName } from '../lib/outings'
import { nl } from '../lib/progress'
import type { Outing } from '../lib/types'

type Entry = { at: string; title: string; to: string }

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const nameOf = (period: string, year = true) => (period.length === 4 ? period : dateText(period, { month: 'long', ...(year ? { year: 'numeric' } : {}) }))

export function Overview() {
  // De keuze staat in het adres: na het bekijken van een training kom je terug op dezelfde maand.
  const { db } = useStore(), go = useNavigate(), [params, setParams] = useSearchParams()
  const today = dayKey(new Date()), who = params.get('wie') ?? db.userId, period = params.get('periode') ?? today.slice(0, 7), picked = params.get('dag')
  const set = (next: Record<string, string>) => setParams({ wie: who, periode: period, ...next }, { replace: true })
  const data = useLiveQuery(async () => ({ who, list: await finished(db, who), out: await outings(db, who) }), [db, who])

  const head = <PersonSwitch value={who} onChange={(wie) => set({ wie })} />, back = <Back />
  if (!data || data.who !== who) return <Screen title="Overzicht" right={back}>{head}</Screen>
  if (!data.list.length && !data.out.length) return <Screen title="Overzicht" right={back}>{head}<Empty title="Nog niets te zien">Na de eerste training verschijnt hier de kalender.</Empty></Screen>

  const { list, out } = data, year = period.length === 4, len = period.length
  const c = compare(list, period, today), o = compare(out, period, today), now = totals(c.now), then = totals(c.then), row = streak(activeTimes(list, out)), outside = out.length > 0
  const firstDay = [list[0], out[0]].filter((x) => !!x).map((x) => dayKey(x.started_at)).sort()[0], first = firstDay.slice(0, len), last = today.slice(0, len), comparable = c.comparable || o.comparable
  const number = c.now.length + o.now.length, difference = number - c.then.length - o.then.length
  const onDay = new Map<string, Entry[]>()
  const entries = [...c.now.map((w) => ({ at: w.started_at, title: w.title || 'Training', to: `/sessie/${w.id}` })), ...o.now.map((a) => ({ at: a.started_at, title: sportName(a.sport), to: `/activiteit/${a.id}` }))]
  for (const e of entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) onDay.set(dayKey(e.at), [...(onDay.get(dayKey(e.at)) ?? []), e])
  const sum = (l: Outing[], sport: string, of: (a: Outing) => number) => l.filter((a) => a.sport === sport).reduce((t, a) => t + of(a), 0)
  const others = (l: Outing[]) => l.filter((a) => !MAIN_SPORTS.includes(a.sport)).reduce((t, a) => t + minutes(a), 0)
  const open = (day: string) => { const l = onDay.get(day)!; if (l.length === 1) go(l[0].to); else set({ dag: day }) }
  const lines = ([[outside ? 'In de gym' : 'Trainingen', now.workouts, then.workouts, String], ['Sets', now.sets, then.sets, String], ['Volume', now.volume, then.volume, mass], ['Cardio', now.cardio, then.cardio, time],
    ...MAIN_SPORTS.map((s) => [sportName(s), sum(o.now, s, km), sum(o.then, s, km), (n: number) => `${nl(n)} km`] as const), ['Andere sporten', others(o.now), others(o.then), time]] as const)
    .filter(([, a, b]) => a > 0 || (comparable && b > 0))
  const until = c.running ? ` tot en met ${year ? dateText(today, { day: 'numeric', month: 'long' }) : `de ${Number(today.slice(8))}e`}` : ''

  return (
    <Screen title="Overzicht" right={back}>
      {head}
      <Segments label="Soort overzicht" options={['Maand', 'Jaar']} value={year ? 'Jaar' : 'Maand'} onChange={(v) => set({ periode: v === 'Jaar' ? period.slice(0, 4) : period.length === 7 ? period : period === today.slice(0, 4) ? today.slice(0, 7) : `${period}-12` })} />
      <section className="card" aria-label={cap(nameOf(period))}>
        <div className="pager"><button className="icon" aria-label={year ? 'Vorig jaar' : 'Vorige maand'} disabled={period <= first} onClick={() => set({ periode: previous(period) })}>‹</button>
          <h2>{cap(nameOf(period))}</h2>
          <button className="icon" aria-label={year ? 'Volgend jaar' : 'Volgende maand'} disabled={period >= last} onClick={() => set({ periode: previous(period, 1) })}>›</button></div>
        {year ? <Year year={period} list={entries} outside={outside} today={today} onPick={(m) => set({ periode: m })} />
          : <Month month={period} today={today} trained={onDay} outside={outside} picked={picked} onPick={open} />}
        {row > 0 && period === last && <p className="muted center">{streakText(row)} getraind</p>}
      </section>
      {picked && (onDay.get(picked)?.length ?? 0) > 1 && <section className="card list" aria-label="Trainingen op deze dag"><h2>{cap(dateText(picked, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
        {onDay.get(picked)!.map((w) => <Link key={w.to} className="row" to={w.to}><span className="grow">{w.title}</span></Link>)}</section>}
      <section className="card" aria-label="Totalen">
        <div><p className="headline">{number ? count(number, outside) : outside ? 'Geen activiteiten' : 'Geen trainingen'}</p>
          {comparable && <p className="muted">{difference ? `${Math.abs(difference)} ${difference > 0 ? 'meer' : 'minder'} dan in` : 'Evenveel als in'} {nameOf(c.before, c.before.slice(0, 4) !== period.slice(0, 4))}{until}</p>}</div>
        {lines.length > 0 && <table className="compare"><thead><tr><td /><th scope="col">{cap(nameOf(period, false))}</th>{comparable && <th scope="col">{cap(nameOf(c.before, false))}</th>}</tr></thead>
          <tbody>{lines.map(([label, a, b, f]) => <tr key={label}><th scope="row">{label}</th><td>{f(a)}</td>{comparable && <td>{f(b)}</td>}</tr>)}</tbody></table>}
      </section>
    </Screen>
  )
}

function Month({ month, today, trained, outside, picked, onPick }: { month: string; today: string; outside: boolean; trained: Map<string, Entry[]>; picked: string | null; onPick: (day: string) => void }) {
  const { blank, days } = monthDays(month)
  return (
    <ol className="calendar">
      {['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((d) => <li key={d} className="head" aria-hidden="true">{d}</li>)}
      {days.map((d, i) => { const n = trained.get(d)?.length ?? 0, label = dateText(d, { day: 'numeric', month: 'long' }); return (
        <li key={d} style={i ? undefined : { gridColumnStart: blank + 1 }} className={`${n ? 'on' : ''} ${d === today ? 'today' : ''} ${d === picked && n > 1 ? 'picked' : ''}`}>
          {n ? <button aria-label={`${label}, ${count(n, outside)}`} onClick={() => onPick(d)}>{Number(d.slice(8))}</button> : Number(d.slice(8))}</li>) })}
    </ol>
  )
}

function Year({ year, list, outside, today, onPick }: { year: string; list: Entry[]; outside: boolean; today: string; onPick: (month: string) => void }) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const counts = months.map((m) => list.filter((w) => dayKey(w.at).startsWith(m)).length), top = Math.max(1, ...counts)
  return (
    <ol className="bars">{months.map((m, i) => (
      <li key={m}><button aria-label={`${cap(dateText(m, { month: 'long' }))}, ${count(counts[i], outside)}`} disabled={m > today.slice(0, 7)} onClick={() => onPick(m)}>
        <span>{counts[i] || ''}</span><i style={{ height: `${(counts[i] / top) * 100}px` }} /><small>{dateText(m, { month: 'narrow' }).toLowerCase()}</small></button></li>))}</ol>
  )
}
