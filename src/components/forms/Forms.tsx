import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Modal } from '../ui/Modal'
import { Button, cx } from '../ui'
import { toast } from '../ui/Toast'
import { useCollection } from '../../state/store'
import { getSettings } from '../../state/settings'
import { eventsService, goalsService, sessionsService, subjectsService, tasksService, timetableService } from '../../services'
import type { CalendarEvent, EventType, Goal, GoalPeriod, Priority, SlotKind, StudySession, Subject, Task, TaskCategory, TimetableSlot } from '../../types'
import { addDaysStr, toMinutes, today } from '../../lib/date'
import { SUBJECT_COLORS } from '../../data/sample'

/* ---------------- shared bits ---------------- */
export function Field({ label, children, className, htmlFor }: { label: string; children: ReactNode; className?: string; htmlFor?: string }) {
  return <div className={className}><label className="label" htmlFor={htmlFor}>{label}</label>{children}</div>
}
function SubjectSelect({ value, onChange, id = 'f-subject' }: { value?: string; onChange: (v: string | undefined) => void; id?: string }) {
  const subjects = useCollection('subjects')
  return (
    <select id={id} className="field" value={value ?? ''} onChange={e => onChange(e.target.value || undefined)}>
      <option value="">No subject</option>
      {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  )
}
function Footer({ onClose, onDelete, label }: { onClose: () => void; onDelete?: () => void; label: string }) {
  return (
    <>
      {onDelete && <Button type="button" variant="ghost" className="mr-auto text-danger hover:bg-danger-soft hover:text-danger" onClick={onDelete}>Delete</Button>}
      <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      <Button type="submit" form="entity-form">{label}</Button>
    </>
  )
}
function FormError({ msg }: { msg?: string }) { return msg ? <p className="text-[13px] text-danger mt-3" role="alert">{msg}</p> : null }
const grid2 = 'grid grid-cols-1 sm:grid-cols-2 gap-4'

async function removeWithUndo(label: string, remove: () => Promise<() => Promise<void>>) {
  const undo = await remove()
  toast(`Deleted “${label}”`, { label: 'Undo', run: () => { void undo() } })
}

/* ---------------- Task ---------------- */
export const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low']
export const CATEGORIES: { value: TaskCategory; label: string }[] = [
  { value: 'assignment', label: 'Assignment' }, { value: 'reading', label: 'Reading' }, { value: 'revision', label: 'Revision' },
  { value: 'project', label: 'Project' }, { value: 'exam-prep', label: 'Exam prep' }, { value: 'admin', label: 'Admin' },
]
export function TaskForm({ open, onClose, task, defaults }: { open: boolean; onClose: () => void; task?: Task | null; defaults?: Partial<Task> }) {
  const blank = { title: '', notes: '', subjectId: undefined as string | undefined, priority: 'medium' as Priority, category: 'assignment' as TaskCategory, dueDate: today() as string | undefined, dueTime: '' }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  useEffect(() => { if (open) { setErr(undefined); setF(task ? { title: task.title, notes: task.notes ?? '', subjectId: task.subjectId, priority: task.priority, category: task.category, dueDate: task.dueDate, dueTime: task.dueTime ?? '' } : { ...blank, ...defaults, notes: defaults?.notes ?? '', dueTime: defaults?.dueTime ?? '' }) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Give the task a title.')
    const data = { title: f.title.trim(), notes: f.notes.trim() || undefined, subjectId: f.subjectId, priority: f.priority, category: f.category, dueDate: f.dueDate || undefined, dueTime: f.dueTime || undefined }
    if (task) { await tasksService.update(task.id, data); toast('Task updated') }
    else { await tasksService.create({ ...data, completed: false }); toast('Task added') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={task ? 'Edit task' : 'New task'} footer={<Footer onClose={onClose} label={task ? 'Save changes' : 'Add task'} onDelete={task ? () => { onClose(); void removeWithUndo(task.title, () => tasksService.remove(task.id)) } : undefined} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <Field label="Title" htmlFor="t-title"><input id="t-title" data-autofocus className="field" value={f.title} onChange={e => setF(prev => ({ ...prev, title: e.target.value }))} placeholder="e.g. Problem set 8" maxLength={140} /></Field>
        <div className={grid2}>
          <Field label="Subject" htmlFor="f-subject"><SubjectSelect value={f.subjectId} onChange={v => setF(prev => ({ ...prev, subjectId: v }))} /></Field>
          <Field label="Category" htmlFor="t-cat"><select id="t-cat" className="field" value={f.category} onChange={e => setF(prev => ({ ...prev, category: e.target.value as TaskCategory }))}>{CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
          <Field label="Due date" htmlFor="t-due"><input id="t-due" type="date" className="field" value={f.dueDate ?? ''} onChange={e => setF(prev => ({ ...prev, dueDate: e.target.value || undefined }))} /></Field>
          <Field label="Due time (optional)" htmlFor="t-time"><input id="t-time" type="time" className="field" value={f.dueTime} onChange={e => setF(prev => ({ ...prev, dueTime: e.target.value }))} /></Field>
        </div>
        <Field label="Priority">
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Priority">
            {PRIORITIES.map(p => (
              <button type="button" key={p} role="radio" aria-checked={f.priority === p} onClick={() => setF(prev => ({ ...prev, priority: p }))}
                className={cx('h-9 rounded-[10px] border text-[13px] font-medium capitalize transition-colors', f.priority === p ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-ink-2 hover:border-ink/30')}>{p}</button>
            ))}
          </div>
        </Field>
        <Field label="Notes" htmlFor="t-notes"><textarea id="t-notes" rows={3} className="field" value={f.notes} onChange={e => setF(prev => ({ ...prev, notes: e.target.value }))} placeholder="Anything to remember" /></Field>
        <FormError msg={err} />
      </form>
    </Modal>
  )
}

/* ---------------- Calendar event ---------------- */
export const EVENT_TYPES: { value: EventType; label: string }[] = [{ value: 'exam', label: 'Exam' }, { value: 'assignment', label: 'Deadline' }, { value: 'study', label: 'Study' }, { value: 'event', label: 'Event' }]
export function EventForm({ open, onClose, event, defaults }: { open: boolean; onClose: () => void; event?: CalendarEvent | null; defaults?: Partial<CalendarEvent> }) {
  const blank = { title: '', type: 'event' as EventType, date: today(), allDay: false, start: '09:00', end: '10:00', subjectId: undefined as string | undefined, location: '', notes: '' }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  useEffect(() => { if (open) { setErr(undefined); setF(event ? { title: event.title, type: event.type, date: event.date, allDay: event.allDay, start: event.start ?? '09:00', end: event.end ?? '10:00', subjectId: event.subjectId, location: event.location ?? '', notes: event.notes ?? '' } : { ...blank, ...defaults, location: defaults?.location ?? '', notes: defaults?.notes ?? '', start: defaults?.start ?? '09:00', end: defaults?.end ?? '10:00' }) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Give the event a title.')
    if (!f.allDay && toMinutes(f.end) <= toMinutes(f.start)) return setErr('The end time needs to be after the start time.')
    const data = { title: f.title.trim(), type: f.type, date: f.date, allDay: f.allDay, start: f.allDay ? undefined : f.start, end: f.allDay ? undefined : f.end, subjectId: f.subjectId, location: f.location.trim() || undefined, notes: f.notes.trim() || undefined }
    if (event) { await eventsService.update(event.id, data); toast('Event updated') } else { await eventsService.create(data); toast('Event added') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={event ? 'Edit event' : 'New event'} footer={<Footer onClose={onClose} label={event ? 'Save changes' : 'Add event'} onDelete={event ? () => { onClose(); void removeWithUndo(event.title, () => eventsService.remove(event.id)) } : undefined} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <Field label="Title" htmlFor="e-title"><input id="e-title" data-autofocus className="field" value={f.title} onChange={e => setF(prev => ({ ...prev, title: e.target.value }))} placeholder="e.g. Chemistry midterm" maxLength={140} /></Field>
        <div className={grid2}>
          <Field label="Type" htmlFor="e-type"><select id="e-type" className="field" value={f.type} onChange={e => setF(prev => ({ ...prev, type: e.target.value as EventType }))}>{EVENT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Field>
          <Field label="Subject" htmlFor="f-subject"><SubjectSelect value={f.subjectId} onChange={v => setF(prev => ({ ...prev, subjectId: v }))} /></Field>
          <Field label="Date" htmlFor="e-date"><input id="e-date" type="date" required className="field" value={f.date} onChange={e => setF(prev => ({ ...prev, date: e.target.value }))} /></Field>
          <Field label="Location" htmlFor="e-loc"><input id="e-loc" className="field" value={f.location} onChange={e => setF(prev => ({ ...prev, location: e.target.value }))} placeholder="Optional" /></Field>
        </div>
        <label className="flex items-center gap-2.5 text-[14px] cursor-pointer select-none"><input type="checkbox" className="check" checked={f.allDay} onChange={e => setF(prev => ({ ...prev, allDay: e.target.checked }))} /> All day</label>
        {!f.allDay && <div className={grid2}>
          <Field label="Starts" htmlFor="e-start"><input id="e-start" type="time" className="field" value={f.start} onChange={e => setF(prev => ({ ...prev, start: e.target.value }))} /></Field>
          <Field label="Ends" htmlFor="e-end"><input id="e-end" type="time" className="field" value={f.end} onChange={e => setF(prev => ({ ...prev, end: e.target.value }))} /></Field>
        </div>}
        <Field label="Notes" htmlFor="e-notes"><textarea id="e-notes" rows={2} className="field" value={f.notes} onChange={e => setF(prev => ({ ...prev, notes: e.target.value }))} /></Field>
        <FormError msg={err} />
      </form>
    </Modal>
  )
}

/* ---------------- Timetable slot ---------------- */
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const SLOT_KINDS: { value: SlotKind; label: string }[] = [{ value: 'class', label: 'Class' }, { value: 'tutorial', label: 'Tutorial' }, { value: 'lab', label: 'Lab' }, { value: 'study', label: 'Study block' }]
export function SlotForm({ open, onClose, slot, defaults }: { open: boolean; onClose: () => void; slot?: TimetableSlot | null; defaults?: Partial<TimetableSlot> }) {
  const blank = { title: '', subjectId: undefined as string | undefined, kind: 'class' as SlotKind, weekday: 1, start: '09:00', end: '10:00', location: '' }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  const slots = useCollection('timetable')
  useEffect(() => { if (open) { setErr(undefined); setF(slot ? { title: slot.title, subjectId: slot.subjectId, kind: slot.kind, weekday: slot.weekday, start: slot.start, end: slot.end, location: slot.location ?? '' } : { ...blank, ...defaults, location: defaults?.location ?? '' }) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const clash = !err && toMinutes(f.end) > toMinutes(f.start) ? slots.find(s => s.id !== slot?.id && s.weekday === f.weekday && toMinutes(s.start) < toMinutes(f.end) && toMinutes(f.start) < toMinutes(s.end)) : undefined
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Give the slot a title.')
    if (toMinutes(f.end) <= toMinutes(f.start)) return setErr('The end time needs to be after the start time.')
    const data = { ...f, title: f.title.trim(), location: f.location.trim() || undefined }
    if (slot) { await timetableService.update(slot.id, data); toast('Timetable updated') } else { await timetableService.create(data); toast('Added to timetable') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={slot ? 'Edit time slot' : 'New time slot'} description="Repeats every week" footer={<Footer onClose={onClose} label={slot ? 'Save changes' : 'Add slot'} onDelete={slot ? () => { onClose(); void removeWithUndo(slot.title, () => timetableService.remove(slot.id)) } : undefined} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <Field label="Title" htmlFor="s-title"><input id="s-title" data-autofocus className="field" value={f.title} onChange={e => setF(prev => ({ ...prev, title: e.target.value }))} placeholder="e.g. Physics lecture" maxLength={120} /></Field>
        <div className={grid2}>
          <Field label="Subject" htmlFor="f-subject"><SubjectSelect value={f.subjectId} onChange={v => setF(prev => ({ ...prev, subjectId: v }))} /></Field>
          <Field label="Kind" htmlFor="s-kind"><select id="s-kind" className="field" value={f.kind} onChange={e => setF(prev => ({ ...prev, kind: e.target.value as SlotKind }))}>{SLOT_KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}</select></Field>
          <Field label="Day" htmlFor="s-day"><select id="s-day" className="field" value={f.weekday} onChange={e => setF(prev => ({ ...prev, weekday: Number(e.target.value) }))}>{[1, 2, 3, 4, 5, 6, 0].map(d => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select></Field>
          <Field label="Location" htmlFor="s-loc"><input id="s-loc" className="field" value={f.location} onChange={e => setF(prev => ({ ...prev, location: e.target.value }))} placeholder="Optional" /></Field>
          <Field label="Starts" htmlFor="s-start"><input id="s-start" type="time" step={300} className="field" value={f.start} onChange={e => setF(prev => ({ ...prev, start: e.target.value }))} /></Field>
          <Field label="Ends" htmlFor="s-end"><input id="s-end" type="time" step={300} className="field" value={f.end} onChange={e => setF(prev => ({ ...prev, end: e.target.value }))} /></Field>
        </div>
        {clash && <p className="text-[13px] text-warning bg-warning-soft rounded-[10px] px-3 py-2" role="status">Overlaps with “{clash.title}” ({clash.start}–{clash.end}). You can still save it.</p>}
        <FormError msg={err} />
      </form>
    </Modal>
  )
}

/* ---------------- Study session ---------------- */
export function SessionForm({ open, onClose, session, defaults }: { open: boolean; onClose: () => void; session?: StudySession | null; defaults?: Partial<StudySession> }) {
  const blank = { title: '', subjectId: undefined as string | undefined, date: today(), start: '', plannedMinutes: getSettings().defaultSessionMinutes, minutesDone: 0, notes: '' }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  useEffect(() => { if (open) { setErr(undefined); setF(session ? { title: session.title, subjectId: session.subjectId, date: session.date, start: session.start ?? '', plannedMinutes: session.plannedMinutes, minutesDone: Math.round(session.actualSeconds / 60), notes: session.notes ?? '' } : { ...blank, ...defaults, start: defaults?.start ?? '', notes: defaults?.notes ?? '', minutesDone: 0 }) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Give the session a title.')
    if (!(f.plannedMinutes > 0)) return setErr('Planned length must be more than 0 minutes.')
    const data = { title: f.title.trim(), subjectId: f.subjectId, date: f.date, start: f.start || undefined, plannedMinutes: Math.round(f.plannedMinutes), notes: f.notes.trim() || undefined }
    if (session) { await sessionsService.update(session.id, { ...data, actualSeconds: Math.max(0, Math.round(f.minutesDone)) * 60 }); toast('Session updated') }
    else { await sessionsService.create({ ...data, actualSeconds: 0, status: 'planned' }); toast('Session planned') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={session ? 'Edit session' : 'Plan a study session'} footer={<Footer onClose={onClose} label={session ? 'Save changes' : 'Plan session'} onDelete={session ? () => { onClose(); void removeWithUndo(session.title, () => sessionsService.remove(session.id)) } : undefined} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <Field label="What will you work on?" htmlFor="ss-title"><input id="ss-title" data-autofocus className="field" value={f.title} onChange={e => setF(prev => ({ ...prev, title: e.target.value }))} placeholder="e.g. Past paper, timed" maxLength={120} /></Field>
        <div className={grid2}>
          <Field label="Subject" htmlFor="f-subject"><SubjectSelect value={f.subjectId} onChange={v => setF(prev => ({ ...prev, subjectId: v }))} /></Field>
          <Field label="Planned length (minutes)" htmlFor="ss-len"><input id="ss-len" type="number" min={5} max={480} step={5} className="field" value={f.plannedMinutes} onChange={e => setF(prev => ({ ...prev, plannedMinutes: Number(e.target.value) }))} /></Field>
          <Field label="Date" htmlFor="ss-date"><input id="ss-date" type="date" className="field" value={f.date} onChange={e => setF(prev => ({ ...prev, date: e.target.value }))} /></Field>
          <Field label="Start time (optional)" htmlFor="ss-start"><input id="ss-start" type="time" className="field" value={f.start} onChange={e => setF(prev => ({ ...prev, start: e.target.value }))} /></Field>
          {session && <Field label="Minutes studied" htmlFor="ss-done"><input id="ss-done" type="number" min={0} max={720} className="field" value={f.minutesDone} onChange={e => setF(prev => ({ ...prev, minutesDone: Number(e.target.value) }))} /></Field>}
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Quick lengths">{[25, 50, 75, 90].map(m => <button key={m} type="button" onClick={() => setF(prev => ({ ...prev, plannedMinutes: m }))} className={cx('h-8 px-3 rounded-full border text-[12.5px]', f.plannedMinutes === m ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-ink-2')}>{m} min</button>)}</div>
        <FormError msg={err} />
      </form>
    </Modal>
  )
}

/* ---------------- Subject ---------------- */
export function SubjectForm({ open, onClose, subject }: { open: boolean; onClose: () => void; subject?: Subject | null }) {
  const subjects = useCollection('subjects')
  const nextColor = SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]
  const blank = { name: '', code: '', description: '', color: nextColor as string, weeklyHours: 5 }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  useEffect(() => { if (open) { setErr(undefined); setF(subject ? { name: subject.name, code: subject.code ?? '', description: subject.description ?? '', color: subject.color, weeklyHours: subject.weeklyTargetMinutes / 60 } : blank) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return setErr('Give the subject a name.')
    if (subjects.some(s => s.id !== subject?.id && s.name.toLowerCase() === f.name.trim().toLowerCase())) return setErr('You already have a subject with that name.')
    const data = { name: f.name.trim(), code: f.code.trim() || undefined, description: f.description.trim() || undefined, color: f.color, weeklyTargetMinutes: Math.max(0, Math.round(f.weeklyHours * 60)) }
    if (subject) { await subjectsService.update(subject.id, data); toast('Subject updated') } else { await subjectsService.create(data); toast('Subject added') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={subject ? 'Edit subject' : 'New subject'} footer={<Footer onClose={onClose} label={subject ? 'Save changes' : 'Add subject'} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-[1fr_120px] gap-4">
          <Field label="Name" htmlFor="sub-name"><input id="sub-name" data-autofocus className="field" value={f.name} onChange={e => setF(prev => ({ ...prev, name: e.target.value }))} placeholder="e.g. Linear Algebra" maxLength={80} /></Field>
          <Field label="Code" htmlFor="sub-code"><input id="sub-code" className="field" value={f.code} onChange={e => setF(prev => ({ ...prev, code: e.target.value }))} placeholder="MATH 221" maxLength={20} /></Field>
        </div>
        <Field label="Description" htmlFor="sub-desc"><textarea id="sub-desc" rows={2} className="field" value={f.description} onChange={e => setF(prev => ({ ...prev, description: e.target.value }))} placeholder="What it covers, how it's assessed" /></Field>
        <div className={grid2}>
          <Field label="Colour">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject colour">
              {SUBJECT_COLORS.map(c => <button type="button" key={c} role="radio" aria-checked={f.color === c} aria-label={`Colour ${c}`} onClick={() => setF(prev => ({ ...prev, color: c }))} className={cx('size-8 rounded-full transition-transform', f.color === c ? 'ring-2 ring-offset-2 ring-offset-surface scale-110' : 'hover:scale-105')} style={{ background: c, ['--tw-ring-color' as string]: c }} />)}
            </div>
          </Field>
          <Field label="Weekly study target (hours)" htmlFor="sub-hrs"><input id="sub-hrs" type="number" min={0} max={40} step={0.5} className="field" value={f.weeklyHours} onChange={e => setF(prev => ({ ...prev, weeklyHours: Number(e.target.value) }))} /></Field>
        </div>
        <FormError msg={err} />
      </form>
    </Modal>
  )
}

/* ---------------- Goal ---------------- */
export function GoalForm({ open, onClose, goal, defaults }: { open: boolean; onClose: () => void; goal?: Goal | null; defaults?: Partial<Goal> }) {
  const blank = { title: '', period: 'weekly' as GoalPeriod, target: 5, progress: 0, unit: 'tasks', dueDate: addDaysStr(today(), 7) as string | undefined, subjectId: undefined as string | undefined }
  const [f, setF] = useState(blank); const [err, setErr] = useState<string>()
  useEffect(() => { if (open) { setErr(undefined); setF(goal ? { title: goal.title, period: goal.period, target: goal.target, progress: goal.progress, unit: goal.unit, dueDate: goal.dueDate, subjectId: goal.subjectId } : { ...blank, ...defaults }) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.title.trim()) return setErr('Describe the goal.')
    if (!(f.target > 0)) return setErr('The target must be more than 0.')
    const progress = Math.min(f.target, Math.max(0, f.progress)), completed = progress >= f.target
    const data = { title: f.title.trim(), period: f.period, target: f.target, progress, unit: f.unit.trim() || 'steps', dueDate: f.dueDate || undefined, subjectId: f.subjectId, completed, completedAt: completed ? (goal?.completedAt ?? new Date().toISOString()) : undefined }
    if (goal) { await goalsService.update(goal.id, data); toast('Goal updated') } else { await goalsService.create(data); toast('Goal added') }
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={goal ? 'Edit goal' : 'New goal'} footer={<Footer onClose={onClose} label={goal ? 'Save changes' : 'Add goal'} onDelete={goal ? () => { onClose(); void removeWithUndo(goal.title, () => goalsService.remove(goal.id)) } : undefined} />}>
      <form id="entity-form" onSubmit={submit} className="space-y-4">
        <Field label="Goal" htmlFor="g-title"><input id="g-title" data-autofocus className="field" value={f.title} onChange={e => setF(prev => ({ ...prev, title: e.target.value }))} placeholder="e.g. Finish 4 past papers" maxLength={120} /></Field>
        <Field label="Timeframe">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Timeframe">
            {(['daily', 'weekly', 'long-term'] as GoalPeriod[]).map(p => <button type="button" key={p} role="radio" aria-checked={f.period === p} onClick={() => setF(prev => ({ ...prev, period: p, dueDate: p === 'daily' ? today() : p === 'weekly' ? addDaysStr(today(), 7) : prev.dueDate }))} className={cx('h-9 rounded-[10px] border text-[13px] font-medium capitalize', f.period === p ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-ink-2')}>{p.replace('-', ' ')}</button>)}
          </div>
        </Field>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Progress" htmlFor="g-prog"><input id="g-prog" type="number" min={0} className="field" value={f.progress} onChange={e => setF(prev => ({ ...prev, progress: Number(e.target.value) }))} /></Field>
          <Field label="Target" htmlFor="g-target"><input id="g-target" type="number" min={1} className="field" value={f.target} onChange={e => setF(prev => ({ ...prev, target: Number(e.target.value) }))} /></Field>
          <Field label="Unit" htmlFor="g-unit"><input id="g-unit" className="field" value={f.unit} onChange={e => setF(prev => ({ ...prev, unit: e.target.value }))} placeholder="tasks" maxLength={16} /></Field>
        </div>
        <div className={grid2}>
          <Field label="Due" htmlFor="g-due"><input id="g-due" type="date" className="field" value={f.dueDate ?? ''} onChange={e => setF(prev => ({ ...prev, dueDate: e.target.value || undefined }))} /></Field>
          <Field label="Subject" htmlFor="f-subject"><SubjectSelect value={f.subjectId} onChange={v => setF(prev => ({ ...prev, subjectId: v }))} /></Field>
        </div>
        <FormError msg={err} />
      </form>
    </Modal>
  )
}
