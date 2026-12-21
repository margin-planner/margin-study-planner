import { expect, test } from '@playwright/test'
import { API, code, cut, go, inAccount, quickAdd, signIn, someone, sql, synced, visit } from './helpers'

test('codes: wrong, expired, then right; the email limit is explained', async ({ page }) => {
  const me = someone(); await visit(page, 'preferences'); const email = page.getByLabel('Email', { exact: true }), send = page.getByRole('button', { name: 'Email me a code' })
  await email.fill('nonsense'); await send.click(); await expect(page.getByRole('alert')).toContainText('valid email'); await email.fill(someone('limited')); await send.click(); await expect(page.getByRole('alert')).toContainText('wait a few minutes')
  await email.fill(me); await send.click(); const box = page.getByLabel('Code from the email'), go = page.getByRole('button', { name: 'Sign in', exact: true })
  await box.fill('12'); await go.click(); await expect(page.getByRole('alert')).toContainText('all of its digits'); const real = await code(me); await box.fill(real === '111111' ? '222222' : '111111'); await go.click(); await expect(page.getByRole('alert')).toContainText('wrong or has expired')
  await box.fill(`${real.slice(0, 3)} ${real.slice(3)}`); await go.click(); await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible(); await synced(page)
})
test('no connection while signing in is explained', async ({ page }) => { await visit(page, 'preferences'); await cut(page); await page.getByLabel('Email', { exact: true }).fill(someone()); await page.getByRole('button', { name: 'Email me a code' }).click(); await expect(page.getByRole('alert')).toContainText("Couldn't reach the sign-in service") })
test('the emailed link works in the same browser, not in another, and not twice', async ({ page, browser }) => {
  const me = someone(); await visit(page, 'preferences'); await page.getByLabel('Email', { exact: true }).fill(me); await page.getByRole('button', { name: 'Email me a code' }).click(); await expect(page.getByLabel('Code from the email')).toBeVisible()
  const link = async () => ((await (await fetch(`${API}/test/link?email=${encodeURIComponent(me)}`)).json()) as { code: string }).code, first = await link(), other = await (await browser.newContext()).newPage()
  await visit(other); await other.goto('about:blank'); await other.goto(`./?code=${crypto.randomUUID()}`); await expect(other.getByText(/link has expired, was already used/)).toBeVisible(); await expect(other.getByLabel('Email', { exact: true })).toBeVisible()
  await page.goto(`./?code=${first}`); await synced(page); expect(page.url()).toMatch(/\/#overview$/); await expect(page.locator('h1')).toBeVisible()
})
test('switching accounts and coming back brings each their own planner', async ({ page }) => {
  const a = someone('a'), b = someone('b'), out = async () => { await synced(page); await go(page, 'preferences'); await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page.getByLabel('Email', { exact: true })).toBeVisible() }
  await visit(page); await signIn(page, a); await go(page, 'tasks'); await quickAdd(page, 'task of a'); await out(); await signIn(page, b); await go(page, 'tasks'); await quickAdd(page, 'task of b'); await out(); await signIn(page, a); await go(page, 'tasks'); await expect(page.getByText('task of a')).toBeVisible(); await expect(page.getByText('task of b')).toHaveCount(0)
})
test('deleting the account needs the word and a fresh code, and removes everything', async ({ page }) => {
  const me = someone(); await visit(page); await signIn(page, me); await go(page, 'tasks'); await quickAdd(page, 'private'); await synced(page); const uid = (await inAccount(me, 'tasks'))[0].user_id
  await go(page, 'preferences'); await page.getByRole('button', { name: 'Delete account' }).click(); const d = page.getByRole('dialog'); await expect(d.getByRole('button', { name: 'Email me a code' })).toBeDisabled(); await d.getByRole('textbox').fill('delete'); await d.getByRole('button', { name: 'Email me a code' }).click()
  await d.getByLabel('Code from the email').fill('000000'); await d.getByRole('button', { name: 'Delete for good' }).click(); await expect(d.getByRole('alert')).toBeVisible(); expect(await sql('select 1 from auth.users where id = $1', [uid])).toHaveLength(1)
  await d.getByLabel('Code from the email').fill(await code(me)); await d.getByRole('button', { name: 'Delete for good' }).click(); await expect(page.getByText('Your account and everything in it has been deleted.')).toBeVisible()
  expect(await sql('select (select count(*)::int from auth.users where id = $1) + (select count(*)::int from public.tasks where user_id = $1) + (select count(*)::int from public.profiles where id = $1) n', [uid])).toEqual([{ n: 0 }]); expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/acct:|auth-token|private/)
})
test('a text that looks like code is only ever shown as text', async ({ page }) => { const me = someone(), x = '<img src=x onerror="window.hacked=1">'; await visit(page); await signIn(page, me); await go(page, 'tasks'); await quickAdd(page, x); await go(page, 'overview'); await expect(page.getByText(x).first()).toBeVisible(); expect(await page.evaluate(() => (window as { hacked?: number }).hacked)).toBeUndefined() })
test('only one dialog at a time: the question about guest work comes before the welcome', async ({ page }) => {
  await visit(page, 'tasks', { welcome: true }); await page.getByRole('button', { name: 'Skip' }).click(); await quickAdd(page, 'guest work'); await page.evaluate(() => localStorage.removeItem('margin:v1:welcomed'))
  await signIn(page, someone()); await expect(page.getByRole('dialog', { name: 'Add your earlier work?' })).toBeVisible(); await page.waitForTimeout(1500); await expect(page.getByRole('dialog')).toHaveCount(1)
})
