import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { as, database, migrations } from '../support/database'

const now = () => Math.floor(Date.now() / 1000), A = { sub: '11111111-1111-4111-8111-111111111111', amr: [{ method: 'otp', timestamp: now() }] }, B = { sub: '22222222-2222-4222-8222-222222222222', amr: [{ method: 'otp', timestamp: now() }] }
const DATA = ['subjects', 'tasks', 'timetable_slots', 'calendar_events', 'study_sessions', 'goals', 'active_timers'], ALL = [...DATA, 'profiles', 'user_settings']
let db: PGlite, subject: string, session: string
const addUsers = (d: PGlite) => d.query("insert into auth.users(id, email, raw_user_meta_data) values ($1, 'a@example.test', '{\"display_name\":\"Ann\"}'), ($2, 'b@example.test', '{}')", [A.sub, B.sub])
const fill = async (d: PGlite) => {
  subject = (await as(d, A, "insert into public.subjects(name, color) values ('Bio', '#112233') returning id")).rows[0].id as string
  await as(d, A, "insert into public.tasks(title, subject_id) values ('t', $1)", [subject]); await as(d, A, "insert into public.timetable_slots(title, weekday, start_time, end_time) values ('x', 1, '09:00', '10:00')")
  await as(d, A, "insert into public.calendar_events(title, event_date, all_day) values ('e', '2026-12-21', true)"); await as(d, A, "insert into public.goals(title, target) values ('g', 5)")
  session = (await as(d, A, "insert into public.study_sessions(title, session_date, planned_minutes) values ('s', '2026-12-21', 50) returning id")).rows[0].id as string
  await as(d, A, 'insert into public.active_timers(session_id) values ($1)', [session])
}
beforeAll(async () => { db = await database(); await addUsers(db); await fill(db) })

describe('one person can never reach another', () => {
  it.each(ALL)('%s: security is on, B sees nothing of A, visitors are refused', async t => {
    expect((await db.query<{ relrowsecurity: boolean }>('select relrowsecurity from pg_class where oid = $1::regclass', [`public.${t}`])).rows[0].relrowsecurity).toBe(true)
    const mine = await as(db, A, `select * from public.${t}`), theirs = await as(db, B, `select * from public.${t}`)
    expect(mine.rows).toHaveLength(1); expect(theirs.error).toBeUndefined(); expect(JSON.stringify(theirs.rows)).not.toContain(A.sub)
    expect((await as(db, null, `select * from public.${t}`)).error?.code).toBe('42501')
  })
  it.each(DATA)('%s: B can neither change nor delete it', async t => {
    expect((await as(db, B, `update public.${t} set updated_at = now() returning 1`)).rows).toEqual([]); expect((await as(db, B, `delete from public.${t} returning 1`)).rows).toEqual([])
    expect((await as(db, A, `select 1 from public.${t}`)).rows).toHaveLength(1)
  })
  it('records cannot be created for, given to or linked to someone else', async () => {
    expect((await as(db, B, "insert into public.tasks(title, user_id) values ('x', $1)", [A.sub])).error?.code).toBe('42501')
    expect((await as(db, A, 'update public.tasks set user_id = $1', [B.sub])).error).toBeDefined()
    expect((await as(db, B, "insert into public.tasks(title, subject_id) values ('x', $1)", [subject])).error?.code).toBe('23503')
    expect((await as(db, B, 'insert into public.active_timers(session_id) values ($1)', [session])).error?.code).toBe('23503')
  })
  it('every table, now and later, has row level security', async () => {
    expect((await db.query("select relname from pg_class c join pg_namespace n on n.oid = relnamespace where nspname = 'public' and relkind = 'r' and not relrowsecurity")).rows).toEqual([])
  })
  it('signed-in people cannot truncate tables', async () => { for (const t of ALL) expect((await as(db, A, `truncate public.${t} cascade`)).error?.code, t).toBe('42501') })
})

