/** Leest de route uit het originele bestand van een activiteit en maakt er een korte, bewaarbare lijn van. */
export type Point = [lat: number, lng: number]

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

/** Het .fit-bestand uit de zip, of null als het er niet in zit (bijvoorbeeld een oud ingevoerd bestand). */
export async function unzipFit(zip: Uint8Array): Promise<Uint8Array | null> {
  const v = view(zip)
  let end = zip.length - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('geen zip')
  for (let i = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true); i > 0; i--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('kapotte zip')
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), name = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true)
    if (/\.fit$/i.test(new TextDecoder().decode(zip.subarray(at + 46, at + 46 + name)))) {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = zip.slice(from, from + size)
      if (method === 0) return data
      if (method !== 8) throw new Error('onbekende zip')
      return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
    }
    at += 46 + name + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
  }
  return null
}

/** Alle gps-punten uit een FIT-bestand; leeg bij een activiteit zonder gps. */
export function fitPoints(fit: Uint8Array): Point[] {
  const v = view(fit)
  if (fit.length < 14 || v.getUint32(8, true) !== 0x5449462e) throw new Error('geen FIT')
  type Kind = { size: number; little: boolean; lat: number; lng: number }
  const kinds = new Map<number, Kind>(), out: Point[] = [], end = Math.min(fit.length, fit[0] + v.getUint32(4, true))
  for (let at = fit[0]; at < end;) {
    const head = fit[at++]
    if (!(head & 0x80) && head & 0x40) {
      const little = fit[at + 1] === 0, global = v.getUint16(at + 2, little), k: Kind = { size: 0, little, lat: -1, lng: -1 }
      let n = fit[at + 4]
      for (at += 5; n > 0; n--, at += 3) {
        if (global === 20 && fit[at + 1] === 4) { if (fit[at] === 0) k.lat = k.size; if (fit[at] === 1) k.lng = k.size }
        k.size += fit[at + 1]
      }
      if (head & 0x20) for (n = fit[at++]; n > 0; n--, at += 3) k.size += fit[at + 1]
      kinds.set(head & 15, k)
      continue
    }
    const k = kinds.get(head & 0x80 ? (head >> 5) & 3 : head & 15)
    if (!k) throw new Error('kapotte FIT')
    if (k.lat >= 0 && k.lng >= 0 && at + k.size <= end) {
      const lat = v.getInt32(at + k.lat, k.little), lng = v.getInt32(at + k.lng, k.little)
      if (lat !== 0x7fffffff && lng !== 0x7fffffff && (lat || lng)) out.push([(lat * 180) / 2 ** 31, (lng * 180) / 2 ** 31])
    }
    at += k.size
  }
  return out
}

/** Laat punten weg die de vorm nauwelijks veranderen. Voegt steeds het punt toe dat het meest afwijkt, tot 5 meter nauwkeurig of het maximum. */
export function simplify(points: Point[], max = 600): Point[] {
  if (points.length < 3) return points
  const east = 111_320 * Math.cos((points[0][0] * Math.PI) / 180), xy = points.map(([a, b]) => [b * east, a * 110_540])
  const part = (from: number, to: number) => {
    const [x, y] = xy[from], dx = xy[to][0] - x, dy = xy[to][1] - y, len = dx * dx + dy * dy
    let far = 5, at = -1
    for (let i = from + 1; i < to; i++) {
      const px = xy[i][0] - x, py = xy[i][1] - y, t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0, d = Math.hypot(px - t * dx, py - t * dy)
      if (d > far) { far = d; at = i }
    }
    return { from, to, far, at }
  }
  const keep = new Set([0, points.length - 1]), open = [part(0, points.length - 1)].filter((o) => o.at > 0)
  while (open.length && keep.size < max) {
    let top = 0
    for (let i = 1; i < open.length; i++) if (open[i].far > open[top].far) top = i
    const { from, to, at } = open.splice(top, 1)[0]
    keep.add(at); open.push(...[part(from, at), part(at, to)].filter((o) => o.at > 0))
  }
  return points.filter((_, i) => keep.has(i))
}

/** Compacte tekst voor een lijn (de bekende 'encoded polyline', vijf decimalen). */
export function encode(points: Point[]): string {
  let out = '', last = [0, 0]
  for (const p of points) {
    const now = p.map((n) => Math.round(n * 1e5))
    now.forEach((n, i) => {
      let d = n - last[i]; d = d < 0 ? -2 * d - 1 : 2 * d
      for (; d >= 32; d = Math.floor(d / 32)) out += String.fromCharCode((d % 32) + 95)
      out += String.fromCharCode(d + 63)
    })
    last = now
  }
  return out
}
export function decode(text: string): Point[] {
  const nums: number[] = []
  for (let i = 0; i < text.length;) {
    let d = 0, scale = 1, c: number
    do { c = text.charCodeAt(i++) - 63; d += (c % 32) * scale; scale *= 32 } while (c >= 32)
    nums.push(d % 2 ? -(d + 1) / 2 : d / 2)
  }
  const out: Point[] = []
  let lat = 0, lng = 0
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([(lat += nums[i]) / 1e5, (lng += nums[i + 1]) / 1e5])
  return out
}

/** Van bestand naar bewaarbare lijn; leeg als er geen route is. */
export async function routeOf(base64: string): Promise<string> {
  const fit = await unzipFit(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
  const points = fit ? fitPoints(fit) : []
  return points.length > 1 ? encode(simplify(points)) : ''
}

const TILE = 256
/** Zoomniveau en uitsnede waarin de hele route past, met de kaarttegels en de lijn in dezelfde maten. */
export function mapView(points: Point[], width: number, height: number, margin = 34) {
  const unit = points.map(([lat, lng]) => [(lng + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2])
  const xs = unit.map((p) => p[0]), ys = unit.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  let zoom = 16
  while (zoom > 1 && ((x1 - x0) * TILE * 2 ** zoom > width - 2 * margin || (y1 - y0) * TILE * 2 ** zoom > height - 2 * margin)) zoom--
  const n = 2 ** zoom, left = ((x0 + x1) / 2) * n * TILE - width / 2, top = ((y0 + y1) / 2) * n * TILE - height / 2
  const tiles: { x: number; y: number; left: number; top: number }[] = []
  for (let x = Math.floor(left / TILE); x * TILE < left + width; x++) for (let y = Math.max(0, Math.floor(top / TILE)); y < n && y * TILE < top + height; y++) tiles.push({ x: ((x % n) + n) % n, y, left: x * TILE - left, top: y * TILE - top })
  return { zoom, tiles, line: unit.map(([x, y]) => [x * n * TILE - left, y * n * TILE - top] as [number, number]) }
}
