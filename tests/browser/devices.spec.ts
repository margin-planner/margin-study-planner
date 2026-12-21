import type { Browser, Page } from '@playwright/test'
import { expect, test } from './test'
import { API, cut, go, inAccount, quickAdd, signIn, someone, sql, stored, synced, visit } from './helpers'

/** Each device is its own browser profile: nothing is shared except the account. */
const device = async (b: Browser, me?: string) => { const p = await (await b.newContext()).newPage(); await visit(p); if (me) await signIn(p, me); return p }
/** What the app does by itself every minute, now. */
const look = (p: Page) => p.evaluate(() => dispatchEvent(new Event('online')))
const uidOf = async (me: string) => (await sql('select id from auth.users where email = $1', [me]))[0].id as string
const shown = (p: Page, t: string) => expect(p.getByRole('checkbox', { name: new RegExp(`: ${t}$`) }))

test('everything a person makes is in the cloud, and a second device has it all without importing', async ({ browser }) => {
  const me = someone('all'), a = await device(browser, me), press = (n: string) => a.getByRole('dialog').getByRole('button', { name: n, exact: true }).click()
  await go(a, 'preferences'); await a.getByLabel('Your name').fill('Noor'); await a.getByRole('radio', { name: 'Dark' }).click(); await a.getByRole('button', { name: '24-hour' }).click()
  await go(a, 'subjects'); await a.getByRole('button', { name: 'New subject' }).first().click(); await a.getByLabel('Name', { exact: true }).fill('Chemistry'); await a.getByLabel('Importance').selectOption('3'); await press('Add subject')
  await go(a, 'tasks'); await a.getByRole('button', { name: 'New task' }).first().click(); await a.getByLabel('Title').fill('Titration report'); await a.getByLabel('Subject', { exact: true }).selectOption({ label: 'Chemistry' }); await a.getByLabel('Notes').fill('Use graph paper 🙂'); await a.getByRole('radio', { name: 'urgent' }).click(); await a.getByLabel('Category').selectOption('project'); await a.getByLabel('Repeats').selectOption('weekly'); await a.getByLabel('How long will it take?').selectOption('90'); await press('Add task')
  await go(a, 'timetable'); await a.getByRole('button', { name: 'Add slot' }).click(); await a.getByLabel('Title').fill('Chem lab'); await press('Add slot')
  await go(a, 'calendar'); await a.getByRole('button', { name: 'New event' }).click(); await a.getByLabel('Title').fill('Chem final'); await a.getByLabel('Type', { exact: true }).selectOption('exam'); await press('Add event')
  await go(a, 'goals'); await a.getByRole('button', { name: 'New goal' }).click(); await a.getByLabel('Goal', { exact: true }).fill('Ten problems'); await press('Add goal')
  await go(a, 'sessions'); await a.getByRole('button', { name: 'Start timer' }).click(); await expect(a.getByRole('timer')).toBeVisible(); await synced(a)
  // In the database itself:
  const n = async (t: string) => (await inAccount(me, t, t === 'active_timers' ? '*, updated_at as created_at' : '*')).length; expect([await n('subjects'), await n('tasks'), await n('timetable_slots'), await n('calendar_events'), await n('goals'), await n('study_sessions'), await n('active_timers')]).toEqual([1, 1, 1, 1, 1, 1, 1])
  expect((await inAccount(me, 'tasks'))[0]).toMatchObject({ notes: 'Use graph paper 🙂', priority: 'urgent', category: 'project', estimate_minutes: 90, subject_id: (await inAccount(me, 'subjects'))[0].id }); expect((await inAccount(me, 'user_settings', '*, updated_at as created_at'))[0]).toMatchObject({ theme: 'dark', time_format: '24h' })
  // On the other device, just by signing in:
  const b = await device(browser, me); await expect(b.locator('aside')).toContainText('Noor'); await expect(b.locator('html')).toHaveAttribute('data-mode', 'dark')
  await go(b, 'tasks'); await b.getByRole('button', { name: /^Titration report.*Chemistry/ }).click(); await expect(b.getByLabel('Notes')).toHaveValue('Use graph paper 🙂'); await b.getByRole('button', { name: 'Cancel' }).click()
  await go(b, 'timetable'); await expect(b.getByText('Chem lab').first()).toBeAttached(); await go(b, 'goals'); await expect(b.getByText('Ten problems')).toBeVisible(); await go(b, 'overview'); await expect(b.getByText('Chem final').first()).toBeVisible(); await go(b, 'sessions'); await expect(b.getByRole('timer')).toBeVisible()
})

