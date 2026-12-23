import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, BookOpen, CalendarDays, CircleCheck, Ellipsis, LayoutGrid, Moon, Search, Settings2, Sun, Table2, Target, Timer, X } from 'lucide-react'
import { holdBack } from '../lib/back'
import { navigate, type AppRoute } from '../lib/router'
import { page } from '../lib/pages'
import { Logo, LogoMark } from '../components/brand/Logo'
import { IconButton, PageSkeleton, cx } from '../components/ui'
import { pageTransition, ease } from '../lib/motion'
import { resolvedTheme, timerElapsed, updateSettings, useSettings, useTimer } from '../state/settings'
import { useCollection } from '../state/store'
import { useAccount, useSync, useWaitingWork } from '../services/account'
import { GuestOffer, SyncLine } from '../components/AccountPanel'
import { Reminders } from '../components/Reminders'
import { Welcome } from '../components/Welcome'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { useNow } from '../lib/hooks'
import { formatClock, formatDate } from '../lib/date'

export const NAV: { route: AppRoute; label: string; icon: typeof LayoutGrid }[] = [
  { route: 'overview', label: 'Overview', icon: LayoutGrid },
  { route: 'tasks', label: 'Tasks', icon: CircleCheck },
  { route: 'timetable', label: 'Timetable', icon: Table2 },
  { route: 'calendar', label: 'Calendar', icon: CalendarDays },
  { route: 'sessions', label: 'Study sessions', icon: Timer },
  { route: 'subjects', label: 'Subjects', icon: BookOpen },
  { route: 'goals', label: 'Goals', icon: Target },
  { route: 'analytics', label: 'Analytics', icon: BarChart3 },
  { route: 'preferences', label: 'Settings', icon: Settings2 },
]
const MOBILE_PRIMARY: AppRoute[] = ['overview', 'tasks', 'timetable', 'calendar']

