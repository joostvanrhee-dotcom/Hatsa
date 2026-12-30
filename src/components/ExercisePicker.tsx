import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type FormEvent } from 'react'
import { useStore } from '../lib/store'
import type { Kind } from '../lib/types'
import { Screen } from './ui'

const GROUPS = ['borst', 'rug', 'schouders', 'biceps', 'triceps', 'quadriceps', 'hamstrings', 'billen', 'kuiten', 'core', 'cardio', 'overig']
const KINDS: Record<string, [Kind, boolean]> = {
  'Gewicht en reps': ['weight_reps', false], 'Dumbbells en reps': ['weight_reps', true],
  'Lichaamsgewicht en reps': ['bodyweight_reps', false], 'Hulpgewicht en reps': ['assisted_reps', false], 'Tijd in seconden': ['duration', false],
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function ExercisePicker({ title, onPick, onClose }: { title: string; onPick: (id: string) => void; onClose: () => void }) {
  const { db } = useStore()
  const [query, setQuery] = useState(''), [making, setMaking] = useState(false)
  const all = useLiveQuery(() => db.exercises.filter((e) => !e.archived).toArray(), [db]) ?? []
  const found = all.filter((e) => `${e.name} ${e.muscle_group}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name))
  useEffect(() => { window.scrollTo(0, 0) }, [])

  async function make(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget), name = String(f.get('name')).trim()
    if (!name) return
    const [kind, per_dumbbell] = KINDS[String(f.get('kind'))], id = crypto.randomUUID()
    await db.add('exercises', { id, owner_id: db.userId, name, muscle_group: String(f.get('group')), kind, per_dumbbell, archived: false } as { id: string })
    onPick(id)
  }

  if (making) return (
    <Screen title="Eigen oefening" right={<button className="text" onClick={() => setMaking(false)}>Terug</button>}>
      <form className="card" onSubmit={make}>
        <label>Naam<input name="name" defaultValue={query} maxLength={80} required /></label>
        <label>Spiergroep<select name="group">{GROUPS.filter((g) => g !== 'cardio').map((g) => <option key={g} value={g}>{cap(g)}</option>)}</select></label>
        <label>Hoe log je het?<select name="kind">{Object.keys(KINDS).map((k) => <option key={k}>{k}</option>)}</select></label>
        <button className="primary">Opslaan en toevoegen</button>
      </form>
    </Screen>
  )
  return (
    <Screen title={title} right={<button className="text" onClick={onClose}>Terug</button>}>
      <input type="search" aria-label="Zoek een oefening" placeholder="Zoek op naam of spiergroep" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button className="secondary" onClick={() => setMaking(true)}>Eigen oefening maken</button>
      {GROUPS.map((g) => { const list = found.filter((e) => e.muscle_group === g); return list.length > 0 && (
        <section key={g} className="card list"><h2>{cap(g)}</h2>
          {list.map((e) => <button key={e.id} className="row" onClick={() => onPick(e.id)}><span className="grow">{e.name}</span></button>)}</section>) })}
      {!found.length && <p className="muted center">Niets gevonden. Je kunt hem zelf maken.</p>}
    </Screen>
  )
}
