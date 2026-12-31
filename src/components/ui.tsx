import { useLiveQuery } from 'dexie-react-hooks'
import { Children, useEffect, useRef, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { goingBack } from '../lib/motion'
import { notices } from '../lib/recap'
import { useStore } from '../lib/store'

const icons = {
  feed: <path d="M4 6h16M4 12h16M4 18h10" />,
  train: <path d="M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11" />,
  stats: <path d="M4 17l5-5 4 3 7-8" />,
  bell: <path d="M6 17V11a6 6 0 0 1 12 0v6M4 17h16M10.5 20.5h3" />,
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.4-5.5 7-5.5s6.2 1.9 7 5.5" /></>,
}

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
  )
}

// Schermen die bij een tab horen, zodat je ook daar ziet waar je bent
const BELONGS: Record<string, string[]> = {
  '/': ['sessie', 'activiteit'], '/trainen': ['training', 'klaar', 'sjabloon', 'oefeningen', 'oefening'], '/stats': [], '/meldingen': ['maand'], '/profiel': ['garmin', 'importeren'],
}

export function TabBar() {
  const { db } = useStore(), fresh = useLiveQuery(async () => (await notices(db)).some((n) => n.unread), [db])
  const here = useLocation().pathname.split('/')[1]
  const tabs = [['/', 'feed', 'Feed'], ['/trainen', 'train', 'Trainen'], ['/stats', 'stats', 'Stats'], ['/meldingen', 'bell', 'Meldingen'], ['/profiel', 'profile', 'Profiel']] as const
  return (
    <nav className="tabbar" aria-label="Hoofdmenu">
      {tabs.map(([to, icon, label]) => (
        <NavLink key={to} to={to} end className={({ isActive }) => (isActive || BELONGS[to].includes(here) ? 'active' : '')}><span><Icon name={icon} />{icon === 'bell' && fresh && <i className="dot" role="img" aria-label="Nieuw" />}</span>{label}</NavLink>
      ))}
    </nav>
  )
}

export function Screen({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main className="screen">
      <header><h1>{title}</h1>{right}</header>
      {/* Vaste sleutels: zo blijft de schakelaar bestaan als de rest nog laadt, en kan hij glijden */}
      {Children.toArray(children)}
    </main>
  )
}

export const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="card empty"><h2>{title}</h2><p>{children}</p></section>
)

export function Back({ to }: { to?: string }) {
  const go = useNavigate()
  return <button type="button" className="text back" onClick={() => { goingBack(); if (to) go(to); else if (window.history.length > 1) go(-1); else go('/') }}>Terug</button>
}

/** Vraagt bevestiging voor iets dat je niet zomaar terugdraait. */
export function Confirm({ title, text, action, onYes, onNo }: { title: string; text: string; action: string; onYes: () => void; onNo: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onNo} aria-label={title}>
      <h2>{title}</h2><p className="muted">{text}</p>
      <button className="primary" onClick={onYes}>{action}</button>
      <button className="secondary" onClick={() => ref.current?.close()}>Terug</button>
    </dialog>
  )
}
