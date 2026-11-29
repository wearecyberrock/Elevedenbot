// Assimilis World PWA Service Worker (v0.50.63)
// Network-First strategy with Cache Fallback for instant updates and offline support

const CACHE_NAME = 'assimilis-notes-__WEBUI_VERSION__';

const PRECACHE_ASSETS = [
  './',
  'notes.html',
  'notes.html?v=0.50.71',
  'assimilis-shell.html',
  'assimilis-shell.css?v=0.50.71',
  'assimilis-shell.js?v=0.50.71',
  'bothq.html',
  'botkit.html',
  'brand/assimilis-tokens.css',
  'brand/assimilis-tokens.css?v=0.50.71',
  'brand/assimilis-controls.css?v=0.50.71',
  'brand/assimilis-skins.css',
  'brand/assimilis-skins.css?v=0.50.71',
  'assimilis-notes.css',
  'assimilis-notes.css?v=0.50.71',
  'vendor/all-agents-in-one/bothq-scoped.css?v=0.50.71',
  'vendor/all-agents-in-one/bothq.css?v=0.50.71',
  'assimilis-notes.js',
  'brand/assimilis-logo-live.js?v=0.50.71',
  'brand/assimilis-eye.js?v=0.50.71',
  'vendor/roamies/sfx.js?v=0.50.71',
  'vendor/roamies/voice-out.js?v=0.50.71',
  'vendor/roamies/markdown.js?v=0.50.71',
  'vendor/roamies/core.js?v=0.50.71',
  'vendor/roamies/glass.js?v=0.50.71',
  'vendor/roamies/jarvis-look.js?v=0.50.71',
  'vendor/roamies/pen.js?v=0.50.71',
  'vendor/roamies/agent-tools.js?v=0.50.71',
  'vendor/roamies/agent.js?v=0.50.71',
  'vendor/roamies/10-dither.js?v=0.50.71',
  'vendor/roamies/ink3d.js?v=0.50.71',
  'vendor/roamies/world.js?v=0.50.71',
  'vendor/roamies/ink.js?v=0.50.71',
  'vendor/roamies/companion-ui.js?v=0.50.71',
  'assimilis-holo-engine.js?v=0.50.71',
  'assimilis-core.js?v=0.50.71',
  'assimilis-jarvis.js?v=0.50.71',
  'assimilis-command.css?v=0.50.71',
  'brand/assimilis-graphite.css?v=0.50.71',
  'assimilis-command.js?v=0.50.71',
  'assimilis-delegation.css?v=0.50.71',
  'assimilis-delegation.js?v=0.50.71',
  'assimilis-holo.css?v=0.50.71',
  'assimilis-holo-output.css?v=0.50.71',
  'assimilis-holo-output.js?v=0.50.71',
  'assimilis-holo-objects.css?v=0.50.71',
  'assimilis-holo-objects.js?v=0.50.71',
  'assimilis-holo-studio.css?v=0.50.71',
  'assimilis-cad.js?v=0.50.71',
  'assimilis-spatial-stage.js?v=0.50.71',
  'assimilis-holo-webgl.js?v=0.50.71',
  'assimilis-holo-studio.js?v=0.50.71',
  'assimilis-holo.js?v=0.50.71',
  'vendor/open-higgsfield/open-higgsfield.js?v=0.50.71',
  'vendor/all-agents-in-one/all-agents-in-one.js?v=0.50.71',
  'bothq-app.js?v=0.50.71',
  'botkit-app.js?v=0.50.71',
  'assimilis-notes.js?v=0.50.71',
  'favicon.svg',
  'favicon.svg?v=0.50.71',
  'favicon-32.png',
  'favicon-32.png?v=0.50.71',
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
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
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
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.includes('/api/') ||
    url.pathname.includes('/stream') ||
    url.pathname.includes('/health') ||
    url.pathname.endsWith('/sw.js') ||
    url.pathname.endsWith('/service_worker.js') ||
    url.pathname.endsWith('.json')
  ) {
    return;
  }
  event.respondWith(
    fetch(new Request(event.request, { cache: 'no-store' }))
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
