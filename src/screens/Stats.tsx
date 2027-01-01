import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { LineChart } from '../components/LineChart'
import { Link, useSearchParams } from 'react-router-dom'
import { PersonSwitch } from '../components/PersonSwitch'
import { Segments } from '../components/Segments'
import { Empty, Screen } from '../components/ui'
import { dayKey, daysBetween } from '../lib/dates'
import { kindName } from '../lib/exercises'
import { metricsFor, nl, progress, type Progress } from '../lib/progress'
import { km, MAIN_SPORTS, minutes, outingMetrics, outings, sportName } from '../lib/outings'
import { count, mass, time } from '../lib/overview'
import { isRun } from '../lib/running'
import { useStore } from '../lib/store'
import { finished, incline, isCardio, setsOf, workoutVolume, type FullWorkout } from '../lib/training'
import type { Exercise, Outing, SetValues } from '../lib/types'
import { Overview } from './Overview'

const PERIODS = { '4 weken': 28, '3 maanden': 91, '1 jaar': 365, Alles: Infinity }
type Period = keyof typeof PERIODS
type Row = { exercise: Exercise; name: string; points: { date: Date; sets: SetValues[] }[]; progress: Progress }

/** Per oefening alle keren in deze periode, oudste eerst. Dezelfde oefening twee keer in één training telt samen. */
function rowsOf(workouts: FullWorkout[]): Row[] {
  const rows = new Map<string, Omit<Row, 'progress' | 'name'>>()
  for (const w of workouts) {
    const today = new Map<string, SetValues[]>()
    for (const i of w.items) if (i.sets.length) {
      today.set(i.exercise.id, [...(today.get(i.exercise.id) ?? []), ...i.sets])
      if (!rows.has(i.exercise.id)) rows.set(i.exercise.id, { exercise: i.exercise, points: [] })
    }
    for (const [id, sets] of today) rows.get(id)!.points.push({ date: new Date(w.started_at), sets })
  }
  const last = (r: Omit<Row, 'progress' | 'name'>) => +r.points[r.points.length - 1].date
  return [...rows.values()].sort((a, b) => b.points.length - a.points.length || last(b) - last(a))
    // Twee vormen van dezelfde oefening, bijvoorbeeld eerst kg en later seconden
    .map((r, _, l) => ({ ...r, name: l.some((x) => x !== r && x.exercise.name === r.exercise.name) ? `${r.exercise.name} (${kindName(r.exercise).toLowerCase()})` : r.exercise.name, progress: progress(r.exercise.kind, r.points.map((p) => p.sets)) }))
}

function Exercises({ rows }: { rows: Row[] }) {
  const [pick, setPick] = useState(''), [metric, setMetric] = useState(''), [all, setAll] = useState(false)
  const row = rows.find((r) => r.exercise.id === pick) ?? rows[0], { exercise: e } = row
  const metrics = metricsFor(e.kind).filter((m) => row.points.some((p) => m.value(p.sets) !== null)), shown = metrics.find((m) => m.name === metric) ?? metrics[0]
  const others = rows.filter((r) => r !== row)
  return (
    <>
      <div><h2>{row.name}</h2><p className="muted">{row.progress.text}{e.per_dumbbell && '. Gewicht per dumbbell'}</p></div>
      {metrics.length > 1 && <Segments label={`Grafiek van ${e.name}`} options={metrics.map((m) => m.name)} value={shown.name} onChange={setMetric} />}
      <LineChart key={`${e.id}${shown.name}`} name={`${e.name}, ${shown.name.toLowerCase()}`} unit={shown.unit} hint={shown.hint}
        data={row.points.flatMap((p) => { const value = shown.value(p.sets); return value === null ? [] : [{ date: p.date, value, label: shown.label(p.sets) }] })} />
      {others.length > 0 && <div className="list">{others.slice(0, all ? undefined : 4).map((r) => (
        <button key={r.exercise.id} className="row" onClick={(ev) => { setPick(r.exercise.id); ev.currentTarget.closest('section')?.scrollIntoView({ block: 'start' }) }}>
          <span className="grow">{r.name}</span><small className={r.progress.state === 'beter' ? 'better' : ''}>{r.points.length === 1 ? 'Eén keer' : r.progress.text}</small></button>))}</div>}
      {others.length > 4 && <button className="secondary" onClick={() => setAll(!all)}>{all ? 'Minder tonen' : 'Alle oefeningen'}</button>}
    </>
  )
}

