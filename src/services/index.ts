import type { BaseEntity, CalendarEvent, CollectionName, Collections, Draft, Goal, ID, StudySession, Subject, Task, TimetableSlot } from '../types'
import { repositories, type Repository } from './repository'
import { store } from '../state/store'
import { fromDateStr, today } from '../lib/date'
import { nextDate } from '../lib/recurrence'
import { periodStartFor, rollGoal } from '../lib/goals'
import { getSettings, getTimer, timerActions, timerElapsed } from '../state/settings'
import { currentArea } from './account'
import { driver } from './storage'
import { newId, stableUuid } from './ids'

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
    async create(draft: Draft<T>, id?: ID) { const item = await repo.create(draft, id); await sync(); return item },
    async update(id: ID, patch: Partial<Omit<T, 'id' | 'createdAt'>>) { const item = await repo.update(id, patch); await sync(); return item },
    /** Deletes and returns an undo function. */
    async remove(id: ID) {
      const item = (store.get(name) as T[]).find(x => x.id === id)
      await repo.remove(id); await sync()
      return async () => { if (item) { await repo.restore(item); await sync() } }
    },
    async restoreAll(items: T[]) { for (const x of items) await repo.restore(x); await sync() },
    async removeWhere(pred: (x: T) => boolean) { const n = await repo.removeWhere(pred); await sync(); return n },
    async seed(items: T[]) { const n = await repo.seed(items); await sync(); return n },
  }
}

export const subjectsService = collectionService('subjects')
export const timetableService = collectionService('timetable')
export const eventsService = collectionService('events')

const tasksBase = collectionService('tasks')
/** The next occurrence always gets the same id, so finishing a task on two devices never makes two. */
const occurrenceId = (series: ID, date: string) => stableUuid(series, date)
export const tasksService = {
  ...tasksBase,
  /** Finishing a repeating task adds its next occurrence. Returns that one's date. */
  async setCompleted(id: ID, completed: boolean): Promise<string | null> {
    const t = await tasksBase.update(id, { completed, completedAt: completed ? new Date().toISOString() : undefined })
    if (!t.repeat || !t.dueDate || !t.seriesId) return null
    const all = store.get('tasks').filter(x => x.seriesId === t.seriesId)
    if (!completed) {
      // Undone: take the next occurrence away again, unless it was changed or finished.
      const next = all.filter(x => x.dueDate && x.dueDate > t.dueDate! && !x.completed).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0]
      if (next && next.title === t.title && next.notes === t.notes && next.priority === t.priority) await tasksBase.remove(next.id)
      return null
    }
    const day = Math.max(...all.map(x => x.dueDate ? fromDateStr(x.dueDate).getDate() : 0))
    const date = nextDate(t.repeat, t.dueDate, today(), t.repeatUntil, day)
    if (!date || all.some(x => !x.completed && x.dueDate && x.dueDate > t.dueDate!)) return null
    await tasksBase.create({ title: t.title, notes: t.notes, subjectId: t.subjectId, priority: t.priority, category: t.category, dueDate: date, dueTime: t.dueTime, estimateMinutes: t.estimateMinutes, repeat: t.repeat, repeatUntil: t.repeatUntil, seriesId: t.seriesId, origin: t.origin, completed: false }, await occurrenceId(t.seriesId, date))
    return date
  },
  /** Skip this occurrence of a repeating task: it moves on to the next date. Returns an undo function. */
  async skip(t: Task) {
    const date = t.repeat && t.dueDate ? nextDate(t.repeat, t.dueDate, today(), t.repeatUntil) : null
    if (!date) return tasksBase.remove(t.id)
    await tasksBase.update(t.id, { dueDate: date })
    return async () => { await tasksBase.update(t.id, { dueDate: t.dueDate }) }
  },
}
export const newSeries = () => newId()

const sessionsBase = collectionService('sessions')
export const sessionsService = {
  ...sessionsBase,
  complete: (id: ID, actualSeconds: number) =>
    sessionsBase.update(id, { status: 'completed', actualSeconds, completedAt: new Date().toISOString() }),
}

/* ---------------- the focus timer ---------------- */

