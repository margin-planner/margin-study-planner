import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActiveTimer, CollectionName, Settings } from '../types'
import { COLLECTIONS, TABLES, fromRow, toRow, type Row } from '../services/mappers'
import { checkRecord } from '../services/validate'
import { syncError, type Remote, type RemoteState } from './engine'
import type { Rec } from './merge'

/** The account side of the sync engine: Supabase tables. Row Level Security limits every call to the signed-in person. */
const PAGE = 1000
// .retry(false): the engine has its own retry plan, and shows "offline" at once instead of after several silent tries.

interface Answer<T> { data: T; error: { message: string; code?: string } | null; status: number }
function check<T>(r: Answer<T>): T {
  if (r.error) throw syncError(r.status, r.error.message, r.error.code)
  return r.data
}

/** A server time in millionths of a second: the API leaves out zeros at the end, so the texts can't be compared. */
export const micros = (t: string) => Math.floor(Date.parse(t) / 1000) * 1e6 + Number((/\.(\d+)/.exec(t)?.[1] ?? '').padEnd(6, '0').slice(0, 6))

/** Settings field → [table, column]. */
const COLUMNS: Record<string, string> = {
  theme: 'theme', motion: 'motion', density: 'density', weekStartsOn: 'week_starts_on', timeFormat: 'time_format', dayStartHour: 'day_start_hour', dayEndHour: 'day_end_hour',
  dailyStudyGoalMinutes: 'daily_study_goal_minutes', defaultSessionMinutes: 'default_session_minutes', sampleDataLoaded: 'sample_data_loaded',
}

/** A row the app can't read is left out rather than allowed to break a page. */
function readable(c: CollectionName, row: Row): Rec | null {
  const r = fromRow<Rec>(c, row)
  if (c === 'events' && (!r.start || !r.end)) r.allDay = true      // older rows could be "timed" without times
  const ok = checkRecord(c, r, true)
  if (!ok.ok) { console.warn(`Skipped a record in ${c}: ${ok.why}`); return null }
  return { ...(ok.record as unknown as Rec), updatedAt: r.updatedAt }
}

