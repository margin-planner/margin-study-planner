import { useSyncExternalStore } from 'react'
import type { ActiveTimer, Settings } from '../types'
import { driver } from '../services/storage'

export const defaultSettings: Settings = {
  name: 'Alex',
  theme: 'light',
  motion: 'system',
  density: 'comfortable',
  weekStartsOn: 1,
  timeFormat: '12h',
  dayStartHour: 7,
  dayEndHour: 22,
  dailyStudyGoalMinutes: 180,
  defaultSessionMinutes: 50,
  notifications: { deadlines: true, sessions: true, dailySummary: false, reminderLeadMinutes: 30 },
  sampleDataLoaded: false,
}

/* ---------------- settings ---------------- */
let settings: Settings = { ...defaultSettings, ...(driver.get<Settings>('settings') ?? {}) }
settings.notifications = { ...defaultSettings.notifications, ...settings.notifications }
const sListeners = new Set<() => void>()

export const getSettings = () => settings
export function updateSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch }
  driver.set('settings', settings)
  applyAppearance()
  sListeners.forEach(f => f())
}
export function useSettings() {
  return useSyncExternalStore(cb => { sListeners.add(cb); return () => sListeners.delete(cb) }, () => settings, () => settings)
}

const mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null
const rmq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null
export const resolvedTheme = () => settings.theme === 'system' ? (mq?.matches ? 'dark' : 'light') : settings.theme
export const reducedMotion = () => settings.motion === 'reduced' || (settings.motion === 'system' && !!rmq?.matches)

export function applyAppearance() {
  const root = document.documentElement
  root.dataset.mode = resolvedTheme()
  root.dataset.motion = reducedMotion() ? 'reduce' : 'full'
  root.dataset.density = settings.density
}
mq?.addEventListener?.('change', () => { if (settings.theme === 'system') { applyAppearance(); sListeners.forEach(f => f()) } })
rmq?.addEventListener?.('change', () => { applyAppearance(); sListeners.forEach(f => f()) })

/* ---------------- focus timer ---------------- */
let timer: ActiveTimer | null = driver.get<ActiveTimer>('timer')
const tListeners = new Set<() => void>()
const setTimer = (t: ActiveTimer | null) => { timer = t; if (t) driver.set('timer', t); else driver.remove('timer'); tListeners.forEach(f => f()) }

export const timerElapsed = (t: ActiveTimer | null = timer) => !t ? 0 : t.accumulated + (t.running && t.startedAt ? (Date.now() - t.startedAt) / 1000 : 0)
export const timerActions = {
  start(sessionId: string, already = 0) { setTimer({ sessionId, running: true, startedAt: Date.now(), accumulated: already }) },
  pause() { if (timer?.running) setTimer({ ...timer, running: false, startedAt: null, accumulated: timerElapsed() }) },
  resume() { if (timer && !timer.running) setTimer({ ...timer, running: true, startedAt: Date.now() }) },
  /** Stop and return the seconds studied. */
  stop() { const s = timerElapsed(); setTimer(null); return s },
}
export function useTimer() {
  return useSyncExternalStore(cb => { tListeners.add(cb); return () => tListeners.delete(cb) }, () => timer, () => timer)
}
