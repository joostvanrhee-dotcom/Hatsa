import { useCallback, useEffect, useState } from 'react'
import { dayText, timeText } from '../lib/dates'
import { useOnline } from '../lib/online'
import { supabase } from '../lib/supabase'
import { Confirm } from './ui'

type Status = { created_at: string; last_used_at: string | null } | null

/** Leestoegang voor een coach-chat op de computer. De sleutel is maar één keer te zien. */
export function CoachCard() {
  const online = useOnline(), [status, setStatus] = useState<Status | undefined>(), [key, setKey] = useState('')
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState<'new' | 'off' | null>(null)
  // Nog niet klaar in de database: dan blijft dit onderdeel weg
  const read = useCallback(async () => { const { data, error } = await supabase.rpc('coach_key_status'); if (!error) setStatus(data as Status) }, [])
  useEffect(() => { if (online) void read() }, [online, read])
  if (status === undefined) return null

  async function run(name: 'coach_key_new' | 'coach_key_off') {
    setAsk(null); setBusy(true); setNote(null)
    const { data, error } = await supabase.rpc(name)
    setBusy(false)
    if (error) return setNote({ text: 'Dat lukte niet. Probeer het opnieuw.', bad: true })
    setKey(name === 'coach_key_new' ? String(data) : '')
    if (name === 'coach_key_off') setNote({ text: 'De toegang is ingetrokken.' })
    await read()
  }
  async function copy() {
    try { await navigator.clipboard.writeText(key); setNote({ text: 'Gekopieerd. Ga nu verder op je computer.' }) }
    catch { setNote({ text: 'Kopiëren lukte niet. Selecteer de sleutel en kopieer hem zelf.', bad: true }) }
  }
  return (
    <section className="card" aria-label="Coach">
      <div><h2>Coach</h2><p className="muted">{status ? `Je coach kan meelezen. ${status.last_used_at ? `Laatst gelezen: ${dayText(status.last_used_at)}, ${timeText(status.last_used_at)}.` : 'Nog niet gebruikt.'}`
        : 'Laat je coach-chat op je computer meelezen met jouw trainingen en activiteiten. Alleen lezen, en nooit die van de ander.'}</p></div>
      {key && <><label>Sleutel, alleen nu te zien<input readOnly value={key} onFocus={(e) => e.target.select()} autoComplete="off" spellCheck={false} /></label>
        <button className="primary" onClick={() => void copy()}>Sleutel kopiëren</button></>}
      {!key && <button className="secondary" disabled={!online || busy} onClick={() => (status ? setAsk('new') : void run('coach_key_new'))}>{busy ? 'Even wachten' : status ? 'Nieuwe sleutel maken' : 'Sleutel maken'}</button>}
      {status && <button className="text" disabled={!online || busy} onClick={() => setAsk('off')}>Toegang intrekken</button>}
      {note && <p className={note.bad ? 'error' : 'muted'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>}
      {ask === 'new' && <Confirm title="Nieuwe sleutel maken?" text="De oude sleutel werkt dan niet meer." action="Maken" onNo={() => setAsk(null)} onYes={() => void run('coach_key_new')} />}
      {ask === 'off' && <Confirm title="Toegang intrekken?" text="Je coach kan dan niets meer ophalen. Wat al in een chat staat, blijft daar staan." action="Intrekken" onNo={() => setAsk(null)} onYes={() => void run('coach_key_off')} />}
    </section>
  )
}
