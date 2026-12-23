import type { BaseEntity, CollectionName, Collections, Draft, ID } from '../types'
import type { Engine } from '../sync/engine'
import { changedFields, merge, type Rec } from '../sync/merge'
import { driver } from './storage'
import { isUuid, newId, stableUuid } from './ids'
import { COLLECTIONS } from './mappers'

/**
 * The data-access contract every collection uses. Two implementations: this browser (guests)
 * and the sync engine (signed in). Both save on this device first, so neither waits for a network.
 */
export interface Repository<T extends BaseEntity> {
  list(): Promise<T[]>
  /** `id` is only given when the record must be the same on every device (e.g. repeating tasks). */
  create(draft: Draft<T>, id?: ID): Promise<T>
  /** `seen`: the record as the person had it in front of them. What changed elsewhere since then is kept. */
  update(id: ID, patch: Partial<Omit<T, 'id' | 'createdAt'>>, seen?: T): Promise<T>
  /** The same change to many records in one go. Ones that are gone are skipped. */
  updateAll(ids: ID[], patch: Partial<Omit<T, 'id' | 'createdAt'>>): Promise<void>
  remove(id: ID): Promise<void>
  /** Re-insert previously deleted records unchanged (used by Undo). One that is there again already may be newer, so it is left alone. */
  restore(items: T[]): Promise<void>
  /** Remove many records at once, e.g. all sample data. */
  removeWhere(pred: (item: T) => boolean): Promise<number>
  /** Add records that aren't there yet. Returns how many were new. `keepIds`: the ids were already made for this person. */
  seed(items: T[], keepIds?: boolean): Promise<number>
}
export type RepositoryMap = { [K in CollectionName]: Repository<Collections[K]> }

const fresh = (draft: object, id = newId()) => { const now = new Date().toISOString(); return { origin: 'user', ...draft, id, createdAt: now, updatedAt: now } }
const patched = <T extends object>(old: T, patch: object): T => ({ ...old, ...patch, updatedAt: new Date().toISOString() })
const everyCollection = (make: (n: CollectionName) => unknown) => Object.fromEntries(COLLECTIONS.map(n => [n, make(n)])) as RepositoryMap

/** The changes made since `seen`, with fields that belong together kept together. */
function mine(name: CollectionName, seen: Rec, now: Rec, theirs: Rec): object {
  const m = merge(name, seen, now, theirs)
  return { ...Object.fromEntries(changedFields(theirs, m.record).map(k => [k, m.record[k]])), ...Object.fromEntries(m.contested.map(k => [k, now[k]])) }
}

/** Guests: one list per collection in this browser. Never read as an account's data. */
export const localRepositories = everyCollection((name): Repository<BaseEntity> => {
  const read = () => driver.get<BaseEntity[]>(name) ?? []
  const write = (items: BaseEntity[]) => driver.set(name, items)
  return {
    async list() { return read() },
    async create(draft, id) {
      const items = read(), old = id ? items.find(x => x.id === id) : undefined
      if (old) return old
      const item = fresh(draft, id) as BaseEntity
      write([...items, item]); return item
    },
    async update(id, patch, seen) {
      const items = read(), i = items.findIndex(x => x.id === id)
      if (i < 0) throw new Error('Not found')
      // Another tab may have changed other fields meanwhile. The same field: what is being saved now counts.
      items[i] = patched(items[i], seen ? mine(name, seen as Rec, patched(seen, patch) as Rec, items[i] as Rec) : patch); write(items); return items[i]
    },
    async updateAll(ids, patch) { const these = new Set(ids); write(read().map(x => these.has(x.id) ? patched(x, patch) : x)) },
    async remove(id) { write(read().filter(x => x.id !== id)) },
    async restore(items) { const have = read(), there = new Set(have.map(x => x.id)); write([...have, ...items.filter(x => !there.has(x.id))]) },
    async removeWhere(pred) { const items = read(), keep = items.filter(x => !pred(x)); write(keep); return items.length - keep.length },
    async seed(items) { const have = read(), ids = new Set(have.map(x => x.id)), add = items.filter(x => !ids.has(x.id)); write([...have, ...add]); return add.length },
  }
})

