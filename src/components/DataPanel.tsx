import { useRef, useState, type ReactNode } from 'react'
import { ClipboardCopy, CalendarArrowDown, CalendarArrowUp, Download, Upload } from 'lucide-react'
import { applyBackup, applyCalendar, checkSize, downloadBackup, downloadCalendar, readBackup, readCalendar, type Plan } from '../services/transfer'
import { problemReport } from '../lib/problems'
import { Button } from './ui'
import { Modal } from './ui/Modal'
import { toast } from './ui/Toast'

async function copyReport() {
  try { await navigator.clipboard.writeText(problemReport()); toast('Report copied. Paste it wherever you need it') } catch { toast("Your browser didn't allow copying") }
}

/** Backups and calendar files. An import always shows what it would do first, and never replaces anything. */
export function DataPanel({ row }: { row: (label: string, hint: string, control: ReactNode) => ReactNode }) {
  const file = useRef<HTMLInputElement>(null), kind = useRef<'backup' | 'calendar'>('backup')
  const [plan, setPlan] = useState<(Plan & { skipped?: number; kind: 'backup' | 'calendar' }) | null>(null), [busy, setBusy] = useState(false)
  const choose = (k: 'backup' | 'calendar') => { kind.current = k; const f = file.current!; f.accept = k === 'backup' ? '.json,application/json' : '.ics,text/calendar'; f.value = ''; f.click() }
  const read = async (f?: File) => {
    if (!f) return
    try {
      checkSize(kind.current, f.size)
      const text = await f.text()
      setPlan({ ...(kind.current === 'backup' ? await readBackup(text) : await readCalendar(text)), kind: kind.current })
    } catch (e) { toast((e as Error).message, undefined, 6000) }
  }
  const add = async () => {
    if (!plan || busy) return
    setBusy(true)
    await new Promise(z => setTimeout(z, 30))   // let "Adding…" appear first: thousands of records take a moment
    try { const n = await (plan.kind === 'backup' ? applyBackup(plan) : applyCalendar(plan)); toast(`Added ${n} ${n === 1 ? 'item' : 'items'}`); setPlan(null) } finally { setBusy(false) }
  }
  return (
    <>
      <input ref={file} type="file" className="hidden" data-testid="import-file" aria-hidden tabIndex={-1} onChange={e => void read(e.target.files?.[0])} />
      {row('Backup', 'Everything in one file you can add back later', <div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={downloadBackup}>Download</Button><Button variant="secondary" size="sm" icon={<Upload size={14} />} onClick={() => choose('backup')}>Import</Button></div>)}
      {row('Calendar file (.ics)', 'Works with Google, Apple and Outlook calendars', <div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" icon={<CalendarArrowDown size={14} />} onClick={downloadCalendar}>Export</Button><Button variant="secondary" size="sm" icon={<CalendarArrowUp size={14} />} onClick={() => choose('calendar')}>Import</Button></div>)}
      {row('Problem report', 'For whoever helps you when something goes wrong. It holds error codes and your browser, nothing from your planner, and is never sent by itself', <Button variant="secondary" size="sm" icon={<ClipboardCopy size={14} />} onClick={() => void copyReport()}>Copy</Button>)}
      <Modal open={!!plan} onClose={() => setPlan(null)} title={plan?.kind === 'calendar' ? 'Import calendar' : 'Import backup'} size="sm"
        footer={<><Button variant="ghost" onClick={() => setPlan(null)}>Cancel</Button><Button data-autofocus disabled={!plan?.total || busy} onClick={() => void add()}>{busy ? 'Adding…' : plan?.total ? `Add ${plan.total} ${plan.total === 1 ? 'item' : 'items'}` : 'Nothing to add'}</Button></>}>
        {plan && <div className="space-y-2 text-[14px] text-ink-2">
          <p>{plan.total} new {plan.total === 1 ? 'item' : 'items'}. Nothing you have now is changed or removed.</p>
          {plan.there > 0 && <p className="text-muted">{plan.there} already here, so left out.</p>}
          {!!plan.skipped && <p className="text-muted">{plan.skipped} {plan.skipped === 1 ? 'entry uses' : 'entries use'} something Margin can't fully read (e.g. a cancelled event, or a monthly repeat, of which only the first is added).</p>}
          {plan.bad.length > 0 && <div className="text-warning"><p>{plan.bad.length} not valid, so left out:</p><ul className="list-disc pl-5">{plan.bad.slice(0, 4).map((b, i) => <li key={i} className="break-words">{b}</li>)}</ul></div>}
        </div>}
      </Modal>
    </>
  )
}
