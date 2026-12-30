import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { storedUserId, supabase } from './supabase'

export type Profile = { id: string; display_name: string; share_weight: boolean; opening_path: string | null; opening_caption: string; opening_updated_at: string | null }
type Auth = {
  userId: string | null
  me: Profile | null
  profiles: Profile[]
  loadFailed: boolean
  reload: () => Promise<void>
}

const PROFILES_KEY = 'hatsa-profiles'
const cached = (): Profile[] => {
  try { return JSON.parse(localStorage.getItem(PROFILES_KEY) ?? '[]') } catch { return [] }
}

const Ctx = createContext<Auth | null>(null)
export const useAuth = () => useContext(Ctx)!

export function AuthProvider({ children }: { children: ReactNode }) {
  // Begin met wat lokaal bekend is: de app opent dan direct, ook zonder bereik.
  const [userId, setUserId] = useState(storedUserId)
  const [profiles, setProfiles] = useState(cached)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setUserId(session.user.id)
      else if (event === 'SIGNED_OUT' || !storedUserId()) {
        localStorage.removeItem(PROFILES_KEY)
        setProfiles([])
        setUserId(null)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('id, display_name, share_weight, opening_path, opening_caption, opening_updated_at')
    setLoadFailed(!!error)
    if (error || !storedUserId()) return
    localStorage.setItem(PROFILES_KEY, JSON.stringify(data))
    setProfiles(data)
  }, [])

  useEffect(() => {
    if (!userId) return
    void reload()
    const again = () => { if (document.visibilityState === 'visible') void reload() }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [userId, reload])

  const me = profiles.find((p) => p.id === userId) ?? null
  return <Ctx.Provider value={{ userId, me, profiles, loadFailed, reload }}>{children}</Ctx.Provider>
}
