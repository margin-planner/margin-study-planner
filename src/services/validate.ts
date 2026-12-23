import type { CollectionName, Collections } from '../types'
import { parseRepeat } from '../lib/recurrence'

/**
 * One description of what a valid record looks like. Used for files people import, for rows
 * coming from the account and before anything is saved. The limits match the database's
 * (supabase/migrations/0002), so a record accepted here is not refused there.
 */
/** Off while reading rows that are already in the account: a record that is only too long must stay visible. */
let sizes = true
type Check = (v: unknown) => boolean
interface Field { check: Check; optional?: boolean }

const text = (max: number, min = 0): Check => v => typeof v === 'string' && (!sizes || v.length <= max) && v.trim().length >= min
const oneOf = (...xs: unknown[]): Check => v => xs.includes(v)
const num = (min: number, max: number, whole = true): Check => v => typeof v === 'number' && Number.isFinite(v) && v >= min && (!sizes || v <= max) && (!whole || Number.isInteger(v))
const bool: Check = v => typeof v === 'boolean'
const time: Check = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const date: Check = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d))
  return y >= 1900 && y <= 2200 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d
}
const stamp: Check = v => typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v))
const id: Check = text(64, 1)
const req = (check: Check): Field => ({ check })
const opt = (check: Check): Field => ({ check, optional: true })

const base = { id: req(id), origin: req(oneOf('sample', 'user')), createdAt: req(stamp), updatedAt: req(stamp) }
const history: Check = v => Array.isArray(v) && v.length <= 60 && v.every(h => h && date(h.start) && num(0, 1e9, false)(h.progress) && num(0, 1e9, false)(h.target))

export const LIMITS = { title: 200, notes: 10_000, short: 120, name: 80, description: 2_000 } as const

const FIELDS: Record<CollectionName, Record<string, Field>> = {
  subjects: { ...base, name: req(text(LIMITS.name, 1)), code: opt(text(40)), description: opt(text(LIMITS.description)), color: req(v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)), weeklyTargetMinutes: req(num(0, 10_080)), importance: opt(oneOf(1, 2, 3)) },
  tasks: { ...base, title: req(text(LIMITS.title, 1)), notes: opt(text(LIMITS.notes)), subjectId: opt(id), priority: req(oneOf('low', 'medium', 'high', 'urgent')), category: req(oneOf('assignment', 'reading', 'revision', 'project', 'exam-prep', 'admin')), dueDate: opt(date), dueTime: opt(time), completed: req(bool), completedAt: opt(stamp), estimateMinutes: opt(num(1, 6_000)), repeat: opt(v => typeof v === 'string' && parseRepeat(v) !== null), repeatUntil: opt(date), seriesId: opt(id) },
  timetable: { ...base, title: req(text(LIMITS.title, 1)), subjectId: opt(id), kind: req(oneOf('class', 'study', 'lab', 'tutorial')), weekday: req(num(0, 6)), start: req(time), end: req(time), location: opt(text(LIMITS.title)) },
  events: { ...base, title: req(text(LIMITS.title, 1)), type: req(oneOf('exam', 'assignment', 'study', 'event')), date: req(date), allDay: req(bool), start: opt(time), end: opt(time), subjectId: opt(id), location: opt(text(LIMITS.title)), notes: opt(text(LIMITS.notes)) },
  sessions: { ...base, title: req(text(LIMITS.title, 1)), subjectId: opt(id), date: req(date), start: opt(time), plannedMinutes: req(num(1, 1_440)), actualSeconds: req(num(0, 604_800)), status: req(oneOf('planned', 'completed')), completedAt: opt(stamp), notes: opt(text(LIMITS.notes)) },
  goals: { ...base, title: req(text(LIMITS.title, 1)), period: req(oneOf('daily', 'weekly', 'long-term')), target: req(num(0.01, 1e9, false)), progress: req(num(0, 1e9, false)), unit: req(text(40)), dueDate: opt(date), subjectId: opt(id), completed: req(bool), completedAt: opt(stamp), periodStart: opt(date), history: opt(history) },
}

export type Checked<T> = { ok: true; record: T } | { ok: false; why: string }

/** Check one record. Unknown fields are dropped; empty optional fields are left out. */
export function checkRecord<K extends CollectionName>(name: K, value: unknown, stored = false): Checked<Collections[K]> {
  sizes = !stored
  try { return check(name, value) } finally { sizes = true }
}
function check<K extends CollectionName>(name: K, value: unknown): Checked<Collections[K]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, why: 'not a record' }
  const from = value as Record<string, unknown>, out: Record<string, unknown> = {}
  for (const [key, f] of Object.entries(FIELDS[name])) {
    const v = from[key]
    if (v === undefined || v === null) { if (f.optional) continue; return { ok: false, why: `“${key}” is missing` } }
    if (!f.check(v)) { if (!sizes && f.optional) continue; return { ok: false, why: `“${key}” isn't valid` } }   // (stored: better a task without its impossible date than no task)
    out[key] = v
  }
  const start = out.start as string | undefined, end = out.end as string | undefined
  if ((name === 'timetable' || name === 'events') && start && end && end <= start) return { ok: false, why: 'it ends before it starts' }
  if (name === 'events' && !out.allDay && (!start || !end)) return { ok: false, why: 'a timed event needs a start and an end' }
  return { ok: true, record: out as unknown as Collections[K] }
}
