import type { CalendarEvent, Task, TimetableSlot } from '../types'
import { addDaysStr, fromDateStr, toDateStr, toMinutes } from './date'

/**
 * Calendar files (.ics, RFC 5545). Margin stores local wall-clock times, so:
 *  - export: single events are written in UTC, so other calendars show the right moment;
 *    the weekly timetable is written without a zone ("9:00 wherever you are"), so clock
 *    changes don't shift lessons;
 *  - import: UTC and named time zones are converted to this device's local time.
 */
const pad = (n: number) => String(n).padStart(2, '0')
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
const unesc = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c: string) => c === 'n' || c === 'N' ? '\n' : c)
const compact = (d: string) => d.replace(/-/g, '')
const local = (date: string, time: string) => { const d = fromDateStr(date); d.setMinutes(toMinutes(time)); return d }
const utc = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`
/** Lines are at most 75 bytes; longer ones continue after a line break and a space. */
function fold(line: string) {
  const bytes = new TextEncoder(), out: string[] = []
  let cur = '', size = 0
  for (const ch of line) { const n = bytes.encode(ch).length; if (size + n > 73) { out.push(cur); cur = ' '; size = 1 } cur += ch; size += n }
  return [...out, cur].join('\r\n')
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
export function toIcs(data: { events: CalendarEvent[]; tasks: Task[]; timetable: TimetableSlot[] }, today: string, now = new Date()): string {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Margin//Study planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Margin']
  const add = (id: string, title: string, lines: string[], notes?: string, place?: string) => out.push('BEGIN:VEVENT', `UID:${id}@margin`, `DTSTAMP:${utc(now)}`, ...lines, `SUMMARY:${esc(title)}`, ...(notes ? [`DESCRIPTION:${esc(notes)}`] : []), ...(place ? [`LOCATION:${esc(place)}`] : []), 'END:VEVENT')
  for (const e of data.events) add(e.id, e.title, [...(e.allDay || !e.start || !e.end
    ? [`DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(addDaysStr(e.date, 1))}`]
    : [`DTSTART:${utc(local(e.date, e.start))}`, `DTEND:${utc(local(e.date, e.end))}`]), `CATEGORIES:${e.type.toUpperCase()}`], e.notes, e.location)
  for (const t of data.tasks) if (!t.completed && t.dueDate) add(t.id, `Due: ${t.title}`, t.dueTime
    ? [`DTSTART:${utc(local(t.dueDate, t.dueTime))}`, `DTEND:${utc(local(t.dueDate, t.dueTime))}`]
    : [`DTSTART;VALUE=DATE:${compact(t.dueDate)}`, `DTEND;VALUE=DATE:${compact(addDaysStr(t.dueDate, 1))}`], t.notes)
  for (const s of data.timetable) {
    const first = addDaysStr(today, (s.weekday - fromDateStr(today).getDay() + 7) % 7), at = (t: string) => `${compact(first)}T${t.replace(':', '')}00`
    add(s.id, s.title, [`DTSTART:${at(s.start)}`, `DTEND:${at(s.end)}`, `RRULE:FREQ=WEEKLY;BYDAY=${DAYS[s.weekday]}`], undefined, s.location)
  }
  return [...out, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}

export interface IcsEvent { uid: string; title: string; type: CalendarEvent['type']; date: string; allDay: boolean; start?: string; end?: string; location?: string; notes?: string }
export interface IcsResult { events: IcsEvent[]; skipped: number }
interface Prop { value: string; params: Record<string, string> }
interface Moment { at: Date; allDay: boolean }

/** What a clock in `zone` shows at `at`, as if it were UTC. */
function wallClock(at: number, zone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map(x => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}
function moment(p?: Prop): Moment | null {
  const m = p && /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(p.value.trim())
  if (!m) return null
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4] ?? 0, m[5] ?? 0].map(Number)
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate() || h > 23 || mi > 59) return null
  if (m[4] === undefined) return { at: new Date(y, mo - 1, d), allDay: true }
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  if (m[7]) return { at: new Date(asUtc), allDay: false }
  const zone = p.params.TZID?.replace(/^"|"$/g, '')
  if (zone) try {
    let t = asUtc - (wallClock(asUtc, zone) - asUtc)
    t = asUtc - (wallClock(t, zone) - t)          // once more, for days on which the clocks change
    return { at: new Date(t), allDay: false }
  } catch { /* a zone this browser doesn't know (e.g. an Outlook name): read it as local time */ }
  return { at: new Date(y, mo - 1, d, h, mi), allDay: false }
}
function duration(v: string) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(v.trim())
  return m ? ((Number(m[1] ?? 0) * 7 + Number(m[2] ?? 0)) * 1440 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0)) * 60_000 : 0
}

const HORIZON_DAYS = 200, MOST = 300
/** Dates of a repeating event, or null for a rule this reader doesn't support (then only the first is imported). */
function repeats(rule: string, first: Date, today: string): Date[] | null {
  const r = Object.fromEntries(rule.split(';').map(x => x.split('=') as [string, string])), every = Math.max(1, Number(r.INTERVAL ?? 1) || 1)
  if (!['DAILY', 'WEEKLY'].includes(r.FREQ) || Object.keys(r).some(k => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST'].includes(k))) return null
  const days = r.BYDAY ? r.BYDAY.split(',').map(d => DAYS.indexOf(d)) : [first.getDay()]
  if (days.includes(-1) || (r.FREQ === 'DAILY' && r.BYDAY)) return null
  const until = r.UNTIL ? moment({ value: r.UNTIL, params: {} }) : null, stop = addDaysStr(today, HORIZON_DAYS), count = Number(r.COUNT ?? 0), out: Date[] = []
  const weekOf = (d: Date) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 3) / 7)
  let seen = 0
  for (let i = 0; i < 20_000 && out.length < MOST; i++) {
    const d = new Date(first); d.setDate(d.getDate() + i)
    if (toDateStr(d) > stop || (until && d.getTime() > until.at.getTime() + (until.allDay ? 864e5 - 1 : 0))) break
    if (r.FREQ === 'DAILY' ? i % every : !days.includes(d.getDay()) || (weekOf(d) - weekOf(first)) % every) continue
    if (count && ++seen > count) break
    if (toDateStr(d) >= addDaysStr(today, -31)) out.push(d)
  }
  return out
}

export function readIcs(text: string, today: string): IcsResult {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("That isn't a calendar file (.ics).")
  const events: IcsEvent[] = []
  let skipped = 0, cur: Record<string, Prop[]> | null = null, inner = 0
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^;:"]*))*):(.*)$/.exec(line)
    if (!m) continue
    const name = m[1].toUpperCase(), value = m[3]
    if (name === 'BEGIN' && value.toUpperCase() === 'VEVENT') { cur = {}; inner = 0; continue }
    if (!cur) continue
    if (name === 'BEGIN') { inner++; continue }
    if (name === 'END' && value.toUpperCase() !== 'VEVENT') { inner--; continue }
    if (name !== 'END') { if (!inner) (cur[name] ??= []).push({ value, params: Object.fromEntries([...m[2].matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)].map(x => [x[1].toUpperCase(), x[2]])) }); continue }
    const p = cur, one = (k: string) => p[k]?.[0]; cur = null
    const from = moment(one('DTSTART')), title = unesc(one('SUMMARY')?.value ?? '').trim().slice(0, 200)
    if (!from || !title || one('STATUS')?.value.toUpperCase() === 'CANCELLED') { skipped++; continue }
    const to = moment(one('DTEND')), length = to ? to.at.getTime() - from.at.getTime() : one('DURATION') ? duration(one('DURATION')!.value) : 0
    const words = `${one('CATEGORIES')?.value ?? ''} ${title}`, type: IcsEvent['type'] = /\b(exam|midterm|final|quiz|test)\b/i.test(words) ? 'exam' : /\b(assignment|deadline|due|homework|submission)\b/i.test(words) ? 'assignment' : /\bstudy\b/i.test(words) ? 'study' : 'event'
    const dates = one('RRULE') ? repeats(one('RRULE')!.value, from.at, today) : [from.at]
    if (!dates) skipped++
    const except = new Set((p.EXDATE ?? []).flatMap(x => x.value.split(',').map(v => moment({ ...x, value: v })?.at.getTime())))
    for (const d of dates ?? [from.at]) {
      if (except.has(d.getTime())) continue
      const end = new Date(d.getTime() + length), start = `${pad(d.getHours())}:${pad(d.getMinutes())}`, date = toDateStr(d)
      let stop = `${pad(end.getHours())}:${pad(end.getMinutes())}`
      if (toDateStr(end) !== date) stop = '23:59'                                   // Margin's events stay within one day
      if (stop <= start) stop = start >= '23:30' ? '23:59' : `${pad(Math.floor((toMinutes(start) + 30) / 60))}:${pad((toMinutes(start) + 30) % 60)}`
      const allDay = from.allDay || start === '23:59'
      events.push({ uid: `${one('UID')?.value ?? title}|${date}|${allDay ? '' : start}`, title, type, date, allDay, ...(allDay ? {} : { start, end: stop }), location: unesc(one('LOCATION')?.value ?? '').trim().slice(0, 200) || undefined, notes: unesc(one('DESCRIPTION')?.value ?? '').trim().slice(0, 10_000) || undefined })
    }
  }
  return { events, skipped }
}
