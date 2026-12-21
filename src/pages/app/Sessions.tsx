import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, Pause, Play, Plus, RotateCcw, Square, Timer as TimerIcon } from 'lucide-react'
import { useCollection } from '../../state/store'
import { timerActions, timerElapsed, useSettings, useTimer } from '../../state/settings'
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, SampleTag, Stat, SubjectDot, cx } from '../../components/ui'
import { SessionForm } from '../../components/forms/Forms'
import { discardTimer, finishTimer, startQuickSession } from '../../services'
import { toast } from '../../components/ui/Toast'
import { formatClock, formatDate, formatDuration, formatTime, relativeDay, today, addDaysStr } from '../../lib/date'
import { studyMinutes } from '../../lib/selectors'
import { useNow } from '../../lib/hooks'
import { ease } from '../../lib/motion'
import type { StudySession } from '../../types'

export default function Sessions() {
  const settings = useSettings()
  const sessions = useCollection('sessions'), subjects = useCollection('subjects')
  const timer = useTimer()
  useNow(1000, !!timer?.running)
  const [form, setForm] = useState<{ open: boolean; session?: StudySession | null }>({ open: false })
  const [quickSubject, setQuickSubject] = useState('')
  const [quickMinutes, setQuickMinutes] = useState(settings.defaultSessionMinutes)
  const [shown, setShown] = useState(10)
  const t = today()
  const sub = (id?: string) => subjects.find(s => s.id === id)

  const active = timer ? sessions.find(s => s.id === timer.sessionId) : undefined
  const elapsed = timerElapsed(timer)
  const planned = useMemo(() => sessions.filter(s => s.status === 'planned' && s.id !== timer?.sessionId).sort((a, b) => (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? ''))), [sessions, timer?.sessionId])
  const history = useMemo(() => sessions.filter(s => s.status === 'completed').sort((a, b) => (b.completedAt ?? b.date).localeCompare(a.completedAt ?? a.date)), [sessions])
  const todayMin = history.filter(s => s.date === t).reduce((a, s) => a + studyMinutes(s), 0) + (timer ? Math.floor(elapsed / 60) : 0)
  const weekStart = addDaysStr(t, -6)
  const weekMin = history.filter(s => s.date >= weekStart).reduce((a, s) => a + studyMinutes(s), 0)
  const avg = history.length ? Math.round(history.reduce((a, s) => a + studyMinutes(s), 0) / history.length) : 0

  const start = (s: StudySession) => { if (timer) return toast('Finish the current session first'); timerActions.start(s.id, s.actualSeconds) }
  const busy = useRef(false)
  const once = async (job: () => Promise<void>) => { if (busy.current) return; busy.current = true; try { await job() } finally { busy.current = false } }
  const quickStart = () => once(() => startQuickSession({ title: sub(quickSubject)?.name ? `${sub(quickSubject)!.name} focus` : 'Focus session', subjectId: quickSubject || undefined, plannedMinutes: quickMinutes }))
  const finish = () => once(async () => {
    const { seconds, title } = await finishTimer()
    toast(seconds ? `Logged ${formatDuration(seconds / 60)} of ${title}` : 'Less than a minute, so nothing was logged')
  })
  const discard = () => once(async () => { await discardTimer(); toast('Timer discarded') })

  const planned100 = active ? active.plannedMinutes * 60 : 1
  const pct = Math.min(1, elapsed / planned100)
  const R = 118, C = 2 * Math.PI * R
  const color = sub(active?.subjectId)?.color ?? 'var(--accent)'

  return (
    <div>
      <PageHeader title="Study sessions" description="Focus with a timer and keep a record of your study time" actions={<Button variant="secondary" icon={<Plus size={16} />} onClick={() => setForm({ open: true })}>Plan session</Button>} />

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        {/* Timer */}
        <Card className="p-6 sm:p-8 flex flex-col items-center text-center">
          <AnimatePresence mode="wait" initial={false}>
            {timer && !active ? (
              <motion.div key="lost" className="w-full max-w-[380px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{formatClock(elapsed)}</h2>
                <p className="text-[14px] text-muted mt-1 mb-5">The session this timer belongs to was deleted. You can still log the time.</p>
                <div className="flex justify-center gap-2"><Button onClick={() => void finish()}>Log the time</Button><Button variant="ghost" onClick={() => void discard()}>Discard</Button></div>
              </motion.div>
            ) : timer && active ? (
              <motion.div key="run" className="w-full flex flex-col items-center" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
                <div className="flex items-center gap-2 text-[13.5px] text-muted mb-4"><SubjectDot color={color} />{active.title}{sub(active.subjectId) && <span>· {sub(active.subjectId)!.name}</span>}</div>
                <div className="relative w-[min(260px,70vw)] aspect-square" role="timer" aria-label={`${formatClock(elapsed)} elapsed of ${active.plannedMinutes} minutes`}>
                  <svg viewBox="0 0 260 260" className="w-full h-full -rotate-90">
                    <circle cx="130" cy="130" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="8" />
                    <circle cx="130" cy="130" r={R} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
                  </svg>
                  <div className="absolute inset-0 grid place-items-center">
                    <div>
                      <p className="text-[48px] sm:text-[56px] font-semibold tracking-[-0.04em] tabular leading-none">{formatClock(elapsed)}</p>
                      <p className="text-[13px] text-muted mt-2">{elapsed >= planned100 ? <span className="text-success font-medium">Planned time reached</span> : `${formatDuration(Math.max(0, (planned100 - elapsed) / 60))} left of ${formatDuration(active.plannedMinutes)}`}</p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-2 mt-6">
                  {timer.running
                    ? <Button size="lg" variant="secondary" icon={<Pause size={17} />} onClick={timerActions.pause}>Pause</Button>
                    : <Button size="lg" icon={<Play size={17} />} onClick={timerActions.resume}>Resume</Button>}
                  <Button size="lg" icon={<Square size={15} />} onClick={() => void finish()}>Finish & log</Button>
                  <Button size="lg" variant="ghost" icon={<RotateCcw size={16} />} onClick={() => void discard()}>Discard</Button>
                </div>
                {!timer.running && <Badge tone="warning" className="mt-4">Paused</Badge>}
              </motion.div>
            ) : (
              <motion.div key="idle" className="w-full max-w-[380px]" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
                <div className="mx-auto size-16 rounded-[20px] bg-accent-soft text-accent grid place-items-center mb-4"><TimerIcon size={28} /></div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Start a focus session</h2>
                <p className="text-[14px] text-muted mt-1 mb-5">Pick a subject and a length. The timer keeps running if you switch pages or reload.</p>
                <div className="grid gap-3 text-left">
                  <label><span className="label">Subject</span><select className="field" value={quickSubject} onChange={e => setQuickSubject(e.target.value)}><option value="">No subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                  <div><span className="label">Length</span><div className="grid grid-cols-4 gap-2">{[...new Set([25, 50, 75, 90].includes(settings.defaultSessionMinutes) ? [25, 50, 75, 90] : [25, 50, 90, settings.defaultSessionMinutes])].sort((a, b) => a - b).map(m => <button key={m} onClick={() => setQuickMinutes(m)} aria-pressed={quickMinutes === m} className={cx('h-10 rounded-[10px] border text-[13.5px] font-medium transition-colors', quickMinutes === m ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong hover:border-ink/30')}>{m}m</button>)}</div></div>
                </div>
                <Button size="lg" className="w-full mt-5" icon={<Play size={17} />} onClick={() => void quickStart()}>Start timer</Button>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>

        <div className="grid gap-5 content-start">
          <Card className="p-5 grid grid-cols-3 gap-4">
            <Stat label="Today" value={formatDuration(todayMin)} hint={`goal ${formatDuration(settings.dailyStudyGoalMinutes)}`} />
            <Stat label="Last 7 days" value={formatDuration(weekMin)} />
            <Stat label="Avg session" value={formatDuration(avg)} />
          </Card>
          <Card>
            <CardHeader title="Planned" subtitle={`${planned.length} upcoming`} action={<Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setForm({ open: true })}>Plan</Button>} />
            {planned.length === 0 ? <EmptyState title="Nothing planned" body="Plan sessions ahead so you know what to work on." /> : (
              <ul className="px-3 pb-3 max-h-[300px] overflow-y-auto scrollbar-thin">
                {planned.map(p => { const s = sub(p.subjectId), late = p.date < t; return (
                  <li key={p.id} className="flex items-center gap-3 px-2 py-2.5 rounded-[10px] hover:bg-surface-2/60">
                    <SubjectDot color={s?.color} />
                    <button className="flex-1 min-w-0 text-left" onClick={() => setForm({ open: true, session: p })}>
                      <span className="block text-[14px] truncate">{p.title} {p.origin === 'sample' && <SampleTag />}</span>
                      <span className={cx('text-[12px]', late ? 'text-warning' : 'text-muted')}>{relativeDay(p.date)}{p.start ? ` · ${formatTime(p.start, settings.timeFormat)}` : ''} · {formatDuration(p.plannedMinutes)}</span>
                    </button>
                    <Button size="sm" variant="subtle" icon={<Play size={13} />} disabled={!!timer} onClick={() => start(p)}>Start</Button>
                  </li>) })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader title="History" subtitle={`${history.length} completed sessions`} />
        {history.length === 0 ? <EmptyState icon={<CheckCircle2 size={20} />} title="No sessions yet" body="Finish a timed session and it appears here." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead><tr className="text-left text-[12px] text-muted border-y border-line"><th className="font-medium px-5 py-2">Session</th><th className="font-medium px-3 py-2 hidden sm:table-cell">Subject</th><th className="font-medium px-3 py-2">Date</th><th className="font-medium px-5 py-2 text-right">Time</th></tr></thead>
              <tbody>
                {history.slice(0, shown).map(h => { const s = sub(h.subjectId); return (
                  <tr key={h.id} className="border-b border-line last:border-0 hover:bg-surface-2/50 cursor-pointer" onClick={() => setForm({ open: true, session: h })}>
                    <td className="px-5 py-2.5"><button className="font-medium text-left min-h-6" onClick={e => { e.stopPropagation(); setForm({ open: true, session: h }) }}>{h.title}</button>{h.origin === 'sample' && <span className="ml-2"><SampleTag /></span>}</td>
                    <td className="px-3 py-2.5 hidden sm:table-cell"><span className="inline-flex items-center gap-2 text-ink-2"><SubjectDot color={s?.color} />{s?.name ?? '—'}</span></td>
                    <td className="px-3 py-2.5 text-muted whitespace-nowrap">{formatDate(h.date)}</td>
                    <td className="px-5 py-2.5 text-right tabular font-medium">{formatDuration(studyMinutes(h))}</td>
                  </tr>) })}
              </tbody>
            </table>
            {history.length > 10 && <div className="px-5 py-3 border-t border-line flex gap-5">{history.length > shown && <button className="min-h-6 text-[13px] font-medium text-accent" onClick={() => setShown(n => n + 100)}>Show more ({history.length - shown} left)</button>}{shown > 10 && <button className="min-h-6 text-[13px] text-muted hover:text-ink" onClick={() => setShown(10)}>Show less</button>}</div>}
          </div>
        )}
      </Card>

      <SessionForm open={form.open} session={form.session} onClose={() => setForm({ open: false })} />
    </div>
  )
}
