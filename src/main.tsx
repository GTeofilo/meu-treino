import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { applyAppearance, loadAppearance } from './appearance'
import { requestPersistentStorage } from './db'
import './index.css'

applyAppearance(loadAppearance())

// Data lives only on the device, so ask the browser not to evict it.
requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
