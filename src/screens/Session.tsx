import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Comments } from '../components/Comments'
import { PhotoCard } from '../components/Photos'
import { Back, Confirm, Screen } from '../components/ui'
import { dayText } from '../lib/dates'
import { marked, tracking } from '../lib/period'
import { nl } from '../lib/progress'
import { useNames, useStore, useSync } from '../lib/store'
import { durationText, incline, load, remove, setText, setsOf, workoutVolume, type FullWorkout } from '../lib/training'

export function Totals({ w }: { w: FullWorkout }) {
  const sets = setsOf(w), volume = workoutVolume(w), duration = durationText(w)
  return <dl className="totals">{duration && <div><dt>Duur</dt><dd>{duration}</dd></div>}<div><dt>Sets</dt><dd>{sets.length}</dd></div>
    {volume > 0 && <div><dt>Volume</dt><dd>{nl(volume, 0)} kg</dd></div>}</dl>
}

export function SessionDetail() {
  const { id = '' } = useParams(), { db } = useStore(), name = useNames(), go = useNavigate(), [ask, setAsk] = useState(false), from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const w = useLiveQuery(async () => { const x = await db.workouts.get(id); return x && !x.deleted_at ? (await load(db, [x]))[0] : null }, [db, id])
  const period = useLiveQuery(async () => !!(await tracking(db)) && marked(db, id), [db, id])
  if (w === undefined) return null
  if (w === null) return <Screen title="Niet gevonden" right={<Back to="/" />}><p className="muted">Deze training bestaat niet meer.</p></Screen>
  const own = w.user_id === db.userId, by = new Set(setsOf(w).map((s) => s.entered_by).filter((x) => x !== w.user_id))
  return (
    <Screen title={w.title || 'Training'} right={<Back to={from} />}>
      <section className="card"><p className="muted">{name(w.user_id)}, {dayText(w.started_at)}</p><Totals w={w} />
        {by.size > 0 && <p className="muted">Ingevoerd door {[...by].map(name).join(' en ')}</p>}{own && period && <p className="then">Je was ongesteld</p>}{w.notes && <p className="notes">{w.notes}</p>}</section>
      <PhotoCard workoutId={w.id} edit={false} />
      {w.items.filter((i) => i.sets.length).map((i) => (
        <section key={i.id} className="card"><h2>{i.exercise.name}</h2><ol className="plain">{i.sets.map((s, k) => (
          <li key={s.id}><span>{k + 1}</span>{setText(i.exercise.kind, s)}
            {i.exercise.kind === 'incline_walk' && <small>{nl(incline(s).distance / 1000, 2)} km, {nl(incline(s).climb, 0)} hm</small>}</li>))}</ol></section>))}
      <Comments target={{ workout_id: w.id }} />
      {(own || w.joint_id) && <Link className="secondary button" to={`/training/${w.id}`}>Wijzigen</Link>}
      {own && <button className="text" onClick={() => setAsk(true)}>Training verwijderen</button>}
      {ask && <Confirm title="Training verwijderen?" text="Hij verdwijnt bij jullie allebei uit de app." action="Verwijderen" onNo={() => setAsk(false)}
        onYes={async () => { await remove(db, 'workouts', w.id); go('/', { replace: true }) }} />}
    </Screen>
  )
}

export function Done() {
  const { id = '' } = useParams(), { db } = useStore(), name = useNames(), go = useNavigate(), { pending } = useSync()
  const list = useLiveQuery(async () => {
    const x = await db.workouts.get(id); if (!x) return []
    const all = await load(db, x.joint_id ? await db.workouts.where('joint_id').equals(x.joint_id).toArray() : [x])
    return all.filter((w) => !w.deleted_at && setsOf(w).length).sort((a, b) => Number(b.user_id === db.userId) - Number(a.user_id === db.userId))
  }, [db, id]) ?? []
  return (
    <Screen title={`${list[0]?.title || 'Training'} klaar`}>
      {list.map((w) => <section key={w.id} className="card">{list.length > 1 && <h2>{name(w.user_id)}</h2>}<Totals w={w} /></section>)}
      <button className="primary" onClick={() => go('/', { replace: true })}>Naar de feed</button>
      {pending > 0 && <p className="muted center" role="status">Bewaard op deze telefoon. Wordt verstuurd zodra er internet is.</p>}
    </Screen>
  )
}
