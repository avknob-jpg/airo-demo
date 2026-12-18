/* Офлайн-оболочка приложения клиента (шаблон «Запись»).
   Кэш картинок и шрифтов — cache-first, остальное — network-first с падением в кэш.
   Данные клиники (пресеты) не кэшируются жёстко: их подменяет ?clinic=<id>. */

const CACHE = 'airo-client-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([
      './',
      './index.html',
      './app.css',
      './app.js',
      '../shared/clinic.js',
      '../shared/presets/airo.js',
      './assets/fonts/golos-cyr.woff2',
      './assets/fonts/piazzolla-cyr.woff2',
    ])).catch(() => undefined)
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
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isAsset = /\.(woff2|png|webp|svg|ico|jpe?g)$/.test(url.pathname);

  if (isAsset) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        return response;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
  );
});
