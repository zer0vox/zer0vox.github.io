// Vite supplies only content-addressed files from this release. There is
// no install-time download. A visit to Home never caches unvisited routes.
const files = new Set(/* build assets */ [])
const cacheName = 'greenhueblues-assets-v1'

self.addEventListener('activate', event => {
  // Let the previous worker finish serving its open tabs before pruning.
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      const entries = await cache.keys()
      await Promise.all(entries
        .filter(entry => !files.has(new URL(entry.url).pathname))
        .map(entry => cache.delete(entry)))
    } catch {
      // Storage can be disabled even when worker registration succeeds.
    }
  })())
})

function reusable(response) {
  return response.status === 200 && !response.redirected &&
    !/text\/html/i.test(response.headers.get('content-type')) &&
    !/no-store|private/i.test(response.headers.get('cache-control'))
}

// The initial document remains uncontrolled. Copy its already downloaded
// assets out of the HTTP cache without making any extra network requests.
self.addEventListener('message', event => {
  if (event.data?.type !== 'warm' || !Array.isArray(event.data.paths)) return
  const paths = new Set(event.data.paths)
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    for (const path of files) {
      if (!paths.has(path) || await cache.match(path)) continue
      const response = await fetch(path, { mode: 'same-origin', cache: 'only-if-cached' }).catch(() => null)
      if (response && reusable(response)) await cache.put(path, response)
    }
  })().catch(() => {}))
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.mode === 'navigate' ||
      request.cache === 'no-store' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.search || !files.has(url.pathname)) return

  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null)
    if (cache && request.cache !== 'reload' && request.cache !== 'no-cache') {
      const hit = await cache.match(request).catch(() => null)
      if (hit) return hit
    }

    const response = await fetch(request)
    if (cache && reusable(response)) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
    }
    return response
  })())
})
