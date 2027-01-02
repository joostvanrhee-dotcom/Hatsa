import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Avatar } from '../components/Avatar'
import { CoachCard } from '../components/CoachCard'
import { PushCard } from '../components/PushCard'
import { Picture } from '../components/Photos'
import { OPENING_KEY } from '../components/Opening'
import { Confirm, Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { explain } from '../lib/errors'
import { useOnline } from '../lib/online'
import { avatarKey, setAvatar } from '../lib/avatars'
import { setTracking, tracking } from '../lib/period'
import { turnOff } from '../lib/push'
import { shrink, square } from '../lib/photos'
import { useStore, useSync } from '../lib/store'
import { supabase } from '../lib/supabase'

type Note = { text: string; bad?: boolean } | null
const NoteLine = ({ note }: { note: Note }) =>
  note && <p className={note.bad ? 'error' : 'muted'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>

export function Profile() {
  const { userId, me, loadFailed, reload } = useAuth()
  const online = useOnline(), { db } = useStore(), sync = useSync()
  const [nameNote, setNameNote] = useState<Note>(null)
  const [passNote, setPassNote] = useState<Note>(null)
  const [outNote, setOutNote] = useState<Note>(null)
  const [changing, setChanging] = useState(false)

  async function saveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const display_name = String(new FormData(e.currentTarget).get('name')).trim()
    if (!display_name) return setNameNote({ text: 'Vul een naam in.', bad: true })
    const { data, error } = await supabase.from('profiles').update({ display_name }).eq('id', userId!).select('id')
    if (error || !data?.length) return setNameNote({ text: explain(error ?? {}), bad: true })
    await reload()
    setNameNote({ text: 'Opgeslagen.' })
  }

  async function savePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: String(new FormData(e.currentTarget).get('password')) })
    if (error) return setPassNote({ text: explain(error), bad: true })
    setChanging(false)
    setPassNote({ text: 'Je wachtwoord is gewijzigd.' })
  }

  async function signOut() {
    // Nooit uitloggen met trainingen die nog niet verstuurd zijn: die staan alleen op deze telefoon.
    await sync.run()
    if (await db.pending()) return setOutNote({ text: 'Er staan nog trainingen op deze telefoon die niet verstuurd zijn. Probeer het later opnieuw.', bad: true })
    // Na het uitloggen horen hier geen meldingen van dit account meer binnen te komen
    await turnOff(db).catch(() => {})
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) return setOutNote({ text: explain(error), bad: true })
    localStorage.removeItem(OPENING_KEY)
    await db.delete()
  }

  return (
    <Screen title="Profiel">
      <form className="card" onSubmit={saveName}>
        <label>Naam
          <input key={me?.display_name} name="name" defaultValue={me?.display_name} maxLength={40} autoComplete="given-name" />
        </label>
        <NoteLine note={nameNote} />
        <button className="secondary" disabled={!online}>Naam opslaan</button>
      </form>

      <section className="card">
        {changing ? (
          <form onSubmit={savePassword}>
            <label>Nieuw wachtwoord
              <input name="password" type="password" minLength={10} autoComplete="new-password" required />
            </label>
            <p className="muted">Minstens 10 tekens.</p>
            <NoteLine note={passNote} />
            <button className="secondary" disabled={!online}>Wachtwoord opslaan</button>
          </form>
        ) : (
          <>
            <button className="secondary" onClick={() => { setPassNote(null); setChanging(true) }}>Wachtwoord wijzigen</button>
            <NoteLine note={passNote} />
          </>
        )}
        <button className="secondary" disabled={!online} onClick={signOut}>Uitloggen</button>
        <NoteLine note={outNote} />
      </section>

      <PushCard />
      <PeriodCard />
      <ProfilePhoto />
      <OpeningPhoto />
      <CoachCard />
      <Link className="secondary button" to="/garmin">Garmin</Link>
      <Link className="secondary button" to="/importeren">Oude trainingen importeren</Link>

      <p className="muted center" role="status">
        {!online ? 'Geen internet' : loadFailed ? 'Database niet bereikbaar' : sync.state === 'error' ? 'Niet alles kon worden verstuurd'
          : me ? 'Verbonden met de database' : 'Verbinden'}
        {sync.pending > 0 && `. ${sync.pending} ${sync.pending === 1 ? 'wijziging wacht' : 'wijzigingen wachten'} op verzending, veilig bewaard op deze telefoon`}
      </p>
      {sync.pending > 0 && online && <button className="secondary" disabled={sync.state === 'busy'} onClick={() => void sync.run()}>Nu versturen</button>}
    </Screen>
  )
}

