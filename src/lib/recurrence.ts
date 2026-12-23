import type { DateStr } from '../types'
import { addDaysStr, fromDateStr, startOfWeek, toDateStr } from './date'

/**
 * Repeating tasks. A rule is short text, so it is easy to store, compare and check:
 *   day:N            every N days
 *   week:N:1,3,5     every N weeks on those weekdays (0 = Sunday)
 *   month:N          every N months on the same day (short months use their last day)
 * Only one open occurrence exists at a time; finishing it creates the next one.
 */
export interface Repeat { unit: 'day' | 'week' | 'month'; every: number; days: number[] }

export function parseRepeat(rule: string): Repeat | null {
  const m = /^(day|week|month):([1-9]\d?)(?::([0-6](?:,[0-6])*))?$/.exec(rule)
  if (!m) return null
  const days = m[3] ? [...new Set(m[3].split(',').map(Number))].sort() : []
  if ((m[1] === 'week') !== days.length > 0) return null
  return { unit: m[1] as Repeat['unit'], every: Number(m[2]), days }
}
export const formatRepeat = (r: Repeat) => `${r.unit}:${r.every}${r.unit === 'week' ? ':' + [...new Set(r.days)].sort().join(',') : ''}`

/** `dayOfMonth` keeps "the 31st" from sliding to the 28th for good after February. */
function step(r: Repeat, from: DateStr, dayOfMonth: number): DateStr {
  if (r.unit === 'day') return addDaysStr(from, r.every)
  if (r.unit === 'month') {
    const d = fromDateStr(from), y = d.getFullYear(), m = d.getMonth() + r.every
    return toDateStr(new Date(y, m, Math.min(dayOfMonth, new Date(y, m + 1, 0).getDate())))
  }
  const day = fromDateStr(from).getDay(), order = (d: number) => (d + 6) % 7   // weeks count from Monday
  const later = r.days.filter(d => order(d) > order(day)).sort((a, b) => order(a) - order(b))[0]
  if (later !== undefined) return addDaysStr(from, order(later) - order(day))
  const monday = toDateStr(startOfWeek(fromDateStr(from), 1))
  return addDaysStr(monday, r.every * 7 + Math.min(...r.days.map(order)))
}

/** The next date after `from` that is not in the past, or null when the series has ended. */
export function nextDate(rule: string, from: DateStr, today: DateStr, until?: DateStr, dayOfMonth = fromDateStr(from).getDate()): DateStr | null {
  const r = parseRepeat(rule)
  if (!r) return null
  let d = step(r, from, dayOfMonth)
  for (let i = 0; d < today && i < 5000; i++) d = step(r, d, dayOfMonth)
  return until && d > until ? null : d
}

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function describeRepeat(rule: string): string {
  const r = parseRepeat(rule)
  if (!r) return ''
  const n = r.every === 1 ? '' : `${r.every} `, s = r.every === 1 ? '' : 's'
  if (r.unit === 'week') {
    if (r.every === 1 && r.days.length === 7) return 'Every day'
    if (r.every === 1 && r.days.join() === '1,2,3,4,5') return 'Weekdays'
    return `Every ${n}week${s} on ${[...r.days].sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map(d => NAMES[d]).join(', ')}`
  }
  return r.every === 1 ? `Every ${r.unit}` : `Every ${n}${r.unit}${s}`
}
