import { useState, type ReactNode } from 'react'
import { Bell, Cloud, Copy, Database, LogOut, Mail, Monitor, Moon, Palette, RotateCcw, Sun, Trash2, User } from 'lucide-react'
import { useSettings, updateSettings, timerActions } from '../../state/settings'
import { useCollection } from '../../state/store'
import { Badge, Button, Card, PageHeader, Segmented, cx } from '../../components/ui'
import { Confirm } from '../../components/ui/Modal'
import { toast } from '../../components/ui/Toast'
import { clearAllData, countSample, exportData, loadSampleData, removeSampleData } from '../../services'
import { sendSignInLink, signOut, useAccount } from '../../services/account'
import type { ThemeMode } from '../../types'

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex gap-3 mb-5"><span className="size-9 rounded-[10px] bg-surface-2 border border-line grid place-items-center text-muted flex-none">{icon}</span><div><h2 className="font-semibold">{title}</h2><p className="text-[13px] text-muted">{description}</p></div></div>
      <div className="space-y-5">{children}</div>
    </Card>
  )
}
function Row({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6 justify-between">
      <div className="min-w-0"><label htmlFor={htmlFor} className="text-[14px] font-medium">{label}</label>{hint && <p className="text-[12.5px] text-muted">{hint}</p>}</div>
      <div className="sm:w-[280px] flex-none">{children}</div>
    </div>
  )
}
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cx('relative w-11 h-6 rounded-full transition-colors duration-200', checked ? 'bg-accent' : 'bg-surface-3 border border-line-strong')}>
      <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform duration-300 ease-[var(--ease-out-expo)]', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </button>
  )
}

function AccountSection() {
  const account = useAccount()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (account.status === 'disabled') return null
  const send = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return toast('Enter a valid email address')
    setBusy(true)
    try { await sendSignInLink(email); setSentTo(email.trim()) } catch (e) { toast(e instanceof Error ? e.message : "Couldn't send the link") } finally { setBusy(false) }
  }
  return (
    <Section icon={<Cloud size={17} />} title="Account" description="Sign in to keep your planner safe and use it on any device">
      {account.status === 'guest' ? (
        sentTo ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <p className="text-[14px]"><span className="font-medium">Check your inbox.</span> <span className="text-muted">We sent a sign-in link to {sentTo}. Open it in this browser.</span></p>
            <Button variant="ghost" size="sm" onClick={() => setSentTo(null)}>Use another email</Button>
          </div>
        ) : (
          <Row label="Email" htmlFor="acc-email" hint="No password needed: we email you a sign-in link. What you've made here is copied into your account the first time.">
            <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); void send() }}>
              <input id="acc-email" type="email" autoComplete="email" className="field" placeholder="you@school.edu" value={email} onChange={e => setEmail(e.target.value)} />
              <Button type="submit" disabled={busy} icon={<Mail size={14} />}>{busy ? 'Sending…' : 'Send link'}</Button>
            </form>
          </Row>
        )
      ) : (
        <Row label={account.status === 'offline' ? 'Signed in (offline)' : 'Signed in'} hint={account.status === 'offline' ? `${account.email}. Your account couldn't be reached, so you're seeing this browser's copy.` : `${account.email}. Your planner is saved to your account.`}>
          <Button variant="secondary" icon={<LogOut size={14} />} onClick={() => void signOut()}>Sign out</Button>
        </Row>
      )}
    </Section>
  )
}

