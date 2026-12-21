import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useCollection } from '../../state/store'
import { useSettings } from '../../state/settings'
import { Card, CardHeader, EmptyState, PageHeader, Segmented, Stat, SubjectDot } from '../../components/ui'
import { completionTrend, lastNDays, minutesByDay, minutesBySubject, studyMinutes, studyStreak, taskStats, timeTicks, weekdayAverages } from '../../lib/selectors'
import { addDays, formatDuration, fromDateStr, toDateStr } from '../../lib/date'
import { fadeUp, stagger } from '../../lib/motion'

const axis = { fontSize: 11.5, fill: 'var(--faint)' }
function ChartTip({ active, payload, label, unit = 'min' }: { active?: boolean; payload?: { value: number; name?: string; color?: string }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-[10px] bg-ink text-bg px-3 py-2 text-[12.5px] shadow-lg">
      {label && <p className="opacity-70 mb-0.5">{label}</p>}
      {payload.map((p, i) => <p key={i} className="font-semibold tabular">{unit === 'min' ? formatDuration(p.value) : `${p.value}${unit}`}{p.name && payload.length > 1 ? ` ${p.name}` : ''}</p>)}
    </div>
  )
}

export default function Analytics() {
  const settings = useSettings()
  const sessions = useCollection('sessions'), tasks = useCollection('tasks'), subjects = useCollection('subjects')
  const [range, setRange] = useState<'14' | '30'>('14')
  const n = Number(range)

  const daily = useMemo(() => minutesByDay(sessions, lastNDays(n)).map(d => ({ ...d, label: fromDateStr(d.date).toLocaleDateString(undefined, n > 14 ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' }) })), [sessions, n])
  const weekly = useMemo(() => Array.from({ length: 8 }, (_, i) => {
    const end = addDays(new Date(), -(7 - i) * 7), start = addDays(end, -6), a = toDateStr(start), b = toDateStr(end)
    return { label: start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), minutes: sessions.filter(s => s.date >= a && s.date <= b).reduce((x, s) => x + studyMinutes(s), 0) }
  }), [sessions])
  const bySubject = useMemo(() => minutesBySubject(sessions, subjects, toDateStr(addDays(new Date(), -n + 1))), [sessions, subjects, n])
  const trend = useMemo(() => completionTrend(tasks, 6), [tasks])
  const ts = useMemo(() => taskStats(tasks), [tasks])
  const productivity = useMemo(() => weekdayAverages(sessions, lastNDays(n)), [sessions, n])

  const hour = (v: number) => v % 60 ? `${Math.floor(v / 60) || ''}${v >= 60 ? 'h ' : ''}${v % 60}m` : `${v / 60}h`
  const total = daily.reduce((a, d) => a + d.minutes, 0)
  const activeDays = daily.filter(d => d.minutes > 0).length
  const best = daily.reduce((b, d) => d.minutes > b.minutes ? d : b, daily[0] ?? { minutes: 0, label: '—' })
  const streak = studyStreak(sessions)
  const subjTotal = bySubject.reduce((a, s) => a + s.minutes, 0)

  if (!sessions.length && !tasks.length) return (<div><PageHeader title="Analytics" /><Card><EmptyState title="Nothing to analyse yet" body="Log study sessions and complete tasks, and your trends appear here." /></Card></div>)

  return (
    <motion.div variants={stagger(0.06)} initial="hidden" animate="show">
      <PageHeader title="Analytics" description="How you've been studying" actions={<Segmented label="Range" value={range} onChange={setRange} options={[{ value: '14', label: '14 days' }, { value: '30', label: '30 days' }]} />} />

      <motion.div variants={fadeUp}>
        <Card className="p-5 mb-5 grid grid-cols-2 md:grid-cols-5 gap-5">
          <Stat label={`Studied, last ${n} days`} value={formatDuration(total)} />
          <Stat label="Daily average" value={formatDuration(activeDays ? total / n : 0)} hint={`goal ${formatDuration(settings.dailyStudyGoalMinutes)}`} />
          <Stat label="Best day" value={formatDuration(best.minutes)} hint={best.label} />
          <Stat label="Study streak" value={`${streak} day${streak === 1 ? '' : 's'}`} tone="accent" />
          <Stat label="Tasks completed" value={`${Math.round(ts.rate * 100)}%`} hint={`${ts.done} of ${ts.total}`} tone="success" />
        </Card>
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <motion.div variants={fadeUp}><Card>
          <CardHeader title="Daily study time" subtitle={`Dashed line is your ${formatDuration(settings.dailyStudyGoalMinutes)} daily goal`} />
          <div className="h-[260px] lg:h-[344px] px-2 pb-4" role="img" aria-label={`Bar chart of study minutes per day for the last ${n} days. Total ${formatDuration(total)}.`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval={n > 14 ? 4 : 1} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={52} ticks={timeTicks(Math.max(settings.dailyStudyGoalMinutes, ...daily.map(d => d.minutes)))} domain={[0, (max: number) => timeTicks(max).at(-1)!]} tickFormatter={hour} />
                <Tooltip cursor={{ fill: 'var(--accent-soft)' }} content={<ChartTip />} />
                <Bar dataKey="minutes" radius={[6, 6, 0, 0]} maxBarSize={28} animationDuration={700}>
                  {daily.map(d => <Cell key={d.date} fill={d.minutes >= settings.dailyStudyGoalMinutes ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 45%, var(--surface-3))'} />)}
                </Bar>
                <ReferenceLine y={settings.dailyStudyGoalMinutes} stroke="var(--faint)" strokeDasharray="4 4" ifOverflow="extendDomain" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card></motion.div>

        <motion.div variants={fadeUp}><Card className="h-full">
          <CardHeader title="Time by subject" subtitle={`Last ${n} days`} />
          {bySubject.length === 0 ? <EmptyState title="No study logged" /> : (
            <div className="px-5 pb-5 flex flex-col sm:flex-row lg:flex-col items-center gap-5">
              <div className="size-[170px] flex-none relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart><Pie data={bySubject} dataKey="minutes" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={2} stroke="none" animationDuration={800}>{bySubject.map(s => <Cell key={s.id} fill={s.color} />)}</Pie><Tooltip content={<ChartTip />} /></PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 grid place-items-center pointer-events-none text-center"><div><p className="text-[18px] font-semibold tabular">{formatDuration(subjTotal)}</p><p className="text-[11px] text-muted">total</p></div></div>
              </div>
              <ul className="flex-1 w-full space-y-2">
                {bySubject.map(s => <li key={s.id} className="flex items-center gap-2 text-[13px]"><SubjectDot color={s.color} /><span className="flex-1 min-w-0 break-words">{s.name}</span><span className="tabular text-muted">{Math.round(s.minutes / Math.max(1, subjTotal) * 100)}%</span><span className="tabular font-medium w-14 text-right">{formatDuration(s.minutes)}</span></li>)}
              </ul>
            </div>
          )}
        </Card></motion.div>

        <motion.div variants={fadeUp}><Card>
          <CardHeader title="Weekly study time" subtitle="Last 8 weeks" />
          <div className="h-[230px] px-2 pb-4" role="img" aria-label={`Area chart of weekly study time over 8 weeks: ${weekly.map(w => `${w.label} ${formatDuration(w.minutes)}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weekly} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs><linearGradient id="wk" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={52} ticks={timeTicks(Math.max(...weekly.map(d => d.minutes)))} domain={[0, (max: number) => timeTicks(max).at(-1)!]} tickFormatter={hour} />
                <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--line-strong)' }} />
                <Area type="monotone" dataKey="minutes" stroke="var(--accent)" strokeWidth={2.2} fill="url(#wk)" animationDuration={900} activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card></motion.div>

        <motion.div variants={fadeUp}><Card>
          <CardHeader title="Task completion rate" subtitle="Share of tasks due each week that got done" />
          <div className="h-[230px] px-2 pb-4" role="img" aria-label={`Line chart of weekly task completion rate: ${trend.map(w => `${w.label} ${w.rate}%`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={48} ticks={[0, 25, 50, 75, 100]} domain={[0, 100]} tickFormatter={v => `${v}%`} />
                <Tooltip content={<ChartTip unit="%" />} cursor={{ stroke: 'var(--line-strong)' }} />
                <Line type="monotone" dataKey="rate" stroke="var(--success)" strokeWidth={2.2} dot={{ r: 3, fill: 'var(--success)' }} activeDot={{ r: 5 }} animationDuration={900} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card></motion.div>
      </div>

      <motion.div variants={fadeUp} className="mt-5"><Card>
        <CardHeader title="Productivity by weekday" subtitle={`Average per day, last ${n} days`} />
        <div className="h-[200px] px-2 pb-4" role="img" aria-label={`Average study minutes by weekday: ${productivity.map(p => `${p.label} ${p.minutes}`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={productivity} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} width={52} ticks={timeTicks(Math.max(...productivity.map(d => d.minutes)))} domain={[0, (max: number) => timeTicks(max).at(-1)!]} tickFormatter={hour} />
              <Tooltip cursor={{ fill: 'var(--accent-soft)' }} content={<ChartTip />} />
              <Bar dataKey="minutes" radius={[6, 6, 0, 0]} maxBarSize={44} fill="var(--ink-2)" animationDuration={700} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card></motion.div>
    </motion.div>
  )
}
