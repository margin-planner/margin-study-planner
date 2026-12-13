import type { BaseEntity, CollectionName, Collections, Draft, ID } from '../types'
import { driver } from './storage'

/**
 * The data-access contract every collection uses. All methods are async so a remote
 * implementation (REST, GraphQL, Supabase, …) can drop in with the same signatures.
 */
export interface Repository<T extends BaseEntity> {
  list(): Promise<T[]>
  create(draft: Draft<T>): Promise<T>
  update(id: ID, patch: Partial<Omit<T, 'id' | 'createdAt'>>): Promise<T>
  remove(id: ID): Promise<void>
  /** Re-insert a previously deleted record unchanged (used by Undo). */
  restore(item: T): Promise<T>
  /** Remove many records at once, e.g. all sample data. */
  removeWhere(pred: (item: T) => boolean): Promise<number>
  seed(items: T[]): Promise<void>
}

export const newId = (): ID =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Repository backed by the storage driver (localStorage today). */
export function localRepository<K extends CollectionName>(name: K): Repository<Collections[K]> {
  type T = Collections[K]
  const read = (): T[] => driver.get<T[]>(name) ?? []
  const write = (items: T[]) => driver.set(name, items)
  return {
    async list() { return read() },
    async create(draft) {
      const now = new Date().toISOString()
      const item = { ...draft, origin: draft.origin ?? 'user', id: newId(), createdAt: now, updatedAt: now } as unknown as T
      write([...read(), item])
      return item
    },
    async update(id, patch) {
      const items = read()
      const i = items.findIndex(x => x.id === id)
      if (i < 0) throw new Error('Not found')
      const next = { ...items[i], ...patch, updatedAt: new Date().toISOString() } as T
      items[i] = next
      write(items)
      return next
    },
    async remove(id) { write(read().filter(x => x.id !== id)) },
    async restore(item) { const items = read().filter(x => x.id !== item.id); write([...items, item]); return item },
    async removeWhere(pred) { const items = read(); const keep = items.filter(x => !pred(x)); write(keep); return items.length - keep.length },
    async seed(items) { write([...read(), ...items]) },
  }
}

/** One repository per collection. Point these at an API client to go online. */
export const repositories: { [K in CollectionName]: Repository<Collections[K]> } = {
  subjects: localRepository('subjects'),
  tasks: localRepository('tasks'),
  timetable: localRepository('timetable'),
  events: localRepository('events'),
  sessions: localRepository('sessions'),
  goals: localRepository('goals'),
}
