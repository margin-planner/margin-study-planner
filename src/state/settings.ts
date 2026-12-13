import { useSyncExternalStore } from 'react'
import type { ActiveTimer, Settings } from '../types'
import { driver } from '../services/storage'

export const defaultSettings: Settings = {
  name: '',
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
/** Extra place settings are saved to (the user's account when signed in). */
let settingsSink: ((s: Settings) => void) | null = null
export const setSettingsSink = (fn: ((s: Settings) => void) | null) => { settingsSink = fn }

export const getSettings = () => settings
export function updateSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch }
  driver.set('settings', settings)
  settingsSink?.(settings)
  applyAppearance()
  sListeners.forEach(f => f())
}
/** Replace all settings without echoing them back to the account (used after loading them from it). */
export function replaceSettings(next: Settings) {
  settings = { ...defaultSettings, ...next, notifications: { ...defaultSettings.notifications, ...next.notifications } }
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
let timerSink: ((t: ActiveTimer | null) => void) | null = null
export const setTimerSink = (fn: ((t: ActiveTimer | null) => void) | null) => { timerSink = fn }
const storeTimer = (t: ActiveTimer | null) => { timer = t; if (t) driver.set('timer', t); else driver.remove('timer'); tListeners.forEach(f => f()) }
const setTimer = (t: ActiveTimer | null) => { storeTimer(t); timerSink?.(t) }
/** Replace the timer without echoing it back to the account. */
export const replaceTimer = (t: ActiveTimer | null) => storeTimer(t)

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
