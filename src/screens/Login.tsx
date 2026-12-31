import { useState, type FormEvent } from 'react'
import { isConfigured } from '../config'
import { explain } from '../lib/errors'
import { supabase } from '../lib/supabase'

export function Login() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')).trim(), password: String(form.get('password')),
    })
    if (error) setError(explain(error))
    setBusy(false)
  }

  return (
    <main className="login">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="72" height="72" />
      <h1>Hatsa!</h1>
      {isConfigured ? (
        <form className="card" onSubmit={submit}>
          <label>E-mail
            <input name="email" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" required />
          </label>
          <label>Wachtwoord
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Bezig met inloggen' : 'Inloggen'}</button>
        </form>
      ) : (
        <section className="card empty"><h2>Bijna klaar</h2><p>De database is nog niet gekoppeld. Daarna kun je hier inloggen.</p></section>
      )}
    </main>
  )
}
