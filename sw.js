const CACHE_NAME = 'jsp-v38';
const PRECACHE = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/data.js',
  '/js/engine.js',
  '/js/backend.js',
  '/js/storefront.js',
  '/js/app.js',
  '/manifest.json',
  '/icons/logo-192.png',
  '/icons/logo-512.png',
  '/image/tanpa%20teks.png'
];

// Install: precache critical assets
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => c.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// Activate: clean old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || 'Pesanan baru JS Parfume';
  const options = {
    body: payload.body || 'Ada pembaruan pesanan toko online.',
    icon: '/icons/logo-192.png',
    badge: '/icons/logo-192.png',
    tag: payload.tag || 'js-parfume-order',
    data: { url: payload.url || '/#pesananonline' },
    renotify: true
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/#pesananonline', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});

// Fetch: Network-first for API, Cache-first for static assets
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  if (url.pathname.startsWith('/.netlify/functions/') || e.request.method !== 'GET') {
    e.respondWith(fetch(e.request));
    return;
  }

  // Supabase API calls & CDN libs: network-first with timeout fallback
  if (url.hostname.includes('supabase') ||
      url.hostname.includes('cdn.') ||
      url.hostname.includes('fonts.')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          // Cache successful CDN responses for offline
          if (res.ok && (url.hostname.includes('cdn.') || url.hostname.includes('fonts.'))) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Local static assets: cache-first (instant load)
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) {
        // Serve cache immediately, update in background (stale-while-revalidate)
        fetch(e.request).then(res => {
          if (res.ok) {
            caches.open(CACHE_NAME).then(c => c.put(e.request, res));
          }
        }).catch(() => {});
        return cached;
      }
      return fetch(e.request).then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
        }
        return res;
      });
    })
  );
});

