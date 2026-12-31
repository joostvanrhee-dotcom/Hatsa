import { useLayoutEffect, useRef, useState } from 'react'

/** Schakelaar met een wit vlak dat naar de gekozen knop glijdt. Knoppen mogen verschillend breed zijn, dus het vlak wordt opgemeten. */
export function Switch({ label, options, value, onChange }: { label: string; options: readonly (readonly [id: string, text: string])[]; value: string; onChange: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null), [at, setAt] = useState<{ x: number; width: number } | null>(null)
  const texts = options.map(([, text]) => text).join('|')
  useLayoutEffect(() => {
    const measure = () => {
      const on = ref.current?.querySelector<HTMLElement>('[aria-pressed=true]')
      setAt((old) => (!on ? null : old?.x === on.offsetLeft && old.width === on.offsetWidth ? old : { x: on.offsetLeft, width: on.offsetWidth }))
    }
    measure()
    const watch = new ResizeObserver(measure)
    ref.current?.querySelectorAll('button').forEach((b) => watch.observe(b))
    return () => watch.disconnect()
  }, [value, texts])
  return (
    <div className="segments" role="group" aria-label={label} ref={ref}>
      {at && <i style={{ width: at.width, transform: `translateX(${at.x}px)` }} />}
      {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
    </div>
  )
}

export const Segments = <T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) =>
  <Switch label={label} options={options.map((o) => [o, o] as const)} value={value} onChange={(v) => onChange(v as T)} />
