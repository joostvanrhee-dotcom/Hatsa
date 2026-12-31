import { useAuth } from '../lib/auth'
import { useNames, useStore } from '../lib/store'
import { Switch } from './Segments'

/** Wisselen tussen jezelf en de ander; onzichtbaar zolang er maar één account is. */
export function PersonSwitch({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { db } = useStore(), { profiles } = useAuth(), names = useNames(), other = profiles.find((p) => p.id !== db.userId)
  if (!other) return null
  return <Switch label="Van wie" options={[db.userId, other.id].map((p) => [p, names(p)] as const)} value={value} onChange={onChange} />
}
