/* WisdomCampus v16 Sovereign Zenith · Service Worker (same-origin shell only) */
const CACHE_NAME = 'wc-shell-v16';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './eval/index.html',
  './transparency/index.html',
  './assets/brand-mark-v7-64.png',
  './assets/brand-mark-v7-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(PRECACHE_URLS.map(url => cache.add(url)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith('wc-shell-') && k !== CACHE_NAME)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch {
        const cached = await caches.match(req);
        if (cached) return cached;
        const cleanPath = url.pathname.replace(/\/+$/, '');
        if (cleanPath.endsWith('/eval')) {
          const sub = await caches.match('./eval/index.html');
          if (sub) return sub;
        }
        if (cleanPath.endsWith('/transparency')) {
          const sub = await caches.match('./transparency/index.html');
          if (sub) return sub;
        }
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  const path = url.pathname;
  if (/\/sw\.js$/i.test(path)) return;
  const isStaticAsset = /\/(?:assets|js|fonts)\//i.test(path) || /\.(?:css|js|png|webp|ico|svg|woff2?|json)$/i.test(path);
  if (!isStaticAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    const netPromise = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => cached || Response.error());
    return cached || netPromise;
  })());
});
