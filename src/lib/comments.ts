import { dayKey, shift } from './dates'
import type { HatsaDb } from './db'
import { sportName } from './outings'
import { notices } from './recap'
import type { Comment, Message } from './types'

export type Target = { workout_id: string } | { activity_id: string }
export const MAX = 500
/** Staat pas aan als de database reacties kent (migratie 0006). */
export const READY = 'reacties-aan'
const readKey = (id: string) => `gelezen-reactie-${id}`
// Op een nieuwe telefoon is niets gelezen; oude reacties hoeven dan niet als nieuw te tellen
const FRESH_DAYS = 30

export async function commentsOn(db: HatsaDb, target: Target) {
  const found = 'workout_id' in target ? db.comments.where('workout_id').equals(target.workout_id) : db.comments.where('activity_id').equals(target.activity_id)
  return (await found.toArray()).filter((c) => !c.deleted_at).sort((a, b) => Date.parse(a.written_at) - Date.parse(b.written_at))
}
export async function addComment(db: HatsaDb, target: Target, text: string) {
  const body = text.trim().slice(0, MAX), now = new Date().toISOString()
  if (!body) return
  const row: Comment = { id: crypto.randomUUID(), user_id: db.userId, workout_id: null, activity_id: null, ...target, body, written_at: now, client_updated_at: now, deleted_at: null }
  await db.add('comments', row)
}
export const removeComment = (db: HatsaDb, id: string) => db.change('comments', id, { deleted_at: new Date().toISOString(), body: '' })
export const markSeen = (db: HatsaDb, list: Comment[]) =>
  db.meta.bulkPut(list.filter((c) => c.user_id !== db.userId).map((c) => ({ key: readKey(c.id), value: '1' })))

export type CommentNotice = { id: string; by: string; about: string; body: string; at: string; to: string; unread: boolean }
/** Reacties van de ander, nieuwste eerst. Alleen bij trainingen en activiteiten die er nog zijn. */
export async function commentNotices(db: HatsaDb): Promise<CommentNotice[]> {
  const list = (await db.comments.toArray()).filter((c) => c.user_id !== db.userId && !c.deleted_at)
  const read = new Set(await db.meta.where('key').startsWith(readKey('')).primaryKeys()), since = shift(dayKey(new Date()), -FRESH_DAYS)
  const all = await Promise.all(list.map(async (c) => {
    const w = c.workout_id ? await db.workouts.get(c.workout_id) : null, a = c.activity_id ? await db.external_activities.get(c.activity_id) : null, on = w ?? a
    if (!on || on.deleted_at) return null
    return { id: c.id, by: c.user_id, about: w ? w.title || 'Training' : sportName(a!.sport), body: c.body, at: c.written_at, to: `${w ? '/sessie/' : '/activiteit/'}${on.id}?reacties=1`, unread: dayKey(c.written_at) >= since && !read.has(readKey(c.id)) }
  }))
  return all.filter((n) => n !== null).sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
}
const messageKey = (id: string) => `gelezen-bericht-${id}`
/** Berichten van Hatsa! zelf. De hele tekst staat in Meldingen, dus dat scherm openen telt als gelezen. */
export async function messages(db: HatsaDb): Promise<(Message & { unread: boolean })[]> {
  const read = new Set(await db.meta.where('key').startsWith(messageKey('')).primaryKeys()), since = shift(dayKey(new Date()), -FRESH_DAYS)
  return (await db.notices.toArray()).map((m) => ({ ...m, unread: dayKey(m.created_at) >= since && !read.has(messageKey(m.id)) }))
}
export const markMessages = (db: HatsaDb, ids: string[]) => db.meta.bulkPut(ids.map((id) => ({ key: messageKey(id), value: '1' })))
/** Op een telefoonmelding getikt: die ene is gelezen, ook als het bericht zelf nog niet is opgehaald. */
export const markTapped = async (db: HatsaDb, id: unknown) => {
  if (typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) await db.meta.bulkPut([messageKey(id), readKey(id)].map((key) => ({ key, value: '1' })))
}
/** Berichten over deze ene training of activiteit: wie die bekijkt, heeft ze gezien. Niet voor algemene schermen zoals Trainen. */
export const messagesAbout = async (db: HatsaDb, path: string) =>
  /^\/(sessie|activiteit)\//.test(path) ? (await messages(db)).filter((m) => m.unread && m.path === path).map((m) => m.id) : []
export const anyUnread = async (db: HatsaDb) => (await Promise.all([notices(db), commentNotices(db), messages(db)])).some((l) => l.some((n) => n.unread))
