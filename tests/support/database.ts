import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

/** A throwaway Postgres in memory with the parts of Supabase the migrations rely on. Never touches a real project. */
const DIR = new URL('../../supabase/migrations/', import.meta.url)
export const migrations = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()

export async function database(upTo = migrations.length) {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb default '{}');
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated; grant execute on all functions in schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`)
  for (const f of migrations.slice(0, upTo)) await db.exec(readFileSync(new URL(f, DIR), 'utf8'))
  return db
}
export interface Claims { sub: string; amr?: { method: string; timestamp: number }[] }

/** Run one query the way the API does: as `anon` or `authenticated`, with the person's token. */
export async function as(db: PGlite, who: Claims | null, sql: string, params: unknown[] = []): Promise<{ rows: Record<string, unknown>[]; error?: { message: string; code: string } }> {
  try {
    return await db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [who ? JSON.stringify(who) : ''])
      await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
      return { rows: (await tx.query<Record<string, unknown>>(sql, params)).rows }
    })
  } catch (e) { return { rows: [], error: { message: (e as Error).message, code: (e as { code?: string }).code ?? '' } } }
}
