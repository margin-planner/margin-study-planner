import { toast } from '../components/ui/Toast'

/**
 * Safari (and every browser on an iPhone) may delete a website's data after 7 days without a visit.
 * Not that of a site on the home screen, and an account has everything in the cloud anyway.
 */
const safari = 'GestureEvent' in window
export const mayForget = () => safari && !matchMedia('(display-mode: standalone)').matches

/**
 * Lets Margin open offline and be installed. Only the app's own files are cached, never account
 * data (see scripts/sw.js). A new version waits until the person chooses to reload.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  let wanted = false
  const start = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js')
      const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) toast('A new version of Margin is ready.', { label: 'Reload', run: () => { wanted = true; w.postMessage('activate') } }, 60_000) }
      offer(reg.waiting)
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w) }) })
      // Only the tab where "Reload" was pressed: another tab may have a half-filled form.
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (wanted) { wanted = false; location.reload() } })
      setInterval(() => { void reg.update().catch(() => {}) }, 3_600_000)
    } catch { /* not available here (e.g. private mode): the site works without it */ }
  }
  // Only once the planner itself is used: someone just reading the landing page shouldn't download it all.
  let begun = false
  const begin = () => { if (!begun && location.hash) { begun = true; void start(); if (safari) void navigator.storage?.persist?.().catch(() => {}) } }   // (asked silently there; Firefox would show a question)
  if (document.readyState === 'complete') begin(); else addEventListener('load', begin)
  addEventListener('hashchange', begin)
}
