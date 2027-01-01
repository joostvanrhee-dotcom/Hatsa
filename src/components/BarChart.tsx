import { useState } from 'react'

export type Bar = { key: string; value: number; label: string; when: string; tick?: string }
/** Balken met dezelfde opzet als de lijngrafiek: tik op een balk voor de waarde erboven. */
export function BarChart({ name, bars, from, to }: { name: string; bars: Bar[]; from?: string; to?: string }) {
  const [pick, setPick] = useState(''), shown = bars.find((b) => b.key === pick) ?? bars[bars.length - 1], top = Math.max(...bars.map((b) => b.value)) || 1
  return (
    <figure className="chart">
      <figcaption><strong>{shown.label}</strong><span>{shown.when}</span></figcaption>
      <div className="columns" role="group" aria-label={name}>{bars.map((b) => (
        <button key={b.key} aria-label={`${b.when}: ${b.label}`} aria-pressed={b === shown} onClick={() => setPick(b.key)}><i style={{ height: `${(b.value / top) * 110}px` }} />{b.tick && <small>{b.tick}</small>}</button>))}</div>
      {from && <div className="axis"><span>{from}</span><span>{to}</span></div>}
    </figure>
  )
}
