import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { Avatar } from '../components/Avatar'
import { RouteMap } from '../components/RouteMap'
import { Back, Screen } from '../components/ui'
import { dayText, timeText } from '../lib/dates'
import { facts, sportName } from '../lib/outings'
import { useNames, useStore } from '../lib/store'
import { fetchRoute } from '../lib/routes'
import { supabase } from '../lib/supabase'
import type { Outing } from '../lib/types'

export function OutingCard({ a }: { a: Outing }) {
  const name = useNames()(a.user_id), list = facts(a)
  return (
    <Link to={`/activiteit/${a.id}`} className="card activity">
      <div className="who"><Avatar id={a.user_id} /><span><b>{name}</b><small>{dayText(a.started_at)}, {timeText(a.started_at)}</small></span></div>
      <h2>{sportName(a.sport)}</h2>
      {list.length > 0 && <dl className="stats">{list.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {a.route && <RouteMap route={a.route} />}
    </Link>
  )
}

export function OutingDetail() {
  const { id = '' } = useParams(), { db } = useStore(), name = useNames()
  const a = useLiveQuery(async () => (await db.external_activities.get(id)) ?? null, [db, id])
  // Een oude activiteit openen haalt de route meteen op, zonder op de rest te wachten
  const wanted = a && a.user_id === db.userId && a.route === null && Number(a.distance_m) > 0 ? a.id : null
  useEffect(() => { if (wanted) void db.external_activities.get(wanted).then((x) => x && fetchRoute(db, supabase, x)).catch(() => {}) }, [db, wanted])
  if (a === undefined) return null
  if (a === null || a.deleted_at) return <Screen title="Niet gevonden" right={<Back to="/" />}><p className="muted">Deze activiteit bestaat niet meer.</p></Screen>
  return (
    <Screen title={sportName(a.sport)} right={<Back />}>
      <section className="card"><p className="muted">{name(a.user_id)}, {dayText(a.started_at)}, {timeText(a.started_at)}</p>
        <table className="compare"><tbody>{facts(a, true).map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
        {a.route && <RouteMap route={a.route} link />}
        <p className="muted">Uit Garmin Connect</p></section>
    </Screen>
  )
}
