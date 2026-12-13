/**
 * Low-level key/value persistence. This is the ONLY module that touches localStorage.
 * Swap `driver` for another implementation (IndexedDB, remote API, …) without changing callers.
 */
export interface StorageDriver {
  get<T>(key: string): T | null
  set<T>(key: string, value: T): void
  remove(key: string): void
  keys(prefix: string): string[]
}

const NAMESPACE = 'margin:v1:'
const memory = new Map<string, string>()

interface Envelope<T> { v: 1; savedAt: string; data: T }

/** localStorage with an in-memory fallback (private mode, storage disabled, quota errors). */
export const localDriver: StorageDriver = {
  get<T>(key: string) {
    let raw: string | null | undefined
    try { raw = localStorage.getItem(NAMESPACE + key) } catch { raw = memory.get(NAMESPACE + key) }
    if (!raw) return null
    try { return (JSON.parse(raw) as Envelope<T>).data } catch { return null }
  },
  set<T>(key: string, value: T) {
    const raw = JSON.stringify({ v: 1, savedAt: new Date().toISOString(), data: value } satisfies Envelope<T>)
    try { localStorage.setItem(NAMESPACE + key, raw) } catch { memory.set(NAMESPACE + key, raw) }
  },
  remove(key: string) {
    try { localStorage.removeItem(NAMESPACE + key) } catch { /* ignore */ }
    memory.delete(NAMESPACE + key)
  },
  keys(prefix: string) {
    const out = new Set<string>()
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(NAMESPACE + prefix)) out.add(k.slice(NAMESPACE.length)) } } catch { /* ignore */ }
    memory.forEach((_, k) => { if (k.startsWith(NAMESPACE + prefix)) out.add(k.slice(NAMESPACE.length)) })
    return [...out]
  },
}

export let driver: StorageDriver = localDriver
/** Replace the persistence driver (e.g. in tests or when a backend arrives). */
export const setDriver = (d: StorageDriver) => { driver = d }
