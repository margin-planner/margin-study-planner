import { describe, expect, it, vi } from 'vitest'
import type { Rec } from '../../src/sync/merge'
import { Account, defaults, device, rec, type Fault } from '../support/world'
import { accountRepositories } from '../../src/services/repository'
import { micros } from '../../src/sync/remote'

const down: Fault = () => 'before', up: Fault = () => null

describe('never loses work', () => {
  it('C1: work done while the account is unreachable is visible, survives a reload and arrives later', async () => {
    const acc = new Account(), a = device(acc)
    a.add('tasks', { title: 'in the account' }); await a.engine.start()
    const b = device(acc, { kv: a.store, fault: down }); await b.engine.start()
    expect(b.engine.list('tasks').map(t => t.title)).toEqual(['in the account'])
    b.add('tasks', { title: 'made offline' })
    expect(b.engine.overview()).toMatchObject({ status: 'offline', pending: 1 })
    const c = device(acc, { kv: a.store }); await c.engine.start()
    expect([...acc.tables.tasks.values()].map(t => t.title).sort()).toEqual(['in the account', 'made offline'])
    expect(c.engine.overview()).toMatchObject({ status: 'saved', pending: 0 })
  })
  it('C2: an upload that breaks part-way through finishes later, without duplicates', async () => {
    const acc = new Account(), a = device(acc)
    const s = a.add('subjects', { name: 'Maths' })
    for (let i = 0; i < 900; i++) a.add('tasks', { title: `t${i}`, subjectId: s.id })   // three packets, the second one breaks
    a.add('goals', { title: 'mine' })
    let k = 0; a.net.fault = op => op === 'insert' && ++k === 3 ? 'after' : k > 3 ? 'before' : null
    await a.engine.start()
    expect(a.engine.overview().status).toBe('offline'); expect(acc.tables.goals.size).toBe(0)
    a.net.fault = up; await a.engine.flush()
    expect([acc.tables.tasks.size, acc.tables.goals.size, a.engine.overview().pending]).toEqual([900, 1, 0])
    expect(a.notices).toEqual([])
  })
  it('H1: a finished timer keeps its time when saving fails', async () => {
    const acc = new Account(), a = device(acc), s = a.add('sessions', { title: 'Maths', status: 'planned', actualSeconds: 0, plannedMinutes: 120 })
    a.engine.setTimer({ sessionId: s.id, running: true, startedAt: Date.now() - 7.2e6, accumulated: 0 }); await a.engine.start()
    expect(acc.timer?.sessionId).toBe(s.id)
    a.net.fault = down
    a.edit('sessions', s.id, { status: 'completed', actualSeconds: 7200 }); a.engine.setTimer(null); await a.engine.flush()
    expect(a.engine.item('sessions', s.id)!.actualSeconds).toBe(7200)
    a.net.fault = up; await a.engine.flush()
    expect([acc.tables.sessions.get(s.id)!.actualSeconds, acc.timer]).toEqual([7200, null])
  })
  it('a download that fails half-way changes nothing and never deletes local work', async () => {
    const acc = new Account(), a = device(acc, { old: true }); a.add('tasks', { title: 'x' }); await a.engine.start()
    a.net.fault = (op, c) => op === 'list' && c === 'goals' ? 'before' : null; acc.tables.tasks.clear()
    await a.engine.refresh(); expect(a.engine.list('tasks')).toHaveLength(1)
    a.net.fault = up; await a.engine.refresh(); expect(a.engine.list('tasks')).toHaveLength(0)
  })
  it('one refused record does not hold up the others, and is reported', async () => {
    const acc = new Account(), a = device(acc)
    a.add('subjects', { name: 'Art' }); a.add('subjects', { name: 'Bio' }); await a.engine.start()
    const bio = a.engine.list('subjects')[1]
    a.net.fault = op => op === 'update' ? { status: 409, code: '23505' } : null
    a.edit('subjects', bio.id, { name: 'art' }); a.add('tasks', { title: 'ok' }); await a.engine.flush()
    expect(a.engine.overview()).toMatchObject({ status: 'problem', problems: [{ why: 'You already have one with that name.' }] })
    expect(acc.tables.tasks.size).toBe(1); expect(a.engine.item('subjects', bio.id)!.name).toBe('art')
  })
})

