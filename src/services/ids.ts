/**
 * The database needs UUIDs, but sample data uses short ids such as "s-bio".
 * `stableUuid(userId, oldId)` turns any id into a UUID that is always the same for the
 * same user and old id, so links between records (subjectId, sessionId) stay intact
 * and re-adding sample data never creates duplicates.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (id: string) => UUID_RE.test(id)

export async function stableUuid(namespace: string, id: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${namespace}:${id}`))
  const b = new Uint8Array(digest).slice(0, 16)
  b[6] = (b[6] & 0x0f) | 0x50   // version 5 (name-based)
  b[8] = (b[8] & 0x3f) | 0x80   // RFC 4122 variant
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const REF_FIELDS = ['id', 'subjectId', 'sessionId'] as const

/** Copy records with every id / link passed through `map`. */
export async function remapIds<T extends object>(items: T[], map: (id: string) => Promise<string>): Promise<T[]> {
  return Promise.all(items.map(async item => {
    const copy = { ...item } as Record<string, unknown>
    for (const f of REF_FIELDS) if (typeof copy[f] === 'string' && copy[f]) copy[f] = await map(copy[f] as string)
    return copy as T
  }))
}
