import type { BaseEntity, CollectionName, GoalPeriodResult } from '../types'

export type Rec = BaseEntity & Record<string, unknown>

/** Fields that only make sense together, so they are never mixed from two versions. */
const GROUPS: Record<CollectionName, string[][]> = {
  subjects: [],
  tasks: [['completed', 'completedAt'], ['dueDate', 'dueTime'], ['repeat', 'repeatUntil', 'seriesId']],
  timetable: [['weekday', 'start', 'end']],
  events: [['date', 'allDay', 'start', 'end']],
  sessions: [['status', 'actualSeconds', 'completedAt']],
  goals: [['period', 'target', 'progress', 'completed', 'completedAt', 'periodStart']],
}
const SKIP = new Set(['id', 'createdAt', 'updatedAt'])

const norm = (v: unknown) => v === null || v === '' ? undefined : v
export const eq = (a: unknown, b: unknown) => {
  const x = norm(a), y = norm(b)
  return x === y || (typeof x === 'object' && typeof y === 'object' && JSON.stringify(x) === JSON.stringify(y))
}
const keysOf = (...rs: object[]) => [...new Set(rs.flatMap(r => Object.keys(r)))].filter(k => !SKIP.has(k))

/** Fields whose value differs between two versions of a record. */
export const changedFields = (a: object, b: object) => keysOf(a, b).filter(k => !eq((a as Rec)[k], (b as Rec)[k]))
export const same = (a: object, b: object) => changedFields(a, b).length === 0

/** Earlier goal periods from both versions; for the same period the better result is kept. */
export function joinHistory(a: GoalPeriodResult[] = [], b: GoalPeriodResult[] = []) {
  const m = new Map<string, GoalPeriodResult>()
  for (const h of [...a, ...b]) { const old = m.get(h.start); if (!old || h.progress > old.progress) m.set(h.start, h) }
  return [...m.values()].sort((x, y) => x.start.localeCompare(y.start)).slice(-60)
}

export interface Merged { record: Rec; contested: string[] }

/**
 * Three-way merge. `base` is the version both sides started from.
 * A field changed on one side only is taken from that side. A field changed differently on
 * both sides is contested: the record keeps `theirs` (already in the account) and the caller
 * keeps `mine` until the person chooses.
 */
export function merge(name: CollectionName, base: Partial<Rec>, mine: Rec, theirs: Rec): Merged {
  const record: Rec = { ...theirs }, contested: string[] = []
  const take = (k: string) => { if (norm(mine[k]) === undefined) delete record[k]; else record[k] = mine[k] }
  const done = new Set<string>()
  const decide = (group: string[]) => {
    group.forEach(k => done.add(k))
    const differs = (a: object, b: object) => group.some(k => !eq((a as Rec)[k], (b as Rec)[k]))
    if (!differs(mine, theirs) || !differs(base, mine)) return
    if (!differs(base, theirs)) return group.forEach(take)
    // both finished it, at slightly different moments: nothing to ask about
    if (group.every(k => k === 'completedAt' || eq(mine[k], theirs[k]))) return
    contested.push(...group.filter(k => !eq(mine[k], theirs[k])))
  }
  if (name === 'goals') {
    done.add('history')
    const a = (mine.periodStart as string) ?? '', b = (theirs.periodStart as string) ?? ''
    const history = joinHistory(mine.history as GoalPeriodResult[], theirs.history as GoalPeriodResult[])
    if (a !== b && mine.period === theirs.period && mine.period !== 'long-term') {
      // One device already moved on to a new day or week: that one is current, the other is history.
      const newer = a > b ? mine : theirs, older = a > b ? theirs : mine
      for (const k of ['progress', 'completed', 'completedAt', 'periodStart']) { done.add(k); if (norm(newer[k]) === undefined) delete record[k]; else record[k] = newer[k] }
      if (older.periodStart) history.splice(0, history.length, ...joinHistory(history, [{ start: older.periodStart as string, progress: older.progress as number, target: older.target as number }]))
      decide(['target'])
      done.add('period')
    }
    if (history.length) record.history = history; else delete record.history
  }
  for (const g of GROUPS[name]) if (!g.some(k => done.has(k))) decide(g)
  for (const k of keysOf(base, mine, theirs)) if (!done.has(k)) decide([k])
  return { record, contested }
}
