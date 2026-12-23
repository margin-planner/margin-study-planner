import { useEffect, useState, type FormEvent } from 'react'
import { useCollection } from '../state/store'
import { updateSettings, useSettings } from '../state/settings'
import { currentArea, useAccount, useGuestItems, useSync } from '../services/account'
import { countSample, removeSampleData, subjectsService, tasksService } from '../services'
import { driver } from '../services/storage'
import { SUBJECT_COLORS } from '../data/colors'
import { addDaysStr, today } from '../lib/date'
import { navigate } from '../lib/router'
import { Button, cx } from './ui'
import { Modal } from './ui/Modal'
import { toast } from './ui/Toast'

const KEY = 'welcomed'
/** A short, skippable start: subjects, a first task, a daily goal. Never shown to someone who already has their own things. */
export function Welcome() {
  const account = useAccount(), sync = useSync(), settings = useSettings()
  const subjects = useCollection('subjects'), tasks = useCollection('tasks'), slots = useCollection('timetable'), events = useCollection('events')
  const [open, setOpen] = useState(false), [step, setStep] = useState(0), [busy, setBusy] = useState(false)
  const [names, setNames] = useState(''), [task, setTask] = useState(''), [due, setDue] = useState(addDaysStr(today(), 1)), [clear, setClear] = useState(true)
  const own = [subjects, tasks, slots, events].some(xs => xs.some(x => x.origin === 'user')), sample = countSample()
  // (one dialog at a time: first the question about earlier guest work)
  const waiting = useGuestItems() > 0, ready = !waiting && account.status !== 'connecting' && (account.status !== 'signed-in' || sync.loaded)
  useEffect(() => { if (ready && !own && !driver.get(currentArea() + KEY) && !driver.get(KEY)) { const t = setTimeout(() => setOpen(true), 700); return () => clearTimeout(t) } }, [ready, own])
  useEffect(() => { if (waiting) setOpen(false) }, [waiting])
  const done = () => { driver.set(currentArea() + KEY, true); setOpen(false) }
  const list = [...new Set(names.split(/[,\n]/).map(x => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 12)

  const finish = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (due && !(due >= '1900-01-01' && due <= '2200-12-31' && due.length === 10)) { toast('Check the year of the date.'); return setStep(1) }
    setBusy(true)
    try {
      if (clear && sample) await removeSampleData()
      const have = new Set(subjects.filter(s => !(clear && s.origin === 'sample')).map(s => s.name.toLowerCase()))
      let first: string | undefined
      for (const [i, name] of list.entries()) if (!have.has(name.toLowerCase())) { const s = await subjectsService.create({ name, color: SUBJECT_COLORS[i % SUBJECT_COLORS.length], weeklyTargetMinutes: 240 }); first ??= s.id }
      if (task.trim()) await tasksService.create({ title: task.trim(), priority: 'medium', category: 'assignment', completed: false, dueDate: due || undefined, subjectId: list.length === 1 ? first : undefined })
      done(); navigate('overview'); toast("You're set. Add your classes under Timetable when you're ready.", { label: 'Timetable', run: () => navigate('timetable') }, 9000)
    } finally { setBusy(false) }
  }
  const steps = ['Subjects', 'First task', 'Daily goal']
  return (
    <Modal open={open} onClose={done} title="Set up your planner" description={`Step ${step + 1} of 3: ${steps[step].toLowerCase()}`}
      footer={<>
        <Button type="button" variant="ghost" className="mr-auto" onClick={done}>{sample ? 'Skip and look around' : 'Skip'}</Button>
        {step > 0 && <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>}
        {step < 2 ? <Button key="next" type="button" onClick={() => setStep(step + 1)}>Next</Button> : <Button key="done" type="submit" form="welcome" disabled={busy}>{busy ? 'Setting up…' : 'Finish'}</Button>}
      </>}>
      <form id="welcome" onSubmit={finish} className="space-y-4 min-h-[190px]">
        {step === 0 && <>
          <div><label className="label" htmlFor="w-subj">What are you studying?</label><textarea id="w-subj" data-autofocus rows={3} className="field" value={names} onChange={e => setNames(e.target.value)} placeholder="Physics, Maths, History" /><p className="text-[12.5px] text-muted mt-1.5">Separate subjects with commas. You can change them later.</p></div>
          {list.length > 0 && <ul className="flex flex-wrap gap-2">{list.map((n, i) => <li key={n} className="inline-flex items-center gap-2 h-7 px-3 rounded-full bg-surface-2 text-[13px]"><span className="size-2.5 rounded-full" style={{ background: SUBJECT_COLORS[i % SUBJECT_COLORS.length] }} />{n}</li>)}</ul>}
        </>}
        {step === 1 && <div className="grid sm:grid-cols-[1fr_170px] gap-4">
          <div><label className="label" htmlFor="w-task">What's due next?</label><input id="w-task" className="field" maxLength={200} value={task} onChange={e => setTask(e.target.value)} placeholder="Lab report" /></div>
          <div><label className="label" htmlFor="w-due">Due</label><input id="w-due" type="date" className="field" value={due} onChange={e => setDue(e.target.value)} /></div>
          <p className="text-[12.5px] text-muted sm:col-span-2">Classes that repeat every week go in your timetable; one-off work with a deadline is a task.</p>
        </div>}
        {step === 2 && <>
          <div><p className="label" id="w-goal">How much do you want to study on a normal day?</p><div className="grid grid-cols-4 gap-2" role="radiogroup" aria-labelledby="w-goal">{[60, 120, 180, 240].map(m => <button type="button" key={m} role="radio" aria-checked={settings.dailyStudyGoalMinutes === m} onClick={() => updateSettings({ dailyStudyGoalMinutes: m })} className={cx('h-10 rounded-[10px] border text-[13.5px] font-medium', settings.dailyStudyGoalMinutes === m ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong')}>{m / 60}h</button>)}</div></div>
          {sample > 0 && <label className="flex items-center gap-2.5 text-[14px] cursor-pointer"><input type="checkbox" className="check" checked={clear} onChange={e => setClear(e.target.checked)} />Remove the sample data</label>}
        </>}
      </form>
    </Modal>
  )
}
