const BUILD_REVISION = "b65198a71e9d296e";
const BUILD_ASSETS = ["paris.webp","practice.webp","favicon.svg","manifest.json","icon-192.png","icon-512.png","apple-touch-icon.png","assets/index-Bg_LWEUm.js","assets/chunk-Cyuzqnbw.js","assets/createLucideIcon-C90DVW8J.js","assets/middleware-C0Qup30Q.js","assets/learningPath-0h6WLZMg.js","assets/units-qCG7REKi.js","assets/unitCatalog-Bn3WoMXe.js","assets/progressStore-CwuA4VJG.js","assets/notebookStore-qlfip55p.js","assets/streak-dqKsjSM8.js","assets/irt-ChFqYg6v.js","assets/classroomStore-odr8HZpC.js","assets/index-CMsrUzDu.css","assets/Home-nUK-u4V-.js","assets/AnimatePresence-LvwIVrCU.js","assets/bookmark-D9Gj8Vps.js","assets/PersonalizeModal-CE3cI_ni.js","assets/Button-B27pM5Ov.js","assets/Modal-BJNJHidO.js","assets/hard-drive-CnMf7X8D.js","assets/lock-CnnoJtPh.js","assets/rotate-ccw-BW9xmlkq.js","assets/sparkles-DM1C8noR.js","assets/ProgressBar-DJwslEzD.js","assets/reviewQueue-BfOnjsfA.js","assets/Lesson-B9YdjCdO.js","assets/TranslationChallenge-sbYF5c_k.js","assets/circle-check-Bl7oCUXh.js","assets/circle-x-DO0t0kDV.js","assets/volume-2-QLIrAi21.js","assets/fuzzy-D4ibIEg5.js","assets/MicButton-CepF7Gzr.js","assets/mic-DYdW2fiq.js","assets/square-DZUvBFGA.js","assets/speech-zEjjhuV7.js","assets/conversationStore-Bd77WSoh.js","assets/recognition-Djr8rl-A.js","assets/spokenAnswer-uzrR1GiW.js","assets/DeepLessonReader-zsmsOR6V.js","assets/lib-C7NeEeAf.js","assets/deepLessons-BIeag9gc.js","assets/markdownPage-BFqd_oHv.js","assets/UnitDetail-Cf7huykm.js","assets/circle-CgnpZAUx.js","assets/dm-sans-latin-ext-wght-normal-BOFOeGcA.woff2","assets/dm-sans-latin-wght-normal-Xz1IZZA0.woff2","assets/fraunces-latin-ext-wght-normal-BEz0SrGU.woff2","assets/fraunces-latin-wght-normal-rT_7SC_4.woff2","assets/fraunces-vietnamese-wght-normal-C9DpIQ5T.woff2"];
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

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(shell)) ?? Response.error();
    }));
    return;
  }

  const path = new URL(request.url).pathname;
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
