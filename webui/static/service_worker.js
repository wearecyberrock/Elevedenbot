// Assimilis World PWA Service Worker (v0.50.14)
// Network-First strategy with Cache Fallback for instant updates and offline support

const CACHE_NAME = 'assimilis-notes-v0.50.14';

const PRECACHE_ASSETS = [
  './',
  'notes.html',
  'notes.html?v=0.50.14',
  'assimilis-shell.html',
  'assimilis-shell.css?v=0.50.14',
  'assimilis-shell.js?v=0.50.14',
  'bothq.html',
  'openseo.html',
  'chatwoot.html',
  'superset.html',
  'book-to-skill.html',
  'erp.html',
  'hrms.html',
  'projects.html',
  'brand/assimilis-tokens.css',
  'brand/assimilis-tokens.css?v=0.50.14',
  'brand/assimilis-skins.css',
  'brand/assimilis-skins.css?v=0.50.14',
  'assimilis-notes.css',
  'assimilis-notes.css?v=0.50.14',
  'vendor/all-agents-in-one/bothq-scoped.css?v=0.50.14',
  'vendor/all-agents-in-one/bothq.css?v=0.50.14',
  'vendor/openseo/openseo-scoped.css?v=0.50.14',
  'vendor/openseo/openseo.css?v=0.50.14',
  'vendor/chatwoot/chatwoot-scoped.css?v=0.50.14',
  'vendor/chatwoot/chatwoot.css?v=0.50.14',
  'vendor/superset/superset-scoped.css?v=0.50.14',
  'vendor/superset/superset.css?v=0.50.14',
  'vendor/book-to-skill/book-to-skill-scoped.css?v=0.50.14',
  'vendor/book-to-skill/book-to-skill.css?v=0.50.14',
  'assimilis-notes.js',
  'brand/assimilis-logo-live.js?v=0.50.14',
  'brand/assimilis-eye.js?v=0.50.14',
  'vendor/roamies/sfx.js?v=0.50.14',
  'vendor/roamies/voice-out.js?v=0.50.14',
  'vendor/roamies/markdown.js?v=0.50.14',
  'vendor/roamies/core.js?v=0.50.14',
  'vendor/roamies/glass.js?v=0.50.14',
  'vendor/roamies/jarvis-look.js?v=0.50.14',
  'vendor/roamies/pen.js?v=0.50.14',
  'vendor/roamies/agent-tools.js?v=0.50.14',
  'vendor/roamies/agent.js?v=0.50.14',
  'vendor/roamies/10-dither.js?v=0.50.14',
  'vendor/roamies/ink3d.js?v=0.50.14',
  'vendor/roamies/world.js?v=0.50.14',
  'vendor/roamies/ink.js?v=0.50.14',
  'vendor/roamies/companion-ui.js?v=0.50.14',
  'assimilis-core.js?v=0.50.14',
  'assimilis-jarvis.js?v=0.50.14',
  'vendor/open-higgsfield/open-higgsfield.js?v=0.50.14',
  'vendor/all-agents-in-one/all-agents-in-one.js?v=0.50.14',
  'vendor/openseo/openseo.js?v=0.50.14',
  'vendor/chatwoot/chatwoot.js?v=0.50.14',
  'vendor/superset/superset.js?v=0.50.14',
  'vendor/book-to-skill/book-to-skill.js?v=0.50.14',
  'bothq-app.js?v=0.50.14',
  'openseo-app.js?v=0.50.14',
  'chatwoot-app.js?v=0.50.14',
  'superset-app.js?v=0.50.14',
  'book-to-skill-app.js?v=0.50.14',
  'biz-suite-app.js?v=0.50.14',
  'assimilis-notes.js?v=0.50.14',
  'favicon.svg',
  'favicon.svg?v=0.50.14',
  'favicon-32.png',
  'favicon-32.png?v=0.50.14',
  'brand/assimilis-icon-64.png',
  'brand/assimilis-mascot-animated.svg',
  'brand/assimilis-mascot-thinking.svg',
  'brand/assimilis-logo-animated.svg',
  'brand/assimilis-logo-thinking.svg',
  'brand/assimilis-eye-thinking.svg',
  'brand/assimilis-eye-loading.svg',
  'brand/assimilis-eye-assimilating.svg',
  'brand/assimilis-eye-lite-thinking.svg',
  'brand/assimilis-eye-lite-loading.svg',
  'brand/assimilis-eye-lite-assimilating.svg',
  'vendor/katex/0.16.22/katex.min.css',
  'vendor/katex/0.16.22/katex.min.js',
  'vendor/katex/0.16.22/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/0.16.22/fonts/KaTeX_Math-Italic.woff2',
  'vendor/katex/0.16.22/fonts/KaTeX_Size1-Regular.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(asset).catch(() => {})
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
          if (name !== CACHE_NAME) return caches.delete(name);
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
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
