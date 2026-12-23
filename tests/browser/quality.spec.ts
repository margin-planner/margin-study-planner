import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './test'
import { go, visit } from './helpers'

const PAGES = { overview: 'Overview', tasks: 'Tasks', timetable: 'Timetable', calendar: 'Calendar', sessions: 'Study sessions', subjects: 'Subjects', goals: 'Goals', analytics: 'Analytics', preferences: 'Settings' }
const calm = (theme: string) => async (page: import('@playwright/test').Page) => { await page.addInitScript(t => { if (location.protocol !== 'about:' && !localStorage.getItem('margin:v1:settings')) localStorage.setItem('margin:v1:settings', JSON.stringify({ v: 1, savedAt: '', data: { theme: t, motion: 'reduced', sampleDataLoaded: false } })) }, theme); await visit(page, 'overview', { sample: true }) }
const issues = async (page: import('@playwright/test').Page) => (await new AxeBuilder({ page }).exclude('.row-b, .row-a')   /* (faint background lettering, hidden from screen readers) */.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations.map(v => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.slice(0, 3).map(n => `${n.target.join(' ')} ${n.failureSummary?.split('\n')[1]?.trim().slice(0, 130)}`).join(' | ')}`)

const GROUPS = [['overview', 'tasks', 'timetable'], ['calendar', 'sessions', 'subjects'], ['goals', 'analytics', 'preferences']] as const
for (const theme of ['light', 'dark']) for (const group of GROUPS) test(`accessibility: no WCAG A or AA problems on ${group.join(', ')} (${theme})`, async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await calm(theme)(page); const found: Record<string, string[]> = {}
  for (const route of group) {
    await go(page, route); await expect(page).toHaveTitle(`${PAGES[route]} · Margin`); await page.waitForTimeout(route === 'analytics' ? 1500 : 450); const x = await issues(page); if (x.length) found[route] = x
    if (route !== 'tasks') continue
    await page.getByRole('button', { name: 'New task' }).first().click(); await page.getByLabel('Repeats').selectOption('custom'); await page.waitForTimeout(500); const form = await issues(page); if (form.length) found.form = form
  }
  expect(found).toEqual({}); expect(errors).toEqual([])
})
test('accessibility: landing, privacy and not-found pages', async ({ page }) => {
  await page.addInitScript(() => location.protocol !== 'about:' && localStorage.setItem('margin:v1:settings', JSON.stringify({ v: 1, savedAt: '', data: { motion: 'reduced', sampleDataLoaded: true } }))); const found: Record<string, string[]> = {}
  for (const u of ['./', './privacy.html', './#nowhere']) { await page.goto('about:blank'); await page.goto(u); await expect(page.locator('h1').first()).toBeVisible(); await page.waitForTimeout(600); const x = await issues(page); if (x.length) found[u] = x }
  expect(found).toEqual({}); await expect(page.locator('h1')).toHaveText('Nothing on this page.')
})
for (const w of [320, 390, 768, 1024]) test(`nothing sticks out sideways at ${w}px, and controls are big enough to tap`, async ({ page }) => {
  await calm('light')(page); const bad: string[] = []
  await page.setViewportSize({ width: w, height: 800 }); for (const r of Object.keys(PAGES)) { await go(page, r); await page.waitForTimeout(250)
    const [over, small] = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll<HTMLElement>('button, a:not(p a), input:not([type=file]), select')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && (b.height < 20 || b.width < 20) }).map(e => (e.getAttribute('aria-label') ?? e.innerText).slice(0, 30))] as const)
    if (over > 0) bad.push(`${w} ${r}: ${over}px too wide`); if (small.length) bad.push(`${w} ${r}: small: ${[...new Set(small)].slice(0, 4).join(', ')}`) }
  expect(bad).toEqual([])
})
test('the phone menu reaches every page', async ({ page }) => {
  await calm('light')(page)
  await page.setViewportSize({ width: 320, height: 640 }); await go(page, 'overview'); await page.getByRole('button', { name: 'More' }).click(); await page.getByRole('dialog', { name: 'More pages' }).getByRole('button', { name: 'Goals' }).click(); await expect(page.locator('h1')).toHaveText('Goals')
})
test('keyboard: search opens, moves and jumps; dialogs keep and return focus', async ({ page }) => {
  await calm('light')(page); await page.keyboard.press('Control+k'); const box = page.getByRole('combobox', { name: 'Search' }); await expect(box).toBeFocused(); await box.fill('kinem'); await page.keyboard.press('Enter'); await expect(page.locator('h1')).toHaveText('Tasks')
  const open = page.getByRole('button', { name: 'New task' }).first(); await open.focus(); await page.keyboard.press('Enter'); await expect(page.getByLabel('Title')).toBeFocused(); for (let i = 0; i < 30; i++) await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true); await page.keyboard.press('Escape'); await expect(open).toBeFocused()
})
test('after going to another page from a button inside a page, screen readers start at the new page', async ({ page }) => { await calm('light')(page); await page.getByRole('main').getByRole('button', { name: /All tasks|View all|See all|tasks/i }).first().focus(); await page.evaluate(() => { location.hash = 'goals' }); await expect(page.locator('h1')).toHaveText('Goals'); await expect(page.locator('main')).toBeFocused() })
test('H5: a page file that does not load shows a way out, not a blank screen', async ({ page }) => { await visit(page); await page.route(/assets\/Goals/, r => r.abort()); await page.evaluate(() => { location.hash = 'goals' }); await expect(page.getByRole('heading', { name: "This page didn't load" })).toBeVisible(); await page.getByRole('button', { name: 'Go to Overview' }).click(); await expect(page.locator('h1')).toContainText('Good') })
test('analytics: subject names are readable and month cells show deadlines before finished sessions', async ({ page }) => {
  await calm('light')(page); await go(page, 'analytics'); await expect(page.getByText('Calculus II', { exact: true })).toBeVisible(); const cut = await page.evaluate(() => [...document.querySelectorAll('li span')].filter(e => e.scrollWidth > e.clientWidth + 1 && e.textContent!.length > 3).length); expect(cut).toBe(0)
  await go(page, 'calendar'); await expect(page.getByRole('button', { name: 'Focus session' })).toHaveCount(0); await expect(page.getByText(/studied/).first()).toBeVisible()
})
test.describe('installed app', () => {
  test.use({ serviceWorkers: 'allow' })
  test('opens without a connection, and keeps no account data in its cache', async ({ page, context }) => {
    await visit(page, 'tasks', { sample: true }); await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; while (r.active?.state !== 'activated') await new Promise(z => setTimeout(z, 50)) }); await page.reload(); await context.setOffline(true)
    await page.goto('about:blank'); await page.goto('./#analytics'); await expect(page.locator('h1')).toHaveText('Analytics'); await page.goto('about:blank'); await page.goto('./#tasks'); await expect(page.getByText('Kinematics worksheet')).toBeVisible()
    const urls = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat()); expect(urls.length).toBeGreaterThan(20); expect(urls.filter(u => !u.startsWith('http://127.0.0.1:4188/'))).toEqual([])
  })
})
test('the site sends its security headers', async ({ request }) => { const h = (await request.get('./')).headers(); expect(h['content-security-policy']).toContain("frame-ancestors 'none'"); expect(h['x-content-type-options']).toBe('nosniff'); const m = await (await request.get('./manifest.webmanifest')).json(); for (const i of m.icons) expect((await request.get(i.src)).ok()).toBe(true) })
