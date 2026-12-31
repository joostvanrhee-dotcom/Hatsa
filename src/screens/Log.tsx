import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ExercisePicker } from '../components/ExercisePicker'
import { Field } from '../components/Field'
import { PhotoCard } from '../components/Photos'
import { Back, Confirm, Screen } from '../components/ui'
import { nl } from '../lib/progress'
import { Switch } from '../components/Segments'
import { marked, markedThen, setMark, tracking } from '../lib/period'
import { useNames, useStore } from '../lib/store'
import {
  addExercise, complete, discard, fieldsFor, finish, incline, isCardio, load, moveExercise, previousSets, remove, saveSet, setText, setWord,
  setsOf, suggest, twin, valuesOf, type FullExercise, type FullWorkout,
} from '../lib/training'
import type { SetValues, WorkoutSet } from '../lib/types'

const DEFAULT_SETS = 3
/** Hoeveel sets er klaarstaan: zoveel als vorige keer. Bij een afgeronde training alleen wat er is. */
const planned = (item: FullExercise, before: WorkoutSet[], ended: boolean) =>
  ended || item.skipped ? 0 : before.length || (isCardio(item.exercise.kind) ? 1 : DEFAULT_SETS)

type Data = { workouts: FullWorkout[]; previous: Map<string, WorkoutSet[]>; ticked: Set<string>; period: { on: boolean; then: Set<string> } | null }
/** Afgevinkte oefeningen van de lopende training. Alleen op deze telefoon; na het afronden niet meer nodig. */
const tickKey = (id: string) => `klaar-${id}`