describe('two devices', () => {
  const pair = async (c: 'tasks' | 'goals' | 'subjects' | 'sessions', r: object) => { const acc = new Account(), a = device(acc), x = a.add(c, r); await a.engine.start(); const b = device(acc); await b.engine.start(); return { acc, a, b, id: x.id } }

  it('H2: edits to different fields are both kept', async () => {
    const { acc, a, b, id } = await pair('tasks', { title: 't', notes: 'v1', priority: 'low' })
    a.edit('tasks', id, { notes: 'from the laptop' }); await a.engine.flush()
    b.edit('tasks', id, { priority: 'urgent' }); await b.engine.flush()
    expect(acc.tables.tasks.get(id)).toMatchObject({ notes: 'from the laptop', priority: 'urgent' })
    expect(b.engine.item('tasks', id)).toMatchObject({ notes: 'from the laptop', priority: 'urgent' }); expect(b.engine.overview().conflicts).toEqual([])
  })
  it('H2: the same field changed twice keeps both versions until the person chooses', async () => {
    for (const keep of ['mine', 'theirs'] as const) {
      const { acc, a, b, id } = await pair('tasks', { title: 't', notes: 'v1' })
      a.edit('tasks', id, { notes: 'laptop' }); await a.engine.flush(); b.edit('tasks', id, { notes: 'phone' }); await b.engine.flush()
      expect(acc.tables.tasks.get(id)!.notes).toBe('laptop')
      const [x] = b.engine.overview().conflicts
      expect(x).toMatchObject({ fields: ['notes'], mine: { notes: 'phone' } })
      b.engine.resolve(x.key, keep); await b.engine.flush()
      expect(acc.tables.tasks.get(id)!.notes).toBe(keep === 'mine' ? 'phone' : 'laptop'); expect(b.engine.overview().conflicts).toEqual([])
    }
  })
  it('deleting something that was changed elsewhere keeps it and says so', async () => {
    const { acc, a, b, id } = await pair('tasks', { title: 't' })
    a.edit('tasks', id, { notes: 'important' }); await a.engine.flush(); b.engine.remove('tasks', [id]); await b.engine.flush()
    expect(acc.tables.tasks.get(id)!.notes).toBe('important'); expect(b.engine.item('tasks', id)!.notes).toBe('important'); expect(b.notices[0].type).toBe('kept')
  })
  it('editing something that was deleted elsewhere keeps the edit', async () => {
    const { acc, a, b, id } = await pair('tasks', { title: 't' })
    a.engine.remove('tasks', [id]); await a.engine.flush(); b.edit('tasks', id, { notes: 'still needed' }); await b.engine.flush()
    expect(acc.tables.tasks.get(id)!.notes).toBe('still needed'); expect(b.notices[0].type).toBe('restored')
  })
  it('a deletion elsewhere removes the untouched copy here', async () => {
    const { a, b, id } = await pair('tasks', { title: 't' }); a.engine.remove('tasks', [id]); await a.engine.flush(); await b.engine.refresh()
    expect(b.engine.item('tasks', id)).toBeUndefined(); expect(b.notices).toEqual([])
  })
  it('the same new subject on both devices becomes one, and links follow it', async () => {
    const acc = new Account(), a = device(acc), b = device(acc); await a.engine.start(); await b.engine.start()
    a.add('subjects', { name: 'Physics' }); await a.engine.flush()
    const s = b.add('subjects', { name: 'physics' }), t = b.add('tasks', { title: 'lab', subjectId: s.id }); await b.engine.flush()
    expect(acc.tables.subjects.size).toBe(1); expect(acc.tables.tasks.get(t.id)!.subjectId).toBe([...acc.tables.subjects.keys()][0]); expect(b.engine.overview().pending).toBe(0)
  })
  it('a subject deleted elsewhere does not block a new task that points to it', async () => {
    const { acc, a, b, id } = await pair('subjects', { name: 'Old' }); a.engine.remove('subjects', [id]); await a.engine.flush()
    const t = b.add('tasks', { title: 'x', subjectId: id }); await b.engine.flush(); await b.engine.refresh(); await b.engine.flush()
    expect(acc.tables.tasks.get(t.id)).toBeDefined(); expect(b.engine.overview().pending).toBe(0)
  })
  it('two timers: the replaced one keeps its time', async () => {
    const acc = new Account(), a = device(acc), x = a.add('sessions', { title: 'A', status: 'planned', actualSeconds: 0, plannedMinutes: 50 }), y = a.add('sessions', { title: 'B', status: 'planned', actualSeconds: 0, plannedMinutes: 50 })
    await a.engine.start(); const b = device(acc); await b.engine.start()
    a.engine.setTimer({ sessionId: x.id, running: true, startedAt: Date.now() - 600_000, accumulated: 0 }); await a.engine.flush()
    b.engine.setTimer({ sessionId: y.id, running: true, startedAt: Date.now(), accumulated: 0 }); await b.engine.flush(); await b.engine.flush()
    expect(acc.timer!.sessionId).toBe(y.id); expect(acc.tables.sessions.get(x.id)!.actualSeconds).toBeGreaterThanOrEqual(599)
  })
  it('a goal that rolled over on one device keeps the result from the other', async () => {
    const { acc, a, b, id } = await pair('goals', { title: 'Read', period: 'daily', target: 20, progress: 5, completed: false, periodStart: '2026-12-20' })
    a.edit('goals', id, { progress: 18 }); await a.engine.flush()
    b.edit('goals', id, { progress: 0, periodStart: '2026-12-21', history: [{ start: '2026-12-20', progress: 5, target: 20 }] }); await b.engine.flush()
    expect(acc.tables.goals.get(id)).toMatchObject({ progress: 0, periodStart: '2026-12-21', history: [{ start: '2026-12-20', progress: 18, target: 20 }] }); expect(b.engine.overview().conflicts).toEqual([])
  })
  it('settings changed on two devices are combined', async () => {
    const acc = new Account(), a = device(acc), b = device(acc); await a.engine.start(); await b.engine.start()
    a.engine.setSettings({ ...a.engine.settings(), theme: 'dark' }); await a.engine.flush(); b.engine.setSettings({ ...b.engine.settings(), name: 'Sam' }); await b.engine.flush(); await b.engine.refresh()
    expect(acc.settings).toMatchObject({ theme: 'dark', name: 'Sam' }); expect(b.engine.settings()).toMatchObject({ theme: 'dark', name: 'Sam' })
  })
})

