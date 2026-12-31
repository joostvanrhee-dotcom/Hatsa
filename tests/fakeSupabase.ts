import type { freshDb } from './db/harness'

type Actor = Awaited<ReturnType<typeof freshDb>>['as']
type Req = { method: string; url: string; headers: Record<string, string>; body: string | Uint8Array | null }
type Res = { status: number; body: unknown; raw?: Uint8Array }
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

export function sessionFor(id: string, email = 'test@example.com', secondsLeft = 3600) {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated' })}.eA`,
    refresh_token: `r-${id}`, token_type: 'bearer', expires_in: secondsLeft, expires_at: exp,
    user: { id, aud: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' },
  }
}

/** Klein stukje PostgREST en Storage bovenop de echte migraties, inclusief alle rechten. */
export class FakeSupabase {
  files = new Map<string, Uint8Array>()
  log: string[] = []
  constructor(private as: Actor) {}

  async handle(req: Req): Promise<Res> {
    const url = new URL(req.url), parts = url.pathname.split('/').slice(1)
    const token = (req.headers['authorization'] ?? '').replace('Bearer ', '')
    let who = 'anon'
    try { who = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub } catch { /* bezoeker */ }
    this.log.push(`${req.method} ${url.pathname}`)
    try {
      return parts[0] === 'rest' ? parts[2] === 'rpc' ? await this.rpc(parts[3], req, who) : await this.rest(req, url, parts[2], who) : await this.storage(req, parts.slice(3), who)
    } catch (e) {
      const err = e as { code?: string; message: string }
      return { status: err.code === '42501' ? 403 : err.code === '23505' ? 409 : 400, body: { code: err.code, message: err.message } }
    }
  }

  private async rpc(name: string, req: Req, who: string): Promise<Res> {
    const args = Object.values(JSON.parse((typeof req.body === 'string' ? req.body : '') || '{}'))
    const r = await this.as(who, `select to_json(public."${name.replace(/[^a-z_]/g, '')}"(${args.map((_, i) => `$${i + 1}`).join(',')})) j`, args)
    return { status: 200, body: r.rows[0]?.j ?? null }
  }

  private async rest(req: Req, url: URL, table: string, who: string): Promise<Res> {
    const p = url.searchParams, q = (s: string) => `"${s.replace(/[^a-z_]/g, '')}"`, t = q(table), args: unknown[] = []
    const cols = !p.get('select') || p.get('select') === '*' ? '*' : p.get('select')!.split(',').map((c) => q(c.trim())).join(',')
    const where = [...p].filter(([k]) => !['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'].includes(k)).map(([k, v]) => {
      const dot = v.indexOf('.'), op = { eq: '=', gte: '>=' }[v.slice(0, dot)]
      if (!op) throw new Error(`filter niet nagebootst: ${v}`)
      args.push(v.slice(dot + 1)); return `${q(k)} ${op} $${args.length}`
    }).join(' and ') || 'true'
    const prefer = req.headers['prefer'] ?? '', back = prefer.includes('return=representation')
    const wrap = (sql: string) => `with r as (${sql}) select coalesce(json_agg(r), '[]') j from r`
    const run = async (sql: string, returning: boolean): Promise<Res> => {
      const r = await this.as(who, returning ? wrap(sql) : sql, args)
      return returning ? { status: 200, body: r.rows[0].j } : { status: 204, body: null }
    }
    if (req.method === 'GET') {
      const order = (p.get('order') ?? 'id.asc').split(',').map((o) => q(o.split('.')[0])).join(',')
      return run(`select ${cols} from ${t} where ${where} order by ${order} limit ${Number(p.get('limit') ?? 1000)} offset ${Number(p.get('offset') ?? 0)}`, true)
    }
    if (req.method === 'DELETE') return run(`delete from ${t} where ${where}`, false)
    const json = JSON.parse(typeof req.body === 'string' ? req.body : new TextDecoder().decode(req.body!)), rows = Array.isArray(json) ? json : [json]
    const keys = Object.keys(rows[0])
    if (req.method === 'PATCH') {
      const set = keys.map((k) => { args.push(json[k]); return `${q(k)} = $${args.length}` }).join(',')
      return run(`update ${t} set ${set} where ${where}${back ? ` returning ${cols}` : ''}`, back)
    }
    args.push(JSON.stringify(rows))
    const conflict = prefer.includes('ignore-duplicates') ? 'on conflict do nothing'
      : prefer.includes('merge-duplicates') ? `on conflict (id) do update set ${keys.map((k) => `${q(k)} = excluded.${q(k)}`).join(',')}` : ''
    return run(`insert into ${t} (${keys.map(q).join(',')}) select ${keys.map(q).join(',')} from json_populate_recordset(null::${t}, $1::json) ${conflict}${back ? ` returning ${cols}` : ''}`, back)
  }

  private async storage(req: Req, parts: string[], who: string): Promise<Res> {
    const path = parts.filter((x) => x !== 'authenticated').slice(1).join('/')
    if (parts[0] === 'list') {
      const { prefix } = JSON.parse(req.body as string)
      const r = await this.as(who, `select name from storage.objects where name like $1 || '/%'`, [prefix])
      return { status: 200, body: r.rows.map((x) => ({ name: String(x.name).slice(prefix.length + 1) })).reverse() }
    }
    if (req.method === 'DELETE') {
      for (const name of JSON.parse(req.body as string).prefixes) {
        const r = await this.as(who, `delete from storage.objects where name = $1`, [name])
        if (r.count) this.files.delete(name)
      }
      return { status: 200, body: [] }
    }
    if (req.method === 'GET') {
      const r = await this.as(who, `select name from storage.objects where name = $1`, [path])
      return r.rows.length ? { status: 200, body: null, raw: this.files.get(path) } : { status: 400, body: { statusCode: '404', message: 'Object not found' } }
    }
    if (this.files.has(path)) return { status: 400, body: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } }
    await this.as(who, `insert into storage.objects (bucket_id, name) values ('photos', $1)`, [path])
    const type = req.headers['content-type'] ?? '', bytes = typeof req.body === 'string' ? new TextEncoder().encode(req.body) : req.body!
    const file = type.startsWith('multipart/') ? [...(await new Response(bytes as BodyInit, { headers: { 'content-type': type } }).formData()).values()].find((v) => typeof v !== 'string') : null
    this.files.set(path, file ? new Uint8Array(await (file as Blob).arrayBuffer()) : bytes)
    return { status: 200, body: { Key: `photos/${path}` } }
  }
}
