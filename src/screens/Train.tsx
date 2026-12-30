import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useNames, useStore } from '../lib/store'
import { activeWorkout, startWorkout } from '../lib/training'

export function Train() {
  const { db } = useStore(), { profiles, userId } = useAuth(), names = useNames(), go = useNavigate()
  const [together, setTogether] = useState(false), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false)
  const partner = profiles.find((p) => p.id !== userId)
  const data = useLiveQuery(async () => {
    const templates = await db.templates.where('user_id').equals(db.userId).sortBy('position')
    const items = await db.template_exercises.where('template_id').anyOf(templates.map((t) => t.id)).sortBy('position')
    return { active: await activeWorkout(db), templates: templates.map((t) => ({ ...t, ids: items.filter((i) => i.template_id === t.id).map((i) => i.exercise_id) })) }
  }, [db])
  if (!data) return <Screen title="Trainen">{null}</Screen>

  if (data.active) return (
    <Screen title="Trainen"><section className="card"><div><h2>{data.active.title || 'Training'} loopt nog</h2>
      <p className="muted">{data.active.created_by !== userId ? `Gestart door ${names(data.active.created_by)}. ` : ''}Rond deze eerst af voordat je een nieuwe start.</p></div>
      <button className="primary" onClick={() => go(`/training/${data.active!.id}`)}>Hervatten</button></section></Screen>
  )

  async function start(title: string, exerciseIds: string[], templateId?: string) {
    if (busy) return
    setBusy(true)
    go(`/training/${await startWorkout(db, { title, exerciseIds, templateId, partnerId: together ? partner?.id : undefined })}`)
  }
  return (
    <Screen title="Trainen" right={<button className="text" onClick={() => setEditing(!editing)}>{editing ? 'Klaar' : 'Aanpassen'}</button>}>
      {partner && !editing && <label className="card switch"><span className="grow">Samen met {partner.display_name}<small>Om en om loggen op deze telefoon</small></span>
        <input type="checkbox" role="switch" checked={together} onChange={(e) => setTogether(e.target.checked)} /></label>}
      {data.templates.length > 0 && <section className="card list">{data.templates.map((t) => editing
        ? <Link key={t.id} className="row" to={`/sjabloon/${t.id}`}><span className="grow">{t.name}</span><small>Wijzigen</small></Link>
        : <button key={t.id} className="row" onClick={() => start(t.name, t.ids, t.id)}><span className="grow">{t.name}
          {t.ids.length > 1 && <small>{t.ids.length} oefeningen</small>}</span></button>)}</section>}
      {editing ? <><Link className="secondary button" to="/sjabloon/nieuw">Nieuw sjabloon</Link><Link className="secondary button" to="/oefeningen">Oefeningen aanpassen</Link></>
        : <button className="secondary" onClick={() => start('Training', [])}>Lege training</button>}
      {!data.templates.length && <p className="muted center">Je sjablonen verschijnen zodra er internet is.</p>}
    </Screen>
  )
}