it('a timer finished on another device is not started again by a late pause here', async () => {
  const acc = new Account(), a = device(acc), s = a.add('sessions', { title: 'A', status: 'planned', actualSeconds: 0, plannedMinutes: 50 }); a.engine.setTimer({ sessionId: s.id, running: true, startedAt: Date.now() - 60_000, accumulated: 0 }); await a.engine.start(); const b = device(acc); await b.engine.start()
  a.edit('sessions', s.id, { status: 'completed', actualSeconds: 60 }); a.engine.setTimer(null); await a.engine.flush()
  b.engine.setTimer({ sessionId: s.id, running: false, startedAt: null, accumulated: 61 }); await b.engine.refresh()
  expect(acc.timer).toBeNull(); expect(b.engine.timer()).toBeNull(); expect(acc.tables.sessions.get(s.id)).toMatchObject({ status: 'completed', actualSeconds: 60 })
})

it('an edit made after a new record arrived, but its answer got lost, is not dropped', async () => {
  const acc = new Account(), a = device(acc); await a.engine.start(); const x = a.add('tasks', { title: 't', notes: 'first' })
  a.net.fault = op => op === 'insert' ? 'after' : null; await a.engine.flush()
  a.edit('tasks', x.id, { notes: 'second' }); a.net.fault = op => op === 'get' ? 'after' : null; await a.engine.flush()
  a.edit('tasks', x.id, { notes: 'third' }); a.net.fault = up; await a.engine.flush()
  expect(acc.tables.tasks.get(x.id)!.notes).toBe('third'); expect(a.engine.overview()).toMatchObject({ pending: 0, conflicts: [] })
})

describe('only what changed is downloaded', () => {
  const big = async () => { const acc = new Account(), a = device(acc); a.engine.put('tasks', Array.from({ length: 500 }, (_, i) => rec({ title: `t${i}` }))); a.engine.put('sessions', Array.from({ length: 2000 }, (_, i) => rec({ title: `s${i}`, status: 'completed' }))); await a.engine.start(); const b = device(acc); await b.engine.start(); b.calls.length = 0; b.rowsRead.n = 0; return { acc, a, b } }
  it('nothing changed: one small question, no records', async () => { const { b } = await big(); for (let i = 0; i < 3; i++) b.engine.poll(); await b.engine.flush(); expect(new Set(b.calls)).toEqual(new Set(['state ', 'list sessions'])); b.calls.length = 0; b.rowsRead.n = 0; await b.engine.refresh(); expect(b.rowsRead.n).toBeLessThan(10) })
  it('one edit, one new and one deleted record reach the other device without reading everything again', async () => {
    const { a, b } = await big(), [x, y] = a.engine.list('tasks'); a.edit('tasks', x.id, { notes: 'new' }); a.engine.remove('tasks', [y.id]); const z = a.add('tasks', { title: 'z' }); await a.engine.flush(); await b.engine.poll()
    expect(b.engine.item('tasks', x.id)!.notes).toBe('new'); expect(b.engine.item('tasks', y.id)).toBeUndefined(); expect(b.engine.item('tasks', z.id)).toBeDefined(); expect(b.engine.list('tasks')).toHaveLength(500); expect(b.rowsRead.n).toBeLessThan(25); expect(b.calls).not.toContain('list goals')
  })
  it('the status stays "saved" during a quiet look, and a lost connection shows at once', async () => { const { b } = await big(), seen: string[] = []; const p = b.engine.poll(); seen.push(b.engine.overview().status); await p; expect(seen).toEqual(['saved']); b.engine.lost(); expect(b.engine.overview().status).toBe('offline'); await b.engine.refresh(); expect(b.engine.overview().status).toBe('saved') })
  it('a record that vanished here without a note is found and brought back', async () => { const { b } = await big(), l = JSON.parse(b.store.get('tasks')!) as unknown[]; b.store.set('tasks', JSON.stringify(l.slice(5))); await b.engine.poll(); expect(b.engine.list('tasks')).toHaveLength(500) })
  it('a note without its record (the page died in between) does not block saving for ever', async () => { const { acc, b } = await big(); b.store.set('pending', JSON.stringify({ 'tasks:ghost': { kind: 'create' } })); b.add('goals', { title: 'g' }); await b.engine.flush(); expect(b.engine.overview()).toMatchObject({ status: 'saved', pending: 0 }); expect(acc.tables.goals.size).toBe(1) })
  it('the first visit shows records page by page, and a broken first visit is finished later', async () => { const { acc } = await big(), c = device(acc); c.net.fault = (op, l) => op === 'list' && l === 'sessions' ? 'before' : null; await c.engine.start(); expect(c.engine.list('tasks')).toHaveLength(500); expect(c.engine.overview()).toMatchObject({ loaded: false, status: 'offline' }); c.net.fault = up; await c.engine.flush(); expect(c.engine.list('sessions')).toHaveLength(2000); expect(c.engine.overview().loaded).toBe(true) })
})

