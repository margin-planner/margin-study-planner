import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Minus, Pencil, Plus, Target, Trophy } from 'lucide-react'
import { useCollection } from '../../state/store'
import { Button, Card, EmptyState, IconButton, PageHeader, Progress, SampleTag, Segmented, Stat, SubjectDot, cx } from '../../components/ui'
import { GoalForm } from '../../components/forms/Forms'
import { goalsService } from '../../services'
import { relativeDayInline } from '../../lib/date'
import { goalRecord } from '../../lib/goals'
import { ease, fadeUp, stagger } from '../../lib/motion'
import { toast } from '../../components/ui/Toast'
import type { Goal, GoalPeriod } from '../../types'

const SECTIONS: { period: GoalPeriod; title: string; hint: string }[] = [
  { period: 'daily', title: 'Daily', hint: 'Small things that keep momentum' },
  { period: 'weekly', title: 'Weekly', hint: 'What this week should add up to' },
  { period: 'long-term', title: 'Long-term', hint: 'Term and year ambitions' },
]

export default function Goals() {
  const goals = useCollection('goals'), subjects = useCollection('subjects')
  const [form, setForm] = useState<{ open: boolean; goal?: Goal | null; period?: GoalPeriod }>({ open: false })
  const [show, setShow] = useState<'active' | 'all'>('active')
  const done = goals.filter(g => g.completed).length
  const avg = goals.length ? goals.reduce((a, g) => a + Math.min(1, g.progress / g.target), 0) / goals.length : 0
  const visible = useMemo(() => show === 'all' ? goals : goals.filter(g => !g.completed), [goals, show])

  const bump = async (g: Goal, d: number) => {
    const wasDone = g.completed
    const next = await goalsService.setProgress(g, g.progress + d)
    if (!wasDone && next.completed) toast(`Goal reached: ${g.title}`)
  }

  return (
    <div>
      <PageHeader title="Goals" description="Daily habits, weekly targets and long-term ambitions" actions={<Button icon={<Plus size={16} />} onClick={() => setForm({ open: true })}>New goal</Button>} />
      <Card className="p-5 mb-5 flex flex-wrap items-center gap-x-10 gap-y-4">
        <Stat label="Active goals" value={goals.length - done} />
        <Stat label="Completed" value={done} tone="success" />
        <div className="flex-1 min-w-[200px]"><p className="text-[12.5px] text-muted mb-2">Average progress · {Math.round(avg * 100)}%</p><Progress value={avg} label="Average goal progress" /></div>
        <Segmented label="Show" value={show} onChange={setShow} options={[{ value: 'active', label: 'Active' }, { value: 'all', label: 'All' }]} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-3">
        {SECTIONS.map(sec => { const list = visible.filter(g => g.period === sec.period); return (
          <section key={sec.period} aria-labelledby={`g-${sec.period}`}>
            <div className="flex items-end justify-between mb-3">
              <div><h2 id={`g-${sec.period}`} className="text-[16px] font-semibold tracking-[-0.01em]">{sec.title}</h2><p className="text-[12.5px] text-muted">{sec.hint}</p></div>
              <IconButton label={`Add ${sec.title.toLowerCase()} goal`} size="sm" onClick={() => setForm({ open: true, period: sec.period })}><Plus size={16} /></IconButton>
            </div>
            {list.length === 0 ? <Card><EmptyState icon={<Target size={18} />} title={`No ${sec.title.toLowerCase()} goals`} action={<Button size="sm" variant="secondary" onClick={() => setForm({ open: true, period: sec.period })}>Add one</Button>} /></Card> : (
              <motion.ul variants={stagger(0.05)} initial="hidden" animate="show" className="space-y-3">
                <AnimatePresence initial={false}>
                  {list.map(g => { const s = subjects.find(x => x.id === g.subjectId), pct = Math.min(1, g.progress / g.target), step = g.target >= 60 ? 15 : g.target >= 20 ? 5 : 1; return (
                    <motion.li key={g.id} variants={fadeUp} layout exit={{ opacity: 0, scale: 0.97 }} className={cx('card p-4 relative overflow-hidden', g.completed && 'bg-success-soft border-success/25')}>
                      <div className="flex items-start gap-3">
                        <motion.button whileTap={{ scale: 0.85 }} onClick={() => void goalsService.toggleComplete(g).then(n => n.completed && toast(`Goal reached: ${g.title}`))} aria-pressed={g.completed} aria-label={g.completed ? `Mark “${g.title}” not complete` : `Complete “${g.title}”`}
                          className={cx('mt-0.5 size-7 flex-none rounded-full grid place-items-center border-2 transition-colors', g.completed ? 'bg-success border-success text-white' : 'border-line-strong text-transparent hover:border-success')}>
                          <AnimatePresence>{g.completed && <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}><Check size={15} strokeWidth={3} /></motion.span>}</AnimatePresence>
                        </motion.button>
                        <div className="flex-1 min-w-0">
                          <p className={cx('text-[14.5px] font-medium', g.completed && 'text-ink-2')}>{g.title}</p>
                          <p className="text-[12px] text-muted mt-0.5 flex flex-wrap items-center gap-x-2">{s && <span className="inline-flex items-center gap-1"><SubjectDot color={s.color} className="size-2" />{s.name}</span>}{g.period === 'long-term' ? g.dueDate && <span>Due {relativeDayInline(g.dueDate)}</span> : <span>{(r => r.of === 1 ? (r.met ? 'Reached last time' : 'Not reached last time') : r.of ? `Reached ${r.met} of the last ${r.of} ${g.period === 'daily' ? 'days' : 'weeks'}` : `Starts again every ${g.period === 'daily' ? 'day' : 'week'}`)(goalRecord(g))}</span>}{g.origin === 'sample' && <SampleTag />}</p>
                        </div>
                        <IconButton label={`Edit “${g.title}”`} size="sm" onClick={() => setForm({ open: true, goal: g })}><Pencil size={14} /></IconButton>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <Progress value={pct} color={g.completed ? 'var(--success)' : undefined} className="flex-1" label={`${g.title} progress`} />
                        <span className="text-[12.5px] tabular text-ink-2 whitespace-nowrap">{g.progress}/{g.target} {g.unit}</span>
                      </div>
                      {!g.completed && <div className="flex gap-1.5 mt-3">
                        <Button size="sm" variant="secondary" aria-label={`Decrease by ${step}`} onClick={() => void bump(g, -step)} disabled={g.progress <= 0}><Minus size={14} /></Button>
                        <Button size="sm" variant="subtle" icon={<Plus size={14} />} onClick={() => void bump(g, step)}>{step} {g.unit}</Button>
                      </div>}
                      {g.completed && <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-success"><Trophy size={14} />Completed</motion.div>}
                    </motion.li>) })}
                </AnimatePresence>
              </motion.ul>
            )}
          </section>) })}
      </div>

      <GoalForm open={form.open} goal={form.goal} defaults={form.period ? { period: form.period } : undefined} onClose={() => setForm({ open: false })} />
    </div>
  )
}
