import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Opening } from './components/Opening'
import { SessionBar } from './components/SessionBar'
import { TabBar } from './components/ui'
import { AuthProvider, useAuth } from './lib/auth'
import { StoreProvider } from './lib/store'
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
import { Stats } from './screens/Stats'
import { TemplateEdit } from './screens/TemplateEdit'
import { Train } from './screens/Train'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function Shell() {
  const { userId } = useAuth()
  if (!userId) return <Login />
  return (
    <StoreProvider key={userId} userId={userId}><HashRouter>
      <ScrollTop />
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
