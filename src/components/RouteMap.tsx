import { useMemo } from 'react'
import { decode, mapView } from '../lib/route'

const W = 480, H = 280
const share = (n: number, of: number) => `${(n / of) * 100}%`

/** Kaartje met de route. Zonder internet blijft de lijn over. De kaartdienst krijgt alleen het gebied te zien, niet de route. */
export function RouteMap({ route, link = false }: { route: string; link?: boolean }) {
  const { zoom, tiles, line } = useMemo(() => mapView(decode(route), W, H), [route])
  const d = line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), first = line[0], last = line[line.length - 1]
  return (
    <div className="map">
      <div role="img" aria-label="Kaart van de route">
        {tiles.map((t) => <img key={`${t.left}|${t.top}`} src={`https://tile.openstreetmap.org/${zoom}/${t.x}/${t.y}.png`} alt="" loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
          onError={(e) => { e.currentTarget.hidden = true }} style={{ left: share(t.left, W), top: share(t.top, H), width: share(256.5, W), height: share(256.5, H) }} />)}
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><polyline className="casing" points={d} /><polyline points={d} />
          <circle className="start" cx={first[0]} cy={first[1]} r="6" /><circle cx={last[0]} cy={last[1]} r="6" /></svg>
      </div>
      {link ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> : <small>© OpenStreetMap</small>}
    </div>
  )
}
