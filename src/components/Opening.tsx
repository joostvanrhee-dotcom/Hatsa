import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { greeting, nextLine, standing } from '../lib/opening'
import { outings } from '../lib/outings'
import { activeTimes } from '../lib/overview'
import { useNames, useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { activeWorkout, finished } from '../lib/training'

export const OPENING_KEY = 'hatsa-opening'
let started = false // één keer per keer opstarten, niet bij elk schermbezoek

type Saved = { path: string; caption: string }
const saved = (): Saved | null => { try { return JSON.parse(localStorage.getItem(OPENING_KEY) ?? 'null') } catch { return null } }

/** Startscherm met de openingsfoto. Blijft staan tot je tikt. Niet tijdens een training, en niet als je via een melding op een ander scherm binnenkomt. */
export function Opening() {
  const { db } = useStore(), { profiles } = useAuth(), name = useNames()(db.userId)
  const [show] = useState(() => (started || !/^#?\/?$/.test(location.hash) ? null : saved()))
  const [url, setUrl] = useState<string | null>(null), [phase, setPhase] = useState<'wait' | 'on' | 'out' | 'gone'>(show ? 'wait' : 'gone')

  const [line, setLine] = useState(''), [fact, setFact] = useState<string | null>(null)

  useEffect(() => {
    started = true
    if (!show) return
    let made: string | null = null, stop = false
    // Nooit laten wachten: staat de foto niet direct klaar, dan opent de app gewoon.
    const late = setTimeout(() => { stop = true; setPhase((p) => (p === 'wait' ? 'gone' : p)) }, 700)
    void (async () => {
      const [photo, active] = await Promise.all([db.blobs.get(show.path), activeWorkout(db)])
      if (stop) return
      if (!photo || active) return setPhase('gone') // niet in de weg zitten tijdens een training
      setLine(nextLine()); setUrl((made = URL.createObjectURL(photo.blob)))
      // De foto wacht hier niet op
      const [list, out] = await Promise.all([finished(db, db.userId), outings(db, db.userId)])
      if (!stop) setFact(standing(activeTimes(list, out)))
    })().catch(() => setPhase('gone'))
    return () => { stop = true; clearTimeout(late); if (made) URL.revokeObjectURL(made) }
  }, [db, show])

  useEffect(() => {
    if (phase !== 'out') return
    const t = setTimeout(() => setPhase('gone'), 350)
    return () => clearTimeout(t)
  }, [phase])

  // De nieuwste foto van jullie twee alvast klaarzetten voor de volgende keer opstarten
  useEffect(() => {
    if (!profiles.length) return
    const p = profiles.filter((x) => x.opening_path).sort((a, b) => (b.opening_updated_at ?? '').localeCompare(a.opening_updated_at ?? ''))[0]
    if (!p) return localStorage.removeItem(OPENING_KEY)
    void (async () => {
      const path = p.opening_path!
      if (!(await db.blobs.get(path))) {
        const { data } = await supabase.storage.from('photos').download(path)
        if (!data) return
        await db.blobs.put({ path, blob: data })
      }
      localStorage.setItem(OPENING_KEY, JSON.stringify({ path, caption: p.opening_caption }))
    })().catch(() => {})
  }, [db, profiles])

  if (phase === 'gone') return null
  return (
    <button type="button" className={`splash ${phase}`} aria-label="Doorgaan naar Hatsa!" onClick={() => setPhase(phase === 'on' ? 'out' : 'gone')}>
      {url && <><span className="photo"><img src={url} alt="Openingsfoto" onLoad={() => setPhase('on')} onError={() => setPhase('gone')} /></span>
        <span className="welcome">
          <small>{greeting()} {name}</small>
          <b>{show?.caption || line}</b>
          {show?.caption && <span>{line}</span>}
          <small className="fact">{fact}</small>
          <span className="go">Tik om door te gaan</span></span></>}
    </button>
  )
}
