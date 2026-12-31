import { useState, type PointerEvent } from 'react'
import { nl } from '../lib/progress'

export type Datum = { date: Date; value: number; label: string }
const W = 320, H = 150, L = 7, R = 7, T = 14, B = 8
const day = (d: Date) => d.toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })

/** Eén lijn, licht vlak eronder, een stip per training en een grotere op de laatste. De tijd loopt door tot vandaag. Raak de grafiek aan voor losse waarden. */
export function LineChart({ data, unit, name, hint }: { data: Datum[]; unit: string; name: string; hint?: string }) {
  const [active, setActive] = useState<number | null>(null)
  if (data.length === 0) return <p className="muted">Nog geen gegevens in deze periode.</p>
  const values = data.map((d) => d.value)
  const min = Math.min(...values), max = Math.max(...values)
  const pad = (max - min || max || 1) * 0.15, lo = min - pad, hi = max + pad
  const t0 = +data[0].date, now = new Date(), span = Math.max(+now, +data[data.length - 1].date) - t0
  const alone = data.length === 1 && day(data[0].date) === day(now)
  const x = (d: Datum) => (alone ? W / 2 : L + ((+d.date - t0) / (span || 1)) * (W - L - R))
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(d.value).toFixed(1)}`).join('')
  const close = data.some((d, k) => k > 0 && x(d) - x(data[k - 1]) < 7)
  const i = active === null || active >= data.length ? data.length - 1 : active
  const shown = data[i]

  function track(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setActive(data.reduce((best, d, k) => (Math.abs(x(d) - px) < Math.abs(x(data[best]) - px) ? k : best), 0))
  }

  return (
    <figure className="chart">
      <figcaption><strong>{shown.label}</strong><span>{day(shown.date)}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${name}: van ${nl(values[0])} naar ${nl(values[values.length - 1])} ${unit}`}
        onPointerDown={track} onPointerMove={track} onPointerLeave={() => setActive(null)} onPointerCancel={() => setActive(null)}>
        {data.length > 1 && <>
          <path className="area" d={`${line}L${x(data[data.length - 1])} ${H}L${x(data[0])} ${H}Z`} />
          <path className="line" d={line} />
        </>}
        {active !== null && <line className="cross" x1={x(shown)} x2={x(shown)} y1={T} y2={H} />}
        {data.map((d, k) => k !== i && <circle key={k} className={close ? 'small' : ''} cx={x(d)} cy={y(d.value)} r={close ? 2.5 : 3.5} />)}
        <circle cx={x(shown)} cy={y(shown.value)} r="5" />
      </svg>
      {!alone && <div className="axis"><span>{day(data[0].date)}</span>{hint && data.length > 1 && <span>{hint}</span>}<span>vandaag</span></div>}
    </figure>
  )
}
