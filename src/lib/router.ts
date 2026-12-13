import { useSyncExternalStore } from 'react'

/**
 * Tiny hash router. Routes are plain `#name` hashes so links work inside any host,
 * including sandboxed frames that only pass simple fragments.
 */
export const appRoutes = ['overview', 'tasks', 'timetable', 'calendar', 'sessions', 'subjects', 'goals', 'analytics', 'preferences'] as const
export type AppRoute = (typeof appRoutes)[number]
export type Route = 'home' | AppRoute

const parse = (): Route => {
  const h = location.hash.replace(/^#/, '')
  return (appRoutes as readonly string[]).includes(h) ? (h as AppRoute) : 'home'
}
let current: Route = parse()
const listeners = new Set<() => void>()
addEventListener('hashchange', () => { current = parse(); listeners.forEach(f => f()) })

export function navigate(r: Route) {
  const hash = r === 'home' ? '' : r
  if (current === r) return
  if (hash) location.hash = hash
  else { history.pushState(null, '', location.pathname + location.search); current = 'home'; listeners.forEach(f => f()) }
}
export const useRoute = () => useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => current, () => current)
export const isAppRoute = (r: Route): r is AppRoute => r !== 'home'