export function Log() {
  const { id = '' } = useParams(), { db } = useStore(), go = useNavigate(), name = useNames()
  const [who, setWho] = useState(db.userId), [at, setAt] = useState<number | { id: string; position: number } | null>(null)
  const [picking, setPicking] = useState<'add' | 'swap' | null>(null), [ask, setAsk] = useState<'finish' | 'discard' | 'drop' | null>(null)

  const atNow = useRef(at)
  useEffect(() => { atNow.current = at }, [at])

  const data = useLiveQuery(async (): Promise<Data | null> => {
    const first = await db.workouts.get(id)
    if (!first || first.deleted_at) return null
    const rows = first.joint_id ? await db.workouts.where('joint_id').equals(first.joint_id).filter((w) => !w.deleted_at).toArray() : [first]
    // Alleen eigen trainingen en die van een gezamenlijke sessie zijn te wijzigen
    if (!first.joint_id && first.user_id !== db.userId) return null
    const workouts = (await load(db, rows)).sort((a, b) => Number(b.user_id === db.userId) - Number(a.user_id === db.userId))
    const previous = new Map(await Promise.all(workouts.flatMap((w) => w.items.map(async (i) => [i.id, await previousSets(db, w, i.exercise_id)] as const))))
    const ids = workouts.flatMap((w) => w.items.map((i) => i.id)), ticks = await db.meta.bulkGet(ids.map(tickKey))
    // Ongesteld: alleen bij jezelf, en alleen als je het bijhoudt
    const own = workouts.find((w) => w.user_id === db.userId), track = own && (await tracking(db)), then = new Set<string>()
    if (own && track) for (const i of own.items) if (await markedThen(db, previous.get(i.id) ?? [])) then.add(i.id)
    return { workouts, previous, ticked: new Set(ids.filter((_, n) => ticks[n])), period: own && track ? { on: await marked(db, own.id), then } : null }
  }, [db, id])

  if (data === undefined) return null
  if (data === null) return <Screen title="Niet gevonden" right={<Back to="/" />}><p className="muted">Deze training bestaat niet meer.</p></Screen>

  const { workouts, previous, ticked, period } = data
  const mine = workouts.find((w) => w.user_id === who) ?? workouts[0], other = workouts.find((w) => w !== mine)
  const ended = mine.ended_at !== null
  const done = (i: FullExercise) => !ended && i.sets.length > 0 && ticked.has(i.id)
  const todo = (i: FullExercise) => !ended && !done(i) && !(i.skipped && !i.sets.length)
  const state = (i: FullExercise) => (ended || !i.sets.length ? '' : done(i) ? 'finished' : 'busy')
  const left = (i: FullExercise) => done(i) ? 0 : planned(i, previous.get(i.id) ?? [], ended) - i.sets.length
  // Na verplaatsen telt eerst de oefening zelf: de nieuwe plek staat nog niet meteen in de gegevens
  const place = typeof at === 'object' ? at?.position : at
  const item = (typeof at === 'object' && at && mine.items.find((i) => i.id === at.id)) || (mine.items.find((i) => i.position === place) ?? (ended ? mine.items[0] : mine.items.find(todo) ?? mine.items[mine.items.length - 1]))
  const rest = mine.items.filter((i) => i !== item)
  const following = item && (mine.items.find((i) => i.position > item.position && todo(i)) ?? mine.items.find((i) => i !== item && todo(i)))
  const open = (i: FullExercise) => { setAt(i.position); setWho(db.userId); window.scrollTo(0, 0) }

  /** Na een set is de ander aan de beurt, zolang die hier nog sets te gaan heeft. */
  const saved = (isNew: boolean) => {
    // Intussen al een andere oefening geopend? Dan daar blijven.
    if (!item || atNow.current !== at) return
    setAt(item.position)
    const t = twin(item, other)
    if (isNew && t && other && left(t) > 0) setWho(other.user_id)
  }
  /** Afvinken: samen is eerst de ander nog aan de beurt als die hier ook bezig is, anders door naar de volgende. */
  async function tick() {
    if (!item) return
    await db.meta.put({ key: tickKey(item.id), value: '1' })
    const t = twin(item, other)
    setAt(item.position)
    if (t && other && t.sets.length && !(await db.meta.get(tickKey(t.id)))) setWho(other.user_id)
    else if (following) open(following)
  }
  const wrapUp = () => (workouts.some((w) => w.items.some(todo)) ? setAsk('finish') : void complete_())
  async function complete_() {
    if (!workouts.some((w) => setsOf(w).length)) return setAsk('discard')
    if (!ended) { await finish(db, workouts); await db.meta.where('key').startsWith('klaar-').delete() }
    go(ended ? `/sessie/${mine.id}` : `/klaar/${mine.id}`, { replace: true })
  }

  if (picking) return <ExercisePicker title={picking === 'swap' ? 'Wisselen voor' : 'Oefening toevoegen'} onClose={() => setPicking(null)}
    onPick={async (exerciseId) => {
      if (picking === 'add') setAt(await addExercise(db, workouts, exerciseId))
      else if (item) for (const i of [item, twin(item, other)]) if (i && !i.sets.length) await db.change('workout_exercises', i.id, { exercise_id: exerciseId })
      setPicking(null)
    }} />

  return (
    <Screen title={mine.title || 'Training'} right={<button className="text" onClick={wrapUp}>{ended ? 'Klaar' : 'Afronden'}</button>}>
      {workouts.length > 1 && <Switch label="Wie" options={workouts.map((w) => [w.user_id, name(w.user_id)] as const)} value={mine.user_id} onChange={(id) => { if (item) setAt(item.position); setWho(id) }} />}

      {item ? <ExerciseCard key={item.id} item={item} before={previous.get(item.id) ?? []} count={done(item) ? 0 : planned(item, previous.get(item.id) ?? [], ended)} onSaved={saved}
        periodThen={!!period?.then.has(item.id)} state={state(item)} onTick={ended ? null : tick} onUntick={() => db.meta.delete(tickKey(item.id))}
        next={following ? { label: `Verder met ${following.exercise.name}`, go: () => open(following) } : ended ? null : { label: 'Training afronden', go: wrapUp }}
        menu={{
          up: mine.items.indexOf(item) > 0 ? () => { setAt({ id: item.id, position: mine.items[mine.items.indexOf(item) - 1].position }); void moveExercise(db, workouts, item, -1) } : null,
          down: mine.items.indexOf(item) < mine.items.length - 1 ? () => { setAt({ id: item.id, position: mine.items[mine.items.indexOf(item) + 1].position }); void moveExercise(db, workouts, item, 1) } : null,
          swap: item.sets.length || twin(item, other)?.sets.length ? null : () => setPicking('swap'),
          skip: ended ? null : async () => {
            for (const i of [item, twin(item, other)]) if (i) await db.change('workout_exercises', i.id, { skipped: !item.skipped })
            if (!item.skipped && following) open(following)
          },
          kind: isCardio(item.exercise.kind) ? null : () => go(`/oefening/${item.exercise_id}`),
          drop: () => setAsk('drop'),
        }} /> : <section className="card empty"><h2>Lege training</h2><p>Voeg je eerste oefening toe.</p></section>}

      {rest.length > 0 && <section className="card list">{rest.map((i) => (
        <button key={i.id} className={`row ${state(i)}`} onClick={() => open(i)}><span className="grow">{i.exercise.name}</span>
          <small>{i.skipped && !i.sets.length ? 'Overgeslagen' : ended ? `${i.sets.length} sets` : done(i) ? 'Klaar' : i.sets.length ? `Bezig, ${i.sets.length} van ${Math.max(i.sets.length, planned(i, previous.get(i.id) ?? [], ended))}` : `${i.sets.length} van ${planned(i, previous.get(i.id) ?? [], ended)}`}</small></button>))}</section>}
      <button className="secondary" onClick={() => setPicking('add')}>Oefening toevoegen</button>
      {period && mine.user_id === db.userId && <label className="card switch"><span className="grow">Ongesteld<small>Alleen jij ziet dit</small></span>
        <input type="checkbox" role="switch" checked={period.on} onChange={(e) => void setMark(db, mine.id, e.target.checked)} /></label>}
      <PhotoCard workoutId={(workouts.find((w) => w.user_id === db.userId) ?? mine).id} edit />
      {ended ? <Details key={mine.id} w={mine} /> : <button className="text" onClick={() => setAsk('discard')}>Training weggooien</button>}

      {ask === 'finish' && <Confirm title="Training afronden?" text="Nog niet alles is afgevinkt. Wat je hebt gelogd, blijft bewaard." action="Afronden" onNo={() => setAsk(null)} onYes={complete_} />}
      {ask === 'discard' && <Confirm title="Training weggooien?" text={workouts.length > 1 && other && setsOf(workouts.find((w) => w.user_id !== db.userId)!).length
        ? `Jouw sets verdwijnen. De training van ${name(workouts.find((w) => w.user_id !== db.userId)!.user_id)} blijft bewaard.` : 'Deze training verdwijnt.'}
        action="Weggooien" onNo={() => setAsk(null)} onYes={async () => { await discard(db, workouts); go('/', { replace: true }) }} />}
      {ask === 'drop' && item && <Confirm title={`${item.exercise.name} weghalen?`} text={item.sets.length ? 'De gelogde sets van deze oefening verdwijnen ook.' : 'Alleen uit deze training.'}
        action="Weghalen" onNo={() => setAsk(null)} onYes={async () => {
          const t = twin(item, other); await remove(db, 'workout_exercises', item.id)
          if (t && !t.sets.length) await remove(db, 'workout_exercises', t.id)
          setAsk(null); setAt(null)
        }} />}
    </Screen>
  )
}