const nameKey = (s: Rec) => String(s.name).trim().toLowerCase()

/** Signed in: the account's own area on this device, kept in step with the cloud by the engine. */
export function accountRepositories(engine: Engine, userId: string): RepositoryMap {
  /** Where subjects from sample, guest or imported data ended up, so the records after them link correctly. */
  const moved = new Map<string, string>()
  // Ids must be unique across everyone's data, so ids made elsewhere become this person's own.
  // (`have`: looked up once per import. Asking the engine for every record re-reads all unsent work each time: minutes for thousands.)
  const own = async (have: Set<string>, id: string) => isUuid(id) && have.has(id) ? id : stableUuid(userId, id)

  return everyCollection((name): Repository<BaseEntity> => {
    const list = () => engine.list(name) as BaseEntity[]
    const put = (xs: object[]) => engine.put(name, xs as Rec[])
    return {
      async list() { return list() },
      async create(draft, id) {
        const old = id ? engine.item(name, id) : undefined
        if (old) return old
        const item = fresh(draft, id) as BaseEntity; put([item]); return item
      },
      async update(id, patch, seen) {
        const old = engine.item(name, id)
        if (!old) throw new Error('Not found')
        if (seen) { engine.amend(name, seen as Rec, patched(seen, patch) as Rec); return (engine.item(name, id) ?? old) as BaseEntity }
        const next = patched(old, patch); put([next]); return next
      },
      async updateAll(ids, patch) { const these = new Set(ids), next = list().filter(x => these.has(x.id)).map(x => patched(x, patch)); if (next.length) put(next) },
      async remove(id) { engine.remove(name, [id]) },
      async restore(items) { const there = new Set(list().map(x => x.id)), back = items.filter(x => !there.has(x.id)); if (back.length) engine.put(name, back as Rec[], true) },
      async removeWhere(pred) { const ids = list().filter(pred).map(x => x.id); if (ids.length) engine.remove(name, ids); return ids.length },
      async seed(items, keepIds) {
        const add: Rec[] = [], ids = (c: CollectionName) => new Set(engine.list(c).map(x => x.id)), have = ids(name)
        if (name === 'subjects') {
          const byName = new Map(engine.list('subjects').map(s => [nameKey(s), s.id]))
          for (const s of items as Rec[]) {
            const there = byName.get(nameKey(s)), id = there ?? await own(have, s.id)   // same name: use the one that's there
            moved.set(s.id, id)
            if (!there) { byName.set(nameKey(s), id); add.push({ ...s, id }) }
          }
        } else {
          const subjects = ids('subjects')
          for (const x of items as Rec[]) {
            const id = keepIds ? x.id : await own(have, x.id), next: Rec = { ...x, id }
            if (have.has(id)) continue
            have.add(id)
            if (x.subjectId) { const s = moved.get(x.subjectId as string) ?? await own(subjects, x.subjectId as string); if (subjects.has(s)) next.subjectId = s; else delete next.subjectId }
            if (x.seriesId) next.seriesId = await stableUuid(userId, x.seriesId as string)
            add.push(next)
          }
        }
        const now = ids(name), left = add.filter(x => !now.has(x.id))   // (one may have arrived from another device meanwhile)
        if (left.length) put(left)
        return left.length
      },
    }
  })
}

let active: RepositoryMap = localRepositories
/** Switch every collection to another place (signing in or out). */
export function setRepositories(next: RepositoryMap) { active = next }

/** One repository per collection. Callers keep these references; the place behind them can change. */
export const repositories = everyCollection((name): Repository<BaseEntity> => {
  const at = () => active[name] as unknown as Repository<BaseEntity>
  return {
    list: () => at().list(), create: (d, id) => at().create(d, id), update: (id, p, seen) => at().update(id, p, seen), updateAll: (ids, p) => at().updateAll(ids, p), remove: id => at().remove(id),
    restore: x => at().restore(x), removeWhere: p => at().removeWhere(p), seed: (xs, keep) => at().seed(xs, keep),
  }
})
