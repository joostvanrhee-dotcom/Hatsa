import type { HatsaDb } from './db'

/** Verkleint een foto. Opnieuw tekenen laat ook alle verborgen gegevens weg, zoals de locatie. */
export async function shrink(file: Blob, max = 1600) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Foto niet leesbaar'))), 'image/jpeg', 0.82))
  return { blob, width: canvas.width, height: canvas.height }
}

/** Vierkante uitsnede uit het midden, voor een profielfoto. */
export async function square(file: Blob, size = 400) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }), side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Foto niet leesbaar'))), 'image/jpeg', 0.85))
}

export async function addPhoto(db: HatsaDb, workoutId: string, file: Blob) {
  const { blob, width, height } = await shrink(file)
  const id = crypto.randomUUID(), storage_path = `${db.userId}/${workoutId}/${id}.jpg`
  await db.transaction('rw', db.blobs, db.workout_photos, async () => {
    await db.blobs.put({ path: storage_path, blob })
    await db.add('workout_photos', { id, workout_id: workoutId, user_id: db.userId, storage_path, width, height, created_at: new Date().toISOString() } as { id: string })
  })
}

export async function removePhoto(db: HatsaDb, id: string, path: string) {
  await db.transaction('rw', db.workout_photos, db.tombstones, async () => {
    await db.workout_photos.delete(id)
    await db.tombstones.put({ id, table: 'workout_photos', path })
  })
}
