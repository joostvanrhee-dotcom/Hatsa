import '@fontsource-variable/figtree/wght.css'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Empty, Screen, TabBar } from '../components/ui'
import '../styles.css'
import { Feed } from './Feed'
import { Stats } from './Stats'
import { Train } from './Train'

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <Routes>
      <Route path="/" element={<Feed />} /><Route path="/trainen" element={<Train />} /><Route path="/stats" element={<Stats />} />
      <Route path="*" element={<Screen title="Profiel"><Empty title="Geen voorbeeld">Dit scherm is al gemaakt in de echte app.</Empty></Screen>} />
    </Routes>
    <TabBar />
  </HashRouter>,
)
