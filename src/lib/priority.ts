import type { CalendarEvent, Subject, Task } from '../types'
import { daysBetween, formatDuration, relativeDay, toMinutes } from './date'

/**
 * "What should I do now?" Plain rules, no AI: each reason adds points, and the reasons are
 * shown, so it is always clear why something is on top.
 */
export interface Suggestion { task: Task; score: number; reasons: string[] }

export function suggest(tasks: Task[], subjects: Subject[], events: CalendarEvent[], today: string, nowMinutes = 0): Suggestion[] {
  const subject = new Map(subjects.map(s => [s.id, s]))
  return tasks.filter(t => !t.completed).map(task => {
    let score = 0
    const why: [number, string][] = [], add = (points: number, reason: string) => { score += points; if (reason) why.push([points, reason]) }
    if (task.dueDate) {
      const days = daysBetween(today, task.dueDate)
      if (days < 0) add(50 - Math.min(20, -days - 1), days === -1 ? 'Due yesterday' : `${-days} days overdue`)
      else if (days === 0) add(task.dueTime && toMinutes(task.dueTime) - nowMinutes < 180 ? 48 : 42, task.dueTime ? 'Due in the next hours' : 'Due today')
      else if (days <= 7) add(36 - days * 4, `Due ${relativeDay(task.dueDate).replace('Tomorrow', 'tomorrow')}`)
      else add(Math.max(0, 8 - days / 4), '')
    }
    const p = { urgent: 28, high: 18, medium: 8, low: 0 }[task.priority]
    add(p, p >= 18 ? `${task.priority[0].toUpperCase()}${task.priority.slice(1)} priority` : '')
    const s = task.subjectId ? subject.get(task.subjectId) : undefined
    if (s?.importance === 3) add(8, `${s.name} matters most to you`)
    if (s?.importance === 1) add(-6, '')
    const exam = s && events.filter(e => e.type === 'exam' && e.subjectId === s.id && e.date >= today && daysBetween(today, e.date) <= 14).sort((a, b) => a.date.localeCompare(b.date))[0]
    if (exam && s) { const d = daysBetween(today, exam.date); add((task.category === 'exam-prep' || task.category === 'revision' ? 24 : 12) - d, `${s.name} exam ${d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}`) }
    if (task.estimateMinutes) {
      if (task.estimateMinutes <= 20) add(5, `Quick: ${formatDuration(task.estimateMinutes)}`)
      else if (task.estimateMinutes >= 120 && task.dueDate && daysBetween(today, task.dueDate) <= 4) add(10, `Needs about ${formatDuration(task.estimateMinutes)}`)
    }
    return { task, score, reasons: why.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]) }
  }).sort((a, b) => b.score - a.score || (a.task.dueDate ?? '9').localeCompare(b.task.dueDate ?? '9') || a.task.createdAt.localeCompare(b.task.createdAt))
}
