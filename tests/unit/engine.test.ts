import { describe, expect, it } from 'vitest'
import { Account, device, rec, type Fault } from '../support/world'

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
    for (let i = 0; i < 250; i++) a.add('tasks', { title: `t${i}`, subjectId: s.id })
    a.add('goals', { title: 'mine' })
    let k = 0; a.net.fault = op => op === 'insert' && ++k === 3 ? 'after' : k > 3 ? 'before' : null
    await a.engine.start()
    expect(a.engine.overview().status).toBe('offline'); expect(acc.tables.goals.size).toBe(0)
    a.net.fault = up; await a.engine.flush()
    expect([acc.tables.tasks.size, acc.tables.goals.size, a.engine.overview().pending]).toEqual([250, 1, 0])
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
  it('a failed first download changes nothing and never deletes local work', async () => {
    const acc = new Account(), a = device(acc); a.add('tasks', { title: 'x' }); await a.engine.start()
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

it('undoing a deletion brings back the same record, sent or not', async () => {
  const acc = new Account(), a = device(acc), x = a.add('tasks', { title: 'x' }); await a.engine.start()
  const copy = a.engine.item('tasks', x.id)!
  a.engine.remove('tasks', [x.id]); a.engine.put('tasks', [copy]); expect(a.engine.overview().pending).toBe(0)
  a.engine.remove('tasks', [x.id]); await a.engine.flush(); expect(acc.tables.tasks.size).toBe(0)
  a.engine.put('tasks', [copy]); await a.engine.flush(); expect(acc.tables.tasks.get(x.id)!.title).toBe('x')
})
it('a stopped engine writes nothing (after signing out)', async () => {
  const acc = new Account(), a = device(acc); await a.engine.start(); a.engine.stop(); a.add('tasks', { title: 'x' }); await a.engine.flush()
  expect(a.engine.list('tasks')).toEqual([]); expect(acc.tables.tasks.size).toBe(0)
})

/** Seeded, so a failure can be repeated. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

it('400 random runs: one device on a bad connection ends up identical, with no needless questions', async () => {
  for (let seed = 1; seed <= 400; seed++) {
    const r = dice(seed), acc = new Account(), kv = new Map<string, string>()
    const bad: Fault = () => r() < 0.3 ? (r() < 0.5 ? 'before' : 'after') : null
    let dev = device(acc, { kv, fault: bad }); await dev.engine.start()
    const jobs: Promise<void>[] = []
    for (let i = 0; i < 25; i++) {
      const c = r() < 0.3 ? 'subjects' as const : 'tasks' as const, list = dev.engine.list(c), x = list[Math.floor(r() * list.length)], q = r()
      if (!x || q < 0.35) dev.add(c, c === 'subjects' ? { name: `s${seed}-${i}` } : { title: `t${i}`, subjectId: dev.engine.list('subjects')[0]?.id })
      else if (q < 0.75) dev.edit(c, x.id, { [c === 'subjects' ? 'code' : 'notes']: `n${i}` })
      else if (c === 'tasks' || r() < 0.5) dev.engine.remove(c, [x.id])
      if (r() < 0.4) jobs.push(dev.engine.flush())
      if (r() < 0.3) await Promise.resolve()
      if (r() < 0.1) { dev.engine.stop(); dev = device(acc, { kv, fault: bad }); jobs.push(dev.engine.start()) }   // the page was reloaded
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

it('300 random runs: three devices agree in the end, and every text typed still exists somewhere', async () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = dice(seed + 9000), acc = new Account(), bad: Fault = () => r() < 0.2 ? (r() < 0.5 ? 'before' : 'after') : null
    const devs = [0, 1, 2].map(() => device(acc, { fault: bad })), last = new Map<string, string>()
    for (let i = 0; i < 4; i++) devs[0].engine.put('tasks', [rec({ title: `t${i}`, notes: 'start', priority: 'low' })])
    for (const x of devs) await x.engine.start()
    for (let i = 0; i < 30; i++) {
      const x = devs[Math.floor(r() * 3)], list = x.engine.list('tasks'), t = list[Math.floor(r() * list.length)]
      if (t && r() < 0.6) { const text = `d${devs.indexOf(x)}-${i}`; x.edit('tasks', t.id, r() < 0.7 ? { notes: text } : { priority: 'high' }); if (x.engine.item('tasks', t.id)!.notes === text) last.set(`${devs.indexOf(x)}:${t.id}`, text) }
      if (r() < 0.5) await x.engine.flush(); if (r() < 0.2) await x.engine.refresh()
    }
    devs.forEach(x => { x.net.fault = up })
    for (let i = 0; i < 4; i++) for (const x of devs) await x.engine.refresh()
    for (const x of devs) { expect(x.engine.overview().pending, `seed ${seed}`).toBe(0); expect(new Map(x.engine.list('tasks').map(t => [t.id, t])), `seed ${seed}`).toEqual(acc.tables.tasks) }
    // The newest text of the last device to write is either in the account or waiting for a decision, unless someone who had seen it replaced it.
    for (const t of acc.tables.tasks.values()) {
      const texts = devs.flatMap((_, i) => last.has(`${i}:${t.id}`) ? [last.get(`${i}:${t.id}`)!] : [])
      const kept = new Set([t.notes, ...devs.flatMap(x => x.engine.overview().conflicts.filter(k => k.id === t.id).map(k => k.mine.notes))])
      if (texts.length) expect(texts.some(x => kept.has(x)), `seed ${seed}`).toBe(true)
    }
  }
})
