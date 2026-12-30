import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Segments } from '../components/Segments'
import { Back, Confirm, Screen } from '../components/ui'
import { imported, parse, plan, run, undo, type ImportFile, type PlannedSession } from '../lib/importer'
import { useStore } from '../lib/store'

const dateText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('nl-NL', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })

export function Import() {
  const { db, sync } = useStore()
  const [file, setFile] = useState<ImportFile | null>(null), [person, setPerson] = useState(''), [sessions, setSessions] = useState<PlannedSession[] | null>(null)
  const [checked, setChecked] = useState(new Set<string>()), [note, setNote] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false)
  const count = useLiveQuery(async () => (await imported(db)).length, [db]) ?? 0

  async function guard(work: () => Promise<void>) {
    setBusy(true); setNote('')
    try { await work() } catch (e) { setNote((e as Error).message) }
    setBusy(false)
  }
  const choose = (f: ImportFile, p: string) => guard(async () => { setPerson(p); setChecked(new Set()); setSessions(await plan(db, f, p)) })
  const open = (raw: File) => guard(async () => {
    const f = parse(await raw.text())
    // Eerst bijwerken, anders zie je niet wat er al staat
    await sync.run()
    if (sync.state !== 'idle') throw new Error('Importeren kan alleen met internet. Probeer het zo opnieuw.')
    setFile(f); setSessions(null); setPerson('')
  })
  const fresh = sessions?.filter((s) => s.state === 'nieuw' && s.lines.some((l) => !l.check || checked.has(l.key))) ?? []

  return (
    <Screen title="Importeren" right={<Back to="/profiel" />}>
      <section className="card"><p className="muted">Zet oude trainingen in je eigen account. Je ziet eerst wat er komt te staan.</p>
        <label className={`secondary button ${busy ? 'off' : ''}`}>{busy ? 'Even wachten' : 'Bestand kiezen'}
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void open(f) }} /></label>
        {file && <div><p className="muted">Wie ben jij in dit bestand?</p><Segments label="Wie ben jij" options={Object.keys(file.people)} value={person} onChange={(p) => void choose(file, p)} /></div>}
        {note && <p className="error" role="status">{note}</p>}</section>
      {sessions && <>
        <button className="primary" disabled={!fresh.length || busy} onClick={() => guard(async () => {
          const n = await run(db, `${file!.source}`, sessions, checked); setSessions(null); setFile(null); setNote(`${n} ${n === 1 ? 'training' : 'trainingen'} toegevoegd.`)
        })}>{fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'training' : 'trainingen'} toevoegen` : 'Alles staat er al in'}</button>
        {sessions.map((s) => <section key={s.id} className="card"><div><h2>{dateText(s.date)}</h2><p className="muted">{s.state === 'bestaat' ? 'Staat er al in, wordt overgeslagen' : s.title}</p></div>
          <ol className="plain">{s.lines.map((l) => <li key={l.key} className="import"><span className="grow">{l.exercise.name}<small>{l.text}</small>
            {l.check && s.state === 'nieuw' && <label className="check"><input type="checkbox" checked={checked.has(l.key)} onChange={(e) => {
              const n = new Set(checked); if (e.target.checked) n.add(l.key); else n.delete(l.key); setChecked(n)
            }} />Klopt dit? {l.check}</label>}</span></li>)}</ol>{s.notes && <p className="muted notes">{s.notes}</p>}</section>)}</>}
      {!sessions && count > 0 && <button className="text" onClick={() => setAsk(true)}>Import terugdraaien</button>}
      {ask && <Confirm title="Import terugdraaien?" text={`${count} geïmporteerde trainingen verdwijnen, ook als je ze daarna hebt gewijzigd. Zelf gelogde trainingen blijven staan.`}
        action="Terugdraaien" onNo={() => setAsk(false)} onYes={() => { setAsk(false); void guard(async () => { await undo(db); setNote('De import is teruggedraaid.') }) }} />}
    </Screen>
  )
}
