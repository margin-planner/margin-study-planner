/**
 * The database needs UUIDs, but sample data uses short ids such as "s-bio".
 * `stableUuid(owner, oldId)` always gives the same UUID for the same owner and old id, so links
 * between records stay intact and adding the same thing twice never creates duplicates.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (id: string) => UUID_RE.test(id)
export const newId = (): string => crypto.randomUUID?.() ?? format(crypto.getRandomValues(new Uint8Array(16)), 4)

function format(b: Uint8Array, version: number) {
  b[6] = (b[6] & 0x0f) | (version << 4)
  b[8] = (b[8] & 0x3f) | 0x80   // RFC 4122 variant
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}
export async function stableUuid(owner: string, id: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${owner}:${id}`))
  return format(new Uint8Array(digest).slice(0, 16), 5)
}
