import { describeRepeat, formatRepeat, parseRepeat } from '../../lib/recurrence'
import { fromDateStr } from '../../lib/date'
import { cx } from '../ui'

const DAYS: [number, string, string][] = [[1, 'M', 'Monday'], [2, 'T', 'Tuesday'], [3, 'W', 'Wednesday'], [4, 'T', 'Thursday'], [5, 'F', 'Friday'], [6, 'S', 'Saturday'], [0, 'S', 'Sunday']]

/** Choose how a task repeats: never, daily, weekly, or a custom rule. */
export function RepeatField({ rule, until, dueDate, onChange }: { rule?: string; until?: string; dueDate?: string; onChange: (rule?: string, until?: string) => void }) {
  const r = rule ? parseRepeat(rule) : null, day = dueDate ? fromDateStr(dueDate).getDay() : 1
  const mode = !r ? 'none' : rule === 'day:1' ? 'daily' : rule === `week:1:${day}` ? 'weekly' : 'custom'
  const pick = (v: string) => onChange(v === 'none' ? undefined : v === 'daily' ? 'day:1' : v === 'weekly' ? `week:1:${day}` : 'week:1:1,2,3,4,5', v === 'none' ? undefined : until)
  const set = (x: Partial<NonNullable<typeof r>>) => { const n = { ...r!, ...x }; onChange(formatRepeat({ ...n, days: n.unit === 'week' ? (n.days.length ? n.days : [day]) : [] }), until) }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div><label className="label" htmlFor="t-repeat">Repeats</label>
          <select id="t-repeat" className="field" value={mode} disabled={!dueDate} onChange={e => pick(e.target.value)}><option value="none">Doesn't repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="custom">Custom…</option></select>
          {!dueDate && <p className="mt-1 text-[12px] text-muted">Needs a due date.</p>}</div>
        {r && <div><label className="label" htmlFor="t-until">Until (optional)</label><input id="t-until" type="date" className="field" min={dueDate} value={until ?? ''} onChange={e => onChange(rule, e.target.value || undefined)} /></div>}
      </div>
      {r && mode === 'custom' && (
        <div className="rounded-[12px] bg-surface-2 p-3 space-y-3">
          <div className="flex items-center gap-2 text-[14px]">Every
            <input type="number" min={1} max={99} aria-label="How often" className="field !w-[72px]" value={r.every} onChange={e => set({ every: Math.min(99, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
            <select aria-label="Days, weeks or months" className="field !w-[120px]" value={r.unit} onChange={e => set({ unit: e.target.value as 'day' })}><option value="day">day{r.every > 1 && 's'}</option><option value="week">week{r.every > 1 && 's'}</option><option value="month">month{r.every > 1 && 's'}</option></select>
          </div>
          {r.unit === 'week' && <div className="flex gap-1.5" role="group" aria-label="On these days">{DAYS.map(([d, l, name]) => { const on = r.days.includes(d); return <button key={d} type="button" aria-pressed={on} aria-label={name} onClick={() => { const days = on ? r.days.filter(x => x !== d) : [...r.days, d]; if (days.length) set({ days }) }} className={cx('size-9 rounded-full border text-[13px] font-medium', on ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong text-ink-2')}>{l}</button> })}</div>}
        </div>
      )}
      {r && <p className="text-[12.5px] text-muted">{describeRepeat(rule!)}. The next one appears when you finish this one.</p>}
    </div>
  )
}
