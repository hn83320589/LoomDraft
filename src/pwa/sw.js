// 建置時由 vite.config.ts 填入版本與檔案清單。
const VERSION = '__VERSION__'
const FILES = __FILES__
const CACHE = `loomdraft-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // 跳過 HTTP 快取，避免把舊檔案存進新版本。
      cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('loomdraft-') && key !== CACHE) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'activate') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // 只存同源的靜態檔，內容不隨請求標頭改變；不忽略 Vary 的話，帶 Origin 的 JS 請求會找不到。
      const hit = await cache.match(request.mode === 'navigate' ? './' : request, {
        ignoreSearch: true,
        ignoreVary: true,
      })
      return hit ?? fetch(request)
    })(),
  )
})
