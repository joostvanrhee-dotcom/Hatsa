import '@fontsource-variable/figtree/wght.css'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Empty, Screen, TabBar } from '../components/ui'
import '../styles.css'
import { Stats } from './Stats'

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <Routes>
      <Route path="/stats" element={<Stats />} />
      <Route path="*" element={<Screen title="Voorbeeld"><Empty title="Alleen de stats">De andere schermen zitten nu in de echte app.</Empty></Screen>} />
    </Routes>
    <TabBar />
  </HashRouter>,
)
