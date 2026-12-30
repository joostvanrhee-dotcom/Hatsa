import type { HatsaDb } from './db'
import { supabase } from './supabase'

// Profielfoto's staan in de afgeschermde opslag onder <account>/profiel/. De nieuwste telt.
const folder = (id: string) => `${id}/profiel`
export const avatarKey = (id: string) => `profielfoto-${id}`

async function list(id: string) {
  const { data, error } = await supabase.storage.from('photos').list(folder(id), { limit: 20, sortBy: { column: 'created_at', order: 'desc' } })
  if (error) throw error
  return data.filter((f) => f.name.endsWith('.jpg')).map((f) => `${folder(id)}/${f.name}`)
}

export async function refreshAvatar(db: HatsaDb, id: string) {
  const [path] = await list(id), old = (await db.meta.get(avatarKey(id)))?.value
  if (old && old !== path) await db.blobs.delete(old)
  if (path) await db.meta.put({ key: avatarKey(id), value: path }); else await db.meta.delete(avatarKey(id))
}

export async function setAvatar(db: HatsaDb, blob: Blob | null) {
  const old = await list(db.userId)
  if (blob) {
    const path = `${folder(db.userId)}/${crypto.randomUUID()}.jpg`, { error } = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' })
    if (error) throw error
    await db.blobs.put({ path, blob }); await db.meta.put({ key: avatarKey(db.userId), value: path })
  }
  if (old.length) { const { error } = await supabase.storage.from('photos').remove(old); if (error && !blob) throw error }
  await refreshAvatar(db, db.userId)
}
