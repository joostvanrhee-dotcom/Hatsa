import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Empty, Screen, TabBar } from './components/ui'
import { AuthProvider, useAuth } from './lib/auth'
import { Login } from './screens/Login'
import { Profile } from './screens/Profile'

function Shell() {
  const { userId } = useAuth()
  if (!userId) return <Login />
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Screen title="Hatsa!"><Empty title="Nog geen trainingen">Hier komen straks jullie trainingen, met de nieuwste bovenaan.</Empty></Screen>} />
        <Route path="/trainen" element={<Screen title="Trainen"><Empty title="Loggen volgt in fase 2">Je sjablonen staan al klaar in de database.</Empty></Screen>} />
        <Route path="/stats" element={<Screen title="Stats"><Empty title="Nog niets te zien">Na je eerste training verschijnt hier je vooruitgang.</Empty></Screen>} />
        <Route path="/profiel" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <TabBar />
    </HashRouter>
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
