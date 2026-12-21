import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, CloudOff, LogOut, Mail, RefreshCw, TriangleAlert, Trash2 } from 'lucide-react'
import { addGuestWork, declineGuestWork, deleteAccount, requestCode, resolveConflict, signOut, syncNow, useAccount, useGuestItems, useSync, verifyCode } from '../services/account'
import type { Conflict } from '../sync/engine'
import { mayForget } from '../lib/pwa'
import { useCollection } from '../state/store'
import { Button } from './ui'
import { Confirm, Modal } from './ui/Modal'
import { toast } from './ui/Toast'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Ask for a code by email, then type it in. Also used to confirm deleting an account. */
export function CodeForm({ email, onSubmit, action, onBack }: { email: string; onSubmit: (code: string) => Promise<void>; action: string; onBack?: () => void }) {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [wait, setWait] = useState(60)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t) }, [wait])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!/^\d{6,10}$/.test(code.replace(/\s/g, ''))) return setErr('The code is the number in the email. Type all of its digits.')
    setBusy(true); setErr('')
    try { await onSubmit(code) } catch (x) { if (alive.current) setErr((x as Error).message) } finally { if (alive.current) setBusy(false) }
  }
  const again = async () => { setErr(''); try { await requestCode(email); setWait(60); toast('A new email is on its way') } catch (x) { setErr((x as Error).message) } }
  return (
    <form onSubmit={submit} noValidate>
      <p className="text-[14px]"><span className="font-medium">Check your inbox.</span> <span className="text-muted">We sent an email to {email}. Type the code from it here.{onBack && ' If it has a link instead, open that in this browser.'}</span></p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="acc-code">Code from the email</label>
        <input id="acc-code" className="field tabular !w-[150px] tracking-[0.2em]" inputMode="numeric" autoComplete="one-time-code" maxLength={12} placeholder="Code" value={code} onChange={e => { setCode(e.target.value); setErr('') }} aria-invalid={!!err} aria-describedby={err ? 'acc-code-err' : undefined} />
        <Button type="submit" disabled={busy}>{busy ? 'Checking…' : action}</Button>
      </div>
      {err && <p id="acc-code-err" role="alert" className="mt-2 text-[13px] text-danger">{err}</p>}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        <button type="button" className="min-h-6 text-accent font-medium disabled:text-faint" disabled={wait > 0} onClick={() => void again()}>{wait > 0 ? `Send again in ${wait}s` : 'Send again'}</button>
        {onBack && <button type="button" className="min-h-6 text-muted hover:text-ink" onClick={onBack}>Use another email</button>}
      </div>
    </form>
  )
}

export function AccountPanel() {
  const account = useAccount()
  if (account.status === 'connecting') return <p className="text-[14px] text-muted" role="status">Signing you in…</p>
  return account.status === 'signed-in' ? <SignedIn email={account.email} /> : <SignIn />
}

