import { useLiveQuery } from 'dexie-react-hooks'
import { avatarKey } from '../lib/avatars'
import { useImage, useNames, useStore } from '../lib/store'

/** Profielfoto, of de eerste letter zolang die er niet is. */
export function Avatar({ id, large = false }: { id: string; large?: boolean }) {
  const { db } = useStore(), name = useNames()(id)
  const url = useImage(useLiveQuery(async () => (await db.meta.get(avatarKey(id)))?.value, [db, id]))
  return <b className={`initial ${large ? 'large' : ''}`} aria-hidden={!url}>{url ? <img src={url} alt={`Profielfoto van ${name}`} /> : name[0]}</b>
}
