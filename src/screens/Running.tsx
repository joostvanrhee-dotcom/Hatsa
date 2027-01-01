import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BarChart } from '../components/BarChart'
import { LineChart } from '../components/LineChart'
import { PersonSwitch } from '../components/PersonSwitch'
import { Segments } from '../components/Segments'
import { cap } from '../components/Totals'
import { Back, Empty, Screen } from '../components/ui'
import { dayKey, dayText, shift } from '../lib/dates'
import { km, kmText, minutes, outings, pace, paceText } from '../lib/outings'
import { dateText, time } from '../lib/overview'
import { nl } from '../lib/progress'
import { buckets, change, clock, DISTANCES, economy, fastest, halves, isRun, summary, zones, type Bucket, type Span } from '../lib/running'
import { useStore } from '../lib/store'
import type { Outing } from '../lib/types'

const SPANS = ['3 maanden', '1 jaar', 'Alles'] as const
const METRICS = {
  Tempo: { unit: 'min per km', value: pace, label: paceText, hint: 'Lager is sneller', about: 'Gemiddeld tempo per loop.' },
  Conditie: { unit: 'meter per hartslag', value: economy, label: (n: number) => `${nl(n, 2)} m per hartslag`, hint: 'Hoger is beter', about: 'Hoe ver je komt per hartslag. Stijgt de lijn, dan loop je sneller met dezelfde inspanning. Warmte, heuvels en wandelpauzes drukken hem.' },
  Hartslag: { unit: 'slagen per minuut', value: (a: Outing) => a.avg_hr, label: (n: number) => `${nl(n, 0)} per minuut`, hint: undefined, about: 'Gemiddelde hartslag per loop.' },
  Afstand: { unit: 'km', value: (a: Outing) => km(a), label: kmText, hint: undefined, about: 'Afstand per loop.' },
}
type Metric = keyof typeof METRICS
const beats = (n: number | null) => (n === null ? '–' : nl(n, 0)), tempo = (n: number | null) => (n === null ? '–' : paceText(n))
const times = (n: number) => `${n} keer`

/** De laatste vier weken naast de vier ervoor. */
function Now({ runs, today }: { runs: Outing[]; today: string }) {
  const between = (from: number, to: number) => runs.filter((a) => { const d = dayKey(a.started_at); return d > shift(today, -from) && d <= shift(today, -to) })
  const recent = between(28, 0), earlier = between(56, 28), now = summary(recent), then = summary(earlier), diff = change(recent, earlier)
  const rows = ([['Afstand', (s) => `${nl(s.km)} km`], ['Tijd', (s) => time(s.minutes)], ['Tempo', (s) => tempo(s.pace)], ['Hartslag', (s) => beats(s.hr)], ['Meter per hartslag', (s) => (s.economy === null ? '–' : s.economy.toFixed(2).replace('.', ','))], ['Langste loop', (s) => kmText(s.longest)]] as [string, (s: typeof now) => string][])
  return (
    <section className="card" aria-label="Laatste 4 weken">
      <div><p className="muted">Laatste 4 weken</p><p className="headline">{now.runs ? `${times(now.runs)}, ${nl(now.km)} km` : 'Niet gelopen'}</p>
        {diff !== null && <p className="muted">{Math.abs(diff) < 2 ? 'Per hartslag kom je ongeveer even ver als de 4 weken ervoor' : `Per hartslag kom je ${nl(Math.abs(diff), 0)}% ${diff > 0 ? 'verder' : 'minder ver'} dan de 4 weken ervoor`}</p>}</div>
      {(now.runs > 0 || then.runs > 0) && <table className="compare"><thead><tr><td /><th scope="col">Nu</th><th scope="col">Ervoor</th></tr></thead>
        <tbody><tr><th scope="row">Aantal</th><td>{now.runs}</td><td>{then.runs}</td></tr>
          {rows.map(([label, f]) => <tr key={label}><th scope="row">{label}</th><td>{now.runs ? f(now) : '–'}</td><td>{then.runs ? f(then) : '–'}</td></tr>)}</tbody></table>}
    </section>
  )
}

function Volume({ bars, runs }: { bars: Bucket[]; runs: Outing[] }) {
  const s = summary(runs), { kind } = bars[0], short = (d: string) => dateText(d, { day: 'numeric', month: 'short' })
  const when = (b: Bucket) => (kind === 'week' ? `Week van ${short(b.key)}` : kind === 'maand' ? cap(dateText(b.key, { month: 'long', year: 'numeric' })) : b.key)
  return (
    <section className="card" aria-label={`Per ${kind}`}>
      <div><p className="muted">Kilometers per {kind}</p><p className="headline">{nl(s.km, 0)} km in {times(s.runs)}</p><p className="muted">Gemiddeld {nl(s.km / bars.length)} km per {kind}, {time(s.minutes)} in totaal</p></div>
      <BarChart key={kind + bars.length} name={`Kilometers per ${kind}`} bars={bars.map((b) => ({ key: b.key, value: b.km, label: b.runs ? `${nl(b.km)} km, ${times(b.runs)}` : 'Niet gelopen', when: when(b), tick: kind === 'maand' ? dateText(b.key, { month: 'narrow' }).toLowerCase() : kind === 'jaar' ? `'${b.key.slice(2)}` : undefined }))}
        from={kind === 'week' ? short(bars[0].key) : undefined} to="deze week" />
    </section>
  )
}

