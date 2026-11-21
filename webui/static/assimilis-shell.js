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
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
    brush: '<path d="M14 4l6 6-8.5 8.5a3 3 0 0 1-4.2 0l-1.8-1.8a3 3 0 0 1 0-4.2z"/><path d="M5 19l-1 2"/>',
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
  const OPENCODE_FULL = typeof CFG.opencodeUrl === 'string' ? CFG.opencodeUrl : '';
  // The real apps on their own ports of this host (deployment/assimilis-real-apps), as the server worked them out.
  const APPS = window.__ASSIMILIS_APPS__ || {};
  const real = (app, path) => (typeof APPS[app] === 'string' && APPS[app] ? [APPS[app].replace(/\/$/, '') + path] : []);
  const TABS = [
    { id: 'assimilis',  label: 'Assimilis',    icon: 'spark',  solo: 'core' },
    { id: 'canvas',     label: 'Canvas',       icon: 'grid',   world: true },
    { id: 'bothq',      label: 'Bot HQ',       icon: 'users',  full: [ROOT + 'bothq'] },
    { id: 'opencode',   label: 'OpenCode',     icon: 'code',   full: OPENCODE_FULL ? [OPENCODE_FULL] : [], builtIn: 'opencode', realApp: 'opencode' },
    { id: 'opendesign', label: 'Open Design',  icon: 'brush',  full: ['/design/'] },
    { id: 'higgsfield', label: 'Higgsfield',   icon: 'film',   full: ['/higgsfield'], builtIn: 'higgsfield' },
    { sep: true },
    { id: 'chatwoot',   label: 'Chatwoot',     icon: 'chat',   full: real('chatwoot', '/'), builtInPage: 'chatwoot', realApp: 'chatwoot' },
    { id: 'superset',   label: 'Superset',     icon: 'chart',  full: real('superset', '/'), builtInPage: 'superset', realApp: 'superset' },
    { id: 'erp',        label: 'ERPNext',      icon: 'box',    full: real('frappe', '/app'), builtInPage: 'erp', realApp: 'frappe' },
    { id: 'hrms',       label: 'HRMS',         icon: 'people', full: real('frappe', '/app/hr'), builtInPage: 'hrms', realApp: 'frappe' },
    { id: 'projects',   label: 'OpenProject',  icon: 'list',   full: ['/openproject/'], builtInPage: 'projects', realApp: 'openproject' },
    { id: 'openseo',    label: 'OpenSEO',      icon: 'search', full: [ROOT + 'openseo'] },
    { id: 'quantgent',  label: 'Quantgent',    icon: 'trend',  full: ['/assimilis/quantgent/'], builtIn: 'quantgent' },
    { id: 'booktoskill', label: 'book-to-skill', icon: 'book', full: [ROOT + 'book-to-skill'] }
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
    const f = document.createElement('iframe');
    f.title = tab.label;
    f.src = tabUrl(tab);
    f.setAttribute('allow', 'clipboard-read; clipboard-write; microphone; camera; fullscreen; display-capture');
    f.addEventListener('load', () => {
      if (!sameOrigin(f.src)) return;          // another origin is never readable; its own window button stays
      // A page that refuses to be framed loads as an error page we cannot read.
      let readable = false;
      try { readable = !!(f.contentDocument && f.contentDocument.body); } catch (_) { readable = false; }
      if (!readable) { note(pane, tab, `${tab.label} opens in its own window`, `${tab.label}'s page does not allow being shown inside Assimilis.`); return; }
      try { f.contentWindow.addEventListener('keydown', shortcut, true); } catch (_) {}   // Alt+1..9 work inside a tab too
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
  }

  document.getElementById('asPop').addEventListener('click', () => {
    const tab = byId[current];
    if (tab) window.open(tabUrl(tab), '_blank', 'noopener');
  });
  document.getElementById('asLogo').addEventListener('click', (e) => { e.preventDefault(); open('assimilis'); });

  // Tabs can switch the bar: the Core's "Canvas" button posts { assimilisShell: 'open', tab: 'canvas' }.
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    const d = e.data;
    if (d && d.assimilisShell === 'open' && typeof d.tab === 'string') open(d.tab);
    if (d && d.assimilisShell === 'notice' && typeof d.text === 'string') notice(tabOfWindow(e.source), d.text);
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
    panes.forEach((_, id) => {
      const b = document.getElementById('as-tab-' + id);
      if (!b) return;
      const st = tabStatus(id) || {};
      const need = needs.has(id) || (st.attention > 0 && id !== current);
      b.classList.toggle('is-working', Boolean(st.working) && !need);
      b.classList.toggle('needs-you', need);
      b.title = need ? `${byId[id].label}: needs you` : (st.working ? `${byId[id].label}: working` : byId[id].label);
    });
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

  window.AssimilisShell = { open, tabs: () => TABS.filter((t) => t.id).map((t) => t.id), current: () => current, notice, paintStatus };

  renderBar();
  open(homeQuery ? 'canvas' : (readTab() || DEFAULT_TAB));
  edges();
  setTimeout(edges, 400);
})();
