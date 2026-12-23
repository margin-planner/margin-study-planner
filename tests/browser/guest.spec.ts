import { readFileSync } from 'node:fs'
import { expect, test } from './test'
import { go, quickAdd, stored, visit } from './helpers'

test('tasks: add, edit, finish, undo, delete, undo, reload', async ({ page }) => {
  await visit(page, 'tasks'); await quickAdd(page, 'Essay')
  await page.getByRole('checkbox', { name: 'Complete: Essay' }).click(); await expect(page.getByText('Completed “Essay”')).toBeVisible(); await page.getByRole('button', { name: 'Undo' }).click(); await expect(page.getByRole('checkbox', { name: 'Complete: Essay' })).toBeVisible()
  await page.getByRole('button', { name: /^Essay/ }).click(); await page.getByLabel('Notes').fill('three sources'); await page.getByLabel('How long will it take?').selectOption('60'); await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('button', { name: /^Essay.*1h/ }).click(); await expect(page.getByLabel('Notes')).toHaveValue('three sources'); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await expect(page.getByRole('checkbox', { name: 'Complete: Essay' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).last().click(); await go(page, 'tasks'); await expect(page.getByRole('checkbox', { name: 'Complete: Essay' })).toBeVisible(); expect(await stored(page, 'tasks')).toMatchObject([{ notes: 'three sources', estimateMinutes: 60 }])
})
test('repeating tasks: finishing makes one next, undoing takes it back, skipping moves on', async ({ page }) => {
  await visit(page, 'tasks'); await page.getByRole('button', { name: 'New task' }).first().click(); await page.getByLabel('Title').fill('Flashcards'); await page.getByLabel('Repeats').selectOption('daily'); await page.getByRole('button', { name: 'Add task' }).click()
  const all = async () => ((await stored(page, 'tasks')) as { completed: boolean; dueDate: string }[]).map(t => t.completed), box = page.getByRole('checkbox', { name: 'Complete: Flashcards' })
  await box.click(); await expect(page.getByText(/Next one: tomorrow/)).toBeVisible(); await expect.poll(all).toEqual([true, false])
  await page.getByRole('button', { name: 'Undo' }).click(); await expect.poll(all).toEqual([false]); await box.click(); await expect.poll(all).toEqual([true, false])
  const before = (await stored(page, 'tasks'))[1].dueDate; await page.getByRole('button', { name: /^Flashcards.*Tomorrow/ }).click(); await page.getByRole('button', { name: 'Skip this time' }).click(); await expect.poll(async () => (await stored(page, 'tasks'))[1].dueDate > before).toBe(true); expect(await stored(page, 'tasks')).toHaveLength(2)
})
test('subjects: a deleted subject can be brought back with its links; the timetable warns about overlaps', async ({ page }) => {
  await visit(page, 'subjects'); await page.getByRole('button', { name: 'New subject' }).first().click(); await page.getByLabel('Name', { exact: true }).fill('Physics'); await page.getByRole('button', { name: 'Add subject' }).click()
  await go(page, 'timetable'); for (const t of ['Lecture', 'Lab']) { await page.getByRole('button', { name: 'Add slot' }).click(); await page.getByLabel('Title').fill(t); await page.getByLabel('Subject').selectOption({ label: 'Physics' }); if (t === 'Lab') await expect(page.getByText(/Overlaps with “Lecture”/)).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'Add slot' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0) }
  await expect(page.getByText('2 overlapping items')).toBeVisible()
  await go(page, 'subjects'); await page.getByRole('button', { name: /Physics/ }).click(); await page.getByRole('button', { name: 'Delete subject' }).click(); await page.getByRole('button', { name: 'Delete subject' }).last().click()
  await expect.poll(async () => (await stored(page, 'timetable'))[0].subjectId).toBeUndefined(); await page.getByRole('button', { name: 'Undo' }).click(); await expect.poll(async () => { const [s] = await stored(page, 'subjects'); return (await stored(page, 'timetable')).every((x: { subjectId?: string }) => s && x.subjectId === s.id) }).toBe(true)
})
test('H7: a daily goal starts again the next day and remembers yesterday', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T10:00:00') }); await visit(page, 'goals'); await page.getByRole('button', { name: 'New goal' }).click(); await page.getByLabel('Goal', { exact: true }).fill('Read 20 pages'); await page.getByRole('radio', { name: 'daily' }).click(); await page.getByLabel('Progress', { exact: true }).fill('20'); await page.getByLabel('Target').fill('20'); await page.getByRole('button', { name: 'Add goal' }).click()
  await expect.poll(async () => (await stored(page, 'goals'))[0]?.completed).toBe(true)
  await page.clock.setSystemTime(new Date('2026-12-22T08:00:00')); await page.clock.runFor(31_000)
  await expect(page.getByText('0/20')).toBeVisible(); await expect(page.getByText('Reached last time')).toBeVisible()
})
test('M2 and M3: sample data and discarded timers leave my own timer and plans alone', async ({ page }) => {
  await visit(page, 'sessions', { sample: true }); const planned = async () => ((await stored(page, 'sessions')) as { status: string }[]).filter(s => s.status === 'planned').length, before = await planned()
  await page.getByRole('button', { name: 'Start timer' }).click(); await expect(page.getByRole('timer')).toBeVisible(); await page.getByRole('button', { name: 'Discard' }).click(); await expect.poll(planned).toBe(before)
  await page.getByRole('button', { name: 'Start timer' }).click(); await expect(page.getByRole('timer')).toBeVisible(); await go(page, 'preferences'); await page.getByRole('button', { name: 'Remove sample data' }).click(); await page.getByRole('button', { name: 'Remove', exact: true }).click(); await expect(page.getByText(/Removed \d+ sample/)).toBeVisible()
  await go(page, 'sessions'); await expect(page.getByRole('timer')).toBeVisible()
})
test('the timer survives a reload and logs its time', async ({ page }) => {
  await visit(page, 'sessions'); await page.getByRole('button', { name: 'Start timer' }).click(); await expect(page.getByRole('timer')).toBeVisible()
  await page.evaluate(() => { const k = 'margin:v1:timer', o = JSON.parse(localStorage[k]); o.data.startedAt -= 25 * 60_000; localStorage[k] = JSON.stringify(o) }); await go(page, 'sessions'); await expect(page.getByRole('timer')).toContainText('25:'); await page.getByRole('button', { name: /Finish/ }).click()
  await expect(page.getByRole('cell', { name: '25m' })).toBeVisible(); await go(page, 'analytics'); await expect(page.getByText('25m').first()).toBeVisible()
})
test('events: a wrong time is explained, an exam shows in the month and lifts its subject on Overview', async ({ page }) => {
  await visit(page, 'calendar'); await page.getByRole('button', { name: 'New event' }).click(); await page.getByLabel('Title').fill('Physics final'); await page.getByLabel('Type', { exact: true }).selectOption('exam'); await page.getByLabel('Starts').fill('11:00'); await page.getByRole('button', { name: 'Add event' }).click(); await expect(page.getByRole('alert')).toContainText('after the start'); await page.getByLabel('Ends').fill('12:30'); await page.getByRole('button', { name: 'Add event' }).click()
  await expect(page.getByRole('button', { name: 'Physics final' })).toBeVisible(); await go(page, 'overview'); await expect(page.getByText('Physics final').first()).toBeVisible()
})
test('backup: download, reset, import; importing twice adds nothing; bad files are refused', async ({ page }) => {
  await visit(page, 'preferences', { sample: true }); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'), count = (Object.values(JSON.parse(text).data) as unknown[][]).flat().length
  await page.getByRole('button', { name: 'Reset all data' }).click(); await page.getByRole('button', { name: 'Delete everything' }).click(); await expect(page.getByText('All data deleted')).toBeVisible()
  const pick = (name: string, body: string) => page.getByTestId('import-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) })
  await pick('b.json', text); await page.getByRole('button', { name: `Add ${count} items` }).click(); await expect(page.getByText(`Added ${count} items`)).toBeVisible(); await pick('b.json', text); await expect(page.getByRole('button', { name: 'Nothing to add' })).toBeDisabled(); await page.getByRole('button', { name: 'Cancel' }).click()
  await pick('x.json', '{"app":"other"}'); await expect(page.getByText("That file isn't a Margin backup.")).toBeVisible()
  await pick('evil.json', JSON.stringify({ app: 'margin', version: 1, data: { tasks: [{ id: '1', title: 5 }] } })); await expect(page.getByText('1 not valid, so left out:')).toBeVisible()
})
test('problem report: can be copied and holds nothing from the planner', async ({ page, browserName }) => {
  await visit(page, 'tasks'); await quickAdd(page, 'secret plan'); await page.evaluate(() => { void Promise.reject(new TypeError('secret plan')) }); await expect.poll(async () => (await stored(page, 'problems'))?.length).toBe(1); await go(page, 'preferences')   // (the browser reports a rejection a moment later)
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { (window as { copied?: string }).copied = t } } }) }); await page.getByRole('button', { name: 'Copy', exact: true }).click(); await expect(page.getByText('Report copied')).toBeVisible()
  const t = await page.evaluate(() => (window as { copied?: string }).copied!); expect(t).toMatch(/^Margin 2\.0\.0/); expect(t, browserName).toContain('crash TypeError'); expect(t).not.toContain('secret')
})
test('calendar file: import once, never twice', async ({ page }) => {
  await visit(page, 'preferences'); const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a@x\r\nDTSTART:20261222T093000\r\nDTEND:20261222T110000\r\nSUMMARY:Chemistry midterm\r\nEND:VEVENT\r\nEND:VCALENDAR'
  const pick = async () => { await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import' }).last().click()]); await page.getByTestId('import-file').setInputFiles({ name: 'c.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) }) }
  await pick(); await page.getByRole('button', { name: 'Add 1 item' }).click(); await expect.poll(async () => (await stored(page, 'events'))?.length).toBe(1); expect((await stored(page, 'events'))[0]).toMatchObject({ type: 'exam', start: '09:30' }); await pick(); await expect(page.getByRole('button', { name: 'Nothing to add' })).toBeVisible()
})
test('onboarding sets up subjects and a first task, clears the demo, and shows once', async ({ page }) => {
  await visit(page, 'overview', { sample: true, welcome: true }); const d = page.getByRole('dialog', { name: 'Set up your planner' }); await expect(d).toBeVisible(); await d.getByLabel('What are you studying?').fill('Physics, Maths'); await d.getByRole('button', { name: 'Next' }).click(); await d.getByLabel("What's due next?").fill('Lab report'); await d.getByRole('button', { name: 'Next' }).click(); await d.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByRole('heading', { name: 'What should I do now?' }).locator('..')).toContainText('Lab report'); expect((await stored(page, 'subjects')).map((s: { name: string }) => s.name)).toEqual(['Physics', 'Maths']); await go(page, 'overview'); await page.waitForTimeout(1200); await expect(d).toHaveCount(0)
})
test('onboarding can be skipped and keeps the demo', async ({ page }) => { await visit(page, 'overview', { sample: true, welcome: true }); await page.getByRole('button', { name: 'Skip and look around' }).click(); expect((await stored(page, 'tasks')).length).toBe(18); await go(page, 'overview'); await page.waitForTimeout(1200); await expect(page.getByRole('dialog')).toHaveCount(0) })
test('guest tabs show each other\'s changes', async ({ page, context }) => { await visit(page, 'tasks'); const two = await context.newPage(); await go(two, 'tasks'); await quickAdd(page, 'from tab one'); await expect(two.getByText('from tab one')).toBeVisible() })
test('a stray click or Escape does not throw away what was typed', async ({ page }) => {
  await visit(page, 'tasks'); const d = page.getByRole('dialog'); await page.getByRole('button', { name: 'New task' }).first().click(); await page.keyboard.press('Escape'); await expect(d).toHaveCount(0)   // nothing typed: closes at once
  await page.getByRole('button', { name: 'New task' }).first().click(); await d.getByLabel('Title').fill('A long thought'); await page.mouse.click(5, 5); await expect(d.getByText('Discard what you typed?')).toBeVisible(); await d.getByRole('button', { name: 'Keep editing' }).click(); await expect(d.getByLabel('Title')).toHaveValue('A long thought')
  await page.keyboard.press('Escape'); await d.getByRole('button', { name: 'Discard' }).click(); await expect(d).toHaveCount(0); await page.getByRole('button', { name: 'New task' }).first().click(); await expect(d.getByLabel('Title')).toHaveValue(''); await d.getByLabel('Title').fill('x'); await d.getByRole('button', { name: 'Cancel' }).click(); await expect(d).toHaveCount(0)
})
test('dialogs on top of each other: Escape closes one, and the page scrolls again when all are closed', async ({ page }) => {
  await visit(page, 'subjects', { sample: true }); const card = page.getByRole('button', { name: /Calculus II/ }).first(), dialogs = page.getByRole('dialog'); await card.click()
  await page.getByRole('button', { name: 'Edit subject' }).click(); await expect(dialogs).toHaveCount(2); await expect(page.getByLabel('Name', { exact: true })).toBeFocused(); await page.keyboard.press('Escape'); await expect(dialogs).toHaveCount(1); await expect(page.getByRole('button', { name: 'Edit subject' })).toBeVisible()
  await dialogs.getByRole('checkbox').first().click(); await page.keyboard.press('Escape'); await expect(dialogs).toHaveCount(0)   // ticking a task off is not "typing"
  await card.click(); await page.getByRole('button', { name: 'Delete subject' }).click(); await dialogs.last().getByRole('button', { name: 'Delete subject' }).click(); await expect(dialogs).toHaveCount(0); expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
})
test('forms: unusual but valid numbers can be saved, half a date is not lost silently, a chosen priority is not thrown away', async ({ page }) => {
  await page.addInitScript(() => { if (location.protocol !== 'about:' && !localStorage.getItem('margin:v1:sessions')) localStorage.setItem('margin:v1:sessions', JSON.stringify({ v: 1, savedAt: '', data: [{ id: crypto.randomUUID(), title: 'odd one', date: '2026-01-05', plannedMinutes: 37, actualSeconds: 100_000, status: 'completed', completedAt: '2026-01-05T10:00:00.000Z', origin: 'user', createdAt: '2026-01-05T10:00:00.000Z', updatedAt: '2026-01-05T10:00:00.000Z' }] })) })
  await visit(page, 'sessions'); await page.getByRole('button', { name: 'odd one' }).click(); await page.getByLabel('What will you work on?').fill('renamed'); await page.getByRole('button', { name: 'Save changes' }).click(); await expect(page.getByRole('button', { name: 'renamed' })).toBeVisible(); expect((await stored(page, 'sessions'))[0]).toMatchObject({ plannedMinutes: 37, actualSeconds: 100_000 })
  await go(page, 'tasks'); await page.getByRole('button', { name: 'New task' }).first().click(); await page.getByRole('radio', { name: 'urgent' }).click(); await page.keyboard.press('Escape'); await expect(page.getByText('Discard what you typed?')).toBeVisible(); await page.getByRole('button', { name: 'Keep editing' }).click()
  await page.getByLabel('Title').fill('dated'); const due = page.getByLabel('Due date'); await due.fill(''); await due.focus(); await page.keyboard.type('12')   // only the first part
  if (await due.evaluate(e => (e as HTMLInputElement).validity.badInput)) { await page.getByRole('button', { name: 'Add task' }).click(); await expect(page.getByRole('alert')).toContainText('only half filled in') }
})
test('Back closes a dialog, asks before throwing away what was typed, and then goes back as usual', async ({ page }) => {
  await visit(page, 'overview'); await page.evaluate(() => { location.hash = 'tasks' }); await expect(page.locator('h1')).toHaveText('Tasks'); const add = page.getByRole('button', { name: 'New task' }).first(), d = page.getByRole('dialog'), back = () => page.evaluate(() => history.back())
  await add.click(); await expect(d).toBeVisible(); await back(); await expect(d).toHaveCount(0); await expect(page.locator('h1')).toHaveText('Tasks')
  await add.click(); await page.getByLabel('Title').fill('long text'); await back(); await expect(page.getByText('Discard what you typed?')).toBeVisible(); await expect(page.getByLabel('Title')).toHaveValue('long text'); await back(); await expect(d).toBeVisible(); await page.getByRole('button', { name: 'Keep editing' }).click()
  await page.getByRole('button', { name: 'Add task' }).click(); await expect(d).toHaveCount(0); await expect(page.getByRole('checkbox', { name: 'Complete: long text' })).toBeVisible()
  await add.click(); await page.getByRole('button', { name: 'Cancel' }).click(); await expect(d).toHaveCount(0); await page.waitForTimeout(200); await back(); await expect(page.locator('h1')).not.toHaveText('Tasks'); expect(page.url()).toMatch(/#overview$/)   // closed in other ways: no extra press needed
  await page.evaluate(() => history.forward()); await expect(page.locator('h1')).toHaveText('Tasks'); await expect(d).toHaveCount(0)
  await page.keyboard.press('Control+k'); await expect(page.getByRole('combobox', { name: 'Search' })).toBeVisible(); await back(); await expect(page.getByRole('combobox', { name: 'Search' })).toHaveCount(0); await expect(page.locator('h1')).toHaveText('Tasks')
  await add.click(); await page.reload(); await expect(page.locator('h1')).toHaveText('Tasks'); await expect(d).toHaveCount(0)
})
test('a mistyped year is refused, because no other device could read it', async ({ page }) => {
  await visit(page, 'tasks'); await page.getByRole('button', { name: 'New task' }).first().click(); await page.getByLabel('Title').fill('essay'); for (const y of ['0026-01-05', '2201-01-05']) { await page.getByLabel('Due date').fill(y); await page.getByRole('button', { name: 'Add task' }).click(); await expect(page.getByRole('alert')).toContainText('Check the year') }
  await page.getByLabel('Due date').fill('2027-01-05'); await page.getByRole('button', { name: 'Add task' }).click(); await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('long texts without a space, like a pasted link, never stretch a page', async ({ page }) => {
  test.slow(); const link = 'https://school.example/' + 'a1b2c3d4'.repeat(22), wide: string[] = []
  await page.addInitScript(W => { if (location.protocol === 'about:' || localStorage.getItem('margin:v1:tasks')) return; const at = new Date().toISOString(), n = new Date(), day = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`, b = { origin: 'user', createdAt: at, updatedAt: at }, put = (k: string, d: unknown) => localStorage.setItem('margin:v1:' + k, JSON.stringify({ v: 1, savedAt: '', data: d })), S = W.slice(0, 80), id = () => crypto.randomUUID()
    put('subjects', [{ ...b, id: 's', name: S, code: S.slice(0, 40), description: W + W, color: '#112233', weeklyTargetMinutes: 10080 }]); put('tasks', [{ ...b, id: id(), subjectId: 's', title: W, notes: W, priority: 'urgent', category: 'exam-prep', dueDate: day, dueTime: '23:59', completed: false, estimateMinutes: 6000 }]); put('timetable', [{ ...b, id: id(), subjectId: 's', title: W, kind: 'class', weekday: n.getDay(), start: '00:00', end: '23:59', location: W }])
    put('events', [{ ...b, id: id(), subjectId: 's', title: W, type: 'exam', date: day, allDay: false, start: '09:00', end: '10:00', location: W, notes: W }]); put('sessions', [{ ...b, id: id(), subjectId: 's', title: W, date: day, plannedMinutes: 1440, actualSeconds: 604800, status: 'completed', completedAt: at }, { ...b, id: id(), title: W, date: day, plannedMinutes: 50, actualSeconds: 0, status: 'planned' }]); put('goals', [{ ...b, id: id(), subjectId: 's', title: W, period: 'long-term', target: 1e9, progress: 1, unit: S.slice(0, 40), completed: false, dueDate: day }]) }, link)
  await visit(page, 'overview'); for (const w of [320, 844, 1280]) { await page.setViewportSize({ width: w, height: w === 844 ? 390 : 800 }); for (const r of ['overview', 'tasks', 'timetable', 'calendar', 'sessions', 'subjects', 'goals', 'analytics']) { await go(page, r); await page.waitForTimeout(250); const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) wide.push(`${r} at ${w}: ${over}px`) } }
  expect(wide).toEqual([])
})
test('someone who types the moment a page appears keeps the focus, and Enter adds the task', async ({ page }) => {
  await page.addInitScript(() => new MutationObserver((_, o) => { const box = document.querySelector<HTMLInputElement>('input[aria-label="Quick add task"]'); if (box) { o.disconnect(); box.focus() } }).observe(document, { childList: true, subtree: true }))
  await visit(page, 'tasks'); await page.waitForTimeout(300); await expect(page.getByLabel('Quick add task')).toBeFocused(); await page.keyboard.type('quick one'); await page.keyboard.press('Enter'); await expect(page.getByRole('checkbox', { name: 'Complete: quick one' })).toBeVisible()
})
test('someone quicker than an opening dialog keeps their field: the text for Notes never lands in the title', async ({ page }) => {
  await visit(page, 'tasks'); await quickAdd(page, 'essay')
  expect(await page.evaluate(async () => {
    [...document.querySelectorAll('button')].find(b => b.textContent!.startsWith('essay'))!.click()
    while (!document.querySelector('#t-notes')) await new Promise(z => setTimeout(z))
    document.querySelector<HTMLElement>('#t-notes')!.focus(); await new Promise(z => setTimeout(z, 200)); return document.activeElement!.id
  })).toBe('t-notes')
  await page.getByRole('button', { name: 'Cancel' }).click(); await page.getByRole('button', { name: /^essay/ }).click(); await expect(page.getByLabel('Title')).toBeFocused()   // otherwise it starts in the first field
})
test('thousands of tasks stay quick, and all can be reached', async ({ page }) => {
  await visit(page); await page.evaluate(() => { const at = new Date().toISOString(); localStorage.setItem('margin:v1:tasks', JSON.stringify({ v: 1, savedAt: '', data: Array.from({ length: 5000 }, (_, i) => ({ id: crypto.randomUUID(), origin: 'user', createdAt: at, updatedAt: at, title: `Task ${i}`, priority: 'low', category: 'admin', completed: false })) })) })
  const t = Date.now(); await go(page, 'tasks'); await expect(page.getByRole('checkbox')).toHaveCount(100); expect(Date.now() - t).toBeLessThan(5000); await page.getByRole('button', { name: 'Show more (4900 left)' }).click(); await expect(page.getByRole('checkbox')).toHaveCount(300)
  const ms = await page.evaluate(async () => { const b = document.querySelector<HTMLInputElement>('input.check')!, l = b.getAttribute('aria-label')!.replace('Complete: ', ''), s = performance.now(); b.click(); while (!document.body.innerText.includes(`Completed “${l}”`)) await new Promise(requestAnimationFrame); return performance.now() - s }); expect(ms).toBeLessThan(500); await page.getByLabel('Search tasks').fill('Task 4999'); await expect(page.getByRole('checkbox')).toHaveCount(1)
})
