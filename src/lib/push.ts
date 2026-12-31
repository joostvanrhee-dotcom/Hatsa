import type { HatsaDb } from './db'
import { supabase } from './supabase'

export type PushStatus = { key: string | null; on: boolean; remind: boolean; days: number; hour: number; comments: boolean; /** Ontbreekt tot migratie 0011 is gedraaid. */ workouts?: boolean }
/** Sleutel waarmee deze telefoon is aangemeld; staat alleen als meldingen hier aan staan. */
const ON = 'push-aan'

/** Kan deze telefoon meldingen ontvangen? Op de iPhone alleen vanaf het beginscherm. */
export function support(): 'ok' | 'install' | 'none' {
  if ('PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator) return 'ok'
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  return ios && !matchMedia('(display-mode: standalone)').matches ? 'install' : 'none'
}
const current = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription()) ?? null
const must = async <T>(q: PromiseLike<{ data: T; error: { message: string } | null }>) => { const { data, error } = await q; if (error) throw error; return data }

export const status = async () => must(supabase.rpc('push_status', { p_endpoint: support() === 'ok' ? (await current())?.endpoint ?? '' : '' })) as Promise<PushStatus>

async function register(db: HatsaDb, sub: PushSubscription, key: string) {
  const { p256dh, auth } = sub.toJSON().keys ?? {}
  await must(supabase.rpc('push_on', { p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth }))
  await db.meta.put({ key: ON, value: key })
}
const subscribe = async (key: string) => (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })

/** Aanroepen vanuit een tik: anders vraagt de iPhone geen toestemming. */
export async function turnOn(db: HatsaDb, key: string): Promise<'aan' | 'geweigerd'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'geweigerd'
  await register(db, (await current()) ?? (await subscribe(key)), key)
  return 'aan'
}
export async function turnOff(db: HatsaDb) {
  await db.meta.delete(ON)
  const sub = support() === 'ok' ? await current() : null
  if (!sub) return
  // Eerst op de telefoon zelf: dan komt er zeker niets meer binnen, ook als de database even niet reageert
  await sub.unsubscribe().catch(() => false)
  await must(supabase.rpc('push_off', { p_endpoint: sub.endpoint }))
}
/** Bij het openen: telefoons geven soms ongemerkt een nieuw adres. */
export async function refresh(db: HatsaDb) {
  const key = (await db.meta.get(ON))?.value
  if (!key || support() !== 'ok' || Notification.permission !== 'granted') return
  await register(db, (await current()) ?? (await subscribe(key)), key)
}
export const save = (s: PushStatus) => must(supabase.rpc('push_set', { p_remind: s.remind, p_days: s.days, p_hour: s.hour, p_comments: s.comments, ...(s.workouts === undefined ? {} : { p_workouts: s.workouts }) }))
export const test = async () => must(supabase.rpc('push_test', { p_endpoint: (await current())?.endpoint ?? '' }))
