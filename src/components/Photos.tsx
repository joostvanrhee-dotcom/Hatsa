import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { addPhoto, removePhoto } from '../lib/photos'
import { useImage, useStore } from '../lib/store'
import type { Photo } from '../lib/types'
import { Confirm } from './ui'

export function Picture({ path, alt }: { path: string; alt: string }) {
  const url = useImage(path)
  return url ? <img src={url} alt={alt} /> : <span className="placeholder" />
}

export const usePhotos = (workoutId: string) => {
  const { db } = useStore()
  return useLiveQuery(() => db.workout_photos.where('workout_id').equals(workoutId).sortBy('created_at'), [db, workoutId]) ?? []
}

export function PhotoCard({ workoutId, edit }: { workoutId: string; edit: boolean }) {
  const { db } = useStore()
  const photos = usePhotos(workoutId)
  const [error, setError] = useState(''), [drop, setDrop] = useState<Photo | null>(null)
  if (!edit && !photos.length) return null
  return (
    <section className="card">
      {photos.length > 0 && <div className="photos">{photos.map((p) => (
        <figure key={p.id}><Picture path={p.storage_path} alt="Foto bij de training" />
          {edit && p.user_id === db.userId && <button className="text" onClick={() => setDrop(p)}>Verwijderen</button>}</figure>
      ))}</div>}
      {edit && <label className="secondary button">Foto toevoegen
        <input type="file" accept="image/*" multiple onChange={async (e) => {
          const files = [...(e.target.files ?? [])]; e.target.value = ''; setError('')
          try { for (const f of files) await addPhoto(db, workoutId, f) } catch { setError('Deze foto kan ik niet openen.') }
        }} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      {drop && <Confirm title="Foto verwijderen?" text="De foto verdwijnt ook bij de ander." action="Verwijderen"
        onNo={() => setDrop(null)} onYes={() => { void removePhoto(db, drop.id, drop.storage_path); setDrop(null) }} />}
    </section>
  )
}
