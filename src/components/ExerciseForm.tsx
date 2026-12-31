import type { FormEvent, ReactNode } from 'react'
import { GROUPS, KINDS, kindName, type ExerciseValues } from '../lib/exercises'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export function ExerciseForm({ initial, action, note, onSave }: { initial: Partial<ExerciseValues>; action: string; note?: ReactNode; onSave: (v: ExerciseValues) => void }) {
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget), name = String(f.get('name')).trim(), [kind, per_dumbbell] = KINDS[String(f.get('kind'))]
    if (name) onSave({ name, muscle_group: String(f.get('group')), kind, per_dumbbell })
  }
  return (
    <form className="card" onSubmit={save}>
      <label>Naam<input name="name" defaultValue={initial.name} maxLength={80} required /></label>
      <label>Spiergroep<select name="group" defaultValue={initial.muscle_group}>{GROUPS.filter((g) => g !== 'cardio').map((g) => <option key={g} value={g}>{cap(g)}</option>)}</select></label>
      <label>Hoe log je het?<select name="kind" defaultValue={initial.kind && kindName({ kind: initial.kind, per_dumbbell: !!initial.per_dumbbell })}>{Object.keys(KINDS).map((k) => <option key={k}>{k}</option>)}</select></label>
      {note}
      <button className="primary">{action}</button>
    </form>
  )
}
