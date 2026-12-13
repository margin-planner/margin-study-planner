import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { store } from './state/store'
import { applyAppearance, getSettings, updateSettings } from './state/settings'
import { loadSampleData } from './services'

applyAppearance()

async function boot() {
  await store.hydrate()
  // First visit only: add the clearly-labelled demo data set.
  if (!getSettings().sampleDataLoaded) { await loadSampleData(); updateSettings({ sampleDataLoaded: true }) }
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
}
void boot()
