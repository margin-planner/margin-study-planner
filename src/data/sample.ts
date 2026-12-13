import type { CalendarEvent, Goal, StudySession, Subject, Task, TimetableSlot } from '../types'
import { addDaysStr, today, toDateStr, addDays, startOfWeek } from '../lib/date'

/**
 * Demonstration data. Every record is tagged origin: 'sample' so it can be told apart
 * from the user's own data and removed in one step (Settings → Data).
 * Dates are generated relative to today so the demo always looks current.
 */

export const SUBJECT_COLORS = ['#3445e8', '#0f8f7e', '#d0652a', '#b8407a', '#7458e8', '#2b86c9', '#a98a12', '#4f6b2c'] as const

const stamp = (id: string) => ({ id, origin: 'sample' as const, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })

export function buildSampleData() {
  const t = today()
  const d = (n: number) => addDaysStr(t, n)

  const subjects: Subject[] = [
    { ...stamp('s-bio'), name: 'Cell Biology', code: 'BIO 201', color: SUBJECT_COLORS[1], weeklyTargetMinutes: 360, description: 'Membranes, signalling and the cell cycle. Lab report every second week.' },
    { ...stamp('s-calc'), name: 'Calculus II', code: 'MATH 152', color: SUBJECT_COLORS[0], weeklyTargetMinutes: 420, description: 'Integration techniques, sequences and series. Weekly problem sets.' },
    { ...stamp('s-chem'), name: 'Organic Chemistry', code: 'CHEM 230', color: SUBJECT_COLORS[2], weeklyTargetMinutes: 360, description: 'Reaction mechanisms and synthesis. Midterm worth 30%.' },
    { ...stamp('s-hist'), name: 'Modern History', code: 'HIST 110', color: SUBJECT_COLORS[3], weeklyTargetMinutes: 240, description: 'Europe 1870–1945. Seminar readings and a 3,000-word essay.' },
    { ...stamp('s-lit'), name: 'World Literature', code: 'ENG 204', color: SUBJECT_COLORS[4], weeklyTargetMinutes: 240, description: 'Novels in translation, close reading, response journals.' },
    { ...stamp('s-phys'), name: 'Physics I', code: 'PHYS 140', color: SUBJECT_COLORS[5], weeklyTargetMinutes: 300, description: 'Mechanics and energy. Lab on Thursdays.' },
  ]

  const slot = (id: string, subjectId: string, title: string, weekday: number, start: string, end: string, kind: TimetableSlot['kind'], location?: string): TimetableSlot =>
    ({ ...stamp(id), subjectId, title, weekday, start, end, kind, location })
  const timetable: TimetableSlot[] = [
    slot('tt1', 's-calc', 'Calculus II lecture', 1, '09:00', '10:30', 'class', 'Hall B'),
    slot('tt2', 's-bio', 'Cell Biology lecture', 1, '11:00', '12:30', 'class', 'Science 104'),
    slot('tt3', 's-lit', 'Literature seminar', 1, '14:00', '15:30', 'tutorial', 'Arts 2.12'),
    slot('tt4', 's-chem', 'Organic Chemistry lecture', 2, '10:00', '11:30', 'class', 'Chem 1'),
    slot('tt5', 's-hist', 'History lecture', 2, '13:00', '14:30', 'class', 'Hall A'),
    slot('tt6', 's-calc', 'Problem set study block', 2, '16:00', '17:30', 'study', 'Library L3'),
    slot('tt7', 's-calc', 'Calculus II lecture', 3, '09:00', '10:30', 'class', 'Hall B'),
    slot('tt8', 's-bio', 'Biology lab', 3, '13:00', '16:00', 'lab', 'Lab 2'),
    slot('tt9', 's-phys', 'Physics lecture', 4, '09:30', '11:00', 'class', 'Physics 01'),
    slot('tt10', 's-chem', 'Chemistry tutorial', 4, '11:30', '12:30', 'tutorial', 'Chem 3'),
    slot('tt11', 's-phys', 'Physics lab', 4, '14:00', '16:00', 'lab', 'Lab 4'),
    slot('tt12', 's-hist', 'Essay writing block', 4, '16:30', '18:00', 'study', 'Library L2'),
    slot('tt13', 's-bio', 'Cell Biology lecture', 5, '11:00', '12:30', 'class', 'Science 104'),
    slot('tt14', 's-lit', 'Reading block', 5, '14:00', '15:30', 'study', 'Café'),
    slot('tt15', 's-chem', 'Mechanism revision', 6, '10:00', '11:30', 'study', 'Home'),
  ]

  const task = (id: string, title: string, subjectId: string | undefined, priority: Task['priority'], category: Task['category'], due: number | undefined, completed = false, notes?: string): Task =>
    ({ ...stamp(id), title, subjectId, priority, category, dueDate: due === undefined ? undefined : d(due), completed, completedAt: completed ? new Date(Date.now() - 864e5).toISOString() : undefined, notes })
  const tasks: Task[] = [
    task('t1', 'Problem set 7 — integration by parts', 's-calc', 'high', 'assignment', 1, false, 'Questions 1–14. Show working for 9 and 12.'),
    task('t2', 'Lab report: osmosis in potato cells', 's-bio', 'urgent', 'assignment', 0),
    task('t3', 'Read chapter 12: alkenes', 's-chem', 'medium', 'reading', 2),
    task('t4', 'Essay outline — causes of WWI', 's-hist', 'high', 'project', 4, false, 'Three arguments, two primary sources each.'),
    task('t5', 'Response journal: Things Fall Apart', 's-lit', 'medium', 'assignment', 3),
    task('t6', 'Flashcards: reaction mechanisms', 's-chem', 'medium', 'revision', 6),
    task('t7', 'Physics lab pre-reading', 's-phys', 'low', 'reading', 5),
    task('t8', 'Midterm revision plan', 's-chem', 'high', 'exam-prep', 7),
    task('t9', 'Email tutor about extension', undefined, 'low', 'admin', 1),
    task('t10', 'Series convergence practice', 's-calc', 'medium', 'revision', 9),
    task('t11', 'Problem set 6', 's-calc', 'high', 'assignment', -6, true),
    task('t12', 'Read pages 40–92', 's-lit', 'medium', 'reading', -3, true),
    task('t13', 'Cell cycle diagram', 's-bio', 'low', 'revision', -2, true),
    task('t14', 'History seminar reading', 's-hist', 'medium', 'reading', -1, true),
    task('t15', 'Kinematics worksheet', 's-phys', 'medium', 'assignment', -1, false),
    task('t16', 'Register for spring modules', undefined, 'medium', 'admin', 11),
    task('t17', 'Group project: proposal draft', 's-bio', 'high', 'project', 12),
    task('t18', 'Past paper — 2024 Calculus', 's-calc', 'high', 'exam-prep', 14),
  ]

  const ev = (id: string, title: string, type: CalendarEvent['type'], day: number, allDay: boolean, subjectId?: string, start?: string, end?: string, location?: string): CalendarEvent =>
    ({ ...stamp(id), title, type, date: d(day), allDay, subjectId, start, end, location })
  const events: CalendarEvent[] = [
    ev('e1', 'Organic Chemistry midterm', 'exam', 8, false, 's-chem', '10:00', '12:00', 'Exam Hall 2'),
    ev('e2', 'Calculus II quiz', 'exam', 3, false, 's-calc', '09:00', '09:45', 'Hall B'),
    ev('e3', 'History essay due', 'assignment', 15, true, 's-hist'),
    ev('e4', 'Biology lab report due', 'assignment', 0, true, 's-bio'),
    ev('e5', 'Study group — Chemistry', 'study', 5, false, 's-chem', '17:00', '18:30', 'Library room 4'),
    ev('e6', 'Physics final', 'exam', 21, false, 's-phys', '13:00', '16:00', 'Sports Hall'),
    ev('e7', 'Careers fair', 'event', 10, false, undefined, '12:00', '15:00', 'Student Union'),
    ev('e8', 'Literature presentation', 'assignment', 6, false, 's-lit', '14:00', '14:20', 'Arts 2.12'),
  ]

  // Three weeks of completed sessions (for analytics) plus a few planned ones.
  const sessions: StudySession[] = []
  const pattern: [string, number][] = [['s-calc', 75], ['s-bio', 50], ['s-chem', 60], ['s-hist', 45], ['s-lit', 40], ['s-phys', 55]]
  let k = 0
  for (let back = 20; back >= 1; back--) {
    const day = addDays(new Date(), -back)
    const n = day.getDay() === 0 ? 1 : day.getDay() === 6 ? 2 : 2 + (back % 2)
    for (let j = 0; j < n; j++) {
      const [sid, base] = pattern[(back * 3 + j) % pattern.length]
      const minutes = base + ((back * 7 + j * 13) % 25) - 10
      sessions.push({ ...stamp(`ss${k++}`), title: 'Focus session', subjectId: sid, date: toDateStr(day), start: `${String(9 + j * 3).padStart(2, '0')}:00`, plannedMinutes: base, actualSeconds: minutes * 60, status: 'completed', completedAt: day.toISOString() })
    }
  }
  sessions.push(
    { ...stamp('sp1'), title: 'Integration drills', subjectId: 's-calc', date: t, start: '18:00', plannedMinutes: 50, actualSeconds: 0, status: 'planned' },
    { ...stamp('sp2'), title: 'Mechanisms deep work', subjectId: 's-chem', date: d(1), start: '16:00', plannedMinutes: 75, actualSeconds: 0, status: 'planned' },
    { ...stamp('sp3'), title: 'Essay research', subjectId: 's-hist', date: d(2), start: '10:00', plannedMinutes: 60, actualSeconds: 0, status: 'planned' },
    { ...stamp('sp4'), title: 'Past paper timed', subjectId: 's-calc', date: d(3), start: '14:00', plannedMinutes: 90, actualSeconds: 0, status: 'planned' },
  )

  const weekEnd = toDateStr(addDays(startOfWeek(new Date(), 1), 6))
  const goals: Goal[] = [
    { ...stamp('g1'), title: 'Study for 3 hours', period: 'daily', target: 180, progress: 95, unit: 'min', dueDate: t, completed: false },
    { ...stamp('g2'), title: 'Finish 3 tasks', period: 'daily', target: 3, progress: 1, unit: 'tasks', dueDate: t, completed: false },
    { ...stamp('g3'), title: 'Complete 12 tasks this week', period: 'weekly', target: 12, progress: 7, unit: 'tasks', dueDate: weekEnd, completed: false },
    { ...stamp('g4'), title: '5 focus sessions on Calculus', period: 'weekly', target: 5, progress: 5, unit: 'sessions', subjectId: 's-calc', dueDate: weekEnd, completed: true, completedAt: new Date().toISOString() },
    { ...stamp('g5'), title: 'Finish the semester with a 3.8 GPA', period: 'long-term', target: 100, progress: 62, unit: '%', dueDate: d(120), completed: false },
    { ...stamp('g6'), title: 'Read 12 novels this year', period: 'long-term', target: 12, progress: 5, unit: 'books', subjectId: 's-lit', dueDate: d(200), completed: false },
  ]

  return { subjects, timetable, tasks, events, sessions, goals }
}
