import { readFileSync } from 'node:fs'
import { afterEach, expect, it } from 'vitest'
import pg from 'pg'
import { SERVER, as, database, migrations, type Db } from '../support/database'

/** A rehearsal of applying 0002 and 0003 to a project that people already use, and of the ways back. */
const file = (f: string) => readFileSync(new URL(`../../supabase/${f}`, import.meta.url), 'utf8')
const people = [1, 2, 3].map(n => ({ sub: `${n}0000000-0000-4000-8000-000000000000`, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }] }))
const TABLES = ['profiles', 'user_settings', 'subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals', 'active_timers']


const opened: Db[] = []
afterEach(async () => { if (SERVER) for (const d of opened) await d.close(); opened.length = 0 })
async function used() {
  const d = await database(1); opened.push(d)
  for (const p of people) {
    await d.query("insert into auth.users(id, email) values ($1, $2)", [p.sub, `${p.sub[0]}@example.test`])
    await as(d, p, "insert into public.subjects(name, code, color, weekly_target_minutes) select 'Subject ' || i, 'C' || i, '#3445e8', 300 from generate_series(1, 6) i")
    await as(d, p, "insert into public.tasks(title, notes, subject_id, priority, category, due_date, due_time, completed, completed_at, origin) select 'Tâche ' || i, case when i % 3 = 0 then 'notes, “quoted” 🙂' end, (select id from public.subjects order by name limit 1), 'high', 'exam-prep', date '2026-12-01' + i, '09:30', i % 2 = 0, case when i % 2 = 0 then now() end, 'sample' from generate_series(1, 400) i")
    await as(d, p, "insert into public.timetable_slots(title, weekday, start_time, end_time) select 's', i % 7, '09:00', '10:00' from generate_series(1, 15) i")
    await as(d, p, "insert into public.calendar_events(title, event_date, all_day, start_time, end_time) select 'e', date '2026-12-01' + i, i % 2 = 0, case when i % 2 = 1 then time '10:00' end, case when i % 2 = 1 then time '11:00' end from generate_series(1, 50) i")
    await as(d, p, "insert into public.study_sessions(title, session_date, planned_minutes, actual_seconds, status) select 'f', date '2025-01-01' + i, 50, 3000, 'completed' from generate_series(1, 1500) i")
    await as(d, p, "insert into public.goals(title, period, target, progress, unit) values ('g', 'daily', 12.5, 2.25, 'pages')")
    await as(d, p, 'insert into public.active_timers(session_id) values ((select id from public.study_sessions limit 1))')
  }
  return d
}
/** Every row of every table, only the columns that existed before. */
const contents = async (d: Db) => Object.fromEntries(await Promise.all(TABLES.map(async t => [t, (await d.query<{ h: string }>(`select md5(string_agg((to_jsonb(x) - '{importance,estimate_minutes,repeat,repeat_until,series_id,period_start,history}'::text[])::text, '|' order by to_jsonb(x)::text)) h from public.${t} x`)).rows[0].h])))
const report = async (d: Db) => JSON.parse((await d.query<{ report: string }>(file('checks/inspect.sql'))).rows[0].report)

/** The right number of policies, but one lets in everybody who is signed in. */
const loosen = "do $$ declare p text; begin select policyname into p from pg_policies where tablename = 'goals' and cmd = 'SELECT'; execute format('alter policy %I on public.goals using (auth.uid() is not null)', p); end $$"
/** One damaged version of every rule, on every table: too wide, turned round, or with its condition missing. */
it('both checks notice every damaged access rule, on every table and for every kind of request', async () => {
  const old = await database(1), now = await database(); let tried = 0
  for (const [d, check] of [[old, 'before_migrations'], [now, 'after_migrations']] as const) {
    const third = async () => (await d.query<{ n: number; result: string }>(file(`checks/${check}.sql`))).rows.find(r => r.n === 3)!.result; expect(await third()).toBe('ok')
    const rules = (await d.query<{ t: string; name: string; cmd: string }>("select tablename t, policyname name, cmd from pg_policies where schemaname = 'public'")).rows; expect(rules).toHaveLength(32)
    for (const { t, name, cmd } of rules) {
      const own = t === 'profiles' ? 'id' : 'user_id', sides = cmd === 'INSERT' ? ['with check'] : cmd === 'UPDATE' ? ['using', 'with check'] : ['using'], new_ = `drop policy "${name}" on public.${t}; create policy "${name}" on public.${t} for ${cmd} to authenticated`
      for (const harm of [...sides.flatMap(s => ['true', 'auth.uid() is not null', `${own} <> auth.uid()`, `${own} = auth.uid() or true`].map(r => `alter policy "${name}" on public.${t} ${s} (${r})`)), new_, ...(cmd === 'UPDATE' ? [`${new_} using (${own} = (select auth.uid()))`] : [])]) { await d.exec('begin'); await d.exec(harm); expect(await third(), harm).toBe('NOT OK'); await d.exec('rollback'); tried++ }
    }
  }
  expect(tried).toBeGreaterThan(350)
})

