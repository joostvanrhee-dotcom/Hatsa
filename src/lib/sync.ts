import type { SupabaseClient } from '@supabase/supabase-js'
import { READY } from './comments'
import { PERIOD_READY } from './period'
import type { HatsaDb, Row, SyncTable } from './db'

export type SyncState = 'idle' | 'busy' | 'offline' | 'error'
type Result = { data: unknown; error: { code?: string; message: string } | null; status: number }

/** Fout die niets zegt over de rij zelf: later opnieuw proberen. */
class Unreachable extends Error {}

const INCREMENTAL = ['workouts', 'workout_exercises', 'workout_sets'] as const
const WHOLE = ['exercises', 'templates', 'template_exercises', 'joint_sessions', 'workout_photos'] as const
// Bepaalt de server zelf
const SERVER_ONLY = ['created_by', 'entered_by', 'updated_by', 'created_at', 'server_updated_at', '_dirty', '_rev']
// Nooit '*': de ruwe gegevens zijn niet leesbaar vanuit de app
const OUTING_COLUMNS = 'id, user_id, sport, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr, deleted_at, server_updated_at'
const PAGE = 1000, BATCH = 200
// Overlap bij het ophalen: opslagacties kunnen op de server net in een andere volgorde klaar zijn
const OVERLAP_MS = 2 * 60_000

const outgoing = (row: Row, keep: string[] = []) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => keep.includes(k) || !SERVER_ONLY.includes(k)))

export class Sync {
  state: SyncState = 'idle'
  /** Rijen die de server weigerde. Ze blijven lokaal bewaard. */
  refused = 0
  private running: Promise<void> | null = null
  private again = false
  private listeners = new Set<() => void>()

  constructor(private db: HatsaDb, private client: SupabaseClient) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private set(state: SyncState) { this.state = state; this.listeners.forEach((fn) => fn()) }

  /** Verstuurt en haalt op. Er loopt nooit meer dan één ronde tegelijk. */
  run(): Promise<void> {
    if (this.running) { this.again = true; return this.running }
    this.running = this.loop().finally(() => { this.running = null })
    return this.running
  }

  private async loop() {
    do {
      this.again = false
      this.set('busy')
      try {
        // Zonder geldige login zou de server alles weigeren; dan is wachten beter.
        const { data } = await this.client.auth.getSession()
        if (data.session?.user.id !== this.db.userId) return this.set('offline')
        this.refused = 0
        await this.push()
        await this.pull()
        this.set(this.refused ? 'error' : 'idle')
      } catch (e) {
        if (!(e instanceof Unreachable)) console.error(e)
        return this.set(e instanceof Unreachable ? 'offline' : 'error')
      }
    } while (this.again)
  }

  private check(r: Result) {
    if (r.error && (r.status === 0 || r.status === 401 || r.status === 408 || r.status === 429 || r.status >= 500)) throw new Unreachable(r.error.message)
    return r
  }

  // ------------------------------------------------------------ versturen
  private async push() {
    for (const row of await this.dirty('exercises')) {
      const { id, owner_id, name, muscle_group, kind, per_dumbbell, archived } = row
      const values = { name, muscle_group, kind, per_dumbbell, archived }
      const made = this.check(await this.client.from('exercises').upsert({ id, owner_id, ...values }, { ignoreDuplicates: true }))
      const r = made.error ? made : this.check(await this.client.from('exercises').update(values).eq('id', id))
      await this.settle('exercises', row, r.error ? null : row)
    }
    await this.upsert('templates')
    await this.upsert('template_exercises')
    await this.insertOnly('joint_sessions', ['created_by'])
    for (const t of INCREMENTAL) await this.upsert(t)
    await this.upsert('comments')
    await this.upsert('period_marks')
    await this.pushPhotos()
    await this.pushDeletes()
  }

  private dirty(name: SyncTable) { return this.db.rows(name).where('_dirty').equals(1).toArray() }

