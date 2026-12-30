// Alle dagen en weken lopen volgens Nederlandse tijd, ook op reis.
const TZ = 'Europe/Amsterdam'
const iso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
/** Datum als jjjj-mm-dd in Nederlandse tijd. */
export const dayKey = (d: Date | string | number) => iso.format(new Date(d))
const noon = (key: string) => new Date(`${key}T12:00:00Z`)
export const daysBetween = (a: string, b: string) => Math.round((+noon(b) - +noon(a)) / 864e5)
export const shift = (key: string, days: number) => new Date(+noon(key) + days * 864e5).toISOString().slice(0, 10)
export const mondayOf = (key: string) => shift(key, -((noon(key).getUTCDay() + 6) % 7))

export const timeText = (t: string) => new Date(t).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })

export function weekOf(times: string[], now: Date | string = new Date()) {
  const today = dayKey(now), monday = mondayOf(today), trained = new Set(times.map(dayKey))
  return ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((name, i) => ({ name, done: trained.has(shift(monday, i)), now: shift(monday, i) === today }))
}

export function dayText(time: string, now: Date | string = new Date()) {
  const key = dayKey(time), ago = daysBetween(key, dayKey(now))
  if (ago === 0) return 'Vandaag'
  if (ago === 1) return 'Gisteren'
  const f = (o: Intl.DateTimeFormatOptions) => noon(key).toLocaleDateString('nl-NL', { timeZone: 'UTC', ...o })
  if (ago > 1 && ago < 7) return f({ weekday: 'long' }).replace(/^./, (c) => c.toUpperCase())
  return f({ day: 'numeric', month: 'short', ...(key.slice(0, 4) === dayKey(now).slice(0, 4) ? {} : { year: 'numeric' }) })
}
