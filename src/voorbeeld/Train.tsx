import { useState } from 'react'
import { Segments } from '../components/Segments'
import { Screen } from '../components/ui'
import { nl } from '../lib/progress'
import { legday, partner, people, type Who } from './data'

type SetRow = { kg: number; reps: number; done: boolean }
type Log = Record<Who, SetRow[][]>
const fresh = (): Log => Object.fromEntries(people.map((w) =>
  [w, legday.map((e) => Array.from({ length: e.sets }, () => ({ kg: e.kg[w], reps: e.reps, done: false })))])) as Log

function Field({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="field">
      <button type="button" aria-label={`${label} minder`} onClick={() => onChange(Math.max(0, value - step))}>−</button>
      <label><input aria-label={label} inputMode={step % 1 ? 'decimal' : 'numeric'} value={draft ?? nl(value, 2)}
        onFocus={(e) => { setDraft(nl(value, 2)); const el = e.currentTarget; requestAnimationFrame(() => el.select()) }}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = Number(e.target.value.replace(',', '.'))
          if (e.target.value.trim() && Number.isFinite(n) && n >= 0) onChange(n)
        }} />{label}</label>
      <button type="button" aria-label={`${label} meer`} onClick={() => onChange(value + step)}>+</button>
    </div>
  )
}

export function Train() {
  const [stage, setStage] = useState<'start' | 'log' | 'klaar'>('start')
  const [together, setTogether] = useState(false)
  const [who, setWho] = useState<Who>('Joost')
  const [current, setCurrent] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [log, setLog] = useState(fresh)

  if (stage === 'start') return (
    <Screen title="Trainen">
      <label className="card switch"><span className="grow">Samen met {partner}<small>Om en om loggen op deze telefoon</small></span>
        <input type="checkbox" role="switch" checked={together} onChange={(e) => setTogether(e.target.checked)} /></label>
      <section className="card list">
        {['Legday', 'Upper body', 'Full body', 'Core', 'Stairmaster', 'Incline walking'].map((t, i) => (
          <button key={t} className="row" onClick={() => setStage('log')} disabled={i > 0}>
            <span className="grow">{t}<small>{i === 0 ? '7 oefeningen, gisteren gedaan' : 'Werkt niet in dit voorbeeld'}</small></span></button>
        ))}
      </section>
      <button className="secondary" disabled>Lege training</button>
    </Screen>
  )

  const active = together ? [...people] : (['Joost'] as Who[])
  if (stage === 'klaar') return (
    <Screen title="Legday klaar">
      {active.map((w) => {
        const done = log[w].flat().filter((s) => s.done)
        return <section key={w} className="card"><h2>{w}</h2><dl className="totals">
          <div><dt>Duur</dt><dd>1:08</dd></div><div><dt>Sets</dt><dd>{done.length}</dd></div>
          <div><dt>Volume</dt><dd>{nl(done.reduce((t, s) => t + s.kg * s.reps, 0), 0)} kg</dd></div></dl></section>
      })}
      <button className="primary" onClick={() => { setLog(fresh()); setCurrent(0); setWho('Joost'); setStage('start') }}>Sluiten</button>
    </Screen>
  )

  const exercise = legday[current], sets = log[who][current]
  const next = sets.findIndex((s) => !s.done), at = editing ?? next
  const change = (w: Who, row: number, part: Partial<SetRow>) => setLog((l) => ({
    ...l, [w]: l[w].map((e, i) => (i !== current ? e : e.map((s, k) => (k === row ? { ...s, ...part } : s)))),
  }))
  // Een aangepast gewicht geldt ook voor de sets die nog komen.
  const edit = (part: Partial<SetRow>) => setLog((l) => ({
    ...l, [who]: l[who].map((e, i) => (i !== current ? e : e.map((s, k) => (k === at || (editing === null && !s.done) ? { ...s, ...part } : s)))),
  }))
  function save() {
    change(who, at, { done: true })
    if (editing !== null) return setEditing(null)
    const other: Who = who === 'Joost' ? partner : 'Joost'
    if (together && log[other][current].some((s) => !s.done)) setWho(other)
  }
  const finished = active.every((w) => log[w][current].every((s) => s.done))
  const open = (i: number) => { setCurrent(i); setEditing(null); setWho('Joost') }

  return (
    <Screen title="Legday" right={<button className="text" onClick={() => setStage('klaar')}>Afronden</button>}>
      {together && <Segments label="Wie" options={people} value={who} onChange={(w) => { setWho(w); setEditing(null) }} />}
      <section className="card">
        <div><h2>{exercise.name}</h2>
          <p className="muted">Vorige keer {nl(exercise.kg[who])} kg, {exercise.sets} x {exercise.reps}</p></div>
        <ol className="sets">
          {sets.map((s, i) => i === at ? (
            <li key={i} className="active">
              <Field label="kg" value={s.kg} step={exercise.step} onChange={(kg) => edit({ kg })} />
              <Field label="reps" value={s.reps} step={1} onChange={(reps) => edit({ reps })} />
            </li>
          ) : (
            <li key={i}><button className={s.done ? 'set done' : 'set'} disabled={!s.done} onClick={() => setEditing(i)}
              aria-label={`Set ${i + 1}, ${nl(s.kg)} kg x ${s.reps}${s.done ? ', gelogd, tik om te wijzigen' : ''}`}>
              <span>{i + 1}</span><span className="grow">{nl(s.kg)} kg x {s.reps}</span>
              {s.done && <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>}</button></li>
          ))}
        </ol>
        {at >= 0 ? <button className="primary" onClick={save}>Set {at + 1} opslaan</button>
          : finished && current < legday.length - 1 ? <button className="primary" onClick={() => open(current + 1)}>Verder met {legday[current + 1].name}</button>
          : finished ? <button className="primary" onClick={() => setStage('klaar')}>Training afronden</button> : null}
      </section>
      <section className="card list">
        {legday.map((e, i) => i !== current && (
          <button key={e.name} className="row" onClick={() => open(i)}><span className="grow">{e.name}</span>
            <small>{log[who][i].filter((s) => s.done).length} van {e.sets}</small></button>
        ))}
      </section>
    </Screen>
  )
}
