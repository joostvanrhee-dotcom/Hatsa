/** Zet een fout van Supabase om in een zin waar je iets mee kunt. */
export function explain(error: { code?: string; status?: number; name?: string }): string {
  if (error.code === 'invalid_credentials') return 'E-mail of wachtwoord klopt niet.'
  if (error.code === 'email_not_confirmed') return 'Dit account is nog niet bevestigd in Supabase.'
  if (error.code === 'weak_password') return 'Kies een sterker wachtwoord.'
  if (error.code === 'same_password') return 'Dit is al je huidige wachtwoord.'
  if (error.code === 'reauthentication_needed') return 'Log uit, log opnieuw in en probeer het nog eens.'
  if (error.status === 429) return 'Te veel pogingen. Wacht een paar minuten.'
  if (!navigator.onLine || error.name === 'AuthRetryableFetchError') return 'Geen verbinding. Probeer het zo opnieuw.'
  return 'Er ging iets mis. Probeer het opnieuw.'
}
