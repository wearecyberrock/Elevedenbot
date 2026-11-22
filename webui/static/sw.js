/**
 * Hermes WebUI Service Worker
 * Minimal PWA service worker — enables "Add to Home Screen".
 * No offline caching of API responses (the UI requires a live backend).
 * Caches only static shell assets so the app shell loads fast on repeat visits.
 */

// Cache version is injected by the server at request time (routes.py /sw.js handler).
// Bumps automatically whenever the git commit changes — no manual edits needed.
const CACHE_NAME = 'hermes-shell-__WEBUI_VERSION__';

// Static assets that form the app shell.
//
// Versioned assets (CSS + JS) include `?v=__WEBUI_VERSION__` to match the
// query string the page sends — see index.html. Without the version query
// here, every cache lookup against `?v=...` URLs would miss and fall through
// to network, defeating the pre-cache.
//
// Do not pre-cache './' or login assets here: under password auth they can be
// either the authenticated app shell or login code, and stale cached responses
// can make valid password submits fail until the user clears browser cache.
// Navigations populate './' only after a successful non-redirect network load.
const VQ = '?v=__WEBUI_VERSION__';
const SHELL_ASSETS = [
  './static/style.css' + VQ,
  './static/pwa-startup.js' + VQ,
  './static/boot.js' + VQ,
  './static/assistant_turn_anchors.js' + VQ,
  './static/ui.js' + VQ,
  './static/messages.js' + VQ,
  './static/sessions.js' + VQ,
  './static/panels.js' + VQ,
  './static/commands.js' + VQ,
  './static/icons.js' + VQ,
  './static/i18n.js' + VQ,
  './static/workspace.js' + VQ,
  './static/terminal.js' + VQ,
  './static/onboarding.js' + VQ,
  './static/vendor/smd.min.js' + VQ,
  './static/vendor/katex/0.16.22/katex.min.css' + VQ,
  './static/vendor/katex/0.16.22/katex.min.js' + VQ,
  './static/vendor/katex/0.16.22/katex.min.css',
  './static/vendor/katex/0.16.22/katex.min.js',
  './static/vendor/katex/0.16.22/fonts/KaTeX_Main-Regular.woff2',
  './static/vendor/katex/0.16.22/fonts/KaTeX_Math-Italic.woff2',
  './static/vendor/katex/0.16.22/fonts/KaTeX_Size1-Regular.woff2',
  './static/notes.html',
  './static/assimilis-shell.html',
  './static/assimilis-shell.css?v=0.50.27',
  './static/assimilis-shell.js?v=0.50.27',
  './static/bothq.html',
  './static/openseo.html',
  './static/chatwoot.html',
  './static/superset.html',
  './static/book-to-skill.html',
  './static/erp.html',
  './static/hrms.html',
  './static/projects.html',
  './static/brand/assimilis-tokens.css',
  './static/brand/assimilis-tokens.css?v=0.50.27',
  './static/brand/assimilis-skins.css',
  './static/brand/assimilis-skins.css?v=0.50.27',
  './static/assimilis-notes.css',
  './static/assimilis-notes.css?v=0.50.27',
  './static/vendor/all-agents-in-one/bothq-scoped.css?v=0.50.27',
  './static/vendor/all-agents-in-one/bothq.css?v=0.50.27',
  './static/vendor/openseo/openseo-scoped.css?v=0.50.27',
  './static/vendor/openseo/openseo.css?v=0.50.27',
  './static/vendor/chatwoot/chatwoot-scoped.css?v=0.50.27',
  './static/vendor/chatwoot/chatwoot.css?v=0.50.27',
  './static/vendor/superset/superset-scoped.css?v=0.50.27',
  './static/vendor/superset/superset.css?v=0.50.27',
  './static/vendor/book-to-skill/book-to-skill-scoped.css?v=0.50.27',
  './static/vendor/book-to-skill/book-to-skill.css?v=0.50.27',
  './static/assimilis-notes.js',
  './static/brand/assimilis-logo-live.js?v=0.50.27',
  './static/brand/assimilis-eye.js?v=0.50.27',
  './static/vendor/roamies/sfx.js?v=0.50.27',
  './static/vendor/roamies/voice-out.js?v=0.50.27',
  './static/vendor/roamies/markdown.js?v=0.50.27',
  './static/vendor/roamies/core.js?v=0.50.27',
  './static/vendor/roamies/glass.js?v=0.50.27',
  './static/vendor/roamies/jarvis-look.js?v=0.50.27',
  './static/vendor/roamies/pen.js?v=0.50.27',
  './static/vendor/roamies/agent-tools.js?v=0.50.27',
  './static/vendor/roamies/agent.js?v=0.50.27',
  './static/vendor/roamies/10-dither.js?v=0.50.27',
  './static/vendor/roamies/ink3d.js?v=0.50.27',
  './static/vendor/roamies/world.js?v=0.50.27',
  './static/vendor/roamies/ink.js?v=0.50.27',
  './static/vendor/roamies/companion-ui.js?v=0.50.27',
  './static/assimilis-core.js?v=0.50.27',
  './static/assimilis-jarvis.js?v=0.50.27',
  './static/vendor/open-higgsfield/open-higgsfield.js?v=0.50.27',
  './static/vendor/all-agents-in-one/all-agents-in-one.js?v=0.50.27',
  './static/vendor/openseo/openseo.js?v=0.50.27',
  './static/vendor/chatwoot/chatwoot.js?v=0.50.27',
  './static/vendor/superset/superset.js?v=0.50.27',
  './static/vendor/book-to-skill/book-to-skill.js?v=0.50.27',
  './static/bothq-app.js?v=0.50.27',
  './static/openseo-app.js?v=0.50.27',
  './static/chatwoot-app.js?v=0.50.27',
  './static/superset-app.js?v=0.50.27',
  './static/book-to-skill-app.js?v=0.50.27',
  './static/biz-suite-app.js?v=0.50.27',
  './static/assimilis-notes.js?v=0.50.27',
  './static/favicon.svg',
  './static/favicon.svg?v=0.50.27',
  './static/favicon-32.png',
  './static/favicon-32.png?v=0.50.27',
  './manifest.json',
];

