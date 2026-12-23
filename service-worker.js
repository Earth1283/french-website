const CACHE_PREFIX = 'bonjour-survival-';
const CACHE_NAME = CACHE_PREFIX + BUILD_REVISION;
const shell = new URL('index.html', self.registration.scope).href;
const precache = [shell, ...BUILD_ASSETS.map(asset => new URL(asset, self.registration.scope).href)];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(precache)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;

  const path = new URL(request.url).pathname;
  if (/^\/api(?:\/|$)/i.test(path)) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(shell)) ?? Response.error();
    }));
    return;
  }

  if (!/\.(m?js|css|woff2?|ttf|svg|png|webp|ico)$/.test(path) &&
      !request.url.startsWith(new URL('pdf-resources/', self.registration.scope).href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreVary: precache.includes(request.url) });
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // A full cache should still allow the resource to load online.
      }
    }
    return response;
  })());
});
