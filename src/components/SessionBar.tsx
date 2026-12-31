import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation } from 'react-router-dom'
import { useStore } from '../lib/store'
import { activeWorkout } from '../lib/training'

const TEXT = ['Sessie bezig, Hatsa!', 'Guts guts guts!', 'Toev toev toev!']

/** Doorlopende balk boven het menu zolang er een training loopt; tikken brengt je terug. Niet in de training zelf. */
export function SessionBar() {
  const { db } = useStore(), { pathname } = useLocation()
  const active = useLiveQuery(() => activeWorkout(db), [db])
  if (!active || pathname.startsWith('/training/')) return null
  // Twee gelijke helften, zodat de lus naadloos is
  const half = Array.from({ length: 4 }, () => TEXT).flat().map((t, i) => <span key={i}>{t}</span>)
  return (
    <Link className="ticker" to={`/training/${active.id}`} aria-label="Sessie bezig, terug naar je training">
      <div aria-hidden="true"><p>{half}</p><p>{half}</p></div>
    </Link>
  )
}
