import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, Clock3, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCollection } from '../../state/store'
import { Button, Card, EmptyState, IconButton, PageHeader, Progress, Ring, SampleTag, Stat } from '../../components/ui'
import { Modal, Confirm } from '../../components/ui/Modal'
import { SubjectForm, TaskForm } from '../../components/forms/Forms'
import { TaskRow } from '../../components/TaskRow'
import { deleteSubject } from '../../services'
import { subjectProgress, studyMinutes } from '../../lib/selectors'
import { formatDate, formatDuration } from '../../lib/date'
import { fadeUp, stagger } from '../../lib/motion'
import { toast } from '../../components/ui/Toast'
import type { Subject, Task } from '../../types'

export default function Subjects() {
  const subjects = useCollection('subjects'), tasks = useCollection('tasks'), sessions = useCollection('sessions')
  const [form, setForm] = useState<{ open: boolean; subject?: Subject | null }>({ open: false })
  const [detail, setDetail] = useState<string | null>(null), [shown, setShown] = useState(30)
  const [taskForm, setTaskForm] = useState<{ open: boolean; task?: Task | null; subjectId?: string }>({ open: false })
  const [confirm, setConfirm] = useState<Subject | null>(null)
  const rows = useMemo(() => subjects.map(s => ({ s, p: subjectProgress(s, tasks, sessions) })), [subjects, tasks, sessions])
  const current = subjects.find(s => s.id === detail)
  const cp = current ? rows.find(r => r.s.id === current.id)!.p : null
  const ownTasks = useMemo(() => current ? tasks.filter(t => t.subjectId === current.id).sort((a, b) => Number(a.completed) - Number(b.completed) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')) : [], [tasks, current])
  const ownSessions = useMemo(() => current ? sessions.filter(s => s.subjectId === current.id && s.status === 'completed').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5) : [], [sessions, current])

  return (
    <div>
      <PageHeader title="Subjects" description={`${subjects.length} subject${subjects.length === 1 ? '' : 's'} this term`} actions={<Button icon={<Plus size={16} />} onClick={() => setForm({ open: true })}>New subject</Button>} />
      {subjects.length === 0 ? <Card><EmptyState icon={<BookOpen size={20} />} title="No subjects yet" body="Add the courses you're taking to organise tasks, timetable and study time." action={<Button onClick={() => setForm({ open: true })} icon={<Plus size={15} />}>New subject</Button>} /></Card> : (
        <motion.ul variants={stagger(0.05)} initial="hidden" animate="show" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ s, p }) => (
            <motion.li key={s.id} variants={fadeUp} layout>
              <button onClick={() => { setShown(30); setDetail(s.id) }} className="card w-full h-full text-left p-5 group relative overflow-hidden hover:shadow-md hover:-translate-y-0.5 transition-[transform,box-shadow] duration-300 ease-[var(--ease-out-expo)]">
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: s.color }} />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium tracking-wide text-muted">{s.code ?? 'Subject'} {s.origin === 'sample' && <SampleTag />}</p>
                    <h2 className="text-[18px] font-semibold tracking-[-0.02em] mt-0.5 truncate">{s.name}</h2>
                  </div>
                  <Ring value={p.targetRate} size={50} stroke={5} color={s.color} label={`${Math.round(p.targetRate * 100)}% of weekly target`}>{Math.round(p.targetRate * 100)}%</Ring>
                </div>
                {s.description && <p className="text-[13px] text-muted mt-2 line-clamp-2">{s.description}</p>}
                <div className="grid grid-cols-2 gap-3 mt-4 text-[12.5px]">
                  <div><p className="text-muted">This week</p><p className="font-semibold text-[15px] tabular">{formatDuration(p.weekMinutes)} <span className="text-faint font-normal">/ {formatDuration(s.weeklyTargetMinutes)}</span></p></div>
                  <div><p className="text-muted">Tasks</p><p className="font-semibold text-[15px] tabular">{p.done}<span className="text-faint font-normal">/{p.tasks} done</span></p></div>
                </div>
                <Progress value={p.taskRate} color={s.color} className="mt-3" label={`${s.name} task progress`} />
              </button>
            </motion.li>
          ))}
        </motion.ul>
      )}

      <Modal open={!!current} onClose={() => setDetail(null)} title={current?.name ?? ''} description={current?.code} size="lg">
        {current && cp && (
          <div className="space-y-6 pb-2">
            {current.description && <p className="text-[14px] text-ink-2">{current.description}</p>}
            <div className="grid grid-cols-3 gap-4 p-4 rounded-[14px] bg-surface-2">
              <Stat label="This week" value={formatDuration(cp.weekMinutes)} hint={`of ${formatDuration(current.weeklyTargetMinutes)}`} />
              <Stat label="All time" value={formatDuration(cp.totalMinutes)} />
              <Stat label="Tasks done" value={`${Math.round(cp.taskRate * 100)}%`} hint={`${cp.done} of ${cp.tasks}`} />
            </div>
            <section>
              <div className="flex items-center justify-between mb-1"><h3 className="text-[14px] font-semibold">Tasks</h3><Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setTaskForm({ open: true, subjectId: current.id })}>Add task</Button></div>
              {ownTasks.length === 0 ? <p className="text-[13.5px] text-muted py-3">No tasks for this subject yet.</p> : <ul className="-mx-3"><AnimatePresence initial={false}>{ownTasks.slice(0, shown).map(t => <TaskRow key={t.id} task={t} subject={current} onOpen={task => setTaskForm({ open: true, task })} />)}</AnimatePresence></ul>}
              {ownTasks.length > shown && <button className="min-h-8 text-[13px] font-medium text-accent" onClick={() => setShown(n => n + 100)}>Show more ({ownTasks.length - shown} left)</button>}
            </section>
            <section>
              <h3 className="text-[14px] font-semibold mb-2">Recent study</h3>
              {ownSessions.length === 0 ? <p className="text-[13.5px] text-muted">No study sessions logged yet.</p> : (
                <ul className="space-y-1">{ownSessions.map(s => <li key={s.id} className="flex items-center gap-3 text-[13.5px] py-1.5"><Clock3 size={14} className="text-muted" /><span className="flex-1 truncate">{s.title}</span><span className="text-muted">{formatDate(s.date)}</span><span className="font-medium tabular w-14 text-right">{formatDuration(studyMinutes(s))}</span></li>)}</ul>
              )}
            </section>
            <div className="flex gap-2 pt-2 border-t border-line">
              <Button variant="secondary" icon={<Pencil size={14} />} onClick={() => { setForm({ open: true, subject: current }) }}>Edit subject</Button>
              <IconButton label="Delete subject" className="ml-auto hover:text-danger hover:bg-danger-soft" onClick={() => setConfirm(current)}><Trash2 size={17} /></IconButton>
            </div>
          </div>
        )}
      </Modal>

      <SubjectForm open={form.open} subject={form.subject} onClose={() => setForm({ open: false })} />
      <TaskForm open={taskForm.open} task={taskForm.task} defaults={taskForm.subjectId ? { subjectId: taskForm.subjectId } : undefined} onClose={() => setTaskForm({ open: false })} />
      <Confirm open={!!confirm} onClose={() => setConfirm(null)} title={`Delete ${confirm?.name ?? 'subject'}?`} body="Its tasks, timetable slots, events and sessions are kept but no longer linked to a subject." confirmLabel="Delete subject"
        onConfirm={() => { if (!confirm) return; const name = confirm.name; setDetail(null); void deleteSubject(confirm.id).then(undo => toast(`Deleted ${name}`, { label: 'Undo', run: () => { void undo() } })) }} />
    </div>
  )
}
