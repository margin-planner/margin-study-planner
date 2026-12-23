import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { CalendarEvent, Goal, StudySession, Subject, Task, TimetableSlot } from '../../src/types'
import { describeRepeat, nextDate, parseRepeat } from '../../src/lib/recurrence'
import { goalRecord, rollGoal } from '../../src/lib/goals'
import { suggest } from '../../src/lib/priority'
import { readIcs, toIcs } from '../../src/lib/ics'
import { dueReminders } from '../../src/lib/reminders'
import { conflicts, layoutLanes, minutesByDay, studyStreak, timeTicks, weekdayAverages } from '../../src/lib/selectors'
import { addDays, addDaysStr, fromDateStr, toDateStr } from '../../src/lib/date'
import { fromRow, toRow } from '../../src/services/mappers'
import { checkRecord } from '../../src/services/validate'
import { merge } from '../../src/sync/merge'
import { defaults } from '../support/world'

const base = { origin: 'user' as const, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
const task = (p: Partial<Task>): Task => ({ ...base, id: p.title ?? 't', title: 't', priority: 'medium', category: 'assignment', completed: false, ...p })
const goal = (p: Partial<Goal>): Goal => ({ ...base, id: 'g', title: 'g', period: 'daily', target: 20, progress: 20, unit: 'pages', completed: true, periodStart: '2026-12-21', ...p })
const session = (p: Partial<StudySession>): StudySession => ({ ...base, id: 's', title: 's', date: '2026-12-21', plannedMinutes: 50, actualSeconds: 3600, status: 'completed', ...p })

describe('repeating tasks', () => {
  it.each([
    ['day:1', '2026-12-31', '2027-01-01'], ['day:3', '2026-02-27', '2026-03-02'], ['week:1:1', '2026-12-21', '2026-12-28'], ['week:1:1,3,5', '2026-12-21', '2026-12-23'], ['week:1:1,3,5', '2026-12-25', '2026-12-28'],
    ['week:2:1,3', '2026-12-23', '2027-01-04'], ['week:1:0', '2026-12-20', '2026-12-27'], ['week:1:1,0', '2026-12-21', '2026-12-27'], ['month:1', '2026-01-31', '2026-02-28'], ['month:1', '2028-01-31', '2028-02-29'], ['month:12', '2026-05-05', '2027-05-05'],
  ])('%s after %s is %s', (rule, from, next) => expect(nextDate(rule, from, from)).toBe(next))
  it('skips missed dates, stops at the end, and keeps the 31st after February', () => {
    expect(nextDate('day:1', '2026-12-01', '2026-12-21')).toBe('2026-12-21'); expect(nextDate('week:1:1', '2026-12-21', '2026-12-21', '2026-12-27')).toBeNull(); expect(nextDate('month:1', '2026-02-28', '2026-02-28', undefined, 31)).toBe('2026-03-31')
  })
  it('refuses rules it cannot follow', () => { for (const r of ['', 'day:0', 'week:1', 'day:1:3', 'week:1:7', 'year:1', 'day:100']) expect(parseRepeat(r), r).toBeNull(); expect(describeRepeat('week:1:5,1,2,3,4')).toBe('Weekdays'); expect(describeRepeat('week:2:0,1')).toBe('Every 2 weeks on Mon, Sun') })
})

describe('H7: goals start again', () => {
  it('daily: the next day, keeping the result', () => expect(rollGoal(goal({}), '2026-12-22', 1)).toEqual({ progress: 0, completed: false, completedAt: undefined, periodStart: '2026-12-22', history: [{ start: '2026-12-21', progress: 20, target: 20 }] }))
  it('weekly: only when the week changes, for either first day', () => { const g = goal({ period: 'weekly' }); expect(rollGoal(g, '2026-12-27', 1)).toBeNull(); expect(rollGoal(g, '2026-12-28', 1)?.periodStart).toBe('2026-12-28'); expect(rollGoal(goal({ period: 'weekly', periodStart: '2026-12-20' }), '2026-12-26', 0)).toBeNull() })
  it('never goes back when a device is in an earlier time zone, and leaves long-term goals alone', () => { expect(rollGoal(goal({}), '2026-12-20', 1)).toBeNull(); expect(rollGoal(goal({ period: 'long-term', periodStart: undefined }), '2030-01-01', 1)).toBeNull() })
  it('works for goals from before periods were recorded', () => { const old = goal({ periodStart: undefined, updatedAt: fromDateStr('2026-12-01').toISOString() }); expect(rollGoal(old, '2026-12-21', 1)).toMatchObject({ progress: 0, history: [{ start: '2026-12-01', progress: 20 }] }); expect(rollGoal(old, '2026-12-01', 1)).toEqual({ periodStart: '2026-12-01' }) })
  it('counts how often it was reached', () => expect(goalRecord(goal({ history: [{ start: 'a', progress: 5, target: 20 }, { start: 'b', progress: 20, target: 20 }] }))).toEqual({ met: 1, of: 2 }))
})

describe('M1: analytics', () => {
  const days = Array.from({ length: 14 }, (_, i) => addDays(fromDateStr('2026-12-20'), i - 13))
  it('weekday averages use only the chosen days, and real numbers of weekdays', () => {
    const s = [session({ date: '2026-12-14' }), session({ date: '2026-12-07', actualSeconds: 7200 }), session({ date: '2026-06-01', actualSeconds: 360_000 })]
    expect(weekdayAverages(s, days)[0]).toEqual({ label: 'Mon', minutes: 90 }); expect(weekdayAverages(s, days)[1].minutes).toBe(0)
  })
  it('axis marks never repeat a label', () => { for (const m of [0, 1, 40, 95, 180, 185, 700, 5000]) { const t = timeTicks(m); expect(new Set(t).size).toBe(t.length); expect(t.at(-1)!).toBeGreaterThanOrEqual(m); expect(t.length).toBeLessThanOrEqual(7) } })
  it('streaks count back from today or yesterday', () => { const at = (n: number) => session({ date: toDateStr(addDays(new Date(), n)) }); expect(studyStreak([at(-1), at(-2), at(-4)])).toBe(2); expect(studyStreak([at(0), at(-1)])).toBe(2); expect(studyStreak([at(-2)])).toBe(0) })
  it('adds up several sessions a day', () => expect(minutesByDay([session({}), session({ id: 'b' })], [fromDateStr('2026-12-21')])).toEqual([{ date: '2026-12-21', minutes: 120 }]))
})

describe('what should I do now', () => {
  const bio: Subject = { ...base, id: 'bio', name: 'Biology', color: '#112233', weeklyTargetMinutes: 0 }, first = (ts: Task[], subjects = [bio], events: CalendarEvent[] = []) => suggest(ts, subjects, events, '2026-12-21')[0]
  it('puts overdue work first and says why', () => expect(first([task({ title: 'later', dueDate: '2026-12-30', priority: 'high' }), task({ title: 'late', dueDate: '2026-12-20' })])).toMatchObject({ task: { title: 'late' }, reasons: ['Due yesterday'] }))
  it('an exam coming up lifts revision for that subject', () => expect(first([task({ title: 'essay', dueDate: '2026-12-26' }), task({ title: 'revise', subjectId: 'bio', category: 'revision', dueDate: '2026-12-26' })], [bio], [{ ...base, id: 'e', title: 'x', type: 'exam', date: '2026-12-23', allDay: true, subjectId: 'bio' }]).reasons).toContain('Biology exam in 2 days'))
  it('big work due soon comes before small work, and finished tasks never appear', () => { expect(first([task({ title: 'small', dueDate: '2026-12-23', estimateMinutes: 45 }), task({ title: 'big', dueDate: '2026-12-23', estimateMinutes: 240 })]).task.title).toBe('big'); expect(suggest([task({ completed: true })], [], [], '2026-12-21')).toEqual([]) })
  it('subject importance decides between equals', () => expect(first([task({ title: 'a' }), task({ title: 'b', subjectId: 'bio' })], [{ ...bio, importance: 3 }]).task.title).toBe('b'))
})

describe('calendar files', () => {
  const ev = (p: Partial<CalendarEvent>): CalendarEvent => ({ ...base, id: 'e1', title: 'Exam; Hall, B', type: 'exam', date: '2026-12-22', allDay: false, start: '09:30', end: '11:00', notes: 'line one\nline two', ...p }), ics = (body: string) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:u1\r\nSUMMARY:X\r\n${body}\r\nEND:VEVENT\r\nEND:VCALENDAR`
  it('what is written can be read back exactly', () => {
    const slot: TimetableSlot = { ...base, id: 'w', title: 'Lecture', kind: 'class', weekday: 1, start: '09:00', end: '10:00' }, text = toIcs({ events: [ev({}), ev({ id: 'e2', title: 'Fair '.repeat(30).trim(), allDay: true, type: 'event', start: undefined, end: undefined, notes: undefined })], tasks: [], timetable: [slot] }, '2026-12-21'), back = readIcs(text, '2026-12-21').events
    expect(back[0]).toMatchObject({ title: 'Exam; Hall, B', type: 'exam', date: '2026-12-22', start: '09:30', end: '11:00', notes: 'line one\nline two' }); expect(back[1]).toMatchObject({ title: 'Fair '.repeat(30).trim(), date: '2026-12-22', allDay: true })
    expect(back.filter(e => e.title === 'Lecture').slice(0, 2).map(e => [e.date, e.start])).toEqual([['2026-12-21', '09:00'], ['2026-12-28', '09:00']]); for (const l of text.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
  it('converts UTC and named zones to local time, also around clock changes', () => {
    const at = (b: string) => { const e = readIcs(ics(b), '2026-01-01').events[0]; const d = fromDateStr(e.date); d.setHours(+e.start!.slice(0, 2), +e.start!.slice(3)); return d.toISOString() }
    expect(at('DTSTART:20261222T093000Z')).toBe('2026-12-22T09:30:00.000Z'); expect(at('DTSTART;TZID=America/New_York:20260115T090000')).toBe('2026-01-15T14:00:00.000Z'); expect(at('DTSTART;TZID=America/New_York:20260715T090000')).toBe('2026-07-15T13:00:00.000Z'); expect(at('DTSTART;TZID=Europe/London:20260329T030000')).toBe('2026-03-29T02:00:00.000Z')
  })
  it('expands daily and weekly repeats with their exceptions', () => {
    const dates = (b: string) => readIcs(ics(b), '2026-12-01').events.map(e => e.date)
    expect(dates('DTSTART:20261201T090000\r\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4\r\nEXDATE:20261203T090000')).toEqual(['2026-12-01', '2026-12-08', '2026-12-10']); expect(dates('DTSTART;VALUE=DATE:20261201\r\nRRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261205')).toEqual(['2026-12-01', '2026-12-03', '2026-12-05']); expect(dates('DTSTART:20200101T090000\r\nRRULE:FREQ=DAILY').length).toBeLessThanOrEqual(300)
  })
  it('leaves out what it cannot trust', () => { expect(() => readIcs('hello', '2026-12-01')).toThrow(); expect(readIcs(ics('DTSTART:20261399T090000'), '2026-12-01')).toEqual({ events: [], skipped: 1 }); expect(readIcs(ics('DTSTART:20261201T090000\r\nSTATUS:CANCELLED'), '2026-12-01').events).toEqual([]); expect(readIcs(ics('DTSTART:20261201T090000\r\nRRULE:FREQ=MONTHLY'), '2026-12-01')).toMatchObject({ skipped: 1, events: [{ date: '2026-12-01' }] }) })
})

describe('reminders', () => {
  const at = new Date(2026, 11, 21, 9, 0), on = { ...defaults, notifications: { ...defaults.notifications, dailySummary: true } }
  it('are due within the chosen time, once, and only for open things', () => {
    const r = dueReminders(at, on, [task({ title: 'soon', dueDate: '2026-12-21', dueTime: '09:20' }), task({ title: 'far', dueDate: '2026-12-21', dueTime: '12:00' }), task({ title: 'past', dueDate: '2026-12-21', dueTime: '08:00' }), task({ title: 'done', completed: true, dueDate: '2026-12-21', dueTime: '09:10' })], [], [session({ title: 'plan', status: 'planned', start: '09:30' })])
    expect(r.map(x => x.title)).toEqual(['soon', 'plan', 'Your day']); expect(r[0].body).toBe('Due in 20 min, at 9:20am'); expect(r[2].body).toBe('3 tasks due')
  })
  it('respect every switch and reach over midnight', () => { const off = { ...defaults, notifications: { deadlines: false, sessions: false, dailySummary: false, reminderLeadMinutes: 30 } }; expect(dueReminders(at, off, [task({ dueDate: '2026-12-21', dueTime: '09:10' })], [], [session({ status: 'planned', start: '09:10' })])).toEqual([]); expect(dueReminders(new Date(2026, 11, 21, 23, 50), defaults, [task({ dueDate: '2026-12-22', dueTime: '00:10' })], [], [])).toHaveLength(1) })
})

describe('records', () => {
  it('survive the trip to the database and back', () => { const s = session({ start: '09:00', notes: 'n' }); expect(fromRow('sessions', { ...toRow('sessions', s), updated_at: s.updatedAt, start_time: '09:00:00', user_id: 'x', subject_id: null })).toEqual(s); expect(toRow('tasks', { notes: undefined, id: 'x' }, { patch: true })).toEqual({ notes: null }) })
  it.each([['tasks', { title: 'x'.repeat(201) }], ['tasks', { title: '  ' }], ['tasks', { dueDate: '2026-02-30' }], ['tasks', { priority: 'max' }], ['tasks', { repeat: 'week:1' }], ['tasks', { completed: 'yes' }]] as const)('%s: refuses %o', (n, p) => expect(checkRecord(n, { ...task({}), ...p }).ok).toBe(false))
  it('a stored record that is only too long is still shown, but a broken one is not', () => { const long = task({ notes: 'x'.repeat(20_000) }); expect(checkRecord('tasks', long).ok).toBe(false); expect(checkRecord('tasks', long, true).ok).toBe(true); expect(checkRecord('tasks', long).ok).toBe(false); for (const broken of [{ priority: 'max' }, { title: '' }, { completed: 'yes' }, { id: '' }]) expect(checkRecord('tasks', { ...long, ...broken }, true).ok).toBe(false)
    const soon = checkRecord('tasks', { ...long, dueDate: 'soon' }, true); expect(soon.ok && 'dueDate' in soon.record).toBe(false); expect(soon.ok).toBe(true); expect(checkRecord('tasks', { ...long, notes: 'n', dueDate: 'soon' }).ok).toBe(false) })
  it('a stored record with an impossible optional value is shown without it, a new one is refused', () => { const odd = task({ title: 'essay', dueDate: '20261-01-05' }); expect(checkRecord('tasks', odd).ok).toBe(false); const r = checkRecord('tasks', odd, true); expect(r.ok && [r.record.title, r.record.dueDate]).toEqual(['essay', undefined]); expect(checkRecord('events', { ...base, id: 'e', title: 'x', type: 'exam', date: '20261-01-05', allDay: true }, true).ok).toBe(false) })
  it('drops unknown fields and markup stays text', () => { const r = checkRecord('tasks', { ...task({ title: '<img src=x onerror=alert(1)>' }), user_id: 'someone', __proto__: { x: 1 } }); expect(r.ok && Object.keys(r.record)).not.toContain('user_id') })
  it('times are merged as a pair, never mixed into an impossible slot', () => { const a = { ...base, id: 'x', weekday: 1, start: '09:00', end: '10:00' }, m = merge('timetable', a, { ...a, start: '13:00', end: '14:00' }, { ...a, end: '09:30' }); expect(m.record).toMatchObject({ start: '09:00', end: '09:30' }); expect(m.contested).toEqual(['start', 'end']) })
  it('overlaps are found and laid out side by side', () => { const b = [{ id: 'a', start: '09:00', end: '10:00' }, { id: 'b', start: '09:30', end: '11:00' }, { id: 'c', start: '11:00', end: '12:00' }]; expect([...conflicts(b)]).toEqual(['a', 'b']); expect(layoutLanes(b).get('b')).toEqual({ lane: 1, lanes: 2 }); expect(addDaysStr('2026-12-31', 1)).toBe('2027-01-01') })
})

it('a full browser storage keeps the newest value and warns', async () => {
  const kept = new Map([['margin:v1:tasks', JSON.stringify({ v: 1, data: ['old'] })]]); let full = true
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('quota'); kept.set(k, v) }, removeItem: (k: string) => kept.delete(k), key: () => null, length: 0 })
  const { driver, onStorageProblem } = await import('../../src/services/storage'); let warned = 0; onStorageProblem(() => { warned++ })
  driver.set('tasks', ['new']); expect(driver.get('tasks')).toEqual(['new']); expect(warned).toBe(1); full = false; driver.set('tasks', ['newer']); expect(JSON.parse(kept.get('margin:v1:tasks')!).data).toEqual(['newer']); vi.unstubAllGlobals()
})

it('unsent work: tabs that write at the same moment never wipe out each other\'s notes', async () => {
  const disk = new Map<string, string>(); vi.stubGlobal('localStorage', { get length() { return disk.size }, key: (i: number) => [...disk.keys()][i], getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => disk.set(k, v), removeItem: (k: string) => disk.delete(k) })
  const { accountStorage } = await import('../../src/services/storage'), a = accountStorage('t', ['tasks']), b = accountStorage('t', ['tasks']); type N = Record<string, { v: number }>
  a.set('pending', { x: { v: 1 }, y: { v: 1 } })
  const inA = a.get<N>('pending')!, inB = b.get<N>('pending')!            // both looked at the same moment …
  inB.z = { v: 1 }; inB.y = { v: 2 }; b.set('pending', inB)                 // … the person adds z and changes y in B …
  delete inA.x; delete inA.y; a.set('pending', inA, true)                   // … while A has just sent x and the old y
  expect(a.get('pending')).toEqual({ y: { v: 2 }, z: { v: 1 } })
  const late = a.get<N>('pending')!; const more = b.get<N>('pending')!; more.y = { v: 3 }; b.set('pending', more); late.y = { v: 9 }; a.set('pending', late, true); expect(b.get<N>('pending')!.y).toEqual({ v: 3 })   // syncing gives way to the person
  disk.set('margin:v1:acct:t:pending/bad', '{broken'); expect(Object.keys(a.get('pending')!).sort()).toEqual(['y', 'z']); vi.unstubAllGlobals()
})

it('an account larger than the browser can hold: lists make room, unsent notes always reach the disk', async () => {
  const disk = new Map<string, string>(), limit = 10_000, used = () => [...disk.values()].reduce((n, v) => n + v.length, 0); let warned = 0
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { if (used() - (disk.get(k)?.length ?? 0) + v.length > limit) throw new Error('quota'); disk.set(k, v) }, removeItem: (k: string) => disk.delete(k) })
  vi.stubGlobal('localStorage', { ...localStorage, get length() { return disk.size }, key: (i: number) => [...disk.keys()][i] })
  const { accountStorage, onStorageProblem } = await import('../../src/services/storage'); onStorageProblem(() => { warned++ }); const kv = accountStorage('u', ['tasks', 'sessions']), key = (k: string) => `margin:v1:acct:u:${k}`
  kv.set('tasks', ['t'.repeat(3000)]); kv.set('sessions', ['s'.repeat(5000)]); kv.set('pending', { a: 'p'.repeat(4000) })
  expect(disk.has(key('pending/a'))).toBe(true); expect(disk.has(key('sessions'))).toBe(false); expect(disk.has(key('tasks'))).toBe(true); expect(kv.get<string[]>('sessions')![0]).toHaveLength(5000); expect(warned).toBe(0)
  kv.set('tasks', ['x'.repeat(9000)]); expect(disk.has(key('tasks'))).toBe(false); expect(kv.get<string[]>('tasks')![0]).toHaveLength(9000)   // no old copy left behind
  kv.set('pending', { a: 'p'.repeat(20_000) }); expect(warned).toBe(1); vi.unstubAllGlobals()
})

it('the security policy allows exactly the one inline script in index.html', () => {
  const js = /<script>([\s\S]*?)<\/script>/.exec(readFileSync('index.html', 'utf8'))![1].replace(/\r\n/g, '\n'), csp = readFileSync('vercel.json', 'utf8')
  expect(csp).toContain(`'sha256-${createHash('sha256').update(js).digest('base64')}'`); expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/)
})

it('a frozen tab that never finishes syncing does not stop the others, and an error is not tried twice', async () => {
  vi.useFakeTimers(); let frozen = true
  vi.stubGlobal('navigator', { locks: { request: (_: string, o: { signal: AbortSignal }, job: () => Promise<unknown>) => frozen ? new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))) : job() } })
  const { oneTab } = await import('../../src/lib/one-tab'); let runs = 0; const job = async () => { runs++; return 'sent' }
  const p = oneTab('x', job); await vi.advanceTimersByTimeAsync(19_000); expect(runs).toBe(0); await vi.advanceTimersByTimeAsync(2000); expect(await p).toBe('sent'); expect(runs).toBe(1)
  frozen = false; let slow = 0; const long = oneTab('x', async () => { slow++; await new Promise(z => setTimeout(z, 60_000)); throw new Error('offline') }).catch(e => String(e)); await vi.advanceTimersByTimeAsync(61_000); expect(await long).toContain('offline'); expect(slow).toBe(1)
  vi.useRealTimers(); vi.unstubAllGlobals()
})
