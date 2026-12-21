import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist/wght.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './index.css'
import App from './App'
import { store } from './state/store'
import { applyAppearance, getSettings, updateSettings } from './state/settings'
import { loadSampleData } from './services'
import { getAccount, initAccount, startAccount } from './services/account'
import { onStorageProblem } from './services/storage'
import { first } from './lib/pages'
import { registerServiceWorker } from './lib/pwa'
import { describe, noteProblem } from './lib/problems'
import { toast } from './components/ui/Toast'

applyAppearance()
let warned = 0
onStorageProblem(() => { if (Date.now() - warned > 60_000) { warned = Date.now(); noteProblem('storage', 'full or switched off'); toast("This browser's storage is full or switched off, so changes may be lost when you close the page.", undefined, 9000) } })
addEventListener('error', e => { if (e.error) noteProblem('crash', describe(e.error)) })
addEventListener('unhandledrejection', e => { console.error(e.reason); noteProblem('crash', describe(e.reason)); toast('That didn\'t work. Please try again.') })

/** Everything here reads from this device, so the first screen never waits for the network. */
async function boot() {
  const page = first()
  initAccount()                // signed in → that account's own copy; otherwise this browser's guest data
  await store.hydrate()
  // A guest's first visit only: add the clearly-labelled demo data set. The landing page doesn't wait for it.
  const demo = async () => { if (getAccount().status !== 'signed-in' && !getSettings().sampleDataLoaded) { await loadSampleData(); updateSettings({ sampleDataLoaded: true }) } }
  if (location.hash) await demo(); else setTimeout(() => void demo(), 3000)
  await Promise.race([page, new Promise(z => setTimeout(z, 8000))])
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
  startAccount()
  registerServiceWorker()
}
void boot()
