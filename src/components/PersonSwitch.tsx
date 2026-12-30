import { useAuth } from '../lib/auth'
import { useNames, useStore } from '../lib/store'

/** Wisselen tussen jezelf en de ander; onzichtbaar zolang er maar één account is. */
export function PersonSwitch({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { db } = useStore(), { profiles } = useAuth(), names = useNames(), other = profiles.find((p) => p.id !== db.userId)
  if (!other) return null
  return <div className="segments" role="group" aria-label="Van wie">{[db.userId, other.id].map((p) => (
    <button key={p} type="button" aria-pressed={p === value} onClick={() => onChange(p)}>{names(p)}</button>))}</div>
}