function Trend({ runs }: { runs: Outing[] }) {
  const names = (Object.keys(METRICS) as Metric[]).filter((n) => runs.some((a) => METRICS[n].value(a) !== null)), [pick, setPick] = useState<Metric>('Tempo'), name = names.includes(pick) ? pick : names[0], m = METRICS[name]
  return (
    <section className="card" aria-label="Verloop">
      <div><h2>Verloop</h2><p className="muted">{m.about}</p></div>
      <Segments label="Grafiek van je loopjes" options={names} value={name} onChange={setPick} />
      <LineChart key={name} name={name} unit={m.unit} hint={m.hint} data={runs.flatMap((a) => { const value = m.value(a); return value === null ? [] : [{ date: new Date(a.started_at), value, label: m.label(value) }] })} />
    </section>
  )
}

function Best({ all, recent }: { all: Outing[]; recent: Outing[] }) {
  const rows = [1, 3, 5, 10, 15, 20].flatMap((n) => { const best = fastest(all, n); return best ? [{ n, best, now: fastest(recent, n) }] : [] })
  if (!rows.length) return null
  return (
    <section className="card" aria-label="Snelste tijden">
      <div><h2>Snelste tijden</h2><p className="muted">Binnen een loop, gerekend in hele kilometers. Je echte beste tijd kan dus iets sneller zijn.</p></div>
      <div className="list">{rows.map(({ n, best, now }) => <Link key={n} className="row" to={`/activiteit/${best.run.id}`}>
        <span className="grow">{n} km<small>{dayText(best.run.started_at)}{now && now.run !== best.run && `. Laatste 3 maanden: ${clock(now.seconds)}`}</small></span>
        <span className="figure">{clock(best.seconds)}<small>{paceText(best.seconds / 60 / n)}</small></span></Link>)}</div>
    </section>
  )
}

function Effort({ runs, top }: { runs: Outing[]; top: number }) {
  const list = zones(runs, top)
  if (!list.length) return null
  const easy = list[0].part + list[1].part
  return (
    <section className="card" aria-label="Hartslagzones">
      <div><h2>Hartslagzones</h2><p className="muted">{nl(easy * 100, 0)}% van je looptijd was rustig (zone 1 en 2)</p></div>
      <ul className="zones">{list.map((z) => <li key={z.name}><div className="split"><span>{z.name}<small>{z.range}</small></span><span className="figure">{nl(z.part * 100, 0)}%<small>{time(z.minutes)}</small></span></div><div className="meter"><i style={{ width: `${z.part * 100}%` }} /></div></li>)}</ul>
      <p className="muted">Geschat met je hoogst gemeten hartslag ({top}) en het gemiddelde per kilometer. Je horloge kan andere grenzen gebruiken.</p>
    </section>
  )
}

function Pacing({ runs }: { runs: Outing[] }) {
  const h = halves(runs)
  if (!h) return null
  const s = Math.round(Math.abs(h.pace)), b = h.hr === null ? null : Math.round(h.hr)
  return (
    <section className="card" aria-label="Opbouw">
      <div><h2>Opbouw van je loop</h2><p className="muted">Eerste en tweede helft vergeleken, bij loopjes vanaf 4 km</p></div>
      <table className="compare"><tbody><tr><th scope="row">Tweede helft</th><td>{s ? `${s} s per km ${h.pace < 0 ? 'sneller' : 'trager'}` : 'Even snel'}</td></tr>
        <tr><th scope="row">Sneller geëindigd</th><td>{h.faster} van de {h.runs}</td></tr>
        {b !== null && <tr><th scope="row">Hartslag tweede helft</th><td>{b ? `${Math.abs(b)} ${b > 0 ? 'hoger' : 'lager'}` : 'Gelijk'}</td></tr>}</tbody></table>
    </section>
  )
}

function Distances({ runs }: { runs: Outing[] }) {
  const rows = DISTANCES.map(([label, from, to]) => ({ label, s: summary(runs.filter((a) => km(a) >= from && km(a) < to)) })).filter((r) => r.s.runs)
  return (
    <section className="card" aria-label="Per afstand"><h2>Per afstand</h2>
      <table className="compare splits"><thead><tr><th scope="col">Afstand</th><th scope="col">Keer</th><th scope="col">Tempo</th><th scope="col">Hartslag</th></tr></thead>
        <tbody>{rows.map(({ label, s }) => <tr key={label}><th scope="row">{label}</th><td>{s.runs}</td><td>{tempo(s.pace)}</td><td>{beats(s.hr)}</td></tr>)}</tbody></table></section>
  )
}

