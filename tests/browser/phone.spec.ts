import { expect, test } from '@playwright/test'
import { go, inAccount, signIn, someone, visit } from './helpers'

/** The main things a student does, on an iPhone-sized touch screen in Safari's engine. (Not a real iPhone.) */
test('a first day on a phone: add, finish, focus, sign in', async ({ page }) => {
  const me = someone('phone'); await visit(page); await page.getByRole('button', { name: 'Tasks', exact: true }).tap()
  await page.getByLabel('Quick add task').fill('Read chapter 4'); await page.keyboard.press('Enter'); const box = page.getByRole('checkbox', { name: 'Complete: Read chapter 4' }); await expect(box).toBeVisible()
  await go(page, 'overview'); await page.getByRole('button', { name: 'Start on this' }).tap(); await expect(page.getByRole('timer')).toBeVisible(); await page.getByRole('button', { name: 'Discard' }).tap()
  await page.getByRole('button', { name: 'More' }).tap(); await page.getByRole('dialog', { name: 'More pages' }).getByRole('button', { name: 'Settings' }).tap(); await expect(page.locator('h1')).toHaveText('Settings')
  await signIn(page, me, false); await page.getByRole('button', { name: 'Add to my account' }).tap(); await expect.poll(async () => (await inAccount(me, 'tasks')).map(t => t.title)).toEqual(['Read chapter 4'])
  await go(page, 'tasks'); await box.tap(); await expect.poll(async () => (await inAccount(me, 'tasks'))[0].completed).toBe(true)
})