function SignIn() {
  const [email, setEmail] = useState(''), [sentTo, setSentTo] = useState<string | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email address.')
    setBusy(true); setErr('')
    try { await requestCode(email); setSentTo(email.trim()) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  if (sentTo) return <CodeForm email={sentTo} action="Sign in" onSubmit={code => verifyCode(sentTo, code)} onBack={() => setSentTo(null)} />
  return (
    <form onSubmit={send} noValidate>
      <label htmlFor="acc-email" className="text-[14px] font-medium">Email</label>
      <p className="text-[12.5px] text-muted mb-2">No password: we email you a sign-in code. New here? This creates your account.</p>
      <div className="flex flex-wrap gap-2">
        <input id="acc-email" type="email" autoComplete="email" className="field flex-1 min-w-[200px]" placeholder="you@school.edu" value={email} onChange={e => { setEmail(e.target.value); setErr('') }} aria-invalid={!!err} />
        <Button type="submit" disabled={busy} icon={<Mail size={14} />}>{busy ? 'Sending…' : 'Email me a code'}</Button>
      </div>
      {err && <p role="alert" className="mt-2 text-[13px] text-danger">{err}</p>}
      {mayForget() && <p className="mt-3 text-[13px] text-ink-2">Without an account, Safari can delete your planner after 7 days without a visit. Sign in, add Margin to your home screen, or download a backup below.</p>}
      <p className="mt-3 text-[12.5px] text-muted">By signing in you agree to how we handle your data: <a className="text-accent underline underline-offset-2" href="./privacy.html">privacy</a>.</p>
    </form>
  )
}

function SignedIn({ email }: { email: string }) {
  const sync = useSync()
  const [busy, setBusy] = useState(false), [left, setLeft] = useState(0), [deleting, setDeleting] = useState<'no' | 'ask' | 'code'>('no'), [typed, setTyped] = useState(''), [err, setErr] = useState('')
  const out = async (anyway = false) => { setBusy(true); try { setLeft(await signOut(anyway)) } finally { setBusy(false) } }
  const sendCode = async () => { setErr(''); setBusy(true); try { await requestCode(email); setDeleting('code') } catch (x) { setErr((x as Error).message) } finally { setBusy(false) } }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><p className="text-[14px] font-medium truncate">{email}</p><SyncLine /></div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} disabled={sync.status === 'saving'} onClick={() => void syncNow()}>Sync now</Button>
          <Button variant="secondary" size="sm" icon={<LogOut size={14} />} disabled={busy} onClick={() => void out()}>{busy && deleting === 'no' ? 'Saving…' : 'Sign out'}</Button>
        </div>
      </div>
      {sync.problems.length > 0 && (
        <div className="rounded-[12px] bg-warning-soft px-4 py-3 text-[13px]" role="status">
          <p className="font-medium text-warning">Not in your account yet</p>
          <ul className="mt-1 space-y-1 text-ink-2">{sync.problems.slice(0, 5).map(p => <li key={p.key}>“{p.title}”: {p.why}</li>)}</ul>
        </div>
      )}
      {sync.conflicts.map(c => <ConflictCard key={c.key} c={c} />)}
      <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-[14px] font-medium">Delete account</p><p className="text-[12.5px] text-muted">Removes your account and everything in it for good.</p></div>
        <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-soft hover:text-danger" icon={<Trash2 size={14} />} onClick={() => { setTyped(''); setErr(''); setDeleting('ask') }}>Delete account</Button>
      </div>

      <Confirm open={left > 0} onClose={() => setLeft(0)} title="Some changes aren't saved yet" confirmLabel="Sign out and lose them" onConfirm={() => void out(true)}
        body={`${plural(left, 'change')} ${left === 1 ? "hasn't" : "haven't"} reached your account. Signing out removes them from this device. To keep them, stay signed in until you're back online or have settled the open questions.`} />
      <Modal open={deleting !== 'no'} onClose={() => setDeleting('no')} title="Delete your account?" size="sm">
        {deleting === 'code' ? <div className="pb-4"><CodeForm email={email} action="Delete for good" onSubmit={deleteAccount} /></div> : (
          <form className="pb-4 space-y-3" onSubmit={e => { e.preventDefault(); if (typed.trim().toUpperCase() === 'DELETE') void sendCode() }}>
            <p className="text-[14px] text-ink-2">Every subject, task, event, session and goal in your account is deleted, on all your devices. This can't be undone. You may want to download a backup first (Settings → Data).</p>
            <label className="block text-[13px]" htmlFor="del-word">Type <b>DELETE</b> to continue. We'll email you a code to confirm it's you.</label>
            <input id="del-word" data-autofocus className="field" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} />
            {err && <p role="alert" className="text-[13px] text-danger">{err}</p>}
            <Button type="submit" variant="danger" disabled={busy || typed.trim().toUpperCase() !== 'DELETE'}>{busy ? 'Sending…' : 'Email me a code'}</Button>
          </form>
        )}
      </Modal>
    </div>
  )
}

