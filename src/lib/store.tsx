import { liveQuery } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useAuth } from './auth'
import { refreshAvatar } from './avatars'
import { HatsaDb } from './db'
import { refresh } from './push'
import { fetchRoutes } from './routes'
import { supabase } from './supabase'
import { Sync } from './sync'

type Store = { db: HatsaDb; sync: Sync }
const Ctx = createContext<Store | null>(null)
export const useStore = () => useContext(Ctx)!

export function StoreProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const store = useMemo(() => { const db = new HatsaDb(userId); return { db, sync: new Sync(db, supabase) } }, [userId])
  const { db, sync } = store

  useEffect(() => {
    void navigator.storage?.persist?.()
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = (ms = 0) => { clearTimeout(timer); timer = setTimeout(() => void sync.run(), ms) }
    const wake = () => { if (document.visibilityState === 'visible') soon() }
    soon()
    // Na elke lokale wijziging snel versturen
    let last = 0
    const watch = pendingCount(db).subscribe((n) => { if (n > 0 && n !== last) soon(800); last = n })
    // Routes staan los van het synchroniseren en mogen het nooit ophouden
    let alive = true
    const routes = sync.subscribe(() => { if (sync.state === 'idle') void fetchRoutes(db, supabase, () => alive && navigator.onLine) })
    const every = setInterval(wake, 60_000)
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearTimeout(timer); clearInterval(every); watch.unsubscribe(); alive = false; routes()
      window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake)
    }
  }, [db, sync])

  useEffect(() => { void refresh(db).catch(() => {}) }, [db])

  const { profiles } = useAuth()
  useEffect(() => { for (const p of profiles) void refreshAvatar(db, p.id).catch(() => {}) }, [db, profiles])

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

const pendingCount = (db: HatsaDb) => liveQuery(() => db.pending())

export function useSync() {
  const { db, sync } = useStore()
  const state = useSyncExternalStore(sync.subscribe, () => sync.state)
  const pending = useLiveQuery(() => db.pending(), [db]) ?? 0
  return { state, pending, refused: sync.refused, run: () => sync.run() }
}

/** Naam van een persoon, met een nette terugval zolang het profiel nog niet geladen is. */
export function useNames() {
  const { profiles, userId } = useAuth()
  return (id: string) => profiles.find((p) => p.id === id)?.display_name ?? (id === userId ? 'Jij' : 'De ander')
}

/** Foto uit de afgeschermde opslag; blijft daarna op de telefoon staan voor offline. */
export function useImage(path: string | null | undefined): string | null {
  const { db } = useStore()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    if (!path) return
    let made: string | null = null, stop = false
    void (async () => {
      let blob = (await db.blobs.get(path))?.blob
      if (!blob) {
        const { data } = await supabase.storage.from('photos').download(path)
        if (!data) return
        blob = data
        await db.blobs.put({ path, blob })
      }
      if (!stop) setUrl((made = URL.createObjectURL(blob)))
    })()
    return () => { stop = true; if (made) URL.revokeObjectURL(made) }
  }, [db, path])
  return url
}
