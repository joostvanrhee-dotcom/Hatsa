import { useEffect, useRef, useState, type PointerEvent } from 'react'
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

/** Startscherm met de openingsfoto. Blijft staan tot je omhoog veegt. Niet tijdens een training, en niet als je via een melding op een ander scherm binnenkomt. */
export function Opening() {
  const { db } = useStore(), { profiles } = useAuth(), name = useNames()(db.userId)
  const [show] = useState(() => (started || !/^#?\/?$/.test(location.hash) ? null : saved()))
  const [url, setUrl] = useState<string | null>(null), [phase, setPhase] = useState<'wait' | 'on' | 'gone'>(show ? 'wait' : 'gone')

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

  // Het blauw volgt de vinger: `--y` is hoe ver het omhoog is. Eronder komt de app vrij, erboven staat de foto nog.
  const root = useRef<HTMLDivElement>(null), wave = useRef({ y: 0, frame: 0, leaving: false }), finger = useRef<{ id: number; from: number; y: number; at: number; speed: number; last: number; onBlue: boolean } | null>(null)
  const rest = () => root.current?.querySelector('button')?.offsetHeight ?? 0, end = () => (root.current ? root.current.clientHeight + root.current.querySelector<HTMLElement>('.wave')!.offsetHeight : 0)
  const put = (y: number) => { wave.current.y = y; root.current?.style.setProperty('--y', `${y}px`) }
  function glide(to: number, ms: number, done?: () => void) {
    cancelAnimationFrame(wave.current.frame)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { put(to); return done?.() }
    const from = wave.current.y, start = performance.now()
    const step = (now: number) => { const t = Math.min(1, Math.max(0, (now - start) / ms)); put(from + (to - from) * (1 - (1 - t) ** 3)); if (t < 1) wave.current.frame = requestAnimationFrame(step); else done?.() }
    wave.current.frame = requestAnimationFrame(step)
  }
  const back = () => glide(rest(), 300)
  const leave = () => { if (wave.current.leaving) return; wave.current.leaving = true; glide(end(), 650, () => setPhase('gone')) }
  useEffect(() => { if (phase === 'on') back(); const w = wave.current; return () => cancelAnimationFrame(w.frame) }, [phase])

  function down(e: PointerEvent<HTMLDivElement>) {
    if (phase !== 'on' || wave.current.leaving || finger.current) return
    cancelAnimationFrame(wave.current.frame); e.currentTarget.setPointerCapture(e.pointerId)
    finger.current = { id: e.pointerId, from: e.clientY, y: wave.current.y, at: e.timeStamp, last: e.clientY, speed: 0, onBlue: !!(e.target as Element).closest('.wave') }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const f = finger.current
    if (f?.id !== e.pointerId) return
    if (e.timeStamp > f.at) f.speed = (f.last - e.clientY) / (e.timeStamp - f.at)
    f.at = e.timeStamp; f.last = e.clientY
    put(Math.min(end(), Math.max(rest(), f.y + f.from - e.clientY)))
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    const f = finger.current
    if (f?.id !== e.pointerId) return
    finger.current = null
    const far = f.from - e.clientY, still = e.timeStamp - f.at > 120
    if (e.type === 'pointercancel') back()
    else if (far > e.currentTarget.clientHeight * 0.25 || (far > 30 && !still && f.speed > 0.4)) leave()
    else if (Math.abs(far) < 8) { if (f.onBlue) leave(); else glide(rest() + 48, 180, back) } // naast het blauw getikt: laat zien dat je moet vegen
    else back()
  }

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
    <div ref={root} className={`splash ${phase}`} role="region" aria-label="Startscherm" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {url && <><div className="scene"><div className="photo"><img src={url} alt="Openingsfoto" draggable={false} onLoad={() => setPhase('on')} onError={() => setPhase('gone')} /></div>
        <div className="welcome">
          <small>{greeting()} {name}</small>
          <b>{show?.caption || line}</b>
          {show?.caption && <span>{line}</span>}
          <small className="fact">{fact}</small></div></div>
        {/* Een knop, zodat het ook zonder vegen kan: met toetsenbord of schermlezer */}
        <div className="wave"><button type="button" aria-label="Doorgaan naar Hatsa!" onClick={leave}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7" /></svg>Veeg omhoog</button></div></>}
    </div>
  )
}