/** Notes that the timer made its own session (rather than using a planned one), so discarding removes it again. */
const quickKey = () => currentArea() + 'quick-session'
export async function startQuickSession(draft: Pick<StudySession, 'title' | 'subjectId' | 'plannedMinutes'>) {
  if (getTimer()) return
  const n = new Date()
  const s = await sessionsService.create({ ...draft, date: today(), start: `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`, actualSeconds: 0, status: 'planned' })
  driver.set(quickKey(), s.id)
  timerActions.start(s.id)
}
/** Stop without logging. A session that only existed for this timer goes too; a planned one stays planned. */
export async function discardTimer() {
  const t = getTimer(), quick = driver.get<ID>(quickKey())
  timerActions.clear(); driver.remove(quickKey())
  if (t && quick === t.sessionId && store.get('sessions').find(s => s.id === quick)?.status === 'planned') await sessionsService.remove(quick)
}
/** Log the time, then clear the timer: in that order, so a failure can't lose it. Returns the seconds, or 0 if too short. */
export async function finishTimer(): Promise<{ seconds: number; title: string }> {
  const t = getTimer(), s = t && store.get('sessions').find(x => x.id === t.sessionId), seconds = Math.min(604_800, Math.round(timerElapsed(t)))
  if (!t || seconds < 60) { await discardTimer(); return { seconds: 0, title: '' } }
  if (s) await sessionsService.complete(s.id, seconds)
  else await sessionsService.create({ title: 'Focus session', date: today(), plannedMinutes: Math.max(1, Math.min(1440, Math.round(seconds / 60))), actualSeconds: seconds, status: 'completed', completedAt: new Date().toISOString() })
  timerActions.clear(); driver.remove(quickKey())
  return { seconds, title: s?.title ?? 'Focus session' }
}

const goalsBase = collectionService('goals')
export const goalsService = {
  ...goalsBase,
  create: (d: Draft<Goal>) => goalsBase.create({ ...d, periodStart: periodStartFor(d.period, today(), getSettings().weekStartsOn) }),
  setProgress: (g: Goal, progress: number) => {
    const p = Math.max(0, Math.min(g.target, progress))
    const completed = p >= g.target
    return goalsBase.update(g.id, { progress: p, completed, completedAt: completed ? (g.completedAt ?? new Date().toISOString()) : undefined })
  },
  toggleComplete: (g: Goal) => goalsBase.update(g.id, g.completed
    ? { completed: false, completedAt: undefined, progress: Math.min(g.progress, g.target - 1 < 0 ? 0 : g.target - 1) }
    : { completed: true, completedAt: new Date().toISOString(), progress: g.target }),
}

/** Start daily and weekly goals again when their day or week is over. Safe to call often. */
export async function rollGoals() {
  for (const g of store.get('goals')) { const change = rollGoal(g, today(), getSettings().weekStartsOn); if (change) await goalsBase.update(g.id, change) }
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

/** Remove every record that came from the sample data set. Your own work is kept, with the subjects it uses. */
export async function removeSampleData() {
  const names: CollectionName[] = ['tasks', 'timetable', 'events', 'sessions', 'goals']
  const mine = names.flatMap(n => store.get(n) as Array<BaseEntity & { subjectId?: ID }>).filter(x => x.origin === 'user'), used = new Set(mine.map(x => x.subjectId))
  for (const s of store.get('subjects')) if (s.origin === 'sample' && used.has(s.id)) await repositories.subjects.update(s.id, { origin: 'user' })
  let n = 0
  for (const name of [...names, 'subjects'] as CollectionName[]) { n += await repositories[name].removeWhere((x: BaseEntity) => x.origin === 'sample'); await store.refresh(name) }
  dropLostTimer()
  return n
}
/** A timer whose session is gone has nothing to log to. Any other timer keeps running. */
function dropLostTimer() { const t = getTimer(); if (t && !store.get('sessions').some(s => s.id === t.sessionId)) timerActions.clear() }

/** Wipe all data (used by Settings → Reset). */
export async function clearAllData() {
  const names: CollectionName[] = ['tasks', 'timetable', 'events', 'sessions', 'goals', 'subjects']
  for (const name of names) { await repositories[name].removeWhere(() => true); await store.refresh(name) }
  dropLostTimer()
}

export function exportData() {
  const names: CollectionName[] = ['subjects', 'tasks', 'timetable', 'events', 'sessions', 'goals']
  return JSON.stringify({ app: 'margin', version: 1, exportedAt: new Date().toISOString(), data: Object.fromEntries(names.map(n => [n, store.get(n)])) }, null, 2)
}

export const countSample = () => (['tasks', 'timetable', 'events', 'sessions', 'goals', 'subjects'] as CollectionName[])
  .reduce((n, c) => n + (store.get(c) as BaseEntity[]).filter(x => x.origin === 'sample').length, 0)

export type { Subject, Task, TimetableSlot, CalendarEvent, StudySession, Goal }
/** Add the demonstration data set (skips anything already present). */
export async function loadSampleData() {
  const { buildSampleData } = await import('../data/sample')
  const s = buildSampleData()
  const names = ['subjects', 'timetable', 'tasks', 'events', 'sessions', 'goals'] as const
  for (const name of names) { await repositories[name].seed(s[name] as never); await store.refresh(name) }
}
