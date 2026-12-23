import { memo } from 'react'
import { motion } from 'motion/react'
import { CalendarClock, Flag, Repeat2, Timer } from 'lucide-react'
import type { Subject, Task } from '../types'
import { tasksService } from '../services'
import { formatDuration, relativeDay, relativeDayInline, today, formatTime } from '../lib/date'
import { describeRepeat } from '../lib/recurrence'
import { useSettings } from '../state/settings'
import { SampleTag, SubjectDot, cx } from './ui'
import { toast } from './ui/Toast'
import { ease } from '../lib/motion'

export const priorityStyle: Record<Task['priority'], string> = {
  urgent: 'text-danger', high: 'text-warning', medium: 'text-accent', low: 'text-faint',
}

/** One task line. Completing it animates the check, strikes the title and offers Undo. */
export const TaskRow = memo(function TaskRow({ task, subject, onOpen, compact }: { task: Task; subject?: Subject; onOpen?: (t: Task) => void; compact?: boolean }) {
  const overdue = !task.completed && !!task.dueDate && task.dueDate < today()
  const { timeFormat } = useSettings()
  const toggle = async () => {
    const next = !task.completed, again = await tasksService.setCompleted(task.id, next)
    if (next) toast(`Completed “${task.title}”${again ? `. Next one: ${relativeDayInline(again)}` : ''}`, { label: 'Undo', run: () => { void tasksService.setCompleted(task.id, false) } })
  }
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12, transition: { duration: 0.2 } }} transition={{ duration: 0.28, ease }}
      className={cx('group flex items-start gap-3 rounded-[12px] px-3 hover:bg-surface-2/70 transition-colors', compact ? 'py-2' : 'py-2.5')}>
      <input type="checkbox" className="check mt-0.5" checked={task.completed} onChange={toggle} aria-label={`${task.completed ? 'Mark not done' : 'Complete'}: ${task.title}`} />
      <button className="flex-1 min-w-0 text-left" onClick={() => onOpen?.(task)}>
        <span className="relative inline-block max-w-full">
          <span className={cx('block truncate text-[14px] transition-colors duration-300', task.completed ? 'text-faint' : 'text-ink')}>{task.title}</span>
          <motion.span aria-hidden className="absolute left-0 right-0 top-1/2 h-px bg-faint origin-left" initial={false} animate={{ scaleX: task.completed ? 1 : 0 }} transition={{ duration: 0.35, ease }} />
        </span>
        {!compact && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
            {subject && <span className="inline-flex items-center gap-1.5"><SubjectDot color={subject.color} className="size-2" />{subject.name}</span>}
            {task.dueDate && <span className={cx('inline-flex items-center gap-1', overdue && 'text-danger font-medium')}><CalendarClock size={12} />{relativeDay(task.dueDate)}{task.dueTime ? ` · ${formatTime(task.dueTime, timeFormat)}` : ''}</span>}
            <span className={cx('inline-flex items-center gap-1 capitalize', priorityStyle[task.priority])}><Flag size={11} />{task.priority}</span>
            {task.estimateMinutes && <span className="inline-flex items-center gap-1"><Timer size={11} />{formatDuration(task.estimateMinutes)}</span>}
            {task.repeat && <span className="inline-flex items-center gap-1"><Repeat2 size={12} />{describeRepeat(task.repeat)}</span>}
            {task.origin === 'sample' && <SampleTag />}
          </span>
        )}
      </button>
      {compact && task.dueDate && <span className={cx('text-[12px] whitespace-nowrap pt-0.5', overdue ? 'text-danger font-medium' : 'text-muted')}>{relativeDay(task.dueDate)}</span>}
    </motion.li>
  )
})
