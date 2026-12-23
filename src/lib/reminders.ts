import type { CalendarEvent, Settings, StudySession, Task } from '../types'
import { formatTime, toMinutes, toDateStr } from './date'

/** Which reminders are due right now. Each has a key, so it is shown once. */
export interface Reminder { key: string; title: string; body: string; go: 'tasks' | 'calendar' | 'sessions' | 'overview' }
const DAY = 1440

export function dueReminders(now: Date, s: Settings, tasks: Task[], events: CalendarEvent[], sessions: StudySession[]): Reminder[] {
  const out: Reminder[] = [], today = toDateStr(now), tomorrow = toDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const minute = now.getHours() * 60 + now.getMinutes(), lead = s.notifications.reminderLeadMinutes
  /** Minutes until a moment today or tomorrow; null when it is further away or in the past. */
  const until = (date: string, time: string) => { const d = date === today ? 0 : date === tomorrow ? DAY : null; if (d === null) return null; const m = d + toMinutes(time) - minute; return m >= 0 ? m : null }
  const near = (date: string, time: string) => { const m = until(date, time); return m !== null && m <= lead ? m : null }
  const inWords = (m: number) => m === 0 ? 'now' : m < 60 ? `in ${m} min` : m < DAY ? `in ${Math.round(m / 60)} h` : 'tomorrow'
  if (s.notifications.deadlines) {
    for (const t of tasks) if (!t.completed && t.dueDate && t.dueTime) { const m = near(t.dueDate, t.dueTime); if (m !== null) out.push({ key: `t:${t.id}:${t.dueDate}:${t.dueTime}`, title: t.title, body: `Due ${inWords(m)}, at ${formatTime(t.dueTime, s.timeFormat)}`, go: 'tasks' }) }
    for (const e of events) if ((e.type === 'exam' || e.type === 'assignment') && !e.allDay && e.start) { const m = near(e.date, e.start); if (m !== null) out.push({ key: `e:${e.id}:${e.date}:${e.start}`, title: e.title, body: `${e.type === 'exam' ? 'Exam starts' : 'Due'} ${inWords(m)}, at ${formatTime(e.start, s.timeFormat)}`, go: 'calendar' }) }
  }
  if (s.notifications.sessions) for (const x of sessions) if (x.status === 'planned' && x.start) { const m = near(x.date, x.start); if (m !== null) out.push({ key: `s:${x.id}:${x.date}:${x.start}`, title: x.title, body: `Study session starts ${inWords(m)}`, go: 'sessions' }) }
  if (s.notifications.dailySummary && minute >= 5 * 60) {
    const due = tasks.filter(t => !t.completed && t.dueDate === today).length, late = tasks.filter(t => !t.completed && t.dueDate && t.dueDate < today).length, exams = events.filter(e => e.type === 'exam' && e.date === today).length
    const parts = [due && `${due} task${due === 1 ? '' : 's'} due`, late && `${late} overdue`, exams && `${exams} exam${exams === 1 ? '' : 's'}`].filter(Boolean)
    out.push({ key: `d:${today}`, title: 'Your day', body: parts.length ? parts.join(', ') : 'Nothing due today', go: 'overview' })
  }
  return out
}