/** Hardlopen, fietsen of wandelen: hoe vaak, hoe ver en het verloop. */
function Outside({ sport, list, more }: { sport: string; list: Outing[]; more?: ReactNode }) {
  const [metric, setMetric] = useState(''), metrics = outingMetrics(sport).filter((m) => list.some((a) => m.value(a) !== null)), shown = metrics.find((m) => m.name === metric) ?? metrics[0]
  const far = list.reduce((t, a) => t + km(a), 0), long = list.reduce((t, a) => t + minutes(a), 0)
  return (
    <section className="card" aria-label={sportName(sport)}>
      <div><p className="muted">{sportName(sport)}</p><p className="headline">{list.length} keer{far > 0 ? `, ${nl(far)} km` : ''}</p>{long > 0 && <p className="muted">{time(long)} in totaal</p>}</div>
      {metrics.length > 1 && <Segments label={`Grafiek van ${sportName(sport).toLowerCase()}`} options={metrics.map((m) => m.name)} value={shown.name} onChange={setMetric} />}
      {shown && <LineChart key={shown.name} name={`${sportName(sport)}, ${shown.name.toLowerCase()}`} unit={shown.unit} hint={shown.hint}
        data={list.flatMap((a) => { const value = shown.value(a); return value === null ? [] : [{ date: new Date(a.started_at), value, label: shown.label(value) }] })} />}
      {more}
    </section>
  )
}

export function Stats() {
  const { db } = useStore()
  const [params, setParams] = useSearchParams(), who = params.get('wie') ?? db.userId, [period, setPeriod] = useState<Period>('3 maanden')
  const workouts = useLiveQuery(async () => ({ who, list: await finished(db, who), out: await outings(db, who) }), [db, who])

  const head = <PersonSwitch value={who} onChange={(wie) => setParams((p) => { const next = new URLSearchParams(p); next.set('wie', wie); next.delete('dag'); return next }, { replace: true })} />
  if (!workouts || workouts.who !== who) return <Screen title="Stats">{head}</Screen>
  if (!workouts.list.length && !workouts.out.length) return <Screen title="Stats">{head}<Empty title="Nog niets te zien">Na de eerste training verschijnen hier je kalender en vooruitgang.</Empty></Screen>

  const span = PERIODS[period], today = dayKey(new Date()), ago = (w: FullWorkout) => daysBetween(dayKey(w.started_at), today)
  const now = workouts.list.filter((w) => ago(w) < span), before = workouts.list.filter((w) => ago(w) >= span && ago(w) < span * 2)
  const out = workouts.out.filter((a) => daysBetween(dayKey(a.started_at), today) < span)
  const running = workouts.out.some(isRun) && <Link className="button secondary" to={`/hardlopen?wie=${who}`}>Alles over hardlopen</Link>
  const rows = rowsOf(now), strength = rows.filter((r) => !isCardio(r.exercise.kind)), cardio = rows.filter((r) => isCardio(r.exercise.kind))
  const known = strength.filter((r) => r.progress.state !== 'onbekend'), better = known.filter((r) => r.progress.state === 'beter').length
  const volume = (l: FullWorkout[]) => l.reduce((t, w) => t + workoutVolume(w), 0)
  const blocks = cardio.flatMap((r) => r.points.flatMap((p) => p.sets)), km = blocks.reduce((t, s) => t + incline(s).distance, 0) / 1000

  return (
    <Screen title="Stats">
      {head}
      <Overview who={who} list={workouts.list} out={workouts.out} />

      <h2 className="part">Vooruitgang</h2>
      <Segments label="Periode" options={Object.keys(PERIODS) as Period[]} value={period} onChange={setPeriod} />
      {!now.length && !out.length && <Empty title="Geen trainingen in deze periode">Kies een langere periode om eerdere trainingen te zien.</Empty>}

      {strength.length > 0 && <section className="card" aria-label="Kracht">
        <div><p className="muted">Kracht</p><p className="headline">{!known.length ? 'Vanaf de tweede keer zie je hier je vooruitgang'
          : better && known.length === 1 ? `Sterker in ${known[0].exercise.name}`
          : better ? `Sterker in ${better} van de ${known.length} oefeningen` : 'Nog geen verschil in deze periode'}</p></div>
        <Exercises key={who} rows={strength} /></section>}

      {cardio.length > 0 && <section className="card" aria-label="Cardio">
        <div><p className="muted">Cardio</p><p className="headline">{time(blocks.reduce((t, s) => t + (s.duration_s ?? 0), 0) / 60)}{km > 0 && ` en ${nl(km)} km`}</p></div>
        <Exercises key={who} rows={cardio} /></section>}

      {MAIN_SPORTS.map((s) => { const list = out.filter((a) => a.sport === s); return list.length > 0 ? <Outside key={`${who}${s}`} sport={s} list={list} more={s === 'running' && running} /> : s === 'running' && running && <div key="loop">{running}</div> })}

      {now.length > 0 && <section className="card" aria-label="Hoeveel">
        <h2>Hoeveel je deed</h2>
        <dl className="totals"><div><dt>Trainingen</dt><dd>{now.length}</dd></div><div><dt>Sets</dt><dd>{now.reduce((t, w) => t + setsOf(w).length, 0)}</dd></div>
          <div><dt>Volume</dt><dd>{mass(volume(now))}</dd></div></dl>
        {before.length > 0 && <p className="muted">{period === '1 jaar' ? 'Het jaar ervoor' : `De ${period} ervoor`}: {count(before.length)}, {mass(volume(before))} volume</p>}
      </section>}
    </Screen>
  )
}
