import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, CalendarClock, CheckCircle2, Clock3, GraduationCap, Play, Plus } from 'lucide-react'
import { useCollection } from '../../state/store'
import { timerActions, useSettings, useTimer } from '../../state/settings'
import { navigate } from '../../lib/router'
import { Badge, Button, Card, CardHeader, EmptyState, Progress, Ring, SubjectDot, cx } from '../../components/ui'
import { TaskRow } from '../../components/TaskRow'
import { TaskForm, SessionForm } from '../../components/forms/Forms'
import { blocksForDate, lastNDays, minutesByDay, subjectProgress, studyMinutes, taskStats, studyStreak } from '../../lib/selectors'
import { formatDate, formatDuration, formatTime, greeting, nowMinutes, relativeDay, toMinutes, today, addDaysStr } from '../../lib/date'
import { fadeUp, stagger } from '../../lib/motion'
import { useNow } from '../../lib/hooks'
import type { Task } from '../../types'
import { startQuickSession } from '../../services'
import { NowCard } from '../../components/NowCard'

export default function Overview() {
  const settings = useSettings()
  const tasks = useCollection('tasks'), subjects = useCollection('subjects'), slots = useCollection('timetable'), events = useCollection('events'), sessions = useCollection('sessions')
  const timer = useTimer()
  const [taskForm, setTaskForm] = useState<{ open: boolean; task?: Task | null }>({ open: false })
  const [planOpen, setPlanOpen] = useState(false)
  useNow(60000)
  const t = today()
  const sub = (id?: string) => subjects.find(s => s.id === id)

  const stats = useMemo(() => taskStats(tasks), [tasks])
  const todayTasks = useMemo(() => tasks.filter(x => x.dueDate === t), [tasks, t])
  const todayDone = todayTasks.filter(x => x.completed).length
  const studiedToday = useMemo(() => sessions.filter(s => s.date === t).reduce((a, s) => a + studyMinutes(s), 0), [sessions, t])
  const week = useMemo(() => minutesByDay(sessions, lastNDays(7)), [sessions])
  const weekTotal = week.reduce((a, d) => a + d.minutes, 0)
  const maxDay = Math.max(60, ...week.map(d => d.minutes))
  const streak = useMemo(() => studyStreak(sessions), [sessions])
  const blocks = useMemo(() => blocksForDate(t, slots, events, sessions), [t, slots, events, sessions])
  const nowM = nowMinutes()
  const focusTasks = useMemo(() => tasks.filter(x => !x.completed).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).slice(0, 6), [tasks])
  const deadlines = useMemo(() => {
    const horizon = addDaysStr(t, 14)
    const fromTasks = tasks.filter(x => !x.completed && x.dueDate && x.dueDate <= horizon).map(x => ({ id: x.id, title: x.title, date: x.dueDate!, kind: 'Task', subjectId: x.subjectId }))
    const fromEvents = events.filter(e => (e.type === 'exam' || e.type === 'assignment') && e.date >= t && e.date <= horizon).map(e => ({ id: e.id, title: e.title, date: e.date, kind: e.type === 'exam' ? 'Exam' : 'Deadline', subjectId: e.subjectId }))
    return [...fromTasks, ...fromEvents].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)
  }, [tasks, events, t])
  const planned = useMemo(() => sessions.filter(s => s.status === 'planned' && s.date >= t).sort((a, b) => (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? ''))).slice(0, 4), [sessions, t])
  const progressBySubject = useMemo(() => subjects.map(s => ({ s, p: subjectProgress(s, tasks, sessions) })), [subjects, tasks, sessions])

  const dayProgress = (todayTasks.length ? todayDone / todayTasks.length : 0) * 0.5 + Math.min(1, studiedToday / settings.dailyStudyGoalMinutes) * 0.5
  const startFocus = async (sessionId?: string) => {
    if (sessionId) timerActions.start(sessionId, sessions.find(x => x.id === sessionId)?.actualSeconds)
    else await startQuickSession({ title: 'Focus session', plannedMinutes: settings.defaultSessionMinutes })
    navigate('sessions')
  }

  return (
    <motion.div variants={stagger(0.05)} initial="hidden" animate="show">
      <motion.header variants={fadeUp} className="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <p className="text-[13px] text-muted">{formatDate(t, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-[30px] sm:text-[38px] leading-[1.05] tracking-[-0.03em] font-semibold mt-1">{greeting()}, <span className="font-display italic font-normal text-[1.12em] tracking-normal">{settings.name || 'there'}</span>.</h1>
          <p className="text-muted mt-1.5 text-[14.5px]">{stats.dueToday ? `${stats.dueToday} task${stats.dueToday === 1 ? '' : 's'} due today` : 'Nothing due today'}{stats.overdue ? ` · ${stats.overdue} overdue` : ''}{streak ? ` · ${streak}-day study streak` : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" icon={<Plus size={16} />} onClick={() => setTaskForm({ open: true })}>Task</Button>
          <Button variant="secondary" icon={<Play size={15} />} onClick={() => timer ? navigate('sessions') : void startFocus()}>{timer ? 'Open timer' : 'Start focus'}</Button>
        </div>
      </motion.header>

      <motion.div variants={fadeUp}><NowCard onOpen={task => setTaskForm({ open: true, task })} /></motion.div>

      {/* Daily progress strip */}
      <motion.div variants={fadeUp}>
        <Card className="p-5 sm:p-6 mb-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <div className="flex items-center gap-4">
              <Ring value={dayProgress} size={76} stroke={7} label={`Today ${Math.round(dayProgress * 100)}% complete`}><span className="text-[15px]">{Math.round(dayProgress * 100)}%</span></Ring>
              <div><p className="font-semibold">Today's progress</p><p className="text-[13px] text-muted">Tasks due today and study time</p></div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-4 flex-1 min-w-[260px]">
              <MiniStat icon={<CheckCircle2 size={15} />} label="Completed" value={`${stats.done}`} hint={`of ${stats.total} tasks`} />
              <MiniStat icon={<Clock3 size={15} />} label="Pending" value={`${stats.pending}`} hint={stats.overdue ? <span className="text-danger">{stats.overdue} overdue</span> : 'all on track'} />
              <MiniStat icon={<GraduationCap size={15} />} label="Studied today" value={formatDuration(studiedToday)} hint={`goal ${formatDuration(settings.dailyStudyGoalMinutes)}`} />
              <MiniStat icon={<CalendarClock size={15} />} label="This week" value={formatDuration(weekTotal)} hint="last 7 days" />
            </div>
          </div>
        </Card>
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Today's timetable */}
        <motion.div variants={fadeUp}>
          <Card className="h-full">
            <CardHeader title="Today" subtitle={`${blocks.length} scheduled`} action={<Button size="sm" variant="ghost" onClick={() => navigate('timetable')}>Timetable <ArrowRight size={14} /></Button>} />
            {blocks.length === 0 ? <EmptyState title="A clear day" body="Nothing on the timetable today. Plan a study block to use it well." action={<Button size="sm" variant="secondary" onClick={() => setPlanOpen(true)}>Plan a session</Button>} /> : (
              <ol className="px-5 pb-5 relative">
                {blocks.map(b => {
                  const s = sub(b.subjectId), past = toMinutes(b.end) <= nowM, live = toMinutes(b.start) <= nowM && nowM < toMinutes(b.end)
                  return (
                    <li key={b.id} className={cx('relative flex gap-4 pl-1 py-2.5')}>
                      <div className="w-[64px] flex-none text-right text-[12.5px] text-muted tabular pt-0.5">{formatTime(b.start, settings.timeFormat)}</div>
                      <div className="relative flex-1 min-w-0 pl-4 border-l-2" style={{ borderColor: past ? 'var(--line-strong)' : s?.color ?? 'var(--line-strong)' }}>
                        <p className={cx('text-[14px] font-medium truncate pr-12', past && 'text-muted')}>{b.title}</p>
                        <p className="text-[12.5px] text-muted">{formatTime(b.start, settings.timeFormat)}–{formatTime(b.end, settings.timeFormat)}{b.ref && 'location' in b.ref && b.ref.location ? ` · ${b.ref.location}` : ''}</p>
                        {live && <Badge tone="accent" className="absolute right-0 top-0">Now</Badge>}
                        {past && !live && <span className="absolute right-0 top-0.5 text-[11.5px] text-faint">Done</span>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </Card>
        </motion.div>

        {/* Deadlines */}
        <motion.div variants={fadeUp}>
          <Card className="h-full">
            <CardHeader title="Upcoming deadlines" subtitle="Next 14 days" action={<Button size="sm" variant="ghost" onClick={() => navigate('calendar')}>Calendar <ArrowRight size={14} /></Button>} />
            {deadlines.length === 0 ? <EmptyState title="No deadlines" body="Nothing due in the next two weeks." /> : (
              <ul className="px-3 pb-4">
                {deadlines.map(d => { const s = sub(d.subjectId), n = d.date < t; return (
                  <li key={d.kind + d.id} className="flex items-center gap-3 px-2 py-2.5 rounded-[10px]">
                    <SubjectDot color={s?.color} />
                    <div className="flex-1 min-w-0"><p className="text-[14px] truncate">{d.title}</p><p className="text-[12px] text-muted">{d.kind}{s ? ` · ${s.name}` : ''}</p></div>
                    <span className={cx('text-[12.5px] whitespace-nowrap', n ? 'text-danger font-medium' : d.date === t ? 'text-accent font-medium' : 'text-muted')}>{relativeDay(d.date)}</span>
                  </li>) })}
              </ul>
            )}
          </Card>
        </motion.div>

        {/* Focus list */}
        <motion.div variants={fadeUp}>
          <Card className="h-full">
            <CardHeader title="Next up" subtitle={`${stats.pending} open tasks`} action={<Button size="sm" variant="ghost" onClick={() => navigate('tasks')}>All tasks <ArrowRight size={14} /></Button>} />
            {focusTasks.length === 0 ? <EmptyState title="Inbox zero" body="Every task is done. Enjoy it." /> : (
              <ul className="px-2 pb-3"><AnimatePresence initial={false}>{focusTasks.map(x => <TaskRow key={x.id} task={x} subject={sub(x.subjectId)} onOpen={task => setTaskForm({ open: true, task })} />)}</AnimatePresence></ul>
            )}
          </Card>
        </motion.div>

        {/* Week + sessions */}
        <motion.div variants={fadeUp} className="grid gap-5">
          <Card>
            <CardHeader title="Study time" subtitle={`${formatDuration(weekTotal)} in the last 7 days`} action={<Button size="sm" variant="ghost" onClick={() => navigate('analytics')}>Analytics <ArrowRight size={14} /></Button>} />
            <div className="px-5 pb-5 flex items-end gap-2 h-[130px]" role="img" aria-label={`Study minutes per day: ${week.map(d => `${formatDate(d.date, { weekday: 'short' })} ${d.minutes}`).join(', ')}`}>
              {week.map((d, i) => (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <motion.div className={cx('w-full max-w-[34px] rounded-[7px]', d.date === t ? 'bg-accent' : 'bg-surface-3')} initial={{ height: 0 }} animate={{ height: `${Math.max(4, d.minutes / maxDay * 100)}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.04, ease: [0.22, 1, 0.36, 1] }} title={`${d.minutes} min`} />
                  <span className={cx('text-[11px]', d.date === t ? 'text-ink font-medium' : 'text-faint')}>{formatDate(d.date, { weekday: 'narrow' })}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Planned sessions" action={<Button size="sm" variant="ghost" onClick={() => setPlanOpen(true)} icon={<Plus size={14} />}>Plan</Button>} />
            {planned.length === 0 ? <EmptyState title="Nothing planned" body="Plan a focused block for a subject." /> : (
              <ul className="px-3 pb-3">
                {planned.map(p => { const s = sub(p.subjectId); return (
                  <li key={p.id} className="flex items-center gap-3 px-2 py-2 rounded-[10px]">
                    <SubjectDot color={s?.color} />
                    <div className="flex-1 min-w-0"><p className="text-[14px] truncate">{p.title}</p><p className="text-[12px] text-muted">{relativeDay(p.date)}{p.start ? ` · ${formatTime(p.start, settings.timeFormat)}` : ''} · {formatDuration(p.plannedMinutes)}</p></div>
                    <Button size="sm" variant="subtle" icon={<Play size={13} />} onClick={() => void startFocus(p.id)} disabled={!!timer}>Start</Button>
                  </li>) })}
              </ul>
            )}
          </Card>
        </motion.div>
      </div>

      {/* Subject progress */}
      <motion.div variants={fadeUp} className="mt-5">
        <Card>
          <CardHeader title="Subjects this week" subtitle="Study time against each weekly target" action={<Button size="sm" variant="ghost" onClick={() => navigate('subjects')}>Subjects <ArrowRight size={14} /></Button>} />
          {subjects.length === 0 ? <EmptyState title="No subjects yet" action={<Button size="sm" variant="secondary" onClick={() => navigate('subjects')}>Add a subject</Button>} /> : (
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 px-5 pb-5">
              {progressBySubject.map(({ s, p }) => (
                <li key={s.id}>
                  <div className="flex items-center gap-2 text-[13.5px] mb-1.5"><SubjectDot color={s.color} /><span className="font-medium truncate flex-1">{s.name}</span><span className="text-muted tabular text-[12.5px]">{formatDuration(p.weekMinutes)} / {formatDuration(s.weeklyTargetMinutes)}</span></div>
                  <Progress value={p.targetRate} color={s.color} label={`${s.name} weekly target`} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </motion.div>

      <TaskForm open={taskForm.open} task={taskForm.task} onClose={() => setTaskForm({ open: false })} />
      <SessionForm open={planOpen} onClose={() => setPlanOpen(false)} />
    </motion.div>
  )
}

function MiniStat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[12.5px] text-muted">{icon}{label}</p>
      <p className="text-[24px] font-semibold tracking-[-0.03em] tabular leading-tight mt-0.5">{value}</p>
      <p className="text-[12px] text-faint">{hint}</p>
    </div>
  )
}
