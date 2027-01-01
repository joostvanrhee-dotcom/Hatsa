import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { allowed, onRequestPost } from '../../functions/api/push'
import { A, B, freshDb, uid } from '../db/harness'

/** Nagebootste telefoon. Ontsleutelt met Node, dus los van de code die versleutelt. */
function phone(host = 'web.push.apple.com') {
  const ec = createECDH('prime256v1'), secret = randomBytes(16); ec.generateKeys()
  const read = (body: Uint8Array) => {
    const b = Buffer.from(body), salt = b.subarray(0, 16), sender = b.subarray(21, 21 + b[20]), sealed = b.subarray(21 + b[20])
    const h = (s: Buffer, k: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync('sha256', k, s, info, n))
    const base = h(secret, ec.computeSecret(sender), Buffer.concat([Buffer.from('WebPush: info\0'), ec.getPublicKey(), sender]), 32)
    const d = createDecipheriv('aes-128-gcm', h(salt, base, Buffer.from('Content-Encoding: aes128gcm\0'), 16), h(salt, base, Buffer.from('Content-Encoding: nonce\0'), 12))
    d.setAuthTag(sealed.subarray(-16)); const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()])
    expect(plain.at(-1)).toBe(2); return JSON.parse(plain.subarray(0, -1).toString())
  }
  return { endpoint: `https://${host}/${randomBytes(12).toString('hex')}`, p256dh: ec.getPublicKey('base64url'), auth: secret.toString('base64url'), read }
}
type Phone = ReturnType<typeof phone>
const post = async (body: unknown) => { const r = await onRequestPost({ request: new Request('https://hatsa.pages.dev/api/push', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }) }); return { status: r.status, body: await r.json() } }

let t: Awaited<ReturnType<typeof freshDb>>, phones: Phone[], got: { to: Phone; data: any; headers: Headers }[], reply: number | 'weg'
beforeEach(async () => {
  t = await freshDb(); phones = []; got = []; reply = 201
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (reply === 'weg') throw new TypeError('fetch failed')
    const to = phones.find((p) => p.endpoint === url)!; got.push({ to, data: to.read(init.body as Uint8Array), headers: new Headers(init.headers) }); return new Response(null, { status: reply })
  })
})
afterEach(async () => { vi.unstubAllGlobals(); await t.db.close() })