function Extremes({ all }: { all: Outing[] }) {
  const most = (f: (a: Outing) => number) => all.reduce((a, b) => (f(b) > f(a) ? b : a)), far = most(km), long = most(minutes), climb = most((a) => Number(a.elevation_m ?? 0)), up = Number(climb.elevation_m ?? 0)
  const week = new Map<string, number>()
  for (const a of all) { const d = dayKey(a.started_at); const key = buckets([a], '3 maanden', d).bars.at(-1)!.key; week.set(key, (week.get(key) ?? 0) + km(a)) }
  const [monday, sum] = [...week].reduce((a, b) => (b[1] > a[1] ? b : a))
  const rows: [string, string, Outing][] = [['Verste loop', kmText(km(far)), far], ['Langste tijd', time(minutes(long)), long], ...(up >= 1 ? [['Meeste hoogtemeters', `${nl(up, 0)} m`, climb] as [string, string, Outing]] : [])]
  return (
    <section className="card" aria-label="Uitschieters"><h2>Uitschieters</h2>
      <div className="list">{rows.map(([label, value, a]) => <Link key={label} className="row" to={`/activiteit/${a.id}`}><span className="grow">{label}<small>{dayText(a.started_at)}</small></span><span className="figure">{value}</span></Link>)}
        <div className="row still"><span className="grow">Meeste in een week<small>Week van {dateText(monday, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span><span className="figure">{nl(sum)} km</span></div></div></section>
  )
}

function Runs({ runs }: { runs: Outing[] }) {
  const [all, setAll] = useState(false), list = [...runs].reverse()
  return (
    <section className="card" aria-label="Alle loopjes"><h2>Loopjes</h2>
      <div className="list">{list.slice(0, all ? undefined : 5).map((a) => <Link key={a.id} className="row" to={`/activiteit/${a.id}`}>
        <span className="grow">{kmText(km(a))}<small>{dayText(a.started_at)}</small></span><span className="figure">{tempo(pace(a))}<small>{a.avg_hr ? `hartslag ${a.avg_hr}` : time(minutes(a))}</small></span></Link>)}</div>
      {list.length > 5 && <button className="secondary" onClick={() => setAll(!all)}>{all ? 'Minder tonen' : `Alle ${list.length} tonen`}</button>}</section>
  )
}

export function Running() {
  const { db } = useStore(), [params, setParams] = useSearchParams(), who = params.get('wie') ?? db.userId, [span, setSpan] = useState<Span>('3 maanden')
  const data = useLiveQuery(async () => ({ who, out: await outings(db, who) }), [db, who])
  const back = <Back />, head = <PersonSwitch value={who} onChange={(wie) => setParams({ wie }, { replace: true })} />
  if (!data || data.who !== who) return <Screen title="Hardlopen" right={back}>{head}</Screen>
  const named = data.out.filter((a) => a.sport === 'running'), all = named.filter(isRun)
  if (!all.length) return <Screen title="Hardlopen" right={back}>{head}<Empty title="Nog geen loopjes">Zodra er een loop uit Garmin binnenkomt, zie je hier hoe het ervoor staat.</Empty></Screen>

  const today = dayKey(new Date()), { from, bars } = buckets(all, span, today), since = (day: string) => all.filter((a) => dayKey(a.started_at) >= day), runs = since(from)
  const top = Math.max(0, ...data.out.map((a) => a.max_hr ?? 0)), waiting = all.filter((a) => a.splits == null).length, left = named.length - all.length
  return (
    <Screen title="Hardlopen" right={back}>
      {head}
      <Now runs={all} today={today} />
      <Segments label="Periode" options={SPANS} value={span} onChange={setSpan} />
      {runs.length ? <>
        <Volume bars={bars} runs={runs} />
        <Trend key={who} runs={runs} />
        {top > 0 && <Effort runs={runs} top={top} />}
        <Pacing runs={runs} />
        <Distances runs={runs} />
        <Runs key={`${who}${span}`} runs={runs} /></> : <Empty title="Geen loopjes in deze periode">Kies een langere periode om eerdere loopjes te zien.</Empty>}
      <h2 className="part">Van altijd</h2>
      <Best all={all} recent={since(buckets(all, '3 maanden', today).from)} />
      <Extremes all={all} />
      {(waiting > 0 || left > 0) && <p className="muted">{[waiting > 0 && `Van ${waiting} ${waiting === 1 ? 'loop zijn' : 'loopjes zijn'} de kilometers nog niet opgehaald; die tellen nog niet mee bij zones, opbouw en snelste tijden.`,
        left > 0 && `${left} ${left === 1 ? 'activiteit telt' : 'activiteiten tellen'} hier niet mee: korter dan 1 km, of een tempo dat niet bij lopen past.`].filter(Boolean).join(' ')}</p>}
    </Screen>
  )
}
