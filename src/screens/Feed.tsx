import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { CommentLine } from '../components/Comments'
import { Picture, usePhotos } from '../components/Photos'
import { Empty, Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { dayText, timeText, weekOf } from '../lib/dates'
import { useNames, useStore } from '../lib/store'
import { outings } from '../lib/outings'
import { OutingCard } from './Outing'
import { activeTimes, streak, streakText } from '../lib/overview'
import { activeWorkout, finished, highlights, load, setsOf, summary, type FullWorkout } from '../lib/training'

const LINES = 4
function Session({ w, together }: { w: FullWorkout; together: boolean }) {
  const { profiles } = useAuth(), names = useNames(), name = names(w.user_id), photos = usePhotos(w.id)
  const other = profiles.find((p) => p.id !== w.user_id), done = w.items.filter((i) => i.sets.length), stats = highlights(w)
  // Bij geïmporteerde trainingen is het tijdstip niet bekend
  const when = w.import_batch ? dayText(w.started_at) : `${dayText(w.started_at)}, ${timeText(w.started_at)}`
  return (
    <Link to={`/sessie/${w.id}`} className="card activity">
      <div className="who"><Avatar id={w.user_id} />
        <span><b>{name}</b>{together && other && ` met ${other.display_name}`}<small>{when}</small></span></div>
      <h2>{w.title || 'Training'}</h2>
      {stats.length > 0 && <dl className="stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <ul className="lines">{done.slice(0, LINES).map((i) => <li key={i.id}><span>{i.exercise.name}</span><small>{summary(i.exercise.kind, i.sets)}</small></li>)}
        {done.length > LINES && <li><small>En nog {done.length - LINES} {done.length - LINES === 1 ? 'oefening' : 'oefeningen'}</small></li>}</ul>
      {w.notes && !w.import_batch && <p className="note">{w.notes}</p>}
      <CommentLine target={{ workout_id: w.id }} to={`/sessie/${w.id}`} />
      {photos.length > 0 && <div className={`shots ${photos.length > 1 ? 'two' : ''}`}>{photos.slice(0, 2).map((p) => <Picture key={p.id} path={p.storage_path} alt={`Foto van ${name}`} />)}</div>}
    </Link>
  )
}

export function Feed() {
  const { db } = useStore(), go = useNavigate()
  const [limit, setLimit] = useState(20)
  const data = useLiveQuery(async () => {
    const done = (await db.workouts.toArray()).filter((w) => w.ended_at && !w.deleted_at)
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
    // Een training zonder sets telt niet mee en staat niet in de feed
    const filled = (await load(db, done.slice(0, limit + 10))).filter((w) => setsOf(w).length > 0)
    const seen = new Set<string>(), joint = new Set<string>()
    for (const w of done) if (w.joint_id) { if (seen.has(w.joint_id)) joint.add(w.joint_id); seen.add(w.joint_id) }
    const out = await outings(db), all = [...filled.map((w) => ({ at: w.started_at, w, a: null })), ...out.slice(-limit - 10).map((a) => ({ at: a.started_at, w: null, a }))].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
    return { joint, mine: activeTimes(await finished(db, db.userId), out.filter((a) => a.user_id === db.userId)), list: all.slice(0, limit), more: all.length > limit, active: await activeWorkout(db) }
  }, [db, limit])
  if (!data) return <Screen title="Hatsa!">{null}</Screen>
  const week = weekOf(data.mine), row = streak(data.mine)
  return (
    <Screen title="Hatsa!" right={row > 0 && <Link className="streak" to="/stats">{streakText(row)}</Link>}>
      <section className="card">
        <Link className="plainlink" to="/stats" aria-label="Kalender en overzicht"><ol className="week" aria-label="Deze week">{week.map((d) => (
          <li key={d.name} className={`${d.done ? 'done' : ''} ${d.now ? 'now' : ''}`} aria-label={`${d.name}${d.done ? ', getraind' : ''}`}><i />{d.name}</li>))}</ol></Link>
        <button className="primary" onClick={() => go(data.active ? `/training/${data.active.id}` : '/trainen')}>
          {data.active ? `${data.active.title || 'Training'} hervatten` : 'Training starten'}</button>
      </section>
      {data.list.length ? data.list.map(({ w, a }) => (w ? <Session key={w.id} w={w} together={!!w.joint_id && data.joint.has(w.joint_id)} /> : <OutingCard key={a!.id} a={a!} />))
        : <Empty title="Nog geen trainingen">Hier komen jullie trainingen, met de nieuwste bovenaan.</Empty>}
      {data.more && <button className="secondary" onClick={() => setLimit(limit + 20)}>Meer tonen</button>}
    </Screen>
  )
}
