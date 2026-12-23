import { lazy, type ComponentType } from 'react'
import type { AppRoute } from './router'

/**
 * Pages are separate files, fetched when first opened. `first()` fetches what the current address
 * needs while the app is still starting, so it can be shown at once instead of after a placeholder.
 */
type Page = ComponentType
type Name = AppRoute | 'landing' | 'shell'
const LOAD: Record<Name, () => Promise<{ default: ComponentType<never> }>> = {
  landing: () => import('../pages/landing/Landing'), shell: () => import('../layouts/AppShell'),
  overview: () => import('../pages/app/Overview'), tasks: () => import('../pages/app/Tasks'), timetable: () => import('../pages/app/Timetable'),
  calendar: () => import('../pages/app/Calendar'), sessions: () => import('../pages/app/Sessions'), subjects: () => import('../pages/app/Subjects'),
  goals: () => import('../pages/app/Goals'), analytics: () => import('../pages/app/Analytics'), preferences: () => import('../pages/app/SettingsPage'),
}
const ready: Partial<Record<Name, Page>> = {}
const load = (n: Name) => LOAD[n]().then(m => { ready[n] = m.default as Page; return m as { default: Page } })
const later = Object.fromEntries(Object.keys(LOAD).map(n => [n, lazy(() => load(n as Name))])) as unknown as Record<Name, Page>

/** The page itself if it is here already, otherwise one that fetches it. Keep the result while the page is open. */
export const page = (n: Name): Page => ready[n] ?? later[n]

export function first(): Promise<unknown> {
  const route = location.hash.slice(1)
  const need: Name[] = !route ? ['landing'] : route in LOAD ? ['shell', route as AppRoute] : []
  return Promise.all(need.map(load)).catch(() => { /* tried again, and explained, when the page is shown */ })
}