type Menu = Record<'up' | 'down' | 'swap' | 'skip' | 'kind' | 'drop', (() => void) | null>
function ExerciseCard({ item, periodThen, before, count, next, menu, state, onSaved, onTick, onUntick }: {
  item: FullExercise; periodThen: boolean; before: WorkoutSet[]; count: number; next: { label: string; go: () => void } | null; menu: Menu; onSaved: (isNew: boolean) => void
  state: string; onTick: (() => void) | null; onUntick: () => Promise<void>
}) {
  const { db } = useStore(), name = useNames(), { exercise: e, sets } = item, word = setWord(e.kind)
  const [editing, setEditing] = useState<string | null>(null), [extra, setExtra] = useState(false), [draft, setDraft] = useState<SetValues | null>(null)
  const lock = useRef(false), [drawn, setDrawn] = useState<number | null>(null) // het vinkje dat zichzelf tekent
  const adding = editing === null && (sets.length < count || extra), edited = sets.find((s) => s.id === editing)
  const values = draft ?? (edited ? valuesOf(edited) : suggest(e.kind, sets.length, sets, before))
  const fields = fieldsFor(e), ready = complete(e, values)
  useEffect(() => { setDraft(null) }, [sets.length, editing])

  async function save() {
    // Dubbeltikken mag geen tweede set opleveren
    if (lock.current || !ready) return
    lock.current = true; setTimeout(() => { lock.current = false }, 500)
    setDrawn(edited ? sets.indexOf(edited) : sets.length)
    await saveSet(db, item, values, edited?.id)
    setEditing(null); setExtra(false); setDraft(null); onSaved(!edited)
  }
  // Na het opslaan verspringen de knoppen; een snelle tik mag dan niet op de verkeerde knop belanden
  const calm = (fn: () => void) => () => { if (!lock.current) fn() }
  const form = (
    <li key="form" className={`active n${fields.length}`}>
      {fields.map((f) => <Field key={f.key} def={f} value={values[f.key]} onChange={(n) => setDraft({ ...values, [f.key]: n })} />)}
      {e.kind === 'incline_walk' && ready && <p className="muted wide">{nl(incline(values).distance / 1000, 2)} km, {nl(incline(values).climb, 0)} hoogtemeters</p>}
    </li>
  )
  const upcoming = adding ? Array.from({ length: Math.max(0, count - sets.length - 1) }, (_, k) => sets.length + 1 + k) : []
  return (
    <section className={`card ${state}`}>
      <div><h2>{e.name}</h2>{state && <p className="state">{state === 'finished' ? 'Klaar' : 'Bezig, nog niet afgevinkt'}</p>}
        <p className="muted">{item.skipped ? 'Overgeslagen' : before.length ? `Vorige keer ${before.map((s) => setText(e.kind, s)).join(', ')}` : 'Eerste keer'}
          {e.per_dumbbell && '. Gewicht per dumbbell'}</p>
        {periodThen && <p className="then">Toen was je ongesteld</p>}</div>
      <ol className="sets">
        {sets.map((s, i) => s.id === editing ? form : (
          <li key={s.id}><button className="set done" onClick={() => setEditing(s.id)} aria-label={`${word} ${i + 1}, ${setText(e.kind, s)}, gelogd, tik om te wijzigen`}>
            <span>{i + 1}</span><span className="grow">{setText(e.kind, s)}{s.entered_by !== db.userId && <small>Ingevoerd door {name(s.entered_by)}</small>}</span>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path className={i === drawn ? 'draw' : ''} pathLength={1} d="M4 10.5l4 4 8-9" /></svg></button></li>))}
        {adding && form}
        {upcoming.map((i) => <li key={i} className="set"><span>{i + 1}</span><span className="grow">{ready && setText(e.kind, suggest(e.kind, i, [...sets, ...Array(i - sets.length).fill(values)], before))}</span></li>)}
      </ol>
      {edited ? <><button className="primary" disabled={!ready} onClick={save}>{word} opslaan</button>
        <div className="pair"><button className="secondary" onClick={() => setEditing(null)}>Annuleren</button>
          <button className="secondary" onClick={() => { setDrawn(null); void remove(db, 'workout_sets', edited.id); setEditing(null) }}>{word} verwijderen</button></div></>
        : adding ? <><button className="primary" disabled={!ready} onClick={save}>{word} {sets.length + 1} opslaan</button>
          {onTick && sets.length > 0 && <button className="secondary" onClick={calm(onTick)}>Oefening afvinken</button>}</>
        : <>{onTick && state === 'busy' ? <button className="primary" onClick={calm(onTick)}>Oefening afvinken</button> : next && <button className="primary" onClick={calm(next.go)}>{next.label}</button>}
          <button className="secondary" onClick={calm(() => { void onUntick(); setExtra(true) })}>{sets.length ? `Extra ${word.toLowerCase()}` : `${word} toevoegen`}</button></>}
      <details className="more"><summary>Oefening aanpassen</summary><div className="pair">
        {menu.up && <button className="secondary" onClick={menu.up}>Omhoog</button>}{menu.down && <button className="secondary" onClick={menu.down}>Omlaag</button>}
        {menu.swap && <button className="secondary" onClick={menu.swap}>Wisselen</button>}
        {menu.skip && <button className="secondary" onClick={menu.skip}>{item.skipped ? 'Toch doen' : 'Overslaan'}</button>}
        {menu.kind && <button className="secondary" onClick={menu.kind}>Anders loggen</button>}
        <button className="secondary" onClick={menu.drop!}>Weghalen</button></div></details>
    </section>
  )
}

