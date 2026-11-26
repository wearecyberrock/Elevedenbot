/* Assimilis shell: the agent navbar (DAOP2 step 1, owner 2026-11-20).
 *
 * One bar across the top; each tab is one agent or app in its own full GUI, in its own frame. A frame loads the first
 * time its tab opens and then stays alive, so switching tabs never resets what you were doing. The Canvas tab is the
 * Assimilis World as it was; the agents the World draws itself (the Assimilis Core, OpenCode, Higgsfield's studio,
 * Quantgent) open as a "solo" World: their own instance on their own canvas, never the one on your main canvas.
 * Hermes is the engine under all of it and has no tab.
 */
(function () {
  'use strict';

  const ROOT = (() => {
    const p = window.location.pathname || '/';
    if (p.startsWith('/assimilis/') || p === '/assimilis') return '/assimilis/';
    if (p.includes('/static/')) return p.slice(0, p.indexOf('/static/') + 1);
    return '/';
  })();
  const WORLD = ROOT + 'world';

  // A frame that loads the home page (a link to "./" inside a tab) gets the World, never a second navbar.
  if (window.self !== window.top) {
    window.location.replace(WORLD + window.location.search + window.location.hash);
    return;
  }

  const ICONS = {
    memory: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
    brush: '<path d="M14 4l6 6-8.5 8.5a3 3 0 0 1-4.2 0l-1.8-1.8a3 3 0 0 1 0-4.2z"/><path d="M5 19l-1 2"/>',
    clapper: '<path d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 10l-.8-3.2 15.5-3.9.8 3.2zM8.2 5.6l2.6 3.3M13 4.4l2.6 3.3"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    chart: '<path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/>',
    box: '<path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/>',
    people: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>'
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  // Every tab opens the agent's FULL app (owner, 2026-11-20: no partial GUIs).
  //   full: addresses of the full app, tried in order; the first that answers opens.
  //   solo: the World draws this one itself (the Assimilis Core): a solo World, its own instance (SOLO_SPECS).
  //   builtIn / builtInPage: if no full app answers, the tab says so and offers this built-in version (a solo World, or
  //   an Assimilis page), never by itself (AGENTS.md, Actual GUI rule, 2026-11-21).
  const CFG = window.__ASSIMILIS_SHELL__ || {};
  const OPENCODE_FULL = (typeof CFG.opencodeUrl === 'string' && CFG.opencodeUrl && !/:8443\/?$/.test(CFG.opencodeUrl)) ? CFG.opencodeUrl : '/opencode/';
  // The real apps on their own ports of this host (deployment/assimilis-real-apps), as the server worked them out.
  const APPS = window.__ASSIMILIS_APPS__ || {};
  const real = (app, path) => (typeof APPS[app] === 'string' && APPS[app] ? [APPS[app].replace(/\/$/, '') + path] : []);
  const TABS = [
    { id: 'assimilis',  label: 'Assimilis',    icon: 'spark',  solo: 'core' },
    { id: 'canvas',     label: 'Canvas',       icon: 'grid',   world: true },
    { id: 'memory',     label: 'Memory',       icon: 'memory', solo: 'memory' },
    { id: 'bothq',      label: 'Bot HQ',       icon: 'users',  full: [ROOT + 'bothq'] },
    { id: 'opencode',   label: 'OpenCode',     icon: 'code',   full: [OPENCODE_FULL], builtIn: 'opencode' },
    { id: 't3code',     label: 'T3 Code',      icon: 'code',   full: ['/t3code/'] },
    { id: 'opendesign', label: 'Open Design',  icon: 'brush',  full: ['/design/'] },
    { id: 'higgsfield', label: 'Higgsfield',   icon: 'film',   full: ['/higgsfield'], builtIn: 'higgsfield' },
    { id: 'carmic',     label: 'Carmic',       icon: 'clapper', solo: 'carmic' },
    { sep: true },
    { id: 'chatwoot',   label: 'Chatwoot',     icon: 'chat',   full: real('chatwoot', '/'), builtInPage: 'chatwoot', realApp: 'chatwoot' },
    { id: 'superset',   label: 'Superset',     icon: 'chart',  full: real('superset', '/'), builtInPage: 'superset', realApp: 'superset' },
    { id: 'erp',        label: 'ERPNext',      icon: 'box',    full: real('frappe', '/app'), builtInPage: 'erp', realApp: 'frappe' },
    { id: 'hrms',       label: 'HRMS',         icon: 'people', full: real('frappe', '/app/hr'), builtInPage: 'hrms', realApp: 'frappe' },
    { id: 'appflowy',   label: 'AppFlowy',     icon: 'list',   full: real('appflowy', '/app'), realApp: 'appflowy' },
    { id: 'projects',   label: 'OpenProject',  icon: 'list',   full: ['/openproject/'], builtInPage: 'projects', realApp: 'openproject' },
    { id: 'openseo',    label: 'OpenSEO',      icon: 'search', full: real('openseo', '/'), builtInPage: 'openseo', realApp: 'openseo' },
    { id: 'quantgent',  label: 'Quantgent',    icon: 'trend',  full: ['/assimilis/quantgent/'], builtIn: 'quantgent' },
    { id: 'booktoskill', label: 'book-to-skill', icon: 'book', full: real('book_to_skill', '/'), builtInPage: 'book-to-skill', realApp: 'book_to_skill' }
  ];
  const byId = Object.fromEntries(TABS.filter((t) => t.id).map((t) => [t.id, t]));
  const TAB_KEY = 'assimilis_shell_tab';
  const DEFAULT_TAB = 'canvas';

  // Anything on the home address (?panel=settings, ?template=uwi, ...) is meant for the World: the Canvas tab gets it.
  const homeQuery = window.location.search || '';

  const soloUrl = (name) => WORLD + '?solo=' + encodeURIComponent(name);
  const sameOrigin = (url) => { try { return new URL(url, window.location.href).origin === window.location.origin; } catch (_) { return false; } };
  const opened = new Map();          // tab id -> the address its frame shows

  function tabUrl(tab) {
    if (opened.has(tab.id)) return opened.get(tab.id);
    if (tab.solo) return soloUrl(tab.solo);
    if (tab.world) return WORLD + homeQuery;
    return (tab.full && tab.full[0]) || '';
  }

  // Is a real app installed and answering? The server checks on its own loopback (GET /api/world/real-apps): a page on
  // the real site may not fetch other ports, so the browser cannot tell.
  let realStatus = null;
  async function realAppUp(app) {
    if (!realStatus) {
      realStatus = fetch(ROOT + 'api/world/real-apps', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : {}))
        .then((d) => (d && d.apps) || {}).catch(() => ({}));
      setTimeout(() => { realStatus = null; }, 30000);
    }
    const st = (await realStatus)[app];
    return Boolean(st && st.up);
  }
  // Does a full app answer here? Same-origin: a 2xx answer. Another port: it answers at all.
  async function answers(url) {
    try {
      if (sameOrigin(url)) { const r = await fetch(url, { credentials: 'same-origin', redirect: 'follow' }); return r.ok; }
      await fetch(url, { mode: 'no-cors', credentials: 'include' });
      return true;
    } catch (_) { return false; }
  }

  const bar = document.getElementById('asTabs');
  const stage = document.getElementById('asStage');
  const panes = new Map();
  let current = '';

  function readTab() {
    try { const t = localStorage.getItem(TAB_KEY); return byId[t] ? t : ''; } catch (_) { return ''; }
  }
  function writeTab(id) {
    try { localStorage.setItem(TAB_KEY, id); } catch (_) {}
  }

  function renderBar() {
    bar.innerHTML = TABS.map((t) => t.sep ? '<span class="as-sep" aria-hidden="true"></span>' :
      `<button type="button" class="as-tab" role="tab" id="as-tab-${t.id}" data-tab="${t.id}" aria-controls="as-pane-${t.id}" aria-selected="false" tabindex="-1">${icon(t.icon)}<span>${t.label}</span></button>`
    ).join('');
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('.as-tab');
      if (b) open(b.dataset.tab);
    });
    bar.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      const ids = TABS.filter((t) => t.id).map((t) => t.id);
      let i = ids.indexOf(current);
      if (e.key === 'ArrowRight') i = (i + 1) % ids.length;
      else if (e.key === 'ArrowLeft') i = (i - 1 + ids.length) % ids.length;
      else if (e.key === 'Home') i = 0;
      else i = ids.length - 1;
      e.preventDefault();
      open(ids[i]);
      const btn = document.getElementById('as-tab-' + ids[i]);
      if (btn) btn.focus();
    });
  }

  function note(pane, tab, title, text) {
    const url = tabUrl(tab);
    pane.innerHTML = `<div class="as-note"><div class="as-note-card"><h2>${title}</h2><p>${text}</p>
      <div class="as-actions"><button type="button" class="as-btn primary" data-act="retry">Try again</button>
      ${url ? `<a class="as-btn" href="${url}" target="_blank" rel="noopener">Open in its own window</a>` : ''}
      ${tab.builtIn || tab.builtInPage ? '<button type="button" class="as-btn" data-act="builtin">Use the built-in version</button>' : ''}</div></div></div>`;
    pane.querySelector('[data-act="retry"]').addEventListener('click', () => { opened.delete(tab.id); pane.remove(); panes.delete(tab.id); load(tab); });
    const b = pane.querySelector('[data-act="builtin"]');
    if (b) b.addEventListener('click', () => { pane.innerHTML = ''; opened.set(tab.id, tab.builtInPage ? ROOT + tab.builtInPage : soloUrl(tab.builtIn)); frameInto(pane, tab); });
  }

  function frameInto(pane, tab) {
    const loader = document.createElement('div');
    loader.className = 'as-loading';
    loader.innerHTML = `<img src="brand/assimilis-eye-loading.svg" alt="" width="36" height="36"><span>Opening ${tab.label}…</span>`;
    pane.appendChild(loader);
    const finishLoad = () => {
      if (loader.dataset.done) return;
      loader.dataset.done = '1';
      loader.classList.add('is-done');
      setTimeout(() => { try { loader.remove(); } catch (_) {} }, 240);
    };
    const fallbackTimer = setTimeout(finishLoad, 4500);

    const f = document.createElement('iframe');
    f.title = tab.label;
    f.src = tabUrl(tab);
    f.setAttribute('allow', 'clipboard-read; clipboard-write; microphone; camera; fullscreen; display-capture');
    f.addEventListener('load', () => {
      clearTimeout(fallbackTimer);
      finishLoad();
      if (!sameOrigin(f.src)) return;          // another origin is never readable; its own window button stays
      // A page that refuses to be framed loads as an error page we cannot read.
      let readable = false;
      try { readable = !!(f.contentDocument && f.contentDocument.body); } catch (_) { readable = false; }
      if (!readable) { note(pane, tab, `${tab.label} opens in its own window`, `${tab.label}'s page does not allow being shown inside Assimilis.`); return; }
      try { f.contentWindow.addEventListener('keydown', shortcut, true); } catch (_) {}   // Alt+1..9 work inside a tab too
      try { f.contentWindow.addEventListener('keydown', paletteShortcut, true); } catch (_) {}
      try { syncFrameTheme(f, currentTheme()); } catch (_) {}
    });
    pane.appendChild(f);
  }

  function load(tab) {
    const pane = document.createElement('section');
    pane.className = 'as-pane';
    pane.id = 'as-pane-' + tab.id;
    pane.setAttribute('role', 'tabpanel');
    pane.setAttribute('aria-labelledby', 'as-tab-' + tab.id);
    pane.hidden = tab.id !== current;
    stage.appendChild(pane);
    panes.set(tab.id, pane);
    if (tab.solo || tab.world) { frameInto(pane, tab); return pane; }
    // Full apps may not run on every server: the first address that answers opens; if none does, the tab says so.
    (async () => {
      for (const url of tab.full || []) {
        if (tab.realApp ? await realAppUp(tab.realApp) : await answers(url)) { opened.set(tab.id, url); frameInto(pane, tab); return; }
      }
      // Unified one-app mode (owner, 2026-11-21): open Assimilis's integrated full-page app directly when no separate
      // server is running, so every tab works on one click without extra RAM-heavy external stacks.
      if (tab.builtInPage) { opened.set(tab.id, ROOT + tab.builtInPage); frameInto(pane, tab); return; }
      if (tab.builtIn) { opened.set(tab.id, soloUrl(tab.builtIn)); frameInto(pane, tab); return; }
      note(pane, tab, `${tab.label}'s own app is not running here`,
        `It is not installed or not started on this server yet (see webui/deployment/assimilis-real-apps).` + (tab.builtIn || tab.builtInPage ? ' You can use the built-in version meanwhile.' : ''));
    })();
    return pane;
  }

  function open(id) {
    const tab = byId[id];
    if (!tab) return;
    current = id;
    writeTab(id);
    needs.delete(id);
    if (!panes.has(id)) load(tab);
    panes.forEach((pane, pid) => { pane.hidden = pid !== id; });
    bar.querySelectorAll('.as-tab').forEach((b) => {
      const on = b.dataset.tab === id;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    document.title = tab.label === 'Assimilis' ? 'Assimilis' : tab.label + ' · Assimilis';
    applyExpand();
  }

  // ---- Expand means expand (owner, 2026-11-21) -------------------------------------------------------------------
  // When a tab's object is expanded, the bar goes away and the object takes the whole window. The bar becomes a
  // drop-down menu behind one small handle at the top, never a second bar stacked on the object's own toolbar.
  // The pin keeps the menu open while expanded, and is remembered.
  const PIN_KEY = 'assimilis_expand_menu_pinned';
  const expanded = new Map();                  // tab id -> { on, canLeave }, as each tab's World last said
  const drop = document.createElement('div');
  drop.className = 'as-drop';
  drop.id = 'asDrop';
  document.documentElement.classList.add('as-drop-always');
  drop.innerHTML = `<button type="button" class="as-drop-handle" id="asDropHandle" aria-haspopup="menu" aria-expanded="false" title="Assimilis tabs">
      <img src="favicon.svg" width="14" height="14" alt=""><span class="as-drop-label" id="asDropLabel">Canvas</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="as-drop-menu" id="asDropMenu" role="menu" hidden></div>`;
  document.body.appendChild(drop);
  const dropMenu = drop.querySelector('#asDropMenu');
  const dropHandle = drop.querySelector('#asDropHandle');
  const dropLabel = drop.querySelector('#asDropLabel');
  const readPin = () => { try { return localStorage.getItem(PIN_KEY) === '1'; } catch (_) { return false; } };
  const writePin = (on) => { try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch (_) {} };
  const PIN_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7"/></svg>';
  function renderDrop() {
    const st = expanded.get(current) || {};
    const isExp = Boolean(st.on);
    const pinned = readPin();
    dropMenu.innerHTML = TABS.map((t) => {
      if (t.sep) return '<div class="as-drop-sep" role="separator"></div>';
      const tabBtn = document.getElementById('as-tab-' + t.id);
      const cls = (t.id === current ? ' on' : '')
        + (tabBtn && tabBtn.classList.contains('is-working') ? ' is-working' : '')
        + (tabBtn && tabBtn.classList.contains('needs-you') ? ' needs-you' : '');
      return `<button type="button" role="menuitemradio" aria-checked="${t.id === current}" class="as-drop-item${cls}" data-tab="${t.id}">${icon(t.icon)}<span>${t.label}</span></button>`;
    }).join('')
      + `<div class="as-drop-foot">
          <button type="button" class="as-drop-act${pinned ? ' on' : ''}" data-act="pin" aria-pressed="${pinned}" title="Keep this menu open">${PIN_SVG}<span>${pinned ? 'Pinned' : 'Pin'}</span></button>
          <button type="button" class="as-drop-act" data-act="palette" title="Quick switch (Ctrl+K)"><span>Search</span><kbd class="as-kbd">⌘K</kbd></button>
          <button type="button" class="as-drop-act" data-act="theme" title="Toggle dark / light theme"><span>${currentTheme() === 'dark' ? 'Light' : 'Dark'}</span></button>
          <button type="button" class="as-drop-act" data-act="reload" title="Reload active tab"><span>Reload</span></button>
          <button type="button" class="as-drop-act" data-act="pop" title="Open this tab in its own window"><span>↗</span></button>
          ${isExp && st.canLeave ? '<button type="button" class="as-drop-act" data-act="leave" title="Back to the normal view"><span>Leave full view</span><kbd class="as-kbd">Esc</kbd></button>' : ''}
        </div>`;
  }
  function setDrop(open) {
    dropMenu.hidden = !open;
    dropHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
    drop.classList.toggle('open', open);
    if (open) renderDrop();
  }
  function applyExpand() {
    const on = Boolean((expanded.get(current) || {}).on);
    const canvasDrop = current === 'canvas';
    const curTab = byId[current];
    if (dropLabel) dropLabel.textContent = curTab ? curTab.label : 'Assimilis';
    document.documentElement.classList.add('as-drop-always');
    document.documentElement.classList.toggle('as-expanded', on);
    document.documentElement.classList.toggle('as-canvas-drop', canvasDrop);
    setDrop(on && readPin());
    if (!on && readPin()) setDrop(true);
  }
  dropHandle.addEventListener('click', () => setDrop(dropMenu.hidden));
  dropMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.as-drop-item');
    if (item) { if (!readPin()) setDrop(false); open(item.dataset.tab); return; }
    const act = e.target.closest('.as-drop-act');
    if (!act) return;
    if (act.dataset.act === 'pin') { writePin(!readPin()); renderDrop(); }
    if (act.dataset.act === 'palette') { setDrop(false); openPalette(); }
    if (act.dataset.act === 'theme') { applyShellTheme(currentTheme() === 'dark' ? 'light' : 'dark', true); renderDrop(); }
    if (act.dataset.act === 'reload') { if (!readPin()) setDrop(false); reloadCurrent(); }
    if (act.dataset.act === 'pop') { const tab = byId[current]; if (tab) window.open(tabUrl(tab), '_blank', 'noopener'); }
    if (act.dataset.act === 'leave') {
      const f = panes.get(current) && panes.get(current).querySelector('iframe');
      try { if (f && f.contentWindow) f.contentWindow.postMessage({ assimilisShell: 'collapse' }, window.location.origin); } catch (_) {}
    }
  });
  // Unpinned, the menu closes when you click anywhere else (inside a tab too: the frame takes the focus).
  document.addEventListener('pointerdown', (e) => { if (!readPin() && !drop.contains(e.target)) setDrop(false); }, true);
  window.addEventListener('blur', () => { if (!readPin()) setDrop(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dropMenu.hidden && !readPin()) setDrop(false); });

  document.getElementById('asPop').addEventListener('click', () => {
    const tab = byId[current];
    if (tab) window.open(tabUrl(tab), '_blank', 'noopener');
  });
  document.getElementById('asLogo').addEventListener('click', (e) => { e.preventDefault(); open('assimilis'); });

  // ---- Unified one-app theme sync across shell and every open tab ----
  const SUN_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const MOON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const themeBtn = document.getElementById('asTheme');
  const reloadBtn = document.getElementById('asReload');
  const cmdBtn = document.getElementById('asCmd');

  function currentTheme() {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  }
  function paintThemeBtn() {
    if (!themeBtn) return;
    const isDark = currentTheme() === 'dark';
    themeBtn.innerHTML = isDark ? SUN_SVG : MOON_SVG;
    themeBtn.title = isDark ? 'Switch all apps to Light theme' : 'Switch all apps to Dark theme';
    themeBtn.setAttribute('aria-label', themeBtn.title);
  }
  function syncFrameTheme(f, mode) {
    if (!f || !sameOrigin(f.src)) return;
    try {
      if (f.contentDocument && f.contentDocument.documentElement) {
        f.contentDocument.documentElement.dataset.theme = mode;
        f.contentDocument.documentElement.classList.toggle('dark', mode === 'dark');
      }
    } catch (_) {}
    try {
      if (f.contentWindow) f.contentWindow.postMessage({ assimilisShell: 'theme', theme: mode }, window.location.origin);
    } catch (_) {}
  }
  function applyShellTheme(next, persist) {
    const mode = next === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = mode;
    if (persist !== false) {
      try {
        localStorage.setItem('hermes-theme', mode);
        ['chatwoot-theme', 'superset-theme', 'openseo-theme', 'bts-theme', 'bothq-theme'].forEach((k) => localStorage.setItem(k, mode));
      } catch (_) {}
    }
    paintThemeBtn();
    panes.forEach((pane) => {
      const f = pane.querySelector('iframe');
      if (f) syncFrameTheme(f, mode);
    });
  }
  if (themeBtn) themeBtn.addEventListener('click', () => applyShellTheme(currentTheme() === 'dark' ? 'light' : 'dark', true));
  window.addEventListener('storage', (e) => {
    if (e.key === 'hermes-theme' && e.newValue) applyShellTheme(e.newValue === 'light' ? 'light' : 'dark', false);
  });

  function reloadCurrent() {
    const tab = byId[current];
    if (!tab) return;
    const old = panes.get(tab.id);
    if (old) { old.remove(); panes.delete(tab.id); }
    opened.delete(tab.id);
    load(tab);
  }
  if (reloadBtn) reloadBtn.addEventListener('click', reloadCurrent);

  // ---- Unified Quick Switcher / Command Palette (Ctrl+K / Cmd+K) ----
  const palEl = document.getElementById('asPalette');
  const palInput = document.getElementById('asPaletteInput');
  const palList = document.getElementById('asPaletteList');
  let palItems = [];
  let palIdx = 0;

  function buildPaletteItems(query) {
    const q = String(query || '').trim().toLowerCase();
    const tabEntries = TABS.filter((t) => t.id).map((t, idx) => ({
      kind: 'tab',
      id: t.id,
      label: t.label,
      icon: t.icon,
      kbd: idx < 9 ? 'Alt+' + (idx + 1) : '',
      live: panes.has(t.id),
      active: current === t.id,
      search: (t.label + ' ' + t.id).toLowerCase(),
      run: () => open(t.id),
    }));
    const curTab = byId[current];
    const actions = [
      { kind: 'act', id: 'act-reload', label: `Reload ${curTab ? curTab.label : 'active tab'}`, icon: 'spark', kbd: '', search: 'reload refresh restart tab', run: reloadCurrent },
      { kind: 'act', id: 'act-theme', label: currentTheme() === 'dark' ? 'Switch all apps to Light theme' : 'Switch all apps to Dark theme', icon: 'spark', kbd: '', search: 'theme dark light appearance mode', run: () => applyShellTheme(currentTheme() === 'dark' ? 'light' : 'dark', true) },
      { kind: 'act', id: 'act-pop', label: `Open ${curTab ? curTab.label : 'tab'} in its own window`, icon: 'grid', kbd: '', search: 'pop out open window external tab', run: () => { if (curTab) window.open(tabUrl(curTab), '_blank', 'noopener'); } },
    ];
    const all = tabEntries.concat(actions);
    return q ? all.filter((it) => it.search.includes(q)) : all;
  }
  function renderPalette() {
    if (!palList) return;
    palItems = buildPaletteItems(palInput ? palInput.value : '');
    if (palIdx >= palItems.length) palIdx = Math.max(0, palItems.length - 1);
    if (!palItems.length) {
      palList.innerHTML = '<div class="as-palette-empty">No matching app or action</div>';
      return;
    }
    palList.innerHTML = palItems.map((it, i) => `
      <button type="button" class="as-palette-item" role="option" data-pal-idx="${i}" aria-selected="${i === palIdx ? 'true' : 'false'}">
        ${icon(it.icon)}
        <span>${it.label}</span>
        <span class="as-palette-meta">
          ${it.active ? '<span>Active</span>' : (it.live ? '<span class="as-palette-live" title="Loaded"></span>' : '')}
          ${it.kbd ? `<kbd class="as-kbd">${it.kbd}</kbd>` : ''}
        </span>
      </button>`).join('');
  }
  function openPalette() {
    if (!palEl) return;
    palEl.hidden = false;
    palIdx = 0;
    if (palInput) { palInput.value = ''; palInput.focus(); }
    renderPalette();
  }
  function closePalette() {
    if (!palEl) return;
    palEl.hidden = true;
  }
  function paletteShortcut(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || '').toLowerCase() === 'k') {
      e.preventDefault();
      e.stopPropagation();
      if (palEl && !palEl.hidden) closePalette();
      else openPalette();
    } else if (e.key === 'Escape' && palEl && !palEl.hidden) {
      e.preventDefault();
      closePalette();
    }
  }
  window.addEventListener('keydown', paletteShortcut, true);
  if (cmdBtn) cmdBtn.addEventListener('click', openPalette);
  if (palEl) {
    palEl.addEventListener('click', (e) => {
      if (e.target === palEl) { closePalette(); return; }
      const item = e.target.closest('[data-pal-idx]');
      if (item) {
        const entry = palItems[Number(item.dataset.palIdx)];
        closePalette();
        if (entry) entry.run();
      }
    });
  }
  if (palInput) {
    palInput.addEventListener('input', () => { palIdx = 0; renderPalette(); });
    palInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); renderPalette(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); renderPalette(); }
      else if (e.key === 'Enter') { e.preventDefault(); const entry = palItems[palIdx]; closePalette(); if (entry) entry.run(); }
      else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    });
  }

  // Tabs can switch the bar: the Core's "Canvas" button posts { assimilisShell: 'open', tab: 'canvas' }.
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    const d = e.data;
    if (d && d.assimilisShell === 'open' && typeof d.tab === 'string') open(d.tab);
    if (d && d.assimilisShell === 'notice' && typeof d.text === 'string') notice(tabOfWindow(e.source), d.text);
    if (d && d.assimilisShell === 'theme' && (d.theme === 'dark' || d.theme === 'light')) applyShellTheme(d.theme, true);
    if (d && d.assimilisShell === 'expand') {
      const id = tabOfWindow(e.source);
      if (id) { expanded.set(id, { on: Boolean(d.on), canLeave: Boolean(d.canLeave) }); if (id === current) applyExpand(); }
    }
  });

  // ---- Shortcuts: Alt+1 … Alt+9 open the first nine tabs, in the bar and inside any tab of this server.
  function shortcut(e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-9]$/.test(e.code || '')) return;
    const ids = TABS.filter((t) => t.id).map((t) => t.id);
    const id = ids[Number(e.code.slice(5)) - 1];
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    open(id);
  }
  window.addEventListener('keydown', shortcut, true);

  // ---- Status dots: what each open tab is doing. The bar asks the tab's own page (same origin) every few seconds,
  // only while the bar is visible: working (green) or needs you (magenta: an approval, a question, an Auto send).
  const needs = new Set();                    // tabs with a notice not seen yet
  function tabStatus(id) {
    const pane = panes.get(id);
    const f = pane && pane.querySelector('iframe');
    if (!f) return null;
    try {
      const w = f.contentWindow;
      const api = w && (w.AssimilisWorld || w.BotHQApp);
      return api && typeof api.status === 'function' ? api.status() : null;
    } catch (_) { return null; }
  }
  function paintStatus() {
    if (document.hidden) return;
    let anyWork = false;
    let anyNeed = false;
    panes.forEach((_, id) => {
      const b = document.getElementById('as-tab-' + id);
      if (!b) return;
      const st = tabStatus(id) || {};
      const need = needs.has(id) || (st.attention > 0 && id !== current);
      const work = Boolean(st.working) && !need;
      if (need) anyNeed = true;
      else if (work) anyWork = true;
      b.classList.toggle('is-working', work);
      b.classList.toggle('needs-you', need);
      b.title = need ? `${byId[id].label}: needs you` : (st.working ? `${byId[id].label}: working` : byId[id].label);
      const di = dropMenu.querySelector(`.as-drop-item[data-tab="${id}"]`);
      if (di) {
        di.classList.toggle('is-working', work);
        di.classList.toggle('needs-you', need);
      }
    });
    dropHandle.classList.toggle('needs-you', anyNeed);
    dropHandle.classList.toggle('is-working', anyWork && !anyNeed);
  }
  setInterval(paintStatus, 3000);
  document.addEventListener('visibilitychange', paintStatus);

  // ---- Notices from tabs (an agent sent a message in Auto mode, …): shown on the bar; the tab is marked until opened.
  const toastEl = document.createElement('div');
  toastEl.className = 'as-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.hidden = true;
  document.body.appendChild(toastEl);
  let toastTimer = null;
  function notice(id, text) {
    if (id && id !== current) needs.add(id);
    toastEl.textContent = (id && byId[id] ? byId[id].label + ': ' : '') + String(text || '').slice(0, 200);
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 6000);
    paintStatus();
  }
  function tabOfWindow(win) {
    let found = '';
    panes.forEach((pane, id) => { const f = pane.querySelector('iframe'); if (f && f.contentWindow === win) found = id; });
    return found;
  }

  // The desktop app (and anything else that opens the home page) calls window.AssimilisWorld on the page it opened.
  // On the bar that is the Canvas tab's World, loaded in the background if it is not open yet.
  Object.defineProperty(window, 'AssimilisWorld', {
    configurable: true,
    get() {
      if (!panes.has('canvas')) load(byId.canvas);
      const f = panes.get('canvas').querySelector('iframe');
      try { return (f && f.contentWindow && f.contentWindow.AssimilisWorld) || undefined; } catch (_) { return undefined; }
    }
  });

  function edges() {
    const max = bar.scrollWidth - bar.clientWidth;
    bar.classList.toggle('more-l', bar.scrollLeft > 2);
    bar.classList.toggle('more-r', max - bar.scrollLeft > 2);
  }
  bar.addEventListener('scroll', edges, { passive: true });
  window.addEventListener('resize', edges);

  window.AssimilisShell = { expanded: () => Boolean((expanded.get(current) || {}).on), menu: setDrop, open, reload: reloadCurrent, setTheme: (m) => applyShellTheme(m, true), openPalette, tabs: () => TABS.filter((t) => t.id).map((t) => t.id), current: () => current, notice, paintStatus };

  paintThemeBtn();
  renderBar();
  open(homeQuery ? 'canvas' : (readTab() || DEFAULT_TAB));
  edges();
  setTimeout(edges, 400);
})();
