/**
 * Low-level key/value persistence. This is the ONLY module that touches localStorage for planner data.
 * Guest data lives at the top level (margin:v1:tasks); each account has its own area
 * (margin:v1:acct:<user id>:tasks), so one person's data is never read as another's.
 */
export interface StorageDriver {
  get<T>(key: string): T | null
  set<T>(key: string, value: T): void
  remove(key: string): void
  keys(prefix: string): string[]
}

export const NAMESPACE = 'margin:v1:'
/** Values the browser refused to store (storage full or switched off). They win over older stored copies. */
const memory = new Map<string, string>()

interface Envelope<T> { v: 1; savedAt: string; data: T }

let storageProblem: () => void = () => {}
/** Called when something could only be kept in memory, so it would be lost on reload. */
export const onStorageProblem = (fn: () => void) => { storageProblem = fn }

export const localDriver: StorageDriver = {
  get<T>(key: string) {
    let raw = memory.get(NAMESPACE + key) ?? null
    if (raw === null) try { raw = localStorage.getItem(NAMESPACE + key) } catch { /* storage switched off */ }
    if (!raw) return null
    try { return (JSON.parse(raw) as Envelope<T>).data } catch { return null }
  },
  set<T>(key: string, value: T) {
    const raw = JSON.stringify({ v: 1, savedAt: new Date().toISOString(), data: value } satisfies Envelope<T>)
    try { localStorage.setItem(NAMESPACE + key, raw); memory.delete(NAMESPACE + key) }
    catch { memory.set(NAMESPACE + key, raw); storageProblem() }
  },
  remove(key: string) {
    try { localStorage.removeItem(NAMESPACE + key) } catch { /* ignore */ }
    memory.delete(NAMESPACE + key)
  },
  keys(prefix: string) {
    const out = new Set<string>(), full = NAMESPACE + prefix
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(full)) out.add(k.slice(NAMESPACE.length)) } } catch { /* ignore */ }
    memory.forEach((_, k) => { if (k.startsWith(full)) out.add(k.slice(NAMESPACE.length)) })
    return [...out]
  },
}

export const driver: StorageDriver = localDriver

/**
 * One account's private area. A browser holds about 14,000 records per site, an account may have more.
 * So when space runs out, lists that can be downloaded again give theirs up first, and notes about work
 * that still has to be sent are always written to disk.
 */
export function accountStorage(userId: string, lists: readonly string[]) {
  const NOTES = 'pending', noteKey = (id: string) => full(`${NOTES}/${id}`)
  /** What the notes looked like when a set of them was read, to write only what was changed in it since. */
  const seen = new WeakMap<object, Map<string, string>>()
  const raw = (k: string) => { const m = memory.get(k); if (m !== undefined) return m; try { return localStorage.getItem(k) } catch { return null } }
  /**
   * Every note about unsent work has an entry of its own. Tabs write at the same moment (one sends while
   * the person types in the other), and with one shared entry the later one would wipe out the other's.
   */
  function readNotes() {
    const was = new Map<string, string>(), prefix = `${accountArea(userId)}${NOTES}/`
    for (const k of localDriver.keys(prefix)) { const r = raw(NAMESPACE + k); if (r) was.set(k.slice(prefix.length), r) }
    let notes: Record<string, unknown> = {}
    try { notes = JSON.parse(`{${[...was].map(([id, r]) => `${JSON.stringify(id)}:${r}`).join()}}`) }   // (all at once: much faster for thousands)
    catch { for (const [id, r] of was) try { notes[id] = JSON.parse(r) } catch { was.delete(id) } }           // one unreadable entry must not hide the others
    seen.set(notes, was)
    return was.size ? notes : null
  }
  /** `gently`: leave alone what another tab changed after we read it (it is simply looked at again next time). */
  function writeNotes(notes: object, gently: boolean) {
    const was = seen.get(notes) ?? new Map<string, string>(), now = new Map<string, string>()
    for (const [id, v] of Object.entries(notes)) {
      const r = JSON.stringify(v), old = was.get(id); now.set(id, r)
      if (r !== old && !(gently && (raw(noteKey(id)) ?? undefined) !== old)) keep(noteKey(id), r)
    }
    for (const [id, old] of was) if (!now.has(id) && raw(noteKey(id)) === old) { try { localStorage.removeItem(noteKey(id)) } catch { /* ignore */ } memory.delete(noteKey(id)) }
    seen.set(notes, now)
  }
  const full = (k: string) => NAMESPACE + accountArea(userId) + k
  const write = (key: string, raw: string) => { try { localStorage.setItem(key, raw); memory.delete(key); return true } catch { return false } }
  /** Always to disk: lists that can be downloaded again make room if needed. */
  function keep(key: string, text: string) {
    if (write(key, text)) return
    memory.set(key, text)
    const size = (l: string) => { try { return localStorage.getItem(full(l))?.length ?? 0 } catch { return 0 } }
    for (const l of [...lists].sort((a, b) => size(b) - size(a))) {
      if (!size(l)) break
      memory.set(full(l), localStorage.getItem(full(l))!); localStorage.removeItem(full(l))
      if (write(key, text)) return
    }
    storageProblem()
  }
  /** Reading the same text again gives the same result: lists are only ever replaced, never changed in place. */
  const read = new Map<string, { raw: string; value: unknown }>()
  return {
    get<T>(k: string): T | null {
      if (k === NOTES) return readNotes() as T | null
      let raw = memory.get(full(k)) ?? null
      if (raw === null) try { raw = localStorage.getItem(full(k)) } catch { /* storage switched off */ }
      if (!raw) { read.delete(k); return null }
      const known = read.get(k)
      if (known?.raw === raw) return known.value as T
      try { const value = (JSON.parse(raw) as Envelope<T>).data; if (lists.includes(k)) read.set(k, { raw, value }); return value } catch { return null }
    },
    set<T>(k: string, value: T, gently = false) {
      if (k === NOTES) return writeNotes(value as object, gently)
      const raw = JSON.stringify({ v: 1, savedAt: new Date().toISOString(), data: value } satisfies Envelope<T>)
      if (!lists.includes(k)) return keep(full(k), raw)
      if (!write(full(k), raw)) {
        memory.set(full(k), raw)
        // Better no copy than an old one that looks current. It is downloaded again on the next visit.
        try { localStorage.removeItem(full(k)) } catch { /* ignore */ }
      }
    },
    remove(k: string) { try { localStorage.removeItem(full(k)) } catch { /* ignore */ } memory.delete(full(k)) },
  }
}
export const accountArea = (userId: string) => `acct:${userId}:`
/** Remove everything one account kept in this browser. */
export function clearAccountArea(userId: string, d: StorageDriver = driver) { for (const k of d.keys(accountArea(userId))) d.remove(k) }