const localInput = (iso: string) => { const d = new Date(iso); return new Date(+d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
function Details({ w }: { w: FullWorkout }) {
  const { db } = useStore()
  const [title, setTitle] = useState(w.title), [notes, setNotes] = useState(w.notes), [start, setStart] = useState(localInput(w.started_at))
  const [minutes, setMinutes] = useState(String(Math.max(1, Math.round((Date.parse(w.ended_at!) - Date.parse(w.started_at)) / 60_000))))
  const saveTimes = (s: string, m: string) => {
    const from = new Date(s), n = Number(m)
    if (!Number.isNaN(+from) && +from <= Date.now() && n > 0 && n <= 1440) void db.change('workouts', w.id, { started_at: from.toISOString(), ended_at: new Date(+from + n * 60_000).toISOString() })
  }
  return (
    <section className="card">
      <label>Naam<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() !== w.title && void db.change('workouts', w.id, { title: title.trim() })} /></label>
      <label>Begonnen<input type="datetime-local" value={start} max={localInput(new Date().toISOString())} onChange={(e) => { setStart(e.target.value); saveTimes(e.target.value, minutes) }} /></label>
      <label>Duur in minuten<input inputMode="numeric" value={minutes} onChange={(e) => { setMinutes(e.target.value.replace(/\D/g, '')); saveTimes(start, e.target.value) }} /></label>
      <label>Notitie<textarea rows={3} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== w.notes && void db.change('workouts', w.id, { notes })} /></label>
    </section>
  )
}
