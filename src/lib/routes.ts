import type { SupabaseClient } from '@supabase/supabase-js'
import type { HatsaDb } from './db'
import { outings } from './outings'
import { readFile, type Split } from './route'
import type { Outing } from './types'

// Rustig aan: Garmin noemt geen maximum, maar kan wel vragen om te wachten
const PER_ROUND = 10, PAUSE_MS = 1000
let running = false

/** Wat er nog uit het bestand moet komen. undefined betekent dat de database het nog niet kent. */
const needsRoute = (a: Outing) => a.route === null
const needsSplits = (a: Outing) => a.sport === 'running' && a.splits === null
export const needsFile = (a: Outing) => Number(a.distance_m) > 0 && (needsRoute(a) || needsSplits(a))

/** Haalt route en kilometers van één activiteit op. False: nu niet verder proberen. */
export async function fetchRoute(db: HatsaDb, client: SupabaseClient, a: Outing): Promise<boolean> {
  const got = await client.rpc('garmin_route_file', { p_id: a.id }), answer = got.data as { file?: string; error?: string } | null
  if (got.error || !answer || (answer.error && answer.error !== 'none')) return false
  let found: { route: string; splits: Split[] } = { route: '', splits: [] }
  if (answer.file) {
    try { found = await readFile(answer.file) } catch (e) {
      // Onleesbaar op deze telefoon: niet als 'geen route' bewaren, maar ook niet blijven proberen
      console.warn('Route lezen lukte niet', e); await db.meta.put({ key: `route-fout-${a.id}`, value: '1' }); return true
    }
  }
  if (needsRoute(a)) {
    if ((await client.rpc('garmin_route_save', { p_id: a.id, p_route: found.route })).error) return false
    await db.external_activities.update(a.id, { route: found.route })
  }
  if (needsSplits(a)) {
    if ((await client.rpc('garmin_splits_save', { p_id: a.id, p_splits: found.splits })).error) return false
    await db.external_activities.update(a.id, { splits: found.splits })
  }
  return true
}

/** Vult ontbrekende routes en kilometers van je eigen activiteiten aan, nieuwste eerst. */
export async function fetchRoutes(db: HatsaDb, client: SupabaseClient, alive: () => boolean) {
  if (running) return
  running = true
  try {
    const missing = (await outings(db, db.userId)).filter(needsFile).reverse()
    let done = 0
    for (const a of missing) {
      if (done >= PER_ROUND || !alive()) return
      if (await db.meta.get(`route-fout-${a.id}`)) continue
      if (done++) await new Promise((r) => setTimeout(r, PAUSE_MS))
      if (!alive() || !(await fetchRoute(db, client, a))) return
    }
  } catch (e) { console.warn('Routes ophalen lukte niet', e) } finally { running = false }
}
