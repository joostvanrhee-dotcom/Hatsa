import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExercisePicker } from '../components/ExercisePicker'
import { Back, Confirm, Screen } from '../components/ui'
import { useStore } from '../lib/store'

type Item = { id: string; exercise_id: string }
export function TemplateEdit() {
  const { id = '' } = useParams(), isNew = id === 'nieuw', { db } = useStore(), go = useNavigate()
  const [name, setName] = useState(''), [items, setItems] = useState<Item[] | null>(null)
  const [picking, setPicking] = useState(false), [drop, setDrop] = useState(false), [error, setError] = useState('')
  const catalog = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e.name])), [db])

  useEffect(() => { void (async () => {
    const t = await db.templates.get(id)
    if (!isNew && t?.user_id !== db.userId) return go('/trainen', { replace: true })
    setName(t?.name ?? ''); setItems(await db.template_exercises.where('template_id').equals(id).sortBy('position'))
  })() }, [db, id, isNew, go])
  if (!items || !catalog) return null

  const bury = (rows: { id: string }[], table: 'templates' | 'template_exercises') => db.tombstones.bulkPut(rows.map((r) => ({ id: r.id, table })))
  async function save() {
    if (!name.trim()) return setError('Geef het sjabloon een naam.')
    if (!items!.length) return setError('Voeg minstens één oefening toe.')
    const key = isNew ? crypto.randomUUID() : id
    await db.transaction('rw', db.templates, db.template_exercises, db.tombstones, async () => {
      if (isNew) await db.add('templates', { id: key, user_id: db.userId, name: name.trim(), position: await db.templates.count() + 1 } as { id: string })
      else await db.change('templates', key, { name: name.trim() })
      const old = await db.template_exercises.where('template_id').equals(key).toArray(), gone = old.filter((o) => !items!.some((i) => i.id === o.id))
      await db.template_exercises.bulkDelete(gone.map((g) => g.id)); await bury(gone, 'template_exercises')
      for (const [position, i] of items!.entries()) {
        const was = old.find((o) => o.id === i.id)
        if (!was) await db.add('template_exercises', { ...i, template_id: key, position } as { id: string })
        else if (was.position !== position) await db.change('template_exercises', i.id, { position })
      }
    })
    go('/trainen')
  }
  async function destroy() {
    await db.transaction('rw', db.templates, db.template_exercises, db.tombstones, async () => {
      // De server ruimt de oefeningen van het sjabloon zelf mee op
      await db.template_exercises.where('template_id').equals(id).delete(); await db.templates.delete(id); await bury([{ id }], 'templates')
    })
    go('/trainen')
  }
  const move = (i: number, by: number) => setItems((l) => { const n = [...l!]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n })

  if (picking) return <ExercisePicker title="Oefening kiezen" onClose={() => setPicking(false)}
    onPick={(exercise_id) => { setItems([...items, { id: crypto.randomUUID(), exercise_id }]); setPicking(false) }} />
  return (
    <Screen title={isNew ? 'Nieuw sjabloon' : 'Sjabloon'} right={<Back to="/trainen" />}>
      <section className="card"><label>Naam<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label></section>
      {items.length > 0 && <section className="card list">{items.map((it, i) => { const n = catalog.get(it.exercise_id) ?? 'Oefening'; return (
        <div key={it.id} className="row still"><span className="grow">{n}</span>
          <button className="icon" aria-label={`${n} omhoog`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button className="icon" aria-label={`${n} omlaag`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button className="icon" aria-label={`${n} weghalen`} onClick={() => setItems(items.filter((x) => x.id !== it.id))}>×</button></div>) })}</section>}
      <button className="secondary" onClick={() => setPicking(true)}>Oefening toevoegen</button>
      {error && <p className="error center" role="alert">{error}</p>}
      <button className="primary" onClick={save}>Opslaan</button>
      {!isNew && <button className="text" onClick={() => setDrop(true)}>Sjabloon verwijderen</button>}
      {drop && <Confirm title="Sjabloon verwijderen?" text="Je trainingen blijven gewoon bewaard." action="Verwijderen" onNo={() => setDrop(false)} onYes={destroy} />}
    </Screen>
  )
}
