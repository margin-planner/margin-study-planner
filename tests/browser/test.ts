import { test as base, type Browser, type BrowserContext } from '@playwright/test'

/**
 * Playwright's `test`, which also notes what the browser said while a test ran. If the test fails, the notes are
 * attached and shown on the commit (tests/support/slow-reporter.ts). Only paths and messages: no query, header or body,
 * so no codes, tokens or typed text of a form.
 */
export const test = base.extend<{ notes: void }>({
  notes: [async ({ browser }, use, info) => {
    const started = Date.now(), notes: string[] = [], contexts: BrowserContext[] = [], make = browser.newContext
    const clean = (s: string) => s.replace(/[?][^\s"')]*/g, '').replace(/eyJ[\w.-]+/g, '(token)').replace(/\s+/g, ' ').slice(0, 220)
    const note = (what: string) => { if (notes.length < 200) notes.push(`${((Date.now() - started) / 1000).toFixed(1)}s ${what}`) }
    browser.newContext = async function (this: Browser, ...a: Parameters<Browser['newContext']>) {
      const c = await make.apply(browser, a), n = contexts.push(c)
      c.on('page', p => {
        const who = `context ${n} page ${c.pages().length}`
        p.on('console', m => { if (m.type() === 'error') note(`${who} console: ${clean(m.text())}`) }); p.on('pageerror', e => note(`${who} error: ${clean(e.message)}`)); p.on('crash', () => note(`${who} CRASHED`))
        p.on('requestfailed', r => note(`${who} request failed: ${r.method()} ${clean(r.url())} ${r.failure()?.errorText ?? ''}`)); p.on('framenavigated', f => { if (f === p.mainFrame()) note(`${who} at ${clean(f.url())}`) })
      })
      return c
    } as Browser['newContext']
    await use()
    browser.newContext = make
    if (info.status !== info.expectedStatus) await info.attach('what the browser said', { contentType: 'text/plain', body: `${browser.browserType().name()} ${browser.version()}. ${notes.slice(-25).join(' | ') || 'nothing'}` })
  }, { auto: true }],
})
export { expect } from '@playwright/test'
