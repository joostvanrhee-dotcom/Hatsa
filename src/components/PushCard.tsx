import { useCallback, useEffect, useState } from 'react'
import { explain } from '../lib/errors'
import { useOnline } from '../lib/online'
import { save, status, support, test, turnOff, turnOn, type PushStatus } from '../lib/push'
import { useStore } from '../lib/store'

const DAYS = [2, 3, 4, 5, 7, 10, 14], HOURS = Array.from({ length: 16 }, (_, i) => i + 7)

/** Meldingen op deze telefoon: aan of uit per telefoon, de instellingen gelden per persoon. */
export function PushCard() {
  const { db } = useStore(), online = useOnline(), can = support()
  const [s, setS] = useState<PushStatus | null>(null), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false)
  const read = useCallback(async () => { try { setS(await status()) } catch { setS(null) } }, [])
  useEffect(() => { if (online) void read() }, [online, read])
  // Nog niet klaar in de database, of geen internet: dan valt er niets in te stellen
  if (!s?.key) return null

  async function run(work: () => Promise<string | null>) {
    setBusy(true); setNote(null)
    try { const text = await work(); if (text) setNote({ text }) } catch (e) { setNote({ text: explain((e ?? {}) as object), bad: true }); await read() }
    setBusy(false)
  }
  const change = (part: Partial<PushStatus>) => { const next = { ...s, ...part }; setS(next); void run(async () => { await save(next); return null }) }
  const denied = can === 'ok' && Notification.permission === 'denied'
  return (
    <section className="card" aria-label="Meldingen op deze telefoon">
      <div><h2>Meldingen op deze telefoon</h2><p className="muted">{s.on ? 'Staan aan. Je ziet ze ook op je vergrendelscherm.' : 'Een herinnering als je een tijdje niet traint, en als de ander heeft getraind of reageert.'}</p></div>
      {can === 'install' ? <p>Zet Hatsa! eerst op je beginscherm: tik in Safari op het deelknopje en kies Zet op beginscherm. Open Hatsa! daarna via het icoon.</p>
        : can === 'none' ? <p>Deze browser kan geen meldingen ontvangen.</p>
        : denied ? <p>Je telefoon houdt meldingen van Hatsa! tegen. Zet ze aan bij Instellingen, Meldingen, Hatsa!.</p>
        : !s.on ? <button className="primary" disabled={!online || busy} onClick={() => void run(async () => {
          const r = await turnOn(db, s.key!); await read(); return r === 'aan' ? null : 'Je hebt geen toestemming gegeven. Zonder toestemming kan Hatsa! niets sturen.' })}>{busy ? 'Even wachten' : 'Meldingen aanzetten'}</button>
        : <>
          <label className="switch"><span className="grow">Herinnering om te trainen</span><input type="checkbox" role="switch" checked={s.remind} disabled={!online} onChange={(e) => change({ remind: e.target.checked })} /></label>
          {s.remind && <div className="pair">
            <label>Na<select aria-label="Na hoeveel dagen" value={s.days} disabled={!online} onChange={(e) => change({ days: Number(e.target.value) })}>{DAYS.map((d) => <option key={d} value={d}>{d} dagen</option>)}</select></label>
            <label>Om<select aria-label="Om hoe laat" value={s.hour} disabled={!online} onChange={(e) => change({ hour: Number(e.target.value) })}>{HOURS.map((h) => <option key={h} value={h}>{h}.00 uur</option>)}</select></label></div>}
          <label className="switch"><span className="grow">Reacties van de ander</span><input type="checkbox" role="switch" checked={s.comments} disabled={!online} onChange={(e) => change({ comments: e.target.checked })} /></label>
          {s.workouts !== undefined && <label className="switch"><span className="grow">Trainingen van de ander</span><input type="checkbox" role="switch" checked={s.workouts} disabled={!online} onChange={(e) => change({ workouts: e.target.checked })} /></label>}
          <button className="secondary" disabled={!online || busy} onClick={() => void run(async () => (await test()) ? 'Verstuurd. Hij komt binnen een minuut of twee.' : 'Wacht even en probeer het dan opnieuw.')}>Proefmelding sturen</button>
          <button className="text" disabled={!online || busy} onClick={() => void run(async () => { await turnOff(db); await read(); return 'Meldingen staan uit op deze telefoon.' })}>Uitzetten op deze telefoon</button></>}
      {note && <p className={note.bad ? 'error' : 'muted'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
    </section>
  )
}
