import { expect, test } from './test'
import { API, cut, go, inAccount, quickAdd, signIn, someone, sql, stored, synced, visit } from './helpers'

test('C1: work done while the account is unreachable stays visible and arrives later', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); await quickAdd(page, 'in the account'); await synced(page)
  const restore = await cut(page); await go(page, 'tasks')
  await expect(page.getByText('in the account')).toBeVisible()
  await quickAdd(page, 'made offline'); await expect(page.locator('aside')).toContainText('Offline: 1 change waiting')
  await go(page, 'tasks'); await expect(page.getByText('made offline')).toBeVisible()
  await restore(); await go(page, 'tasks'); await synced(page)
  expect((await inAccount(me, 'tasks')).map(t => t.title)).toEqual(['in the account', 'made offline'])
})

test('C2: guest work whose upload is interrupted arrives in the end, and only then leaves the browser', async ({ page }) => {
  const me = someone(); await visit(page, 'tasks'); for (const t of ['one', 'two', 'three']) await quickAdd(page, t)
  await page.evaluate(() => { const g = { id: crypto.randomUUID(), origin: 'user', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), title: 'MY OWN GOAL', period: 'long-term', target: 5, progress: 1, unit: 'x', completed: false }; localStorage.setItem('margin:v1:goals', JSON.stringify({ v: 1, savedAt: '', data: [g] })) })
  await signIn(page, me)
  const restore = await cut(page, (m, p) => m === 'POST' && p.endsWith('/goals'))
  await page.getByRole('button', { name: 'Add to my account' }).click(); await expect.poll(async () => (await inAccount(me, 'tasks')).length).toBe(3)
  expect(await inAccount(me, 'goals')).toEqual([]); expect(await stored(page, 'goals')).toHaveLength(1)
  await go(page, 'goals'); await expect(page.getByText('MY OWN GOAL')).toBeVisible()
  await restore(); await go(page, 'goals'); await synced(page)
  expect((await inAccount(me, 'goals')).map(g => g.title)).toEqual(['MY OWN GOAL']); expect(await inAccount(me, 'tasks')).toHaveLength(3)
  await expect.poll(async () => [await stored(page, 'goals'), await stored(page, 'tasks')]).toEqual([[], []])
})

test('C3: two people on one browser never see or receive each other\'s data', async ({ page }) => {
  const ann = someone('ann'), ben = someone('ben'); await visit(page, 'tasks'); await quickAdd(page, 'guest note')
  await signIn(page, ann); await page.getByRole('button', { name: 'No, leave it here' }).click()
  await page.getByLabel('Your name').fill('Ann Private'); await go(page, 'tasks'); await quickAdd(page, "Ann's secret"); await synced(page)
  await go(page, 'preferences'); await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/Ann Private|Ann's secret|acct:/)
  await signIn(page, ben); await page.getByRole('button', { name: 'No, leave it here' }).click()
  await go(page, 'tasks'); await synced(page)
  await expect(page.getByText("Ann's secret")).toHaveCount(0); await expect(page.locator('aside')).not.toContainText('Ann')
  expect(await inAccount(ben, 'tasks')).toEqual([]); expect((await sql('select display_name from public.profiles where id = (select id from auth.users where email = $1)', [ben]))[0].display_name).toBe('')
  expect((await inAccount(ann, 'tasks')).map(t => t.title)).toEqual(["Ann's secret"])
})

test('H1: finishing a two-hour timer while saving fails keeps the two hours', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me)
  const uid = (await sql('select id from auth.users where email = $1', [me]))[0].id, sid = crypto.randomUUID()
  await sql("insert into public.study_sessions(id, user_id, title, session_date, planned_minutes) values ($1, $2, 'Two hours of maths', current_date, 120)", [sid, uid])
  await sql("insert into public.active_timers(user_id, session_id, started_at) values ($1, $2, now() - interval '2 hours')", [uid, sid])
  await go(page, 'sessions'); await expect(page.getByRole('timer')).toContainText('2:00:')
  const restore = await cut(page, m => m === 'PATCH'); await page.getByRole('button', { name: /Finish/ }).click()
  await expect(page.getByText(/Logged 2h of Two hours/)).toBeVisible(); await go(page, 'sessions'); await expect(page.getByRole('cell', { name: '2h', exact: true })).toBeVisible()
  await restore(); await go(page, 'sessions'); await synced(page)
  expect((await inAccount(me, 'study_sessions'))[0]).toMatchObject({ status: 'completed' }); expect(Number((await inAccount(me, 'study_sessions'))[0].actual_seconds)).toBeGreaterThanOrEqual(7200)
  expect(await sql('select * from public.active_timers where user_id = $1', [uid])).toEqual([])
})

