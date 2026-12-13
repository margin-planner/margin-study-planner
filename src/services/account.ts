import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActiveTimer, BaseEntity, CollectionName, Settings } from '../types'
import { supabase } from '../lib/supabase'
import { driver } from './storage'
import { localRepositories, setRepositories, type Repository } from './repository'
import { supabaseRepository } from './supabaseRepository'
import { remapIds, stableUuid } from './ids'
import { reportError } from './errors'
import { toast } from '../components/ui/Toast'
import { defaultSettings, getSettings, replaceSettings, replaceTimer, setSettingsSink, setTimerSink } from '../state/settings'

/**
 * Accounts. Without Supabase keys, or when signed out, Margin works exactly as before
 * (guest mode: data stays in this browser). When signed in, every collection,
 * the settings and the focus timer are read from and saved to the user's account.
 */
export type AccountState =
  | { status: 'disabled' }                       // no Supabase keys configured
  | { status: 'guest' }                          // keys configured, not signed in
  | { status: 'signed-in'; email: string; userId: string }
  | { status: 'offline'; email: string }         // signed in, but the account could not be reached

let state: AccountState = { status: 'disabled' }
const listeners = new Set<() => void>()
const setState = (s: AccountState) => { state = s; listeners.forEach(f => f()) }
export const getAccount = () => state
export const useAccount = () => useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => state, () => state)

const COLLECTIONS: CollectionName[] = ['subjects', 'timetable', 'tasks', 'events', 'sessions', 'goals']   // subjects first: others link to them

/* ---------------- sign in / out ---------------- */

/** Where the sign-in link sends people back to (must be listed in Supabase → Authentication → URL Configuration). */
const redirectUrl = () => location.origin + location.pathname

export async function sendSignInLink(email: string) {
  if (!supabase) throw new Error('Accounts are not set up yet.')
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: redirectUrl(), shouldCreateUser: true, data: { display_name: getSettings().name.slice(0, 40) } },
  })
  if (error) throw new Error(
    /fetch|network/i.test(error.message) ? "Couldn't reach the sign-in service. Check your connection and try again."
    : /rate limit|security purposes|too many/i.test(error.message) ? 'Too many sign-in emails were sent just now. Please wait a while and try again.'
    : error.message)
}

export async function signOut() {
  if (!supabase) return
  setTimerSink(null); setSettingsSink(null)
  await supabase.auth.signOut()
  location.reload()   // start again cleanly in guest mode
}

/* ---------------- settings & timer ↔ account ---------------- */

type SettingsRow = Record<string, unknown>
const settingsToRow = (s: Settings): SettingsRow => ({
  theme: s.theme, motion: s.motion, density: s.density, week_starts_on: s.weekStartsOn, time_format: s.timeFormat,
  day_start_hour: s.dayStartHour, day_end_hour: s.dayEndHour, daily_study_goal_minutes: s.dailyStudyGoalMinutes,
  default_session_minutes: s.defaultSessionMinutes, notify_deadlines: s.notifications.deadlines,
  notify_sessions: s.notifications.sessions, notify_daily_summary: s.notifications.dailySummary,
  reminder_lead_minutes: s.notifications.reminderLeadMinutes, sample_data_loaded: s.sampleDataLoaded,
})
const rowToSettings = (name: string, r: SettingsRow): Settings => ({
  name,
  theme: r.theme as Settings['theme'], motion: r.motion as Settings['motion'], density: r.density as Settings['density'],
  weekStartsOn: r.week_starts_on as 0 | 1, timeFormat: r.time_format as Settings['timeFormat'],
  dayStartHour: r.day_start_hour as number, dayEndHour: r.day_end_hour as number,
  dailyStudyGoalMinutes: r.daily_study_goal_minutes as number, defaultSessionMinutes: r.default_session_minutes as number,
  notifications: { deadlines: r.notify_deadlines as boolean, sessions: r.notify_sessions as boolean, dailySummary: r.notify_daily_summary as boolean, reminderLeadMinutes: r.reminder_lead_minutes as number },
  sampleDataLoaded: r.sample_data_loaded as boolean,
})

async function loadRemoteSettings(client: SupabaseClient, userId: string): Promise<Settings> {
  const [profile, prefs] = await Promise.all([
    client.from('profiles').select('display_name').eq('id', userId).maybeSingle(),
    client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
  ])
  if (profile.error) throw new Error(profile.error.message)
  if (prefs.error) throw new Error(prefs.error.message)
  const name = (profile.data?.display_name as string | undefined) ?? ''
  return prefs.data ? rowToSettings(name, prefs.data) : { ...defaultSettings, name }
}

async function saveRemoteSettings(client: SupabaseClient, userId: string, s: Settings) {
  const [a, b] = await Promise.all([
    client.from('profiles').update({ display_name: s.name.slice(0, 40) }).eq('id', userId),
    client.from('user_settings').update(settingsToRow(s)).eq('user_id', userId),
  ])
  if (a.error) throw new Error(a.error.message)
  if (b.error) throw new Error(b.error.message)
}

async function loadRemoteTimer(client: SupabaseClient): Promise<ActiveTimer | null> {
  const { data, error } = await client.from('active_timers').select('*').maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  return { sessionId: data.session_id, running: data.running, startedAt: data.started_at ? Date.parse(data.started_at) : null, accumulated: data.accumulated_seconds }
}