test('back and forth: B sees what A changed and A what B changed, without a reload', async ({ browser }) => {
  const me = someone('pp'), a = await device(browser, me); await go(a, 'tasks'); await quickAdd(a, 'one'); await synced(a); const b = await device(browser, me); await go(b, 'tasks'); await shown(b, 'one').toBeVisible()
  await quickAdd(b, 'two'); await synced(b); await look(a); await shown(a, 'two').toBeVisible(); await a.getByRole('checkbox', { name: 'Complete: one' }).click(); await expect.poll(async () => (await inAccount(me, 'tasks')).find(t => t.title === 'one')!.completed).toBe(true); await look(b); await shown(b, 'one').toHaveCount(0)
  await a.getByRole('button', { name: /^two/ }).click(); await a.getByRole('button', { name: 'Delete', exact: true }).click(); await expect.poll(async () => (await inAccount(me, 'tasks')).length).toBe(1); await look(b); await shown(b, 'two').toHaveCount(0)
})

test('the browser data is wiped: signing in again brings everything back', async ({ page }) => {
  const me = someone('wipe'); await visit(page); await signIn(page, me); await go(page, 'tasks'); await quickAdd(page, 'in the cloud'); await synced(page)
  await page.evaluate(async () => { localStorage.clear(); sessionStorage.clear(); for (const k of await caches.keys()) await caches.delete(k) }); await go(page, 'tasks'); await shown(page, 'in the cloud').toHaveCount(0)
  await signIn(page, me); await go(page, 'tasks'); await shown(page, 'in the cloud').toBeVisible(); expect(await inAccount(me, 'tasks')).toHaveLength(1)
})

test('both devices work offline, restart, and meet again: nothing lost, nothing doubled, clashes are asked about', async ({ browser }) => {
  const me = someone('off'), a = await device(browser, me); await go(a, 'tasks'); await quickAdd(a, 'shared'); await quickAdd(a, 'to delete'); await synced(a); const b = await device(browser, me); await go(b, 'tasks'); await shown(b, 'shared').toBeVisible()
  const ra = await cut(a), rb = await cut(b); const note = async (p: Page, t: string, text: string) => { await p.getByRole('button', { name: new RegExp(`^${t}`) }).click(); await p.getByLabel('Notes').fill(text); await p.getByRole('button', { name: 'Save changes' }).click(); await expect(p.getByRole('dialog')).toHaveCount(0) }
  await quickAdd(a, 'from a'); await note(a, 'shared', 'a wrote this'); await a.getByRole('button', { name: /^to delete/ }).click(); await a.getByRole('button', { name: 'Delete', exact: true }).click()
  await quickAdd(b, 'from b'); await note(b, 'shared', 'b wrote this'); await note(b, 'to delete', 'b still needs it')
  await expect(a.locator('aside')).toContainText(/Offline: \d changes waiting/); await go(a, 'tasks'); await go(b, 'tasks'); await shown(a, 'from a').toBeVisible(); await shown(b, 'from b').toBeVisible()   // restarted, still offline
  await ra(); await look(a); await synced(a); await rb(); await look(b); await expect(b.getByRole('button', { name: /changed on two devices/ })).toBeVisible(); await expect(b.getByText(/“to delete” was deleted on another device, but you changed it here/)).toBeVisible()
  await expect.poll(async () => (await inAccount(me, 'tasks')).map(t => `${t.title}: ${t.notes ?? ''}`).sort()).toEqual(['from a: ', 'from b: ', 'shared: a wrote this', 'to delete: b still needs it'])
  await go(b, 'preferences'); const card = b.getByRole('group', { name: 'Two versions of shared' }); await expect(card).toContainText('b wrote this'); await expect(card).toContainText('a wrote this')
})

test('settings changed while the other device was offline are combined', async ({ browser }) => {
  const me = someone('set'), a = await device(browser, me), b = await device(browser, me), rb = await cut(b)
  await go(b, 'preferences'); await b.getByRole('button', { name: 'Sunday' }).click(); await go(a, 'preferences'); await a.getByRole('button', { name: '24-hour' }).click(); await synced(a); await rb(); await look(b); await synced(b)
  expect((await inAccount(me, 'user_settings', '*, updated_at as created_at'))[0]).toMatchObject({ time_format: '24h', week_starts_on: 0 }); await expect(b.getByRole('button', { name: '24-hour' })).toHaveAttribute('aria-pressed', 'true')
})