test('H2: two devices: separate edits are combined, and a clash is the person\'s choice', async ({ browser }) => {
  const me = someone(), a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage()
  await visit(a); await signIn(a, me); await go(a, 'tasks'); await quickAdd(a, 'shared'); await synced(a); await visit(b); await signIn(b, me); await go(b, 'tasks')
  const edit = async (p: typeof a, change: () => Promise<void>) => { await p.getByRole('button', { name: /^shared/ }).click(); await change(); await p.getByRole('button', { name: 'Save changes' }).click(); await expect(p.getByRole('dialog')).toHaveCount(0) }
  await edit(a, () => a.getByLabel('Notes').fill('from the laptop')); await synced(a); await expect.poll(async () => (await inAccount(me, 'tasks'))[0].notes).toBe('from the laptop')
  await edit(b, () => b.getByRole('radio', { name: 'urgent' }).click())
  await expect.poll(async () => (await inAccount(me, 'tasks'))[0]).toMatchObject({ notes: 'from the laptop', priority: 'urgent' })
  await edit(a, () => a.getByLabel('Notes').fill('laptop again')); await expect.poll(async () => (await inAccount(me, 'tasks'))[0]).toMatchObject({ notes: 'laptop again', priority: 'urgent' })
  await edit(b, () => b.getByLabel('Notes').fill('phone')); await b.getByRole('button', { name: /changed on two devices/ }).click()
  const card = b.getByRole('group', { name: 'Two versions of shared' }); await expect(card).toContainText('phone'); await expect(card).toContainText('laptop again')
  expect((await inAccount(me, 'tasks'))[0].notes).toBe('laptop again')
  await card.getByRole('button', { name: "Keep this device's" }).click(); await expect.poll(async () => (await inAccount(me, 'tasks'))[0].notes).toBe('phone'); await expect(card).toHaveCount(0)
})

test('a form that was open while another device changed the task does not undo that change', async ({ browser }) => {
  const me = someone(), a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage()
  await visit(a); await signIn(a, me); await go(a, 'tasks'); await quickAdd(a, 'shared'); await synced(a); await visit(b); await signIn(b, me); await go(b, 'tasks')
  await a.getByRole('button', { name: /^shared/ }).click(); await b.getByRole('button', { name: /^shared/ }).click(); await b.getByLabel('Notes').fill('written on B'); await b.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(async () => (await inAccount(me, 'tasks'))[0].notes).toBe('written on B'); const heard = a.waitForResponse(r => r.url().includes('/tasks?')); await a.evaluate(() => dispatchEvent(new Event('online'))); await heard; await synced(a)
  await a.getByRole('radio', { name: 'urgent' }).click(); await a.getByRole('button', { name: 'Save changes' }).click(); await expect.poll(async () => (await inAccount(me, 'tasks'))[0]).toMatchObject({ notes: 'written on B', priority: 'urgent' })
})
test('deleting a subject with hundreds of tasks, and clearing them, takes a few requests and can be undone', async ({ page }) => {
  const me = someone(), N = 300; await visit(page); await signIn(page, me)
  await sql("with u as (select id from auth.users where email = $1), s as (insert into public.subjects(user_id, name, color) select id, 'Bio', '#112233' from u returning id, user_id) insert into public.tasks(user_id, subject_id, title, completed, completed_at) select s.user_id, s.id, 't' || i, true, now() from s, generate_series(1, $2::int) i", [me, N])
  await go(page, 'subjects'); await synced(page); let sent = 0; page.on('request', r => { if (/(PATCH|DELETE)/.test(r.method())) sent++ }); const linked = async () => Number((await inAccount(me, 'tasks', 'subject_id')).filter(t => t.subject_id).length)
  await page.getByRole('button', { name: /Bio/ }).first().click(); await page.getByRole('button', { name: 'Delete subject' }).click(); await page.getByRole('dialog').last().getByRole('button', { name: 'Delete subject' }).click(); await expect.poll(linked).toBe(0); await synced(page)
  await page.getByRole('button', { name: 'Undo' }).click(); await expect.poll(linked).toBe(N); await synced(page); expect(sent).toBeLessThan(20)
  await go(page, 'tasks'); await page.getByRole('radio', { name: 'Done' }).or(page.getByRole('button', { name: 'Done', exact: true })).first().click(); await page.getByRole('button', { name: `Clear ${N} completed` }).click(); await expect.poll(async () => (await inAccount(me, 'tasks')).length).toBe(0); await synced(page)
})
test('H3: more than 1,000 sessions are all there, the newest included', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me)
  await sql("insert into public.study_sessions(user_id, title, session_date, planned_minutes, actual_seconds, status, completed_at) select (select id from auth.users where email = $1), case when i > 2300 then 'newest' else 'old' end, date '2025-01-01' + i / 10, 50, 3000, 'completed', now() - (2305 - i) * interval '1 hour' from generate_series(1, 2305) i", [me])
  await go(page, 'sessions'); await expect(page.getByText('2305 completed sessions')).toBeVisible(); await expect(page.getByText('newest').first()).toBeVisible()
})

