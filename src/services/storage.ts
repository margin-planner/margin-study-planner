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

/** A private area inside the driver. */
export function scoped(prefix: string, d: StorageDriver = driver): StorageDriver {
  return {
    get: k => d.get(prefix + k), set: (k, v) => d.set(prefix + k, v), remove: k => d.remove(prefix + k),
    keys: p => d.keys(prefix + p).map(k => k.slice(prefix.length)),
  }
}
export const accountArea = (userId: string) => `acct:${userId}:`
/** Remove everything one account kept in this browser. */
export function clearAccountArea(userId: string, d: StorageDriver = driver) { for (const k of d.keys(accountArea(userId))) d.remove(k) }
