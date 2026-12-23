import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { SERVER, as, database, type Db } from '../support/database'
// @ts-expect-error plain JavaScript, so it runs without a build
import { collect, open, restore, seal } from '../../scripts/backup.mjs'

const PASS = 'correct horse battery staple', people = [1, 2, 3].map(n => ({ sub: `${n}1111111-0000-4000-8000-000000000000` }))
/** Like Supabase's own tables: secrets that must not be copied, and a computed column. */
const supabaseLike = async (d: Db) => { await d.exec("alter table auth.users add column encrypted_password varchar, add column confirmation_token varchar, add column raw_app_meta_data jsonb, add column email_confirmed_at timestamptz, add column confirmed_at timestamptz generated always as (email_confirmed_at) stored; create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, provider text, identity_data jsonb)"); return d }
let db: Db, dir: string
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'margin-backup-')); db = await supabaseLike(await database())
  for (const p of people) {
    await db.query("insert into auth.users(id, email, encrypted_password, confirmation_token, raw_app_meta_data, email_confirmed_at) values ($1, $2, 'SECRET-HASH', 'SECRET-TOKEN', '{\"provider\":\"email\"}', now())", [p.sub, `${p.sub[0]}@example.test`]); await db.query("insert into auth.identities(user_id, provider, identity_data) values ($1, 'email', '{\"a\": 1}')", [p.sub])
    await as(db, p, "update public.profiles set display_name = 'Zoë “Z” \\ 日本 🙂'"); await as(db, p, "insert into public.subjects(name, color, importance) values ('Maths', '#112233', 3)")
    await as(db, p, "insert into public.tasks(title, notes, subject_id, due_date, due_time, repeat, estimate_minutes) select 'T' || i, E'line\\n\"quote\" \\\\ ' || i, (select id from public.subjects), date '2026-12-01' + i % 30, '23:59', case when i % 9 = 0 then 'week:2:1,3' end, 30 from generate_series(1, 2100) i")
    await as(db, p, "insert into public.goals(title, target, progress, period_start, history) values ('g', 12.50, 0.25, '2026-12-21', '[{\"start\":\"2026-12-20\",\"progress\":3,\"target\":12.5}]')"); await as(db, p, "insert into public.study_sessions(title, session_date, planned_minutes) values ('s', '2026-12-21', 50)"); await as(db, p, 'insert into public.active_timers(session_id) select id from public.study_sessions')
  }
})
afterAll(async () => { rmSync(dir, { recursive: true, force: true }); if (SERVER) await db.close() })

