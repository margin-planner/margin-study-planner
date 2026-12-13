import type { BaseEntity, CalendarEvent, CollectionName, Collections, Draft, Goal, ID, StudySession, Subject, Task, TimetableSlot } from '../types'
import { repositories, type Repository } from './repository'
import { store } from '../state/store'
import { today } from '../lib/date'

/**
 * Domain services. UI components call these; they never touch repositories or storage.
 * Each write goes to the repository and then refreshes the client cache.
 */
function collectionService<K extends CollectionName>(name: K) {
  type T = Collections[K]
  const repo = repositories[name] as unknown as Repository<T>
  const sync = () => store.refresh(name)
  return {
    list: () => store.get(name) as T[],
    async create(draft: Draft<T>) { const item = await repo.create(draft); await sync(); return item },
    async update(id: ID, patch: Partial<Omit<T, 'id' | 'createdAt'>>) { const item = await repo.update(id, patch); await sync(); return item },
    /** Deletes and returns an undo function. */
    async remove(id: ID) {
      const item = (store.get(name) as T[]).find(x => x.id === id)
      await repo.remove(id); await sync()
      return async () => { if (item) { await repo.restore(item); await sync() } }
    },
    async removeWhere(pred: (x: T) => boolean) { const n = await repo.removeWhere(pred); await sync(); return n },
    async seed(items: T[]) { await repo.seed(items); await sync() },
  }
}

export const subjectsService = collectionService('subjects')
export const timetableService = collectionService('timetable')
export const eventsService = collectionService('events')

const tasksBase = collectionService('tasks')
export const tasksService = {
  ...tasksBase,
  setCompleted: (id: ID, completed: boolean) =>
    tasksBase.update(id, { completed, completedAt: completed ? new Date().toISOString() : undefined }),
}

const sessionsBase = collectionService('sessions')
export const sessionsService = {
  ...sessionsBase,
  complete: (id: ID, actualSeconds: number) =>
    sessionsBase.update(id, { status: 'completed', actualSeconds, completedAt: new Date().toISOString() }),
}

const goalsBase = collectionService('goals')
export const goalsService = {
  ...goalsBase,
  setProgress: (g: Goal, progress: number) => {
    const p = Math.max(0, Math.min(g.target, progress))
    const completed = p >= g.target
    return goalsBase.update(g.id, { progress: p, completed, completedAt: completed ? (g.completedAt ?? new Date().toISOString()) : undefined })
  },
  toggleComplete: (g: Goal) => goalsBase.update(g.id, g.completed
    ? { completed: false, completedAt: undefined, progress: Math.min(g.progress, g.target - 1 < 0 ? 0 : g.target - 1) }
    : { completed: true, completedAt: new Date().toISOString(), progress: g.target }),
}

/** Delete a subject and detach it from everything that referenced it. Undo restores the links too. */
export async function deleteSubject(id: ID) {
  const linked = ['tasks', 'timetable', 'events', 'sessions', 'goals'] as const
  const was = new Map(linked.map(name => [name, (store.get(name) as Array<BaseEntity & { subjectId?: ID }>).filter(x => x.subjectId === id).map(x => x.id)]))
  const detach = async (name: (typeof linked)[number]) => {
    for (const itemId of was.get(name)!) await repositories[name].update(itemId, { subjectId: undefined } as never)
    await store.refresh(name)
  }
  await Promise.all(linked.map(detach))
  const undoSubject = await subjectsService.remove(id)
  return async () => {
    await undoSubject()
    await Promise.all(linked.map(async name => {
      for (const itemId of was.get(name)!) await repositories[name].update(itemId, { subjectId: id } as never).catch(() => undefined)
      await store.refresh(name)
    }))
  }
}

/** Remove every record that came from the sample data set. */
export async function removeSampleData() {
  const names: CollectionName[] = ['tasks', 'timetable', 'events', 'sessions', 'goals', 'subjects']
  let n = 0
  for (const name of names) { n += await repositories[name].removeWhere((x: BaseEntity) => x.origin === 'sample'); await store.refresh(name) }
  return n
}

/** Wipe all data (used by Settings → Reset). */
export async function clearAllData() {
  const names: CollectionName[] = ['tasks', 'timetable', 'events', 'sessions', 'goals', 'subjects']
  for (const name of names) { await repositories[name].removeWhere(() => true); await store.refresh(name) }
}

export function exportData() {
  const names: CollectionName[] = ['subjects', 'tasks', 'timetable', 'events', 'sessions', 'goals']
  return JSON.stringify({ app: 'margin', version: 1, exportedAt: new Date().toISOString(), data: Object.fromEntries(names.map(n => [n, store.get(n)])) }, null, 2)
}

export const countSample = () => (['tasks', 'timetable', 'events', 'sessions', 'goals', 'subjects'] as CollectionName[])
  .reduce((n, c) => n + (store.get(c) as BaseEntity[]).filter(x => x.origin === 'sample').length, 0)

export type { Subject, Task, TimetableSlot, CalendarEvent, StudySession, Goal }
export const isOverdue = (t: Task) => !t.completed && !!t.dueDate && t.dueDate < today()

/** Add the demonstration data set (skips anything already present). */
export async function loadSampleData() {
  const { buildSampleData } = await import('../data/sample')
  const s = buildSampleData()
  const names = ['subjects', 'timetable', 'tasks', 'events', 'sessions', 'goals'] as const
  for (const name of names) {
    const have = new Set((store.get(name) as BaseEntity[]).map(x => x.id))
    const items = (s[name] as BaseEntity[]).filter(x => !have.has(x.id))
    if (items.length) { await repositories[name].seed(items as never); await store.refresh(name) }
  }
}
