import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'

const icons = {
  feed: <path d="M4 6h16M4 12h16M4 18h10" />,
  train: <path d="M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11" />,
  stats: <path d="M4 17l5-5 4 3 7-8" />,
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.4-5.5 7-5.5s6.2 1.9 7 5.5" /></>,
}

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
  )
}

export function TabBar() {
  const tabs = [['/', 'feed', 'Feed'], ['/trainen', 'train', 'Trainen'], ['/stats', 'stats', 'Stats'], ['/profiel', 'profile', 'Profiel']] as const
  return (
    <nav className="tabbar" aria-label="Hoofdmenu">
      {tabs.map(([to, icon, label]) => (
        <NavLink key={to} to={to} end><Icon name={icon} />{label}</NavLink>
      ))}
    </nav>
  )
}

export function Screen({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main className="screen">
      <header><h1>{title}</h1>{right}</header>
      {children}
    </main>
  )
}

export const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="card empty"><h2>{title}</h2><p>{children}</p></section>
)
