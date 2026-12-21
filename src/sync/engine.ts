import type { ActiveTimer, CollectionName, Settings } from '../types'
import { COLLECTIONS } from '../services/mappers'
import { changedFields, merge, same, type Rec } from './merge'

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
 *  - Storage is re-read for every step, so several tabs of one account can't undo each other.
 */
export type SyncStatus = 'starting' | 'saving' | 'saved' | 'offline' | 'problem'
export interface Pending { kind: 'create' | 'update' | 'delete'; base?: Rec; sent?: Rec; problem?: string }
export interface Conflict { key: string; collection: CollectionName; id: string; title: string; mine: Rec; fields: string[]; at: string }
export type Notice =
  | { type: 'conflict'; title: string }
  | { type: 'restored'; title: string }   // deleted elsewhere, but changed here: kept
  | { type: 'kept'; title: string }       // changed elsewhere, so our deletion was not done
  | { type: 'timer'; title: string }      // another device's timer was replaced; its time was saved
export interface Overview { status: SyncStatus; pending: number; problems: { key: string; title: string; why: string }[]; conflicts: Conflict[]; loaded: boolean; savedAt: string | null }

export interface SyncError { status: number; code?: string; message: string }
export const syncError = (status: number, message: string, code?: string): SyncError => ({ status, message, code })

export interface Remote {
  list(c: CollectionName): Promise<Rec[]>
  get(c: CollectionName, id: string): Promise<Rec | null>
  /** Add records; ones whose id already exists are left alone. Returns the ones that were added. */
  insert(c: CollectionName, items: Rec[]): Promise<Rec[]>
  /** Change fields only if the record is still `version`. Null: it isn't (or it is gone). */
  update(c: CollectionName, id: string, version: string, patch: Partial<Rec>): Promise<Rec | null>
  remove(c: CollectionName, id: string, version: string): Promise<boolean>
  loadSettings(): Promise<Settings>
  saveSettings(patch: Partial<Settings>): Promise<void>
  loadTimer(): Promise<ActiveTimer | null>
  saveTimer(t: ActiveTimer | null): Promise<void>
}
export interface KV { get<T>(key: string): T | null; set<T>(key: string, value: T): void; remove(key: string): void }

export interface EngineDeps {
  kv: KV
  remote: Remote
  defaults: Settings
  onChange(what: CollectionName | 'settings' | 'timer'): void
  onOverview(): void
  onNotice(n: Notice): void
  /** Run while no other tab is syncing the same account. */
  exclusive<T>(job: () => Promise<T>): Promise<T>
  later(run: () => void, ms: number): number
  cancel(timer: number): void
  now(): number
  random(): number
}

const FIRST_RETRY = 3_000, LONGEST_RETRY = 300_000, BATCH = 100
const DELETE_ORDER = [...COLLECTIONS].reverse()
const keyOf = (c: CollectionName, id: string) => `${c}:${id}`
const split = (key: string) => { const i = key.indexOf(':'); return [key.slice(0, i) as CollectionName, key.slice(i + 1)] as const }
export const nameOf = (r?: Partial<Rec>) => String(r?.title ?? r?.name ?? 'Untitled')
export const timerSeconds = (t: ActiveTimer, now: number) => t.accumulated + (t.running && t.startedAt ? Math.max(0, now - t.startedAt) / 1000 : 0)
const sameTimer = (a: ActiveTimer | null, b: ActiveTimer | null) => a === b || (!!a && !!b && a.sessionId === b.sessionId && a.running === b.running && (a.startedAt ?? 0) === (b.startedAt ?? 0) && Math.abs(a.accumulated - b.accumulated) < 1.5)