describe('the same setting on two devices', () => {
  const two = async () => { const acc = new Account(); let clock = 0; const now = () => Date.parse(acc.now()) + clock, a = device(acc, { now }), b = device(acc, { now }); await a.engine.start(); await b.engine.start(); return { acc, a, b, pass: (ms: number) => { clock += ms } } }
  const set = (x: ReturnType<typeof device>, p: object) => x.engine.setSettings({ ...x.engine.settings(), ...p })
  it('an old offline choice does not undo a newer one from another device, and the person is told', async () => {
    const { acc, a, b } = await two(); b.net.fault = down; set(b, { theme: 'dark', name: 'B' }); await b.engine.flush(); acc.version(); set(a, { theme: 'system' }); await a.engine.flush(); b.net.fault = up; await b.engine.refresh()
    expect(acc.settings).toMatchObject({ theme: 'system', name: 'B' }); expect(b.engine.settings()).toMatchObject({ theme: 'system', name: 'B' }); expect(b.notices).toEqual([{ type: 'setting', title: 'theme' }]); expect(b.engine.overview()).toMatchObject({ status: 'saved', pending: 0 })
  })
  it('a newer offline choice wins over an older one', async () => { const { acc, a, b, pass } = await two(); b.net.fault = down; set(a, { theme: 'system' }); await a.engine.flush(); pass(60_000); set(b, { theme: 'dark' }); b.net.fault = up; await b.engine.refresh(); expect(acc.settings.theme).toBe('dark'); expect(b.notices).toEqual([]) })
  it('different reminder switches are combined', async () => { const { acc, a, b } = await two(), n = defaults.notifications; b.net.fault = down; set(b, { notifications: { ...n, sessions: false } }); set(a, { notifications: { ...n, dailySummary: true } }); await a.engine.flush(); b.net.fault = up; await b.engine.refresh(); expect(acc.settings.notifications).toEqual({ ...n, sessions: false, dailySummary: true }) })
  it('changing it back before it was sent leaves nothing to send', async () => { const { b } = await two(); set(b, { theme: 'dark' }); set(b, { theme: 'light' }); expect(b.engine.overview().pending).toBe(0) })
})

it('unsent work does not depend on the list: with the list gone, everything still arrives', async () => {
  const acc = new Account(), a = device(acc), x = a.add('tasks', { title: 'x' }), gone = a.add('tasks', { title: 'gone' }); await a.engine.start(); a.net.fault = down
  a.edit('tasks', x.id, { notes: 'typed offline' }); const y = a.add('tasks', { title: 'new offline' }); a.engine.remove('tasks', [gone.id]); a.store.delete('tasks')
  const b = device(acc, { kv: a.store }); expect(b.engine.list('tasks').map(t => t.title).sort()).toEqual(['new offline', 'x']); await b.engine.start()
  expect(acc.tables.tasks.get(x.id)!.notes).toBe('typed offline'); expect(acc.tables.tasks.has(y.id)).toBe(true); expect(acc.tables.tasks.has(gone.id)).toBe(false); expect(b.engine.overview()).toMatchObject({ status: 'saved', pending: 0 }); expect(b.engine.list('tasks')).toHaveLength(2)
})

