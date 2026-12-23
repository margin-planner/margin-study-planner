import type { ActiveTimer, CollectionName, Settings } from '../types'
import { COLLECTIONS } from '../services/mappers'
import { changedFields, eq, merge, same, type Rec } from './merge'

/**
 * Keeps an account's planner on this device and in the cloud the same, without losing work.
 * No page or network code here, so it can be tested on its own (tests/unit/engine.test.ts).
 *
 * How it works:
 *  - Every change is written to this device first, together with a note of what still has to
 *    reach the account ("pending"). Both survive a reload, a crash or days offline.
 *  - A pending edit remembers the version it started from. It is only sent as "change these
 *    fields, if the record is still that version". If the record moved on, both versions are
 *    merged field by field; fields changed differently in both places become a conflict the
 *    person decides on. Nothing is overwritten silently.
 *  - Sending something twice is harmless: records have ids made here, and an edit that did
 *    arrive (but whose answer got lost) is recognised.
 *  - Storage is re-read for every step, and every note has its own entry (accountStorage), so several
 *    tabs of one account can't undo each other. A list may briefly miss a record; the next look repairs it.
 */
export type SyncStatus = 'starting' | 'saving' | 'saved' | 'offline' | 'problem'
/** What still has to reach the account. `tried`: a deletion that was sent, so the record may be gone there. `gone`: it is, or very likely. `now` is the whole record, so unsent work never depends on the (replaceable) list. */
export interface Pending { kind: 'create' | 'update' | 'delete'; now?: Rec; base?: Rec; sent?: Rec; problem?: string; tried?: true; gone?: true }
/** A setting changed here: what it was before, and when it was changed. */
type DirtySettings = Record<string, { base: unknown; at: number }>
export interface Conflict { key: string; collection: CollectionName; id: string; title: string; mine: Rec; fields: string[]; at: string }
export type Notice =
  | { type: 'conflict'; title: string }
  | { type: 'refused'; title: string }    // a setting the account can't store
  | { type: 'restored'; title: string }   // deleted elsewhere, but changed here: kept
  | { type: 'kept'; title: string }       // changed elsewhere, so our deletion was not done
  | { type: 'setting'; title: string }     // changed on two devices: the newer choice was kept
  | { type: 'timer'; title: string }      // another device's timer was replaced; its time was saved
export interface Overview { status: SyncStatus; pending: number; problems: { key: string; title: string; why: string }[]; conflicts: Conflict[]; loaded: boolean; savedAt: string | null }

export interface SyncError { status: number; code?: string; message: string }
export const syncError = (status: number, message: string, code?: string): SyncError => ({ status, message, code })

/** A small summary of the account: per list how many records and when the newest changed, plus marks for settings and timer. */
export interface RemoteState { now: string; lists: Record<CollectionName, { count: number; newest: string | null }>; settings: string | null; timer: string | null }

export interface Remote {
  /** Null when the account's database doesn't offer it (before migration 0004): then everything is downloaded each time. */
  state(): Promise<RemoteState | null>
  /** All records, or only those changed since a moment. Pages are handed over as they arrive. */
  list(c: CollectionName, since?: string, onPage?: (rows: Rec[]) => void): Promise<Rec[]>
  /** The ids of all records, to find out what was deleted elsewhere. */
  ids(c: CollectionName): Promise<string[]>
  get(c: CollectionName, id: string): Promise<Rec | null>
  /** Add records; ones whose id already exists are left alone. Returns the ones that were added. */
  insert(c: CollectionName, items: Rec[]): Promise<Rec[]>
  /** Change fields only if the record is still `version`. Null: it isn't (or it is gone). */
  update(c: CollectionName, id: string, version: string, patch: Partial<Rec>): Promise<Rec | null>
  remove(c: CollectionName, id: string, version: string): Promise<boolean>
  /** The same change to (or, without a patch, the deletion of) many records that are all still the given version. Returns those it was done to. */
  many(c: CollectionName, items: { id: string; version: string }[], patch: Partial<Rec> | null): Promise<Rec[]>
  loadSettings(): Promise<{ settings: Settings; changedAt: string | null }>
  saveSettings(patch: Partial<Settings>): Promise<void>
  loadTimer(): Promise<ActiveTimer | null>
  saveTimer(t: ActiveTimer | null): Promise<void>
}
/** `gently` (only for notes): leave those alone that another tab changed after they were read. */
export interface KV { get<T>(key: string): T | null; set<T>(key: string, value: T, gently?: boolean): void; remove(key: string): void }

export interface EngineDeps {
  kv: KV
  remote: Remote
  defaults: Settings
  onChange(what: CollectionName | 'settings' | 'timer'): void
  onOverview(): void
  onNotice(n: Notice): void
  /** Something failed: a status or code, never contents. */
  onProblem?(code: string): void
  /** Run while no other tab is syncing the same account. */
  exclusive<T>(job: () => Promise<T>): Promise<T>
  later(run: () => void, ms: number): number
  cancel(timer: number): void
  now(): number
  random(): number
}

