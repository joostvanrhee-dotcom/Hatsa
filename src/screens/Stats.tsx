import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { LineChart } from '../components/LineChart'
import { Segments } from '../components/Segments'
import { Empty, Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { dayKey, daysBetween } from '../lib/dates'
import { kindName } from '../lib/exercises'
import { metricsFor, nl, progress, type Progress } from '../lib/progress'
import { useNames, useStore } from '../lib/store'
import { incline, isCardio, load, setsOf, workoutVolume, type FullWorkout } from '../lib/training'
import type { Exercise, SetValues } from '../lib/types'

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

const time = (min: number) => (min < 60 ? `${nl(min, 0)} min` : `${Math.floor(min / 60)} u ${String(Math.round(min % 60)).padStart(2, '0')}`)
const mass = (kg: number) => (kg < 10_000 ? `${nl(kg, 0)} kg` : `${nl(kg / 1000)} ton`)
const minutesOf = (w: FullWorkout) => (Date.parse(w.ended_at!) - Date.parse(w.started_at)) / 60_000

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

export function Stats() {
  const { db } = useStore(), { profiles } = useAuth(), names = useNames()
  const [who, setWho] = useState(db.userId), [period, setPeriod] = useState<Period>('3 maanden')
  const workouts = useLiveQuery(async () => {
    const list = (await db.workouts.where('user_id').equals(who).toArray()).filter((w) => w.ended_at && !w.deleted_at)
    return { who, list: (await load(db, list)).filter((w) => setsOf(w).length).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at)) }
  }, [db, who])

  const other = profiles.find((p) => p.id !== db.userId), people = [db.userId, ...(other ? [other.id] : [])]
  const head = people.length > 1 && <div className="segments" role="group" aria-label="Van wie">{people.map((p) => (
    <button key={p} type="button" aria-pressed={p === who} onClick={() => setWho(p)}>{names(p)}</button>))}</div>
  if (!workouts || workouts.who !== who) return <Screen title="Stats">{head}</Screen>
  if (!workouts.list.length) return <Screen title="Stats">{head}<Empty title="Nog niets te zien">Na de eerste training verschijnt hier de vooruitgang.</Empty></Screen>

  const span = PERIODS[period], today = dayKey(new Date()), ago = (w: FullWorkout) => daysBetween(dayKey(w.started_at), today)
  const now = workouts.list.filter((w) => ago(w) < span), before = workouts.list.filter((w) => ago(w) >= span && ago(w) < span * 2)
  const rows = rowsOf(now), strength = rows.filter((r) => !isCardio(r.exercise.kind)), cardio = rows.filter((r) => isCardio(r.exercise.kind))
  const known = strength.filter((r) => r.progress.state !== 'onbekend'), better = known.filter((r) => r.progress.state === 'beter').length
  const volume = (l: FullWorkout[]) => l.reduce((t, w) => t + workoutVolume(w), 0), timed = now.filter((w) => minutesOf(w) > 0)
  const blocks = cardio.flatMap((r) => r.points.flatMap((p) => p.sets)), km = blocks.reduce((t, s) => t + incline(s).distance, 0) / 1000
  const count = (n: number) => `${n} ${n === 1 ? 'training' : 'trainingen'}`

  return (
    <Screen title="Stats">
      {head}
      <Segments label="Periode" options={Object.keys(PERIODS) as Period[]} value={period} onChange={setPeriod} />
      {!now.length && <Empty title="Geen trainingen in deze periode">Kies een langere periode om eerdere trainingen te zien.</Empty>}

      {strength.length > 0 && <section className="card" aria-label="Kracht">
        <div><p className="muted">Kracht</p><p className="headline">{!known.length ? 'Vanaf de tweede keer zie je hier je vooruitgang'
          : better && known.length === 1 ? `Sterker in ${known[0].exercise.name}`
          : better ? `Sterker in ${better} van de ${known.length} oefeningen` : 'Nog geen verschil in deze periode'}</p></div>
        <Exercises key={who} rows={strength} /></section>}

      {cardio.length > 0 && <section className="card" aria-label="Cardio">
        <div><p className="muted">Cardio</p><p className="headline">{time(blocks.reduce((t, s) => t + (s.duration_s ?? 0), 0) / 60)}{km > 0 && ` en ${nl(km)} km`}</p></div>
        <Exercises key={who} rows={cardio} /></section>}

      {now.length > 0 && <section className="card" aria-label="Hoeveel">
        <h2>Hoeveel je deed</h2>
        <dl className="totals"><div><dt>Trainingen</dt><dd>{now.length}</dd></div><div><dt>Sets</dt><dd>{now.reduce((t, w) => t + setsOf(w).length, 0)}</dd></div>
          <div><dt>Volume</dt><dd>{mass(volume(now))}</dd></div></dl>
        {timed.length > 0 && <p className="muted">Tijd: {time(timed.reduce((t, w) => t + minutesOf(w), 0))}{timed.length < now.length && `, bekend van ${timed.length} van de ${count(now.length)}`}</p>}
        {before.length > 0 && <p className="muted">{period === '1 jaar' ? 'Het jaar ervoor' : `De ${period} ervoor`}: {count(before.length)}, {mass(volume(before))} volume</p>}
      </section>}
    </Screen>
  )
}
