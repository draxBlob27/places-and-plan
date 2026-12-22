// Cache only the exact public files in the build, never trips or search queries.
const cacheName = 'raasta-static-' + BUILD_HASH;
const files = PRECACHE.map((file) => new URL(file, self.registration.scope).href);
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(files);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('raasta-static-') && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !files.includes(e.request.url)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      if (e.request.url.endsWith('/routing.js')) {
        try {
          return await fetch(e.request, { cache: 'no-store' });
        } catch {
          return new Response('window.RAASTA_ROUTING="";', {
            headers: { 'Content-Type': 'text/javascript' },
          });
        }
      }
      return (await cache.match(e.request)) || fetch(e.request);
    })(),
  );
});
