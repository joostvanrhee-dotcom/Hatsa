import { useState } from 'react'
import { nl } from '../lib/progress'
import type { FieldDef } from '../lib/training'

/** Getal met grote − en +. Tik op het getal om te typen; komma en punt werken allebei. */
export function Field({ def, value, onChange }: { def: FieldDef; value: number | null; onChange: (n: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const factor = def.factor ?? 1, shown = value === null ? null : value / factor
  const text = shown === null ? '' : nl(shown, def.decimals).replaceAll('.', '')
  const set = (n: number) => {
    const p = 10 ** def.decimals
    onChange(Math.round((Math.round(Math.min(def.max, Math.max(0, n)) * p) / p) * factor * 100) / 100)
  }
  return (
    <div className="field">
      <button type="button" aria-label={`${def.label} minder`} onClick={() => { setDraft(null); set((shown ?? 0) - def.step) }}>−</button>
      <label><input aria-label={def.label} inputMode={def.decimals ? 'decimal' : 'numeric'} value={draft ?? text} placeholder="0" autoComplete="off"
        onFocus={(e) => { setDraft(text); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d.,]/g, ''); setDraft(raw)
          if (!raw) return onChange(null)
          const n = Number(raw.replace(',', '.')); if (Number.isFinite(n)) set(n)
        }} />{def.label}</label>
      <button type="button" aria-label={`${def.label} meer`} onClick={() => { setDraft(null); set((shown ?? 0) + def.step) }}>+</button>
    </div>
  )
}
