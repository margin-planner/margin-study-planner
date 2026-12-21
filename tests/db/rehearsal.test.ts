import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { as, database, migrations } from '../support/database'

/** A rehearsal of applying 0002 and 0003 to a project that people already use, and of the ways back. */
const file = (f: string) => readFileSync(new URL(`../../supabase/${f}`, import.meta.url), 'utf8')
const people = [1, 2, 3].map(n => ({ sub: `${n}0000000-0000-4000-8000-000000000000`, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }] }))
const TABLES = ['profiles', 'user_settings', 'subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals', 'active_timers']
type Db = Awaited<ReturnType<typeof database>>

async function used() {
  const d = await database(1)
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

it('applying both migrations changes no existing value, and the checks before and after agree', async () => {
  const d = await used(), rows = await contents(d), before = await report(d)
  expect(Object.values(before.over_new_limits)).toEqual([0, 0, 0, 0, 0, 0])
  for (const f of migrations.slice(1)) await d.exec(file(`migrations/${f}`))
  const after = await report(d)
  expect(await contents(d)).toEqual(rows); expect(after.rows).toEqual(before.rows); expect(after.policies).toEqual(before.policies); expect(after.tables).toEqual(before.tables)
  expect(after.functions.delete_my_account).toMatchObject({ definer: true, anon_can_run: false, authenticated_can_run: true }); expect(after.functions.limit_rows.anon_can_run).toBe(false)
  for (const t of TABLES) expect(after.grants[t], t).toEqual({ anon: null, authenticated: 'SELECT,INSERT,UPDATE,DELETE' })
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
  await d.exec(file('rollback/0002_0003_safe.sql'))
  expect((await as(d, people[0], "select repeat, estimate_minutes from public.tasks where title = 'made with 2.0'")).rows).toEqual([{ repeat: 'day:1', estimate_minutes: 30 }])
  expect((await as(d, people[0], "insert into public.tasks(title) values (repeat('x', 500))")).error).toBeUndefined(); expect((await as(d, people[0], 'select public.delete_my_account()')).error?.code).toBe('42883')
  // Security is not rolled back.
  expect((await as(d, people[1], "select * from public.tasks where title = 'made with 2.0'")).rows).toEqual([]); expect((await as(d, people[0], 'truncate public.tasks')).error?.code).toBe('42501')
})