it('undoing a deletion brings back the same record, sent or not', async () => {
  const acc = new Account(), a = device(acc), x = a.add('tasks', { title: 'x' }); await a.engine.start()
  const copy = a.engine.item('tasks', x.id)!
  a.engine.remove('tasks', [x.id]); a.engine.put('tasks', [copy]); expect(a.engine.overview().pending).toBe(0)
  a.engine.remove('tasks', [x.id]); await a.engine.flush(); expect(acc.tables.tasks.size).toBe(0)
  a.engine.put('tasks', [copy]); await a.engine.flush(); expect(acc.tables.tasks.get(x.id)!.title).toBe('x')
})
it('undoing while the deletion is on its way brings the record back in the account too', async () => {
  const acc = new Account(), a = device(acc), t = a.add('tasks', { title: 'precious' }); await a.engine.start(); const was = a.engine.item('tasks', t.id)!
  a.net.fault = op => { if (op === 'remove') a.engine.put('tasks', [was]); return null }; a.engine.remove('tasks', [t.id]); await a.engine.flush(); a.net.fault = up; await a.engine.flush(); await a.engine.refresh()
  expect(acc.tables.tasks.get(t.id)?.title).toBe('precious'); expect(a.engine.list('tasks')).toHaveLength(1); expect(a.engine.overview().pending).toBe(0)
})

it('a stopped engine writes nothing (after signing out)', async () => {
  const acc = new Account(), a = device(acc); await a.engine.start(); a.engine.stop(); a.add('tasks', { title: 'x' }); await a.engine.flush()
  expect(a.engine.list('tasks')).toEqual([]); expect(acc.tables.tasks.size).toBe(0)
})

