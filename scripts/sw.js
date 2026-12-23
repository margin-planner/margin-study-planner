/* Margin's service worker. vite.config.ts fills in VERSION and FILES when building.
 * It only ever answers for this site's own files: requests to the account (Supabase) are not
 * touched, so nothing personal is cached here. */
const CACHE = 'margin-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))))
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('margin-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting() })

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  // The page itself: newest first, so a new version is noticed; the saved copy when offline or very slow.
  if (e.request.mode === 'navigate') {
    if (!url.pathname.endsWith('/') && !url.pathname.endsWith('/index.html')) return
    const fresh = fetch(e.request)
    const slow = new Promise(r => setTimeout(r, 4000)).then(() => caches.match('./index.html', { cacheName: CACHE }))
    e.respondWith(Promise.race([fresh, slow]).then(r => r || fresh).catch(() => caches.match('./index.html', { cacheName: CACHE }).then(r => r || Response.error())))
    return
  }
  // Built files have a fingerprint in their name, so a saved copy is always the right one.
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && url.pathname.includes('/assets/')) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))) }
    return r
  })))
})
