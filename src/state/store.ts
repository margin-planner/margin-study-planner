import { useSyncExternalStore } from 'react'
import type { CollectionName, Collections } from '../types'
import { repositories } from '../services/repository'
import { NAMESPACE } from '../services/storage'

type State = { [K in CollectionName]: Collections[K][] }

/**
 * Client-side cache of every collection. Components read through `useCollection`,
 * which subscribes to ONE collection so unrelated updates never re-render them.
 * Writes go through services → repository → store.refresh().
 */
class Store {
  private state: State = { subjects: [], tasks: [], timetable: [], events: [], sessions: [], goals: [] }
  private listeners: { [K in CollectionName]: Set<() => void> } = {
    subjects: new Set(), tasks: new Set(), timetable: new Set(), events: new Set(), sessions: new Set(), goals: new Set(),
  }
  ready = false

  async hydrate() {
    const names = Object.keys(this.state) as CollectionName[]
    const lists = await Promise.all(names.map(n => repositories[n].list()))
    names.forEach((n, i) => { (this.state as Record<CollectionName, unknown[]>)[n] = lists[i] })
    this.ready = true
    names.forEach(n => this.emit(n))
  }
  has(name: string) { return name in this.state }
  get<K extends CollectionName>(name: K): State[K] { return this.state[name] }
  replace<K extends CollectionName>(name: K, items: State[K]) { this.state[name] = items; this.emit(name) }
  async refresh<K extends CollectionName>(name: K) { this.replace(name, await repositories[name].list() as State[K]) }
  subscribe(name: CollectionName, fn: () => void) { this.listeners[name].add(fn); return () => { this.listeners[name].delete(fn) } }
  private emit(name: CollectionName) { this.listeners[name].forEach(fn => fn()) }
}

export const store = new Store()

// Another tab changed this browser's planner: show it here too.
if (typeof addEventListener !== 'undefined') addEventListener('storage', e => {
  const name = e.key?.startsWith(NAMESPACE) ? e.key.split(':').pop() : ''
  if (name && store.has(name)) void store.refresh(name as CollectionName)
})

export function useCollection<K extends CollectionName>(name: K): Collections[K][] {
  return useSyncExternalStore(cb => store.subscribe(name, cb), () => store.get(name), () => store.get(name))
}
