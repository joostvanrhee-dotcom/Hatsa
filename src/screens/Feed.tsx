import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Picture, usePhotos } from '../components/Photos'
import { Empty, Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { dayText, weekOf } from '../lib/dates'
import { useNames, useStore } from '../lib/store'
import { activeWorkout, durationText, load, setsOf, type FullWorkout } from '../lib/training'

function Session({ w }: { w: FullWorkout }) {
  const name = useNames()(w.user_id), photo = usePhotos(w.id)[0]
  return (
    <Link to={`/sessie/${w.id}`} className="row session">
      <b className="initial" aria-hidden="true">{name[0]}</b>
      <span className="grow">{w.title || 'Training'}<small>{[name, durationText(w)].filter(Boolean).join(', ')}</small></span>
      <small>{dayText(w.started_at)}</small>
      {photo && <Picture path={photo.storage_path} alt={`Foto van ${name}`} />}
    </Link>
  )
}

export function Feed() {
  const { db } = useStore(), { profiles } = useAuth(), go = useNavigate()
  const [limit, setLimit] = useState(20)
  const data = useLiveQuery(async () => {
    const done = (await db.workouts.orderBy('started_at').reverse().toArray()).filter((w) => w.ended_at && !w.deleted_at)
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
    // Een training zonder sets telt niet mee en staat niet in de feed
    const filled = (await load(db, done.slice(0, limit + 10))).filter((w) => setsOf(w).length > 0)
    return { list: filled.slice(0, limit), more: filled.length > limit, active: await activeWorkout(db) }
  }, [db, limit])
  const opening = profiles.filter((p) => p.opening_path).sort((a, b) => (b.opening_updated_at ?? '').localeCompare(a.opening_updated_at ?? ''))[0]
  if (!data) return <Screen title="Hatsa!">{null}</Screen>
  const week = weekOf(data.list.filter((w) => w.user_id === db.userId).map((w) => w.started_at))
  return (
    <Screen title="Hatsa!">
      <section className="card">
        <ol className="week" aria-label="Deze week">{week.map((d) => (
          <li key={d.name} className={`${d.done ? 'done' : ''} ${d.now ? 'now' : ''}`} aria-label={`${d.name}${d.done ? ', getraind' : ''}`}><i />{d.name}</li>))}</ol>
        <button className="primary" onClick={() => go(data.active ? `/training/${data.active.id}` : '/trainen')}>
          {data.active ? `${data.active.title || 'Training'} hervatten` : 'Training starten'}</button>
      </section>
      {opening && <figure className="card opening"><Picture path={opening.opening_path!} alt="Openingsfoto" />
        {opening.opening_caption && <figcaption>{opening.opening_caption}</figcaption>}</figure>}
      {data.list.length ? <section className="card list">{data.list.map((w) => <Session key={w.id} w={w} />)}</section>
        : <Empty title="Nog geen trainingen">Hier komen jullie trainingen, met de nieuwste bovenaan.</Empty>}
      {data.more && <button className="secondary" onClick={() => setLimit(limit + 20)}>Meer tonen</button>}
    </Screen>
  )
}