it('a restore into an empty database is identical, down to every time stamp, and people can go on working', async () => {
  const backup = await collect(db), file = await seal(backup, PASS), fresh = await supabaseLike(await database())
  expect(backup.manifest.tables['public.tasks'].rows).toBe(6300); expect(file.includes('example.test')).toBe(false); expect(JSON.stringify(backup)).not.toMatch(/SECRET/)
  await restore(fresh, await open(file, PASS)); expect((await collect(fresh)).manifest.tables).toEqual(backup.manifest.tables)
  expect((await fresh.query('select confirmation_token t from auth.users')).rows).toEqual([{ t: '' }, { t: '' }, { t: '' }])
  expect((await as(fresh, people[0], 'select count(*)::int n from public.tasks')).rows).toEqual([{ n: 2100 }])
  const r = (await as(fresh, people[0], "update public.tasks set notes = 'after' where title = 'T1' returning updated_at > now() - interval '1 minute' ok")).rows; expect(r).toEqual([{ ok: true }]); expect((await as(fresh, people[1], "select 1 from public.tasks where notes = 'after'")).rows).toEqual([])
  if (SERVER) await fresh.close()
})
it('refuses a wrong passphrase, a damaged file, a weak passphrase and a target that is in use', async () => {
  const backup = await collect(db), file = await seal(backup, PASS); await expect(open(file, 'wrong wrong wrong wrong')).rejects.toThrow(/passphrase is wrong/)
  for (const at of [10, 40, 60, file.length - 1]) { const bad = Buffer.from(file); bad[at] ^= 1; await expect(open(bad, PASS)).rejects.toThrow() }
  for (const cut of [0, 20, 51, 60, file.length >> 1, file.length - 1]) await expect(open(file.subarray(0, cut), PASS), `cut at ${cut}`).rejects.toThrow(/cut off/)
  await expect(seal(backup, 'short')).rejects.toThrow(/16/); await expect(open(Buffer.from('nonsense'), PASS)).rejects.toThrow(/not a Margin backup/); await expect(restore(db, backup)).rejects.toThrow(/not empty/); expect((await db.query<{ n: number }>('select count(*)::int n from public.tasks')).rows[0].n).toBe(6300)
})
it('a restore that goes wrong half-way leaves the target empty', async () => {
  const backup = await collect(db), fresh = await supabaseLike(await database()); backup.manifest.tables['public.goals'].sha256 = 'x'; await expect(restore(fresh, backup)).rejects.toThrow(/not identical/)
  expect((await fresh.query<{ n: number }>('select (select count(*)::int from auth.users) + (select count(*)::int from public.tasks) n')).rows[0].n).toBe(0); if (SERVER) await fresh.close()
})
it.runIf(SERVER)('the command line: create, verify, practice restore, and a snapshot that stays consistent while people save', async () => {
  const run = (...a: string[]) => promisify(execFile)(process.execPath, ['scripts/backup.mjs', ...a], { env: { ...process.env, BACKUP_DATABASE_URL: db.url, BACKUP_PASSPHRASE: PASS } })
  let busy = true; const writer = (async () => { while (busy) await as(db, people[0], "with s as (insert into public.subjects(name, color) values ('w' || gen_random_uuid(), '#112233') returning id) select 1 from s") })()
  expect((await run('create', dir)).stdout).toContain('3 accounts'); busy = false; await writer
  const f = join(dir, readdirSync(dir).find(x => x.endsWith('.backup'))!), b = await open(readFileSync(f), PASS), ids = new Set(b.data['public.subjects'].map((l: string) => JSON.parse(l).id)); for (const l of b.data['public.tasks']) { const s = JSON.parse(l).subject_id; expect(!s || ids.has(s)).toBe(true) }
  expect((await run('status', dir)).stdout).toContain('intact'); expect((await run('drill', f)).stdout).toContain('Every table is identical'); writeFileSync(f, readFileSync(f).subarray(0, 5000)); await expect(run('verify', f)).rejects.toThrow(/damaged/)
})
it.runIf(SERVER)('the connection dies during a backup and during a restore: no half file gets a name, no half restore stays, and the next try works', async () => {
  const cut = async (d: Db, sql: string) => { for (let i = 0; i < 400; i++) { const n = (await d.query<{ n: number }>(`select count(pg_terminate_backend(pid))::int n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and query like $1`, [sql])).rows[0].n; if (n) return true; await new Promise(z => setTimeout(z, 5)) } return false }
  const folder = mkdtempSync(join(dir, 'cut-')), go = (args: string[], env: object) => promisify(execFile)(process.execPath, ['scripts/backup.mjs', ...args], { env: { ...process.env, BACKUP_PASSPHRASE: PASS, ...env } }).then(r => r.stdout, e => `FAILED ${(e as { stderr: string }).stderr}`)
  const [one, was] = await Promise.all([go(['create', folder], { BACKUP_DATABASE_URL: db.url }), cut(db, 'fetch % from backup_rows')]); expect(was).toBe(true); expect(one).toContain('FAILED'); expect(readdirSync(folder).filter(f => f.endsWith('.backup'))).toEqual([])
  expect(await go(['create', folder], { BACKUP_DATABASE_URL: db.url })).toContain('Saved and checked'); const f = join(folder, readdirSync(folder).find(x => x.endsWith('.backup'))!)
  const fresh = await supabaseLike(await database()), [two, hit] = await Promise.all([go(['restore', f], { RESTORE_DATABASE_URL: fresh.url }), cut(fresh, 'insert into public.tasks%')]); expect(hit).toBe(true); expect(two).toContain('FAILED')
  expect((await fresh.query<{ n: number }>('select (select count(*) from auth.users)::int + (select count(*) from public.tasks)::int n')).rows[0].n).toBe(0); expect((await fresh.query("select 1 from pg_trigger where not tgisinternal and tgenabled <> 'O'")).rows).toEqual([])   // the triggers are on again
  expect(await go(['restore', f], { RESTORE_DATABASE_URL: fresh.url })).toContain('Every table is identical'); expect(await go(['restore', f], { RESTORE_DATABASE_URL: fresh.url })).toContain('not empty'); await fresh.close()
}, 60_000)
it('owners stay owners: after a restore each person still has exactly their own records', async () => {
  const fresh = await supabaseLike(await database()); await restore(fresh, await collect(db))
  for (const p of people) for (const t of ['subjects', 'tasks', 'goals', 'study_sessions', 'active_timers']) { const a = await as(db, p, `select md5(string_agg(x::text, ',' order by x::text)) h from public.${t} x`), b = await as(fresh, p, `select md5(string_agg(x::text, ',' order by x::text)) h from public.${t} x`); expect(b.rows, t).toEqual(a.rows); expect(b.rows[0].h).toBeTruthy() }
  await expect(restore(fresh, await collect(db))).rejects.toThrow(/not empty/); if (SERVER) await fresh.close()   // a second time can't double anything
})
it('mistakes are explained without showing the password', async () => {
  const run = async (a: string[], env: object) => { try { await promisify(execFile)(process.execPath, ['scripts/backup.mjs', ...a], { env: { ...process.env, BACKUP_PASSPHRASE: PASS, BACKUP_DATABASE_URL: '', BACKUP_CA_FILE: '', ...env } }); return 'worked' } catch (e) { return (e as { stderr: string }).stderr } }
  const [none, cert, off, empty, half] = await Promise.all([run(['create', dir], {}), run(['create', dir], { BACKUP_DATABASE_URL: 'postgresql://u:hunter2@db.example.test:5432/x' }), run(['create', dir], { BACKUP_DATABASE_URL: 'postgresql://u:hunter2@127.0.0.1:1/x' }), run(['status', join(dir, 'nowhere')], {}), run(['verify', 'x.backup.part'], {})])
  expect(none).toContain('BACKUP_DATABASE_URL is not set'); expect(cert).toContain('BACKUP_CA_FILE is not set'); expect(off).toContain("can't be reached"); expect(empty).toContain('not protected'); expect(half).toContain('interrupted'); expect(none + cert + off).not.toContain('hunter2')
})
it.runIf(SERVER)('a large backup: 300,000 records', async () => {
  const d = await supabaseLike(await database()); await d.query("insert into auth.users(id, email) select gen_random_uuid(), i || '@x' from generate_series(1, 100) i"); await d.exec('alter table public.study_sessions disable trigger user'); await d.query("insert into public.study_sessions(user_id, title, session_date, planned_minutes, notes) select u.id, 'Focus', '2026-01-01', 50, md5(i::text) from auth.users u, generate_series(1, 3000) i")
  let t = Date.now(); const file = await seal(await collect(d), PASS), made = Date.now() - t, fresh = await supabaseLike(await database()); t = Date.now(); await restore(fresh, await open(file, PASS)); console.info(`300,000 records: backup ${made} ms, ${(file.length / 1e6).toFixed(1)} MB, checked restore ${Date.now() - t} ms, memory ${Math.round(process.memoryUsage().rss / 1e6)} MB`)
  expect((await fresh.query<{ n: number }>('select count(*)::int n from public.study_sessions')).rows[0].n).toBe(300_000); await d.close(); await fresh.close()
}, 120_000)