describe('limits', () => {
  it.each([
    ['a long title', "insert into public.tasks(title) values (repeat('x', 201))"], ['a huge note', "insert into public.tasks(title, notes) values ('t', repeat('x', 10001))"],
    ['a timed event without times', "insert into public.calendar_events(title, event_date) values ('e', '2026-01-01')"], ['a bad repeat rule', "insert into public.tasks(title, repeat) values ('t', 'week:1')"],
    ['a huge history', "insert into public.goals(title, target, history) values ('g', 1, (select jsonb_agg(i) from generate_series(1, 61) i))"], ['an endless session', "insert into public.study_sessions(title, session_date, planned_minutes) values ('s', '2026-01-01', 1441)"],
    ['a bad colour', "insert into public.subjects(name, color) values ('c', 'red')"], ['a slot that ends first', "insert into public.timetable_slots(title, weekday, start_time, end_time) values ('x', 1, '10:00', '09:00')"],
  ])('refuses %s', async (_, sql) => { expect((await as(db, A, sql)).error?.code).toBe('23514') })
  it('accepts what the app sends', async () => { expect((await as(db, B, "insert into public.tasks(title, notes, repeat, repeat_until, estimate_minutes) values (repeat('é', 200), repeat('x', 10000), 'week:2:1,3', '2027-01-01', 45)")).error).toBeUndefined() })
  it('stops one account from filling the database, while deleting still works', async () => {
    const add = (n: number) => as(db, B, `insert into public.subjects(name, color) select 's' || i || '-${n}', '#112233' from generate_series(1, ${n}) i`)
    expect((await add(200)).error).toBeUndefined(); expect((await add(1)).error?.code).toBe('54000')
    expect((await as(db, B, 'update public.subjects set code = $1 returning 1', ['X'])).rows).toHaveLength(200); await as(db, B, 'delete from public.subjects'); expect((await add(1)).error).toBeUndefined()
    expect((await as(db, A, "insert into public.subjects(name, color) values ('Mine', '#112233')")).error).toBeUndefined()
  })
})

describe('deleting an account', () => {
  it('needs a recent sign-in, removes only the caller, and leaves nothing behind', async () => {
    const d = await database(); await addUsers(d); await fill(d); await as(d, B, "insert into public.tasks(title) values ('b')")
    const call = 'select public.delete_my_account()'
    expect((await as(d, null, call)).error?.code).toBe('42501'); expect((await as(d, { sub: A.sub }, call)).error?.message).toContain('recent sign-in')
    expect((await as(d, { sub: A.sub, amr: [{ method: 'otp', timestamp: now() - 1000 }] }, call)).error?.message).toContain('recent sign-in')
    expect((await d.query('select * from auth.users')).rows).toHaveLength(2)
    expect((await as(d, A, call)).error).toBeUndefined()
    for (const t of ALL) expect((await d.query(`select * from public.${t} where ${t === 'profiles' ? 'id' : 'user_id'} = $1`, [A.sub])).rows, t).toEqual([])
    expect((await as(d, B, 'select * from public.tasks')).rows).toHaveLength(1)
  })
})

it('the new migrations keep existing data, even rows over the new limits, and the live app keeps working', async () => {
  const { readFileSync } = await import('node:fs'), d = await database(1); await addUsers(d); await fill(d)
  await as(d, A, "insert into public.tasks(title) values (repeat('x', 500))"); await as(d, A, "insert into public.calendar_events(title, event_date) values ('no times', '2026-01-01')")
  const before = await d.query('select id, title, updated_at from public.tasks order by id')
  for (const f of migrations.slice(1)) await d.exec(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8'))
  expect((await d.query('select id, title, updated_at from public.tasks order by id')).rows).toEqual(before.rows)
  expect((await as(d, A, "insert into public.tasks(title, notes, subject_id, priority, category, due_date, completed, origin) values ('old app', null, null, 'low', 'admin', '2026-01-01', false, 'user')")).error).toBeUndefined()
  expect((await as(d, A, "delete from public.tasks where length(title) = 500 returning 1")).rows).toHaveLength(1)
})
it('signing up creates the profile and settings', async () => { expect((await as(db, A, 'select display_name from public.profiles')).rows).toEqual([{ display_name: 'Ann' }]) })