export function createEngine(d: EngineDeps) {
  let alive = true, started = false, needPull = true, busy = false, offline = false, wait = FIRST_RETRY, timer = 0
  let running: Promise<void> = Promise.resolve()

  /* ---------------- this device ---------------- */
  const items = (c: CollectionName) => d.kv.get<Rec[]>(c) ?? []
  const item = (c: CollectionName, id: string) => items(c).find(x => x.id === id)
  const pend = () => d.kv.get<Record<string, Pending>>('pending') ?? {}
  const conflicts = () => d.kv.get<Conflict[]>('conflicts') ?? []

  /** Change records and their pending notes together, in one go (no waiting in between, so no other tab can interfere). */
  function edit(c: CollectionName, change: (list: Map<string, Rec>, pending: Record<string, Pending>) => void) {
    if (!alive) return
    const list = new Map(items(c).map(x => [x.id, x])), pending = pend()
    change(list, pending)
    // The note goes first: if the page dies in between, a note without a change is harmless.
    d.kv.set('pending', pending)
    d.kv.set(c, [...list.values()])
    d.onChange(c)
  }

  function put(c: CollectionName, recs: Rec[]) {
    edit(c, (list, pending) => {
      for (const r of recs) {
        const k = keyOf(c, r.id), p = pending[k], old = list.get(r.id)
        list.set(r.id, r)
        if (!p) pending[k] = old ? { kind: 'update', base: old } : { kind: 'create' }
        else if (p.kind === 'create') pending[k] = { ...p, problem: undefined }
        else pending[k] = p.base ? { kind: 'update', base: p.base } : { kind: 'create', sent: p.sent }
        const now = pending[k]
        if (now.kind === 'update' && same(now.base!, r)) { delete pending[k]; list.set(r.id, now.base!) }
      }
    })
    changed()
  }
  function remove(c: CollectionName, ids: string[]) {
    edit(c, (list, pending) => {
      for (const id of ids) {
        const k = keyOf(c, id), p = pending[k], old = list.get(id)
        if (!old) continue
        list.delete(id)
        if (p?.kind === 'create' && !p.sent) delete pending[k]                      // the account never heard of it
        else pending[k] = { kind: 'delete', base: p ? p.base : old, sent: p?.sent }
      }
    })
    changed()
  }

  const settings = (): Settings => ({ ...d.defaults, ...d.kv.get<Settings>('settings') })
  function setSettings(next: Settings) {
    const dirty = new Set(d.kv.get<string[]>('settings:dirty') ?? [])
    changedFields(settings(), next).forEach(k => dirty.add(k))
    d.kv.set('settings:dirty', [...dirty]); d.kv.set('settings', next)
    changed()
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
    const count = Object.keys(p).length + (d.kv.get<string[]>('settings:dirty')?.length ? 1 : 0) + (d.kv.get('timer:dirty') ? 1 : 0)
    const status: SyncStatus = offline ? 'offline' : !started ? 'starting' : busy || count > problems.length ? 'saving' : problems.length ? 'problem' : 'saved'
    return { status, pending: count, problems, conflicts: conflicts(), loaded: !!d.kv.get('loaded'), savedAt: d.kv.get('savedAt') }
  }

  /* ---------------- answers from the account ---------------- */
  function note(c: CollectionName, id: string, mine: Rec, fields: string[]) {
    if (!fields.length) return
    const key = keyOf(c, id), old = conflicts().find(x => x.key === key)
    d.kv.set('conflicts', [...conflicts().filter(x => x.key !== key), { key, collection: c, id, title: nameOf(mine), mine: old ? { ...old.mine, ...Object.fromEntries(fields.map(f => [f, mine[f]])) } as Rec : mine, fields: [...new Set([...(old?.fields ?? []), ...fields])], at: new Date(d.now()).toISOString() }])
    d.onNotice({ type: 'conflict', title: nameOf(mine) })
  }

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
    list.set(theirs.id, theirs); delete pending[k]
    later.push(() => d.onNotice({ type: 'kept', title: nameOf(theirs) }))
  }

  function reconcile(c: CollectionName, rows: Rec[]) {
    const later: (() => void)[] = []
    edit(c, (list, pending) => {
      const remote = new Set(rows.map(r => r.id))
      for (const r of rows) {
        const p = pending[keyOf(c, r.id)]
        if (!p) list.set(r.id, r)
        else if (p.kind === 'delete') { if (p.base?.updatedAt !== r.updatedAt) settleDelete(c, r, list, pending, later) }
        else if (p.kind === 'create') settle(c, r, p.sent ?? {}, list, pending, later)
        else if (p.base!.updatedAt !== r.updatedAt) settle(c, r, p.base!, list, pending, later)
      }
      for (const [k, p] of Object.entries(pending)) {
        const [pc, id] = split(k)
        if (pc !== c || remote.has(id)) continue
        if (p.kind === 'delete') delete pending[k]                                  // already gone
        else if (p.kind === 'update') { pending[k] = { kind: 'create' }; const t = nameOf(list.get(id)); later.push(() => d.onNotice({ type: 'restored', title: t })) }
      }
      for (const id of [...list.keys()]) if (!remote.has(id) && !pending[keyOf(c, id)]) list.delete(id)   // deleted on another device
    })
    later.forEach(f => f())
  }

  async function pull() {
    // Fetch everything before touching anything, so a half-finished download changes nothing.
    const lists = await Promise.all(COLLECTIONS.map(c => d.remote.list(c)))
    const [s, t] = await Promise.all([d.remote.loadSettings(), d.remote.loadTimer()])
    if (!alive) return
    COLLECTIONS.forEach((c, i) => reconcile(c, lists[i]))
    const dirty = d.kv.get<string[]>('settings:dirty') ?? [], mine = settings() as unknown as Record<string, unknown>
    const next = { ...s, ...Object.fromEntries(dirty.map(k => [k, mine[k]])) } as Settings
    if (!same(next, settings())) { d.kv.set('settings', next); d.onChange('settings') }
    if (!d.kv.get('timer:dirty') && !sameTimer(getTimer(), t)) { if (t) d.kv.set('timer', t); else d.kv.remove('timer'); d.onChange('timer') }
    d.kv.set('loaded', true)
    needPull = false
  }

  /* ---------------- sending ---------------- */
  const passing = (e: SyncError) => e.status === 0 || e.status >= 500 || [401, 403, 408, 425, 429].includes(e.status) || e.code === '23503'
  function refuse(c: CollectionName, id: string, e: SyncError) {
    const why = e.code === '23505' ? 'You already have one with that name.'
      : e.code === 'PGRST204' || e.code === '42703' ? 'The account needs an update before it can store this.'
      : e.code === '54000' ? 'Your account has reached its limit for these.'
      : e.code === '23514' ? "It's too long, or has a value the account can't store. Shorten or change it." : "The account didn't accept it. Try editing it."
    edit(c, (_, pending) => { const p = pending[keyOf(c, id)]; if (p) { p.problem = why; if (p.kind === 'create') p.sent = undefined } })   // (refused, so it never arrived)
  }
  const waiting = (c: CollectionName, kind: Pending['kind']) => Object.entries(pend()).filter(([k, p]) => split(k)[0] === c && p.kind === kind && !p.problem).map(([k]) => split(k)[1])

  async function create(c: CollectionName, ids: string[]): Promise<void> {
    // A record that may already have arrived is sent again exactly as it was then. Edits made since
    // follow as an update; otherwise a lost answer would make them look like "nothing changed".
    const notes = pend(), sending = ids.map(id => notes[keyOf(c, id)]?.sent ?? item(c, id)).filter(x => !!x)
    if (!sending.length) return
    edit(c, (_, pending) => { for (const r of sending) { const p = pending[keyOf(c, r.id)]; if (p) p.sent = r } })   // noted BEFORE sending
    let added: Rec[]
    try { added = await d.remote.insert(c, sending) } catch (x) {
      const e = x as SyncError
      if (c === 'subjects' && e.code === '23505' && sending.length === 1 && await adopt(sending[0])) return
      if (e.code === '23503' && sending.length === 1 && dropDeadLinks(c, sending[0].id)) return create(c, ids)
      if (passing(e) && !(e.code === '23503' && sending.length > 1)) throw e
      if (sending.length === 1) return refuse(c, sending[0].id, e)
      for (const id of ids) await create(c, [id])                                  // find the one that is refused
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
      if (p.kind === 'delete') settleDelete(c, r, list, pending, later); else settle(c, r, s, list, pending, later)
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
    const p = pend()[keyOf(c, id)], now = item(c, id)
    if (!p?.base || !now) return
    const fields = changedFields(p.base, now)
    let row: Rec | null
    try { row = await d.remote.update(c, id, p.base.updatedAt, Object.fromEntries(fields.map(f => [f, now[f]]))) } catch (x) {
      const e = x as SyncError
      if (e.code === '23503' && dropDeadLinks(c, id)) return update(c, id, again)
      if (passing(e)) throw e
      return refuse(c, id, e)
    }
    const from: Partial<Rec> = row ? now : p.base, theirs = row ?? await d.remote.get(c, id)
    if (!alive) return
    const later: (() => void)[] = []
    edit(c, (list, pending) => {
      const k = keyOf(c, id), cur = pending[k]
      if (!cur) return
      if (!theirs) { if (cur.kind === 'delete') delete pending[k]; else { pending[k] = { kind: 'create' }; later.push(() => d.onNotice({ type: 'restored', title: nameOf(list.get(id)) })) } }
      else if (cur.kind === 'delete') { if (row) pending[k] = { kind: 'delete', base: row }; else settleDelete(c, theirs, list, pending, later) }
      else settle(c, theirs, from, list, pending, later)
    })
    later.forEach(f => f())
    if (!row && pend()[keyOf(c, id)]?.kind === 'update' && again < 4) return update(c, id, again + 1)
  }

  async function drop(c: CollectionName, id: string, again = 0): Promise<void> {
    const k = keyOf(c, id), p = pend()[k]
    if (p?.kind !== 'delete') return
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
      else if (pending[k]) pending[k] = { kind: 'create' }                          // undone while we were deleting it
    })
    later.forEach(f => f())
    if (theirs && again < 4) return drop(c, id, again + 1)
  }

  async function sendSettings() {
    const dirty = d.kv.get<string[]>('settings:dirty') ?? []
    if (!dirty.length) return
    const sent = settings() as unknown as Record<string, unknown>
    await d.remote.saveSettings(Object.fromEntries(dirty.map(k => [k, sent[k]])) as Partial<Settings>)
    if (!alive) return
    const now = settings() as unknown as Record<string, unknown>
    const left = (d.kv.get<string[]>('settings:dirty') ?? []).filter(k => JSON.stringify(now[k]) !== JSON.stringify(sent[k]))
    if (left.length) d.kv.set('settings:dirty', left); else d.kv.remove('settings:dirty')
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
    if (!sameTimer(mine, theirs)) await d.remote.saveTimer(mine)
    if (!alive) return
    if (sameTimer(getTimer(), mine)) d.kv.remove('timer:dirty'); else d.kv.set('timer:dirty', { base: mine })
  }

  async function push() {
    for (let round = 0; round < 6 && alive; round++) {
      const before = JSON.stringify(pend())
      for (const c of COLLECTIONS) {
        const news = waiting(c, 'create')
        for (let i = 0; i < news.length && alive; i += BATCH) await create(c, news.slice(i, i + BATCH))
        for (const id of waiting(c, 'update')) if (alive) await update(c, id)
      }
      for (const c of DELETE_ORDER) for (const id of waiting(c, 'delete')) if (alive) await drop(c, id)
      if (!alive) return
      await sendSettings()
      await sendTimer()
      if (![...COLLECTIONS].some(c => waiting(c, 'create').length || waiting(c, 'update').length || waiting(c, 'delete').length) || JSON.stringify(pend()) === before) return
    }
  }

  /* ---------------- when to work ---------------- */
  const hasWork = () => needPull || !!d.kv.get<string[]>('settings:dirty')?.length || !!d.kv.get('timer:dirty') || Object.values(pend()).some(p => !p.problem)

  async function work() {
    if (!alive || !started || !hasWork()) return
    busy = true; d.onOverview()
    try {
      await d.exclusive(async () => { if (needPull) await pull(); if (alive) await push() })
      if (!alive) return
      offline = false; wait = FIRST_RETRY
      busy = false
      if (!overview().pending) d.kv.set('savedAt', new Date(d.now()).toISOString())
      if (hasWork()) schedule(1_000)
    } catch (e) {
      if (!alive) return
      if (typeof (e as SyncError).status !== 'number') console.error(e)
      offline = true
      schedule(wait * (0.75 + d.random() * 0.5))
      wait = Math.min(wait * 2, LONGEST_RETRY)
    } finally { busy = false }
    d.onOverview()
  }
  function schedule(ms: number) { d.cancel(timer); timer = d.later(() => { void flush() }, ms) }
  /** Do everything there is to do now. Never rejects. */
  function flush() { d.cancel(timer); running = running.then(work); return running }
  function changed() { d.onOverview(); if (started) schedule(offline ? Math.min(wait, 5_000) : 250) }

  return {
    list: items, item, put, remove, settings, setSettings, timer: getTimer, setTimer, overview, flush,
    start() { started = true; return flush() },
    /** Look for changes made elsewhere (coming back to the tab, or back online). */
    refresh() { needPull = true; wait = FIRST_RETRY; return flush() },
    /** Try refused changes again. */
    retry() { const p = pend(); for (const x of Object.values(p)) delete x.problem; d.kv.set('pending', p); needPull = true; return flush() },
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