function PeriodCard() {
  const { db } = useStore(), on = useLiveQuery(() => tracking(db), [db])
  if (on === undefined || on === null) return null
  return <label className="card switch"><span className="grow">Ongesteld bijhouden<small>Aan te vinken bij je training. Je ziet het terug bij de vorige keer. Alleen jij kunt dit zien.</small></span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => void setTracking(db, e.target.checked)} /></label>
}

function ProfilePhoto() {
  const { db } = useStore(), online = useOnline(), [note, setNote] = useState<Note>(null), [busy, setBusy] = useState(false)
  const has = useLiveQuery(async () => !!(await db.meta.get(avatarKey(db.userId))), [db])
  async function run(work: () => Promise<void>, done: string) {
    setBusy(true); setNote(null)
    try { await work(); setNote({ text: done }) } catch (e) { setNote({ text: explain((e ?? {}) as object), bad: true }) }
    setBusy(false)
  }
  return (
    <section className="card">
      <div className="who"><Avatar id={db.userId} large /><div><h2>Profielfoto</h2><p className="muted">Klein te zien in de feed.</p></div></div>
      <label className={`secondary button ${!online || busy ? 'off' : ''}`}>{busy ? 'Even wachten' : has ? 'Andere profielfoto kiezen' : 'Profielfoto kiezen'}
        <input type="file" accept="image/*" disabled={!online || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(async () => setAvatar(db, await square(f)), 'Profielfoto opgeslagen.') }} /></label>
      {has && <button className="text" disabled={!online || busy} onClick={() => void run(() => setAvatar(db, null), 'Profielfoto weggehaald.')}>Profielfoto weghalen</button>}
      <NoteLine note={note} />
    </section>
  )
}

function OpeningPhoto() {
  const { me, reload } = useAuth(), { db } = useStore(), online = useOnline()
  const [note, setNote] = useState<Note>(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false)

  async function change(part: object) {
    const { data, error } = await supabase.from('profiles').update({ ...part, opening_updated_at: new Date().toISOString() }).eq('id', db.userId).select('id')
    if (error || !data?.length) throw error ?? new Error()
    await reload()
  }
  async function run(work: () => Promise<void>, done: string) {
    setBusy(true); setNote(null)
    try { await work(); setNote({ text: done }) } catch (e) { setNote({ text: explain((e ?? {}) as object), bad: true }) }
    setBusy(false)
  }
  const drop = async (path?: string | null) => { if (path) { await supabase.storage.from('photos').remove([path]); await db.blobs.delete(path) } }
  const upload = (file: File) => run(async () => {
    const old = me?.opening_path, path = `${db.userId}/opening/${crypto.randomUUID()}.jpg`, { blob } = await shrink(file)
    const { error } = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' })
    if (error) throw error
    await db.blobs.put({ path, blob }); await change({ opening_path: path }); await drop(old)
  }, 'Opgeslagen. Je ziet hem als je Hatsa! opnieuw opent.')

  return (
    <section className="card">
      <div><h2>Openingsfoto</h2><p className="muted">Het startscherm van Hatsa!, bij jullie allebei. De nieuwste telt.</p></div>
      {me?.opening_path && <>
        <div className="opening-preview"><Picture path={me.opening_path} alt="Jouw openingsfoto" /></div>
        <form onSubmit={(e) => { e.preventDefault(); const c = String(new FormData(e.currentTarget).get('caption')).trim(); void run(() => change({ opening_caption: c }), 'Bijschrift opgeslagen.') }}>
          <label>Bijschrift<input key={me.opening_caption} name="caption" defaultValue={me.opening_caption} maxLength={80} /></label>
          <button className="secondary" disabled={!online || busy}>Bijschrift opslaan</button></form></>}
      <label className={`secondary button ${!online || busy ? 'off' : ''}`}>{busy ? 'Even wachten' : me?.opening_path ? 'Andere foto kiezen' : 'Foto kiezen'}
        <input type="file" accept="image/*" disabled={!online || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} /></label>
      {me?.opening_path && <button className="text" disabled={!online || busy} onClick={() => setAsk(true)}>Foto weghalen</button>}
      <NoteLine note={note} />
      {ask && <Confirm title="Openingsfoto weghalen?" text="Hij verdwijnt bij jullie allebei." action="Weghalen" onNo={() => setAsk(false)}
        onYes={() => { setAsk(false); const old = me?.opening_path; void run(async () => { await change({ opening_path: null, opening_caption: '' }); await drop(old) }, 'Weggehaald.') }} />}
    </section>
  )
}