export default function AppShell({ route }: { route: AppRoute }) {
  const Page = useMemo(() => page(route), [route])
  // A new device that is still fetching the account: "No tasks yet" would be wrong.
  const account = useAccount(), sync = useSync(), some = [useCollection('tasks'), useCollection('subjects'), useCollection('sessions'), useCollection('events'), useCollection('goals'), useCollection('timetable')].some(x => x.length)
  const waiting = account.status === 'connecting' || (account.status === 'signed-in' && !sync.loaded && sync.status !== 'offline' && !some)
  const [palette, setPalette] = useState(false)
  const [more, setMore] = useState(false)
  const main = useRef<HTMLElement>(null)

  useEffect(() => { const at = document.activeElement; if (!(at?.matches('input, textarea, select') && main.current?.contains(at))) main.current?.focus({ preventScroll: true });   // (not when somebody is typing there already)
    window.scrollTo({ top: 0 }); setMore(false); document.title = `${NAV.find(n => n.route === route)!.label} · Margin` }, [route])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]')
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setPalette(true) }
    }
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="min-h-dvh bg-bg">
      <a href="#main" onClick={e => { e.preventDefault(); main.current?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:bg-surface focus:px-3 focus:py-2 focus:rounded-lg">Skip to content</a>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[248px] flex-col border-r border-line bg-bg-elev px-3 py-4 z-30">
        <button onClick={() => navigate('home')} className="px-2 py-1 mb-5 text-left rounded-lg" aria-label="Margin home"><Logo /></button>
        <button onClick={() => setPalette(true)} className="flex items-center gap-2.5 h-9 px-3 mb-4 rounded-[10px] border border-line bg-surface text-muted text-[13px] hover:border-line-strong transition-colors">
          <Search size={15} /> <span className="flex-1 text-left">Search</span> <span className="kbd">⌘K</span>
        </button>
        <nav aria-label="App" className="flex-1">
          <ul className="space-y-0.5">
            {NAV.map(n => <NavItem key={n.route} item={n} active={route === n.route} />)}
          </ul>
        </nav>
        <TimerPill compact={false} />
        <SidebarFooter />
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center gap-2 h-14 px-4 bg-bg/90 backdrop-blur-md border-b border-line">
        <button onClick={() => navigate('home')} aria-label="Margin home" className="flex items-center gap-2"><LogoMark size={26} /><span className="font-display text-[22px] leading-none">Margin</span></button>
        <div className="ml-auto flex items-center gap-1"><TimerPill compact /><ThemeToggle /><IconButton label="Search" onClick={() => setPalette(true)}><Search size={19} /></IconButton></div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="lg:pl-[248px] outline-none pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-0">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10 py-6 lg:py-10">
          <AccountBanner />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={route} variants={pageTransition} initial="initial" animate="enter" exit="exit">
              <ErrorBoundary><Suspense fallback={<PageSkeleton />}>{waiting && route !== 'preferences' ? <PageSkeleton /> : <Page />}</Suspense></ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav aria-label="App" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <ul className="grid grid-cols-5 h-[64px]">
          {MOBILE_PRIMARY.map(r => { const n = NAV.find(x => x.route === r)!; const on = route === r; return (
            <li key={r}><button onClick={() => navigate(r)} aria-current={on ? 'page' : undefined} className={cx('relative w-full h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors', on ? 'text-ink' : 'text-muted')}>
              {on && <motion.span layoutId="mnav" className="absolute top-0 h-[2px] w-8 rounded-full bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <n.icon size={20} strokeWidth={on ? 2.2 : 1.8} />{n.label}
            </button></li>) })}
          <li><button onClick={() => setMore(true)} aria-expanded={more} className={cx('w-full h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium', !MOBILE_PRIMARY.includes(route) ? 'text-ink' : 'text-muted')}><Ellipsis size={20} />More</button></li>
        </ul>
      </nav>

      <Reminders /><Welcome /><GuestOffer />
      <MoreSheet open={more} onClose={() => setMore(false)} route={route} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  )
}

function NavItem({ item, active }: { item: (typeof NAV)[number]; active: boolean }) {
  return (
    <li>
      <button onClick={() => navigate(item.route)} aria-current={active ? 'page' : undefined}
        className={cx('group relative w-full flex items-center gap-3 h-9 px-3 rounded-[10px] text-[14px] transition-colors', active ? 'text-ink font-medium' : 'text-muted hover:text-ink hover:bg-surface-2')}>
        {active && <motion.span layoutId="snav" className="absolute inset-0 rounded-[10px] bg-surface border border-line shadow-sm" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
        <item.icon size={17} strokeWidth={active ? 2.1 : 1.8} className={cx('relative', active && 'text-accent')} />
        <span className="relative">{item.label}</span>
      </button>
    </li>
  )
}

function ThemeToggle() {
  useSettings()
  const dark = resolvedTheme() === 'dark'
  return (
    <IconButton label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={dark ? 'm' : 's'} initial={{ rotate: -60, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ rotate: 60, opacity: 0, scale: 0.6 }} transition={{ duration: 0.25, ease }} className="grid">
          {dark ? <Moon size={18} /> : <Sun size={18} />}
        </motion.span>
      </AnimatePresence>
    </IconButton>
  )
}

function SidebarFooter() {
  const s = useSettings()
  return (
    <div className="flex items-center gap-2 pt-3 mt-3 border-t border-line">
      <div className="size-8 rounded-full bg-accent-soft text-accent grid place-items-center text-[13px] font-semibold">{(s.name || 'Y').slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1"><p className="text-[13px] font-medium truncate">{s.name || 'You'}</p><SyncLine className="text-[11.5px]" /></div>
      <ThemeToggle />
    </div>
  )
}

/** Only when something needs saying: nothing loaded yet, or a decision is waiting. */
function AccountBanner() {
  const account = useAccount(), s = useSync(), waiting = useWaitingWork()
  if (account.status === 'guest' && waiting > 0) return <button className="mb-5 w-full text-left rounded-[12px] bg-warning-soft px-4 py-3 text-[13.5px] text-warning font-medium" onClick={() => navigate('preferences')}>{waiting === 1 ? '1 change' : `${waiting} changes`} made in an account {waiting === 1 ? 'is' : 'are'} waiting on this device. Sign in to save {waiting === 1 ? 'it' : 'them'}.</button>
  if (account.status === 'connecting') return <p className="mb-5 text-[13.5px] text-muted" role="status">Signing you in…</p>
  if (account.status !== 'signed-in') return null
  if (!s.loaded) return <p className="mb-5 rounded-[12px] bg-surface-2 px-4 py-3 text-[13.5px] text-ink-2" role="status">{s.status === 'offline' ? "Can't reach your account, so your planner isn't on this device yet. What you add now is kept here and saved as soon as it's back." : 'Loading your planner from your account…'}</p>
  if (s.conflicts.length || s.problems.length) return <button className="mb-5 w-full text-left rounded-[12px] bg-warning-soft px-4 py-3 text-[13.5px] text-warning font-medium" onClick={() => navigate('preferences')}>{s.conflicts.length ? `${s.conflicts.length === 1 ? 'Something was' : 'Some things were'} changed on two devices. Choose what to keep.` : "Some changes couldn't be saved to your account. See why."}</button>
  return <div className="lg:hidden mb-4 empty:hidden">{s.status === 'offline' && <SyncLine />}</div>
}

/** Live timer chip, visible on every page while a session is running. */
function TimerPill({ compact }: { compact: boolean }) {
  const timer = useTimer()
  const sessions = useCollection('sessions')
  useNow(1000, !!timer?.running)
  if (!timer) return null
  const s = sessions.find(x => x.id === timer.sessionId)
  return (
    <motion.button initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} onClick={() => navigate('sessions')}
      className={cx('flex items-center gap-2 rounded-[10px] border border-accent-line bg-accent-soft text-accent font-medium tabular', compact ? 'h-9 px-2.5 text-[13px]' : 'h-10 px-3 text-[13px] mb-3')}
      aria-label={`Focus timer ${timer.running ? 'running' : 'paused'}: ${formatClock(timerElapsed(timer))}`}>
      <span className={cx('size-2 rounded-full bg-accent', timer.running && 'animate-pulse')} />
      {formatClock(timerElapsed(timer))}{!compact && <span className="truncate text-ink-2 font-normal">{s?.title ?? 'Focus'}</span>}
    </motion.button>
  )
}

function MoreSheet({ open, onClose, route }: { open: boolean; onClose: () => void; route: AppRoute }) {
  useBack(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <div className="lg:hidden fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-label="More pages" className="absolute bottom-0 inset-x-0 bg-surface rounded-t-[22px] border-t border-line p-3 pb-[calc(16px+env(safe-area-inset-bottom))]" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.34, ease }}>
            <div className="flex items-center justify-between px-2 pb-2"><p className="font-semibold">All pages</p><IconButton label="Close" size="sm" onClick={onClose}><X size={18} /></IconButton></div>
            <ul className="grid grid-cols-3 gap-2">
              {NAV.map(n => (
                <li key={n.route}><button onClick={() => navigate(n.route)} className={cx('w-full flex flex-col items-center gap-1.5 py-4 rounded-2xl border text-[12.5px] font-medium', route === n.route ? 'border-accent-line bg-accent-soft text-accent' : 'border-line text-ink-2')}><n.icon size={20} />{n.label}</button></li>
              ))}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/** Back closes it. */
function useBack(open: boolean, onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => open ? holdBack(() => { close.current(); return true }) : undefined, [open])
}

/** ⌘K search across every collection plus page jumps. */
function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const tasks = useCollection('tasks'), subjects = useCollection('subjects'), events = useCollection('events'), sessions = useCollection('sessions'), goals = useCollection('goals'), slots = useCollection('timetable')
  const input = useRef<HTMLInputElement>(null)
  useBack(open, onClose)
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 20) } }, [open])
  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    const has = (x?: string) => !!x && x.toLowerCase().includes(s)
    const sub = (id?: string) => subjects.find(x => x.id === id)?.name
    const r: { kind: string; title: string; meta: string; go: AppRoute }[] = []
    NAV.forEach(n => { if (!s || has(n.label)) r.push({ kind: 'Page', title: n.label, meta: 'Go to page', go: n.route }) })
    if (s) {
      tasks.filter(t => has(t.title) || has(t.notes)).slice(0, 6).forEach(t => r.push({ kind: 'Task', title: t.title, meta: [sub(t.subjectId), t.dueDate && formatDate(t.dueDate), t.completed && 'Done'].filter(Boolean).join(' · '), go: 'tasks' }))
      subjects.filter(x => has(x.name) || has(x.code)).forEach(x => r.push({ kind: 'Subject', title: x.name, meta: x.code ?? '', go: 'subjects' }))
      events.filter(e => has(e.title)).slice(0, 5).forEach(e => r.push({ kind: 'Event', title: e.title, meta: formatDate(e.date), go: 'calendar' }))
      slots.filter(e => has(e.title) || has(e.location)).slice(0, 4).forEach(e => r.push({ kind: 'Timetable', title: e.title, meta: `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][e.weekday]} ${e.start}`, go: 'timetable' }))
      sessions.filter(e => has(e.title)).slice(0, 4).forEach(e => r.push({ kind: 'Session', title: e.title, meta: formatDate(e.date), go: 'sessions' }))
      goals.filter(g => has(g.title)).slice(0, 4).forEach(g => r.push({ kind: 'Goal', title: g.title, meta: `${g.progress}/${g.target} ${g.unit}`, go: 'goals' }))
    }
    return r.slice(0, 14)
  }, [q, tasks, subjects, events, sessions, goals, slots])
  useEffect(() => setSel(0), [q])
  const go = (i: number) => { const r = results[i]; if (r) { navigate(r.go); onClose() } }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[85] flex items-start justify-center p-4 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-[rgba(20,18,15,.32)] dark:bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-label="Search" className="relative w-full max-w-[580px] bg-surface border border-line rounded-[18px] shadow-lg overflow-hidden"
            initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.99 }} transition={{ duration: 0.22, ease }}
            onKeyDown={e => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(results.length - 1, s + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)) }
              else if (e.key === 'Enter') { e.preventDefault(); go(sel) }
            }}>
            <div className="flex items-center gap-3 px-4 h-14 border-b border-line">
              <Search size={18} className="text-muted" />
              <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Search tasks, subjects, events… or jump to a page" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={results.length ? `palette-${sel}` : undefined} className="flex-1 bg-transparent outline-none text-[15px] placeholder:text-faint" />
              <span className="kbd">Esc</span>
            </div>
            {results.length === 0 && <p className="px-3 py-8 text-center text-muted text-[14px]" role="status">No matches for “{q}”.</p>}
            <div id="palette-list" className="max-h-[50vh] overflow-y-auto p-2 scrollbar-thin" role="listbox" aria-label="Results">
              {results.map((r, i) => (
                <button key={r.kind + r.title + i} id={`palette-${i}`} role="option" aria-selected={i === sel} tabIndex={-1} onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={cx('w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-left', i === sel && 'bg-surface-2')}>
                  <span className="w-[72px] flex-none text-[11px] font-medium text-faint uppercase tracking-wide">{r.kind}</span>
                  <span className="flex-1 min-w-0"><span className="block truncate text-[14px] font-medium">{r.title}</span>{r.meta && <span className="block truncate text-[12.5px] text-muted">{r.meta}</span>}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