/** Seeded, so a failure can be repeated. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

for (const old of [false, true]) it(`400 random runs: one device on a bad connection ends up identical, with no needless questions${old ? ' (database without sync_state)' : ''}`, async () => {
  for (let seed = 1; seed <= 400; seed++) {
    const r = dice(seed), acc = new Account(), kv = new Map<string, string>()
    const bad: Fault = () => r() < 0.3 ? (r() < 0.5 ? 'before' : 'after') : null
    let dev = device(acc, { kv, fault: bad, old }); await dev.engine.start()
    const jobs: Promise<void>[] = []
    for (let i = 0; i < 25; i++) {
      const c = r() < 0.3 ? 'subjects' as const : 'tasks' as const, list = dev.engine.list(c), x = list[Math.floor(r() * list.length)], q = r()
      if (!x || q < 0.35) dev.add(c, c === 'subjects' ? { name: `s${seed}-${i}` } : { title: `t${i}`, subjectId: dev.engine.list('subjects')[0]?.id })
      else if (q < 0.75) dev.edit(c, x.id, { [c === 'subjects' ? 'code' : 'notes']: `n${i}` })
      else if (c === 'tasks' || r() < 0.5) dev.engine.remove(c, [x.id])
      if (r() < 0.4) jobs.push(dev.engine.flush())
      if (r() < 0.3) await Promise.resolve()
      if (r() < 0.1) { dev.engine.stop(); dev = device(acc, { kv, fault: bad, old }); jobs.push(dev.engine.start()) }   // the page was reloaded
    }
    await Promise.all(jobs)
    const mine = dev.engine.list('tasks').map(t => [t.id, t.title, t.notes]).sort()
    dev.net.fault = up; for (let i = 0; i < 4; i++) await dev.engine.refresh()
    expect(dev.engine.overview(), `seed ${seed}`).toMatchObject({ pending: 0, conflicts: [] })
    expect(dev.engine.list('tasks').map(t => [t.id, t.title, t.notes]).sort(), `seed ${seed}`).toEqual(mine)
    for (const c of ['tasks', 'subjects'] as const) expect(new Map(dev.engine.list(c).map(x => [x.id, x])), `seed ${seed}`).toEqual(acc.tables[c])
    expect(dev.notices, `seed ${seed}`).toEqual([])
  }
})

for (const old of [false, true]) it(`300 random runs: three devices agree in the end, and every text typed still exists somewhere${old ? ' (database without sync_state)' : ''}`, async () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = dice(seed + 9000), acc = new Account(), bad: Fault = () => r() < 0.2 ? (r() < 0.5 ? 'before' : 'after') : null
    const devs = [0, 1, 2].map(() => device(acc, { fault: bad, old })), last = new Map<string, string>(), deleted = new Set<string>()
    for (let i = 0; i < 4; i++) devs[0].engine.put('tasks', [rec({ title: `t${i}`, notes: 'start', priority: 'low' })])
    for (const x of devs) await x.engine.start()
    for (let i = 0; i < 30; i++) {
      const x = devs[Math.floor(r() * 3)], list = x.engine.list('tasks'), t = list[Math.floor(r() * list.length)]
      if (t && r() < 0.6) { const text = `d${devs.indexOf(x)}-${i}`; if (r() < 0.12) { x.engine.remove('tasks', [t.id]); deleted.add(t.id) } else x.edit('tasks', t.id, r() < 0.7 ? { notes: text } : { priority: 'high' }); if (x.engine.item('tasks', t.id)?.notes === text) last.set(`${devs.indexOf(x)}:${t.id}`, text) }
      if (r() < 0.5) await x.engine.flush(); if (r() < 0.2) await x.engine.refresh()
    }
    devs.forEach(x => { x.net.fault = up })
    for (let i = 0; i < 4; i++) for (const x of devs) await x.engine.refresh()
    for (const x of devs) { expect(x.engine.overview().pending, `seed ${seed}`).toBe(0); expect(new Map(x.engine.list('tasks').map(t => [t.id, t])), `seed ${seed}`).toEqual(acc.tables.tasks) }
    // The newest text of the last device to write is either in the account or waiting for a decision, unless someone who had seen it replaced it.
    for (const t of acc.tables.tasks.values()) {
      const texts = devs.flatMap((_, i) => last.has(`${i}:${t.id}`) ? [last.get(`${i}:${t.id}`)!] : [])
      const kept = new Set([t.notes, ...devs.flatMap(x => x.engine.overview().conflicts.filter(k => k.id === t.id).map(k => k.mine.notes))])
      // (Someone deleted it on purpose, and another device kept its own copy: then only agreement counts.)
      if (texts.length && !deleted.has(t.id)) expect(texts.some(x => kept.has(x)), `seed ${seed}`).toBe(true)
    }
  }
})

it('importing thousands of records does not re-read the unsent work for every single one', async () => {
  const acc = new Account(), a = device(acc); await a.engine.start()
  const uid = '11111111-0000-4000-8000-000000000001', at = '2026-01-01T00:00:00.000Z', make = (k: string, more: object) => Array.from({ length: 2000 }, (_, i) => ({ id: `${k}${i}`, origin: 'user', createdAt: at, updatedAt: at, title: `${k} ${i}`, ...more }))
  let reads = 0; const get = a.store.get.bind(a.store); a.store.get = k => { if (k === 'pending') reads++; return get(k) }
  const repos = accountRepositories(a.engine, uid), tasks = make('t', { priority: 'low', category: 'reading', completed: false }), sessions = make('s', { date: '2026-01-01', plannedMinutes: 50, actualSeconds: 1, status: 'completed' })
  expect(await repos.tasks.seed([...tasks, tasks[0]] as never)).toBe(2000); expect(await repos.sessions.seed(sessions as never)).toBe(2000); expect(await repos.tasks.seed(tasks as never)).toBe(0)   // (twice in the file, or already there: added once)
  expect(reads).toBeLessThan(40)
  await a.engine.flush(); expect([acc.tables.tasks.size, acc.tables.sessions.size, a.engine.overview().pending]).toEqual([2000, 2000, 0])
})

it('one record the account refuses is found among hundreds without sending them one by one', async () => {
  const acc = new Account(), a = device(acc), insert = a.net; for (let i = 0; i < 400; i++) a.add('tasks', { title: `t${i}`, subjectId: undefined })
  const bad = a.engine.list('tasks')[123].id; let sending: string[] = []
  a.onInsert = ids => { sending = ids }; insert.fault = op => op === 'insert' && sending.includes(bad) ? { status: 400, code: '23514' } : null
  await a.engine.start(); expect(acc.tables.tasks.size).toBe(399); expect(a.engine.overview()).toMatchObject({ status: 'problem', pending: 1 }); expect(a.calls.filter(c => c.startsWith('insert')).length).toBeLessThan(25)
})

describe('a form that was open while another device changed the record', () => {
  const start = async () => { const acc = new Account(), a = device(acc), b = device(acc); const t = a.add('tasks', { title: 'essay', notes: '', priority: 'low' }); await a.engine.start(); await b.engine.start(); const seen = structuredClone(a.engine.item('tasks', t.id)!); return { acc, a, b, id: t.id, seen } }
  it('keeps what the other device wrote in another field', async () => {
    const { acc, a, b, id, seen } = await start(); b.edit('tasks', id, { notes: 'from B' }); await b.engine.flush(); await a.engine.refresh()
    a.engine.amend('tasks', seen, { ...seen, title: 'essay', notes: '', priority: 'urgent' }); await a.engine.flush()
    expect(acc.tables.tasks.get(id)).toMatchObject({ notes: 'from B', priority: 'urgent' }); expect(a.notices).toEqual([])
  })
  it('asks when both changed the same field', async () => {
    const { acc, a, b, id, seen } = await start(); b.edit('tasks', id, { notes: 'from B' }); await b.engine.flush(); await a.engine.refresh()
    a.engine.amend('tasks', seen, { ...seen, notes: 'from A' }); await a.engine.flush(); expect(acc.tables.tasks.get(id)!.notes).toBe('from B'); const [q] = a.engine.overview().conflicts; expect(q).toMatchObject({ id, fields: ['notes'] })
    a.engine.resolve(q.key, 'mine'); await a.engine.flush(); expect(acc.tables.tasks.get(id)!.notes).toBe('from A')
  })
})

describe('many records with the same change go together', () => {
  const many = async (n = 250) => { const acc = new Account(), a = device(acc); const ids = Array.from({ length: n }, (_, i) => a.add('tasks', { title: `t${i}`, completed: true }).id); await a.engine.start(); a.calls.length = 0; return { acc, a, ids } }
  it('clearing a long list takes a few requests, and leaves alone what another device changed', async () => {
    const { acc, a, ids } = await many(), b = device(acc); await b.engine.start(); b.edit('tasks', ids[7], { title: 'still needed' }); await b.engine.flush()
    a.engine.remove('tasks', ids); await a.engine.flush()
    expect([...acc.tables.tasks.values()].map(t => t.title)).toEqual(['still needed']); expect(a.engine.list('tasks')).toHaveLength(1); expect(a.notices).toEqual([{ type: 'kept', title: 'still needed' }]); expect(a.engine.overview().pending).toBe(0); expect(a.calls.length).toBeLessThan(12)
  })
  it('a lost answer, an undo in the middle and an edit in the middle lose nothing', async () => {
    const { acc, a, ids } = await many(120); let first = true; a.net.fault = op => op === 'many' && first ? (first = false, 'after') : null
    a.engine.remove('tasks', ids); await a.engine.flush(); expect(a.engine.overview().status).toBe('offline'); await a.engine.flush(); expect(acc.tables.tasks.size).toBe(0); expect(a.engine.overview().pending).toBe(0)
    const x = await many(20), was = x.a.engine.list('tasks'); x.a.net.fault = op => { if (op === 'many' && x.a.engine.list('tasks').length === 0) x.a.engine.put('tasks', was); return null }
    x.a.engine.remove('tasks', x.ids); await x.a.engine.flush(); expect(x.acc.tables.tasks.size).toBe(20); expect(x.a.engine.overview().pending).toBe(0)
    const y = await many(20); y.a.net.fault = op => { if (op === 'many' && y.a.engine.item('tasks', y.ids[3])!.title === 't3') y.a.edit('tasks', y.ids[3], { title: 'renamed meanwhile' }); return null }
    y.a.engine.put('tasks', y.a.engine.list('tasks').map(t => ({ ...t, priority: 'high' }))); await y.a.engine.flush(); expect(y.acc.tables.tasks.get(y.ids[3])).toMatchObject({ title: 'renamed meanwhile', priority: 'high' }); expect([...y.acc.tables.tasks.values()].every(t => t.priority === 'high')).toBe(true)
  })
  it('server times are compared to the millionth of a second', () => { const t = '2026-12-21T10:00:00'; expect(micros(`${t}.62+00:00`)).toBeLessThan(micros(`${t}.620001+00:00`)); expect(micros(`${t}.5+00:00`)).toBeGreaterThan(micros(`${t}.499999+00:00`)); expect(micros(`${t}+00:00`)).toBe(micros('2026-12-21T15:30:00+05:30')) })
})

it('settings the account refuses are set back and mentioned once, instead of "Offline" for ever', async () => {
  const acc = new Account(), a = device(acc); await a.engine.start(); a.net.fault = (op, c) => op === 'update' && c === 'settings' ? { status: 400, code: '23514' } : null
  a.engine.setSettings({ ...a.engine.settings(), dayStartHour: 20, dayEndHour: 12 }); await a.engine.flush(); await a.engine.flush()
  expect(a.engine.overview()).toMatchObject({ status: 'saved', pending: 0 }); expect(a.engine.settings()).toMatchObject({ dayStartHour: 7, dayEndHour: 22 }); expect(a.notices).toEqual([{ type: 'refused', title: 'dayStartHour' }])
  a.net.fault = () => 'before'; a.engine.setSettings({ ...a.engine.settings(), theme: 'dark' }); await a.engine.flush(); expect(a.engine.overview().status).toBe('offline'); a.net.fault = up; await a.engine.flush(); expect(acc.settings.theme).toBe('dark')
})

/** Everyone writes to a field of their own, so nothing may clash and nobody's last word may be missing at the end. */
for (const old of [false, true]) it(`300 random runs: two tabs and another device, packets, undo and forms left open: nobody's last word is lost${old ? ' (database without sync_state)' : ''}`, async () => {
  const { accountStorage } = await import('../../src/services/storage'), FIELDS = ['notes', 'category', 'dueTime']
  let asked0 = 0, words = 0
  for (let seed = 1; seed <= Number(process.env.RUNS ?? 300); seed++) {
    const r = dice(seed + 70_000), pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)], acc = new Account(), bad: Fault = () => r() < 0.15 ? (r() < 0.5 ? 'before' : 'after') : null
    const disk = new Map<string, string>(); vi.stubGlobal('localStorage', { get length() { return disk.size }, key: (i: number) => [...disk.keys()][i], getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => disk.set(k, v), removeItem: (k: string) => disk.delete(k) })
    const wiped = new Set<string>(), del = acc.tables.tasks.delete.bind(acc.tables.tasks); acc.tables.tasks.delete = k => { wiped.add(k); return del(k) }   // (asking is right when a record went and somebody else brought back an old copy)
    let turn: Promise<unknown> = Promise.resolve(); const exclusive = <T,>(job: () => Promise<T>) => { const p = turn.then(job, job); turn = p.catch(() => 0); return p as Promise<T> }
    const tab = () => device(acc, { fault: bad, old, storage: accountStorage(`p${seed}`, ['tasks']), exclusive }), devs = [tab(), tab(), device(acc, { fault: bad, old })]
    devs[0].engine.put('tasks', Array.from({ length: 12 }, (_, i) => rec({ title: `t${i}`, notes: 'start' }))); for (const x of devs) await x.engine.start(); for (const x of devs) await x.engine.refresh()
    const word = new Map<string, string>(), forms: { d: number; seen: Rec }[] = [], jobs: Promise<unknown>[] = []
    for (let i = 0; i < 40; i++) {
      const d = Math.floor(r() * 3), x = devs[d], f = FIELDS[d], list = x.engine.list('tasks'), t = pick(list), v = `${d}-${i}`, q = r(); if (!t) continue
      const say = (ids: string[]) => ids.forEach(id => { if (x.engine.item('tasks', id)?.[f] === v) word.set(`${id}:${f}`, v) })
      if (q < 0.35) { x.edit('tasks', t.id, { [f]: v }); say([t.id]) }
      else if (q < 0.5) forms.push({ d, seen: structuredClone(t) })
      else if (q < 0.65 && forms.length) { const o = forms.splice(Math.floor(r() * forms.length), 1)[0], y = devs[o.d], g = FIELDS[o.d]; if (y.engine.item('tasks', o.seen.id)?.[g] === o.seen[g]) { y.engine.amend('tasks', o.seen, { ...o.seen, [g]: v }); if (y.engine.item('tasks', o.seen.id)?.[g] === v) word.set(`${o.seen.id}:${g}`, v) } }
      else if (q < 0.8) { x.engine.put('tasks', list.slice(0, 7).map(y => ({ ...y, [f]: v }))); say(list.slice(0, 7).map(y => y.id)) }
      else if (d === 0) { const gone = list.slice(-6); x.engine.remove('tasks', gone.map(y => y.id)); if (r() < 0.7) jobs.push(x.engine.flush()); for (let k = Math.floor(r() * 12); k > 0; k--) await Promise.resolve(); const there = new Set(x.engine.list('tasks').map(y => y.id)); x.engine.put('tasks', gone.filter(y => !there.has(y.id)), true) }   // delete, and Undo at any moment
      if (r() < 0.5) jobs.push(x.engine.flush()); if (r() < 0.3) jobs.push(x.engine.refresh()); if (r() < 0.4) await Promise.resolve(); if (r() < 0.15) await Promise.all(jobs)
    }
    await Promise.all(jobs); devs.forEach(x => { x.net.fault = up }); for (let i = 0; i < 5; i++) for (const x of devs) await x.engine.retry()
    expect(acc.tables.tasks.size, `seed ${seed}: all are still there`).toBe(12); for (const x of devs) { expect(x.engine.overview().pending, `seed ${seed}`).toBe(0); expect(new Map(x.engine.list('tasks').map(t => [t.id, t])), `seed ${seed}`).toEqual(acc.tables.tasks) }
    for (const [k, v] of word) { const [id, f] = k.split(':'); const asked = devs.flatMap(x => x.engine.overview().conflicts.filter(q => q.id === id).map(q => q.mine[f])); expect([acc.tables.tasks.get(id)![f], ...asked], `seed ${seed}: ${k}`).toContain(v); words++; if (!wiped.has(id)) asked0 += asked.length }
  }
  expect(asked0 / words, 'almost nobody is asked without need (only: undone while the connection failed, and changed elsewhere)').toBeLessThan(0.005); vi.unstubAllGlobals()
})
