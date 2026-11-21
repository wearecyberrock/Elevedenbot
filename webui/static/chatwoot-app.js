/* Chatwoot standalone full-window GUI for Assimilis (/chatwoot).
 * Renders Chatwoot's Next Design System shell (.cwoot-shell, .cwoot-sidebar, .cwoot-list-col,
 * .cwoot-thread, .cwoot-composer, .cwoot-details, KPI reports, automation rules, business hours,
 * and Website SDK embed snippet) using vendor/chatwoot/chatwoot.css & vendor/chatwoot/chatwoot.js.
 * Routed to /api/world/chatwoot + Hermes (/api/session/new, /api/chat/start) with bi-directional
 * live sync to the canvas object via window.opener/parent, localStorage, and BroadcastChannel.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'assimilis_world_state_v0_10';
  const ACTIVE_CANVAS_ID_KEY = 'assimilis_active_canvas_id';
  const CANVAS_STORAGE_PREFIX = 'assimilis_world_canvas_state_';
  const STANDALONE_KEY = 'assimilis_chatwoot_standalone_v1';
  const THEME_KEY = 'chatwoot-theme';

  const CW = root.ChatwootUI || {};
  const esc = CW.escHtml || ((s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
  const icon = CW.iconSvg || (() => '');
  const labelHex = CW.labelColorHex || ((c) => c || '#2781F6');
  const chBadge = CW.channelBadge || ((c) => [c || 'webchat', 'slate']);
  const dynTime = CW.dynamicTime || (() => '');
  const msgTime = CW.messageTimestamp || (() => '');

  const params = new URLSearchParams(location.search);
  const OBJ_ID = params.get('obj') || '';
  const EMBED = params.get('embed') === '1';
  const IN_SHELL = (function () { try { return window.self !== window.top; } catch (_) { return true; } })();

  const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];

  const state = {
    view: 'inbox',         // 'inbox' | 'mentions' | 'contacts' | 'reports' | 'labels' | 'canned' | 'attributes' | 'hours' | 'rules' | 'inboxes'
    statusFilter: 'open',  // 'all' | 'open' | 'pending' | 'resolved' | 'snoozed'
    inboxFilter: 'all',    // 'all' | 'unassigned'
    labelFilter: '',
    search: '',
    selectedConvId: null,
    composerMode: 'reply', // 'reply' | 'note'
    composerText: '',
    cannedOpen: false,
    newConvOpen: false,
    reportDays: 7,
    theme: 'light',
    busy: false,
    error: '',
    info: '',
    aiSummary: '',
    widgetSnippet: '',
    snapshot: null,
    report: null,
    drafts: {},
  };

  let chan = null;
  if (typeof BroadcastChannel === 'function') {
    try { chan = new BroadcastChannel('assimilis-chatwoot'); } catch (_) {}
  }

  function apiPrefix() {
    const p = location.pathname || '/';
    return p.startsWith('/assimilis') ? '/assimilis/' : '/';
  }

  function readCookieCsrf() {
    try {
      const m = document.cookie.match(/(?:^|;\s*)hermes_csrf=([^;]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (_) { return ''; }
  }

  async function refreshCsrfToken() {
    try {
      const res = await fetch(apiPrefix() + 'api/auth/status', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (data && data.csrf_token) {
        window.__HERMES_CONFIG__ = Object.assign(window.__HERMES_CONFIG__ || {}, { csrfToken: data.csrf_token });
        return data.csrf_token;
      }
    } catch (_) {}
    return '';
  }

  async function cwApi(body) {
    let csrf = (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || readCookieCsrf() || '';
    const run = async (tok, path) => {
      const headers = { 'Content-Type': 'application/json' };
      if (tok) headers['X-Hermes-CSRF-Token'] = tok;
      return fetch(apiPrefix() + path, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(body || {}),
      });
    };
    let res = await run(csrf, 'api/world/chatwoot');
    if (res.status === 403 && !readCookieCsrf()) {
      csrf = await refreshCsrfToken();
      if (csrf) res = await run(csrf, 'api/world/chatwoot');
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch (_) { json = null; }
    if (!res.ok) {
      throw new Error((json && (json.error || json.detail || json.message)) || text || ('HTTP ' + res.status));
    }
    return json || {};
  }

  async function hermesApi(path, body) {
    let csrf = (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || readCookieCsrf() || '';
    const clean = String(path || '').replace(/^\/+/, '');
    const run = async (tok) => {
      const headers = { 'Content-Type': 'application/json' };
      if (tok) headers['X-Hermes-CSRF-Token'] = tok;
      return fetch(apiPrefix() + clean, { method: 'POST', credentials: 'include', headers, body: JSON.stringify(body || {}) });
    };
    let res = await run(csrf);
    if (res.status === 403 && !readCookieCsrf()) {
      csrf = await refreshCsrfToken();
      if (csrf) res = await run(csrf);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((json && (json.error || json.detail)) || ('HTTP ' + res.status));
    return json;
  }

  function getHostBridge() {
    for (const win of [window.parent, window.opener]) {
      try {
        if (win && win !== window && win.AssimilisWorld && typeof win.AssimilisWorld.getChatwootState === 'function') {
          return win.AssimilisWorld;
        }
      } catch (_) {}
    }
    return null;
  }

  function applyPatch(p) {
    if (!p || typeof p !== 'object') return;
    if (p.hdTab) {
      const map = { inbox: 'inbox', report: 'reports', labels: 'labels', canned: 'canned', attributes: 'attributes', hours: 'hours', rules: 'rules', inboxes: 'inboxes' };
      if (map[p.hdTab]) state.view = map[p.hdTab];
    }
    if (p.hdConvId != null) state.selectedConvId = Number(p.hdConvId) || state.selectedConvId;
    if (p.hdDays != null && [7, 30, 90].includes(Number(p.hdDays))) state.reportDays = Number(p.hdDays);
  }

  function loadInitialState() {
    try {
      state.theme = (localStorage.getItem('hermes-theme') || localStorage.getItem(THEME_KEY) || 'dark').toLowerCase() === 'light' ? 'light' : 'dark';
    } catch (_) {}
    const bridge = getHostBridge();
    if (bridge && OBJ_ID) {
      try {
        const remote = bridge.getChatwootState(OBJ_ID);
        if (remote) applyPatch(remote);
      } catch (_) {}
    } else {
      try {
        const cid = localStorage.getItem(ACTIVE_CANVAS_ID_KEY);
        const keys = cid ? [CANVAS_STORAGE_PREFIX + cid, STORAGE_KEY] : [STORAGE_KEY];
        for (const k of keys) {
          const raw = localStorage.getItem(k);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          const objs = Array.isArray(parsed && parsed.objects) ? parsed.objects : [];
          const match = OBJ_ID ? objs.find((o) => o && o.id === OBJ_ID) : objs.find((o) => o && o.pluginId === 'chatwoot');
          if (match) { applyPatch(match); break; }
        }
      } catch (_) {}
      try {
        const st = localStorage.getItem(STANDALONE_KEY);
        if (st) applyPatch(JSON.parse(st));
      } catch (_) {}
    }
    const qView = params.get('view');
    if (qView) state.view = qView;
  }

  function syncBack(extra) {
    const patch = {
      hdTab: state.view === 'reports' ? 'report' : state.view,
      hdConvId: state.selectedConvId,
      hdDays: state.reportDays,
    };
    try { localStorage.setItem(STANDALONE_KEY, JSON.stringify(patch)); } catch (_) {}
    const bridge = getHostBridge();
    if (bridge && OBJ_ID) {
      try { bridge.chatwootApplySync(OBJ_ID, patch, extra && extra.snapshot ? extra.snapshot : null); } catch (_) {}
    }
    if (chan) {
      try {
        chan.postMessage({ type: 'chatwoot-sync', source: 'standalone', objId: OBJ_ID, patch, snapshot: (extra && extra.snapshot) || null });
      } catch (_) {}
    }
  }

  if (chan) {
    chan.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.type !== 'chatwoot-sync' || msg.source === 'standalone') return;
      if (OBJ_ID && msg.objId && msg.objId !== OBJ_ID) return;
      if (msg.snapshot) {
        state.snapshot = msg.snapshot;
        state.drafts = {};
      }
      if (msg.patch) applyPatch(msg.patch);
      render();
    };
  }

  function applyTheme(next, fromShell) {
    state.theme = next === 'light' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, state.theme); localStorage.setItem('hermes-theme', state.theme); } catch (_) {}
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
    if (!fromShell && IN_SHELL) {
      try { window.parent.postMessage({ assimilisShell: 'theme', theme: state.theme }, window.location.origin); } catch (_) {}
    }
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.assimilisShell === 'theme' && (e.data.theme === 'dark' || e.data.theme === 'light')) {
      applyTheme(e.data.theme, true);
      render();
    }
  });

  function filteredConvs() {
    const snap = state.snapshot;
    if (!snap || !Array.isArray(snap.conversations)) return [];
    const q = state.search.trim().toLowerCase();
    return snap.conversations.filter((c) => {
      if (state.inboxFilter === 'unassigned' && c.assignee_id) return false;
      if (state.statusFilter !== 'all' && c.status !== state.statusFilter) return false;
      if (state.labelFilter && !(c.labels || []).includes(state.labelFilter)) return false;
      if (q) {
        const contact = c.contact || {};
        const hay = [c.id, contact.name, contact.email, contact.company_name, (c.last_message && c.last_message.content) || '', ...(c.labels || [])].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function selectedConv() {
    const snap = state.snapshot;
    if (!snap || !Array.isArray(snap.conversations)) return null;
    if (state.selectedConvId != null) {
      const hit = snap.conversations.find((c) => Number(c.id) === Number(state.selectedConvId));
      if (hit) return hit;
    }
    const list = filteredConvs();
    return list[0] || snap.conversations[0] || null;
  }

  function getDraft(part) {
    const snap = state.snapshot;
    if (!snap || !snap.settings) return [];
    if (!state.drafts[part]) {
      const clone = JSON.parse(JSON.stringify(snap.settings[part]));
      if (part === 'hours') {
        clone.text = Object.fromEntries(DAYS.map(([d]) => [d, ((clone.days && clone.days[d]) || []).map((s) => s.join('-')).join(', ')]));
      }
      if (part === 'attributes') {
        clone.forEach((a) => { a.optionsText = (a.options || []).join(', '); });
      }
      state.drafts[part] = clone;
    }
    return state.drafts[part];
  }

  async function refreshState() {
    state.busy = true;
    state.error = '';
    try {
      state.snapshot = await cwApi({ op: 'state' });
      state.drafts = {};
      if (state.selectedConvId == null && state.snapshot.conversations && state.snapshot.conversations[0]) {
        state.selectedConvId = state.snapshot.conversations[0].id;
      }
      if (state.view === 'reports') await loadReport();
      if (state.view === 'inboxes' && !state.widgetSnippet) await loadSnippet();
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      render();
    }
  }

  async function loadReport() {
    try {
      const r = await cwApi({ op: 'report', days: state.reportDays });
      state.report = r.report || r;
    } catch (e) {
      state.error = e.message || String(e);
    }
  }

  async function loadSnippet() {
    try {
      const r = await cwApi({ op: 'widget_snippet', base_url: location.origin });
      state.widgetSnippet = r.snippet || '';
    } catch (_) {}
  }

  function renderSidebar(snap) {
    const counts = (snap && snap.counts) || {};
    const labels = (snap && snap.settings && snap.settings.labels) || [];
    const navBtn = (id, lbl, icName, count) => `<button type="button" class="cwoot-nav-btn${state.view === id && !(id === 'inbox' && state.inboxFilter === 'unassigned') ? ' is-active' : ''}" data-act="nav" data-view="${esc(id)}"><span class="cwoot-nav-btn-left">${icon(icName, 'cwoot-ic--sm')}<span>${esc(lbl)}</span></span>${count != null ? `<span class="cwoot-count-pill">${esc(String(count))}</span>` : ''}</button>`;
    const emptyArt = state.theme === 'dark' ? 'vendor/chatwoot/assets/logo_dark.svg' : 'vendor/chatwoot/assets/logo.svg';
    return `<aside class="cwoot-sidebar">
      <div class="cwoot-brand">
        <span class="cwoot-brand-mark">${CW.LOGO_SVG || icon('message', 'cwoot-ic')}</span>
        <span class="cwoot-brand-name">Chatwoot</span>
        <img src="${emptyArt}" alt="" style="display:none">
      </div>
      <div class="cwoot-nav-group">
        <div class="cwoot-nav-label">Conversations</div>
        ${navBtn('inbox', 'All Inbox', 'inbox', counts.all)}
        <button type="button" class="cwoot-nav-btn${state.view === 'inbox' && state.inboxFilter === 'unassigned' ? ' is-active' : ''}" data-act="unassigned"><span class="cwoot-nav-btn-left">${icon('zap', 'cwoot-ic--sm')}<span>Unassigned</span></span><span class="cwoot-count-pill">${esc(String(counts.unassigned || 0))}</span></button>
        ${navBtn('mentions', 'Mentions', 'at', counts.unread_mentions || 0)}
      </div>
      <div class="cwoot-nav-group">
        <div class="cwoot-nav-label">Workspace</div>
        ${navBtn('contacts', 'Contacts', 'users', (snap && snap.contacts && snap.contacts.length) || 0)}
        ${navBtn('reports', 'Reports', 'chart', null)}
      </div>
      <div class="cwoot-nav-group">
        <div class="cwoot-nav-label">Settings</div>
        ${navBtn('labels', 'Labels', 'tag', labels.length)}
        ${navBtn('canned', 'Saved replies', 'message', (snap && snap.settings && snap.settings.canned && snap.settings.canned.length) || 0)}
        ${navBtn('attributes', 'Attributes', 'sliders', null)}
        ${navBtn('hours', 'Business hours', 'clock', null)}
        ${navBtn('rules', 'Automation', 'bolt', null)}
        ${navBtn('inboxes', 'Inboxes & SDK', 'code', (snap && snap.inboxes && snap.inboxes.length) || 0)}
      </div>
      ${labels.length ? `<div class="cwoot-nav-group"><div class="cwoot-nav-label">Filter by Label</div>${labels.map((l) => `<button type="button" class="cwoot-nav-btn${state.labelFilter === l.name ? ' is-active' : ''}" data-act="label-filter" data-label="${esc(l.name)}"><span class="cwoot-nav-btn-left"><span class="cwoot-dot" style="background:${esc(labelHex(l.colour))}"></span><span>${esc(l.name)}</span></span></button>`).join('')}</div>` : ''}
      <div class="cwoot-sidebar-foot">
        <button type="button" class="cwoot-btn" data-act="theme">${icon(state.theme === 'dark' ? 'sun' : 'moon', 'cwoot-ic--sm')}${state.theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
        ${!EMBED && !IN_SHELL ? `<a class="cwoot-btn" href="${esc(apiPrefix())}">${icon('external', 'cwoot-ic--sm')}Assimilis</a>` : ''}
      </div>
    </aside>`;
  }

  function renderConvList(snap) {
    const convs = filteredConvs();
    const cur = selectedConv();
    const statuses = [['open', 'Open'], ['pending', 'Pending'], ['resolved', 'Resolved'], ['snoozed', 'Snoozed'], ['all', 'All']];
    return `<section class="cwoot-list-col" aria-label="Conversations">
      <div class="cwoot-list-head">
        <div class="cwoot-list-title-row">
          <span class="text-heading-2">Conversations</span>
          <button type="button" class="cwoot-btn cwoot-btn--primary" data-act="toggle-new-conv">${icon('plus', 'cwoot-ic--sm')}New</button>
        </div>
        ${state.newConvOpen ? `<div class="cwoot-card" style="padding:8px">
          <input class="cwoot-input" id="cwNewName" placeholder="Customer name (e.g. Alex Rivera)">
          <input class="cwoot-input" id="cwNewEmail" placeholder="Email (optional)">
          <select class="cwoot-select" id="cwNewChannel"><option value="webchat">Web Widget</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="telegram">Telegram</option></select>
          <textarea class="cwoot-textarea" id="cwNewMsg" rows="2" placeholder="Customer message (rules run automatically)..."></textarea>
          <div style="display:flex;gap:6px;justify-content:flex-end">
            <button type="button" class="cwoot-btn cwoot-btn--ghost" data-act="toggle-new-conv">Cancel</button>
            <button type="button" class="cwoot-btn cwoot-btn--primary" data-act="create-conv">Create</button>
          </div>
        </div>` : ''}
        <input class="cwoot-input" id="cwSearchInput" placeholder="Search name, message, #id..." value="${esc(state.search)}">
        <div style="display:flex;flex-wrap:wrap;gap:4px">
          ${statuses.map(([k, lbl]) => `<button type="button" class="cwoot-btn${state.statusFilter === k ? ' cwoot-btn--primary' : ''}" style="height:26px;padding:0 8px;font-size:11.5px" data-act="status-filter" data-status="${esc(k)}">${esc(lbl)}</button>`).join('')}
        </div>
      </div>
      <div class="cwoot-list-scroll">
        ${convs.map((c) => {
          const contact = c.contact || {};
          const [chName, chTone] = chBadge(c.channel);
          const active = cur && Number(cur.id) === Number(c.id);
          return `<button type="button" class="cwoot-conv-item${active ? ' is-active' : ''}" data-act="pick-conv" data-id="${c.id}">
            <div class="cwoot-conv-top">
              <span class="cwoot-conv-name">${esc(contact.name || 'Visitor')}</span>
              <span class="cwoot-conv-time">${esc(dynTime(c.updated_at))}</span>
            </div>
            <div class="cwoot-conv-preview">${esc((c.last_message && c.last_message.content) || 'No messages yet')}</div>
            <div class="cwoot-conv-meta">
              <span class="cwoot-badge cwoot-badge--${esc(chTone)}">${esc(chName)}</span>
              ${c.unread_count > 0 ? `<span class="cwoot-badge cwoot-badge--teal">${c.unread_count} unread</span>` : ''}
              ${(c.labels || []).slice(0, 2).map((l) => `<span class="cwoot-badge">${esc(l)}</span>`).join('')}
            </div>
          </button>`;
        }).join('') || `<div class="cwoot-empty"><img src="vendor/chatwoot/assets/${state.theme === 'dark' ? 'no-chat-dark.svg' : 'no-chat.svg'}" alt=""><strong>No conversations match</strong><span class="cwoot-muted">Switch status filters or create a test customer thread.</span></div>`}
      </div>
    </section>`;
  }

  function renderThread(snap, conv) {
    if (!conv) {
      return `<main class="cwoot-thread"><div class="cwoot-empty" style="margin:auto"><img src="vendor/chatwoot/assets/${state.theme === 'dark' ? 'no-chat-dark.svg' : 'no-chat.svg'}" alt=""><strong class="text-heading-2">Select a conversation</strong><span class="cwoot-muted">Pick a customer thread on the left or click + New to simulate an incoming message.</span></div></main>`;
    }
    const contact = conv.contact || {};
    const initials = (contact.name || 'V').split(/\s+/).map((p) => p[0] || '').join('').slice(0, 2).toUpperCase();
    const [chName, chTone] = chBadge(conv.channel);
    const canned = (snap.settings && snap.settings.canned) || [];
    const agents = snap.agents || [];
    const nextStatus = conv.status === 'resolved' ? 'open' : 'resolved';
    return `<main class="cwoot-thread">
      <header class="cwoot-thread-head">
        <div class="cwoot-thread-contact">
          <div class="cwoot-avatar">${esc(initials || 'C')}</div>
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span class="text-heading-3">#${esc(String(conv.display_id || conv.id))} · ${esc(contact.name || 'Visitor')}</span>
              <span class="cwoot-badge cwoot-badge--${esc(chTone)}">${esc(chName)}</span>
              <span class="cwoot-badge">${esc(conv.status)}</span>
            </div>
            <div class="cwoot-muted">${esc(contact.email || '')}${contact.company_name ? ' · ' + esc(contact.company_name) : ''}</div>
          </div>
        </div>
        <div class="cwoot-thread-actions">
          <select class="cwoot-select" aria-label="Assignee" data-act="assign-conv" data-id="${conv.id}">
            <option value="">Unassigned</option>
            ${agents.map((a) => `<option value="${esc(a.id)}"${conv.assignee_id === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
          <select class="cwoot-select" aria-label="Priority" data-act="priority-conv" data-id="${conv.id}">
            ${['none', 'low', 'medium', 'high', 'urgent'].map((p) => `<option value="${p}"${conv.priority === p ? ' selected' : ''}>Priority: ${p}</option>`).join('')}
          </select>
          <button type="button" class="cwoot-btn" data-act="sim-customer" data-id="${conv.id}" title="Simulate an incoming customer reply">+ Customer Msg</button>
          <button type="button" class="cwoot-btn" data-act="ai-summarize" data-id="${conv.id}">${icon('sparkles', 'cwoot-ic--sm')}Summarize</button>
          <button type="button" class="cwoot-btn" data-act="send-hermes" data-id="${conv.id}">${icon('external', 'cwoot-ic--sm')}Send to Hermes</button>
          <button type="button" class="cwoot-btn ${nextStatus === 'resolved' ? 'cwoot-btn--teal' : 'cwoot-btn--primary'}" data-act="status-conv" data-id="${conv.id}" data-status="${nextStatus}">${icon('check', 'cwoot-ic--sm')}${nextStatus === 'resolved' ? 'Resolve' : 'Reopen'}</button>
        </div>
      </header>
      ${state.error ? `<div style="padding:8px 14px 0"><div class="cwoot-error">${esc(state.error)}</div></div>` : ''}
      ${state.info ? `<div style="padding:8px 14px 0"><div class="cwoot-info">${esc(state.info)}</div></div>` : ''}
      ${state.aiSummary ? `<div style="padding:8px 14px 0"><div class="cwoot-card" style="background:rgb(var(--solid-iris))"><div style="display:flex;justify-content:space-between;align-items:center"><strong>${icon('sparkles', 'cwoot-ic--sm')} Hermes Triage Summary</strong><button type="button" class="cwoot-btn cwoot-btn--ghost" data-act="clear-summary">×</button></div><pre style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12.5px">${esc(state.aiSummary)}</pre></div></div>` : ''}
      <div class="cwoot-messages" id="cwMessages">
        ${(conv.messages || []).map((m) => {
          const cls = m.message_type === 2 ? 'is-activity' : m.private ? 'is-private' : m.message_type === 0 ? 'is-incoming' : 'is-outgoing';
          return `<div class="cwoot-msg-row ${cls}">
            <div class="cwoot-bubble">${m.private ? `${icon('lock', 'cwoot-ic--sm')} ` : ''}${esc(m.content || '')}</div>
            ${m.message_type !== 2 ? `<div class="cwoot-msg-meta"><span>${esc(m.sender_name || (m.message_type === 0 ? 'Customer' : 'Agent'))}</span><span>·</span><span>${esc(msgTime(m.created_at))}</span>${m.private ? '<span class="cwoot-badge cwoot-badge--amber">Private Note</span>' : ''}</div>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="cwoot-composer${state.composerMode === 'note' ? ' is-note' : ''}">
        <div class="cwoot-composer-tabs">
          <div class="cwoot-mode-pills">
            <button type="button" class="cwoot-mode-btn${state.composerMode === 'reply' ? ' is-reply' : ''}" data-act="comp-mode" data-mode="reply">Reply</button>
            <button type="button" class="cwoot-mode-btn${state.composerMode === 'note' ? ' is-note' : ''}" data-act="comp-mode" data-mode="note">${icon('lock', 'cwoot-ic--sm')} Private Note</button>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="cwoot-btn cwoot-btn--ghost" data-act="toggle-canned">/ Saved reply</button>
            <button type="button" class="cwoot-btn" data-act="ai-draft" data-id="${conv.id}">${icon('sparkles', 'cwoot-ic--sm')}AI Draft (Hermes)</button>
          </div>
        </div>
        ${state.cannedOpen ? `<div style="padding:8px 10px;border-bottom:1px solid rgb(var(--border-weak));display:flex;flex-wrap:wrap;gap:6px">${canned.map((c) => `<button type="button" class="cwoot-btn" data-act="use-canned" data-short="${esc(c.short)}">/${esc(c.short)}</button>`).join('') || '<span class="cwoot-muted">No saved replies configured.</span>'}</div>` : ''}
        <textarea id="cwComposerBox" placeholder="${state.composerMode === 'note' ? 'Write a private note for teammates (tag @owner or @hermes)...' : 'Reply to customer (Shift+Enter for newline, Enter or Send button)...'}">${esc(state.composerText)}</textarea>
        <div class="cwoot-composer-foot">
          <span class="cwoot-muted">${state.composerMode === 'note' ? 'Visible only to your team. @mentions trigger notifications.' : 'Supports {name} personalization.'}</span>
          <button type="button" class="cwoot-btn ${state.composerMode === 'note' ? 'cwoot-btn--amber' : 'cwoot-btn--primary'}" data-act="send-msg" data-id="${conv.id}">${icon('send', 'cwoot-ic--sm')}${state.composerMode === 'note' ? 'Add Note' : 'Send Reply'}</button>
        </div>
      </div>
    </main>`;
  }

  function renderDetails(snap, conv) {
    if (!conv) return '<aside class="cwoot-details"></aside>';
    const contact = conv.contact || {};
    const allLabels = (snap.settings && snap.settings.labels) || [];
    const attrs = (snap.settings && snap.settings.attributes) || [];
    const curVals = Object.assign({}, contact.custom_attributes || {}, conv.custom_attributes || {});
    return `<aside class="cwoot-details" aria-label="Contact details">
      <div class="cwoot-card">
        <div class="cwoot-card-head"><span class="text-heading-3">Contact</span><button type="button" class="cwoot-btn" style="height:26px;padding:0 8px" data-act="save-contact" data-cid="${esc(contact.id)}">Save</button></div>
        <label class="text-label-small">Name<input class="cwoot-input" id="cwCtName" value="${esc(contact.name || '')}"></label>
        <label class="text-label-small">Email<input class="cwoot-input" id="cwCtEmail" value="${esc(contact.email || '')}"></label>
        <label class="text-label-small">Phone<input class="cwoot-input" id="cwCtPhone" value="${esc(contact.phone_number || '')}"></label>
        <label class="text-label-small">Company<input class="cwoot-input" id="cwCtCompany" value="${esc(contact.company_name || '')}"></label>
      </div>
      <div class="cwoot-card">
        <div class="cwoot-card-head"><span class="text-heading-3">Conversation Labels</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:5px">
          ${allLabels.map((l) => {
            const on = (conv.labels || []).includes(l.name);
            return `<button type="button" class="cwoot-label-chip${on ? ' is-on' : ''}" data-act="toggle-conv-label" data-id="${conv.id}" data-label="${esc(l.name)}"><span class="cwoot-dot" style="background:${esc(labelHex(l.colour))}"></span>${esc(l.name)}</button>`;
          }).join('') || '<span class="cwoot-muted">Create labels in Settings.</span>'}
        </div>
      </div>
      <div class="cwoot-card">
        <div class="cwoot-card-head"><span class="text-heading-3">Custom Attributes</span><button type="button" class="cwoot-btn" style="height:26px;padding:0 8px" data-act="save-conv-attrs" data-id="${conv.id}">Apply</button></div>
        ${attrs.map((a) => {
          const val = curVals[a.key] ?? '';
          if (a.type === 'list') {
            return `<label class="text-label-small">${esc(a.label)}<select class="cwoot-select" style="width:100%" data-attr-key="${esc(a.key)}"><option value="">—</option>${(a.options || []).map((o) => `<option value="${esc(o)}"${String(val) === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
          }
          if (a.type === 'checkbox') {
            return `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px"><input type="checkbox" data-attr-key="${esc(a.key)}" ${val ? 'checked' : ''}> ${esc(a.label)}</label>`;
          }
          return `<label class="text-label-small">${esc(a.label)}<input class="cwoot-input" type="${a.type === 'number' ? 'number' : a.type === 'date' ? 'date' : 'text'}" data-attr-key="${esc(a.key)}" value="${esc(String(val))}"></label>`;
        }).join('') || '<span class="cwoot-muted">No custom attributes defined yet.</span>'}
      </div>
    </aside>`;
  }

  function renderWideView(snap) {
    const v = state.view;
    if (v === 'mentions') {
      const mentions = (snap && snap.mentions) || [];
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Mentions</h1><p class="cwoot-muted">Private-note @mentions across your customer threads</p></div>
        <button type="button" class="cwoot-btn cwoot-btn--primary" data-act="mentions-read">Mark all read</button></div>
        <div style="display:flex;flex-direction:column;gap:8px">${mentions.map((m) => `<div class="cwoot-card"><div class="cwoot-card-head"><strong>#${esc(String(m.conv_id))} · @${esc(m.user_id)}</strong><span class="cwoot-badge ${m.read_at ? '' : 'cwoot-badge--amber'}">${m.read_at ? 'Read' : 'Unread'}</span></div><p class="text-body-main">${esc(m.snippet)}</p><div><button type="button" class="cwoot-btn" data-act="open-conv" data-id="${m.conv_id}">Open conversation</button></div></div>`).join('') || '<div class="cwoot-empty"><strong>No mentions yet</strong></div>'}</div>
      </main>`;
    }
    if (v === 'contacts') {
      const contacts = (snap && snap.contacts) || [];
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Contacts (${contacts.length})</h1><p class="cwoot-muted">Customers and custom attributes across channels</p></div></div>
        <div class="cwoot-card" style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;text-align:left;font-size:13px"><thead><tr style="border-bottom:1px solid rgb(var(--border-weak))"><th style="padding:8px">Name</th><th style="padding:8px">Email</th><th style="padding:8px">Phone</th><th style="padding:8px">Company</th><th style="padding:8px">Attributes</th></tr></thead><tbody>${contacts.map((c) => `<tr style="border-bottom:1px solid rgb(var(--border-weak))"><td style="padding:8px;font-weight:520">${esc(c.name)}</td><td style="padding:8px">${esc(c.email || '—')}</td><td style="padding:8px">${esc(c.phone_number || '—')}</td><td style="padding:8px">${esc(c.company_name || '—')}</td><td style="padding:8px">${Object.entries(c.custom_attributes || {}).map(([k, val]) => `<span class="cwoot-badge">${esc(k)}: ${esc(String(val))}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>
      </main>`;
    }
    if (v === 'reports') {
      const r = state.report;
      const bar = (rows, key, lblFn) => {
        if (!rows || !rows.length) return '<span class="cwoot-muted">No data yet.</span>';
        const max = Math.max(1, ...rows.map((x) => Number(x[key] || 0)));
        return rows.map((x) => `<div class="cwoot-bar-row"><span>${esc(lblFn(x))}</span><span class="cwoot-bar-track"><span class="cwoot-bar-fill" style="width:${Math.round(100 * (x[key] || 0) / max)}%"></span></span><span>${esc(String(x[key] || 0))}</span></div>`).join('');
      };
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Overview &amp; Reports</h1><p class="cwoot-muted">Conversation volume, AI vs agent resolution, and channel breakdown</p></div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="cwoot-select" data-act="report-days">${[7, 30, 90].map((d) => `<option value="${d}"${state.reportDays === d ? ' selected' : ''}>Last ${d} days</option>`).join('')}</select>
          ${r ? `<button type="button" class="cwoot-btn" data-act="download-csv">${icon('download', 'cwoot-ic--sm')}Export CSV</button>` : ''}
        </div></div>
        ${r ? `<div class="cwoot-grid-kpi">
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.conversations}</div><div class="cwoot-kpi-lbl">Conversations</div></div>
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.messages_in}</div><div class="cwoot-kpi-lbl">Incoming messages</div></div>
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.replies.ai}</div><div class="cwoot-kpi-lbl">Hermes AI replies</div></div>
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.replies.person}</div><div class="cwoot-kpi-lbl">Agent replies</div></div>
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.handoffs.waiting_now}</div><div class="cwoot-kpi-lbl">Waiting now</div></div>
          <div class="cwoot-kpi"><div class="cwoot-kpi-val">${r.first_response.median_s == null ? '—' : Math.round(r.first_response.median_s) + 's'}</div><div class="cwoot-kpi-lbl">Median 1st reply</div></div>
        </div>
        <div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">
          <div class="cwoot-card"><strong>By Label</strong>${bar(r.by_label, 'conversations', (x) => x.label)}</div>
          <div class="cwoot-card"><strong>By Channel</strong>${bar(r.by_channel, 'conversations', (x) => x.channel)}</div>
        </div>` : '<span class="cwoot-muted">Loading reports…</span>'}
      </main>`;
    }
    if (v === 'labels') {
      const list = getDraft('labels');
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Labels</h1><p class="cwoot-muted">Categorize conversations manually or via automation rules</p></div>
        <div style="display:flex;gap:8px"><button type="button" class="cwoot-btn" data-act="draft-add" data-part="labels">+ Add Label</button><button type="button" class="cwoot-btn cwoot-btn--primary" data-act="draft-save" data-part="labels">Save Labels</button></div></div>
        <div style="display:flex;flex-direction:column;gap:8px">${list.map((l, i) => `<div class="cwoot-card" style="flex-direction:row;align-items:center"><input class="cwoot-input" style="max-width:240px" value="${esc(l.name)}" placeholder="billing" data-act="draft-edit" data-part="labels" data-i="${i}" data-field="name"><input type="color" value="${esc(labelHex(l.colour))}" style="width:40px;height:32px;border:0;background:transparent" data-act="draft-edit" data-part="labels" data-i="${i}" data-field="colour"><span class="cwoot-label-chip"><span class="cwoot-dot" style="background:${esc(labelHex(l.colour))}"></span>${esc(l.name || 'preview')}</span><button type="button" class="cwoot-btn cwoot-btn--danger" style="margin-left:auto" data-act="draft-del" data-part="labels" data-i="${i}">Remove</button></div>`).join('')}</div>
      </main>`;
    }
    if (v === 'canned') {
      const list = getDraft('canned');
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Canned / Saved Replies</h1><p class="cwoot-muted">Type /shortcode in the reply composer. Use {name} for the contact's name.</p></div>
        <div style="display:flex;gap:8px"><button type="button" class="cwoot-btn" data-act="draft-add" data-part="canned">+ Add Reply</button><button type="button" class="cwoot-btn cwoot-btn--primary" data-act="draft-save" data-part="canned">Save Replies</button></div></div>
        <div style="display:flex;flex-direction:column;gap:8px">${list.map((c, i) => `<div class="cwoot-card"><div style="display:flex;gap:8px;align-items:center"><input class="cwoot-input" style="max-width:200px" value="${esc(c.short)}" placeholder="opening-hours" data-act="draft-edit" data-part="canned" data-i="${i}" data-field="short"><button type="button" class="cwoot-btn cwoot-btn--danger" style="margin-left:auto" data-act="draft-del" data-part="canned" data-i="${i}">Remove</button></div><textarea class="cwoot-textarea" rows="2" data-act="draft-edit" data-part="canned" data-i="${i}" data-field="text">${esc(c.text)}</textarea></div>`).join('')}</div>
      </main>`;
    }
    if (v === 'attributes') {
      const list = getDraft('attributes');
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Custom Attributes</h1><p class="cwoot-muted">Structured customer fields displayed in the Contact sidebar</p></div>
        <div style="display:flex;gap:8px"><button type="button" class="cwoot-btn" data-act="draft-add" data-part="attributes">+ Add Attribute</button><button type="button" class="cwoot-btn cwoot-btn--primary" data-act="draft-save" data-part="attributes">Save Attributes</button></div></div>
        <div style="display:flex;flex-direction:column;gap:8px">${list.map((a, i) => `<div class="cwoot-card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="cwoot-input" style="max-width:180px" value="${esc(a.label)}" placeholder="Plan" data-act="draft-edit" data-part="attributes" data-i="${i}" data-field="label"><input class="cwoot-input" style="max-width:160px" value="${esc(a.key)}" placeholder="plan" data-act="draft-edit" data-part="attributes" data-i="${i}" data-field="key"><select class="cwoot-select" data-act="draft-edit" data-part="attributes" data-i="${i}" data-field="type">${['text', 'number', 'date', 'list', 'checkbox'].map((t) => `<option${t === a.type ? ' selected' : ''}>${t}</option>`).join('')}</select><button type="button" class="cwoot-btn cwoot-btn--danger" style="margin-left:auto" data-act="draft-del" data-part="attributes" data-i="${i}">Remove</button></div>${a.type === 'list' ? `<input class="cwoot-input" value="${esc(a.optionsText || '')}" placeholder="starter, pro, enterprise" data-act="draft-edit" data-part="attributes" data-i="${i}" data-field="optionsText">` : ''}</div>`).join('')}</div>
      </main>`;
    }
    if (v === 'hours') {
      const h = getDraft('hours');
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Business Hours</h1><p class="cwoot-muted">${snap.open ? 'Currently Open' : 'Currently Closed' + (snap.opens ? ' · opens ' + snap.opens : '')}</p></div>
        <button type="button" class="cwoot-btn cwoot-btn--primary" data-act="draft-save" data-part="hours">Save Hours</button></div>
        <div class="cwoot-card">
          <label style="display:flex;align-items:center;gap:8px;font-weight:500"><input type="checkbox" ${h.on ? 'checked' : ''} data-act="hours-toggle"> Enable business hours &amp; automatic away responder</label>
          <label class="text-label-small">Time Zone<input class="cwoot-input" style="max-width:280px" value="${esc(h.tz || 'UTC')}" data-act="hours-field" data-field="tz"></label>
          <div style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${DAYS.map(([d, lbl]) => `<label class="text-label-small">${lbl}<input class="cwoot-input" value="${esc((h.text && h.text[d]) || '')}" placeholder="Closed (or 09:00-17:00)" data-act="hours-day" data-day="${d}"></label>`).join('')}</div>
          <label class="text-label-small">Away Message ({name}, {opens}, {ref})<textarea class="cwoot-textarea" rows="3" data-act="hours-field" data-field="away">${esc(h.away || '')}</textarea></label>
        </div>
      </main>`;
    }
    if (v === 'rules') {
      const list = getDraft('rules');
      const labels = (snap.settings && snap.settings.labels) || [];
      return `<main class="cwoot-main-pane">
        <div class="cwoot-page-head"><div><h1 class="text-heading-1">Automation Rules</h1><p class="cwoot-muted">Automatically label incoming messages &amp; post private @mention notes</p></div>
        <div style="display:flex;gap:8px"><button type="button" class="cwoot-btn" data-act="draft-add" data-part="rules">+ Add Rule</button><button type="button" class="cwoot-btn cwoot-btn--primary" data-act="draft-save" data-part="rules">Save Rules</button></div></div>
        <div style="display:flex;flex-direction:column;gap:10px">${list.map((r, i) => `<div class="cwoot-card"><div style="display:flex;gap:8px;align-items:center"><input class="cwoot-input" value="${esc(r.name)}" placeholder="Rule name" data-act="draft-edit" data-part="rules" data-i="${i}" data-field="name"><label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap"><input type="checkbox" ${r.on ? 'checked' : ''} data-act="rule-on" data-i="${i}"> Enabled</label><button type="button" class="cwoot-btn cwoot-btn--danger" data-act="draft-del" data-part="rules" data-i="${i}">Remove</button></div><input class="cwoot-input" value="${esc(((r.when && r.when.words) || []).join(', '))}" placeholder="Match keywords (comma-separated, e.g. refund, invoice)" data-act="rule-list" data-i="${i}" data-field="words"><div style="display:flex;flex-wrap:wrap;gap:8px">${labels.map((l) => `<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px"><input type="checkbox" ${((r.then && r.then.labels) || []).includes(l.name) ? 'checked' : ''} data-act="rule-label" data-i="${i}" data-label="${esc(l.name)}"> Add label: ${esc(l.name)}</label>`).join('')}</div><input class="cwoot-input" value="${esc((r.then && r.then.note) || '')}" placeholder="Private note to add when matched" data-act="rule-note" data-i="${i}"></div>`).join('')}</div>
      </main>`;
    }
    // Inboxes & Website SDK
    const inboxes = (snap && snap.inboxes) || [];
    return `<main class="cwoot-main-pane">
      <div class="cwoot-page-head"><div><h1 class="text-heading-1">Inboxes &amp; Website SDK</h1><p class="cwoot-muted">Connected channels and Chatwoot's live Website Widget embed snippet</p></div></div>
      <div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${inboxes.map((b) => `<div class="cwoot-card"><div class="cwoot-card-head"><strong>${esc(b.name)}</strong><span class="cwoot-badge cwoot-badge--blue">${esc(b.channel_type || b.channel)}</span></div><span class="cwoot-muted">${esc(b.greeting || '')}</span></div>`).join('')}</div>
      <div class="cwoot-card">
        <div class="cwoot-card-head"><strong>Chatwoot Website Widget Embed Snippet (web_widget.rb)</strong><button type="button" class="cwoot-btn" data-act="copy-snippet">Copy Snippet</button></div>
        <pre class="cwoot-code-pre">${esc(state.widgetSnippet || 'Loading Website SDK snippet…')}</pre>
      </div>
    </main>`;
  }

  function render() {
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    const snap = state.snapshot;
    const wide = state.view !== 'inbox';
    const cur = selectedConv();
    rootEl.innerHTML = `<div class="cwoot-shell${wide ? ' is-wide-view' : ''}">
      ${renderSidebar(snap)}
      ${wide ? renderWideView(snap) : (renderConvList(snap) + renderThread(snap, cur) + renderDetails(snap, cur))}
    </div>`;
  }

  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    state.error = '';
    state.info = '';
    if (act === 'nav') {
      state.view = btn.dataset.view || 'inbox';
      state.inboxFilter = 'all';
      state.labelFilter = '';
      if (state.view === 'reports') await loadReport();
      if (state.view === 'inboxes') await loadSnippet();
      syncBack();
      render();
      return;
    }
    if (act === 'unassigned') {
      state.view = 'inbox';
      state.inboxFilter = 'unassigned';
      state.statusFilter = 'open';
      render();
      return;
    }
    if (act === 'label-filter') {
      state.view = 'inbox';
      state.labelFilter = state.labelFilter === btn.dataset.label ? '' : btn.dataset.label;
      render();
      return;
    }
    if (act === 'status-filter') {
      state.statusFilter = btn.dataset.status || 'open';
      render();
      return;
    }
    if (act === 'pick-conv' || act === 'open-conv') {
      state.view = 'inbox';
      state.selectedConvId = Number(btn.dataset.id);
      state.aiSummary = '';
      syncBack();
      render();
      return;
    }
    if (act === 'theme') {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      render();
      return;
    }
    if (act === 'toggle-new-conv') {
      state.newConvOpen = !state.newConvOpen;
      render();
      return;
    }
    if (act === 'create-conv') {
      const name = (document.getElementById('cwNewName') || {}).value || '';
      const email = (document.getElementById('cwNewEmail') || {}).value || '';
      const channel = (document.getElementById('cwNewChannel') || {}).value || 'webchat';
      const message = (document.getElementById('cwNewMsg') || {}).value || '';
      try {
        const res = await cwApi({ op: 'conv_create', name, email, channel, message });
        state.snapshot = res;
        state.newConvOpen = false;
        state.selectedConvId = res.conversation && res.conversation.id;
        state.statusFilter = 'open';
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'sim-customer') {
      const msg = window.prompt('Incoming customer message to simulate:');
      if (!msg) return;
      try {
        const res = await cwApi({ op: 'simulate_customer', conv_id: Number(btn.dataset.id), message: msg });
        state.snapshot = res;
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'comp-mode') {
      state.composerMode = btn.dataset.mode === 'note' ? 'note' : 'reply';
      render();
      return;
    }
    if (act === 'toggle-canned') {
      state.cannedOpen = !state.cannedOpen;
      render();
      return;
    }
    if (act === 'use-canned') {
      const short = btn.dataset.short;
      const hit = ((state.snapshot && state.snapshot.settings && state.snapshot.settings.canned) || []).find((c) => c.short === short);
      if (hit) {
        const conv = selectedConv();
        const cname = (conv && conv.contact && conv.contact.name) || 'there';
        state.composerText = hit.text.replace(/\{name\}/g, cname);
        state.cannedOpen = false;
      }
      render();
      return;
    }
    if (act === 'send-msg') {
      const box = document.getElementById('cwComposerBox');
      const content = box ? box.value : state.composerText;
      try {
        const res = await cwApi({ op: 'conv_reply', id: Number(btn.dataset.id), content, private: state.composerMode === 'note' });
        state.snapshot = res;
        state.composerText = '';
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'status-conv') {
      try {
        const res = await cwApi({ op: 'conv_status', id: Number(btn.dataset.id), status: btn.dataset.status });
        state.snapshot = res;
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'toggle-conv-label') {
      const conv = selectedConv();
      if (!conv) return;
      const lbl = btn.dataset.label;
      const next = (conv.labels || []).includes(lbl) ? conv.labels.filter((x) => x !== lbl) : (conv.labels || []).concat([lbl]);
      try {
        const res = await cwApi({ op: 'conv_labels', id: Number(btn.dataset.id), labels: next });
        state.snapshot = res;
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'save-contact') {
      try {
        const res = await cwApi({
          op: 'contact_update',
          id: btn.dataset.cid,
          name: (document.getElementById('cwCtName') || {}).value,
          email: (document.getElementById('cwCtEmail') || {}).value,
          phone_number: (document.getElementById('cwCtPhone') || {}).value,
          company_name: (document.getElementById('cwCtCompany') || {}).value,
        });
        state.snapshot = res;
        state.info = 'Contact updated';
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'save-conv-attrs') {
      const attrs = {};
      document.querySelectorAll('[data-attr-key]').forEach((el) => {
        attrs[el.dataset.attrKey] = el.type === 'checkbox' ? el.checked : el.value;
      });
      try {
        const res = await cwApi({ op: 'conv_attr', id: Number(btn.dataset.id), attrs });
        state.snapshot = res;
        state.info = 'Attributes saved';
        syncBack({ snapshot: res });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'ai-draft') {
      try {
        const res = await cwApi({ op: 'ai_draft', id: Number(btn.dataset.id) });
        state.composerMode = 'reply';
        state.composerText = res.draft || '';
        state.info = 'Drafted with ' + (res.engine || 'Hermes AI');
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'ai-summarize') {
      try {
        const res = await cwApi({ op: 'ai_summarize', id: Number(btn.dataset.id) });
        state.aiSummary = res.summary || '';
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'clear-summary') { state.aiSummary = ''; render(); return; }
    if (act === 'send-hermes') {
      const conv = selectedConv();
      if (!conv) return;
      try {
        const ses = await hermesApi('/api/session/new', { worktree: false });
        const sid = ses && ((ses.session && ses.session.session_id) || ses.session_id || ses.id);
        if (!sid) throw new Error('Could not open Hermes session');
        const transcript = (conv.messages || []).map((m) => `[${m.private ? 'NOTE' : m.sender_name}]: ${m.content}`).join('\n');
        await hermesApi('/api/chat/start', {
          session_id: sid,
          message: `Help resolve Chatwoot conversation #${conv.id} (${(conv.contact && conv.contact.name) || 'Customer'}, status: ${conv.status}):\n\n${transcript.slice(0, 10000)}`,
          goal_continuation_id: '',
        });
        state.info = 'Escalated to Hermes session (' + String(sid).slice(0, 8) + ')';
      } catch (e) { state.error = 'Hermes send failed: ' + (e.message || String(e)); }
      render();
      return;
    }
    if (act === 'mentions-read') {
      try { state.snapshot = await cwApi({ op: 'mentions_read' }); syncBack({ snapshot: state.snapshot }); } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'draft-add') {
      const part = btn.dataset.part;
      const blank = { labels: () => ({ name: '', colour: '#2781F6' }), canned: () => ({ short: '', text: '' }), attributes: () => ({ key: '', label: '', type: 'text', optionsText: '' }), rules: () => ({ name: '', on: true, when: { words: [], channels: [] }, then: { labels: [], note: '' } }) }[part];
      if (blank) getDraft(part).push(blank());
      render();
      return;
    }
    if (act === 'draft-del') {
      getDraft(btn.dataset.part).splice(Number(btn.dataset.i), 1);
      render();
      return;
    }
    if (act === 'draft-save') {
      const part = btn.dataset.part;
      const d = getDraft(part);
      let value = d;
      if (part === 'attributes') {
        value = d.map((a) => Object.assign({}, a, a.type === 'list' ? { options: String(a.optionsText || '').split(',').map((x) => x.trim()).filter(Boolean) } : {}));
      } else if (part === 'hours') {
        const days = {};
        for (const [dk] of DAYS) {
          days[dk] = String((d.text && d.text[dk]) || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split(/\s*[-–]\s*/));
        }
        value = { on: !!d.on, tz: d.tz || 'UTC', days, away: d.away || '' };
      }
      try {
        state.snapshot = await cwApi({ op: 'save_settings', part, value });
        delete state.drafts[part];
        state.info = 'Saved ' + part;
        syncBack({ snapshot: state.snapshot });
      } catch (e) { state.error = e.message || String(e); }
      render();
      return;
    }
    if (act === 'download-csv' && state.report && CW.downloadCsvFile) {
      const r = state.report;
      const csv = [['metric', 'value'], ['conversations', r.conversations], ['messages_in', r.messages_in], ['ai_replies', r.replies.ai], ['person_replies', r.replies.person], ['median_first_reply_s', r.first_response.median_s ?? '']].map((row) => row.join(',')).join('\n');
      CW.downloadCsvFile(`chatwoot-report-${r.days}d.csv`, csv);
      return;
    }
    if (act === 'copy-snippet' && state.widgetSnippet) {
      try { await navigator.clipboard.writeText(state.widgetSnippet); state.info = 'Snippet copied to clipboard'; } catch (_) {}
      render();
    }
  });

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.id === 'cwSearchInput') { state.search = el.value; render(); const inp = document.getElementById('cwSearchInput'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } return; }
    if (el.id === 'cwComposerBox') { state.composerText = el.value; return; }
    const act = el.dataset && el.dataset.act;
    if (act === 'draft-edit') { getDraft(el.dataset.part)[Number(el.dataset.i)][el.dataset.field] = el.value; }
    else if (act === 'hours-field') { getDraft('hours')[el.dataset.field] = el.value; }
    else if (act === 'hours-day') { getDraft('hours').text[el.dataset.day] = el.value; }
    else if (act === 'rule-list') { getDraft('rules')[Number(el.dataset.i)].when[el.dataset.field] = el.value.split(',').map((x) => x.trim()).filter(Boolean); }
    else if (act === 'rule-note') { getDraft('rules')[Number(el.dataset.i)].then.note = el.value; }
  });

  document.addEventListener('change', async (ev) => {
    const el = ev.target;
    const act = el.dataset && el.dataset.act;
    if (!act) return;
    if (act === 'assign-conv') {
      try { state.snapshot = await cwApi({ op: 'conv_assign', id: Number(el.dataset.id), assignee_id: el.value }); syncBack({ snapshot: state.snapshot }); } catch (e) { state.error = e.message || String(e); }
      render();
    } else if (act === 'priority-conv') {
      try { state.snapshot = await cwApi({ op: 'conv_priority', id: Number(el.dataset.id), priority: el.value }); syncBack({ snapshot: state.snapshot }); } catch (e) { state.error = e.message || String(e); }
      render();
    } else if (act === 'report-days') {
      state.reportDays = Number(el.value) || 7;
      await loadReport();
      syncBack();
      render();
    } else if (act === 'hours-toggle') {
      getDraft('hours').on = el.checked;
    } else if (act === 'rule-on') {
      getDraft('rules')[Number(el.dataset.i)].on = el.checked;
    } else if (act === 'rule-label') {
      const r = getDraft('rules')[Number(el.dataset.i)];
      const cur = (r.then.labels || []).filter((x) => x !== el.dataset.label);
      r.then.labels = el.checked ? cur.concat([el.dataset.label]) : cur;
    } else if (act === 'draft-edit' && el.dataset.field === 'type') {
      render();
    }
  });

  loadInitialState();
  applyTheme(state.theme);
  refreshState();
})(typeof window !== 'undefined' ? window : globalThis);
