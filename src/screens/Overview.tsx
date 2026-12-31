import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Segments } from '../components/Segments'
import { cap, nameOf, Totals } from '../components/Totals'
import { dayKey } from '../lib/dates'
import { activeTimes, compare, count, dateText, monthDays, previous, streak, streakText } from '../lib/overview'
import type { FullWorkout } from '../lib/training'
import { sportName } from '../lib/outings'
import type { Outing } from '../lib/types'

type Entry = { at: string; title: string; to: string }

/** Kalender met totalen per maand of jaar: het begin van Stats. */
export function Overview({ who, list, out }: { who: string; list: FullWorkout[]; out: Outing[] }) {
  // De keuze staat in het adres: na het bekijken van een training kom je terug op dezelfde maand.
  const go = useNavigate(), [params, setParams] = useSearchParams()
  const today = dayKey(new Date()), period = params.get('periode') ?? today.slice(0, 7), picked = params.get('dag')
  const set = (next: Record<string, string>) => setParams({ wie: who, periode: period, ...next }, { replace: true })

  const year = period.length === 4, len = period.length
  const c = compare(list, period, today), o = compare(out, period, today), row = streak(activeTimes(list, out)), outside = out.length > 0
  const firstDay = [list[0], out[0]].filter((x) => !!x).map((x) => dayKey(x.started_at)).sort()[0], first = firstDay.slice(0, len), last = today.slice(0, len)
  const onDay = new Map<string, Entry[]>()
  const entries = [...c.now.map((w) => ({ at: w.started_at, title: w.title || 'Training', to: `/sessie/${w.id}` })), ...o.now.map((a) => ({ at: a.started_at, title: sportName(a.sport), to: `/activiteit/${a.id}` }))]
  for (const e of entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) onDay.set(dayKey(e.at), [...(onDay.get(dayKey(e.at)) ?? []), e])
  const open = (day: string) => { const l = onDay.get(day)!; if (l.length === 1) go(l[0].to); else set({ dag: day }) }

  return (
    <>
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
      <Totals list={list} out={out} period={period} today={today} />
    </>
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
