import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BaseEntity, CollectionName, Settings } from '../types'
import { getClient, storedPerson, supabaseConfigured, type Person } from '../lib/supabase'
import { createEngine, syncError, type Engine, type KV, type Notice, type Overview, type Remote } from '../sync/engine'
import { supabaseRemote } from '../sync/remote'
import { store } from '../state/store'
import { defaultSettings, guestHome, reloadSettings } from '../state/settings'
import { toast } from '../components/ui/Toast'
import { NAMESPACE, accountArea, clearAccountArea, driver, scoped } from './storage'
import { accountRepositories, localRepositories, setRepositories } from './repository'
import { COLLECTIONS } from './mappers'
import { stableUuid } from './ids'

/**
 * Accounts. Guests keep everything in this browser. After signing in, the planner is the
 * account's own copy on this device, kept in step with the cloud by the sync engine.
 * Guest data and each account's data are stored apart and never mixed without being asked.
 */
export type AccountState =
  | { status: 'disabled' }                                       // no Supabase keys in this build
  | { status: 'guest' }
  | { status: 'connecting' }                                     // finishing a sign-in link
  | { status: 'signed-in'; email: string; userId: string }

const QUIET: Overview = { status: 'saved', pending: 0, problems: [], conflicts: [], loaded: true, savedAt: null }
let state: AccountState = { status: supabaseConfigured ? 'guest' : 'disabled' }
let overview: Overview = QUIET
/** How many things made on this browser before signing in aren't in the account yet. */
let guestItems = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(f => f())
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
export const useAccount = () => useSyncExternalStore(subscribe, () => state, () => state)
export const useSync = () => useSyncExternalStore(subscribe, () => overview, () => overview)
export const useGuestItems = () => useSyncExternalStore(subscribe, () => guestItems, () => guestItems)
export const getAccount = () => state
/** Separates one-off notes ("seen the welcome") per person. */
export const currentArea = () => state.status === 'signed-in' ? accountArea(state.userId) : ''

let engine: Engine | null = null
let area: KV | null = null

/* ---------------- opening and closing an account on this device ---------------- */

const SAYS: Record<Notice['type'], (t: string) => string> = {
  conflict: t => `“${t}” was changed on two devices. Choose which version to keep in Settings.`,
  restored: t => `“${t}” was deleted on another device, but you changed it here, so it was kept.`,
  kept: t => `“${t}” was changed on another device, so it wasn't deleted.`,
  timer: t => `A timer for “${t}” was running on another device. Its time was saved.`,
}

/** The Supabase code is only downloaded when the engine first talks to the account. */
function lazyRemote(userId: string): Remote {
  return new Proxy({} as Remote, {
    get: (_, method: string) => async (...args: unknown[]) => {
      let client: SupabaseClient
      try { client = await getClient() } catch { throw syncError(0, 'offline') }
      // All tabs share one sign-in. If another tab signed in as someone else, this tab's work must never
      // go into their account, and their (different) rows must never be taken for this person's.
      const stillMe = async () => { if ((await client.auth.getSession()).data.session?.user.id !== userId) { setTimeout(checkSignedIn, 0); throw syncError(401, 'signed out or someone else') } }
      await stillMe()
      const answer = await (supabaseRemote(client, userId, defaultSettings) as unknown as Record<string, (...a: unknown[]) => unknown>)[method](...args)
      await stillMe()
      return answer
    },
  })
}

function open(person: Person) {
  if (engine) close()
  const kv = scoped(accountArea(person.id))
  const e: Engine = createEngine({
    kv, defaults: defaultSettings, remote: lazyRemote(person.id),
    onChange: what => { if (engine !== e) return; if (what === 'settings' || what === 'timer') reloadSettings(); else void store.refresh(what) },
    onOverview: () => {
      if (engine !== e) return
      const first = !overview.loaded
      overview = e.overview(); emit()
      if (overview.status === 'saved') void clearMovedGuestWork(kv)
      if (first && overview.loaded) void countGuestItems()
    },
    onNotice: n => toast(SAYS[n.type](n.title), undefined, 8000),
    exclusive: job => navigator.locks ? navigator.locks.request(`margin-sync-${person.id}`, job) as ReturnType<typeof job> : job(),
    later: (run, ms) => window.setTimeout(run, ms), cancel: t => clearTimeout(t), now: Date.now, random: Math.random,
  })
  engine = e; area = kv
  setRepositories(accountRepositories(e, person.id))
  reloadSettings({ getSettings: e.settings, setSettings: e.setSettings, getTimer: e.timer, setTimer: e.setTimer })
  state = { status: 'signed-in', email: person.email, userId: person.id }
  overview = e.overview()
  emit()
}

/** Back to guest mode. The account's data on this device is only removed when `forget` is set. */
function close(forget = false) {
  const was = state
  engine?.stop(); engine = null; area = null; guestItems = 0; overview = QUIET
  setRepositories(localRepositories)
  reloadSettings(guestHome)
  state = { status: supabaseConfigured ? 'guest' : 'disabled' }
  if (forget && was.status === 'signed-in') clearAccountArea(was.userId)
  emit()
}