  private async upsert(name: SyncTable) {
    const rows = await this.dirty(name)
    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH)
      const send = async (part: Row[]) => this.check(await this.client.from(name).upsert(part.map((r) => outgoing(r))).select())
      const r = await send(batch)
      if (!r.error) { await this.settleAll(name, batch, r.data as Row[]); continue }
      // Eén foute rij mag de rest niet tegenhouden: probeer ze los.
      for (const row of batch) {
        let one = await send([row])
        // sjabloon intussen elders verwijderd: de training zelf gaat voor
        if (one.error?.code === '23503' && name === 'workouts' && row.template_id) one = await send([{ ...row, template_id: null }])
        await this.settle(name, row, one.error ? null : (one.data as Row[])[0])
      }
    }
  }

  private async insertOnly(name: SyncTable, keep: string[]) {
    for (const row of await this.dirty(name)) {
      const r = this.check(await this.client.from(name).upsert(outgoing(row, keep), { ignoreDuplicates: true }))
      await this.settle(name, row, r.error ? null : row)
    }
  }

  private async pushPhotos() {
    for (const row of await this.dirty('workout_photos')) {
      const path = row.storage_path as string
      const local = await this.db.blobs.get(path)
      if (!local) { this.refused++; continue }
      const { error } = await this.client.storage.from('photos').upload(path, local.blob, { contentType: 'image/jpeg' })
      if (error && !/exists|duplicate/i.test(error.message)) {
        const status = Number((error as { statusCode?: string }).statusCode ?? 0)
        if (!(status >= 400 && status < 500) || status === 401) throw new Unreachable(error.message)
        this.refused++; continue
      }
      const r = this.check(await this.client.from('workout_photos').upsert(outgoing(row), { ignoreDuplicates: true }))
      await this.settle('workout_photos', row, r.error ? null : row)
    }
  }

  private async pushDeletes() {
    const order = { template_exercises: 0, templates: 1, workout_photos: 2 }
    const all = (await this.db.tombstones.toArray()).sort((a, b) => order[a.table] - order[b.table])
    for (const t of all) {
      const r = this.check(await this.client.from(t.table).delete().eq('id', t.id))
      if (r.error) { this.refused++; continue }
      if (t.path) {
        const { error } = await this.client.storage.from('photos').remove([t.path])
        if (error) throw new Unreachable(error.message)
        await this.db.blobs.delete(t.path)
      }
      await this.db.tombstones.delete(t.id)
    }
  }

  private async settleAll(name: SyncTable, sent: Row[], stored: Row[]) {
    const byId = new Map(stored.map((r) => [r.id, r]))
    for (const row of sent) await this.settle(name, row, byId.get(row.id) ?? null)
  }

  /** Neemt over wat de server bewaarde, tenzij de rij intussen lokaal opnieuw is gewijzigd. */
  private async settle(name: SyncTable, sent: Row, stored: Row | null) {
    if (!stored) { this.refused++; return }
    const table = this.db.rows(name)
    await this.db.transaction('rw', table, async () => {
      const now = await table.get(sent.id)
      if (now && now._rev === sent._rev) await table.put({ ...now, ...stored, _dirty: 0, _rev: now._rev } as Row)
    })
  }

  // ------------------------------------------------------------ ophalen
  private async pull() {
    await Promise.all(WHOLE.map((t) => this.pullWhole(t)))
    // Volgorde: eerst sets, dan pas de training, zodat een training nooit half in beeld komt
    for (const t of ['workout_sets', 'workout_exercises', 'workouts'] as const) await this.pullNew(t)
    // Los van de rest: een probleem met Garmin mag het loggen nooit tegenhouden
    try {
      // Zolang migratie 0004 of 0005 niet gedraaid is, bestaan de laatste kolommen nog niet
      for (const extra of [', route, splits', ', route', '']) {
        try { await this.pullNew('external_activities', OUTING_COLUMNS + extra); break } catch (e) { if (e instanceof Unreachable || !extra) throw e }
      }
    } catch (e) { if (e instanceof Unreachable) throw e; console.warn('Activiteiten ophalen lukte niet', e) }
    // Latere onderdelen staan pas aan als hun tabel er is (migratie 0006, 0008 en 0010)
    for (const [name, key] of [['comments', READY], ['period_marks', PERIOD_READY], ['notices', 'berichten-klaar']] as const) try {
      await this.pullNew(name)
      if (!(await this.db.meta.get(key))) await this.db.meta.put({ key, value: '1' })
    } catch (e) { if (e instanceof Unreachable) throw e; console.warn(`Ophalen lukte niet: ${name}`, e) }
    await this.db.meta.put({ key: 'pulled', value: new Date().toISOString() })
  }

  private async pullWhole(name: (typeof WHOLE)[number]) {
    const found: Row[] = []
    for (let from = 0; ; from += PAGE) {
      const r = this.check(await this.client.from(name).select('*').order('id').range(from, from + PAGE - 1))
      if (r.error) throw new Error(r.error.message)
      found.push(...(r.data as Row[]))
      if ((r.data as Row[]).length < PAGE) break
    }
    const table = this.db.rows(name)
    await this.db.transaction('rw', table, this.db.tombstones, async () => {
      const gone = new Set((await this.db.tombstones.toArray()).map((t) => t.id))
      const local = new Map((await table.toArray()).map((r) => [r.id, r]))
      const ids = new Set(found.map((r) => r.id))
      await table.bulkPut(found.filter((r) => !gone.has(r.id) && !local.get(r.id)?._dirty)
        .map((r) => ({ ...r, _dirty: 0, _rev: local.get(r.id)?._rev ?? 0 }) as Row))
      await table.bulkDelete([...local.values()].filter((r) => !r._dirty && !ids.has(r.id)).map((r) => r.id))
    })
  }

  private async pullNew(name: (typeof INCREMENTAL)[number] | 'external_activities' | 'comments' | 'period_marks' | 'notices', columns = '*') {
    const key = `cursor-${name}`, table = this.db.rows(name)
    const cursor = (await this.db.meta.get(key))?.value
    const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z'
    let newest = cursor
    for (let from = 0; ; from += PAGE) {
      const r = this.check(await this.client.from(name).select(columns).gte('server_updated_at', since)
        .order('server_updated_at').order('id').range(from, from + PAGE - 1))
      if (r.error) throw new Error(r.error.message)
      const rows = r.data as unknown as Row[]
      await this.db.transaction('rw', table, async () => {
        const local = await table.bulkGet(rows.map((x) => x.id))
        await table.bulkPut(rows.filter((_, i) => !local[i]?._dirty)
          .map((x) => ({ ...x, _dirty: 0, _rev: local.find((l) => l?.id === x.id)?._rev ?? 0 }) as Row))
      })
      if (rows.length) newest = rows[rows.length - 1].server_updated_at as string
      if (rows.length < PAGE) break
    }
    if (newest) await this.db.meta.put({ key, value: newest })
  }
}
