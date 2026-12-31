import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isConfigured } from '../config'

export const AUTH_KEY = 'hatsa-auth'

export const supabase = createClient(
  isConfigured ? SUPABASE_URL : 'https://niet-gekoppeld.supabase.co',
  isConfigured ? SUPABASE_PUBLISHABLE_KEY : 'niet-gekoppeld',
  { auth: { storageKey: AUTH_KEY, detectSessionInUrl: false },
    // Slecht bereik: liever snel opgeven en later opnieuw dan eindeloos wachten
    global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(String(input).includes('/storage/') ? 90_000 : 20_000) }) } },
)

/** Wie er volgens deze telefoon is ingelogd. Werkt ook zonder internet en met een verlopen token. */
export function storedUserId(): string | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null')?.user?.id ?? null
  } catch {
    return null
  }
}
