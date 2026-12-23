import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, expect, it } from 'vitest'

const open: Server[] = [], asked: string[] = []
const serve = (f: RequestListener) => new Promise<string>(z => { const s = createServer((q, r) => { asked.push(`${q.method} ${q.url}`); f(q, r) }); open.push(s); s.listen(0, '127.0.0.1', () => z(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)) })
afterAll(() => open.forEach(s => { s.closeAllConnections(); s.close() }))
const run = (site: string, account: string) => new Promise<{ code: number; out: string }>(z => execFile(process.execPath, ['scripts/health.mjs', site + '/', account], { env: { ...process.env, HEALTH_PAUSE: '5', HEALTH_TIMEOUT: '400' } }, (e, out, err) => z({ code: e ? Number(e.code) : 0, out: out + err })))
const site = (account: string, more: RequestListener = () => {}) => serve((q, r) => { more(q, r); if (r.writableEnded) return; r.setHeader('content-security-policy', `connect-src 'self' ${account}`); r.end('<script src="./assets/index-a1.js"></script><div id="root"></div>') })
const account = (rest = 401) => serve((q, r) => { r.statusCode = q.url!.startsWith('/rest') ? rest : 200; r.end(rest === 200 ? '[{"title":"secret plan"}]' : '{}') })

it('a healthy site is six times ok, asked with GET only and without any key', async () => { const a = await account(), r = await run(await site(a), a); expect(r.out.match(/^ok /gm)).toHaveLength(6); expect(r.code).toBe(0); expect(asked.every(x => x.startsWith('GET '))).toBe(true) })
it('a site that is down, answers with an error, redirects or never answers is a problem, not a crash', async () => {
  const a = await account()
  for (const [s, says] of [['http://127.0.0.1:1', /PROBLEM {2}the site opens/], [await serve((_, r) => { r.statusCode = 500; r.end('secret stack') }), /status 500/], [await serve((_, r) => { r.writeHead(302, { location: 'https://example.test' }); r.end() }), /status 302/], [await serve(() => { /* never */ }), /the site opens: no answer/]] as const) { const r = await run(s, a); expect(r.out).toMatch(says); expect(r.code).toBe(1); expect(r.out).not.toMatch(/secret|at .*\.mjs/) }
})
it('a database that shows rows to strangers is reported without showing them; a paused project too', async () => { const a = await account(200), r = await run(await site(a), a); expect(r.out).toContain('refuses strangers: status 200'); expect(r.out).not.toContain('secret'); expect(r.code).toBe(1); const p = await serve((_, r) => { r.statusCode = 540; r.end() }); expect((await run(await site(p), p)).out).toContain('is the project paused?') })
it('one hiccup is no alarm', async () => { let n = 0; const a = await account(), s = await site(a, (_, r) => { if (n++ === 0) { r.statusCode = 502; r.end() } }); expect((await run(s, a)).code).toBe(0) })
it('the watch job runs on a schedule or by hand only, may only read, and gets no secret', () => { const y = readFileSync('.github/workflows/watch.yml', 'utf8'); expect(y).toMatch(/schedule:/); expect(y).not.toMatch(/^\s*(push|pull_request)/m); expect(y).not.toMatch(/secrets\./); expect(y).toContain('contents: read') })
