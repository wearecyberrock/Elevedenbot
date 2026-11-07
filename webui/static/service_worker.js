// Assimilis Notes PWA Service Worker (v2.6.0)
// Network-First strategy with Cache Fallback for instant updates and offline support

const CACHE_NAME = 'assimilis-notes-v2.6.0';

const PRECACHE_ASSETS = [
  './',
  'notes.html',
  'notes.html?v=2.6.0',
  'assimilis-notes.css',
  'assimilis-notes.css?v=2.6.0',
  'assimilis-notes.js',
  'assimilis-notes.js?v=2.6.0',
  'favicon.svg',
  'vendor/katex/0.16.22/katex.min.css',
  'vendor/katex/0.16.22/katex.min.js',
  'vendor/katex/0.16.22/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/0.16.22/fonts/KaTeX_Math-Italic.woff2',
  'vendor/katex/0.16.22/fonts/KaTeX_Size1-Regular.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[ServiceWorker] Pre-caching Assimilis Notes v2.6.0 assets');
      return Promise.all(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('[ServiceWorker] Some pre-cache assets skipped:', asset, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[ServiceWorker] Purging obsolete cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Network-First with Cache Fallback (including ignoreSearch so versioned queries always hit cache offline)
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const resClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resClone));
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('./') || caches.match('notes.html', { ignoreSearch: true });
          }
        });
      })
  );
});
