/* Glaze Studio offline shell. Runtime-caches same-origin GET requests and
   pre-caches the hashed Vite assets referenced by index.html. */
const CACHE = 'glaze-studio-v4';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(CORE);
  try {
    const response = await fetch('./index.html', { cache: 'no-cache' });
    if (!response.ok) return;
    await cache.put('./index.html', response.clone());
    const html = await response.text();
    const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((url) => url.startsWith('./assets/') || url.startsWith('assets/'))
      .map((url) => new URL(url, self.registration.scope).href);
    if (assets.length) await cache.addAll(assets);
  } catch {
    // The core shell is still cached; assets will be cached on first use.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations are network-first so a rebuilt index.html (new hashed asset
  // names) is picked up; hashed assets stay cache-first.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => Response.error());
    })
  );
});
