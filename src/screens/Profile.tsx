import { useState, type FormEvent } from 'react'
import { Screen } from '../components/ui'
import { useAuth } from '../lib/auth'
import { explain } from '../lib/errors'
import { useOnline } from '../lib/online'
import { supabase } from '../lib/supabase'

type Note = { text: string; bad?: boolean } | null
const NoteLine = ({ note }: { note: Note }) =>
  note && <p className={note.bad ? 'error' : 'muted'} role={note.bad ? 'alert' : 'status'}>{note.text}</p>

export function Profile() {
  const { userId, me, loadFailed, reload } = useAuth()
  const online = useOnline()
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
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) setOutNote({ text: explain(error), bad: true })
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

      <p className="muted center" role="status">
        {!online ? 'Geen internet' : loadFailed ? 'Database niet bereikbaar' : me ? 'Verbonden met de database' : 'Verbinden'}
      </p>
    </Screen>
  )
}
