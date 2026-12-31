import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PersonSwitch } from '../components/PersonSwitch'
import { Picture } from '../components/Photos'
import { cap, nameOf, Totals } from '../components/Totals'
import { Back, Empty, Screen } from '../components/ui'
import { dayKey } from '../lib/dates'
import { outings } from '../lib/outings'
import { dateText, streakText } from '../lib/overview'
import { markRead, notices, recap } from '../lib/recap'
import { useNames, useStore } from '../lib/store'
import { finished } from '../lib/training'
import { OutingCard } from './Outing'

export function Notices() {
  const { db } = useStore(), list = useLiveQuery(() => notices(db), [db])
  if (!list) return <Screen title="Meldingen">{null}</Screen>
  return (
    <Screen title="Meldingen">
      {list.length ? <section className="card list">{list.map((n) => (
        <Link key={n.month} className="row" to={`/maand/${n.month}`} aria-label={`Overzicht van ${nameOf(n.month)}${n.unread ? ', nieuw' : ''}`}>
          <span className="grow">Je overzicht van {dateText(n.month, { month: 'long' })} staat klaar<small>{dateText(n.from, { day: 'numeric', month: 'long', year: 'numeric' })}</small></span>
          {n.unread && <i className="dot" />}</Link>))}</section>
        : <Empty title="Nog geen meldingen">Aan het begin van elke maand staat hier een overzicht van de maand ervoor.</Empty>}
    </Screen>
  )
}

export function MonthRecap() {
  const { month = '' } = useParams(), { db } = useStore(), names = useNames(), [params, setParams] = useSearchParams()
  const today = dayKey(new Date()), ready = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month < today.slice(0, 7), who = params.get('wie') ?? db.userId
  useEffect(() => { if (ready) void markRead(db, month) }, [db, month, ready])
  const data = useLiveQuery(async () => {
    if (!ready) return null
    const list = await finished(db, who), out = await outings(db, who), r = recap(list, out, month), ids = new Set(r.workouts.map((w) => w.id)), joint = r.workouts.flatMap((w) => (w.joint_id ? [w.joint_id] : []))
    // Samen telt alleen als de training van de ander er ook echt is
    const both = new Set((await db.workouts.where('joint_id').anyOf(joint).toArray()).filter((w) => w.user_id !== who && w.ended_at && !w.deleted_at).map((w) => w.joint_id))
    const photos = (await db.workout_photos.where('workout_id').anyOf([...ids]).sortBy('created_at'))
    return { who, list, out, r, together: both.size, photos }
  }, [db, who, month, ready])

  const back = <Back to="/meldingen" />
  if (!ready) return <Screen title="Overzicht" right={back}><p className="muted">Dit overzicht staat klaar zodra de maand voorbij is.</p></Screen>
  const head = <PersonSwitch value={who} onChange={(wie) => setParams({ wie }, { replace: true })} />, title = cap(nameOf(month))
  if (!data || data.who !== who) return <Screen title={title} right={back}>{head}</Screen>
  const { list, out, r, together, photos } = data
  if (!r.days) return <Screen title={title} right={back}>{head}<Empty title="Niets gelogd">{names(who)} heeft in deze maand niets in Hatsa! staan.</Empty></Screen>
  const facts = [['Dagen actief', `${r.days} van de ${r.of}`], ...(together ? [['Samen getraind', `${together} keer`]] : []), ...(r.favourite ? [['Vaakst gedaan', `${r.favourite.name}, ${r.favourite.times} keer`]] : []),
    ...(r.streak > 1 ? [['Eind van de maand', streakText(r.streak)]] : [])]
  return (
    <Screen title={title} right={back}>
      {head}
      <Totals list={list} out={out} period={month} today={today} />
      <section className="card" aria-label="Opvallend"><h2>Opvallend</h2><table className="compare"><tbody>{facts.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table></section>
      {r.better.length > 0 && <section className="card" aria-label="Vooruitgang"><div><h2>Vooruitgang</h2><p className="muted">Vergeleken met het begin van de maand</p></div>
        <ul className="lines">{r.better.slice(0, 5).map((b) => <li key={b.exercise.id}><span>{b.exercise.name}</span><small className="better">{b.text}</small></li>)}</ul></section>}
      {r.longest && <><h2 className="part">Langste afstand</h2><OutingCard a={r.longest} /></>}
      {photos.length > 0 && <section className="card" aria-label="Foto's"><h2>Foto's</h2><div className={`shots ${photos.length > 1 ? 'two' : ''}`}>{photos.slice(0, 6).map((p) => <Picture key={p.id} path={p.storage_path} alt={`Foto van ${names(who)}`} />)}</div></section>}
    </Screen>
  )
}