async function saveRemoteTimer(client: SupabaseClient, userId: string, t: ActiveTimer | null) {
  const res = t
    ? await client.from('active_timers').upsert({
        user_id: userId, session_id: t.sessionId, running: t.running,
        started_at: t.startedAt ? new Date(t.startedAt).toISOString() : null,
        accumulated_seconds: Math.max(0, Math.round(t.accumulated)),
      }, { onConflict: 'user_id' })
    : await client.from('active_timers').delete().eq('user_id', userId)
  if (res.error) throw new Error(res.error.message)
}

/** Saves at most once every 600 ms while the user is typing or dragging. */
function debounce<A>(fn: (a: A) => Promise<void>, ms = 600) {
  let t: ReturnType<typeof setTimeout> | undefined
  return (a: A) => { clearTimeout(t); t = setTimeout(() => { fn(a).catch(reportError) }, ms) }
}

/* ---------------- first sign-in: upload this browser's data ---------------- */

const uploadedKey = (userId: string) => `uploaded:${userId}`

async function accountIsEmpty(client: SupabaseClient) {
  const counts = await Promise.all(COLLECTIONS.map(async n => {
    const table = { subjects: 'subjects', tasks: 'tasks', timetable: 'timetable_slots', events: 'calendar_events', sessions: 'study_sessions', goals: 'goals' }[n]
    const { count, error } = await client.from(table).select('id', { count: 'exact', head: true })
    if (error) throw new Error(error.message)
    return count ?? 0
  }))
  return counts.every(c => c === 0)
}

/**
 * The first time someone signs in on this browser, copy what they made as a guest into
 * their account, but only if the account is still empty, so nothing is ever duplicated.
 * Every id gets a new per-user UUID; links between records are kept.
 */
async function uploadGuestData(client: SupabaseClient, userId: string, remote: Record<CollectionName, Repository<never>>) {
  if (driver.get<boolean>(uploadedKey(userId))) return { uploaded: 0, settings: null as Settings | null }
  let uploaded = 0
  let settings: Settings | null = null
  if (await accountIsEmpty(client)) {
    for (const name of COLLECTIONS) {
      const items = await localRepositories[name].list() as BaseEntity[]
      if (!items.length) continue
      const moved = await remapIds(items, id => stableUuid(userId, id))
      await remote[name].seed(moved as never[])
      uploaded += items.length
    }
    settings = getSettings()   // keep the preferences they already chose on this device
  }
  driver.set(uploadedKey(userId), true)
  return { uploaded, settings }
}

/* ---------------- start-up ---------------- */

/**
 * Runs once before the app renders. Finishes a sign-in link if the page was opened from one,
 * then points the data layer at the account (signed in) or this browser (guest).
 * Returns how many guest items were uploaded, so the app can say so.
 */
export async function initAccount(): Promise<{ uploaded: number }> {
  const client = supabase
  if (!client) { setState({ status: 'disabled' }); return { uploaded: 0 } }

  const query = new URLSearchParams(location.search)
  const cameFromLink = query.has('code')
  const linkFailed = query.has('error_description') || /error_description=/.test(location.hash)
  const { data, error } = await client.auth.getSession()   // also exchanges ?code=… from a sign-in link
  if (cameFromLink || linkFailed) {
    // Tidy the address bar and open the planner (or Settings to try again).
    history.replaceState(null, '', location.pathname + (data.session ? '#overview' : '#preferences'))
    dispatchEvent(new HashChangeEvent('hashchange'))   // let the router see the new page
    if (!data.session) setTimeout(() => toast('That sign-in link has expired or was already used. Send yourself a new one.'), 400)
  }
  if (error) console.error(error)

  const session = data.session
  // Another tab signing in or out: reload so this tab uses the same data.
  client.auth.onAuthStateChange((event, next) => {
    const current = state.status === 'signed-in' ? state.userId : null
    if (event === 'SIGNED_OUT' && current) location.reload()
    if (event === 'SIGNED_IN' && next?.user.id && next.user.id !== current && state.status === 'guest') location.reload()
  })

  if (!session) { setState({ status: 'guest' }); return { uploaded: 0 } }

  const userId = session.user.id
  const email = session.user.email ?? ''
  const remote = Object.fromEntries(COLLECTIONS.map(n => [n, supabaseRepository(client, userId, n)])) as unknown as Record<CollectionName, Repository<never>>
  try {
    const { uploaded, settings: guestSettings } = await uploadGuestData(client, userId, remote)
    let settings = await loadRemoteSettings(client, userId)
    if (guestSettings) {
      settings = { ...guestSettings, name: settings.name || guestSettings.name }
      await saveRemoteSettings(client, userId, settings)
    }
    const timer = await loadRemoteTimer(client)

    setRepositories(remote as never)
    replaceSettings(settings)
    replaceTimer(timer)
    const saveSettings = debounce((s: Settings) => saveRemoteSettings(client, userId, s))
    setSettingsSink(saveSettings)
    setTimerSink(t => { saveRemoteTimer(client, userId, t).catch(reportError) })
    setState({ status: 'signed-in', email, userId })
    return { uploaded }
  } catch (e) {
    // Account unreachable (offline, or tables missing): keep working on this browser's copy.
    reportError(e)
    setState({ status: 'offline', email })
    return { uploaded: 0 }
  }
}
