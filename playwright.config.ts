import { defineConfig, devices } from '@playwright/test'

/** Browser tests run against a production build that talks to the stand-in Supabase in tests/support. */
export default defineConfig({
  testDir: 'tests/browser', fullyParallel: true, workers: process.env.CI ? 2 : 4, retries: 0, timeout: 60_000, expect: { timeout: 8_000 },
  reporter: process.env.CI ? [['list'], ['github'], ['./tests/support/slow-reporter.ts']] : [['list']],   // (github: failures are shown on the commit itself)
  outputDir: 'node_modules/.cache/playwright',
  use: { baseURL: 'http://127.0.0.1:4188/', viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: process.env.CI ? undefined : 'chrome' }, testIgnore: /phone|without-0004/ },
    { name: 'before-0004', use: { browserName: 'chromium', channel: process.env.CI ? undefined : 'chrome' }, testMatch: /without-0004/, dependencies: ['chrome'] },
    // Firefox, and WebKit (Safari's engine, though not Safari itself): the behaviour tests. Run with `npm run test:browser -- --project=firefox`.
    { name: 'firefox', use: { browserName: 'firefox' }, testIgnore: /quality|phone|without-0004/ },
    { name: 'webkit', use: { browserName: 'webkit' }, testIgnore: /quality|phone|without-0004/ },
    { name: 'phone', use: { ...devices['iPhone 15'], browserName: 'webkit' }, testMatch: /phone/ },
  ],
  webServer: [
    { command: 'node tests/support/fake-supabase.ts', url: 'http://127.0.0.1:54399/health', reuseExistingServer: !process.env.CI },
    { command: 'node tests/support/serve.ts', url: 'http://127.0.0.1:4188/', reuseExistingServer: !process.env.CI },
  ],
})
