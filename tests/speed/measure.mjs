// Speed on a simulated slow phone, the same conditions as the December 2026 audit:
// slow 4G (1.6 Mbit/s, 150 ms), processor 4x slower, 390px wide, empty cache.
//   node tests/speed/measure.mjs [address]   (default: the local test site; run `npm run build:test` and `node tests/support/serve.ts` first)
import { chromium } from '@playwright/test'
const site = process.argv[2] ?? 'http://127.0.0.1:4188/', b = await chromium.launch({ channel: 'chrome' })
for (const [name, hash] of [['landing', ''], ['overview', '#overview']]) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await c.newPage(), s = await c.newCDPSession(p)
  let bytes = 0, n = 0
  await s.send('Network.enable'); s.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; n++ })
  await s.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 }); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.addInitScript(() => { window.m = { shift: 0, blocked: 0 }; const on = (type, f) => new PerformanceObserver(l => l.getEntries().forEach(f)).observe({ type, buffered: true }); on('largest-contentful-paint', e => { window.m.main = e.startTime }); on('layout-shift', e => { if (!e.hadRecentInput) window.m.shift += e.value }); on('longtask', e => { window.m.blocked += Math.max(0, e.duration - 50) }) })
  await p.goto(site + hash); await p.waitForTimeout(13_000)
  const m = await p.evaluate(() => ({ ...window.m, first: performance.getEntriesByName('first-contentful-paint')[0]?.startTime }))
  console.log(`${name}: main content ${(m.main / 1000).toFixed(1)} s, first text ${(m.first / 1000).toFixed(1)} s, page busy ${(m.blocked / 1000).toFixed(1)} s, layout shift ${m.shift.toFixed(3)}, ${Math.round(bytes / 1024)} kB in ${n} files`)
  await c.close()
}
await b.close()
