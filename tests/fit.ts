import { deflateRawSync } from 'node:zlib'

/** Klein maar geldig FIT-bestand: definitie, punten met en zonder gps, en een blok met extra ontwikkelaarsvelden. */
export function fitFile(points: [number, number][], big = false): Buffer {
  const semi = (d: number) => Math.round((d * 2 ** 31) / 180), i32 = (n: number) => { const b = Buffer.alloc(4); if (big) b.writeInt32BE(n); else b.writeInt32LE(n); return b }, u16 = (n: number) => { const b = Buffer.alloc(2); if (big) b.writeUInt16BE(n); else b.writeUInt16LE(n); return b }
  const body = Buffer.concat([
    Buffer.from([0x40, 0, +big]), u16(0), Buffer.from([1, 0, 1, 0]), Buffer.from([0x00, 4]),
    Buffer.from([0x61, 0, +big]), u16(20), Buffer.from([4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 3, 1, 2, 1, 0, 2, 0]),
    ...[null, ...points].map((p, i) => Buffer.concat([Buffer.from([i === 2 ? 0xa3 : 0x01]), i32(1000 + i), i32(p ? semi(p[0]) : 0x7fffffff), i32(p ? semi(p[1]) : 0x7fffffff), Buffer.from([150, 9, 9])])),
  ])
  const head = Buffer.alloc(14); head[0] = 14; head[1] = 0x20; head.writeUInt32LE(body.length, 4); head.write('.FIT', 8, 'ascii')
  return Buffer.concat([head, body, Buffer.alloc(2)])
}
export function zipFile(name: string, data: Buffer, packed = true): Buffer {
  const body = packed ? deflateRawSync(data) : data, n = Buffer.from(name), local = Buffer.alloc(30), dir = Buffer.alloc(46), end = Buffer.alloc(22)
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(packed ? 8 : 0, 8); local.writeUInt16LE(n.length, 26)
  dir.writeUInt32LE(0x02014b50); dir.writeUInt16LE(packed ? 8 : 0, 10); dir.writeUInt32LE(body.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(n.length, 28)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(30 + n.length + body.length, 16)
  return Buffer.concat([local, n, body, dir, n, end])
}
/** Rondje door een park, om mee te testen. */
export const ROUND: [number, number][] = Array.from({ length: 90 }, (_, i) => { const a = (i / 89) * 2 * Math.PI; return [52.358 + 0.0035 * Math.sin(a) + 0.0008 * Math.sin(3 * a), 4.868 + 0.011 * Math.cos(a)] })

/** Hardloopronde met een meting per 5 seconden; na `pauseAfter` seconden 60 seconden pauze. */
export function runFile(paces: number[], pauseAfter = 400): Buffer {
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }, i32 = (n: number) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b }, total = paces.reduce((a, b) => a + b, 0), rows: Buffer[] = []
  const event = (at: number, type: number) => rows.push(Buffer.concat([Buffer.from([1]), u32(at), Buffer.from([0, type])]))
  event(1000, 0)
  for (let t = 0, wait = 0; t <= total; t += 5) {
    if (t > pauseAfter && !wait) { event(1000 + t - 5, 4); wait = 60; event(1000 + t - 5 + wait, 0) }
    let rest = t, d = 0; for (const p of paces) { d += Math.min(1, rest / p) * 1000; rest -= Math.min(rest, p) }
    const [lat, lng] = ROUND[Math.floor((t / total) * 89)]
    rows.push(Buffer.concat([Buffer.from([0]), u32(1000 + t + wait), i32(Math.round((lat * 2 ** 31) / 180)), i32(Math.round((lng * 2 ** 31) / 180)), u32(Math.round(d * 100)), Buffer.from([140 + Math.floor(d / 1000.001) * 5])]))
  }
  const body = Buffer.concat([Buffer.from([0x40, 0, 0, 20, 0, 5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 5, 4, 0x86, 3, 1, 2]), Buffer.from([0x41, 0, 0, 21, 0, 3, 253, 4, 0x86, 0, 1, 0, 1, 1, 0]), ...rows])
  const head = Buffer.alloc(14); head[0] = 14; head[1] = 0x20; head.writeUInt32LE(body.length, 4); head.write('.FIT', 8, 'ascii')
  return Buffer.concat([head, body, Buffer.alloc(2)])
}