function deleteOldShellCaches() {
  return caches.keys().then((keys) =>
    Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    )
  );
}

// Install: prune old shell caches first, then pre-cache the app shell.
self.addEventListener('install', (event) => {
  event.waitUntil(
    deleteOldShellCaches().then(async () => {
      const cache = await caches.open(CACHE_NAME);
      // Pre-cache all shell assets individually so one network hiccup never discards others
      await Promise.all(
        SHELL_ASSETS.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('[sw] Non-fatal pre-cache skip:', asset, err);
          })
        )
      );
      // Ensure notes.html is available under all navigation alias keys
      const notesRes = await cache.match('./static/notes.html');
      if (notesRes) {
        await Promise.all([
          cache.put('./notes.html', notesRes.clone()).catch(() => {}),
          cache.put('./notes', notesRes.clone()).catch(() => {}),
          cache.put('/assimilis/notes', notesRes.clone()).catch(() => {}),
          cache.put('/assimilis/notes/', notesRes.clone()).catch(() => {}),
          cache.put('/assimilis/static/notes.html', notesRes.clone()).catch(() => {}),
        ]);
      }
    })
  );
  self.skipWaiting();
});

// Activate: keep the old-cache cleanup as a safety net in case install was
// interrupted or an older worker was already waiting.
self.addEventListener('activate', (event) => {
  event.waitUntil(deleteOldShellCaches());
  self.clients.claim();
});