test('an idle device asks one small question; a change costs only the records that changed', async ({ browser }) => {
  const me = someone('big'), a = await device(browser, me), uid = await uidOf(me); await sql("insert into public.tasks(user_id, title, updated_at) select $1, 'bulk ' || i, now() from generate_series(1, 1500) i", [uid]); await sql("alter table public.tasks disable trigger user"); await sql("update public.tasks set updated_at = now() - interval '1 hour' where user_id = $1", [uid]); await sql("alter table public.tasks enable trigger user")
  const b = await device(browser, me); await go(b, 'tasks'); await expect.poll(async () => (await stored(b, `acct:${uid}:tasks`)).length).toBe(1500); await synced(b)
  const seen: string[] = []; let bytes = 0; b.on('response', async r => { if (r.url().startsWith(API)) { seen.push(new URL(r.url()).pathname.split('/').pop()!); bytes += (await r.body().catch(() => Buffer.alloc(0))).length } })
  await look(b); await expect.poll(() => seen.length).toBeGreaterThan(0); await b.waitForTimeout(1200); expect(new Set(seen)).toEqual(new Set(['sync_state'])); expect(bytes).toBeLessThan(1500)
  await go(a, 'tasks'); await quickAdd(a, 'fresh one'); await synced(a); seen.length = 0; bytes = 0; await look(b); await shown(b, 'fresh one').toBeVisible(); expect(seen.sort()).toEqual(['sync_state', 'tasks']); expect(bytes).toBeLessThan(3000)
})

test('losing the connection shows "Offline" at once, not "Synced"', async ({ page, context }) => { const me = someone('lost'); await visit(page); await signIn(page, me); await expect(page.locator('aside')).toContainText('Synced to your account'); await context.setOffline(true); await expect(page.locator('aside')).toContainText('Offline'); await expect(page.locator('aside')).not.toContainText('Synced'); await context.setOffline(false); await look(page); await synced(page) })

test('an account deleted on one device ends on the other, and its data goes nowhere else', async ({ browser }) => {
  const me = someone('gone'), a = await device(browser, me); await go(a, 'tasks'); await quickAdd(a, 'mine'); await synced(a); const uid = await uidOf(me); await sql('delete from auth.users where id = $1', [uid])
  await quickAdd(a, 'too late'); await expect(a.locator('aside')).toContainText(/Offline|Sync error|Saving/); expect(await sql('select 1 from public.tasks where user_id = $1', [uid])).toEqual([]); await expect(a.locator('aside')).not.toContainText('Synced')
})

test('a new device shows "loading", never "No tasks yet", while the account is on its way', async ({ browser }) => {
  const me = someone('slow'), a = await device(browser, me); await go(a, 'tasks'); await quickAdd(a, 'there'); await synced(a); const b = await device(browser), uid = await uidOf(me); await b.goto('./robots.txt'); await b.evaluate(s => localStorage.setItem('sb-127-auth-token', s!), await a.evaluate(() => localStorage.getItem('sb-127-auth-token')))
  let free = () => {}; const held = new Promise<void>(z => { free = z }); await b.route(u => u.origin === API && u.pathname.startsWith('/rest'), async r => { await held; await r.continue() }); await b.goto('./#tasks'); await expect(b.getByLabel('Loading', { exact: true })).toBeVisible(); await expect(b.getByText('No tasks yet')).toHaveCount(0); await expect(b.locator('aside')).toContainText('Syncing'); free(); await shown(b, 'there').toBeVisible(); expect(uid).toBeTruthy()
})

test('an account with 18,000 records, more than a browser can store, works, and offline work survives a restart', async ({ page }) => {
  const me = someone('huge'); await visit(page); await signIn(page, me); const uid = await uidOf(me); await sql("insert into public.study_sessions(user_id, title, session_date, planned_minutes, actual_seconds, status, completed_at) select $1, 'Focus session', date '2024-01-01' + i / 20, 50, 3000, 'completed', now() from generate_series(1, 18000) i", [uid])
  const t = Date.now(); await go(page, 'sessions'); await expect(page.getByText('18000 completed sessions')).toBeVisible({ timeout: 40_000 }); await synced(page); console.info(`18,000 sessions: first download ${Date.now() - t} ms, memory ${await page.evaluate(() => Math.round((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6 | 0)} MB`)
  await go(page, 'tasks'); await synced(page); const restore = await cut(page); await quickAdd(page, 'typed offline'); const kept = await page.evaluate(u => Object.keys(localStorage).some(k => k.startsWith(`margin:v1:acct:${u}:pending/`) && localStorage.getItem(k)!.includes('typed offline')), uid); expect(kept).toBe(true)
  await go(page, 'tasks'); await shown(page, 'typed offline').toBeVisible(); await restore(); await go(page, 'sessions'); await expect(page.getByText('18000 completed sessions')).toBeVisible({ timeout: 40_000 }); await synced(page); expect((await inAccount(me, 'tasks')).map(x => x.title)).toEqual(['typed offline'])
})
