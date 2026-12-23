import { expect, type Page } from '@playwright/test'

export const API = 'http://127.0.0.1:54399'
let n = 0
export const someone = (name = 'p') => `${name}-${process.pid}-${Date.now()}-${++n}@example.test`
export const sql = async (q: string, params: unknown[] = []) => (await (await fetch(`${API}/test/sql`, { method: 'POST', body: JSON.stringify({ sql: q, params }) })).json()) as Record<string, unknown>[]
export const code = async (email: string) => ((await (await fetch(`${API}/test/code?email=${encodeURIComponent(email)}`)).json()) as { code: string }).code
export const inAccount = (email: string, table: string, cols = '*') => sql(`select ${cols} from public.${table} where user_id = (select id from auth.users where email = $1) order by created_at`, [email])

/** Open a page of the planner as someone who has already seen the welcome. */
export async function visit(page: Page, route = 'overview', { sample = false, welcome = false } = {}) {
  await page.addInitScript(([sample, welcome]) => {
    if (location.protocol === 'about:' || sessionStorage.getItem('prepared')) return
    sessionStorage.setItem('prepared', '1')
    const put = (k: string, v: unknown) => { if (!localStorage.getItem('margin:v1:' + k)) localStorage.setItem('margin:v1:' + k, JSON.stringify({ v: 1, savedAt: '', data: v })) }
    if (!welcome) put('welcomed', true)
    if (!sample) put('settings', { sampleDataLoaded: true })
  }, [sample, welcome])
  await go(page, route)
}
/** Opens an address. If that hangs, the error says what the page was still waiting for. */
const open = new WeakMap<Page, Set<string>>()
async function load(page: Page, url: string) {
  if (!open.has(page)) { const now = new Set<string>(); open.set(page, now); page.on('request', r => now.add(r.url())); page.on('requestfinished', r => now.delete(r.url())); page.on('requestfailed', r => now.delete(r.url())) }
  try { await page.goto(url, { timeout: 30_000 }) } catch (e) {
    const state = await Promise.race([page.evaluate(() => `${location.href} ${document.readyState}, h1 ${document.querySelector('h1')?.textContent}, loaded: ${performance.getEntriesByType('resource').map(r => `${r.name.split('/').pop()} ${Math.round(r.duration)}`).join(' ')}`), new Promise<string>(z => setTimeout(z, 5000, 'the page does not answer'))]).catch(x => String(x))
    throw new Error(`Opening ${url} hung. Unanswered: ${[...open.get(page)!].join(' ') || 'nothing'}. Page: ${state}`, { cause: e })
  }
}
export async function go(page: Page, route: string) {
  await load(page, 'about:blank'); await load(page, './#' + route)
  await expect(page.locator('h1').first()).toBeVisible()
}
export async function signIn(page: Page, email: string, wide = true) {
  await go(page, 'preferences')
  await page.getByLabel('Email', { exact: true }).fill(email); await page.getByRole('button', { name: 'Email me a code' }).click()
  await page.getByLabel('Code from the email').fill(await code2(email)); await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  if (wide) await synced(page)
}
async function code2(email: string) { await expect.poll(() => code(email)).toMatch(/^\d{6}$/); return code(email) }
export const synced = (page: Page) => expect(page.locator('aside [data-sync]')).toHaveAttribute('data-sync', 'saved', { timeout: 12_000 })
/** Cut the connection to the account (the site itself still loads). Returns a way to restore it. */
export async function cut(page: Page, match: (method: string, path: string) => boolean = () => true) {
  const url = (u: URL) => u.origin === API
  await page.route(url, r => match(r.request().method(), new URL(r.request().url()).pathname) ? r.abort() : r.continue())
  return () => page.unroute(url)
}
export const quickAdd = async (page: Page, title: string) => { await page.getByLabel('Quick add task').fill(title); await page.keyboard.press('Enter'); await expect(page.getByRole('checkbox', { name: `Complete: ${title}` })).toBeVisible() }
export const stored = (page: Page, key: string) => page.evaluate(k => JSON.parse(localStorage.getItem('margin:v1:' + k) ?? 'null')?.data, key)