export function supabaseRemote(client: SupabaseClient, userId: string, defaults: Settings): Remote {
  const read = (c: CollectionName) => (row: Row) => {
    const r = readable(c, row)
    return r ?? ({ ...fromRow<Rec>(c, row) })
  }
  return {
    async state() {
      const { data, error, status } = await client.rpc('sync_state')
      if (error?.code === 'PGRST202' || error?.code === '42883') return null          // migration 0004 isn't applied: works, but downloads everything
      const s = check<Row>({ data, error, status })
      const lists = Object.fromEntries(COLLECTIONS.map(c => { const [count, newest] = s[TABLES[c]] as [number, string | null]; return [c, { count, newest }] })) as RemoteState['lists']
      return { now: s.now as string, lists, settings: s.settings as string | null, timer: s.timer as string | null }
    },
    async ids(c) {
      const out: string[] = []
      for (;;) {
        let q = client.from(TABLES[c]).select('id', { count: 'exact' }).order('id').limit(PAGE)
        if (out.length) q = q.gt('id', out[out.length - 1])
        const res = await q.retry(false), page = check<{ id: string }[] | null>(res) ?? []
        out.push(...page.map(r => r.id))
        if (!page.length || page.length >= (res.count ?? Infinity)) return out
      }
    },
    async list(c, since, onPage) {
      // Pages by id until everything has arrived: the server may cap the size of one answer.
      const rows: Row[] = []
      for (;;) {
        let q = client.from(TABLES[c]).select('*', { count: 'exact' }).order('id').limit(PAGE)
        if (since) q = q.gte('updated_at', since)
        if (rows.length) q = q.gt('id', rows[rows.length - 1].id as string)
        const res = await q.retry(false), page = check<Row[] | null>(res) ?? []
        rows.push(...page)
        if (page.length) onPage?.(page.map(r => readable(c, r)).filter(x => !!x))
        if (!page.length || page.length >= (res.count ?? Infinity)) break
      }
      return rows.map(r => readable(c, r)).filter(x => !!x)
    },
    async get(c, id) { const r = check<Row | null>(await client.from(TABLES[c]).select('*').eq('id', id).maybeSingle().retry(false)); return r && read(c)(r) },
    async insert(c, items) {
      return (check<Row[] | null>(await client.from(TABLES[c]).upsert(items.map(x => ({ ...toRow(c, x), user_id: userId })), { onConflict: 'id', ignoreDuplicates: true }).select()) ?? []).map(read(c))
    },
    async update(c, id, version, patch) {
      const row = toRow(c, patch, { patch: true })
      const q = client.from(TABLES[c])
      const r = Object.keys(row).length
        ? check<Row[] | null>(await q.update(row).eq('id', id).eq('updated_at', version).select())
        : check<Row[] | null>(await q.select('*').eq('id', id).eq('updated_at', version))
      return r?.[0] ? read(c)(r[0]) : null
    },
    async remove(c, id, version) { return !!check<Row[] | null>(await client.from(TABLES[c]).delete().eq('id', id).eq('updated_at', version).select('id'))?.length },
    async many(c, items, patch) {
      // Look first which are still that version. Whatever changes after that look has a newer time than all of them (the server sets it), so the limit below leaves it alone.
      const ids = items.map(x => x.id), want = new Map(items.map(x => [x.id, x.version]))
      const now = check<{ id: string; updated_at: string }[] | null>(await client.from(TABLES[c]).select('id, updated_at').in('id', ids).retry(false)) ?? []
      const still = now.filter(r => want.get(r.id) === r.updated_at)
      if (!still.length) return []
      const newest = still.reduce((a, b) => micros(b.updated_at) > micros(a.updated_at) ? b : a).updated_at, these = still.map(r => r.id)
      if (!patch) return (check<{ id: string }[] | null>(await client.from(TABLES[c]).delete().in('id', these).lte('updated_at', newest).select('id')) ?? []).map(r => ({ id: r.id }) as Rec)
      return (check<Row[] | null>(await client.from(TABLES[c]).update(toRow(c, patch, { patch: true })).in('id', these).lte('updated_at', newest).select()) ?? []).map(read(c))
    },

    async loadSettings() {
      const [p, s] = await Promise.all([
        client.from('profiles').select('display_name, updated_at').eq('id', userId).maybeSingle().retry(false),
        client.from('user_settings').select('*').eq('user_id', userId).maybeSingle().retry(false),
      ])
      const name = (check<Row | null>(p)?.display_name as string | undefined) ?? '', row = check<Row | null>(s)
      const times = [check<Row | null>(p)?.updated_at, row?.updated_at].filter(Boolean).map(t => Date.parse(t as string)), changedAt = times.length ? new Date(Math.max(...times)).toISOString() : null
      if (!row) return { settings: { ...defaults, name }, changedAt }
      return { changedAt, settings: {
        ...defaults, ...Object.fromEntries(Object.entries(COLUMNS).map(([k, col]) => [k, row[col]])), name,
        notifications: { deadlines: row.notify_deadlines, sessions: row.notify_sessions, dailySummary: row.notify_daily_summary, reminderLeadMinutes: row.reminder_lead_minutes },
      } as Settings }
    },
    async saveSettings(patch) {
      if (patch.name !== undefined) check(await client.from('profiles').update({ display_name: patch.name.slice(0, 40) }).eq('id', userId))
      const row: Row = {}
      for (const [k, col] of Object.entries(COLUMNS)) if (k in patch) row[col] = patch[k as keyof Settings]
      if (patch.notifications) Object.assign(row, { notify_deadlines: patch.notifications.deadlines, notify_sessions: patch.notifications.sessions, notify_daily_summary: patch.notifications.dailySummary, reminder_lead_minutes: patch.notifications.reminderLeadMinutes })
      if (Object.keys(row).length) check(await client.from('user_settings').update(row).eq('user_id', userId))
    },
    async loadTimer(): Promise<ActiveTimer | null> {
      const r = check<Row | null>(await client.from('active_timers').select('*').maybeSingle().retry(false))
      return r && { sessionId: r.session_id as string, running: r.running as boolean, startedAt: r.started_at ? Date.parse(r.started_at as string) : null, accumulated: r.accumulated_seconds as number }
    },
    async saveTimer(t) {
      if (t) check(await client.from('active_timers').upsert({ user_id: userId, session_id: t.sessionId, running: t.running, started_at: t.startedAt ? new Date(t.startedAt).toISOString() : null, accumulated_seconds: Math.max(0, Math.round(t.accumulated)) }, { onConflict: 'user_id' }))
      else check(await client.from('active_timers').delete().eq('user_id', userId))
    },
  }
}
