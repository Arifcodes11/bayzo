/* Bayzo service worker.
 *
 * VERSION BUMP NOTE: bump CACHE_VERSION on any release that changes the
 * app shell. skipWaiting + clients.claim mean a new worker takes over
 * immediately, and old caches are deleted on activate, so deploys can
 * never stale-lock. Hashed Vite assets are immutable and runtime-cached;
 * index.html is network-first so new deploys are picked up at once.
 */
const CACHE_VERSION = 'bayzo-v10';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined) // a missing shell file must not block install
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isApiRequest(url) {
  return url.pathname.startsWith('/api/');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never cache non-GET (booking/payment/auth POSTs) or cross-origin API
  // traffic (the Render backend). API GETs are network-first with no
  // cache fallback for auth-sensitive data.
  if (request.method !== 'GET') return;
  if (isApiRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }
  if (url.origin !== self.location.origin) return; // tiles/fonts: browser cache

  // Navigations: network-first, offline fallback to the cached shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response('Bayzo is offline. Reconnect and try again.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' },
            })
          );
        }),
    );
    return;
  }

  // Images (deck/area photos, icons): stale-while-revalidate.
  if (request.destination === 'image' || /\.(?:jpe?g|png|webp|svg|gif)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
    return;
  }

  // Hashed JS/CSS and other static assets: cache-first, fill from network.
  event.respondWith(
    caches.open(RUNTIME_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }),
  );
});