const verdict = async (d: Db) => (await d.query<{ what: string; result: string }>(file('checks/after_migrations.sql'))).rows

it('the check to run after the migrations is all "ok" then, and notices what is missing or was changed', async () => {
  const d = await used(), bad = async () => (await verdict(d)).filter(r => r.result !== 'ok').map(r => r.what)
  expect((await bad()).length).toBeGreaterThan(5)
  for (const f of migrations.slice(1)) await d.exec(file(`migrations/${f}`))
  expect(await verdict(d)).toHaveLength(15); expect(await bad()).toEqual([])
  for (const [harm, what] of [
    ['alter table public.tasks disable row level security', /Row Level Security/], ['create policy extra on public.goals for select to anon using (true)', /32 policies/], ['grant select on public.goals to anon', /Visitors/],
    ['grant select on public.goals to service_role', /secret server key/], ['alter table public.goals disable trigger user', /version guard/], ['grant execute on function public.sync_state() to anon', /signed-in people only/], ['drop index public.tasks_sync_idx', /indexes/],
    [loosen, /exactly "only the owner/], ['revoke insert on public.goals from authenticated', /can use the planner tables/], ['grant update (user_id) on public.user_settings to authenticated', /not who owns them/], ['grant truncate on public.goals to authenticated', /empty a table/], ['drop trigger tasks_limit on public.tasks', /their switched-on cap/],
    ["create or replace function public.limit_rows() returns trigger language plpgsql as $$ begin return null; end $$", /waits for other devices/], ['alter table public.goals drop column history', /new columns/], ['delete from public.user_settings where user_id = (select user_id from public.user_settings limit 1)', /profile and settings/],
  ] as const) { await d.exec('begin'); await d.exec(harm); expect((await bad()).some(w => what.test(w)), harm).toBe(true); await d.exec('rollback') }
  expect(await bad()).toEqual([])
})

it('the check to run before the migrations is all "ok" on a database like the live one, and stops what would go wrong', async () => {
  const d = await used(), bad = async () => (await d.query<{ what: string; result: string }>(file('checks/before_migrations.sql'))).rows.filter(r => r.result !== 'ok').map(r => r.what)
  expect((await d.query(file('checks/before_migrations.sql'))).rows).toHaveLength(11); expect(await bad()).toEqual([])
  for (const [harm, what] of [['alter table public.goals disable row level security', /nine tables/], ['drop policy if exists "none" on public.goals; do $$ declare p text; begin select policyname into p from pg_policies where tablename = \'goals\' limit 1; execute format(\'drop policy %I on public.goals\', p); end $$', /32 policies/],
    ["update public.tasks set title = repeat('x', 201) where id = (select id from public.tasks limit 1)", /size limits/], ['drop trigger goals_updated_at on public.goals', /nine triggers/], ['delete from public.user_settings where user_id = (select user_id from public.user_settings limit 1)', /profile and settings/],
    [loosen, /32 policies/], ["insert into public.subjects(user_id, name, color) select (select user_id from public.subjects limit 1), 'extra ' || i, '#112233' from generate_series(1, 201) i", /new caps/]] as const) { await d.exec('begin'); await d.exec(harm); expect((await bad()).some(w => what.test(w)), harm).toBe(true); await d.exec('rollback') }
  await d.exec(file('migrations/0002_limits_and_features.sql')); expect(await bad()).toEqual(['0002 has not been run yet']); await d.exec(file('migrations/0003_delete_account.sql')); await d.exec(file('migrations/0004_sync_and_rights.sql')); expect((await bad()).length).toBeGreaterThanOrEqual(4)
})

it('applying the new migrations changes no existing value, and the checks before and after agree', async () => {
  const d = await used(), rows = await contents(d), before = await report(d)
  expect(Object.values(before.over_new_limits)).toEqual([0, 0, 0, 0, 0, 0])
  for (const f of migrations.slice(1)) await d.exec(file(`migrations/${f}`))
  const after = await report(d)
  expect(await contents(d)).toEqual(rows); expect(after.rows).toEqual(before.rows); expect(after.policies).toEqual(before.policies); expect(after.tables).toEqual(before.tables)
  expect(after.functions.delete_my_account).toMatchObject({ definer: true, anon_can_run: false, authenticated_can_run: true }); expect(after.functions.limit_rows.anon_can_run).toBe(false)
  // (profiles and user_settings: single columns may be updated, which this list doesn't show; see security.test.ts)
  for (const t of TABLES) expect(after.grants[t], t).toEqual({ anon: null, service_role: null, authenticated: ['profiles', 'user_settings'].includes(t) ? 'SELECT' : 'SELECT,INSERT,UPDATE,DELETE' })
  // The limits can also be confirmed for the old rows, which proves none of them is over.
  for (const [t, c] of [['subjects', 'subjects_sizes'], ['tasks', 'tasks_sizes'], ['timetable_slots', 'timetable_slots_sizes'], ['calendar_events', 'calendar_events_sizes'], ['calendar_events', 'calendar_events_times'], ['study_sessions', 'study_sessions_sizes'], ['goals', 'goals_sizes']]) await d.exec(`alter table public.${t} validate constraint ${c}`)
})

it('a migration that fails half-way leaves nothing behind, and running one twice does no harm', async () => {
  const d = await used(), rows = await contents(d), before = await report(d), sql = file('migrations/0002_limits_and_features.sql')
  await expect(d.exec(sql.replace('commit;', 'select 1 / 0; commit;'))).rejects.toThrow(); await d.exec('rollback'); expect(await report(d)).toEqual(before)
  await d.exec(sql); await expect(d.exec(sql)).rejects.toThrow(/already exists/); await d.exec('rollback'); expect(await contents(d)).toEqual(rows)
})

it('the safe way back keeps everything people made with 2.0; the full way back is what loses it', async () => {
  const d = await used(); for (const f of migrations.slice(1)) await d.exec(file(`migrations/${f}`))
  await as(d, people[0], "insert into public.tasks(title, repeat, series_id, estimate_minutes) values ('made with 2.0', 'day:1', gen_random_uuid(), 30)")
  await d.exec(file('rollback/0004_safe.sql')); await d.exec(file('rollback/0002_0003_safe.sql'))
  expect((await as(d, people[0], "select repeat, estimate_minutes from public.tasks where title = 'made with 2.0'")).rows).toEqual([{ repeat: 'day:1', estimate_minutes: 30 }])
  expect((await as(d, people[0], "insert into public.tasks(title) values (repeat('x', 500))")).error).toBeUndefined(); expect((await as(d, people[0], 'select public.delete_my_account()')).error?.code).toBe('42883')
  // Security is not rolled back.
  expect((await as(d, people[1], "select * from public.tasks where title = 'made with 2.0'")).rows).toEqual([]); expect((await as(d, people[0], 'truncate public.tasks')).error?.code).toBe('42501')
})

it('running 0004 too early by mistake loses nothing and can be completed', async () => {
  const d = await used(), before = await report(d); await d.exec(file('migrations/0004_sync_and_rights.sql'))
  // 0004 before 0002 would leave the caps unused but harmless; 0002 afterwards still completes the set (then run 0004's part 2 again, see MIGRATION_GUIDE).
  await d.exec(file('migrations/0002_limits_and_features.sql')); await d.exec(file('migrations/0003_delete_account.sql')); expect((await report(d)).rows).toEqual(before.rows)
})

it.runIf(SERVER)('the connection dies in the middle of each migration: everything is as before, and a second try works', async () => {
  const d = await used(), rows = await contents(d)
  for (const f of migrations.slice(1)) {
    const before = await report(d), c = new pg.Client(d.url); c.on('error', () => {}); await c.connect(); const pid = (await c.query('select pg_backend_pid() p')).rows[0].p
    const sql = file(`migrations/${f}`), cut = sql.lastIndexOf('commit;'), dying = c.query(sql.slice(0, cut) + "select pg_sleep(20);" + sql.slice(cut)).then(() => 'finished', () => 'died')
    await new Promise(z => setTimeout(z, 700)); await d.query('select pg_terminate_backend($1)', [pid]); expect(await dying).toBe('died'); expect(await report(d), f).toEqual(before)
    await d.exec(sql)
  }
  expect(await contents(d)).toEqual(rows)
})

it.runIf(SERVER)('people keep saving while the migrations run: every save arrives, none is lost', async () => {
  const d = await used(); let busy = true, saved = 0; const errors: string[] = []
  const save = async (n: number) => { while (busy) { const r = await as(d, people[n], "insert into public.tasks(title) values ('during')"); if (r.error) errors.push(r.error.message); else saved++ } }
  const link = async (n: number) => { while (busy) { const r = await as(d, people[n], "insert into public.tasks(title, subject_id) values ('during', (select id from public.subjects limit 1))"); if (r.error) errors.push(r.error.message); else saved++ } }
  const work = [save(0), save(1), save(2), link(0), link(1)]
  try { for (const f of migrations.slice(1)) await d.exec(file(`migrations/${f}`)); await new Promise(z => setTimeout(z, 200)) } finally { busy = false; await Promise.all(work) }
  expect(errors).toEqual([]); expect(saved).toBeGreaterThan(10); expect((await d.query<{ n: number }>("select count(*)::int n from public.tasks where title = 'during'")).rows[0].n).toBe(saved)
})
