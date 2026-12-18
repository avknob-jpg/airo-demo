/* Кабинет администратора — офлайн-оболочка (шаблон «Запись»).
   Стратегия: сеть в приоритете, кэш — если сети нет. Так правки видны сразу. */

const CACHE = 'airo-admin-v1';
const SHELL = [
  './',
  './index.html',
  './assets/admin.css',
  './assets/admin.js',
  '../shared/clinic.js',
  '../shared/presets/airo.js',
  './assets/fonts/golos-cyr.woff2',
  './assets/fonts/golos-lat.woff2',
  './assets/fonts/piazzolla-cyr.woff2',
  './assets/fonts/piazzolla-lat.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
  );
});
