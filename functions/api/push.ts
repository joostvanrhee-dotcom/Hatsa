// Verstuurt meldingen naar telefoons (Web Push). Draait op Cloudflare en wordt alleen door de database aangeroepen.
// Bewaart en logt niets: de database stuurt per keer mee wat nodig is, inclusief de sleutel uit de kluis.
export type Message = { endpoint: string; p256dh: string; auth: string; ttl: number; data: unknown }
type Bytes = Uint8Array<ArrayBuffer>

const text = (s: string) => new TextEncoder().encode(s) as Bytes
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length } return out }
export const toUrl = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const fromUrl = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** Alleen de echte bezorgdiensten, zodat niemand dit adres voor iets anders kan gebruiken. */
export function allowed(endpoint: string) {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && !u.port && !u.username && /(^|\.)(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$|^fcm\.googleapis\.com$/.test(u.hostname)
  } catch { return false }
}

async function hkdf(salt: Bytes, key: Bytes, info: Bytes, size: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, size * 8))
}

/** Versleutelt voor één telefoon (RFC 8291, aes128gcm). Alleen die telefoon kan het lezen, Apple niet. */
export async function encrypt(plain: Bytes, p256dh: string, auth: string): Promise<Bytes> {
  const phone = fromUrl(p256dh), curve = { name: 'ECDH', namedCurve: 'P-256' }
  const pair = await crypto.subtle.generateKey(curve, true, ['deriveBits']) as CryptoKeyPair, mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer)
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', phone, curve, false, []) }, pair.privateKey, 256))
  const base = await hkdf(fromUrl(auth), shared, join(text('WebPush: info\0'), phone, mine), 32), salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, base, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await hkdf(salt, base, text('Content-Encoding: nonce\0'), 12)
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(plain, new Uint8Array([2]))))
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body)
}

/** Bewijs voor de bezorgdienst dat de melding van Hatsa! komt (VAPID). */
export async function signature(endpoint: string, publicKey: string, privateKey: string, now = Date.now()) {
  const raw = fromUrl(publicKey), jwk = { kty: 'EC', crv: 'P-256', x: toUrl(raw.slice(1, 33)), y: toUrl(raw.slice(33)), d: privateKey }
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const claim = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://hatsa.pages.dev' }].map((o) => toUrl(text(JSON.stringify(o)))).join('.')
  return `vapid t=${claim}.${toUrl(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(claim)))}, k=${publicKey}`
}

export async function newKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  return { publicKey: toUrl(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer), privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey) as JsonWebKey).d! }
}

/** Geeft de status van de bezorgdienst; 0 = niet bereikbaar, 400 = ongeldige gegevens. */
async function send(m: Message, publicKey: string, privateKey: string): Promise<number> {
  if (!allowed(m.endpoint)) return 400
  let init: RequestInit
  try {
    init = { method: 'POST', redirect: 'manual', body: await encrypt(text(JSON.stringify(m.data)), m.p256dh, m.auth),
      headers: { Authorization: await signature(m.endpoint, publicKey, privateKey), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(m.ttl), Urgency: 'high' } }
  } catch { return 400 }
  try { return (await fetch(m.endpoint, { ...init, signal: AbortSignal.timeout(8000) })).status } catch { return 0 }
}

export async function onRequestPost({ request }: { request: Request }): Promise<Response> {
  const answer = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  let q: { do?: string; publicKey?: string; privateKey?: string; messages?: Message[] }
  try { q = await request.json() } catch { return answer({ error: 'format' }, 400) }
  if (q?.do === 'keys') return answer(await newKeys())
  if (typeof q?.publicKey !== 'string' || typeof q.privateKey !== 'string' || !Array.isArray(q.messages) || q.messages.length > 20) return answer({ error: 'format' }, 400)
  return answer({ results: await Promise.all(q.messages.map((m) => send(m, q.publicKey!, q.privateKey!))) })
}
