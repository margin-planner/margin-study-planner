import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useCollection } from '../../state/store'
import { useSettings } from '../../state/settings'
import { Button, Card, EmptyState, IconButton, PageHeader, Segmented, SubjectDot, cx } from '../../components/ui'
import { EventForm, SessionForm, TaskForm } from '../../components/forms/Forms'
import { addDays, formatDuration, formatTime, fromDateStr, monthMatrix, toDateStr, today, weekDays } from '../../lib/date'
import { ease } from '../../lib/motion'
import { useMediaQuery } from '../../lib/hooks'
import type { CalendarEvent, StudySession, Task } from '../../types'

type Kind = 'exam' | 'assignment' | 'study' | 'event' | 'task' | 'session'
interface Item { id: string; title: string; date: string; time?: string; end?: string; kind: Kind; subjectId?: string; done?: boolean; ref: CalendarEvent | Task | StudySession }
const KIND_LABEL: Record<Kind, string> = { exam: 'Exam', assignment: 'Deadline', study: 'Study', event: 'Event', task: 'Task due', session: 'Session' }
const KIND_STYLE: Record<Kind, string> = {
  exam: 'bg-danger-soft text-danger', assignment: 'bg-warning-soft text-warning', study: 'bg-accent-soft text-accent',
  event: 'bg-surface-3 text-ink-2', task: 'bg-surface-2 text-ink-2 border border-line', session: 'bg-success-soft text-success',
}
/** Order inside a month cell: what must not be missed comes first. */
const RANK: Record<Kind, number> = { exam: 0, assignment: 1, task: 2, event: 3, study: 4, session: 5 }
const FILTERS: { key: Kind[]; label: string }[] = [
  { key: ['exam'], label: 'Exams' }, { key: ['assignment', 'task'], label: 'Deadlines' }, { key: ['study', 'session'], label: 'Study' }, { key: ['event'], label: 'Events' },
]

