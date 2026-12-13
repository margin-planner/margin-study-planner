import type { CollectionName } from '../types'

/**
 * Translates between the app's camelCase records and the database's snake_case rows.
 * Most fields convert mechanically (dueDate ↔ due_date); a few have different names.
 */
export const TABLES: Record<CollectionName, string> = {
  subjects: 'subjects',
  tasks: 'tasks',
  timetable: 'timetable_slots',
  events: 'calendar_events',
  sessions: 'study_sessions',
  goals: 'goals',
}

const RENAMES: Record<CollectionName, Record<string, string>> = {
  subjects: {},
  tasks: {},
  timetable: { start: 'start_time', end: 'end_time' },
  events: { date: 'event_date', start: 'start_time', end: 'end_time' },
  sessions: { date: 'session_date', start: 'start_time' },
  goals: {},
}
const REVERSE = Object.fromEntries(
  Object.entries(RENAMES).map(([name, map]) => [name, Object.fromEntries(Object.entries(map).map(([a, b]) => [b, a]))]),
) as Record<CollectionName, Record<string, string>>

const TIME_COLUMNS = new Set(['start_time', 'end_time', 'due_time'])
const NUMERIC_COLUMNS = new Set(['target', 'progress'])
const SERVER_ONLY = new Set(['user_id'])
const NOT_PATCHABLE = new Set(['id', 'createdAt', 'updatedAt'])

const snake = (k: string) => k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

type Row = Record<string, unknown>

/** App record (or part of one) → database row. `undefined` becomes `null` so clearing a field is saved. */
export function toRow(name: CollectionName, obj: object, { patch = false } = {}): Row {
  const renames = RENAMES[name]
  const row: Row = {}
  for (const [k, v] of Object.entries(obj)) {
    if (patch && NOT_PATCHABLE.has(k)) continue
    row[renames[k] ?? snake(k)] = v === undefined ? null : v
  }
  return row
}

/** Database row → app record. Empty (null) columns are left out, matching the optional fields in the types. */
export function fromRow<T>(name: CollectionName, row: Row): T {
  const reverse = REVERSE[name]
  const out: Row = {}
  for (const [col, v] of Object.entries(row)) {
    if (SERVER_ONLY.has(col) || v === null || v === undefined) continue
    let value = v
    if (TIME_COLUMNS.has(col) && typeof v === 'string') value = v.slice(0, 5)   // "09:00:00" → "09:00"
    if (NUMERIC_COLUMNS.has(col)) value = Number(v)
    out[reverse[col] ?? camel(col)] = value
  }
  return out as T
}