/** De database praat in tests niet met internet: antwoord klaarzetten, vraag oppakken en door de echte verzender halen. */
async function tick(now?: string) {
  if (!(await t.db.query(`select 1 from private.push_key`)).rows.length) await answer((await post({ do: 'keys' })).body)
  await t.db.query(`select private.push_make_key()`); if (now) await t.db.query(`select private.push_remind($1)`, [now])
  // Eerst kijken wat er verstuurd zou worden, dan pas echt afhandelen
  await t.db.exec('begin; truncate extensions.calls'); await t.db.query(`select private.push_send()`)
  const asked = (await t.db.query<{ body: string }>(`select body from extensions.calls`)).rows[0]?.body; await t.db.exec('rollback')
  if (asked) await answer((await post(asked)).body)
  await t.db.query(`select private.push_send()`)
}
const answer = (content: unknown) => t.db.query(`insert into extensions.answers values ('/api/push', 200, $1) on conflict (match) do update set content = excluded.content`, [JSON.stringify(content)])
const on = async (who: string, p = phone()) => { phones.push(p); await t.as(who, `select public.push_on($1, $2, $3)`, [p.endpoint, p.p256dh, p.auth]); return p }
const status = async (who: string, p?: Phone) => (await t.as(who, `select public.push_status($1) r`, [p?.endpoint ?? ''])).rows[0].r
const n = async (table: string) => Number((await t.db.query<{ n: number }>(`select count(*) n from private.${table}`)).rows[0].n)
const run = (who: string, day: string, sport = 'running') => t.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at) values ($1, 'garmin', $2, $3, $4)`, [who, uid(), sport, `${day}T09:00:00Z`])
async function react(from: string, on: string, body: string) {
  const w = uid(), c = uid(); await t.db.query(`insert into workouts (id, user_id, created_by, title, started_at) values ($1, $2, $2, 'Legday', now())`, [w, on])
  await t.as(from, `insert into comments (id, user_id, workout_id, body) values ($1, $2, $3, $4)`, [c, from, w, body]); return { w, c }
}

it('reactie komt versleuteld en ondertekend aan bij de ander, en alleen daar', async () => {
  const [a, b, b2] = [await on(A), await on(B), await on(B)]; const { w } = await react(B, A, 'Knap, é en ☀'); await tick()
  expect(got).toHaveLength(1); expect(got[0].to).toBe(a); expect(got[0].data).toMatchObject({ title: 'Bo reageerde bij Legday', body: 'Knap, é en ☀', path: `/sessie/${w}?reacties=1` })
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(got[0].headers.get('authorization')!)!, [h, c, s] = jwt.split('.'), raw = Buffer.from(k, 'base64url')
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
  expect(verify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true)
  const claim = JSON.parse(Buffer.from(c, 'base64url').toString()); expect(claim.aud).toBe('https://web.push.apple.com'); expect(claim.exp - Date.now() / 1000).toBeLessThan(86400); expect((await status(A)).key).toBe(k)
  await tick(); expect(got).toHaveLength(1) // nooit dubbel
  await react(A, A, 'Dank je'); await tick(); expect(got.slice(1).map((g) => g.to.endpoint).sort()).toEqual([b, b2].map((p) => p.endpoint).sort())
})
it('reactie weg of meldingen uit: dan niets versturen', async () => {
  await on(A); const { c } = await react(B, A, 'oeps'); await t.as(B, `update comments set deleted_at = now() where id = $1`, [c]); await tick(); expect(got).toEqual([]); expect(await n('push_queue')).toBe(0)
  await t.as(A, `select public.push_set(true, 3, 18, false)`); await react(B, A, 'stil'); await tick(); expect(got).toEqual([])
})
it('herinnering na drie dagen om 18 uur, daarna pas weer na drie dagen', async () => {
  await on(A); await run(A, '2027-01-04'); await run(A, '2027-01-06', 'walking'); const at = (d: string, h = 17) => tick(`${d}T${h}:00:30Z`) // 17 uur UTC is 18 uur in Nederland
  await at('2027-01-06'); expect(got).toEqual([]); await at('2027-01-07', 16); expect(got).toEqual([])
  await at('2027-01-07'); expect(got.map((g) => g.data.title)).toEqual(['Al 3 dagen niet getraind']); expect(got[0].data.path).toBe('/trainen'); await at('2027-01-07'); await at('2027-01-08'); await at('2027-01-09'); expect(got).toHaveLength(1)
  await at('2027-01-10'); expect(got.at(-1)!.data.title).toBe('Al 6 dagen niet getraind'); expect(got).toHaveLength(2)
  // Weer getraind: opnieuw tellen
  await run(A, '2027-01-11'); await at('2027-01-13'); expect(got).toHaveLength(2); await at('2027-01-14'); expect(got).toHaveLength(3)
  // In de zomer is 18 uur een uur eerder in UTC
  await run(A, '2027-07-01'); await at('2027-07-04', 17); expect(got).toHaveLength(3); await at('2027-07-04', 16); expect(got).toHaveLength(4)
  await t.as(A, `select public.push_set(false, 3, 18, true)`); await at('2027-08-04', 16); expect(got).toHaveLength(4)
})
it('gymtraining telt pas met een set, en wie nog niets deed krijgt niet meteen een herinnering', async () => {
  await on(A); await t.db.exec(`update private.push_settings set since = '2027-01-01'`); const [w, e] = [uid(), uid()]
  await t.db.query(`insert into workouts (id, user_id, created_by, started_at) values ($1, $2, $2, '2027-01-03T18:00:00Z')`, [w, A]); await tick('2027-01-03T17:00:00Z'); expect(got).toEqual([])
  await t.db.query(`insert into workout_exercises (id, workout_id, exercise_id) select $1, $2, id from exercises where slug = 'squat'`, [e, w]); await t.db.query(`insert into workout_sets (id, workout_exercise_id, reps, entered_by, updated_by) values ($1, $2, 8, $3, $3)`, [uid(), e, A])
  await tick('2027-01-04T17:00:00Z'); expect(got).toEqual([]); await tick('2027-01-06T17:00:00Z'); expect(got).toHaveLength(1)
})
it('storing: later opnieuw. Telefoon afgemeld: adres vergeten', async () => {
  await on(A); await t.as(A, `select public.push_test($1)`, [phones[0].endpoint]); reply = 'weg'; await tick(); expect(await n('push_queue')).toBe(1)
  await tick(); expect((await t.db.query<any>(`select tries from private.push_queue`)).rows).toEqual([{ tries: 1 }]) // wacht op zijn beurt
  reply = 201; await t.db.exec(`update private.push_queue set send_after = now()`); await tick(); expect(got[0].data.title).toBe('Het werkt'); expect(await n('push_queue')).toBe(0)
  expect((await t.as(A, `select public.push_test($1) r`, [phones[0].endpoint])).rows[0].r).toBe(false)
  reply = 410; await react(B, A, 'hoi'); await tick(); expect(await n('push_devices')).toBe(0); expect(await n('push_queue')).toBe(0); expect((await status(A, phones[0])).on).toBe(false)
})
it('verzender onbereikbaar: de reactie zelf komt gewoon aan', async () => {
  await on(A); await react(B, A, 'hoi'); await t.db.query(`select private.push_tick()`); expect(await n('push_queue')).toBe(1); expect(await n('push_key')).toBe(0); expect((await t.db.query(`select 1 from comments`)).rows).toHaveLength(1)
})
it('afgeschermd: geen adressen of sleutel op te vragen, en niemand zet die van een ander uit', async () => {
  const a = await on(A); await tick()
  for (const who of [A, B, 'anon']) for (const q of ['select * from private.push_devices', 'select * from private.push_key', 'select private.push_tick()', 'select * from vault.decrypted_secrets']) await expect(t.as(who, q)).rejects.toThrow(/permission denied/)
  for (const f of [`push_status('')`, `push_on('x','x','x')`, `push_set(true,3,18,true)`, `push_off('x')`, `push_test('x')`]) await expect(t.as('anon', `select public.${f}`)).rejects.toThrow(/permission denied/)
  await t.as(B, `select public.push_off($1)`, [a.endpoint]); expect((await status(A, a)).on).toBe(true); expect((await status(B, a)).on).toBe(false); expect(Object.keys(await status(A, a)).sort()).toEqual(['comments', 'days', 'hour', 'key', 'on', 'remind', 'workouts'])
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.example/x', 'https://push.apple.com.evil.nl/x', 'https://127.0.0.1/x']) { await expect(t.as(A, `select public.push_on($1, $2, $3)`, [bad, a.p256dh, a.auth])).rejects.toThrow(); expect(allowed(bad)).toBe(false) }
  await expect(t.as(A, `select public.push_set(true, 0, 18, true)`)).rejects.toThrow()
  // Zelfde telefoon, ander account
  await t.as(B, `select public.push_on($1, $2, $3)`, [a.endpoint, a.p256dh, a.auth]); expect((await status(A, a)).on).toBe(false); expect(await n('push_devices')).toBe(1)
})
it('verzender weigert onzin en andere adressen', async () => {
  expect((await post('{')).status).toBe(400); expect((await post({})).status).toBe(400); const k = (await post({ do: 'keys' })).body, p = phone('evil.example'), p2 = { ...phone(), p256dh: 'x' }
  expect((await post({ ...k, messages: [p, p2].map((x) => ({ ...x, ttl: 1, data: {} })) })).body).toEqual({ results: [400, 400] }); expect(got).toEqual([])
})
it('elke zondag om 22 uur één melding voor iedereen, ook met de andere schakelaars uit', async () => {
  const both = [await on(A), await on(B)]; await t.as(B, `select public.push_set(false, 3, 18, false)`)
  const at = async (time: string) => { await t.db.query(`select private.push_week($1)`, [time]); await tick() }
  await at('2027-01-03T20:59:59Z'); await at('2027-01-02T21:00:00Z'); expect(got).toEqual([]) // 21.59 uur, en zaterdag
  await at('2027-01-03T21:00:10Z'); await at('2027-01-03T21:01:10Z'); await at('2027-01-03T22:00:10Z'); expect(got).toHaveLength(2); expect(new Set(got.map((g) => g.to))).toEqual(new Set(both))
  expect(got[0].data).toMatchObject({ title: 'NIEUWE WEEK, TOEV TOEV TOEV', body: 'DIE SCHIJVEN DOOR HET DAK HEEN', path: '/trainen' })
  await at('2027-01-10T21:00:10Z'); expect(got).toHaveLength(4); await at('2027-07-04T21:00:10Z'); expect(got).toHaveLength(4); await at('2027-07-04T20:00:10Z'); expect(got).toHaveLength(6) // zomertijd
  await expect(t.as(A, `select private.push_week()`)).rejects.toThrow(/permission denied/); await t.db.query(`select private.push_tick()`)
})
it('herinnering, zondag en persoonlijk bericht staan ook in Meldingen, ieder alleen de eigen', async () => {
  await on(A); const mine = async (who: string) => (await t.as(who, `select title, body, path from notices order by created_at`)).rows
  await t.db.query(`select private.notice_all('message', 'Hoi', $1, '/meldingen')`, ['lang '.repeat(150)]); await tick()
  expect(got).toHaveLength(1); expect(got[0].data).toMatchObject({ title: 'Hoi', path: '/meldingen' }); expect(got[0].data.body).toHaveLength(500); expect((await mine(A))[0].body).toHaveLength(750); expect(await mine(B)).toHaveLength(1) // ook zonder aangemelde telefoon
  await t.db.query(`select private.notice_all('message', 'Achteraf', '', '/meldingen', false)`); await tick(); expect(got).toHaveLength(1)
  await run(A, '2027-01-04'); await tick('2027-01-07T17:00:30Z'); expect((await mine(A)).at(-1)).toEqual({ title: 'Al 3 dagen niet getraind', body: 'Tijd voor een training. Hatsa!', path: '/trainen' }); expect(await mine(B)).toHaveLength(2)
  await t.db.query(`select private.push_week('2027-01-10T21:00:10Z')`); expect((await mine(B)).at(-1)!.title).toBe('NIEUWE WEEK, TOEV TOEV TOEV')
  await expect(t.as('anon', `select * from notices`)).rejects.toThrow(/permission denied/); await expect(t.as(A, `insert into notices (user_id, title, path) values ($1, 'x', '/')`, [B])).rejects.toThrow(/permission denied/); await expect(t.as(A, `select private.notice_all('message', 'x', '', '/')`)).rejects.toThrow(/permission denied/)
})
it('de ander heeft getraind: één melding, niet bij samen, leeg, bezig, import of oud', async () => {
  const [a] = [await on(A), await on(B)], look = async () => { await t.db.query(`select private.push_workouts()`); await tick() }, mine = async (who: string) => (await t.as(who, `select title, body, path from notices order by created_at`)).rows
  const add = async (who: string, o: { ago?: string; end?: boolean; sets?: boolean; joint?: string; batch?: string } = {}) => {
    const [w, e] = [uid(), uid()], at = `now() - interval '${o.ago ?? '1 minute'}'`
    await t.db.query(`insert into workouts (id, user_id, created_by, title, started_at, ended_at, joint_id, import_batch) values ($1, $2, $2, 'Legday', ${at} - interval '1 hour', ${o.end === false ? 'null' : at}, $3, $4)`, [w, who, o.joint ?? null, o.batch ?? null])
    if (o.sets !== false) await sets(w, e, who); return w
  }
  const sets = async (w: string, e: string, who: string) => { await t.db.query(`insert into workout_exercises (id, workout_id, exercise_id) select $1, $2, id from exercises where slug = 'squat'`, [e, w]); await t.db.query(`insert into workout_sets (id, workout_exercise_id, reps, entered_by, updated_by) values ($1, $2, 8, $3, $3)`, [uid(), e, who]) }
  const j = uid(); await t.as(A, `insert into joint_sessions (id, created_by, partner_id) values ($1, $2, $3)`, [j, A, B])
  await add(B, { joint: j }); await add(A, { joint: j }); await add(B, { ago: '25 hours' }); await add(B, { batch: uid() }); const busy = await add(B, { end: false }), late = await add(B, { sets: false }); await look(); expect(got).toEqual([])
  // Sets komen later binnen, en de lopende training wordt afgerond
  await sets(late, uid(), B); await look(); expect(got).toHaveLength(1); expect(got[0].to).toBe(a); expect(got[0].data).toMatchObject({ title: 'Bo heeft getraind', body: 'Legday', path: `/sessie/${late}` })
  await t.db.query(`update workouts set ended_at = now() where id = $1`, [busy]); await look(); await look(); expect(got).toHaveLength(2); await t.as(B, `update workouts set title = 'Anders' where id = $1`, [busy]); await look(); expect(got).toHaveLength(2)
  expect(await mine(A)).toHaveLength(2); expect(await mine(B)).toEqual([])
  // Garmin: hardlopen en fietsen wel, wandelen en kracht niet
  for (const [sport, m] of [['running', 5023], ['walking', 3000], ['strength_training', null]]) await t.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at, distance_m) values ($1, 'garmin', $2, $3, now() - interval '1 hour', $4)`, [B, uid(), sport, m])
  await look(); expect(got).toHaveLength(3); expect(got[2].data).toMatchObject({ title: 'Bo heeft getraind', body: 'Hardlopen, 5,02 km' }); expect(got[2].data.path).toMatch(/^\/activiteit\//)
  // Uit: niets op de telefoon, wel in Meldingen. Een oudere app stuurt de nieuwe keuze niet mee en zet hem dus niet terug aan
  await t.as(A, `select public.push_set(true, 3, 18, true, false)`); await t.as(A, `select public.push_set(true, 4, 18, true)`); expect(await status(A)).toMatchObject({ days: 4, workouts: false }); await add(B); await look(); expect(got).toHaveLength(3); expect(await mine(A)).toHaveLength(4)
  await expect(t.as(A, `select private.push_workouts()`)).rejects.toThrow(/permission denied/); await expect(t.as('anon', `select public.push_set(true, 3, 18, true, true)`)).rejects.toThrow(/permission denied/); await t.db.query(`select private.push_tick()`)
})
