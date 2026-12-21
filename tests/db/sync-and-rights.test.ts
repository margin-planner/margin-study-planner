import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SERVER, as, database, type Db } from '../support/database'

const amr = [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }], A = { sub: 'aaaaaaaa-0000-4000-8000-000000000000', amr }, B = { sub: 'bbbbbbbb-0000-4000-8000-000000000000', amr }
const PLANNER = ['subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals']
const NEW: Record<string, string> = {
  subjects: "(name, color) values ('S' || gen_random_uuid(), '#112233')", tasks: "(title) values ('t')", timetable_slots: "(title, weekday, start_time, end_time) values ('x', 1, '09:00', '10:00')",
  calendar_events: "(title, event_date, all_day) values ('e', '2026-12-21', true)", study_sessions: "(title, session_date, planned_minutes) values ('s', '2026-12-21', 50)", goals: "(title, target) values ('g', 5)",
}
let db: Db
beforeAll(async () => { db = await database(); await db.query("insert into auth.users(id, email) values ($1, 'a@example.test'), ($2, 'b@example.test')", [A.sub, B.sub]); for (const t of PLANNER) for (const w of [A, B]) await as(db, w, `insert into public.${t}${NEW[t]}`) })
afterAll(async () => { if (SERVER) await db.close() })
const one = async (sql: string, p: unknown[] = [], who = A) => { const r = await as(db, who, sql, p); if (r.error) throw r.error; return r.rows[0] }

describe('versions come from the server', () => {
  it.each(PLANNER)('%s: a wrong device clock cannot set them, and every change raises them', async t => {
    const at = NEW[t].replace('(', '(created_at, updated_at, ').replace('values (', "values ('2099-01-01', '2099-01-01', "), r = await one(`insert into public.${t}${at} returning id, updated_at <= clock_timestamp() ok, created_at <= clock_timestamp() ok2, updated_at::text v`)
    expect(r).toMatchObject({ ok: true, ok2: true })
    const seen = [r.v as string]
    for (let i = 0; i < 5; i++) seen.push((await one(`update public.${t} set updated_at = '2001-01-01', created_at = '2001-01-01' where id = $1 returning updated_at::text v, created_at::text c`, [r.id])).v as string)
    expect([...new Set(seen)].sort()).toEqual(seen)
    expect((await one(`select created_at > '2020-01-01' ok from public.${t} where id = $1`, [r.id])).ok).toBe(true)
  })
  it('an edit made from an older version changes nothing (this is how a late request is stopped)', async () => {
    const r = await one("insert into public.tasks(title, notes) values ('v', 'one') returning id, updated_at::text v"), edit = (v: unknown, n: string) => as(db, A, 'update public.tasks set notes = $1 where id = $2 and updated_at = $3::timestamptz returning updated_at::text v', [n, r.id, v])
    const next = (await edit(r.v, 'two')).rows[0].v; expect((await edit(r.v, 'late')).rows).toEqual([]); expect((await as(db, A, 'delete from public.tasks where id = $1 and updated_at = $2::timestamptz returning 1', [r.id, r.v])).rows).toEqual([])
    expect((await one('select notes from public.tasks where id = $1', [r.id])).notes).toBe('two'); expect((await edit(next, 'three')).rows).toHaveLength(1)
  })
})

