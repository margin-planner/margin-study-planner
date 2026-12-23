import { useEffect } from 'react'
import { store } from '../state/store'
import { getSettings } from '../state/settings'
import { driver } from '../services/storage'
import { currentArea } from '../services/account'
import { rollGoals } from '../services'
import { dueReminders } from '../lib/reminders'
import { navigate } from '../lib/router'
import { toast } from './ui/Toast'

/**
 * Checks twice a minute while Margin is open: shows reminders that are due (in the page, and as a
 * browser notification if allowed) and starts daily and weekly goals again when their time is over.
 */
export function Reminders() {
  useEffect(() => {
    const check = () => {
      void rollGoals()
      const key = currentArea() + 'reminded', old = driver.get<Record<string, number>>(key) ?? {}, now = Date.now()
      const fresh = dueReminders(new Date(), getSettings(), store.get('tasks'), store.get('events'), store.get('sessions')).filter(r => !old[r.key])
      if (!fresh.length) return
      driver.set(key, Object.fromEntries([...Object.entries(old).filter(([, t]) => now - t < 3 * 864e5), ...fresh.map(r => [r.key, now])]))
      for (const r of fresh.slice(0, 3)) {
        toast(`${r.title}: ${r.body}`, { label: 'Open', run: () => navigate(r.go) }, 12_000)
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState === 'hidden')
          try { const n = new Notification(r.title, { body: r.body, tag: r.key, icon: './icons/icon-192.png' }); n.onclick = () => { window.focus(); navigate(r.go); n.close() } } catch { /* phones only allow these from a service worker */ }
      }
    }
    const first = setTimeout(check, 1500), id = setInterval(check, 30_000), seen = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', seen)
    return () => { clearTimeout(first); clearInterval(id); document.removeEventListener('visibilitychange', seen) }
  }, [])
  return null
}
