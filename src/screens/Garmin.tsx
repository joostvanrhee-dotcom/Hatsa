import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Back, Confirm, Screen } from '../components/ui'
import { dayText, timeText } from '../lib/dates'
import { useOnline } from '../lib/online'
import { useSync } from '../lib/store'
import { supabase } from '../lib/supabase'

type Status = { connected_at: string; last_ok: string | null; error: string | null; history_done: boolean } | null
const REASONS: Record<string, string> = {
  key: 'Garmin accepteert deze sleutel niet. Misschien is hij verlopen of niet helemaal gekopieerd. Maak een nieuwe en plak die hieronder.',
  busy: 'Garmin vraagt om even te wachten. Hatsa! probeert het vanzelf opnieuw.', unreachable: 'Garmin is nu niet bereikbaar. Probeer het later opnieuw.',
  format: 'Garmin stuurt iets wat Hatsa! niet herkent. Je gegevens blijven bewaard.',
}
export function Garmin() {
  const online = useOnline(), sync = useSync()
  const [status, setStatus] = useState<Status | undefined>(), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false)
  const read = useCallback(async () => {
    const { data, error } = await supabase.rpc('garmin_status')
    if (error) setNote(online ? 'De koppeling is nog niet klaar in de database.' : 'Geen internet.'); else { setStatus(data as Status); setNote('') }
  }, [online])
  useEffect(() => { void read() }, [read])

  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget, p_key = String(new FormData(form).get('key')).trim()
    setBusy(true); setNote('')
    const { data, error } = await supabase.rpc('garmin_connect', { p_key })
    setBusy(false)
    if (error) return setNote('Koppelen lukte niet. Probeer het opnieuw.')
    if (data) return setNote(REASONS[data as string] ?? REASONS.unreachable)
    form.reset(); await read(); void sync.run()
  }
  const needsKey = status === null || status?.error === 'key'
  return (
    <Screen title="Garmin" right={<Back to="/profiel" />}>
      {status && <section className="card" aria-label="Koppeling"><div><h2>{status.error === 'key' ? 'Nieuwe sleutel nodig' : 'Gekoppeld'}</h2>
        <p className="muted">{status.error ? REASONS[status.error] : 'Elk kwartier haalt Hatsa! je nieuwe activiteiten op.'}</p></div>
        {status.last_ok && <p className="muted">Laatst bijgewerkt: {dayText(status.last_ok)}, {timeText(status.last_ok)}</p>}
        {!status.history_done && !status.error && <p className="muted">Je oudere activiteiten komen vanzelf binnen. Dat kan even duren.</p>}</section>}
      {needsKey && <form className="card" onSubmit={connect}>
        <ol className="steps"><li>Open <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">je Garmin-sleutels</a> en log in bij Garmin.</li>
          <li>Maak een sleutel, het liefst voor een jaar.</li><li>Kopieer de sleutel en plak hem hier.</li></ol>
        <label>Garmin-sleutel<input name="key" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} required /></label>
        <button className="primary" disabled={!online || busy}>{busy ? 'Even wachten' : 'Koppelen'}</button>
        <p className="muted">De sleutel wordt versleuteld bewaard en is daarna niet meer te bekijken. Jullie zien allebei je activiteiten en hartslag, niet je route.</p></form>}
      {note && <p className="error" role="alert">{note}</p>}
      {status && <button className="text" disabled={!online} onClick={() => setAsk(true)}>Garmin ontkoppelen</button>}
      {ask && <Confirm title="Garmin ontkoppelen?" text="Hatsa! vergeet je sleutel. Activiteiten die er al staan, blijven bewaard." action="Ontkoppelen" onNo={() => setAsk(false)}
        onYes={async () => { setAsk(false); const { error } = await supabase.rpc('garmin_disconnect'); if (error) setNote('Ontkoppelen lukte niet. Probeer het opnieuw.'); else await read() }} />}
    </Screen>
  )
}
