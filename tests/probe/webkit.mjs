// TEMPORARY: which part makes opening a page hang in WebKit on Linux? One factor differs per variant.
import { webkit } from '@playwright/test'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
const iso = t => new Date(t).toISOString()
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
const variant = process.argv[2].replace(/2$/, ''), seconds = Number(process.argv[3] ?? 100), root = 'node_modules/.cache/test-site'
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.ico': 'image/x-icon' }
const rules = JSON.parse(readFileSync('vercel.json', 'utf8')).headers, log = [], say = (...x) => { log.push([Date.now(), ...x]); if (log.length > 400) log.shift() }
let sockets = 0
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname, file = join(root, path.endsWith('/') ? path + 'index.html' : path), t = Date.now(), id = q.socket.id
  say('server got', q.url, 'socket', id); r.on('close', () => say('server', r.writableFinished ? 'answered' : 'CUT OFF', q.url, 'socket', id, Date.now() - t, 'ms'))
  if (!existsSync(file) || !statSync(file).isFile()) { r.writeHead(404); return r.end() }
  if (variant !== 'no-headers') for (const rule of rules) if (new RegExp(`^${rule.source}$`).test(path)) for (const h of rule.headers) r.setHeader(h.key, h.value.replace('; upgrade-insecure-requests', ''))
  if (!variant.endsWith('no-coop')) r.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  if (variant === 'close') r.setHeader('connection', 'close')
  r.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  if (variant === 'buffer') r.end(readFileSync(file)); else createReadStream(file).pipe(r)
})
server.on('connection', s => { s.id = ++sockets; say('server socket', s.id, 'open'); s.on('close', () => say('server socket', s.id, 'closed')) })
await new Promise(z => server.listen(0, '127.0.0.1', z)); const base = `http://127.0.0.1:${server.address().port}/`
// Another website, without any special headers, that links to Margin: how real visitors arrive.
const other = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<h2>other site</h2><a href="${base}privacy.html?${new URL(q.url, 'http://x').search.slice(1)}">to Margin</a>`) }); await new Promise(z => other.listen(0, z)); const away = `http://localhost:${other.address().port}/`
const url = r => variant === 'static' ? `${base}privacy.html?${r}` : `${base}#${r}`
const end = Date.now() + seconds * 1000; let opened = 0, hung = 0, slowest = 0
async function worker(w) {
  const browser = await webkit.launch(); if (w === 0) console.log('webkit', browser.version())
  while (Date.now() < end) {
    const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } }), page = await context.newPage(); let step = 'first', began = 0
    try { for (const r of ['overview', 'preferences', 'tasks', 'goals', 'sessions']) {
      step = r; const t = Date.now()
      if (variant.startsWith('link')) {
        await page.goto(`${away}?${r}`, { timeout: 15_000 }); say(`w${w} clicks`, r); began = Date.now(); await page.locator('a').click({ noWaitAfter: true }); await page.locator('h1').first().waitFor({ timeout: 15_000 }); opened++; slowest = Math.max(slowest, Date.now() - began); continue
      }
      if (variant !== 'direct') await page.goto('about:blank', { timeout: 15_000 }); else if (r !== 'overview') await page.evaluate(() => { document.title = 'old' })
      began = Date.now(); say(`w${w} opens`, r); if (variant === 'direct') await page.goto(url(r).replace('#', `?${opened}#`), { timeout: 15_000 }); else await page.goto(url(r), { timeout: 15_000 })
      await page.locator('h1').first().waitFor({ timeout: 15_000 }); opened++; slowest = Math.max(slowest, Date.now() - t)
    } } catch (e) {
      hung++
      const state = await Promise.race([page.evaluate(() => `${location.href} ${document.readyState} h1 ${document.querySelector('h1')?.textContent}`).catch(x => 'evaluate failed: ' + String(x).slice(0, 150)), new Promise(z => setTimeout(z, 4000, 'page does not answer'))])
      if (hung <= 3) console.log(`HANG w${w} at ${step}: ${String(e).split('\n')[0]} | page: ${state}\n` + log.filter(l => l[0] > began - 20 && l[0] < began + 500).map(l => `   +${l[0] - began} ${l.slice(1).join(' ')}`).join('\n') + `\nPROTOCOL ${iso(began - 60)} ${iso(began + 700)}`)
    }
    await Promise.race([context.close(), new Promise(z => setTimeout(z, 5000))])
  }
  await Promise.race([browser.close(), new Promise(z => setTimeout(z, 5000))])
}
await Promise.all([worker(0), worker(1)])
const text = `${variant}: ${opened} pages opened, ${hung} hung, slowest ${slowest} ms, ${sockets} connections`; console.log(text); if (process.env.CI) console.log(`::notice title=Probe ${variant}::${text}`)
process.exit(0)
