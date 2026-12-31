import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { addComment, commentsOn, markSeen, MAX, READY, removeComment, type Target } from '../lib/comments'
import { dayText, timeText } from '../lib/dates'
import { useNames, useStore } from '../lib/store'
import { Avatar } from './Avatar'
import { Confirm } from './ui'

const useComments = (target: Target) => {
  const { db } = useStore(), key = JSON.stringify(target)
  return useLiveQuery(async () => ({ ready: !!(await db.meta.get(READY)), list: await commentsOn(db, target) }), [db, key])
}

/** Reacties onder een training of activiteit. Openen telt als gelezen. */
export function Comments({ target }: { target: Target }) {
  const { db } = useStore(), name = useNames(), data = useComments(target), [params] = useSearchParams()
  const [text, setText] = useState(''), [drop, setDrop] = useState<string | null>(null), box = useRef<HTMLElement>(null), jump = useRef(params.has('reacties'))
  const list = data?.list, ids = list?.map((c) => c.id).join()
  useEffect(() => { if (list?.length) void markSeen(db, list) }, [db, ids])
  useEffect(() => { if (data?.ready && jump.current) { jump.current = false; box.current?.scrollIntoView({ block: 'center' }) } }, [data?.ready])
  if (!data?.ready) return null
  return (
    <section className="card" aria-label="Reacties" ref={box}>
      <h2>Reacties</h2>
      {data.list.length > 0 && <ul className="comments">{data.list.map((c) => (
        <li key={c.id}><Avatar id={c.user_id} /><div><p><b>{name(c.user_id)}</b> <small>{dayText(c.written_at)}, {timeText(c.written_at)}{c._dirty ? ', wordt verstuurd' : ''}</small></p><p className="notes">{c.body}</p>
          {c.user_id === db.userId && <button className="text" onClick={() => setDrop(c.id)}>Verwijderen</button>}</div></li>))}</ul>}
      <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; void addComment(db, target, text); setText('') }}>
        <textarea rows={2} maxLength={MAX} aria-label="Je reactie" placeholder="Schrijf een reactie" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="secondary" disabled={!text.trim()}>Plaatsen</button>
      </form>
      {drop && <Confirm title="Reactie verwijderen?" text="Hij verdwijnt bij jullie allebei." action="Verwijderen" onNo={() => setDrop(null)} onYes={() => { void removeComment(db, drop); setDrop(null) }} />}
    </section>
  )
}

/** Regel onder een kaart in de feed. De kaart zelf is al een link; deze springt meteen naar de reacties. */
export function CommentLine({ target, to }: { target: Target; to: string }) {
  const data = useComments(target), go = useNavigate()
  if (!data?.ready) return null
  const n = data.list.length
  return <span className="reply" onClick={(e) => { e.preventDefault(); go(`${to}?reacties=1`) }}>{n ? `${n} ${n === 1 ? 'reactie' : 'reacties'}` : 'Reageren'}</span>
}
