import { useDeferredValue, useMemo, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDownUp, CircleCheck, ListFilter, Plus, Search, X } from 'lucide-react'
import { useCollection } from '../../state/store'
import { Button, Card, EmptyState, PageHeader, Segmented, cx } from '../../components/ui'
import { TaskRow } from '../../components/TaskRow'
import { CATEGORIES, PRIORITIES, TaskForm } from '../../components/forms/Forms'
import { tasksService } from '../../services'
import { priorityRank, taskStats } from '../../lib/selectors'
import { addDaysStr, today } from '../../lib/date'
import { toast } from '../../components/ui/Toast'
import type { Priority, Task, TaskCategory } from '../../types'

type Status = 'open' | 'done' | 'overdue' | 'all'
type Sort = 'due' | 'priority' | 'created' | 'title'

export default function Tasks() {
  const tasks = useCollection('tasks'), subjects = useCollection('subjects')
  const [status, setStatus] = useState<Status>('open')
  const [query, setQuery] = useState('')
  const q = useDeferredValue(query.trim().toLowerCase())
  const [subject, setSubject] = useState('')
  const [priority, setPriority] = useState<'' | Priority>('')
  const [category, setCategory] = useState<'' | TaskCategory>('')
  const [sort, setSort] = useState<Sort>('due')
  const [showFilters, setShowFilters] = useState(false)
  const [shown, setShown] = useState(100)
  const [form, setForm] = useState<{ open: boolean; task?: Task | null }>({ open: false })
  const [quick, setQuick] = useState('')
  const t = today()
  const sub = (id?: string) => subjects.find(s => s.id === id)
  const stats = useMemo(() => taskStats(tasks), [tasks])

  const filtered = useMemo(() => {
    let list = tasks.filter(x =>
      (status === 'all' || (status === 'open' && !x.completed) || (status === 'done' && x.completed) || (status === 'overdue' && !x.completed && !!x.dueDate && x.dueDate < t)) &&
      (!subject || (subject === 'none' ? !x.subjectId : x.subjectId === subject)) && (!priority || x.priority === priority) && (!category || x.category === category) &&
      (!q || x.title.toLowerCase().includes(q) || (x.notes ?? '').toLowerCase().includes(q) || (sub(x.subjectId)?.name.toLowerCase().includes(q) ?? false)))
    const by: Record<Sort, (a: Task, b: Task) => number> = {
      due: (a, b) => (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99') || priorityRank[a.priority] - priorityRank[b.priority],
      priority: (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'),
      created: (a, b) => b.createdAt.localeCompare(a.createdAt),
      title: (a, b) => a.title.localeCompare(b.title),
    }
    list = [...list].sort(by[sort])
    return list
  }, [tasks, status, subject, priority, category, q, sort, t]) // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    if (sort !== 'due') return [{ key: 'all', label: '', items: filtered }]
    const week = addDaysStr(t, 7)
    const g: Record<string, Task[]> = { Overdue: [], Today: [], 'This week': [], Later: [], 'No date': [], Completed: [] }
    for (const x of filtered) {
      if (x.completed && status !== 'done') g.Completed.push(x)
      else if (!x.dueDate) g['No date'].push(x)
      else if (x.dueDate < t && !x.completed) g.Overdue.push(x)
      else if (x.dueDate === t) g.Today.push(x)
      else if (x.dueDate <= week) g['This week'].push(x)
      else g.Later.push(x)
    }
    return Object.entries(g).filter(([, v]) => v.length).map(([key, items]) => ({ key, label: key, items }))
  }, [filtered, sort, t, status])

  const activeFilters = [subject, priority, category].filter(Boolean).length
  const adding = useRef(false)
  const quickAdd = async (e: FormEvent) => {
    e.preventDefault(); const title = quick.trim(); if (!title || adding.current) return
    adding.current = true; setQuick('')
    try { await tasksService.create({ title, priority: 'medium', category: 'assignment', completed: false, dueDate: t }); toast('Task added for today') } finally { adding.current = false }
  }
  const clearCompleted = async () => {
    const done = tasks.filter(x => x.completed), ids = new Set(done.map(x => x.id))
    await tasksService.removeWhere(x => ids.has(x.id))
    toast(`Cleared ${done.length} completed task${done.length === 1 ? '' : 's'}`, { label: 'Undo', run: () => { void tasksService.restoreAll(done) } })
  }

  return (
    <div>
      <PageHeader title="Tasks" description={`${stats.pending} open · ${stats.done} done${stats.overdue ? ` · ${stats.overdue} overdue` : ''}`} actions={<Button icon={<Plus size={16} />} onClick={() => setForm({ open: true })}>New task</Button>} />

      <Card className="p-3 sm:p-4 mb-4">
        <form onSubmit={quickAdd} className="flex items-center gap-2 mb-3">
          <div className="relative flex-1"><Plus size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" /><input className="field pl-9" value={quick} onChange={e => setQuick(e.target.value)} placeholder="Quick add a task for today, press Enter" aria-label="Quick add task" maxLength={200} /></div>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: 'open', label: 'Open' }, { value: 'overdue', label: 'Overdue' }, { value: 'done', label: 'Done' }, { value: 'all', label: 'All' }]} />
          <div className="relative flex-1 min-w-[180px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input className="field pl-9 h-9" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" />
            {query && <button className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-ink p-1" aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}
          </div>
          <label className="relative inline-flex items-center"><ArrowDownUp size={14} className="absolute left-3 text-faint pointer-events-none" />
            <select aria-label="Sort tasks" className="field h-9 pl-8 pr-8 w-auto" value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="due">Due date</option><option value="priority">Priority</option><option value="created">Newest</option><option value="title">Title</option></select>
          </label>
          <Button variant="secondary" size="sm" className="h-9" icon={<ListFilter size={15} />} aria-expanded={showFilters} onClick={() => setShowFilters(v => !v)}>Filters{activeFilters ? ` · ${activeFilters}` : ''}</Button>
        </div>
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                <select aria-label="Filter by subject" className="field h-9" value={subject} onChange={e => setSubject(e.target.value)}><option value="">All subjects</option><option value="none">No subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                <select aria-label="Filter by priority" className="field h-9 capitalize" value={priority} onChange={e => setPriority(e.target.value as Priority | '')}><option value="">Any priority</option>{PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}</select>
                <select aria-label="Filter by category" className="field h-9" value={category} onChange={e => setCategory(e.target.value as TaskCategory | '')}><option value="">All categories</option>{CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
              </div>
              {activeFilters > 0 && <button className="mt-2 text-[12.5px] text-accent font-medium" onClick={() => { setSubject(''); setPriority(''); setCategory('') }}>Clear filters</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      <Card className="py-2">
        {filtered.length === 0 ? (
          <EmptyState icon={<CircleCheck size={20} />} title={tasks.length ? 'No tasks match' : 'No tasks yet'} body={tasks.length ? 'Try another filter or search.' : 'Add your first task above.'} action={!tasks.length ? <Button onClick={() => setForm({ open: true })} icon={<Plus size={15} />}>New task</Button> : undefined} />
        ) : groups.map(g => (
          <section key={g.key} className="px-2 py-1" aria-label={g.label || 'Tasks'}>
            {g.label && <h2 className={cx('px-3 pt-3 pb-1 text-[12px] font-semibold uppercase tracking-[0.06em]', g.label === 'Overdue' ? 'text-danger' : 'text-faint')}>{g.label} <span className="font-normal normal-case tracking-normal">· {g.items.length}</span></h2>}
            <ul><AnimatePresence initial={false}>{g.items.slice(0, shown).map(x => <TaskRow key={x.id} task={x} subject={sub(x.subjectId)} onOpen={task => setForm({ open: true, task })} />)}</AnimatePresence></ul>
            {g.items.length > shown && <button className="mx-3 my-2 min-h-8 text-[13px] font-medium text-accent" onClick={() => setShown(n => n + 200)}>Show more ({g.items.length - shown} left)</button>}
          </section>
        ))}
        {stats.done > 0 && (status === 'done' || status === 'all') && <div className="px-5 py-3 border-t border-line mt-2"><button className="min-h-6 text-[13px] text-muted hover:text-danger" onClick={() => void clearCompleted()}>Clear {stats.done} completed</button></div>}
      </Card>

      <TaskForm open={form.open} task={form.task} onClose={() => setForm({ open: false })} />
    </div>
  )
}