/* ---------------- signing in ---------------- */

interface AuthProblem { message: string; code?: string; status?: number }
export const friendly = (e: AuthProblem) =>
  /fetch|network|abort|load failed/i.test(e.message) || e.status === 0 ? "Couldn't reach the sign-in service. Check your connection and try again."
  : e.code === 'otp_expired' || /expired|invalid.*(token|otp)|token.*invalid/i.test(e.message) ? 'That code is wrong or has expired. Check it, or send a new one.'
  : e.status === 429 || /rate limit|security purposes|too many/i.test(e.message) ? 'Too many emails or tries just now. Please wait a few minutes and try again.'
  : /not authorized|email.*invalid/i.test(e.message) ? "We can't send an email to that address."
  : 'Something went wrong while signing in. Please try again.'

async function attempt<T extends { error: AuthProblem | null }>(run: (c: SupabaseClient) => Promise<T>): Promise<T> {
  let r: T
  try { r = await run(await getClient()) } catch (e) { throw new Error(friendly({ status: 0, message: String((e as Error)?.message) })) }
  if (r.error) throw new Error(friendly(r.error))
  return r
}
const digits = (code: string) => code.replace(/\D/g, '')

/** Emails a sign-in message (a code, a link, or both: that depends on the email template in Supabase). */
export const requestCode = (email: string) =>
  attempt(c => c.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } }))

export async function verifyCode(email: string, code: string) {
  const { data } = await attempt(c => c.auth.verifyOtp({ email: email.trim(), token: digits(code), type: 'email' }))
  if (!data.user) throw new Error(friendly({ message: '' }))
  await enter({ id: data.user.id, email: data.user.email ?? email })
}

async function enter(person: Person) {
  open(person)
  await store.hydrate()
  toast(`Signed in as ${person.email}`)
  void connect()
}

/** Start syncing, and look for guest work once the account's own data is here. */
async function connect() {
  const e = engine
  if (!e) return
  void watch()
  if (e.overview().loaded) void countGuestItems()
  await e.start()
}

let watching = false, leaving = false
async function watch() {
  if (watching) return
  watching = true
  try {
    (await getClient()).auth.onAuthStateChange((event, session) => setTimeout(() => {   // (never call Supabase from inside this callback)
      if (event === 'SIGNED_OUT' || !session || (state.status === 'signed-in' && session.user.id !== state.userId)) checkSignedIn()
    }, 0))
  } catch { watching = false }
}

/**
 * Is this tab's person still the one who is signed in in this browser? A sign-in can end by itself,
 * or be changed in another tab. Being offline is not the same as being signed out: then the stored
 * sign-in is still there and nothing changes.
 */
function checkSignedIn() {
  if (state.status !== 'signed-in' || leaving) return
  const now = storedPerson()
  if (now?.id === state.userId) return
  if (now) { location.reload(); return }                        // someone else: start again as them
  // Another tab signed out on purpose (it removed the account's copy), or the sign-in simply ran out (kept).
  const removed = !area?.get('loaded'), left = overview.pending
  close(removed); void store.hydrate()
  toast(left && !removed ? `You've been signed out. ${left} unsaved change${left === 1 ? ' is' : 's are'} kept for when you sign in again.` : "You've been signed out.", undefined, 8000)
}

/* ---------------- signing out and deleting ---------------- */

/** Forget the session and everything the account kept on this device. */
async function leave(tell: string) {
  leaving = true
  engine?.stop()
  try { await Promise.race([getClient().then(c => c.auth.signOut({ scope: 'local' })), new Promise(z => setTimeout(z, 4000))]) } catch { /* removed below */ }
  try { for (const k of Object.keys(localStorage)) if (/^sb-.*-auth-token/.test(k)) localStorage.removeItem(k) } catch { /* storage switched off */ }
  close(true)
  await store.hydrate()
  setTimeout(() => { leaving = false }, 500)
  toast(tell, undefined, 6000)
}

/** Signs out. While changes haven't reached the account it does nothing and returns how many, unless `anyway`. */
export async function signOut(anyway = false): Promise<number> {
  if (!engine) return 0
  if (!anyway) {
    await Promise.race([engine.flush(), new Promise(z => setTimeout(z, 4000))])
    const o = engine.overview(), left = o.pending + o.conflicts.length
    if (left) return left
  }
  await leave("You're signed out, and your account's data was removed from this device.")
  return 0
}

/** Deletes the account and everything in it. Needs a fresh code, so a borrowed laptop isn't enough. */
export async function deleteAccount(code: string) {
  if (state.status !== 'signed-in') return
  const { email, userId } = state
  const { data } = await attempt(c => c.auth.verifyOtp({ email, token: digits(code), type: 'email' }))
  if (data.user?.id !== userId) throw new Error('That code belongs to another account.')
  const { error } = await (await getClient()).rpc('delete_my_account')
  if (error) throw new Error(error.code === 'PGRST202' ? "Deleting accounts isn't switched on yet. Nothing was deleted." : "Your account couldn't be deleted. Nothing was changed. Please try again.")
  await leave('Your account and everything in it has been deleted.')
}

