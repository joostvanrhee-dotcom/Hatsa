import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { choices, GROUPS, type ExerciseValues } from '../lib/exercises'
import { useStore } from '../lib/store'
import { isCardio } from '../lib/training'
import { ExerciseForm } from './ExerciseForm'
import { Screen } from './ui'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export function ExercisePicker({ title, onPick, onClose, editable = false }: { title: string; onPick: (id: string) => void; onClose: () => void; editable?: boolean }) {
  const { db } = useStore()
  const [query, setQuery] = useState(''), [making, setMaking] = useState(false)
  const all = useLiveQuery(async () => choices(await db.exercises.toArray(), db.userId), [db]) ?? []
  const found = all.filter((e) => (!editable || !isCardio(e.kind)) && `${e.name} ${e.muscle_group}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name))
  useEffect(() => { window.scrollTo(0, 0) }, [])

  async function make(v: ExerciseValues) {
    const id = crypto.randomUUID()
    await db.add('exercises', { id, owner_id: db.userId, ...v, archived: false } as { id: string })
    onPick(id)
  }

  if (making) return (
    <Screen title="Eigen oefening" right={<button className="text" onClick={() => setMaking(false)}>Terug</button>}>
      <ExerciseForm initial={{ name: query }} action="Opslaan en toevoegen" onSave={make} />
    </Screen>
  )
  return (
    <Screen title={title} right={<button className="text" onClick={onClose}>Terug</button>}>
      <input type="search" aria-label="Zoek een oefening" placeholder="Zoek op naam of spiergroep" value={query} onChange={(e) => setQuery(e.target.value)} />
      {!editable && <button className="secondary" onClick={() => setMaking(true)}>Eigen oefening maken</button>}
      {GROUPS.map((g) => { const list = found.filter((e) => e.muscle_group === g); return list.length > 0 && (
        <section key={g} className="card list"><h2>{cap(g)}</h2>
          {list.map((e) => <button key={e.id} className="row" onClick={() => onPick(e.id)}><span className="grow">{e.name}</span></button>)}</section>) })}
      {!found.length && <p className="muted center">Niets gevonden.{!editable && ' Je kunt hem zelf maken.'}</p>}
    </Screen>
  )
}