// Fetch strategy:
// - API calls (/api/*, /stream) → always network (never cache)
// - Login assets → always network (never cache stale auth code)
// - Page navigations → network-first so auth redirects/cookies are honored
// - Shell assets → network-first with cache fallback
// - Everything else → network-only
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never intercept cross-origin requests
  if (url.origin !== self.location.origin) return;

  // Never intercept the service worker script itself. Returning a cached sw.js
  // prevents the browser from seeing a new cache version after local patches.
  if (url.pathname.endsWith('/sw.js')) return;

  // Login assets must always hit the network. Older login.js builds have had
  // subpath-sensitive auth POST paths; if the service worker caches one, the
  // password can keep failing until the user manually clears browser cache.
  if (
    url.pathname.endsWith('/login') ||
    url.pathname.endsWith('/static/login.js')
  ) {
    return;
  }

  // API and streaming endpoints — always go to network.
  // The WebUI may be mounted under a subpath such as /hermes/, so API
  // requests can look like /hermes/api/sessions rather than /api/sessions.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/api/') ||
    url.pathname.includes('/stream') ||
    url.pathname.startsWith('/health') ||
    url.pathname.includes('/health')
  ) {
    return; // let browser handle normally
  }

  // Page navigations must be network-first. A stale cached './' response can
  // otherwise hide the server's 302-to-login after auth expiry, or ignore a
  // freshly set login cookie until the user manually refreshes.
  if (event.request.mode === 'navigate') {
    // The World (/world, the Canvas tab's frame) is cached as notes.html, so it never replaces the navbar shell at './'.
    const isNotesNav = url.pathname.includes('/notes') || url.pathname.endsWith('/notes') || /\/world$/.test(url.pathname);
    event.respondWith(
      fetch(event.request).then((response) => {
        if (
          event.request.method === 'GET' &&
          response.status === 200 &&
          !response.redirected
        ) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(isNotesNav ? './static/notes.html' : './', clone));
        }
        return response;
      }).catch(async () => {
        // Resolve cached notes across all potential cache keys
        const getNotes = async () => {
          return (await caches.match('./static/notes.html', { ignoreSearch: true }))
            || (await caches.match('./notes.html', { ignoreSearch: true }))
            || (await caches.match('./notes', { ignoreSearch: true }))
            || (await caches.match('/assimilis/notes/', { ignoreSearch: true }))
            || (await caches.match('/assimilis/notes', { ignoreSearch: true }))
            || (await caches.match('/assimilis/static/notes.html', { ignoreSearch: true }))
            || (await caches.match('/notes', { ignoreSearch: true }));
        };

        // When network fetch fails (offline), boot directly into Assimilis Notes
        // on both phone and laptop. Chat requires a live backend LLM, so serving
        // the chat shell offline leaves the device stranded on a disabled gray screen.
        const notes = await getNotes();
        if (notes) return notes;

        // Emergency self-contained notes view if cache was unpopulated:
        // Reads directly from localStorage and allows note creation
        return new Response(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Assimilis Notes — Offline</title>' +
          '<style>' +
          'body{background:#07040a;color:#ece4e6;font-family:system-ui,-apple-system,sans-serif;margin:0;padding:24px;min-height:100vh;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;}' +
          '.wrap{width:100%;max-width:680px;display:flex;flex-direction:column;gap:16px;}' +
          'h1{color:#19d3f2;font-size:22px;letter-spacing:.05em;margin:0;display:flex;align-items:center;gap:10px;}' +
          '.badge{display:inline-block;padding:4px 10px;background:#1e1422;border:1px solid #4a2838;color:#a39aa6;border-radius:20px;font-size:12px;font-weight:600;}' +
          '#notesList{display:flex;flex-direction:column;gap:12px;}' +
          '.card{background:#12070b;border:1px solid #3d1b26;border-radius:10px;padding:16px;box-shadow:0 4px 14px rgba(0,0,0,.5);}' +
          '.card h3{margin:0 0 8px 0;font-size:16px;color:#19d3f2;}' +
          '.card p{margin:0;font-size:14px;color:#d8ccd0;white-space:pre-wrap;line-height:1.5;}' +
          '.editor{background:#12070b;border:1px solid #3d1b26;border-radius:10px;padding:16px;display:flex;flex-direction:column;gap:10px;}' +
          'textarea{width:100%;height:100px;background:#07040a;color:#ece4e6;border:1px solid #5a2632;border-radius:8px;padding:12px;font:inherit;box-sizing:border-box;resize:vertical;}' +
          'input{width:100%;background:#07040a;color:#ece4e6;border:1px solid #5a2632;border-radius:8px;padding:10px 12px;font:inherit;box-sizing:border-box;}' +
          '.actions{display:flex;gap:10px;align-items:center;}' +
          '.btn{padding:10px 18px;background:#19d3f2;color:#07040a;border:none;border-radius:8px;font-weight:800;cursor:pointer;font-size:14px;}' +
          '.btn-sec{background:#1e1422;color:#ece4e6;border:1px solid #4a2838;}' +
          '</style></head><body>' +
          '<div class="wrap">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<h1><span>📝</span> Assimilis Notes</h1>' +
          '<span class="badge">Offline Storage</span>' +
          '</div>' +
          '<div class="editor">' +
          '<input id="newTitle" placeholder="Note Title (Optional)..." />' +
          '<textarea id="newBody" placeholder="Write your note here... Saved directly to local storage."></textarea>' +
          '<div class="actions">' +
          '<button class="btn" onclick="addNote()">Save Note Locally</button>' +
          '<button class="btn btn-sec" onclick="window.location.reload()">🔄 Reconnect</button>' +
          '</div>' +
          '</div>' +
          '<div id="notesList">Loading your local notes…</div>' +
          '</div>' +
          '<script>' +
          'var KEY="assimilis_world_state_v0_10";' +
          'function loadNotes(){' +
          '  try{' +
          '    var raw = localStorage.getItem(KEY);' +
          '    var el = document.getElementById("notesList");' +
          '    if(!raw){ el.innerHTML = "<div class=\'card\'><p>No notes saved in local storage yet. Use the editor above to create your first note.</p></div>"; return; }' +
          '    var state = JSON.parse(raw);' +
          '    var pages = (state.pages && state.pages.length) ? state.pages : (state.currentBook ? state.currentBook.pages : []);' +
          '    if(!pages || !pages.length){ el.innerHTML = "<div class=\'card\'><p>Your notebooks are saved. Write a new note above.</p></div>"; return; }' +
          '    el.innerHTML = pages.map(function(p){' +
          '      return "<div class=\'card\'><h3>" + (p.title || "Untitled Note") + "</h3><p>" + (p.content || p.body || "(Empty)") + "</p></div>";' +
          '    }).join("");' +
          '  }catch(e){ document.getElementById("notesList").innerHTML = "<p>Error loading notes: " + e.message + "</p>"; }' +
          '}' +
          'function addNote(){' +
          '  var title = document.getElementById("newTitle").value.trim() || "Quick Note " + new Date().toLocaleDateString();' +
          '  var body = document.getElementById("newBody").value.trim();' +
          '  if(!body){ alert("Please write some text in the note first."); return; }' +
          '  try{' +
          '    var raw = localStorage.getItem(KEY) || "{}";' +
          '    var state = JSON.parse(raw);' +
          '    if(!state.pages) state.pages = [];' +
          '    state.pages.unshift({ id: "offline-" + Date.now(), title: title, content: body, updated: Date.now() });' +
          '    localStorage.setItem(KEY, JSON.stringify(state));' +
          '    document.getElementById("newTitle").value = "";' +
          '    document.getElementById("newBody").value = "";' +
          '    loadNotes();' +
          '  }catch(e){ alert("Save failed: " + e.message); }' +
          '}' +
          'loadNotes();' +
          '</script>' +
          '</body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      })
    );
    return;
  }

  // Only explicit shell assets are cached. Everything else should hit the
  // network so stale one-off files (especially auth/login scripts) do not get
  // trapped in CacheStorage until a manual cache clear.
  const scopePath = new URL(self.registration.scope).pathname;
  const relPath = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : url.pathname.replace(/^\/+/, '');
  const shellPath = './' + relPath.replace(/^\/+/, '') + url.search;
  const isNotesAsset = relPath.includes('assimilis-notes') || relPath.includes('notes.html') || relPath.includes('katex');
  if (!SHELL_ASSETS.includes(shellPath) && !isNotesAsset) return;

  // Shell assets: network-first with cache fallback. This keeps offline support
  // but avoids executing stale JS/CSS after a local hotfix when WEBUI_VERSION
  // has not changed yet (e.g. before a guarded restart updates the ?v token).
  event.respondWith(
    fetch(new Request(event.request, { cache: 'no-store' })).then((response) => {
      if (
        event.request.method === 'GET' &&
        response.status === 200
      ) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return response;
    }).catch(() => caches.match(event.request).then((cached) => cached || caches.match(shellPath, { ignoreSearch: true }).then((shellCached) => {
      if (shellCached) return shellCached;
      const altPath = shellPath.startsWith('./static/')
        ? './' + shellPath.slice('./static/'.length)
        : './static/' + shellPath.slice('./'.length);
      return caches.match(altPath, { ignoreSearch: true }).then((altCached) => {
        if (altCached) return altCached;
        return new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      });
    })))
  );
});