export default function CalendarPage() {
  const settings = useSettings()
  const events = useCollection('events'), tasks = useCollection('tasks'), sessions = useCollection('sessions'), subjects = useCollection('subjects')
  const narrow = useMediaQuery('(max-width: 639px)')
  const [view, setView] = useState<'month' | 'week' | 'day'>('month')
  const [anchor, setAnchor] = useState(() => new Date())
  const [dir, setDir] = useState(0)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [eventForm, setEventForm] = useState<{ open: boolean; event?: CalendarEvent | null; defaults?: Partial<CalendarEvent> }>({ open: false })
  const [taskForm, setTaskForm] = useState<{ open: boolean; task?: Task | null }>({ open: false })
  const [sessionForm, setSessionForm] = useState<{ open: boolean; session?: StudySession | null }>({ open: false })
  const t = today()
  const sub = (id?: string) => subjects.find(s => s.id === id)

  const items = useMemo(() => {
    const out: Item[] = []
    for (const e of events) out.push({ id: e.id, title: e.title, date: e.date, time: e.allDay ? undefined : e.start, end: e.end, kind: e.type, subjectId: e.subjectId, ref: e })
    for (const x of tasks) if (x.dueDate) out.push({ id: x.id, title: x.title, date: x.dueDate, time: x.dueTime, kind: 'task', subjectId: x.subjectId, done: x.completed, ref: x })
    for (const s of sessions) out.push({ id: s.id, title: s.title, date: s.date, time: s.start, kind: 'session', subjectId: s.subjectId, done: s.status === 'completed', ref: s })
    return out.filter(i => !hidden.has(i.kind)).sort((a, b) => (a.time ?? '00:00').localeCompare(b.time ?? '00:00'))
  }, [events, tasks, sessions, hidden])
  const byDate = useMemo(() => { const m = new Map<string, Item[]>(); for (const i of items) { const l = m.get(i.date) ?? []; l.push(i); m.set(i.date, l) } return m }, [items])

  const open = (i: Item) => {
    if (i.kind === 'task') setTaskForm({ open: true, task: i.ref as Task })
    else if (i.kind === 'session') setSessionForm({ open: true, session: i.ref as StudySession })
    else setEventForm({ open: true, event: i.ref as CalendarEvent })
  }
  const move = (n: number) => {
    setDir(n)
    setAnchor(a => view === 'month' ? new Date(a.getFullYear(), a.getMonth() + n, 1) : addDays(a, n * (view === 'week' ? 7 : 1)))
  }
  const toggleFilter = (keys: Kind[]) => setHidden(h => { const n = new Set(h); const off = keys.every(k => n.has(k)); keys.forEach(k => off ? n.delete(k) : n.add(k)); return n })
  const title = view === 'month' ? anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : view === 'week' ? (() => { const w = weekDays(anchor, settings.weekStartsOn); return `${w[0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${w[6].toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` })()
    : anchor.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const key = view + (view === 'month' ? `${anchor.getFullYear()}-${anchor.getMonth()}` : toDateStr(anchor))
  const weekdayNames = weekDays(new Date(2024, 0, 1), settings.weekStartsOn).map(d => d.toLocaleDateString(undefined, { weekday: narrow ? 'narrow' : 'short' }))

  const Chip = ({ i, compact }: { i: Item; compact?: boolean }) => (
    <button onClick={e => { e.stopPropagation(); open(i) }} className={cx('w-full flex items-center gap-1.5 rounded-[6px] px-1.5 text-left truncate transition-opacity hover:opacity-80', compact ? 'h-6 text-[11.5px]' : 'h-7 text-[13px]', i.done ? 'bg-surface-2 text-muted line-through' : KIND_STYLE[i.kind])} title={`${KIND_LABEL[i.kind]}: ${i.title}`}>
      {sub(i.subjectId) && <SubjectDot color={sub(i.subjectId)!.color} className="size-1.5" />}
      {!compact && i.time && <span className="tabular opacity-80">{formatTime(i.time, settings.timeFormat)}</span>}
      <span className="truncate">{i.title}</span>
    </button>
  )

  return (
    <div>
      <PageHeader title="Calendar" description="Exams, deadlines, study sessions and events" actions={<Button icon={<Plus size={16} />} onClick={() => setEventForm({ open: true, defaults: { date: view === 'month' ? t : toDateStr(anchor) } })}>New event</Button>} />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Segmented label="Calendar view" value={view} onChange={v => { setDir(0); setView(v) }} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }]} />
        <div className="flex items-center gap-1">
          <IconButton label="Previous" onClick={() => move(-1)}><ChevronLeft size={18} /></IconButton>
          <Button variant="secondary" size="sm" onClick={() => { setDir(0); setAnchor(new Date()) }}>Today</Button>
          <IconButton label="Next" onClick={() => move(1)}><ChevronRight size={18} /></IconButton>
        </div>
        <h2 className="text-[16px] font-semibold tracking-[-0.01em]" aria-live="polite">{title}</h2>
        <div className="flex flex-wrap gap-1.5 sm:ml-auto" role="group" aria-label="Show item types">
          {FILTERS.map(f => { const on = !f.key.every(k => hidden.has(k)); return (
            <button key={f.label} aria-pressed={on} onClick={() => toggleFilter(f.key)} className={cx('h-8 px-3 rounded-full border text-[12.5px] font-medium transition-colors', on ? 'border-line-strong bg-surface text-ink' : 'border-line text-faint line-through')}>{f.label}</button>) })}
        </div>
      </div>

      <Card className="overflow-hidden">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={key} custom={dir} initial={{ opacity: 0, x: dir * 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -24 }} transition={{ duration: 0.26, ease }}>
            {view === 'month' && (
              <div>
                <div className="grid grid-cols-7 border-b border-line">{weekdayNames.map((w, i) => <div key={i} className="py-2 text-center text-[11.5px] font-medium text-muted uppercase tracking-wide">{w}</div>)}</div>
                <div className="grid grid-cols-7">
                  {monthMatrix(anchor, settings.weekStartsOn).map((d, i) => {
                    const ds = toDateStr(d), list = byDate.get(ds) ?? [], out = d.getMonth() !== anchor.getMonth()
                    const finished = list.filter(x => x.kind === 'session' && x.done), top = list.filter(x => !finished.includes(x)).sort((a, b) => Number(!!a.done) - Number(!!b.done) || RANK[a.kind] - RANK[b.kind])
                    const studied = finished.reduce((n, x) => n + Math.round((x.ref as StudySession).actualSeconds / 60), 0)
                    return (
                      <div key={ds} className={cx('relative min-h-[64px] sm:min-h-[128px] p-1 sm:p-1.5 border-b border-line hover:bg-surface-2/60 transition-colors', i % 7 !== 0 && 'border-l', out && 'bg-bg/50')}>
                        {/* the whole cell opens the day; items sit on top as their own buttons */}
                        <button className="absolute inset-0 w-full" aria-current={ds === t ? 'date' : undefined} aria-label={`${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length} item${list.length === 1 ? '' : 's'}`} onClick={() => { setDir(0); setAnchor(d); setView('day') }} />
                        <span aria-hidden className={cx('relative pointer-events-none inline-grid place-items-center size-6 rounded-full text-[12.5px] mb-1 tabular', ds === t ? 'bg-accent text-accent-ink font-semibold' : out ? 'text-faint' : 'text-ink-2')}>{d.getDate()}</span>
                        {narrow ? (
                          <div aria-hidden className="relative pointer-events-none flex flex-wrap gap-0.5 px-0.5">{top.slice(0, 4).map(it => <span key={it.kind + it.id} className={cx('size-1.5 rounded-full', it.kind === 'exam' ? 'bg-danger' : it.kind === 'assignment' || it.kind === 'task' ? 'bg-warning' : it.kind === 'event' ? 'bg-muted' : 'bg-accent', it.done && 'opacity-40')} />)}</div>
                        ) : (
                          <div className="relative pointer-events-none space-y-0.5 [&_button]:pointer-events-auto">{top.slice(0, 3).map(it => <Chip key={it.kind + it.id} i={it} compact />)}
                            {(top.length > 3 || studied > 0) && <p className="text-[11px] text-muted px-1">{[top.length > 3 && `+${top.length - 3} more`, studied > 0 && `${formatDuration(studied)} studied`].filter(Boolean).join(' · ')}</p>}</div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {view === 'week' && (
              <div className="grid grid-cols-1 sm:grid-cols-7 sm:divide-x divide-line">
                {weekDays(anchor, settings.weekStartsOn).map(d => { const ds = toDateStr(d), list = byDate.get(ds) ?? []; return (
                  <div key={ds} className="p-2.5 sm:min-h-[320px] border-b sm:border-b-0 border-line">
                    <button onClick={() => { setAnchor(d); setView('day') }} className="flex sm:flex-col items-baseline sm:items-start gap-2 sm:gap-0 mb-2 text-left">
                      <span className="text-[11.5px] uppercase tracking-wide text-muted">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                      <span className={cx('text-[20px] font-semibold tracking-[-0.02em]', ds === t && 'text-accent')}>{d.getDate()}</span>
                    </button>
                    <div className="space-y-1">{list.map(it => <Chip key={it.kind + it.id} i={it} />)}</div>
                    <button onClick={() => setEventForm({ open: true, defaults: { date: ds } })} className="mt-1 w-full h-7 rounded-[6px] text-[12px] text-faint hover:text-accent hover:bg-accent-soft transition-colors" aria-label={`Add event on ${d.toLocaleDateString(undefined, { weekday: 'long' })}`}>+ Add</button>
                  </div>) })}
              </div>
            )}

            {view === 'day' && (() => { const ds = toDateStr(anchor), list = byDate.get(ds) ?? [], allDay = list.filter(i => !i.time), timed = list.filter(i => i.time); return (
              <div className="p-4 sm:p-6">
                {list.length === 0 ? <EmptyState title="Nothing on this day" body={fromDateStr(ds) < fromDateStr(t) ? 'No events were recorded.' : 'Add an exam, deadline or event.'} action={<Button size="sm" variant="secondary" onClick={() => setEventForm({ open: true, defaults: { date: ds } })} icon={<Plus size={14} />}>Add event</Button>} /> : (
                  <div className="space-y-5">
                    {allDay.length > 0 && <div><p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-faint mb-2">All day</p><div className="grid gap-1.5 sm:grid-cols-2">{allDay.map(i => <Chip key={i.kind + i.id} i={i} />)}</div></div>}
                    {timed.length > 0 && <ol className="space-y-1">{timed.map(i => (
                      <li key={i.kind + i.id}><button onClick={() => open(i)} className="w-full flex items-center gap-4 p-3 rounded-[12px] hover:bg-surface-2 text-left transition-colors">
                        <span className="w-[74px] flex-none text-[13px] text-muted tabular">{formatTime(i.time!, settings.timeFormat)}{i.end ? `–${formatTime(i.end, settings.timeFormat)}` : ''}</span>
                        <span className="w-1 self-stretch rounded-full" style={{ background: sub(i.subjectId)?.color ?? 'var(--line-strong)' }} />
                        <span className="flex-1 min-w-0"><span className={cx('block text-[14.5px] font-medium truncate', i.done && 'line-through text-faint')}>{i.title}</span><span className="text-[12.5px] text-muted">{KIND_LABEL[i.kind]}{sub(i.subjectId) ? ` · ${sub(i.subjectId)!.name}` : ''}</span></span>
                      </button></li>))}</ol>}
                    <Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setEventForm({ open: true, defaults: { date: ds } })}>Add event</Button>
                  </div>
                )}
              </div>) })()}
          </motion.div>
        </AnimatePresence>
      </Card>

      <EventForm open={eventForm.open} event={eventForm.event} defaults={eventForm.defaults} onClose={() => setEventForm({ open: false })} />
      <TaskForm open={taskForm.open} task={taskForm.task} onClose={() => setTaskForm({ open: false })} />
      <SessionForm open={sessionForm.open} session={sessionForm.session} onClose={() => setSessionForm({ open: false })} />
    </div>
  )
}
