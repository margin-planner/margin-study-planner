import type { DateStr, TimeStr } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date as YYYY-MM-DD (never via toISOString, which is UTC). */
export const toDateStr = (d: Date): DateStr => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** Parse YYYY-MM-DD as a local date (date-only strings would otherwise parse as UTC). */
export const fromDateStr = (s: DateStr): Date => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const today = (): DateStr => toDateStr(new Date())
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const addDaysStr = (s: DateStr, n: number) => toDateStr(addDays(fromDateStr(s), n))
export const startOfWeek = (d: Date, weekStartsOn: 0 | 1 = 1) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diff = (x.getDay() - weekStartsOn + 7) % 7
  return addDays(x, -diff)
}
export const weekDays = (anchor: Date, weekStartsOn: 0 | 1 = 1) => {
  const s = startOfWeek(anchor, weekStartsOn)
  return Array.from({ length: 7 }, (_, i) => addDays(s, i))
}
export const sameDay = (a: Date, b: Date) => toDateStr(a) === toDateStr(b)
export const daysBetween = (a: DateStr, b: DateStr) => Math.round((fromDateStr(b).getTime() - fromDateStr(a).getTime()) / 86400000)

export const toMinutes = (t: TimeStr) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const fromMinutes = (m: number): TimeStr => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`
export const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() }

export const formatTime = (t: TimeStr, fmt: '12h' | '24h' = '12h') => {
  if (fmt === '24h') return t
  const m = toMinutes(t), h = Math.floor(m / 60), mm = m % 60
  return `${h % 12 || 12}${mm ? ':' + pad(mm) : ''}${h < 12 ? 'am' : 'pm'}`
}
export const formatDate = (s: DateStr, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  fromDateStr(s).toLocaleDateString(undefined, opts)

export const formatDuration = (minutes: number) => {
  const m = Math.round(minutes)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h}h ${r}m` : `${h}h`
}
export const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`
}

/** Human label for how far away a due date is. */
export const relativeDay = (s: DateStr) => {
  const n = daysBetween(today(), s)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n < 0) return `${-n} days overdue`
  if (n < 7) return fromDateStr(s).toLocaleDateString(undefined, { weekday: 'long' })
  return formatDate(s, { day: 'numeric', month: 'short' })
}

/** The same, inside a sentence: "due tomorrow", but "due Monday" and "due Apr 20". */
export const relativeDayInline = (s: DateStr) => relativeDay(s).replace(/^(Today|Tomorrow|Yesterday)$/, w => w.toLowerCase())

export const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

export const monthMatrix = (anchor: Date, weekStartsOn: 0 | 1 = 1) => {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const start = startOfWeek(first, weekStartsOn)
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const total = Math.ceil(((last.getTime() - start.getTime()) / 86400000 + 1) / 7) * 7
  return Array.from({ length: total }, (_, i) => addDays(start, i))
}
