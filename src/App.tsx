import { useEffect, useLayoutEffect, useRef } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Opening } from './components/Opening'
import { SessionBar } from './components/SessionBar'
import { TabBar } from './components/ui'
import { AuthProvider, useAuth } from './lib/auth'
import { direction, wasTapped } from './lib/motion'
import { StoreProvider, useStore } from './lib/store'
import { ExerciseEdit, Exercises } from './screens/Exercises'
import { Garmin } from './screens/Garmin'
import { OutingDetail } from './screens/Outing'
import { MonthRecap, Notices } from './screens/Notices'
import { Feed } from './screens/Feed'
import { Import } from './screens/Import'
import { Log } from './screens/Log'
import { Login } from './screens/Login'
import { Profile } from './screens/Profile'
import { Done, SessionDetail } from './screens/Session'
import { Running } from './screens/Running'
import { Stats } from './screens/Stats'
import { TemplateEdit } from './screens/TemplateEdit'
import { Train } from './screens/Train'

/** Nieuw scherm: bovenaan beginnen en rustig in beeld schuiven (zie `data-move` in styles.css). */
function ScreenChange() {
  const { pathname } = useLocation(), type = useNavigationType(), before = useRef(pathname)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    const page = document.documentElement, move = direction(before.current, pathname, type === 'POP', wasTapped())
    before.current = pathname
    if (!move) { delete page.dataset.move; return }
    page.dataset.move = move
    const done = setTimeout(() => { delete page.dataset.move }, 600)
    return () => clearTimeout(done)
  }, [pathname])
  return null
}

/** Op een melding getikt terwijl Hatsa! al open staat: ga erheen zonder opnieuw te laden. */
function OpenNotice() {
  const go = useNavigate(), { sync } = useStore()
  useEffect(() => {
    const on = (e: MessageEvent) => { const path = e.data?.open; if (typeof path === 'string' && /^\/(?!\/)/.test(path)) { void sync.run(); go(path) } }
    navigator.serviceWorker?.addEventListener('message', on)
    return () => navigator.serviceWorker?.removeEventListener('message', on)
  }, [go, sync])
  return null
}

function Shell() {
  const { userId } = useAuth()
  if (!userId) return <Login />
  return (
    <StoreProvider key={userId} userId={userId}><HashRouter>
      <ScreenChange />
      <OpenNotice />
      <Opening />
      <Routes>
        <Route path="/" element={<Feed />} />
        <Route path="/trainen" element={<Train />} />
        <Route path="/training/:id" element={<Log />} />
        <Route path="/klaar/:id" element={<Done />} />
        <Route path="/sessie/:id" element={<SessionDetail />} />
        <Route path="/sjabloon/:id" element={<TemplateEdit />} />
        <Route path="/oefeningen" element={<Exercises />} />
        <Route path="/oefening/:id" element={<ExerciseEdit />} />
        <Route path="/overzicht" element={<Navigate to="/stats" replace />} />
        <Route path="/activiteit/:id" element={<OutingDetail />} />
        <Route path="/garmin" element={<Garmin />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/hardlopen" element={<Running />} />
        <Route path="/meldingen" element={<Notices />} />
        <Route path="/maand/:month" element={<MonthRecap />} />
        <Route path="/profiel" element={<Profile />} />
        <Route path="/importeren" element={<Import />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <SessionBar />
      <TabBar />
    </HashRouter></StoreProvider>
  )
}

function UpdateBar() {
  const { needRefresh: [ready], updateServiceWorker } = useRegisterSW()
  if (!ready) return null
  return (
    <div className="update" role="status">
      <span>Er is een nieuwe versie.</span>
      <button onClick={() => updateServiceWorker(true)}>Vernieuwen</button>
    </div>
  )
}

export const App = () => <AuthProvider><UpdateBar /><Shell /></AuthProvider>