self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || './';
  const targetUrl = new URL(rawUrl, self.registration.scope || './').href;
  const targetPath = new URL(targetUrl).pathname;
  const samePath = (clientUrl) => {
    try { return new URL(clientUrl).pathname === targetPath; } catch (_e) { return false; }
  };
  const sameOrigin = (clientUrl) => {
    try { return new URL(clientUrl).origin === self.location.origin; } catch (_e) { return false; }
  };
  // A panel-intent navigation is still worth it, but ONLY for a sessionless
  // app-root target carrying the supported Tasks intent (the cron completion
  // emits `/?panel=tasks`; see `_notificationOptions` in static/messages.js).
  // Honoring that intent means an already-open tab on the app root must
  // actually LOAD it — boot's saved-chat restore otherwise wins and the click
  // opens the wrong panel. Only that case pays for a query-string match plus a
  // navigate.
  //
  // Every other notification keeps master's behaviour: match on pathname alone
  // and focus(). A session deep link inherits the current page's query string,
  // including `panel` (`_sessionUrlForSid` in static/sessions.js retains it),
  // so ANY `/session/<sid>` target must be classified as a session link, never
  // a panel intent — otherwise the inherited query is misread as the special
  // intent and an already-open chat is dropped onto the navigate branch: a full
  // reload that discards composer text still inside the 400ms draft-save
  // window. Pathname matching is what prevents a duplicate window there, and
  // the panel-intent classification is restricted to the sessionless app root.
  const targetCarriesPanelIntent = (() => {
    const scopeRoot = (() => {
      try { return new URL(self.registration.scope || './').pathname.replace(/\/+$/, '') || '/'; }
      catch (_e) { return '/'; }
    })();
    const targetRoot = (() => {
      try { return targetPath.replace(/\/+$/, '') || '/'; }
      catch (_e) { return '/'; }
    })();
    if (targetRoot !== scopeRoot) return false; // takes the application root, so the current chat may never be reloaded
    try {
      return new URL(targetUrl).searchParams.get('panel') === 'tasks';
    } catch (_e) { return false; }
  })();
  const samePathAndSearch = (clientUrl) => {
    try {
      const c = new URL(clientUrl);
      return c.pathname === targetPath && c.search === new URL(targetUrl).search;
    } catch (_e) { return false; }
  };
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((clientList) => {
      // Focus fast path. A panel intent is only honored when the URL carries
      // one: then the query string is part of the identity of the target, so
      // pathname + search must both match. Every other notification matches on
      // pathname alone, exactly as before, so an already-open chat is focus()ed
      // rather than reloaded.
      const targetClient = clientList.find((client) => (
        targetCarriesPanelIntent ? samePathAndSearch(client.url) : samePath(client.url)
      ) && 'focus' in client);
      if (targetClient) return targetClient.focus();

      const openNotificationWindow = () => (
        self.clients.openWindow ? self.clients.openWindow(targetUrl) : undefined
      );
      // Only a panel intent may reload a same-pathname tab. The intent lives in
      // the query string, so focusing alone would drop it and the user would
      // land on the restored chat; navigating makes boot see it. A session
      // notification must NOT come through here — reloading an open chat
      // discards composer text still inside the 400ms draft-save window — so it
      // falls through to the original any-same-origin-tab branch below.
      if (targetCarriesPanelIntent) {
        const samePathnameClient = clientList.find((client) => samePath(client.url) && 'navigate' in client);
        if (samePathnameClient) {
          return samePathnameClient.navigate(targetUrl)
            .then((client) => (client && 'focus' in client ? client.focus() : samePathnameClient.focus()))
            .catch(() => samePathnameClient.focus());
        }
      }
      const focusableClient = clientList.find((client) => sameOrigin(client.url) && 'focus' in client && 'navigate' in client);
      if (focusableClient && 'navigate' in focusableClient) {
        return focusableClient.navigate(targetUrl)
          .then((client) => (client && 'focus' in client ? client.focus() : focusableClient.focus()))
          .catch(() => focusableClient.focus());
      }
      return openNotificationWindow();
    })
  );
});