describe('what each role may do', () => {
  it.each(PLANNER)('%s: a record can never change owner or id', async t => {
    for (const set of [`user_id = '${B.sub}'`, 'id = gen_random_uuid()']) expect((await as(db, A, `update public.${t} set ${set}`)).error?.code, set).toBe('42501')
    expect((await as(db, A, `insert into public.${t}${NEW[t].replace('(', '(user_id, ').replace('values (', `values ('${B.sub}', `)}`)).error?.code).toBe('42501')
  })
  it('profiles and settings: only the fields people can change, nothing else', async () => {
    expect((await as(db, A, "update public.profiles set display_name = 'Ann' returning 1")).rows).toHaveLength(1); expect((await as(db, A, "update public.user_settings set theme = 'dark' returning 1")).rows).toHaveLength(1)
    for (const q of [`update public.profiles set id = '${B.sub}'`, 'update public.profiles set created_at = now()', `update public.user_settings set user_id = '${B.sub}'`, `insert into public.profiles(id) values ('${A.sub}')`, 'delete from public.profiles', 'delete from public.user_settings']) expect((await as(db, A, q)).error?.code, q).toBe('42501')
  })
  it('visitors and the unused server key can do nothing at all', async () => {
    for (const who of [null, 'service_role'] as const) for (const t of [...PLANNER, 'profiles', 'user_settings', 'active_timers']) for (const q of [`select * from public.${t}`, `delete from public.${t}`]) expect((await as(db, who, q)).error?.code, `${who} ${q}`).toBe('42501')
  })
  it('no function can be called except the two meant for the app', async () => {
    const open = (await db.query<{ f: string }>("select p.proname || ' ' || r f from pg_proc p, unnest(array['anon', 'authenticated']) r where p.pronamespace = 'public'::regnamespace and has_function_privilege(r, p.oid, 'execute') order by 1")).rows.map(r => r.f)
    expect(open).toEqual(['delete_my_account authenticated', 'sync_state authenticated'])
  })
  it('every policy is for signed-in people and compares the owner with the person asking', async () => {
    const ps = (await db.query<{ tablename: string; cmd: string; roles: string; q: string | null; c: string | null }>("select tablename, cmd, roles::text roles, qual q, with_check c from pg_policies where schemaname = 'public'")).rows
    expect(ps).toHaveLength(32)
    for (const p of ps) { const owner = `(${p.tablename === 'profiles' ? 'id' : 'user_id'} = ( SELECT auth.uid() AS uid))`; expect(p.roles).toBe('{authenticated}'); if (p.cmd !== 'INSERT') expect(p.q, `${p.tablename} ${p.cmd}`).toBe(owner); if (['INSERT', 'UPDATE'].includes(p.cmd)) expect(p.c, `${p.tablename} ${p.cmd}`).toBe(owner) }
  })
})

describe('sync_state', () => {
  it('counts only the person asking, and notices every kind of change', async () => {
    const get = async (w = A) => (await one('select public.sync_state() s', [], w)).s as Record<string, [number, string]> & { settings: string; timer: string | null }
    const a = await get(), b = await get(B); expect((await as(db, null, 'select public.sync_state()')).error?.code).toBe('42501')
    await as(db, A, "insert into public.tasks(title) values ('new')"); const a2 = await get(); expect(a2.tasks[0]).toBe(a.tasks[0] + 1); expect(a2.tasks[1] > a.tasks[1]).toBe(true); expect((await get(B)).tasks).toEqual(b.tasks)
    await as(db, A, "update public.profiles set display_name = 'X'"); expect((await get()).settings).not.toBe(a2.settings); expect(a2.timer).toBeNull()
    await as(db, A, 'insert into public.active_timers(session_id) select id from public.study_sessions limit 1'); expect((await get()).timer).not.toBeNull()
  })
})

it('the app that is live today keeps working: insert with its own times, undo by full upsert, timer upsert', async () => {
  const id = crypto.randomUUID(), row = [id, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z']
  expect((await as(db, A, "insert into public.tasks(id, origin, created_at, updated_at, title, completed) values ($1, 'user', $2, $3, 'old', false) returning 1", row)).rows).toHaveLength(1)
  expect((await as(db, A, "insert into public.tasks(id, origin, created_at, updated_at, title, completed) values ($1, 'user', $2, $3, 'undo', true) on conflict (id) do update set id = excluded.id, origin = excluded.origin, created_at = excluded.created_at, updated_at = excluded.updated_at, title = excluded.title, completed = excluded.completed returning title", row)).rows).toEqual([{ title: 'undo' }])
  expect((await as(db, A, 'insert into public.active_timers(user_id, session_id, running) values ($1, (select id from public.study_sessions limit 1), false) on conflict (user_id) do update set user_id = excluded.user_id, session_id = excluded.session_id, running = excluded.running returning running', [A.sub])).rows).toEqual([{ running: false }])
})

/** Real parallel connections: needs a real server (TEST_DATABASE_URL). The in-memory engine has only one. */
describe.runIf(SERVER)('at the same moment (real server)', () => {
  it('20 devices edit the same version of one task: exactly one wins, 19 are told to look again', async () => {
    const r = await one("insert into public.tasks(title) values ('race') returning id, updated_at::text v"), done = await Promise.all(Array.from({ length: 20 }, (_, i) => as(db, A, 'update public.tasks set notes = $1 where id = $2 and updated_at = $3::timestamptz returning notes', [`n${i}`, r.id, r.v])))
    const won = done.filter(d => d.rows.length); expect(done.filter(d => d.error)).toEqual([]); expect(won).toHaveLength(1); expect((await one('select notes from public.tasks where id = $1', [r.id])).notes).toBe(won[0].rows[0].notes)
  })
  it('the same new record sent 20 times is stored once', async () => {
    const id = crypto.randomUUID(), done = await Promise.all(Array.from({ length: 20 }, () => as(db, A, "insert into public.tasks(id, title) values ($1, 'once') on conflict (id) do nothing returning 1", [id])))
    expect(done.filter(d => d.error)).toEqual([]); expect(done.flatMap(d => d.rows)).toHaveLength(1)
  })
  it('deleting and editing at once never leaves something in between', async () => {
    for (let i = 0; i < 15; i++) { const r = await one("insert into public.tasks(title) values ('d') returning id, updated_at::text v"), [del, edit] = await Promise.all([as(db, A, 'delete from public.tasks where id = $1 and updated_at = $2::timestamptz returning 1', [r.id, r.v]), as(db, A, "update public.tasks set notes = 'x' where id = $1 and updated_at = $2::timestamptz returning 1", [r.id, r.v])]); expect(del.rows.length + edit.rows.length).toBe(1); expect((await as(db, A, 'select 1 from public.tasks where id = $1', [r.id])).rows).toHaveLength(edit.rows.length) }
  })
  it('deleting a subject while tasks are linked to it never leaves a dead link', async () => {
    for (let i = 0; i < 10; i++) { const s = (await one("insert into public.subjects(name, color) values ('L' || gen_random_uuid(), '#112233') returning id")).id; await Promise.all([as(db, A, 'delete from public.subjects where id = $1', [s]), ...Array.from({ length: 5 }, () => as(db, A, "insert into public.tasks(title, subject_id) values ('l', $1)", [s]))]) }
    expect((await db.query('select 1 from public.tasks t left join public.subjects s on s.id = t.subject_id where t.subject_id is not null and s.id is null')).rows).toEqual([])
  })
  it('the cap on rows holds when many saves arrive together', async () => {
    const add = () => as(db, B, "insert into public.subjects(name, color) select 'c' || gen_random_uuid(), '#112233' from generate_series(1, 30)"), done = await Promise.all(Array.from({ length: 12 }, add))
    expect(done.filter(d => d.error).every(d => d.error!.code === '54000')).toBe(true); expect((await one('select count(*)::int n from public.subjects', [], B)).n).toBeLessThanOrEqual(200)
  })
  it('two people working at full speed never get each other\'s rows', async () => {
    await Promise.all(Array.from({ length: 60 }, async (_, i) => { const w = i % 2 ? A : B, mark = `mark-${w.sub[0]}`; await as(db, w, 'insert into public.tasks(title) values ($1)', [mark]); const r = await as(db, w, 'select distinct user_id::text u from public.tasks'); expect(r.rows).toEqual([{ u: w.sub }]) }))
  })
})
