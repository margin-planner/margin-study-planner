import { useMemo, useState } from 'react'
import { ArrowRight, Play, Sparkle } from 'lucide-react'
import { useCollection } from '../state/store'
import { useSettings, useTimer } from '../state/settings'
import { startQuickSession } from '../services'
import { suggest } from '../lib/priority'
import { nowMinutes, today } from '../lib/date'
import { navigate } from '../lib/router'
import { Button, Card, SubjectDot } from './ui'
import type { Task } from '../types'

/** "What should I do now?": the task to start with, and why. The rules are in lib/priority.ts. */
export function NowCard({ onOpen }: { onOpen: (t: Task) => void }) {
  const tasks = useCollection('tasks'), subjects = useCollection('subjects'), events = useCollection('events')
  const timer = useTimer(), settings = useSettings(), t = today(), hour = Math.floor(nowMinutes() / 60)
  const [skip, setSkip] = useState(0)
  const list = useMemo(() => suggest(tasks, subjects, events, t, hour * 60).slice(0, 5), [tasks, subjects, events, t, hour])
  const at = list.length ? skip % list.length : 0, top = list[at]
  if (!top) return null
  const s = subjects.find(x => x.id === top.task.subjectId)
  const start = async () => { if (!timer) await startQuickSession({ title: top.task.title.slice(0, 200), subjectId: top.task.subjectId, plannedMinutes: Math.min(top.task.estimateMinutes ?? settings.defaultSessionMinutes, 120) }); navigate('sessions') }
  return (
    <Card className="p-5 sm:p-6 mb-5" aria-labelledby="now-h">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="flex-1 min-w-[min(100%,260px)]">
          <h2 id="now-h" className="flex items-center gap-1.5 text-[12.5px] font-medium text-accent"><Sparkle size={13} />What should I do now?</h2>
          <button className="mt-1 text-left text-[20px] font-semibold tracking-[-0.02em] leading-snug hover:text-accent transition-colors" onClick={() => onOpen(top.task)}>{top.task.title}</button>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">{s && <span className="inline-flex items-center gap-1.5"><SubjectDot color={s.color} className="size-2" />{s.name}</span>}{top.reasons.map(r => <span key={r}>· {r}</span>)}</p>
        </div>
        <div className="flex gap-2">
          {list.length > 1 && <Button variant="ghost" onClick={() => setSkip(at + 1)}>Something else</Button>}
          <Button icon={timer ? undefined : <Play size={15} />} onClick={() => void start()}>{timer ? <>Open timer <ArrowRight size={14} /></> : 'Start on this'}</Button>
        </div>
      </div>
    </Card>
  )
}
