import { expect, test } from '@playwright/test'
import { API, go, inAccount, quickAdd, signIn, someone, synced, visit } from './helpers'

/** Runs alone (see playwright.config.ts): it switches the stand-in server to a database without migration 0004. */
test('before migration 0004 is applied, everything still works (it just downloads more)', async ({ browser }) => {
  await fetch(`${API}/test/without-0004?on=1`)
  try {
    const me = someone('old'), a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage(); await visit(a); await signIn(a, me); await go(a, 'tasks'); await quickAdd(a, 'one'); await synced(a)
    await visit(b); await signIn(b, me); await go(b, 'tasks'); await quickAdd(b, 'two'); await synced(b); await a.evaluate(() => dispatchEvent(new Event('online'))); await expect(a.getByRole('checkbox', { name: 'Complete: two' })).toBeVisible(); expect(await inAccount(me, 'tasks')).toHaveLength(2)
  } finally { await fetch(`${API}/test/without-0004?on=0`) }
})
