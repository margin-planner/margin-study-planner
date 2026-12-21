import type { CalendarEvent, StudySession, Subject, Task, TimetableSlot } from '../types'
import { addDays, fromDateStr, toDateStr, toMinutes, today } from './date'

/** Pure business logic. No React, no storage — easy to test and to move server-side later. */

export const studyMinutes = (s: StudySession) => Math.round(s.actualSeconds / 60)

export function minutesByDay(sessions: StudySession[], days: Date[]) {
  const map = new Map<string, number>()
  for (const s of sessions) if (s.actualSeconds > 0) map.set(s.date, (map.get(s.date) ?? 0) + studyMinutes(s))
  return days.map(d => ({ date: toDateStr(d), minutes: map.get(toDateStr(d)) ?? 0 }))
}

export function minutesBySubject(sessions: StudySession[], subjects: Subject[], from?: string, to?: string) {
  const m = new Map<string, number>()
  for (const s of sessions) {
    if (!s.actualSeconds) continue
    if (from && s.date < from) continue
    if (to && s.date > to) continue
    const k = s.subjectId ?? 'none'
    m.set(k, (m.get(k) ?? 0) + studyMinutes(s))
  }
  return [...m.entries()].map(([id, minutes]) => {
    const sub = subjects.find(x => x.id === id)
    return { id, name: sub?.name ?? 'No subject', color: sub?.color ?? '#8d867c', minutes }
  }).sort((a, b) => b.minutes - a.minutes)
}

export const lastNDays = (n: number, end = new Date()) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1))

export function taskStats(tasks: Task[]) {
  const t = today()
  const done = tasks.filter(x => x.completed).length
  const overdue = tasks.filter(x => !x.completed && x.dueDate && x.dueDate < t).length
  const dueToday = tasks.filter(x => !x.completed && x.dueDate === t).length
  return { total: tasks.length, done, pending: tasks.length - done, overdue, dueToday, rate: tasks.length ? done / tasks.length : 0 }
}

/** Completion rate per week for the last n weeks (by due date). */
export function completionTrend(tasks: Task[], weeks = 6) {
  const out: { label: string; rate: number; done: number; total: number }[] = []
  const now = new Date()
  for (let w = weeks - 1; w >= 0; w--) {
    const end = addDays(now, -w * 7), start = addDays(end, -6)
    const a = toDateStr(start), b = toDateStr(end)
    const inWeek = tasks.filter(t => t.dueDate && t.dueDate >= a && t.dueDate <= b)
    const done = inWeek.filter(t => t.completed).length
    out.push({ label: start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), rate: inWeek.length ? Math.round(done / inWeek.length * 100) : 0, done, total: inWeek.length })
  }
  return out
}

export function subjectProgress(subject: Subject, tasks: Task[], sessions: StudySession[]) {
  const own = tasks.filter(t => t.subjectId === subject.id)
  const done = own.filter(t => t.completed).length
  const weekStart = toDateStr(addDays(new Date(), -6))
  const weekMinutes = sessions.filter(s => s.subjectId === subject.id && s.date >= weekStart).reduce((a, s) => a + studyMinutes(s), 0)
  const totalMinutes = sessions.filter(s => s.subjectId === subject.id).reduce((a, s) => a + studyMinutes(s), 0)
  return { tasks: own.length, done, taskRate: own.length ? done / own.length : 0, weekMinutes, totalMinutes, targetRate: subject.weeklyTargetMinutes ? Math.min(1, weekMinutes / subject.weeklyTargetMinutes) : 0 }
}

/** Average minutes per weekday (Monday first), counting only the given days, including days without study. */
export function weekdayAverages(sessions: StudySession[], days: Date[]) {
  const minutes = Array(7).fill(0) as number[], count = Array(7).fill(0) as number[]
  for (const d of minutesByDay(sessions, days)) { const i = (fromDateStr(d.date).getDay() + 6) % 7; minutes[i] += d.minutes; count[i]++ }
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ label, minutes: count[i] ? Math.round(minutes[i] / count[i]) : 0 }))
}
/** Axis marks for a chart of minutes: round steps, never two marks with the same label. */
export function timeTicks(max: number) {
  const step = [15, 30, 60, 120, 180, 240, 300, 600, 1200].find(s => max / s <= 5) ?? Math.ceil(max / 300) * 60
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step)
}

/** Current streak: consecutive days (ending today or yesterday) with at least one study session. */
export function studyStreak(sessions: StudySession[]) {
  const days = new Set(sessions.filter(s => s.actualSeconds > 0).map(s => s.date))
  let d = new Date(), n = 0
  if (!days.has(toDateStr(d))) d = addDays(d, -1)
  while (days.has(toDateStr(d))) { n++; d = addDays(d, -1) }
  return n
}

export interface Block { id: string; title: string; start: string; end: string; subjectId?: string; kind: string; source: 'timetable' | 'event' | 'session'; ref: TimetableSlot | CalendarEvent | StudySession }

/** Everything with a time on a given date: recurring slots, timed events and PLANNED sessions (finished ones are history, shown on the Sessions page). */
export function blocksForDate(date: string, slots: TimetableSlot[], events: CalendarEvent[], sessions: StudySession[]): Block[] {
  const wd = fromDateStr(date).getDay()
  const out: Block[] = []
  for (const s of slots) if (s.weekday === wd) out.push({ id: s.id, title: s.title, start: s.start, end: s.end, subjectId: s.subjectId, kind: s.kind, source: 'timetable', ref: s })
  for (const e of events) if (e.date === date && !e.allDay && e.start && e.end) out.push({ id: e.id, title: e.title, start: e.start, end: e.end, subjectId: e.subjectId, kind: e.type, source: 'event', ref: e })
  for (const s of sessions) if (s.date === date && s.start && s.status === 'planned') {
    const st = toMinutes(s.start), end = st + s.plannedMinutes
    out.push({ id: s.id, title: s.title, start: s.start, end: `${String(Math.floor(Math.min(end, 1439) / 60)).padStart(2, '0')}:${String(Math.min(end, 1439) % 60).padStart(2, '0')}`, subjectId: s.subjectId, kind: 'session', source: 'session', ref: s })
  }
  return out.sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
}

/** IDs of blocks that overlap another block. */
export function conflicts(blocks: { id: string; start: string; end: string }[]) {
  const ids = new Set<string>()
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i], b = blocks[j]
    if (toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end)) { ids.add(a.id); ids.add(b.id) }
  }
  return ids
}

/** Lay out overlapping blocks side by side: returns lane index and lane count per block. */
export function layoutLanes<T extends { id: string; start: string; end: string }>(blocks: T[]) {
  const sorted = [...blocks].sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
  const res = new Map<string, { lane: number; lanes: number }>()
  let group: T[] = [], groupEnd = -1, lanes: number[] = []
  const flush = () => { const n = Math.max(1, ...group.map(g => res.get(g.id)!.lane + 1)); group.forEach(g => { res.get(g.id)!.lanes = n }); group = []; lanes = [] }
  for (const b of sorted) {
    const s = toMinutes(b.start), e = toMinutes(b.end)
    if (group.length && s >= groupEnd) flush()
    let lane = lanes.findIndex(end => end <= s)
    if (lane < 0) { lane = lanes.length; lanes.push(e) } else lanes[lane] = e
    res.set(b.id, { lane, lanes: 1 }); group.push(b); groupEnd = Math.max(groupEnd, e)
  }
  if (group.length) flush()
  return res
}

export const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 } as const
