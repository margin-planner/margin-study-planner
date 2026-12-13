import type { SupabaseClient } from '@supabase/supabase-js'
import type { CollectionName, Collections } from '../types'
import type { Repository } from './repository'
import { TABLES, fromRow, toRow } from './mappers'
import { isUuid, remapIds, stableUuid } from './ids'

/**
 * Repository backed by a Supabase table. Same contract as localRepository, so the
 * store, services and pages do not change. `user_id` is filled in by the database
 * (default auth.uid()) and Row Level Security limits every call to the user's own rows.
 */

/** Sample subjects whose name the user already has point at the existing subject instead. */
const subjectAliases = new Map<string, string>()

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export function supabaseRepository<K extends CollectionName>(client: SupabaseClient, userId: string, name: K): Repository<Collections[K]> {
  type T = Collections[K]
  const table = TABLES[name]
  const toApp = (row: Record<string, unknown>) => fromRow<T>(name, row)
  const toUuid = async (id: string) => subjectAliases.get(id) ?? (isUuid(id) ? id : stableUuid(userId, id))

  return {
    async list() {
      const rows = check(await client.from(table).select('*').order('created_at', { ascending: true })) ?? []
      return rows.map(toApp)
    },
    async create(draft) {
      const row = toRow(name, { ...draft, origin: draft.origin ?? 'user' })
      return toApp(check(await client.from(table).insert(row).select().single()))
    },
    async update(id, patch) {
      return toApp(check(await client.from(table).update(toRow(name, patch, { patch: true })).eq('id', id).select().single()))
    },
    async remove(id) {
      check(await client.from(table).delete().eq('id', id))
    },
    async restore(item) {
      return toApp(check(await client.from(table).upsert(toRow(name, item)).select().single()))
    },
    async removeWhere(pred) {
      const ids = (await this.list()).filter(pred).map(x => x.id)
      for (let i = 0; i < ids.length; i += 200) check(await client.from(table).delete().in('id', ids.slice(i, i + 200)))
      return ids.length
    },
    async seed(items) {
      let batch = items as T[]
      if (name === 'subjects') {
        // The database allows one subject per name; reuse an existing one rather than fail.
        const existing = check(await client.from('subjects').select('id,name')) as { id: string; name: string }[]
        const byName = new Map(existing.map(s => [s.name.trim().toLowerCase(), s.id]))
        const keep: T[] = []
        for (const s of batch as unknown as { id: string; name: string }[]) {
          const key = s.name.trim().toLowerCase()
          const found = byName.get(key)
          if (found) { subjectAliases.set(s.id, found); continue }
          byName.set(key, await toUuid(s.id))
          keep.push(s as unknown as T)
        }
        batch = keep
      }
      if (!batch.length) return
      const rows = (await remapIds(batch, toUuid)).map(item => toRow(name, item))
      for (let i = 0; i < rows.length; i += 200) {
        check(await client.from(table).upsert(rows.slice(i, i + 200), { onConflict: 'id', ignoreDuplicates: true }))
      }
    },
  }
}
