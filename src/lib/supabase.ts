import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isConfigured } from '../config'

export const AUTH_KEY = 'hatsa-auth'

export const supabase = createClient(
  isConfigured ? SUPABASE_URL : 'https://niet-gekoppeld.supabase.co',
  isConfigured ? SUPABASE_PUBLISHABLE_KEY : 'niet-gekoppeld',
  { auth: { storageKey: AUTH_KEY, detectSessionInUrl: false } },
)

/** Wie er volgens deze telefoon is ingelogd. Werkt ook zonder internet en met een verlopen token. */
export function storedUserId(): string | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null')?.user?.id ?? null
  } catch {
    return null
  }
}
