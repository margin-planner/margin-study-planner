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

/* ---------------- where they are kept ---------------- */
/** Guests: this browser. Signed in: the account's area, through the sync engine. */
export interface SettingsHome { getSettings(): Settings | null; setSettings(s: Settings): void; getTimer(): ActiveTimer | null; setTimer(t: ActiveTimer | null): void }
export const guestHome: SettingsHome = {
  getSettings: () => driver.get<Settings>('settings'), setSettings: s => driver.set('settings', s),
  getTimer: () => driver.get<ActiveTimer>('timer'), setTimer: t => { if (t) driver.set('timer', t); else driver.remove('timer') },
}
let home = guestHome

/* ---------------- settings ---------------- */
const complete = (s: Settings | null): Settings => ({ ...defaultSettings, ...s, notifications: { ...defaultSettings.notifications, ...s?.notifications } })
let settings: Settings = complete(home.getSettings())
const sListeners = new Set<() => void>()

export const getSettings = () => settings
export function updateSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch }
  home.setSettings(settings)
  showSettings()
}
/** Read settings and timer again (another tab or device changed them, or someone signed in or out). */
export function reloadSettings(from: SettingsHome = home) {
  home = from
  settings = complete(home.getSettings()); timer = home.getTimer()
  showSettings(); tListeners.forEach(f => f())
}
function showSettings() {
  driver.set('look', { theme: settings.theme })   // read by index.html before the first paint; nothing personal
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
let timer: ActiveTimer | null = home.getTimer()
const tListeners = new Set<() => void>()
const setTimer = (t: ActiveTimer | null) => { timer = t; home.setTimer(t); tListeners.forEach(f => f()) }
export const getTimer = () => timer

export const timerElapsed = (t: ActiveTimer | null = timer) => !t ? 0 : t.accumulated + (t.running && t.startedAt ? (Date.now() - t.startedAt) / 1000 : 0)
export const timerActions = {
  start(sessionId: string, already = 0) { setTimer({ sessionId, running: true, startedAt: Date.now(), accumulated: already }) },
  pause() { if (timer?.running) setTimer({ ...timer, running: false, startedAt: null, accumulated: timerElapsed() }) },
  resume() { if (timer && !timer.running) setTimer({ ...timer, running: true, startedAt: Date.now() }) },
  /** Forget the timer. Save its time first: see finishSession in services. */
  clear() { setTimer(null) },
}
export function useTimer() {
  return useSyncExternalStore(cb => { tListeners.add(cb); return () => tListeners.delete(cb) }, () => timer, () => timer)
}

if (typeof addEventListener !== 'undefined') addEventListener('storage', e => { if (e.key && /:(settings|timer)$/.test(e.key)) reloadSettings() })
