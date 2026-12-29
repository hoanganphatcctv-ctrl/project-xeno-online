// Project Xeno: Reloaded - PWA Service Worker v3.0 (Offline-First Media + Network-First Shell)
const CACHE_NAME = 'project-xeno-v3.0-20261230015702';
const MEDIA_CACHE_NAME = 'project-xeno-media-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/?source=pwa',
  '/game.min.js',
  '/manifest.json',
  '/favicon.ico',
  '/favicon.png',
  '/favicon-32x32.png',
  '/favicon-48x48.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        STATIC_ASSETS.map(async (asset) => {
          try {
            const res = await fetch(asset, { cache: 'no-cache' });
            if (res && res.ok) {
              await cache.put(asset, res);
            }
          } catch (e) {}
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== MEDIA_CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.hostname !== self.location.hostname
  ) {
    return;
  }

  // Chiến lược Cache-First + Revalidate nền cho hình ảnh, âm thanh, bản đồ (Offline 100% sau lần nạp đầu)
  const isMediaAsset = (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/audio/') ||
    url.pathname.startsWith('/map/')
  );

  if (isMediaAsset) {
    event.respondWith(
      caches.open(MEDIA_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) {
          // Cập nhật ngầm không chặn hiển thị
          fetch(req).then((fresh) => {
            if (fresh && fresh.status === 200) cache.put(req, fresh.clone()).catch(() => {});
          }).catch(() => {});
          return cached;
        }
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.status === 200) {
            cache.put(req, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch (err) {
          return new Response('', { status: 404 });
        }
      })
    );
    return;
  }

  // Network-First với Cache Fallback cho HTML/JS shell
  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseToCache).catch(() => {});
          });
        }
        return response;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(req, { ignoreSearch: true });
        if (cachedResponse) return cachedResponse;

        if (req.mode === 'navigate') {
          const cachedIndex =
            (await caches.match('/index.html', { ignoreSearch: true })) ||
            (await caches.match('/', { ignoreSearch: true })) ||
            (await caches.match('/?source=pwa', { ignoreSearch: true })) ||
            (await caches.match('./index.html', { ignoreSearch: true }));
          if (cachedIndex) return cachedIndex;
        }

        return new Response('Network error occurred', {
          status: 408,
          headers: { 'Content-Type': 'text/plain' }
        });
      })
  );
});
