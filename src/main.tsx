import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { applyAppearance, loadAppearance } from './appearance'
import { requestPersistentStorage } from './db'
import { isNative } from './native'
import './index.css'

applyAppearance(loadAppearance())

// Data lives only on the device, so ask the browser not to evict it.
requestPersistentStorage()

if (isNative()) {
  // Older APKs registered the website's service worker: remove it so updates show up right away.
  navigator.serviceWorker?.getRegistrations().then((regs) => regs.forEach((r) => r.unregister()))
} else {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