/** Changes that were being saved while we looked can appear a little late: look back this far each time. */
const OVERLAP = 60_000
const FIRST_RETRY = 3_000, LONGEST_RETRY = 300_000, BATCH = 400, MANY = 100
const DELETE_ORDER = [...COLLECTIONS].reverse()
const keyOf = (c: CollectionName, id: string) => `${c}:${id}`
const split = (key: string) => { const i = key.indexOf(':'); return [key.slice(0, i) as CollectionName, key.slice(i + 1)] as const }
export const nameOf = (r?: Partial<Rec>) => String(r?.title ?? r?.name ?? 'Untitled')
export const timerSeconds = (t: ActiveTimer, now: number) => t.accumulated + (t.running && t.startedAt ? Math.max(0, now - t.startedAt) / 1000 : 0)
const sameTimer = (a: ActiveTimer | null, b: ActiveTimer | null) => a === b || (!!a && !!b && a.sessionId === b.sessionId && a.running === b.running && (a.startedAt ?? 0) === (b.startedAt ?? 0) && Math.abs(a.accumulated - b.accumulated) < 1.5)

export function createEngine(d: EngineDeps) {
  /** needAll: compare everything again. incremental: the account can say what changed. */
  let needAll = false, incremental = false
  let alive = true, started = false, needPull = true, busy = false, quiet = false, offline = false, wait = FIRST_RETRY, timer = 0
  let running: Promise<void> = Promise.resolve()

  /* ---------------- this device ---------------- */
  const items = (c: CollectionName): Rec[] => {
    // Notes first: another tab adds a sent record to the list before it removes the note, so one of the two has it.
    const notes = Object.entries(pend()).filter(([k]) => split(k)[0] === c), list = d.kv.get<Rec[]>(c) ?? []
    if (!notes.length) return list
    const all = new Map(list.map(x => [x.id, x]))
    for (const [k, p] of notes) if (p.kind === 'delete') all.delete(split(k)[1]); else if (p.now) all.set(split(k)[1], p.now)
    return [...all.values()]
  }
  const item = (c: CollectionName, id: string): Rec | undefined => {
    const p = pend()[keyOf(c, id)]
    return p?.kind === 'delete' ? undefined : p?.now ?? d.kv.get<Rec[]>(c)?.find(x => x.id === id)
  }
  const pend = () => d.kv.get<Record<string, Pending>>('pending') ?? {}
  const conflicts = () => d.kv.get<Conflict[]>('conflicts') ?? []

  /** Change records and their pending notes together. `person`: their own change always counts; syncing gives way to it. */
  function edit(c: CollectionName, change: (list: Map<string, Rec>, pending: Record<string, Pending>) => void, person = false) {
    if (!alive) return
    const list = new Map(items(c).map(x => [x.id, x])), pending = pend(), before = { ...pending }
    change(list, pending)
    for (const [k, p] of Object.entries(pending)) { const [pc, id] = split(k); if (pc === c && p.kind !== 'delete' && list.has(id)) pending[k] = { ...p, now: list.get(id) } }
    // New notes go first and hold the record, finished ones go last: if the page dies in between, nothing is missing.
    const done = Object.keys(before).filter(k => !(k in pending))
    for (const k of done) pending[k] = before[k]
    d.kv.set('pending', pending, !person)
    d.kv.set(c, [...list.values()])
    if (done.length) { for (const k of done) delete pending[k]; d.kv.set('pending', pending, !person) }
    d.onChange(c)
  }

  /** `back`: these were deleted and are brought back (Undo). */
  function put(c: CollectionName, recs: Rec[], back = false) {
    edit(c, (list, pending) => {
      for (const r of recs) {
        const k = keyOf(c, r.id), p = pending[k], old = list.get(r.id)
        list.set(r.id, r)
        if (!p) pending[k] = old ? { kind: 'update', base: old } : back ? { kind: 'create', gone: true } : { kind: 'create' }
        else if (p.kind === 'create') pending[k] = { ...p, problem: undefined }
        else if (p.kind === 'delete' && p.tried) pending[k] = { kind: 'create', base: p.base, sent: p.base ? undefined : p.sent, gone: p.base ? true : undefined }   // undone, but the deletion may have arrived: put it back in any case
        else pending[k] = p.base ? { kind: 'update', base: p.base, sent: p.sent } : { kind: 'create', sent: p.sent }
        const now = pending[k]
        if (now.kind === 'update' && !now.sent && same(now.base!, r)) { delete pending[k]; list.set(r.id, now.base!) }
      }
    }, true)
    changed()
  }
  /**
   * Save a form that was opened some time ago. `seen`: the record as it was then. Fields that changed elsewhere in the
   * meantime are kept; one that was changed in both places becomes a question, like any other clash.
   */
  function amend(c: CollectionName, seen: Rec, mine: Rec) {
    const now = item(c, seen.id)
    if (!now) return
    const m = merge(c, seen, mine, now)
    if (!same(m.record, now)) put(c, [{ ...m.record, updatedAt: mine.updatedAt }])
    if (m.contested.length) { note(c, seen.id, mine, m.contested); d.onOverview() }
  }
  function remove(c: CollectionName, ids: string[]) {
    edit(c, (list, pending) => {
      for (const id of ids) {
        const k = keyOf(c, id), p = pending[k], old = list.get(id)
        if (!old) continue
        list.delete(id)
        if (p?.kind === 'create' && !p.sent && !p.base) delete pending[k]                      // the account never heard of it
        else pending[k] = { kind: 'delete', base: p ? p.base : old, sent: p?.sent, now: p ? old : undefined, tried: p?.kind === 'create' ? true : undefined }   // (`now`: with edits that weren't sent yet, in case it is kept after all)
      }
    }, true)
    changed()
  }

  const settings = (): Settings => ({ ...d.defaults, ...d.kv.get<Settings>('settings') })
  const dirtySettings = () => { const x = d.kv.get<DirtySettings>('settings:dirty'); return x && !Array.isArray(x) ? x : {} }
  const keepDirty = (x: DirtySettings) => { if (Object.keys(x).length) d.kv.set('settings:dirty', x); else d.kv.remove('settings:dirty') }
  const field = (s: Settings, k: string) => (s as unknown as Record<string, unknown>)[k]
  function setSettings(next: Settings) {
    const dirty = dirtySettings(), was = settings()
    for (const k of changedFields(was, next)) {
      const base = k in dirty ? dirty[k].base : field(was, k)
      if (eq(base, field(next, k))) delete dirty[k]; else dirty[k] = { base, at: d.now() }
    }
    keepDirty(dirty); d.kv.set('settings', next)
    changed()
  }
  /** Settings from the account, plus what was changed here and not sent yet. The same one changed on both: the newer choice, and the person is told. */
  function mergeSettings(theirs: Settings, changedAt: string | null, clock: number): Settings {
    const dirty = dirtySettings(), mine = settings(), next = { ...theirs } as unknown as Record<string, unknown>
    for (const [k, x] of Object.entries(dirty)) {
      const a = field(mine, k), b = field(theirs, k)
      if (k === 'notifications' && !eq(b, x.base)) { const was = x.base as Record<string, unknown>, now = a as Record<string, unknown>; next[k] = { ...(b as object), ...Object.fromEntries(Object.keys(now).filter(f => !eq(now[f], was?.[f])).map(f => [f, now[f]])) }; continue }
      if (eq(b, x.base) || eq(a, b) || !changedAt || Date.parse(changedAt) <= x.at + clock) { next[k] = a; continue }
      delete dirty[k]
      d.onNotice({ type: 'setting', title: k })
    }
    keepDirty(dirty)
    return next as unknown as Settings
  }
  const getTimer = () => d.kv.get<ActiveTimer>('timer')
  function setTimer(t: ActiveTimer | null) {
    if (!d.kv.get('timer:dirty')) d.kv.set('timer:dirty', { base: getTimer() })
    if (t) d.kv.set('timer', t); else d.kv.remove('timer')
    changed()
  }

  /* ---------------- status ---------------- */
  function overview(): Overview {
    const p = pend(), problems = Object.entries(p).filter(([, x]) => x.problem).map(([key, x]) => { const [c, id] = split(key); return { key, title: nameOf(item(c, id) ?? x.base), why: x.problem! } })
    const count = Object.keys(p).length + (Object.keys(dirtySettings()).length ? 1 : 0) + (d.kv.get('timer:dirty') ? 1 : 0)
    const status: SyncStatus = offline ? 'offline' : !started ? 'starting' : (busy && !quiet) || count > problems.length ? 'saving' : problems.length ? 'problem' : 'saved'
    return { status, pending: count, problems, conflicts: conflicts(), loaded: !!d.kv.get('loaded'), savedAt: d.kv.get('savedAt') }
  }

  /* ---------------- answers from the account ---------------- */
  function note(c: CollectionName, id: string, mine: Rec, fields: string[]) {
    if (!fields.length) return
    const key = keyOf(c, id), old = conflicts().find(x => x.key === key)
    d.kv.set('conflicts', [...conflicts().filter(x => x.key !== key), { key, collection: c, id, title: nameOf(mine), mine: old ? { ...old.mine, ...Object.fromEntries(fields.map(f => [f, mine[f]])) } as Rec : mine, fields: [...new Set([...(old?.fields ?? []), ...fields])], at: new Date(d.now()).toISOString() }])
    d.onNotice({ type: 'conflict', title: nameOf(mine) })
  }

  /**
   * A record to be created turns out to be there. Is it ours from an earlier try whose answer got lost (compare with what was sent),
   * or did it go away and come back (deleted elsewhere, then undone)? Then compare with what both sides knew before.
   * If it was gone, someone brought back a copy of their own, perhaps an old one: then every difference is a question.
   */
  const origin = (p: Pending | undefined, theirs: Rec, sent?: Rec): Partial<Rec> => { const s = sent ?? p?.sent; if (p?.gone && theirs.updatedAt !== p.base?.updatedAt && !(p.sent && same(p.sent, theirs))) return {}; return s && (!p?.base || same(s, theirs)) ? s : p?.base ?? {} }

  /** What an edit is compared with: the version it was made from, plus what arrived of our own earlier try whose answer got lost. That is no change by someone else. */
  const comparedWith = (p: Pending, theirs: Rec): Partial<Rec> => ({ ...p.base, ...Object.fromEntries((p.sent && p.base ? changedFields(p.base, p.sent) : []).filter(f => eq(theirs[f], p.sent![f])).map(f => [f, p.sent![f]])) })
  /** Noted BEFORE sending. */
  const markTried = (c: CollectionName, ids: string[]) => edit(c, (_, pending) => { for (const id of ids) { const p = pending[keyOf(c, id)]; if (p?.kind === 'delete') p.tried = true } })
  const markSent = (c: CollectionName, recs: Rec[]) => edit(c, (_, pending) => { for (const r of recs) { const p = pending[keyOf(c, r.id)]; if (p) p.sent = r } })

  /** The account holds `theirs`. Bring our copy up to date, keeping whatever was changed here since `from`. */
  function settle(c: CollectionName, theirs: Rec, from: Partial<Rec>, list: Map<string, Rec>, pending: Record<string, Pending>, later: (() => void)[]) {
    const id = theirs.id, k = keyOf(c, id), mine = list.get(id)
    if (!mine) { list.set(id, theirs); delete pending[k]; return }
    const m = merge(c, from, mine, theirs)
    if (m.contested.length) later.push(() => note(c, id, mine, m.contested))
    if (same(m.record, theirs)) { list.set(id, theirs); delete pending[k] }
    else { list.set(id, m.record); pending[k] = { kind: 'update', base: theirs } }
  }

  /** Our deletion met a record in the account: is it still the one we meant? */
  function settleDelete(c: CollectionName, theirs: Rec, list: Map<string, Rec>, pending: Record<string, Pending>, later: (() => void)[]) {
    const k = keyOf(c, theirs.id), p = pending[k], known = p.base ?? p.sent
    if (!known || same(known, theirs)) { pending[k] = { kind: 'delete', base: theirs }; return }
    if (p.now && p.base) { list.set(theirs.id, p.now); settle(c, theirs, comparedWith(p, theirs), list, pending, later) } else { list.set(theirs.id, theirs); delete pending[k] }
    later.push(() => d.onNotice({ type: 'kept', title: nameOf(theirs) }))
  }

  /** Take in records from the account. `all`: the ids of everything it has, when known; what isn't there was deleted elsewhere. */
  function reconcile(c: CollectionName, rows: Rec[], all: Iterable<string> | null) {
    if (!rows.length && !all) return
    const later: (() => void)[] = []
    edit(c, (list, pending) => {
      for (const r of rows) {
        const p = pending[keyOf(c, r.id)]
        if (!p) list.set(r.id, r)
        else if (p.kind === 'delete') { if (p.base?.updatedAt !== r.updatedAt) settleDelete(c, r, list, pending, later) }
        else if (p.kind === 'create') settle(c, r, origin(p, r), list, pending, later)
        else if (p.base!.updatedAt !== r.updatedAt) settle(c, r, comparedWith(p, r), list, pending, later)
      }
      if (!all) return
      const remote = new Set(all)
      for (const [k, p] of Object.entries(pending)) {
        const [pc, id] = split(k)
        if (pc !== c || remote.has(id)) continue
        if (p.kind === 'delete') delete pending[k]                                  // already gone
        else if (p.kind === 'update') { pending[k] = { kind: 'create', base: p.base, gone: true }; const t = nameOf(list.get(id)); later.push(() => d.onNotice({ type: 'restored', title: t })) }
      }
      for (const id of [...list.keys()]) if (!remote.has(id) && !pending[keyOf(c, id)]) list.delete(id)   // deleted on another device
    })
    later.forEach(f => f())
  }

  /** Records this device believes the account has. */
  const known = (c: CollectionName) => { const p = Object.entries(pend()).filter(([k]) => split(k)[0] === c); return items(c).length - p.filter(([, x]) => x.kind === 'create').length + p.filter(([, x]) => x.kind === 'delete').length }

  async function pull() {
    const state = await d.remote.state()
    if (!alive) return
    incremental = !!state
    const cursor = d.kv.get<string>('cursor'), loaded = !!d.kv.get('loaded')
    if (state && cursor && loaded && !needAll) await pullChanges(state, cursor)
    else {
      // Fetch everything before removing anything, so a half-finished download loses nothing.
      // On a device that has nothing yet, each page is shown as soon as it arrives.
      const lists = await Promise.all(COLLECTIONS.map(c => d.remote.list(c, undefined, loaded ? undefined : rows => { if (alive) reconcile(c, rows, null) })))
      if (!alive) return
      COLLECTIONS.forEach((c, i) => reconcile(c, lists[i], lists[i].map(r => r.id)))
      d.kv.remove('gaps')
    }
    if (!alive) return
    const marks = d.kv.get<{ settings: string | null; timer: string | null }>('marks')
    if (!state || state.settings !== marks?.settings) {
      const s = await d.remote.loadSettings()
      if (!alive) return
      const next = mergeSettings(s.settings, s.changedAt, state ? Date.parse(state.now) - d.now() : 0)
      if (!same(next, settings())) { d.kv.set('settings', next); d.onChange('settings') }
    }
    if (!state || state.timer !== marks?.timer) {
      const t = await d.remote.loadTimer()
      if (!alive) return
      if (!d.kv.get('timer:dirty') && !sameTimer(getTimer(), t)) { if (t) d.kv.set('timer', t); else d.kv.remove('timer'); d.onChange('timer') }
    }
    if (state) { d.kv.set('marks', { settings: state.settings, timer: state.timer }); d.kv.set('cursor', new Date(Date.parse(state.now) - OVERLAP).toISOString()) }
    d.kv.set('loaded', true)
    needPull = false; needAll = false
  }

  /** Only what changed since the last visit. A list that didn't change costs nothing. */
  async function pullChanges(state: RemoteState, cursor: string) {
    const gaps = d.kv.get<Record<string, number>>('gaps') ?? {}
    await Promise.all(COLLECTIONS.map(async c => {
      const { count, newest } = state.lists[c], since = Date.parse(cursor)
      const rows = newest && Date.parse(newest) >= since ? await d.remote.list(c, cursor) : []
      if (!alive) return
      reconcile(c, rows, null)
      // Every new record is here now, so a different number means something was deleted elsewhere
      // (or a record can't be read by this version: then the same gap is expected again).
      if (count - known(c) === (gaps[c] ?? 0)) return
      const ids = await d.remote.ids(c)
      if (!alive) return
      const here = new Set([...items(c).map(x => x.id), ...Object.keys(pend()).map(split).filter(([pc]) => pc === c).map(([, id]) => id)])
      if (ids.some(id => !here.has(id))) { const all = await d.remote.list(c); if (alive) reconcile(c, all, ids) } else reconcile(c, [], ids)
      if (!alive) return
      const gap = ids.length - known(c)
      if (gap) gaps[c] = gap; else delete gaps[c]
      d.kv.set('gaps', gaps)
    }))
  }

  /* ---------------- sending ---------------- */
  const passing = (e: SyncError) => e.status === 0 || e.status >= 500 || [401, 403, 408, 425, 429].includes(e.status) || e.code === '23503'
  function refuse(c: CollectionName, id: string, e: SyncError) {
    const why = e.code === '23505' ? 'You already have one with that name.'
      : e.code === 'PGRST204' || e.code === '42703' ? 'The account needs an update before it can store this.'
      : e.code === '54000' ? 'Your account has reached its limit for these.'
      : e.code === '23514' ? "It's too long, or has a value the account can't store. Shorten or change it." : "The account didn't accept it. Try editing it."
    d.onProblem?.(`refused ${c} ${e.status} ${e.code ?? ''}`.trim())
    edit(c, (_, pending) => { const p = pending[keyOf(c, id)]; if (p) { p.problem = why; if (p.kind === 'create') p.sent = undefined } })   // (refused, so it never arrived)
  }
  /** Notes whose record never got stored (the page died in between): nothing to send, but look at everything again. */
  function dropLooseNotes() {
    const here = new Set(COLLECTIONS.flatMap(c => items(c).map(x => keyOf(c, x.id)))), p = pend(), loose = Object.keys(p).filter(k => p[k].kind !== 'delete' && !p[k].now && !here.has(k))
    if (!loose.length) return
    for (const k of loose) delete p[k]
    d.kv.set('pending', p, true); needAll = true; needPull = true
  }
  const waiting = (c: CollectionName, kind: Pending['kind']) => Object.entries(pend()).filter(([k, p]) => split(k)[0] === c && p.kind === kind && !p.problem).map(([k]) => split(k)[1])

  async function create(c: CollectionName, ids: string[]): Promise<void> {
    // A record that may already have arrived is sent again exactly as it was then. Edits made since
    // follow as an update; otherwise a lost answer would make them look like "nothing changed".
    const notes = pend(), sending = ids.map(id => { const p = notes[keyOf(c, id)]; return p?.sent ?? p?.now ?? item(c, id) }).filter(x => !!x)
    if (!sending.length) return
    markSent(c, sending)
    let added: Rec[]
    try { added = await d.remote.insert(c, sending) } catch (x) {
      const e = x as SyncError
      if (c === 'subjects' && e.code === '23505' && sending.length === 1 && await adopt(sending[0])) return
      if (e.code === '23503' && sending.length === 1 && dropDeadLinks(c, sending[0].id)) return create(c, ids)
      if (passing(e) && !(e.code === '23503' && sending.length > 1)) throw e
      if (sending.length === 1) return refuse(c, sending[0].id, e)
      const half = ids.length >> 1                                                 // find the ones that are refused
      await create(c, ids.slice(0, half))
      if (alive) await create(c, ids.slice(half))
      return
    }
    if (!alive) return
    const got = new Map(added.map(r => [r.id, r]))
    for (const s of sending) if (!got.has(s.id)) {
      const r = await d.remote.get(c, s.id)                                        // it was there already (an answer got lost, or another device made it)
      if (r) got.set(s.id, r); else refuse(c, s.id, syncError(409, 'id taken'))
    }
    const later: (() => void)[] = []
    edit(c, (list, pending) => { for (const s of sending) {
      const r = got.get(s.id), p = pending[keyOf(c, s.id)]
      if (!r || !p) continue
      if (p.kind === 'delete') settleDelete(c, r, list, pending, later); else settle(c, r, added.includes(r) ? s : origin(p, r, s), list, pending, later)
    } })
    later.forEach(f => f())
  }

  /** Another device made a subject with the same name: use that one and move our links to it. */
  async function adopt(mine: Rec) {
    const theirs = (await d.remote.list('subjects')).find(s => String(s.name).trim().toLowerCase() === String(mine.name).trim().toLowerCase())
    if (!theirs || !alive) return false
    for (const c of COLLECTIONS) { const linked = items(c).filter(x => x.subjectId === mine.id); if (linked.length) put(c, linked.map(x => ({ ...x, subjectId: theirs.id }))) }
    edit('subjects', (list, pending) => { list.delete(mine.id); delete pending[keyOf('subjects', mine.id)]; if (!list.has(theirs.id)) list.set(theirs.id, theirs) })
    return true
  }
  /** The subject a record points to no longer exists anywhere: keep the record, drop the link. */
  function dropDeadLinks(c: CollectionName, id: string) {
    const r = item(c, id)
    const link = (pend()[keyOf(c, id)]?.sent ?? r)?.subjectId as string | undefined
    if (!r || !link) return false
    edit(c, (_, pending) => { const p = pending[keyOf(c, id)]; if (p) p.sent = undefined })   // it was refused, so it never arrived
    if (item('subjects', link)) return false                                                  // the subject is still on its way
    if (r.subjectId === link) put(c, [{ ...r, subjectId: undefined }])
    return true
  }

  async function update(c: CollectionName, id: string, again = 0): Promise<void> {
    if (pend()[keyOf(c, id)]?.sent) {
      // An earlier try got no answer. Look first whether it arrived, or our own words would look like someone else's.
      const there = await d.remote.get(c, id), later: (() => void)[] = []
      if (!alive) return
      if (there) edit(c, (list, pending) => { const k = keyOf(c, id), p = pending[k]; if (p?.kind !== 'update') return; if (p.base!.updatedAt === there.updatedAt) p.sent = undefined; else settle(c, there, comparedWith(p, there), list, pending, later) })
      later.forEach(f => f())
    }
    const p = pend()[keyOf(c, id)], now = item(c, id)
    if (p?.kind !== 'update' || !p.base || !now) return
    const fields = changedFields(p.base, now)
    markSent(c, [now])
    let row: Rec | null
    try { row = await d.remote.update(c, id, p.base.updatedAt, Object.fromEntries(fields.map(f => [f, now[f]]))) } catch (x) {
      const e = x as SyncError
      if (e.code === '23503' && dropDeadLinks(c, id)) return update(c, id, again)
      if (passing(e)) throw e
      return refuse(c, id, e)
    }
    const theirs = row ?? await d.remote.get(c, id), from: Partial<Rec> = row ? now : theirs ? comparedWith({ ...p, sent: p.sent ?? now }, theirs) : p.base
    if (!alive) return
    const later: (() => void)[] = []
    edit(c, (list, pending) => {
      const k = keyOf(c, id), cur = pending[k]
      if (!cur) return
      if (!theirs) { if (cur.kind === 'delete') delete pending[k]; else { pending[k] = { kind: 'create', base: cur.base, gone: true }; later.push(() => d.onNotice({ type: 'restored', title: nameOf(list.get(id)) })) } }
      else if (cur.kind === 'delete') { if (row) pending[k] = { kind: 'delete', base: row }; else settleDelete(c, theirs, list, pending, later) }
      else settle(c, theirs, from, list, pending, later)
    })
    later.forEach(f => f())
    if (!row && pend()[keyOf(c, id)]?.kind === 'update' && again < 4) return update(c, id, again + 1)
  }

  async function drop(c: CollectionName, id: string, again = 0): Promise<void> {
    const k = keyOf(c, id), p = pend()[k]
    if (p?.kind !== 'delete') return
    if (p.base) markTried(c, [id])
    let gone = false
    try { gone = !!p.base && await d.remote.remove(c, id, p.base.updatedAt) } catch (x) {
      if (passing(x as SyncError)) throw x
      return refuse(c, id, x as SyncError)
    }
    const theirs = gone ? null : await d.remote.get(c, id)
    if (!alive) return
    const later: (() => void)[] = []
    edit(c, (list, pending) => {
      if (theirs) { if (pending[k]?.kind === 'delete') settleDelete(c, theirs, list, pending, later) }
      else if (pending[k]?.kind === 'delete') delete pending[k]
      else if (list.has(id)) pending[k] = { kind: 'create', base: p.base, gone: true }                       // undone while we were deleting it: it has to go back
    })
    later.forEach(f => f())
    if (theirs && again < 4) return drop(c, id, again + 1)
  }

  /** Many records with the same change (a subject was deleted, a list was cleared): together instead of one by one. */
  async function together(c: CollectionName, kind: 'update' | 'delete') {
    const notes = pend(), alike = new Map<string, string[]>()
    for (const id of waiting(c, kind)) {
      const p = notes[keyOf(c, id)]
      if (!p.base || (kind === 'update' && (!p.now || p.sent))) continue
      const patch = kind === 'delete' ? '' : JSON.stringify(changedFields(p.base, p.now!).sort().map(f => [f, p.now![f] ?? null]))
      alike.set(patch, [...alike.get(patch) ?? [], id])
    }
    for (const [patch, all] of alike) if (all.length >= 5) for (let i = 0; i < all.length && alive; i += MANY) {
      const sent = new Map(all.slice(i, i + MANY).map(id => [id, notes[keyOf(c, id)]]))
      if (patch) markSent(c, [...sent.values()].map(p => p.now!)); else markTried(c, [...sent.keys()])
      let rows: Rec[]
      try { rows = await d.remote.many(c, [...sent].map(([id, p]) => ({ id, version: p.base!.updatedAt })), patch ? Object.fromEntries((JSON.parse(patch) as [string, unknown][]).map(([f, v]) => [f, v ?? undefined])) as Partial<Rec> : null) } catch (x) {
        if (passing(x as SyncError) && (x as SyncError).code !== '23503') throw x
        return                                                                      // something in it was refused: one by one tells which
      }
      if (!alive) return
      const later: (() => void)[] = []
      edit(c, (list, pending) => { for (const r of rows) {
        const k = keyOf(c, r.id), cur = pending[k]
        if (!patch) { if (cur?.kind === 'delete') delete pending[k]; else if (list.has(r.id)) pending[k] = { kind: 'create', base: sent.get(r.id)?.base, gone: true }; continue }   // (undone while it was being deleted)
        if (!cur) continue
        if (cur.kind === 'delete') pending[k] = { kind: 'delete', base: r }
        else settle(c, r, sent.get(r.id)!.now!, list, pending, later)
      } })
      later.forEach(f => f())
    }
  }

  async function sendSettings() {
    const sent = dirtySettings(), now = settings(), keys = Object.keys(sent)
    if (!keys.length) return
    try { await d.remote.saveSettings(Object.fromEntries(keys.map(k => [k, field(now, k)])) as Partial<Settings>) } catch (x) {
      if (passing(x as SyncError)) throw x
      // Refused for good, e.g. hours from two devices that don't fit together. Trying again would never end: go back to what the account has.
      keepDirty({}); d.kv.remove('marks'); needPull = true
      d.onNotice({ type: 'refused', title: keys[0] })
      return
    }
    if (!alive) return
    const left = dirtySettings()
    for (const k of keys) if (left[k]?.at === sent[k].at) delete left[k]; else if (left[k]) left[k].base = field(now, k)
    keepDirty(left)
  }

  async function sendTimer() {
    const dirty = d.kv.get<{ base: ActiveTimer | null }>('timer:dirty')
    if (!dirty) return
    let mine = getTimer()
    if (mine && item('sessions', mine.sessionId)?.status !== 'planned') {   // gone, or already finished on another device
      d.kv.remove('timer'); mine = null; d.onChange('timer') }
    if (mine && pend()[keyOf('sessions', mine.sessionId)]?.kind === 'create') return   // its session has to be there first
    const theirs = await d.remote.loadTimer()
    if (!alive) return
    if (theirs && !sameTimer(theirs, dirty.base) && theirs.sessionId !== (mine ?? dirty.base)?.sessionId) {
      // Another device started its own timer meanwhile.
      if (!mine) { d.kv.set('timer', theirs); d.kv.remove('timer:dirty'); d.onChange('timer'); return }
      const s = item('sessions', theirs.sessionId)
      if (s && s.status === 'planned') {
        const secs = Math.round(Math.max(theirs.accumulated, Math.min(timerSeconds(theirs, d.now()), (s.plannedMinutes as number) * 60)))
        if (secs > (s.actualSeconds as number)) { put('sessions', [{ ...s, actualSeconds: secs }]); d.onNotice({ type: 'timer', title: nameOf(s) }) }
      }
    }
    if (!sameTimer(mine, theirs)) try { await d.remote.saveTimer(mine) } catch (x) { if (passing(x as SyncError)) throw x }   // (refused for good: it goes on running here)
    if (!alive) return
    if (sameTimer(getTimer(), mine)) d.kv.remove('timer:dirty'); else d.kv.set('timer:dirty', { base: mine })
  }

  async function push() {
    for (let round = 0; round < 6 && alive; round++) {
      const before = JSON.stringify(pend())
      for (const c of COLLECTIONS) {
        const news = waiting(c, 'create')
        for (let i = 0; i < news.length && alive; i += BATCH) await create(c, news.slice(i, i + BATCH))
        await together(c, 'update')                                                 // (whatever it leaves over goes one by one)
        for (const id of waiting(c, 'update')) if (alive) await update(c, id)
      }
      for (const c of DELETE_ORDER) { if (alive) await together(c, 'delete'); for (const id of waiting(c, 'delete')) if (alive) await drop(c, id) }
      if (!alive) return
      await sendSettings()
      await sendTimer()
      if (![...COLLECTIONS].some(c => waiting(c, 'create').length || waiting(c, 'update').length || waiting(c, 'delete').length) || JSON.stringify(pend()) === before) return
    }
  }

  /* ---------------- when to work ---------------- */
  const hasWork = () => needPull || Object.keys(dirtySettings()).length > 0 || !!d.kv.get('timer:dirty') || Object.values(pend()).some(p => !p.problem)

  async function work() {
    if (!alive || !started || !hasWork()) return
    busy = true; d.onOverview()
    try {
      await d.exclusive(async () => { dropLooseNotes(); if (needPull) await pull(); if (alive) await push() })
      if (!alive) return
      offline = false; wait = FIRST_RETRY
      busy = false; quiet = false
      if (!overview().pending) d.kv.set('savedAt', new Date(d.now()).toISOString())
      if (hasWork()) schedule(1_000)
    } catch (e) {
      if (!alive) return
      if (typeof (e as SyncError).status !== 'number') console.error(e)
      if ((e as SyncError).status !== 0) d.onProblem?.(`${(e as SyncError).status ?? (e as Error).name} ${(e as SyncError).code ?? ''}`.trim())   // (0: just no connection)
      offline = true
      schedule(wait * (0.75 + d.random() * 0.5))
      wait = Math.min(wait * 2, LONGEST_RETRY)
    } finally { busy = false; quiet = false }
    d.onOverview()
  }
  function schedule(ms: number) { d.cancel(timer); timer = d.later(() => { void flush() }, ms) }
  /** Do everything there is to do now. Never rejects. */
  function flush() { d.cancel(timer); running = running.then(work); return running }
  function changed() { d.onOverview(); if (started) schedule(offline ? Math.min(wait, 5_000) : 250) }

  return {
    list: items, item, put, amend, remove, settings, setSettings, timer: getTimer, setTimer, overview, flush,
    start() { started = true; return flush() },
    /** Look for changes made elsewhere (coming back to the tab, or back online). */
    refresh() { needPull = true; wait = FIRST_RETRY; return flush() },
    /** A regular quiet look, only when that costs one small request. */
    poll() { if (!started || busy || !incremental) return Promise.resolve(); quiet = true; needPull = true; return flush() },
    /** The device lost its connection: say so at once, not only after the next try. */
    lost() { if (started && !offline) { offline = true; d.onOverview() } },
    /** Which of these records the account really has right now. */
    async confirmed(c: CollectionName, ids: string[]) { const there = new Set(await d.remote.ids(c)); return ids.filter(id => there.has(id)) },
    /** Try refused changes again, and compare everything once more. */
    retry() { needAll = true; const p = pend(); for (const x of Object.values(p)) delete x.problem; d.kv.set('pending', p, true); needPull = true; return flush() },
    resolve(key: string, keep: 'mine' | 'theirs') {
      const x = conflicts().find(v => v.key === key)
      if (!x) return
      if (keep === 'mine') { const cur = item(x.collection, x.id); put(x.collection, [cur ? { ...cur, ...Object.fromEntries(x.fields.map(f => [f, x.mine[f]])) } : x.mine]) }
      d.kv.set('conflicts', conflicts().filter(v => v.key !== key))
      d.onOverview()
    },
    /** Stop at once. Whatever wasn't sent stays noted on this device. */
    stop() { alive = false; d.cancel(timer) },
  }
}
export type Engine = ReturnType<typeof createEngine>
