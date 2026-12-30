import { useState } from 'react'
import { LineChart } from '../components/LineChart'
import { Segments } from '../components/Segments'
import { Screen } from '../components/ui'
import { nl, progress } from '../lib/progress'
import { ago, exercises, history, people, today, trained, type Who } from './data'

const periods = { '4 weken': 28, '3 maanden': 91, '1 jaar': 365, Alles: 9999 }
type Period = keyof typeof periods

export function Stats() {
  const [who, setWho] = useState<Who>('Joost')
  const [period, setPeriod] = useState<Period>('3 maanden')
  const [pick, setPick] = useState('Squat')
  const [metric, setMetric] = useState<'Gewicht' | 'Volume'>('Gewicht')
  const [all, setAll] = useState(false)

  const rows = exercises.map((e) => {
    const points = history(who, e).filter((p) => p.date >= ago(periods[period]))
    return { name: e.name, points, ...progress(points) }
  })
  const better = rows.filter((r) => r.better).length
  const row = rows.find((r) => r.name === pick)!
  const span = Math.min(periods[period], 354)
  const count = (from: number, to: number) => { let n = 0; for (let d = from + 1; d <= to; d++) if (trained(who, ago(d))) n++; return n }
  const now = count(0, span), before = period === 'Alles' || period === '1 jaar' ? null : count(span, span * 2)

  const first = new Date(today.getFullYear(), today.getMonth(), 1, 12)
  const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()

  return (
    <Screen title="Stats">
      <Segments label="Van wie" options={people} value={who} onChange={setWho} />
      <Segments label="Periode" options={Object.keys(periods) as Period[]} value={period} onChange={setPeriod} />

      <section className="card">
        <div><p className="muted">Kracht</p><p className="headline">Sterker in {better} van de {rows.length} oefeningen</p></div>
        <div className="split"><div><h2>{row.name}</h2><p className="muted">{row.text}</p></div>
          <button className="text" onClick={() => setMetric(metric === 'Gewicht' ? 'Volume' : 'Gewicht')}>Toon {metric === 'Gewicht' ? 'volume' : 'gewicht'}</button></div>
        <LineChart name={`${row.name}, ${metric.toLowerCase()}`} unit="kg" data={row.points.map((p) => metric === 'Gewicht'
          ? { date: p.date, value: p.weight, label: `${nl(p.weight)} kg x ${p.reps}` }
          : { date: p.date, value: p.volume, label: `${nl(p.volume, 0)} kg volume` })} />
        <div className="list">
          {rows.filter((r) => r.name !== pick).slice(0, all ? undefined : 3).map((r) => (
            <button key={r.name} className="row" onClick={() => { setPick(r.name); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
              <span className="grow">{r.name}</span><small>{r.text}</small></button>
          ))}
        </div>
        <button className="secondary" onClick={() => setAll(!all)}>{all ? 'Minder tonen' : 'Alle oefeningen'}</button>
      </section>

      <section className="card">
        <h2>Hoeveel je deed</h2>
        <dl className="totals">
          <div><dt>Trainingen</dt><dd>{now}</dd></div><div><dt>Tijd</dt><dd>{nl(now * 0.95, 0)} uur</dd></div>
          <div><dt>Volume</dt><dd>{nl(now * (who === 'Joost' ? 9.4 : 5.8), 0)} ton</dd></div>
        </dl>
        {before !== null && <p className="muted">In de periode ervoor: {before} trainingen</p>}
      </section>

      <section className="card">
        <h2>{today.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase())}</h2>
        <ol className="calendar">
          {['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((d) => <li key={d} className="head">{d}</li>)}
          {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => <li key={`l${i}`} />)}
          {Array.from({ length: days }, (_, i) => {
            const on = trained(who, new Date(first.getFullYear(), first.getMonth(), i + 1, 12))
            return <li key={i} className={on ? 'on' : ''} aria-label={`${i + 1}${on ? ', getraind' : ''}`}>{i + 1}</li>
          })}
        </ol>
      </section>
    </Screen>
  )
}