/* ---------------- work made before signing in ---------------- */

type Linked = BaseEntity & { subjectId?: string }
/** Records the person made as a guest that aren't in the account, plus the sample subjects they point to. */
async function guestWork(userId: string) {
  const lists = await Promise.all(COLLECTIONS.map(async n => [n, await localRepositories[n].list() as Linked[]] as const))
  const out: [CollectionName, Linked[]][] = []
  for (const [n, xs] of lists) {
    const mine: Linked[] = []
    for (const x of xs) if (x.origin === 'user' && !engine?.item(n, x.id) && !engine?.item(n, await stableUuid(userId, x.id))) mine.push(x)
    out.push([n, mine])
  }
  const needed = new Set(out.flatMap(([, xs]) => xs.map(x => x.subjectId)))
  const subjects = out.find(([n]) => n === 'subjects')![1], count = out.reduce((t, [, xs]) => t + xs.length, 0)
  for (const s of lists.find(([n]) => n === 'subjects')![1]) if (needed.has(s.id) && !subjects.includes(s)) subjects.push({ ...s, origin: 'user' })
  return { work: out, count }
}
async function countGuestItems() {
  if (state.status !== 'signed-in' || !area) return
  guestItems = area.get('guest') === 'declined' ? 0 : (await guestWork(state.userId)).count
  emit()
}
/** Move the guest work into the account. The guest copies are only removed once the account has them. */
export async function addGuestWork() {
  if (state.status !== 'signed-in' || !area || !engine) return 0
  const kv = area, e = engine, { work, count } = await guestWork(state.userId), repos = accountRepositories(e, state.userId)
  for (const [c, xs] of work) if (xs.length) await repos[c].seed(xs as never)
  kv.set('moved', work.map(([c, xs]) => [c, xs.map(x => [x.id, x.updatedAt])]))   // (only now: "saved" must mean saved WITH them)
  guestItems = 0; emit()
  void e.flush()
  return count
}
export function declineGuestWork() { area?.set('guest', 'declined'); guestItems = 0; emit() }
async function clearMovedGuestWork(kv: KV) {
  const moved = kv.get<[CollectionName, [string, string][]][]>('moved')
  if (!moved) return
  kv.remove('moved')
  for (const [c, xs] of moved) { const m = new Map(xs); await localRepositories[c].removeWhere((x: BaseEntity) => x.origin === 'user' && m.get(x.id) === x.updatedAt) }
}

/* ---------------- sync controls for the pages ---------------- */
export const syncNow = () => engine?.retry() ?? Promise.resolve()
export const resolveConflict = (key: string, keep: 'mine' | 'theirs') => engine?.resolve(key, keep)

/* ---------------- start-up ---------------- */

/**
 * Before Margin 2.0, signing in overwrote the guest settings and timer with the account's.
 * Take the account's name and timer out of the guest area once. Guest records are left alone.
 */
export function tidyOldInstall() {
  if (driver.get('layout') === 2) return
  if (driver.keys('uploaded:').length) {
    const s = driver.get<Settings>('settings')
    if (s) driver.set('settings', { ...s, name: '' })
    driver.remove('timer')
    reloadSettings(guestHome)
  }
  driver.set('layout', 2)
}

/** Runs before the first render and never waits for the network. */
export function initAccount() {
  tidyOldInstall()
  const person = storedPerson()
  if (person) open(person)
  const q = new URLSearchParams(location.search), code = q.get('code'), failed = q.has('error_description') || /error_description=/.test(location.hash)
  if (!supabaseConfigured || (!code && !failed)) return
  history.replaceState(null, '', location.pathname + (code ? '#overview' : '#preferences'))
  dispatchEvent(new HashChangeEvent('hashchange'))
  const expired = () => { toast('That sign-in link has expired, was already used, or was opened in another browser. Send yourself a new one.', undefined, 9000); if (!engine) location.hash = 'preferences' }
  if (!code) { setTimeout(expired, 400); return }
  if (!engine) { state = { status: 'connecting' }; emit() }
  attempt(c => c.auth.exchangeCodeForSession(code))
    .then(({ data }) => enter({ id: data.user!.id, email: data.user!.email ?? '' }))
    .catch(() => { if (state.status === 'connecting') { state = { status: 'guest' }; emit() } expired() })
}

/** Called after the first render. */
export function startAccount() {
  if (engine) void connect()
  let last = Date.now()
  const look = (pause: number) => { if (engine && Date.now() - last > pause) { last = Date.now(); void engine.refresh() } }
  addEventListener('online', () => look(0))
  // Another tab saved something for this account: show the same status here.
  addEventListener('storage', e => { if (engine && state.status === 'signed-in' && e.key?.startsWith(NAMESPACE + accountArea(state.userId))) { overview = engine.overview(); emit() } })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(30_000) })
}
