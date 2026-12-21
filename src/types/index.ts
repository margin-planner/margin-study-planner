/**
 * Shared domain types. These are the contract between the UI and the data layer:
 * a future API only needs to return these shapes.
 */

export type ID = string
/** ISO calendar date, YYYY-MM-DD (local). */
export type DateStr = string
/** 24h wall-clock time, HH:MM. */
export type TimeStr = string

/** Where a record came from. Sample records can be removed in Settings. */
export type Origin = 'sample' | 'user'

export interface BaseEntity {
  id: ID
  origin: Origin
  createdAt: string
  updatedAt: string
}

export interface Subject extends BaseEntity {
  name: string
  code?: string
  description?: string
  color: string
  /** Weekly study target in minutes. */
  weeklyTargetMinutes: number
  /** How much this subject matters when choosing what to do next. Missing = normal. */
  importance?: Importance
}
export type Importance = 1 | 2 | 3

export type Priority = 'low' | 'medium' | 'high' | 'urgent'
export type TaskCategory = 'assignment' | 'reading' | 'revision' | 'project' | 'exam-prep' | 'admin'

export interface Task extends BaseEntity {
  title: string
  notes?: string
  subjectId?: ID
  priority: Priority
  category: TaskCategory
  dueDate?: DateStr
  dueTime?: TimeStr
  completed: boolean
  completedAt?: string
  /** Rough size of the work, used by "What should I do now?". */
  estimateMinutes?: number
  /** Repeat rule, e.g. "day:1", "week:2:1,4" (see lib/recurrence.ts). */
  repeat?: string
  /** Last date the task may repeat on. */
  repeatUntil?: DateStr
  /** Shared by every occurrence of a repeating task. */
  seriesId?: ID
}

export type SlotKind = 'class' | 'study' | 'lab' | 'tutorial'

/** A recurring weekly block on the timetable. */
export interface TimetableSlot extends BaseEntity {
  title: string
  subjectId?: ID
  kind: SlotKind
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
  start: TimeStr
  end: TimeStr
  location?: string
}

export type EventType = 'exam' | 'assignment' | 'study' | 'event'

export interface CalendarEvent extends BaseEntity {
  title: string
  type: EventType
  date: DateStr
  allDay: boolean
  start?: TimeStr
  end?: TimeStr
  subjectId?: ID
  location?: string
  notes?: string
}

export type SessionStatus = 'planned' | 'completed'

export interface StudySession extends BaseEntity {
  title: string
  subjectId?: ID
  date: DateStr
  start?: TimeStr
  plannedMinutes: number
  /** Seconds actually studied (from the timer or entered by hand). */
  actualSeconds: number
  status: SessionStatus
  completedAt?: string
  notes?: string
}

export type GoalPeriod = 'daily' | 'weekly' | 'long-term'

/** What a daily or weekly goal reached in an earlier period. */
export interface GoalPeriodResult { start: DateStr; progress: number; target: number }

export interface Goal extends BaseEntity {
  title: string
  period: GoalPeriod
  target: number
  progress: number
  unit: string
  dueDate?: DateStr
  subjectId?: ID
  completed: boolean
  completedAt?: string
  /** First day of the day/week that `progress` counts for (daily and weekly goals). */
  periodStart?: DateStr
  /** Earlier periods, newest last. */
  history?: GoalPeriodResult[]
}

export type ThemeMode = 'light' | 'dark' | 'system'
export type MotionPref = 'system' | 'full' | 'reduced'

export interface Settings {
  name: string
  theme: ThemeMode
  motion: MotionPref
  density: 'comfortable' | 'compact'
  weekStartsOn: 0 | 1
  timeFormat: '12h' | '24h'
  dayStartHour: number
  dayEndHour: number
  dailyStudyGoalMinutes: number
  defaultSessionMinutes: number
  notifications: {
    deadlines: boolean
    sessions: boolean
    dailySummary: boolean
    reminderLeadMinutes: number
  }
  sampleDataLoaded: boolean
}

/** The running focus timer, persisted so a reload does not lose it. */
export interface ActiveTimer {
  sessionId: ID
  running: boolean
  /** Epoch ms when the current run started (null while paused). */
  startedAt: number | null
  /** Seconds accumulated before the current run. */
  accumulated: number
}

export interface Collections {
  subjects: Subject
  tasks: Task
  timetable: TimetableSlot
  events: CalendarEvent
  sessions: StudySession
  goals: Goal
}
export type CollectionName = keyof Collections

/** Fields a caller provides when creating a record. */
export type Draft<T extends BaseEntity> = Omit<T, 'id' | 'origin' | 'createdAt' | 'updatedAt'> & Partial<Pick<T, 'origin'>>
