import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { PGlite } from 'pglite17'

/**
 * A throwaway Postgres 17 with the parts of Supabase the migrations rely on. Never touches a real project.
 * Normally an in-memory engine (PGlite, 17.5). With TEST_DATABASE_URL set to a local test server, every
 * test gets its own new database there instead, so real parallel connections can be tested too.
 */
const DIR = new URL('../../supabase/migrations/', import.meta.url)
export const migrations = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()
export const migration = (f: string) => readFileSync(new URL(f, DIR), 'utf8')
export const SERVER = process.env.TEST_DATABASE_URL

type Rows<T> = { rows: T[] }
export interface Session { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<Rows<T>>; exec(sql: string): Promise<unknown> }
export interface Db extends Session { transaction<T>(job: (tx: Session) => Promise<T>): Promise<T>; url?: string; close(): Promise<void> }

for (const t of [20, 1700]) pg.types.setTypeParser(t as 20, v => t === 20 ? Number(v) : v)
pg.types.setTypeParser(1082, v => v); pg.types.setTypeParser(1114, v => v)

async function onServer(): Promise<Db> {
  const url = new URL(SERVER!)
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error('TEST_DATABASE_URL must be a test server on this computer')
  const name = `margin_test_${randomUUID().replace(/-/g, '')}`, admin = new pg.Client(SERVER); await admin.connect(); await admin.query(`create database ${name}`); await admin.end()
  url.pathname = '/' + name
  const pool = new pg.Pool({ connectionString: url.href, max: 30 }); pool.on('error', () => {})
  const session = (c: { query(q: string, p?: unknown[]): Promise<{ rows: unknown[] }> }): Session => ({ query: async (q, p) => ({ rows: (await c.query(q, p)).rows as never[] }), exec: q => c.query(q) })
  const main = await pool.connect()   // one connection for plain statements, like a person in the SQL Editor
  return { ...session(main), url: url.href, async transaction(job) { const c = await pool.connect(); try { await c.query('begin'); const r = await job(session(c)); await c.query('commit'); return r } catch (e) { await c.query('rollback'); throw e } finally { c.release() } }, async close() { main.release(); await pool.end() } }
}

export async function database(upTo = migrations.length): Promise<Db> {
  const db = SERVER ? await onServer() : new PGlite() as unknown as Db
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    exception when duplicate_object or unique_violation then null; end $$;
    create schema auth;
    create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`)
  for (const f of migrations.slice(0, upTo)) await db.exec(migration(f))
  return db
}
export interface Claims { sub: string; amr?: { method: string; timestamp: number }[] }

/** Run one query the way the API does: as `anon` or `authenticated`, with the person's token. */
export async function as(db: Db, who: Claims | null | 'service_role', sql: string, params: unknown[] = []): Promise<{ rows: Record<string, unknown>[]; error?: { message: string; code: string } }> {
  try {
    return await db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [who && who !== 'service_role' ? JSON.stringify(who) : ''])
      await tx.exec(`set local role ${who === 'service_role' ? who : who ? 'authenticated' : 'anon'}`)
      return { rows: (await tx.query(sql, params)).rows }
    })
  } catch (e) { return { rows: [], error: { message: (e as Error).message, code: (e as { code?: string }).code ?? '' } } }
}
