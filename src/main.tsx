import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { store } from './state/store'
import { applyAppearance, getSettings, updateSettings } from './state/settings'
import { loadSampleData } from './services'
import { initAccount } from './services/account'
import { setErrorHandler } from './services/errors'
import { toast } from './components/ui/Toast'

applyAppearance()
setErrorHandler(error => {
  console.error(error)
  toast(navigator.onLine === false ? "You're offline. That change wasn't saved." : "Couldn't save that change. Please try again.")
})

async function boot() {
  const { uploaded } = await initAccount()   // signed in → account data; otherwise this browser
  await store.hydrate()
  if (uploaded) toast(`Copied ${uploaded} items from this browser into your account`)
  // First visit only: add the clearly-labelled demo data set.
  if (!getSettings().sampleDataLoaded) { await loadSampleData(); updateSettings({ sampleDataLoaded: true }) }
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
}
void boot()