test('H4: when the account service never answers, everything still opens at once', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); await quickAdd(page, 'still here'); await synced(page)
  await page.route(u => u.origin === API, () => { /* never answers */ })
  const t = Date.now(); await go(page, 'tasks'); await expect(page.getByText('still here')).toBeVisible(); expect(Date.now() - t).toBeLessThan(3000)
  await page.goto('about:blank'); await page.goto('./'); await expect(page.getByRole('button', { name: 'Open the planner' }).first()).toBeVisible()
})

test('M4: pressing Enter twice on a slow connection adds one task, shown at once', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks')
  await page.route(u => u.origin === API, async r => { await new Promise(z => setTimeout(z, 400)); await r.continue() })
  await page.getByLabel('Quick add task').fill('double'); await page.evaluate(() => { const f = document.querySelector('form')!; f.requestSubmit(); f.requestSubmit() })
  const box = page.getByRole('checkbox', { name: 'Complete: double' }); await expect(box).toHaveCount(1)
  const ms = await page.evaluate(async () => { const b = document.querySelector<HTMLInputElement>('input[aria-label="Complete: double"]')!, t = performance.now(); b.click(); while (!document.body.innerText.includes('Completed “double”')) await new Promise(requestAnimationFrame); return performance.now() - t })
  expect(ms).toBeLessThan(200); await synced(page); expect(await inAccount(me, 'tasks')).toMatchObject([{ title: 'double', completed: true }])
})

test('signing out with unsaved changes asks first; the session ending by itself keeps them', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); const restore = await cut(page, (_, p) => p.includes('/rest/')); await quickAdd(page, 'unsaved')
  await go(page, 'preferences'); await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page.getByText("Some changes aren't saved yet")).toBeVisible(); await page.getByRole('button', { name: 'Cancel' }).click()
  await page.evaluate(() => localStorage.removeItem('sb-127-auth-token')); await go(page, 'tasks'); await expect(page.getByText('unsaved', { exact: true })).toHaveCount(0)
  await restore(); await signIn(page, me); await go(page, 'tasks'); await expect(page.getByText('unsaved', { exact: true })).toBeVisible(); await synced(page); expect((await inAccount(me, 'tasks')).map(t => t.title)).toEqual(['unsaved'])
})

test('two tabs of one account do not undo each other', async ({ page, context }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); const two = await context.newPage(); await go(two, 'tasks')
  await quickAdd(page, 'tab one'); await expect(two.getByText('tab one')).toBeVisible(); await quickAdd(two, 'tab two'); await expect(page.getByText('tab two')).toBeVisible()
  await synced(page); await synced(two); await expect.poll(async () => (await inAccount(me, 'tasks')).map(t => t.title).sort()).toEqual(['tab one', 'tab two'])
})

test('two tabs that add and send at the same moment lose nothing', async ({ page, context }) => {
  const me = someone(), N = 40; await visit(page); await signIn(page, me); await go(page, 'tasks'); const two = await context.newPage(); await go(two, 'tasks')
  const add = (p: typeof page, name: string) => p.evaluate(async ([name, N]) => {
    const box = document.querySelector<HTMLInputElement>('input[aria-label="Quick add task"]')!, set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!, pause = (ms: number) => new Promise(z => setTimeout(z, ms))
    for (let n = 0; n < N; n++) { set.call(box, `${name}${n}`); box.dispatchEvent(new Event('input', { bubbles: true })); await pause(0); box.form!.requestSubmit(); await pause(5 + n * 7 % 30) }
  }, [name, N] as const)
  await Promise.all([add(page, 'a'), add(two, 'b')]); const all = ['a', 'b'].flatMap(x => Array.from({ length: N }, (_, n) => `${x}${n}`)).sort()
  await expect.poll(async () => (await inAccount(me, 'tasks')).map(t => t.title as string).sort(), { timeout: 20_000 }).toEqual(all)
})
test('upgrading from the old version keeps guest work and removes the other person\'s name', async ({ page }) => {
  await page.addInitScript(() => { if (localStorage.length) return; const put = (k: string, d: unknown) => localStorage.setItem('margin:v1:' + k, JSON.stringify({ v: 1, savedAt: '', data: d })); const at = '2026-12-01T00:00:00.000Z'
    put('uploaded:x', true); put('settings', { name: 'Old Account Name', theme: 'dark', sampleDataLoaded: true }); put('timer', { sessionId: 'gone', running: true, startedAt: 1, accumulated: 0 }); put('welcomed', true); put('tasks', [{ id: 'old1', origin: 'user', createdAt: at, updatedAt: at, title: 'old guest task', priority: 'low', category: 'admin', completed: false }]) })
  await go(page, 'tasks'); await expect(page.getByText('old guest task')).toBeVisible(); await expect(page.locator('aside')).not.toContainText('Old Account'); expect(await stored(page, 'timer')).toBeUndefined(); await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
})

