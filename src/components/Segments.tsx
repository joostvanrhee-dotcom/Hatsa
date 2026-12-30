export function Segments<T extends string>({ label, options, value, onChange }:
  { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map((o) => <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>{o}</button>)}
    </div>
  )
}
