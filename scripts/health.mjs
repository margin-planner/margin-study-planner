// Is Margin up? Asks only what any visitor can ask: no key, no account, no data. Exit code 1 if something is wrong.
//   node scripts/health.mjs [address of the site] [address of the Supabase project]
import { readFileSync } from 'node:fs'
const live = readFileSync(new URL('../src/lib/live.ts', import.meta.url), 'utf8'), of = n => new RegExp(`${n} = '([^']+)'`).exec(live)[1]
const site = process.argv[2] ?? `https://${of('LIVE_HOST')}/`, account = process.argv[3] ?? `https://${of('LIVE_PROJECT')}.supabase.co`
let bad = 0
async function check(what, ask) {
  const t = Date.now()
  for (let again = 0; ; again++) try { const wrong = await ask(); if (!wrong) { console.log(`ok       ${what} (${Date.now() - t} ms)`); return } throw new Error(wrong) } catch (e) {
    if (again < 2) { await new Promise(z => setTimeout(z, pause)); continue }   // a single hiccup is no news
    bad++; console.log(`PROBLEM  ${what}: ${e.name === 'TimeoutError' ? 'no answer' : e.message}`); return
  }
}
const pause = Number(process.env.HEALTH_PAUSE ?? 5000), patience = Number(process.env.HEALTH_TIMEOUT ?? 15_000)
const get = (u, o) => fetch(u, { signal: AbortSignal.timeout(patience), redirect: 'manual', ...o })
let page = ''
await check('the site opens', async () => { const r = await get(site); page = await r.text(); return r.status !== 200 ? `status ${r.status}` : !page.includes('id="root"') && 'not Margin' })
await check('its program file loads', async () => { const f = /assets\/[\w.-]+\.js/.exec(page)?.[0]; return !f ? 'none named in the page' : (await get(new URL(f, site))).status !== 200 && 'missing' })
await check('the security headers are sent', async () => !(await get(site)).headers.get('content-security-policy')?.includes(account) && 'missing, or for another account service')
await check('the offline part is there', async () => (await get(new URL('sw.js', site))).status !== 200 && 'missing')
await check('the sign-in service answers', async () => { const r = await get(`${account}/auth/v1/health`); return ![200, 401].includes(r.status) && `status ${r.status} (is the project paused?)` })
await check('the database answers and refuses strangers', async () => { const r = await get(`${account}/rest/v1/tasks?select=id&limit=1`); return r.status !== 401 && `status ${r.status}, 401 expected` })
process.exitCode = bad ? 1 : 0
