import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useCollection } from '../../state/store'
import { useSettings } from '../../state/settings'
import { Button, Card, IconButton, PageHeader, Segmented, cx } from '../../components/ui'
import { EventForm, SessionForm, SlotForm } from '../../components/forms/Forms'
import { blocksForDate, conflicts, layoutLanes, type Block } from '../../lib/selectors'
import { addDays, formatTime, fromMinutes, nowMinutes, toDateStr, toMinutes, today, weekDays } from '../../lib/date'
import { useMediaQuery, useNow } from '../../lib/hooks'
import { ease } from '../../lib/motion'
import type { CalendarEvent, StudySession, TimetableSlot } from '../../types'

const HOUR = 56

export default function Timetable() {
  const settings = useSettings()
  const slots = useCollection('timetable'), events = useCollection('events'), sessions = useCollection('sessions'), subjects = useCollection('subjects')
  const narrow = useMediaQuery('(max-width: 767px)')
  const [view, setView] = useState<'day' | 'week'>(narrow ? 'day' : 'week')
  useEffect(() => { if (narrow) setView('day') }, [narrow])
  const [anchor, setAnchor] = useState(() => new Date())
  const [slotForm, setSlotForm] = useState<{ open: boolean; slot?: TimetableSlot | null; defaults?: Partial<TimetableSlot> }>({ open: false })
  const [eventForm, setEventForm] = useState<{ open: boolean; event?: CalendarEvent | null }>({ open: false })
  const [sessionForm, setSessionForm] = useState<{ open: boolean; session?: StudySession | null }>({ open: false })
  useNow(60000)

  const days = useMemo(() => view === 'week' ? weekDays(anchor, settings.weekStartsOn) : [anchor], [view, anchor, settings.weekStartsOn])
  const perDay = useMemo(() => days.map(d => {
    const ds = toDateStr(d), blocks = blocksForDate(ds, slots, events, sessions)
    return { date: d, ds, blocks, lanes: layoutLanes(blocks), clash: conflicts(blocks) }
  }), [days, slots, events, sessions])
  const totalClashes = perDay.reduce((n, d) => n + d.clash.size, 0)

  const allBlocks = perDay.flatMap(d => d.blocks)
  const startH = Math.min(settings.dayStartHour, ...allBlocks.map(b => Math.floor(toMinutes(b.start) / 60)))
  const endH = Math.max(settings.dayEndHour, ...allBlocks.map(b => Math.ceil(toMinutes(b.end) / 60)))
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i)
  const t = today(), nowM = nowMinutes()
  const sub = (id?: string) => subjects.find(s => s.id === id)
  const step = view === 'week' ? 7 : 1

  const openBlock = (b: Block) => {
    if (b.source === 'timetable') setSlotForm({ open: true, slot: b.ref as TimetableSlot })
    else if (b.source === 'event') setEventForm({ open: true, event: b.ref as CalendarEvent })
    else setSessionForm({ open: true, session: b.ref as StudySession })
  }
  const addAt = (d: Date, h: number) => setSlotForm({ open: true, defaults: { weekday: d.getDay(), start: fromMinutes(h * 60), end: fromMinutes(Math.min(23 * 60 + 59, (h + 1) * 60)) } })
  const rangeLabel = view === 'week'
    ? `${days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${days[6].toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : anchor.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div>
      <PageHeader title="Timetable" description="Your weekly classes, labs and study blocks" actions={<Button icon={<Plus size={16} />} onClick={() => setSlotForm({ open: true, defaults: { weekday: anchor.getDay() } })}>Add slot</Button>} />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }]} />
        <div className="flex items-center gap-1">
          <IconButton label={`Previous ${view}`} onClick={() => setAnchor(a => addDays(a, -step))}><ChevronLeft size={18} /></IconButton>
          <Button variant="secondary" size="sm" onClick={() => setAnchor(new Date())}>Today</Button>
          <IconButton label={`Next ${view}`} onClick={() => setAnchor(a => addDays(a, step))}><ChevronRight size={18} /></IconButton>
        </div>
        <p className="text-[14px] font-medium" aria-live="polite">{rangeLabel}</p>
        {totalClashes > 0 && <span className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] font-medium text-warning bg-warning-soft rounded-full px-2.5 h-7"><AlertTriangle size={13} />{totalClashes} overlapping {totalClashes === 1 ? 'item' : 'items'}</span>}
      </div>

      {view === 'day' && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-3 -mx-1 px-1" role="tablist" aria-label="Pick a day">
          {weekDays(anchor, settings.weekStartsOn).map(d => { const on = toDateStr(d) === toDateStr(anchor); return (
            <button key={d.toISOString()} role="tab" aria-selected={on} onClick={() => setAnchor(d)} className={cx('flex-none w-[52px] py-2 rounded-[12px] border text-center transition-colors', on ? 'bg-ink text-bg border-ink' : 'border-line bg-surface hover:border-line-strong')}>
              <span className="block text-[11px] opacity-70">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className={cx('block text-[16px] font-semibold', toDateStr(d) === t && !on && 'text-accent')}>{d.getDate()}</span>
            </button>) })}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <div className={cx(view === 'week' && 'min-w-[760px]')}>
            {/* day headers */}
            <div className="grid sticky top-0 z-10 bg-surface border-b border-line" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0,1fr))` }}>
              <div />
              {perDay.map(d => (
                <div key={d.ds} className="py-2.5 text-center border-l border-line">
                  <span className="text-[11.5px] text-muted uppercase tracking-wide">{d.date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                  <span className={cx('ml-1.5 inline-grid place-items-center min-w-7 h-7 px-1 rounded-full text-[14px] font-semibold', d.ds === t && 'bg-accent text-accent-ink')}>{d.date.getDate()}</span>
                </div>
              ))}
            </div>
            {/* grid */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view + toDateStr(days[0])} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.22, ease }}
                className="grid relative" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0,1fr))` }}>
                <div>{hours.map(h => <div key={h} className="text-right pr-2 text-[11.5px] text-faint tabular -translate-y-2" style={{ height: HOUR }}>{h === startH ? '' : formatTime(fromMinutes(h * 60), settings.timeFormat)}</div>)}</div>
                {perDay.map(d => {
                  const isToday = d.ds === t, isPast = d.ds < t
                  return (
                    <div key={d.ds} className="relative border-l border-line" style={{ height: hours.length * HOUR }}>
                      {hours.filter(h => !d.blocks.some(b => Math.min((h + 1) * 60, toMinutes(b.end)) - Math.max(h * 60, toMinutes(b.start)) >= 34)).map(h => (   /* (an hour that is mostly taken has no room to press) */
                        <button key={h} onClick={() => addAt(d.date, h)} aria-label={`Add a slot on ${d.date.toLocaleDateString(undefined, { weekday: 'long' })} at ${formatTime(fromMinutes(h * 60), settings.timeFormat)}`}
                          className="group absolute inset-x-0 border-t border-line/70 hover:bg-accent-soft/60 transition-colors" style={{ top: (h - startH) * HOUR, height: HOUR }}>
                          <Plus size={14} className="mx-auto text-accent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                        </button>
                      ))}
                      {d.blocks.map(b => {
                        const s = sub(b.subjectId), l = d.lanes.get(b.id)!, top = (toMinutes(b.start) - startH * 60) / 60 * HOUR, h = Math.max(26, (toMinutes(b.end) - toMinutes(b.start)) / 60 * HOUR - 3)
                        const done = isPast || (isToday && toMinutes(b.end) <= nowM) || (b.source === 'session' && (b.ref as StudySession).status === 'completed')
                        const color = s?.color ?? 'var(--muted)'
                        return (
                          <motion.button key={b.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25, ease }}
                            onClick={() => openBlock(b)}
                            className={cx('absolute rounded-[9px] text-left px-2 py-1 overflow-hidden border transition-[box-shadow,opacity] hover:shadow-md focus-visible:shadow-md', done && 'opacity-75', d.clash.has(b.id) && 'ring-2 ring-warning/70')}
                            style={{ top: top + 1, height: h, left: `calc(${(l.lane / l.lanes) * 100}% + 3px)`, width: `calc(${100 / l.lanes}% - 6px)`, background: `color-mix(in srgb, ${color} 13%, var(--surface))`, borderColor: `color-mix(in srgb, ${color} 35%, transparent)`, borderLeft: `3px solid ${color}` }}>
                            <span className="flex items-center gap-1 text-[12.5px] font-semibold leading-tight text-ink truncate">{done && <Check size={12} className="flex-none" />}<span className="truncate">{b.title}</span></span>
                            <span className="sr-only">{d.clash.has(b.id) ? 'Overlaps another item. ' : ''}{done ? 'Done. ' : ''}{h > 40 ? '' : `${formatTime(b.start, settings.timeFormat)} to ${formatTime(b.end, settings.timeFormat)}`}</span>
                            {h > 40 && <span className="block text-[11.5px] text-ink-2 truncate">{formatTime(b.start, settings.timeFormat)}–{formatTime(b.end, settings.timeFormat)}{b.source !== 'timetable' ? ` · ${b.source === 'event' ? 'Event' : 'Session'}` : ''}</span>}
                          </motion.button>
                        )
                      })}
                      {isToday && nowM >= startH * 60 && nowM <= endH * 60 && (
                        <div className="absolute inset-x-0 z-[5] pointer-events-none" style={{ top: (nowM - startH * 60) / 60 * HOUR }} aria-hidden>
                          <div className="h-[2px] bg-danger" /><div className="absolute -left-1 -top-[4px] size-2.5 rounded-full bg-danger" />
                        </div>
                      )}
                    </div>
                  )
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4 text-[12.5px] text-muted">
        {subjects.map(s => <span key={s.id} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm ring-2 ring-warning/70" />Overlap</span>
        <span className="inline-flex items-center gap-1.5"><Check size={12} />Done</span>
      </div>

      <SlotForm open={slotForm.open} slot={slotForm.slot} defaults={slotForm.defaults} onClose={() => setSlotForm({ open: false })} />
      <EventForm open={eventForm.open} event={eventForm.event} onClose={() => setEventForm({ open: false })} />
      <SessionForm open={sessionForm.open} session={sessionForm.session} onClose={() => setSessionForm({ open: false })} />
    </div>
  )
}