test("a tab that still shows A never sends A's work to B, who signed in in another tab", async ({ page, context }) => {
  const a = someone('a'), b = someone('b'); await visit(page); await signIn(page, a); await go(page, 'tasks'); await quickAdd(page, 'first of a'); await synced(page)
  const restore = await cut(page); await quickAdd(page, 'unsent of a')
  // Another tab replaced the sign-in while this one was cut off, so it never heard about it.
  const other = await (await fetch(`${API}/test/session?email=${encodeURIComponent(b)}`)).json(), quiet = await context.newPage(); await quiet.goto('./robots.txt'); await quiet.evaluate(s => localStorage.setItem('sb-127-auth-token', JSON.stringify(s)), other)
  // (Until this tab sees the new sign-in it may still send A's work to A, which is right but not what is tested here.)
  await page.waitForFunction(id => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? '{}').user?.id === id, other.user.id).catch(() => { /* already starting again as B */ })
  await restore(); await page.evaluate(() => dispatchEvent(new Event('online'))).catch(() => { /* it noticed by itself and is already starting again as B */ }); await expect(page.getByText('unsent of a')).toHaveCount(0); await synced(page)
  expect(await inAccount(b, 'tasks')).toEqual([]); expect((await inAccount(a, 'tasks')).map(t => t.title)).toEqual(['first of a'])
  const uid = (await inAccount(a, 'tasks'))[0].user_id; expect((await stored(page, `acct:${uid}:tasks`)).map((t: { title: string }) => t.title)).toEqual(['first of a', 'unsent of a'])
})

test('a sign-in that was ended elsewhere is noticed, not shown as "offline" for ever, and unsent work is kept', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); const restore = await cut(page); await quickAdd(page, 'kept')
  await fetch(`${API}/test/revoke?email=${encodeURIComponent(me)}`); await page.evaluate(() => { const k = 'sb-127-auth-token', s = JSON.parse(localStorage[k]); s.expires_at = 1; s.expires_in = 0; localStorage[k] = JSON.stringify(s) })
  await restore(); await go(page, 'tasks'); const waiting = page.getByText('1 change made in an account is waiting on this device. Sign in to save it.'); await expect(waiting).toBeVisible(); await expect(page.locator('aside')).toContainText('Saved on this device'); await go(page, 'tasks'); await expect(waiting).toBeVisible()   // stays, also after a reload
  await signIn(page, me); await synced(page); await expect(waiting).toHaveCount(0); expect((await inAccount(me, 'tasks')).map(t => t.title)).toEqual(['kept'])
})

test('a very long note from the old version stays visible, and the reason it cannot be changed is shown', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await sql('alter table public.tasks disable trigger all'); await sql('alter table public.tasks drop constraint tasks_sizes')
  try { await sql("insert into public.tasks(user_id, title, notes) values ((select id from auth.users where email = $1), 'long one', repeat('x', 12000))", [me]) } finally { await sql('alter table public.tasks add constraint tasks_sizes check (char_length(title) <= 200 and char_length(coalesce(notes, \'\')) <= 10000) not valid'); await sql('alter table public.tasks enable trigger all') }
  await go(page, 'tasks'); await page.getByRole('checkbox', { name: 'Complete: long one' }).click(); await page.getByRole('button', { name: /couldn't be saved/ }).click(); await expect(page.getByText(/“long one”: It's too long/)).toBeVisible()
})

test('importing the same backup into an account twice adds nothing the second time', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'preferences'); const at = new Date().toISOString(), file = JSON.stringify({ app: 'margin', version: 1, data: { subjects: [{ id: 's-x', origin: 'user', createdAt: at, updatedAt: at, name: 'Latin', color: '#112233', weeklyTargetMinutes: 60 }], tasks: [{ id: 't-x', origin: 'user', createdAt: at, updatedAt: at, title: 'verbs', subjectId: 's-x', priority: 'low', category: 'reading', completed: false }] } })
  const pick = () => page.getByTestId('import-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) }); await pick(); await page.getByRole('button', { name: 'Add 2 items' }).click(); await expect(page.getByText('Added 2 items')).toBeVisible(); await synced(page)
  const [s] = await inAccount(me, 'subjects'), [t] = await inAccount(me, 'tasks'); expect(t.subject_id).toBe(s.id); await pick(); await expect(page.getByRole('button', { name: 'Nothing to add' })).toBeVisible()
})
