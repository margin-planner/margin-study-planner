// How the database behaves as Margin grows. Only for a local test server:
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:54317/postgres node tests/speed/database.mjs
import { database } from '../support/database.ts'
if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a local test server.')
const uid = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const db = await database(3), ms = async f => { const t = performance.now(); await f(); return performance.now() - t }
const asUser = (n, sql, p = []) => db.transaction(async tx => { await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid(n) })]); await tx.exec('set local role authenticated'); return tx.query(sql, p) })
const median = async (f, times = 15) => { const xs = []; for (let i = 0; i < times; i++) xs.push(await ms(f)); return xs.sort((a, b) => a - b)[times >> 1].toFixed(1) + ' ms' }
const STATE = (await import('node:fs')).readFileSync('supabase/migrations/0004_sync_and_rights.sql', 'utf8')
let people = 0
async function grow(to, each) {   // `each`: sessions per person; a third as many tasks
  await db.exec("set session_replication_role = replica")
  await db.query("insert into auth.users(id, email) select (lpad(i::text, 8, '0') || '-0000-4000-8000-000000000000')::uuid, i || '@x' from generate_series($1::int, $2::int) i", [people + 1, to])
  await db.query("insert into public.study_sessions(user_id, title, session_date, planned_minutes, status, updated_at) select (lpad(u::text, 8, '0') || '-0000-4000-8000-000000000000')::uuid, 'Focus', date '2026-01-01' + i % 300, 50, 'completed', now() - i * interval '1 hour' from generate_series($1::int, $2::int) u, generate_series(1, $3::int) i", [people + 1, to, each])
  await db.query("insert into public.tasks(user_id, title, notes, due_date, updated_at) select (lpad(u::text, 8, '0') || '-0000-4000-8000-000000000000')::uuid, 'Task ' || i, repeat('n', 60), date '2026-01-01' + i % 300, now() - i * interval '1 hour' from generate_series($1::int, $2::int) u, generate_series(1, $3::int / 3) i", [people + 1, to, each])
  for (const q of ['set session_replication_role = origin', 'vacuum analyze public.study_sessions', 'vacuum analyze public.tasks']) await db.exec(q)
  people = to
}
const table = []
let with4 = false
async function measure(label, who) {
  const q = "select * from public.study_sessions where updated_at >= now() - interval '2 minutes' order by id limit 1000"
  table.push({ situation: label, 'first page (1,000 rows)': await median(() => asUser(who, 'select * from public.study_sessions order by id limit 1000')), 'what changed (0 rows)': await median(() => asUser(who, q)), 'sync_state()': with4 ? await median(() => asUser(who, 'select public.sync_state()')) : 'n/a', 'save one edit': await median(() => asUser(who, "update public.tasks set notes = md5(random()::text) where id = (select id from public.tasks where user_id = auth.uid() limit 1) returning 1")), 'add one': await median(() => asUser(who, "insert into public.tasks(title) values ('n') returning 1")), 'delete one': await median(() => asUser(who, "delete from public.tasks where id = (select id from public.tasks where user_id = auth.uid() and title = 'n' limit 1) returning 1")) })
}
if (process.argv[2] === 'sizes') {
  await db.exec(STATE); with4 = true
  for (const [n, label] of [[10, '1,000'], [100, '10,000'], [1000, '100,000'], [4000, '400,000']]) { await grow(n, 75); await measure(`${label} records (${n} people)`, Math.ceil(n / 2)) }
} else {
  await grow(1000, 300); await measure('1,000 people, 400,000 records, WITHOUT 0004', 500)
  await db.exec(STATE); with4 = true; await db.exec('vacuum analyze'); await measure('the same, with 0004', 500)
  await grow(1001, 18000); await measure('  one heavy user: 18,000 sessions, 6,000 tasks', 1001)
  await grow(4000, 300); await measure('4,000 people, 1.6 million records', 2500)
}
console.table(table)
const plan = async (who, q) => (await asUser(who, `explain (analyze, buffers, costs off, timing off, summary off) ${q}`)).rows.map(r => r['QUERY PLAN']).filter(l => /Scan|Index Cond|Filter|Buffers/.test(l)).slice(0, 5).map(l => l.trim()).join(' | ')
console.log('\nchanged since:', await plan(2500, "select * from public.study_sessions where updated_at >= now() - interval '2 minutes' order by id limit 1000")); console.log('count + newest:', await plan(2500, 'select count(*), max(updated_at) from public.study_sessions where user_id = (select auth.uid())')); console.log('first page:', await plan(2500, 'select * from public.study_sessions order by id limit 1000'))
for (const n of [10, 30]) { const each = 60, t = await ms(() => Promise.all(Array.from({ length: n }, async (_, c) => { for (let i = 0; i < each; i++) await asUser(c * 17 + 1, i % 6 ? 'select public.sync_state()' : "insert into public.tasks(title) values ('load')") }))); console.log(`\n${n} connections at once, 5 looks to 1 save: ${Math.round(n * each / t * 1000)} requests a second, ${(t / each).toFixed(1)} ms each`) }
await db.close()