export default function SettingsPage() {
  const s = useSettings()
  useCollection('tasks'); useCollection('subjects'); useCollection('sessions')
  const [confirm, setConfirm] = useState<'sample' | 'reset' | null>(null)
  const [perm, setPerm] = useState(() => typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const sample = countSample()
  const signedIn = useAccount().status === 'signed-in'

  const themeCards: { v: ThemeMode; label: string; icon: ReactNode }[] = [{ v: 'light', label: 'Light', icon: <Sun size={16} /> }, { v: 'dark', label: 'Dark', icon: <Moon size={16} /> }, { v: 'system', label: 'System', icon: <Monitor size={16} /> }]
  const askNotify = async () => {
    if (typeof Notification === 'undefined') return
    try { const r = await Notification.requestPermission(); setPerm(r); toast(r === 'granted' ? 'Browser notifications are on' : 'Notifications were not allowed') } catch { toast('This browser blocked the request') }
  }
  const copyExport = async () => { try { await navigator.clipboard.writeText(exportData()); toast('Your data was copied as JSON') } catch { toast('Copying was blocked by the browser') } }

  return (
    <div>
      <PageHeader title="Settings" description="Appearance, preferences and your data" />
      <div className="grid gap-5 max-w-[860px]">
        <AccountSection />
        <Section icon={<User size={17} />} title="Profile" description="How Margin greets you">
          <Row label="Your name" htmlFor="set-name"><input id="set-name" className="field" value={s.name} maxLength={40} onChange={e => updateSettings({ name: e.target.value })} /></Row>
        </Section>

        <Section icon={<Palette size={17} />} title="Appearance" description="Theme, motion and density">
          <div>
            <p className="text-[14px] font-medium mb-2">Theme</p>
            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Theme">
              {themeCards.map(c => (
                <button key={c.v} role="radio" aria-checked={s.theme === c.v} onClick={() => updateSettings({ theme: c.v })} className={cx('rounded-[14px] border p-2 text-left transition-colors', s.theme === c.v ? 'border-accent ring-2 ring-accent/20' : 'border-line hover:border-line-strong')}>
                  <div className={cx('h-16 rounded-[10px] mb-2 border border-line overflow-hidden flex', c.v === 'dark' ? 'bg-[#0c0d10]' : c.v === 'light' ? 'bg-[#f5f2ec]' : 'bg-[linear-gradient(90deg,#f5f2ec_50%,#0c0d10_50%)]')}>
                    <div className={cx('w-1/4 h-full border-r', c.v === 'dark' ? 'border-white/10 bg-[#101216]' : 'border-black/5 bg-[#faf8f4]')} />
                    <div className="flex-1 p-2 space-y-1"><div className="h-1.5 w-1/2 rounded bg-[#3445e8]" /><div className={cx('h-1.5 w-3/4 rounded', c.v === 'dark' ? 'bg-white/20' : 'bg-black/10')} /><div className={cx('h-1.5 w-2/3 rounded', c.v === 'dark' ? 'bg-white/10' : 'bg-black/5')} /></div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[13px] font-medium px-1">{c.icon}{c.label}</span>
                </button>
              ))}
            </div>
          </div>
          <Row label="Motion" hint="Reduce animation across the app"><Segmented label="Motion" value={s.motion} onChange={v => updateSettings({ motion: v })} options={[{ value: 'system', label: 'System' }, { value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }]} /></Row>
          <Row label="Time format"><Segmented label="Time format" value={s.timeFormat} onChange={v => updateSettings({ timeFormat: v })} options={[{ value: '12h', label: '12-hour' }, { value: '24h', label: '24-hour' }]} /></Row>
        </Section>

        <Section icon={<Monitor size={17} />} title="Preferences" description="How your week and study time work">
          <Row label="Week starts on"><Segmented label="Week starts on" value={String(s.weekStartsOn) as '0' | '1'} onChange={v => updateSettings({ weekStartsOn: Number(v) as 0 | 1 })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }]} /></Row>
          <Row label="Timetable hours" hint="Visible range on the timetable">
            <div className="flex items-center gap-2"><select aria-label="Day starts" className="field" value={s.dayStartHour} onChange={e => updateSettings({ dayStartHour: Math.min(Number(e.target.value), s.dayEndHour - 1) })}>{Array.from({ length: 13 }, (_, i) => i + 5).map(h => <option key={h} value={h}>{h}:00</option>)}</select><span className="text-muted">to</span><select aria-label="Day ends" className="field" value={s.dayEndHour} onChange={e => updateSettings({ dayEndHour: Math.max(Number(e.target.value), s.dayStartHour + 1) })}>{Array.from({ length: 10 }, (_, i) => i + 15).map(h => <option key={h} value={h}>{h}:00</option>)}</select></div>
          </Row>
          <Row label="Daily study goal" htmlFor="set-goal"><div className="flex items-center gap-2"><input id="set-goal" type="number" min={15} max={720} step={15} className="field" value={s.dailyStudyGoalMinutes} onChange={e => updateSettings({ dailyStudyGoalMinutes: Math.max(15, Number(e.target.value) || 15) })} /><span className="text-muted text-[13px]">minutes</span></div></Row>
          <Row label="Default session length" htmlFor="set-len"><div className="flex items-center gap-2"><input id="set-len" type="number" min={5} max={240} step={5} className="field" value={s.defaultSessionMinutes} onChange={e => updateSettings({ defaultSessionMinutes: Math.max(5, Number(e.target.value) || 5) })} /><span className="text-muted text-[13px]">minutes</span></div></Row>
        </Section>

        <Section icon={<Bell size={17} />} title="Notifications" description="Choose what you'd like reminders about">
          <Row label="Browser permission" hint="Needed before Margin can show reminders outside the page">
            <div className="flex items-center gap-2">
              <Badge tone={perm === 'granted' ? 'success' : perm === 'denied' ? 'danger' : 'neutral'}>{perm === 'granted' ? 'Allowed' : perm === 'denied' ? 'Blocked' : perm === 'unsupported' ? 'Not supported' : 'Not asked yet'}</Badge>
              {perm === 'default' && <Button size="sm" variant="secondary" onClick={() => void askNotify()}>Allow</Button>}
            </div>
          </Row>
          <Row label="Upcoming deadlines" hint="Tasks and exams due soon"><Toggle label="Deadline reminders" checked={s.notifications.deadlines} onChange={v => updateSettings({ notifications: { ...s.notifications, deadlines: v } })} /></Row>
          <Row label="Study sessions" hint="When a planned session is about to start"><Toggle label="Session reminders" checked={s.notifications.sessions} onChange={v => updateSettings({ notifications: { ...s.notifications, sessions: v } })} /></Row>
          <Row label="Daily summary" hint="A morning overview of your day"><Toggle label="Daily summary" checked={s.notifications.dailySummary} onChange={v => updateSettings({ notifications: { ...s.notifications, dailySummary: v } })} /></Row>
          <Row label="Remind me" htmlFor="set-lead"><select id="set-lead" className="field" value={s.notifications.reminderLeadMinutes} onChange={e => updateSettings({ notifications: { ...s.notifications, reminderLeadMinutes: Number(e.target.value) } })}>{[10, 15, 30, 60, 120, 1440].map(m => <option key={m} value={m}>{m < 60 ? `${m} minutes before` : m === 1440 ? '1 day before' : `${m / 60} hour${m > 60 ? 's' : ''} before`}</option>)}</select></Row>
          <p className="text-[12.5px] text-faint">Reminder preferences are saved now; sending reminders comes in a later update.</p>
        </Section>

        <Section icon={<Database size={17} />} title="Data" description={signedIn ? "Everything is saved to your account" : "Everything is saved in this browser on this device"}>
          <Row label="Sample data" hint={sample ? `${sample} demonstration items are mixed in with yours. They're marked “Sample”.` : 'No demonstration items left.'}>
            {sample ? <Button variant="secondary" icon={<Trash2 size={14} />} onClick={() => setConfirm('sample')}>Remove sample data</Button> : <Button variant="secondary" onClick={() => void loadSampleData().then(() => toast('Sample data added'))}>Add sample data</Button>}
          </Row>
          <Row label="Export" hint="Copy all your data as JSON"><Button variant="secondary" icon={<Copy size={14} />} onClick={() => void copyExport()}>Copy data</Button></Row>
          <Row label="Reset" hint="Delete everything and start empty"><Button variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" icon={<RotateCcw size={14} />} onClick={() => setConfirm('reset')}>Reset all data</Button></Row>
        </Section>
      </div>

      <Confirm open={confirm === 'sample'} onClose={() => setConfirm(null)} title="Remove sample data?" body={`This deletes the ${sample} demonstration items. Anything you created yourself is kept.`} confirmLabel="Remove"
        onConfirm={() => void removeSampleData().then(n => { timerActions.stop(); toast(`Removed ${n} sample items`) })} />
      <Confirm open={confirm === 'reset'} onClose={() => setConfirm(null)} title="Reset all data?" body={`This permanently deletes every task, subject, event, session and goal ${signedIn ? 'in your account' : 'in this browser'}. It can't be undone.`} confirmLabel="Delete everything"
        onConfirm={() => void clearAllData().then(() => { timerActions.stop(); toast('All data deleted') })} />
    </div>
  )
}
