import type { ActiveTimer, CollectionName, Settings } from '../../src/types'
import { createEngine, syncError, type KV, type Notice, type Remote } from '../../src/sync/engine'
import type { Rec } from '../../src/sync/merge'

/** A pretend account and any number of devices, with a connection that can be broken on purpose. */
export const defaults: Settings = {
  name: '', theme: 'light', motion: 'system', density: 'comfortable', weekStartsOn: 1, timeFormat: '12h', dayStartHour: 7, dayEndHour: 22,
  dailyStudyGoalMinutes: 180, defaultSessionMinutes: 50, notifications: { deadlines: true, sessions: true, dailySummary: false, reminderLeadMinutes: 30 }, sampleDataLoaded: false,
}
const NAMES: CollectionName[] = ['subjects', 'timetable', 'tasks', 'events', 'sessions', 'goals']

export class Account {
  tables = Object.fromEntries(NAMES.map(n => [n, new Map<string, Rec>()])) as Record<CollectionName, Map<string, Rec>>
  settings: Settings = { ...defaults }
  timer: ActiveTimer | null = null
  tick = 0
  settingsAt: string | null = null; settingsMark = 0; timerMark = 0
  /** The server's clock: moves 10 seconds with every change, so "changed since" is really tested. */
  now() { return new Date(Date.UTC(2026, 0, 1) + this.tick * 10_000).toISOString() }
  version() { this.tick++; return this.now() }
}
export type Fault = (op: string, c: string) => null | 'before' | 'after' | { status: number; code?: string }

export function device(account: Account, opts: { fault?: Fault; kv?: Map<string, string>; now?: () => number; old?: boolean; storage?: KV; exclusive?: <T>(job: () => Promise<T>) => Promise<T>; onProblem?: (code: string) => void } = {}) {
  const rowsRead = { n: 0 }, store = opts.kv ?? new Map<string, string>(), notices: Notice[] = [], calls: string[] = []
  const state = { fault: opts.fault ?? (() => null) as Fault }
  const net = async <T>(op: string, c: string, run: () => T): Promise<T> => {
    calls.push(`${op} ${c}`)
    await Promise.resolve()
    const f = state.fault(op, c)
    if (f === 'before') throw syncError(0, 'offline')
    if (f && typeof f === 'object') throw syncError(f.status, 'refused', f.code)
    const r = structuredClone(run())
    await Promise.resolve()
    if (f === 'after') throw syncError(0, 'answer lost')
    return r
  }
  const t = account.tables
  const remote: Remote = {
    // `old`: a database without migration 0004
    state: () => net('state', '', () => opts.old ? null : { now: account.now(), settings: String(account.settingsMark), timer: account.timer && String(account.timerMark), lists: Object.fromEntries(NAMES.map(c => [c, { count: t[c].size, newest: [...t[c].values()].map(r => r.updatedAt).sort().at(-1) ?? null }])) as never }),
    list: async (c, since, onPage) => { const rows = await net('list', c, () => [...t[c].values()].filter(r => !since || r.updatedAt >= since)); rowsRead.n += rows.length; onPage?.(rows); return rows },
    ids: c => net('ids', c, () => [...t[c].keys()]),
    get: (c, id) => net('get', c, () => t[c].get(id) ?? null),
    insert: (c, items) => (self.onInsert(items.map(x => x.id)), net('insert', c, () => {
      for (const x of items.filter(i => !t[c].has(i.id))) {   // like ON CONFLICT DO NOTHING: existing ids aren't checked
        if (c === 'subjects' && [...t.subjects.values()].some(s => s.id !== x.id && String(s.name).toLowerCase() === String(x.name).toLowerCase())) throw syncError(409, 'dup', '23505')
        if (x.subjectId && !t.subjects.has(x.subjectId as string)) throw syncError(409, 'fk', '23503')
      }
      return items.filter(x => !t[c].has(x.id)).map(x => { const r = { ...structuredClone(x), updatedAt: account.version() }; t[c].set(x.id, r); return r })
    })),
    update: (c, id, v, patch) => net('update', c, () => {
      const r = t[c].get(id)
      if (!r || r.updatedAt !== v) return null
      if (patch.subjectId && !t.subjects.has(patch.subjectId as string)) throw syncError(409, 'fk', '23503')
      const n = Object.fromEntries(Object.entries({ ...r, ...patch }).filter(([, x]) => x !== undefined)) as Rec
      n.updatedAt = account.version(); t[c].set(id, n); return n
    }),
    remove: (c, id, v) => net('remove', c, () => {
      if (t[c].get(id)?.updatedAt !== v) return false
      t[c].delete(id)
      if (c === 'subjects') for (const n of NAMES) for (const [k, x] of t[n]) if (x.subjectId === id) { const { subjectId: _, ...rest } = x; t[n].set(k, { ...rest, updatedAt: account.version() } as Rec) }
      return true
    }),
    many: (c, items, patch) => net('many', c, () => {
      const still = items.filter(x => t[c].get(x.id)?.updatedAt === x.version)
      return still.map(x => { if (!patch) { t[c].delete(x.id); return { id: x.id } as Rec } const n = Object.fromEntries(Object.entries({ ...t[c].get(x.id)!, ...patch }).filter(([, v]) => v !== undefined)) as Rec; n.updatedAt = account.version(); t[c].set(x.id, n); return n })
    }),
    loadSettings: () => net('list', 'settings', () => ({ settings: account.settings, changedAt: account.settingsAt })),
    saveSettings: p => net('update', 'settings', () => { account.settings = { ...account.settings, ...p }; account.settingsMark++; account.settingsAt = account.version() }),
    loadTimer: () => net('list', 'timer', () => account.timer),
    saveTimer: x => net('update', 'timer', () => { account.timer = x; account.timerMark++ }),
  }
  const engine = createEngine({
    kv: opts.storage ?? { get: k => { const v = store.get(k); return v === undefined ? null : JSON.parse(v) }, set: (k, v) => { store.set(k, JSON.stringify(v)) }, remove: k => { store.delete(k) } },
    remote, defaults, onChange() {}, onOverview() {}, onNotice: n => notices.push(n), onProblem: opts.onProblem, exclusive: opts.exclusive ?? (job => job()), later: () => 0, cancel() {}, now: opts.now ?? Date.now, random: () => 0.5,
  })
  const self = { onInsert: (_ids: string[]) => {}, engine, notices, calls, rowsRead, store, net: state, add: (c: CollectionName, r: Partial<Rec>) => { const x = rec(r); engine.put(c, [x]); return x }, edit: (c: CollectionName, id: string, p: Partial<Rec>) => engine.put(c, [{ ...engine.item(c, id)!, ...p }]) }
  return self
}
let n = 0
export const rec = (r: Partial<Rec>): Rec => ({ id: `r${++n}`, origin: 'user', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...r })