/** One honest line about where the latest changes are. */
export function SyncLine({ className = 'text-[12.5px]' }: { className?: string }) {
  const s = useSync(), account = useAccount()
  if (account.status !== 'signed-in') return <p className={`${className} text-muted truncate`}>Saved on this device</p>
  const [icon, text, tone] = s.conflicts.length ? [<TriangleAlert size={12} key="i" />, `${plural(s.conflicts.length, 'change')} to review`, 'text-warning']
    : s.status === 'offline' ? [<CloudOff size={12} key="i" />, s.pending ? `Offline: ${plural(s.pending, 'change')} waiting` : s.loaded ? 'Offline: showing the last copy' : "Can't reach your account", 'text-warning']
    : s.status === 'problem' ? [<TriangleAlert size={12} key="i" />, `Sync failed: ${plural(s.problems.length, 'change')} not saved`, 'text-warning']
    : s.status === 'saved' ? [<Check size={12} key="i" />, 'Synced to your account', 'text-muted']
    : [<RefreshCw size={12} key="i" />, s.status === 'starting' || !s.pending ? 'Syncing…' : 'Saving…', 'text-muted']
  return <p className={`${className} ${tone} flex items-center gap-1 min-w-0`} role="status" data-sync={s.status}>{icon}<span className="truncate">{text}</span></p>
}

const LABEL: Record<string, string> = { title: 'Title', name: 'Name', notes: 'Notes', priority: 'Priority', category: 'Category', dueDate: 'Due date', dueTime: 'Due time', completed: 'Done', subjectId: 'Subject', location: 'Location', date: 'Date', start: 'Start', end: 'End', allDay: 'All day', weekday: 'Day', kind: 'Kind', type: 'Type', progress: 'Progress', target: 'Target', unit: 'Unit', period: 'Timeframe', actualSeconds: 'Time studied', plannedMinutes: 'Planned minutes', status: 'Status', description: 'Description', code: 'Code', color: 'Colour', weeklyTargetMinutes: 'Weekly target', estimateMinutes: 'Estimate', repeat: 'Repeats', importance: 'Importance' }
function ConflictCard({ c }: { c: Conflict }) {
  const now = (useCollection(c.collection) as { id: string }[]).find(x => x.id === c.id) as Record<string, unknown> | undefined, subjects = useCollection('subjects')
  const show = (k: string, v: unknown) => v === undefined || v === '' ? 'empty' : k === 'subjectId' ? subjects.find(s => s.id === v)?.name ?? 'another subject' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : k === 'actualSeconds' ? `${Math.round(Number(v) / 60)} min` : String(v)
  const fields = c.fields.filter(f => LABEL[f])
  return (
    <div className="rounded-[14px] border border-warning/40 p-4" role="group" aria-label={`Two versions of ${c.title}`}>
      <p className="text-[14px] font-medium">“{c.title}” was changed on two devices</p>
      <dl className="mt-2 grid sm:grid-cols-2 gap-3 text-[13px]">
        {([['From this device', c.mine as Record<string, unknown>], ['In your account', now]] as const).map(([who, r]) => (
          <div key={who} className="rounded-[10px] bg-surface-2 px-3 py-2 min-w-0"><dt className="font-medium">{who}</dt>
            {r ? fields.map(f => <dd key={f} className="text-ink-2 break-words"><span className="text-muted">{LABEL[f]}:</span> {show(f, r[f])}</dd>) : <dd className="text-muted">Deleted</dd>}</div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => resolveConflict(c.key, 'mine')}>Keep this device's</Button>
        <Button size="sm" variant="secondary" onClick={() => resolveConflict(c.key, 'theirs')}>Keep the account's</Button>
      </div>
    </div>
  )
}

/** After signing in: guest work is only added when the person says it's theirs. */
export function GuestOffer() {
  const n = useGuestItems(), account = useAccount()
  return (
    <Modal open={n > 0} onClose={declineGuestWork} title="Add your earlier work?" size="sm"
      footer={<><Button variant="ghost" onClick={declineGuestWork}>No, leave it here</Button><Button data-autofocus onClick={() => void addGuestWork().then(k => toast(`Added ${plural(k, 'item')} to your account`))}>Add to my account</Button></>}>
      <p className="text-[14px] text-ink-2">{plural(n, 'item')} {n === 1 ? 'was' : 'were'} made on this browser without an account. Only add {n === 1 ? 'it' : 'them'} to {account.status === 'signed-in' ? account.email : 'your account'} if {n === 1 ? "it's" : "they're"} yours: other people may use this browser too.</p>
    </Modal>
  )
}
