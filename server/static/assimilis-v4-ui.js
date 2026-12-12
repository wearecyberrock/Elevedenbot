/* Assimilis V4 UI Upgrades:
 * 1. Filterable Model Picker with Provider/Type filters + Multi-OAuth Account Switcher
 * 2. Sidebar-Tabbed Settings Shell with Search + Multi-OAuth Account Pool Manager,
 *    Per-Agent Model & OAuth Account Matrix, Simple Inter-Agent / External Peer Messaging,
 *    and Google Drive Shared Memory Folder configuration.
 */
(function () {
  'use strict';

  const VERSION = '4.0.0';
  let oauthPoolCache = null;
  let agentBusCache = null;
  let gdriveCache = null;
  let clisCache = null;
  let activeSettingsTab = 'oauth';
  let settingsSearchQuery = '';
  let activeOAuthFlows = {};

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function csrfToken() {
    return (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || '';
  }

  async function apiFetch(path, body, method) {
    const opts = {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    };
    const tok = csrfToken();
    if (tok) opts.headers['X-Hermes-CSRF-Token'] = tok;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const base = document.baseURI || window.location.href;
    const url = new URL(path.replace(/^\//, ''), base.replace(/\/[^/]*$/, '/')).href;
    const res = await fetch(path.startsWith('/') ? path : url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.detail || `HTTP ${res.status}`);
    }
    return data;
  }

  function notify(msg) {
    if (window.AssimilisWorld && typeof window.AssimilisWorld.toast === 'function') {
      window.AssimilisWorld.toast(msg);
    } else if (typeof window.showToast === 'function') {
      window.showToast(msg);
    }
  }

  function injectStyles() {
    if (document.getElementById('assimilis-v4-ui-css')) return;
    const st = document.createElement('style');
    st.id = 'assimilis-v4-ui-css';
    st.textContent = `
      /* ── Upgraded Filterable Model Picker & Multi-OAuth Drawer ── */
      .av4-mp { display:flex; flex-direction:column; gap:6px; width:min(480px, calc(100vw - 16px)) !important; max-height:min(580px, calc(100vh - 24px)) !important; padding:10px !important; }
      .av4-mp-top { display:flex; align-items:center; gap:6px; }
      .av4-mp-top input { flex:1; min-width:0; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.14); color:inherit; border-radius:8px; padding:7px 10px; font-size:12.5px; outline:none; }
      .av4-mp-top input:focus { border-color:var(--accent, #00e5ff); }
      .av4-mp-tabs { display:flex; gap:4px; }
      .av4-tab-btn { background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.12); color:inherit; border-radius:7px; padding:5px 9px; font-size:11.5px; font-weight:600; cursor:pointer; white-space:nowrap; }
      .av4-tab-btn.on { background:rgba(0,229,255,.18); border-color:rgba(0,229,255,.55); color:#e0faff; }
      .av4-pills { display:flex; flex-wrap:wrap; gap:4px; padding:2px 0; }
      .av4-pill { background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.11); color:inherit; border-radius:999px; padding:3px 9px; font-size:11px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all .12s; }
      .av4-pill:hover { border-color:rgba(0,229,255,.45); background:rgba(0,229,255,.09); }
      .av4-pill.on { background:rgba(192,132,252,.22); border-color:rgba(192,132,252,.65); color:#fff; font-weight:600; }
      .av4-pill.type-pill.on { background:rgba(0,229,255,.18); border-color:rgba(0,229,255,.55); }
      .av4-acct-bar { display:flex; align-items:center; gap:5px; flex-wrap:wrap; padding:6px 8px; border-radius:8px; background:rgba(0,229,255,.06); border:1px solid rgba(0,229,255,.2); font-size:11px; }
      .av4-acct-bar-lbl { opacity:.75; font-weight:600; margin-right:2px; }
      .av4-dot { width:7px; height:7px; border-radius:50%; display:inline-block; flex:0 0 auto; }
      .av4-dot.ready { background:#34d399; box-shadow:0 0 6px #34d399; }
      .av4-dot.rate_limited { background:#f59e0b; }
      .av4-dot.parked { background:#94a3b8; }
      .av4-dot.auth_error, .av4-dot.missing { background:#f87171; }
      .av4-mp-list { flex:1 1 auto; overflow-y:auto; min-height:140px; max-height:340px; padding-right:2px; }
      .av4-oauth-panel { display:flex; flex-direction:column; gap:8px; overflow-y:auto; max-height:420px; padding:2px; }
      .av4-oauth-group { border:1px solid rgba(255,255,255,.1); border-radius:10px; padding:8px 10px; background:rgba(255,255,255,.03); }
      .av4-oauth-group-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; }
      .av4-oauth-group-head strong { font-size:12.5px; }
      .av4-oauth-card { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 8px; border-radius:8px; background:rgba(0,0,0,.22); border:1px solid rgba(255,255,255,.08); margin-top:5px; }
      .av4-oauth-card-info { min-width:0; flex:1; }
      .av4-oauth-card-info .name { font-size:12px; font-weight:600; display:flex; align-items:center; gap:6px; }
      .av4-oauth-card-info .meta { font-size:10.5px; opacity:.72; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .av4-oauth-actions { display:flex; gap:4px; flex-wrap:wrap; }
      .av4-mini-btn { background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.14); color:inherit; border-radius:6px; padding:3px 7px; font-size:10.5px; cursor:pointer; }
      .av4-mini-btn:hover { border-color:var(--accent, #00e5ff); background:rgba(0,229,255,.12); }
      .av4-mini-btn.primary { background:rgba(0,229,255,.2); border-color:rgba(0,229,255,.55); font-weight:600; }
      .av4-mini-btn.danger { border-color:rgba(248,113,113,.4); color:#fca5a5; }
      .av4-badge { font-size:10px; padding:1px 6px; border-radius:999px; border:1px solid rgba(255,255,255,.16); background:rgba(255,255,255,.06); }

      /* ── Upgraded Sidebar-Tabbed Settings Shell ── */
      #worldSettings.av4-tabbed { width:min(980px, 95vw) !important; max-width:980px !important; height:min(84vh, 760px); display:flex; flex-direction:column; overflow:hidden; }
      .av4-set-shell { display:flex; flex:1 1 auto; min-height:0; overflow:hidden; }
      .av4-set-nav { width:220px; flex:0 0 220px; border-right:1px solid rgba(255,255,255,.1); padding:10px; display:flex; flex-direction:column; gap:5px; overflow-y:auto; background:rgba(0,0,0,.18); }
      .av4-set-search { width:100%; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.14); color:inherit; border-radius:8px; padding:6px 9px; font-size:12px; margin-bottom:4px; }
      .av4-nav-item { text-align:left; background:transparent; border:1px solid transparent; color:inherit; border-radius:8px; padding:8px 10px; font-size:12.5px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:6px; opacity:.82; }
      .av4-nav-item:hover { background:rgba(255,255,255,.06); opacity:1; }
      .av4-nav-item.on { background:rgba(0,229,255,.14); border-color:rgba(0,229,255,.4); opacity:1; font-weight:600; }
      .av4-set-content { flex:1 1 auto; overflow-y:auto; padding:14px 18px; min-width:0; }
      .av4-set-pane { display:none; }
      .av4-set-pane.on { display:block; }
      .av4-card { border:1px solid rgba(255,255,255,.1); border-radius:10px; padding:12px; margin-bottom:12px; background:rgba(255,255,255,.025); }
      .av4-card h4 { margin:0 0 6px; font-size:13.5px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .av4-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; }
      .av4-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:6px 0; }
      .av4-input, .av4-select, .av4-textarea { background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.14); color:inherit; border-radius:7px; padding:6px 9px; font-size:12px; }
      .av4-textarea { width:100%; min-height:66px; resize:vertical; font-family:inherit; }
      .av4-flow-box { margin-top:8px; padding:10px; border-radius:8px; border:1px solid rgba(0,229,255,.35); background:rgba(0,229,255,.06); font-size:12px; }
      .av4-msg-item { border:1px solid rgba(255,255,255,.09); border-radius:8px; padding:8px 10px; margin-top:6px; background:rgba(0,0,0,.2); font-size:12px; }
      .av4-msg-meta { font-size:11px; opacity:.72; display:flex; justify-content:space-between; gap:8px; margin-bottom:4px; }
      .av4-msg-reply { margin-top:6px; padding-top:6px; border-top:1px dashed rgba(255,255,255,.12); white-space:pre-wrap; font-size:11.5px; }
      @media (max-width: 720px) {
        .av4-set-shell { flex-direction:column; }
        .av4-set-nav { width:100%; flex:0 0 auto; flex-direction:row; flex-wrap:wrap; border-right:0; border-bottom:1px solid rgba(255,255,255,.1); }
        .av4-set-search { flex:1 1 100%; }
      }
    `;
    document.head.appendChild(st);
  }

  async function loadOAuthPool(force) {
    if (!force && oauthPoolCache) return oauthPoolCache;
    try {
      oauthPoolCache = await apiFetch('/api/oauth/pool');
    } catch (_) {
      oauthPoolCache = { ok: false, strategy: 'round_robin', providers: {}, accounts: [], summary: { total_accounts: 0 } };
    }
    return oauthPoolCache;
  }

  async function loadAgentBus(force) {
    if (!force && agentBusCache) return agentBusCache;
    try {
      agentBusCache = await apiFetch('/api/agent-bus/messages?limit=40');
    } catch (_) {
      agentBusCache = { ok: false, peers: [], messages: [], agents: [] };
    }
    return agentBusCache;
  }

  async function loadGDrive(force) {
    if (!force && gdriveCache) return gdriveCache;
    try {
      gdriveCache = await apiFetch('/api/memory/gdrive');
    } catch (_) {
      gdriveCache = { ok: false, enabled: false, backend: 'unconfigured', files: [] };
    }
    return gdriveCache;
  }

  async function loadClis(force) {
    if (!force && clisCache) return clisCache;
    try {
      clisCache = await apiFetch('/api/clis/status');
    } catch (_) {
      clisCache = { ok: false, clis: [], missing: [] };
    }
    return clisCache;
  }

  function renderClisPane() {
    const data = clisCache || { clis: [], missing: [], all_installed: true };
    const clis = data.clis || [];
    const missing = data.missing || [];
    const banner = missing.length
      ? `<div class="av4-flow-box" style="margin-bottom:10px">
          <strong>${missing.length} Agent CLI${missing.length === 1 ? '' : 's'} not installed on this machine</strong>
          <p class="o-muted" style="margin:4px 0 8px">Missing: ${missing.map((m) => esc(m.name)).join(', ')}. Download them with one click below or run <code>bash bin/install-agent-clis.sh --all</code>.</p>
          <button type="button" class="aw-btn primary" onclick="AssimilisV4UI.installCli('all_missing', this)">Download &amp; Install Missing CLIs</button>
        </div>`
      : `<div class="av4-card" style="border-color:rgba(74,222,128,.35)">
          <h4><span>All Agent CLIs Installed</span><span class="av4-badge" style="color:#86efac">Ready (${clis.length}/${clis.length})</span></h4>
          <p class="o-muted" style="margin:0">Claude Code, OpenAI Codex CLI, Antigravity CLI, OpenCode, and Hermes are all detected on this machine. On any fresh Desktop or VPS install, Assimilis automatically detects missing CLIs and offers to download them here (or via <code>bash bin/install-agent-clis.sh --all</code>).</p>
        </div>`;

    const rows = clis.map((c) => {
      const statusDot = c.installed ? 'ready' : 'missing';
      const statusBadge = c.installed ? (c.authenticated ? 'Installed · Signed in' : 'Installed') : 'Not installed';
      const actions = c.installed
        ? `<span class="av4-badge">${esc(c.version || 'ready')}</span>`
        : `<button type="button" class="av4-mini-btn primary" onclick="AssimilisV4UI.installCli('${esc(c.id)}', this)">Download / Install</button>
           <a class="av4-mini-btn" href="${esc(c.download_url || '#')}" target="_blank" rel="noopener">Docs ↗</a>`;
      return `<div class="av4-oauth-card">
        <div class="av4-oauth-card-info">
          <div class="name">
            <span class="av4-dot ${statusDot}"></span>
            ${esc(c.name)}
            <span class="av4-badge">${esc(statusBadge)}</span>
            ${c.bundled_in_repo ? '<span class="av4-badge">Bundled in repo</span>' : ''}
          </div>
          <div class="meta">${esc(c.subtitle)}${c.binary ? ' · <code>' + esc(c.binary) + '</code>' : ' · Install: <code>' + esc(c.install_cmd) + '</code>'}</div>
        </div>
        <div class="av4-oauth-actions">${actions}</div>
      </div>`;
    }).join('');

    return `
      ${banner}
      <div class="av4-card">
        <h4>
          <span>Detected Agent CLIs (Desktop &amp; VPS)</span>
          <button type="button" class="aw-btn" onclick="AssimilisV4UI.refreshClis()">Rescan CLIs</button>
        </h4>
        ${rows || '<p class="o-muted">Scanning local agent CLIs…</p>'}
        <div id="av4CliInstallLog" style="margin-top:8px"></div>
      </div>`;
  }

  // Classify a model entry into high-level provider filter bucket using canonical provider_id first
  function providerBucket(m) {
    const pid = String((m && m.provider_id) || '').trim().toLowerCase();
    if (pid === 'antigravity') return 'antigravity';
    if (pid === 'anthropic') return 'anthropic';
    if (pid === 'openai-codex') return 'openai-codex';
    if (pid === 'openrouter') return 'openrouter';
    if (pid === 'openai') return 'openai';
    if (pid === 'gemini' || pid === 'google') return 'gemini';
    if (pid === 'ollama' || pid === 'lmstudio' || (m && m.local)) return 'local';
    if (pid === 'higgsfield' || pid === 'ogai' || pid === 'comfyui' || pid === 'speech') return 'studio';
    // Fallback heuristic only when provider_id is absent
    const idStr = String((m && m.id) || '').toLowerCase();
    const provStr = String((m && m.provider) || '').toLowerCase();
    if (idStr.startsWith('@antigravity') || provStr.includes('antigravity')) return 'antigravity';
    if (idStr.startsWith('@openai-codex') || provStr.includes('codex') || provStr.includes('chatgpt')) return 'openai-codex';
    if (idStr.startsWith('@openrouter') || provStr.includes('openrouter')) return 'openrouter';
    if (idStr.startsWith('@anthropic') || provStr.includes('anthropic') || provStr.includes('claude')) return 'anthropic';
    if (idStr.startsWith('@openai') || provStr === 'openai') return 'openai';
    if (idStr.startsWith('@gemini') || provStr.includes('gemini') || provStr.includes('google')) return 'gemini';
    if (idStr.startsWith('higgsfield:') || idStr.startsWith('ogai:') || idStr.startsWith('speech:') || provStr.includes('higgsfield') || provStr.includes('generative ai')) return 'studio';
    return 'other';
  }

  function applyAccountQualification(modelId, providerKey, accountId, accountProvider) {
    if (!accountId || accountId === 'auto' || !modelId) return modelId;
    if (accountProvider && providerKey !== accountProvider) return modelId;
    if (providerKey !== 'antigravity' && providerKey !== 'anthropic' && providerKey !== 'openai-codex') return modelId;
    const clean = String(modelId).replace(/^@([a-z0-9._-]+)#[^:]+:/, '@$1:');
    let prov = providerKey;
    let bare = clean;
    if (clean.startsWith('@') && clean.includes(':')) {
      const idx = clean.indexOf(':');
      prov = clean.slice(1, idx);
      bare = clean.slice(idx + 1);
    }
    // Strip redundant direct-provider prefix (e.g. openai-codex/gpt-6-luna -> gpt-6-luna)
    const lowBare = bare.toLowerCase();
    if (lowBare.startsWith(prov.toLowerCase() + '/')) {
      bare = bare.slice(prov.length + 1);
    }
    return `@${prov}#${accountId}:${bare}`;
  }

  // ── 1. Upgraded Filterable Model Picker + Multi-OAuth Account Switcher ───
  function renderModelPickerMenu(opts) {
    injectStyles();
    const { key, anchor, picker, host, closeMenus, registerModelPicker } = opts;
    if (!picker || !host || !anchor) return;
    if (host.innerHTML && host.dataset.anchor === anchor.id) {
      closeMenus();
      host.dataset.anchor = '';
      return;
    }

    const r = anchor.getBoundingClientRect();
    const width = Math.min(480, window.innerWidth - 16);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left));
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 340 && above > below;
    const pos = up ? `bottom:${Math.round(window.innerHeight - r.top + 6)}px` : `top:${Math.round(r.bottom + 6)}px`;

    let viewMode = 'models'; // 'models' | 'oauth'
    let provFilter = 'all';
    let typeFilter = 'all';
    let readyOnly = true;
    let selectedOAuthAccount = 'auto';
    let selectedOAuthProvider = '';
    let query = '';

    // Parse existing pinned account from current value if present
    const curVal = String(picker.current || '');
    const curMatch = curVal.match(/^@([a-z0-9._-]+)#([^:]+):/);
    if (curMatch) {
      selectedOAuthProvider = curMatch[1];
      selectedOAuthAccount = curMatch[2];
    }

    // Deduplicate visually identical models across agents (prefer ready + direct Hermes runnable entries)
    const rawInput = Array.isArray(picker.list) ? picker.list : [];
    const dedupMap = new Map();
    rawInput.forEach((m) => {
      const b = providerBucket(m);
      const t = String(m.type || 'text').toLowerCase();
      const normLbl = String(m.label || m.id || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const dkey = `${b}|${t}|${normLbl}`;
      const existing = dedupMap.get(dkey);
      if (!existing) {
        dedupMap.set(dkey, m);
      } else {
        const exScore = (existing.ready !== false ? 4 : 0) + (existing.canHermes ? 2 : 0);
        const mScore = (m.ready !== false ? 4 : 0) + (m.canHermes ? 2 : 0);
        if (mScore > exScore) dedupMap.set(dkey, m);
      }
    });
    const rawList = [...dedupMap.values()];
    const hasAnyReady = rawList.some((m) => m.ready !== false && (!picker.agent || picker.agent !== 'hermes' || m.canHermes || (m.type !== 'text' && m.type !== 'code')));
    if (!hasAnyReady) readyOnly = false;
    const extras = Array.isArray(picker.extras) ? picker.extras : [];

    const isItemReady = (m) => {
      if (m.ready === false) return false;
      if (picker.agent === 'hermes' && (m.type === 'text' || m.type === 'code')) {
        return Boolean(m.canHermes);
      }
      return true;
    };

    host.dataset.anchor = anchor.id || 'model';
    host.innerHTML = `<div class="aw-menu aw-model-menu av4-mp" role="listbox" aria-label="Models and OAuth Accounts" style="left:${left}px;${pos};width:${width}px" onclick="event.stopPropagation()"></div>`;
    const menu = host.querySelector('.av4-mp');

    function redraw() {
      const pool = oauthPoolCache || { accounts: [], providers: {}, summary: { total_accounts: 0 } };
      const allAccts = pool.accounts || [];
      const basePool = readyOnly ? rawList.filter(isItemReady) : rawList;

      const provCounts = { all: basePool.length, antigravity: 0, 'openai-codex': 0, openrouter: 0, anthropic: 0, openai: 0, gemini: 0, local: 0, studio: 0 };
      const typeCounts = { all: basePool.length };
      const readyProvSet = new Set();
      basePool.forEach((m) => {
        const b = providerBucket(m);
        if (provCounts[b] !== undefined) provCounts[b]++;
        if (isItemReady(m)) readyProvSet.add(b);
        const t = String(m.type || 'text').toLowerCase();
        typeCounts[t] = (typeCounts[t] || 0) + 1;
      });

      const oauthPills = [
        ['all', `All (${provCounts.all})`],
        ['antigravity', `Antigravity (${provCounts.antigravity})`],
        ['openai-codex', `ChatGPT / Codex (${provCounts['openai-codex']})`],
        ['openrouter', `OpenRouter (${provCounts.openrouter})`],
        ['anthropic', `Claude (${provCounts.anthropic})`],
        ['openai', `OpenAI API (${provCounts.openai})`],
        ['gemini', `Gemini API (${provCounts.gemini})`],
        ['local', `Local (${provCounts.local})`],
        ['studio', `Media / Studio (${provCounts.studio})`],
      ].filter(([id]) => id === 'all' || provCounts[id] > 0);

      const typePills = [
        ['all', 'All Categories'],
        ['text', `Chat (${typeCounts.text || 0})`],
        ['code', `Code (${typeCounts.code || 0})`],
        ['image', `Image (${typeCounts.image || 0})`],
        ['video', `Video (${typeCounts.video || 0})`],
        ['audio', `Audio (${typeCounts.audio || 0})`],
        ['embedding', `Embed (${typeCounts.embedding || 0})`],
      ].filter(([id]) => id === 'all' || (typeCounts[id] || 0) > 0);

      // Matching OAuth accounts for current provider filter
      const relevantAccts = allAccts.filter((a) => {
        if (provFilter === 'antigravity' || provFilter === 'anthropic' || provFilter === 'openai-codex') {
          return a.provider === provFilter;
        }
        return provFilter === 'all';
      });

      const acctBarHtml = (viewMode === 'models' && relevantAccts.length > 0)
        ? `<div class="av4-acct-bar">
            <span class="av4-acct-bar-lbl">Account:</span>
            <button type="button" class="av4-pill${selectedOAuthAccount === 'auto' ? ' on' : ''}" data-acct="auto" data-acct-prov="">Auto Pool</button>
            ${relevantAccts.map((a) => `<button type="button" class="av4-pill${selectedOAuthAccount === a.id ? ' on' : ''}" data-acct="${esc(a.id)}" data-acct-prov="${esc(a.provider)}" title="${esc(a.email || a.detail)}"><span class="av4-dot ${esc(a.status)}"></span>${esc(a.badge)}: ${esc(a.email || a.label)}</button>`).join('')}
           </div>`
        : '';

      let bodyHtml = '';
      if (viewMode === 'oauth') {
        const provOrder = ['antigravity', 'openai-codex', 'anthropic'];
        bodyHtml = `<div class="av4-oauth-panel">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;opacity:.85">
            <span>Connected OAuth Pool · Strategy: <strong>${esc(pool.strategy || 'round_robin')}</strong></span>
            <button type="button" class="av4-mini-btn primary" data-open-oauth-settings="1">+ Add / Manage OAuth Accounts</button>
          </div>
          ${provOrder.map((pid) => {
            const p = (pool.providers && pool.providers[pid]) || { label: pid, accounts: [], total: 0, ready_count: 0 };
            const cards = (p.accounts || []).map((a) => `
              <div class="av4-oauth-card">
                <div class="av4-oauth-card-info">
                  <div class="name"><span class="av4-dot ${esc(a.status)}"></span>${esc(a.label)} <span class="av4-badge">${esc(a.auth_type)}</span></div>
                  <div class="meta">${esc(a.email || a.detail)}${a.total_uses ? ' · ' + a.total_uses + ' turns' : ''}</div>
                </div>
                <div class="av4-oauth-actions">
                  <button type="button" class="av4-mini-btn primary" data-use-acct="${esc(a.id)}" data-use-prov="${esc(pid)}">Pick model →</button>
                </div>
              </div>`).join('');
            return `<div class="av4-oauth-group">
              <div class="av4-oauth-group-head">
                <strong>${esc(p.label)} <span class="av4-badge">${p.ready_count || 0}/${p.total || 0} ready</span></strong>
                <button type="button" class="av4-mini-btn" data-filter-prov="${esc(pid)}">Models</button>
              </div>
              ${cards || '<div style="font-size:11px;opacity:.65">No accounts connected yet — click "+ Add / Manage OAuth Accounts".</div>'}
            </div>`;
          }).join('')}
        </div>`;
      } else {
        const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const filtered = basePool.filter((m) => {
          const b = providerBucket(m);
          if (provFilter !== 'all' && b !== provFilter) return false;
          const t = String(m.type || 'text').toLowerCase();
          if (typeFilter !== 'all' && t !== typeFilter) return false;
          if (words.length) {
            const hay = `${m.label || ''} ${m.id || ''} ${m.group || ''} ${m.provider || ''} ${m.provider_id || ''} ${m.sources || ''} ${t}`.toLowerCase();
            if (words.some((w) => !hay.includes(w))) return false;
          }
          return true;
        });

        const groups = new Map();
        filtered.forEach((m) => {
          const g = m.group || m.provider || 'Other';
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push(m);
        });

        const renderOpt = (val, lbl, sub, disabled, provKey, itemReady) => {
          const qualified = selectedOAuthAccount !== 'auto'
            ? applyAccountQualification(val, provKey, selectedOAuthAccount, selectedOAuthProvider)
            : val;
          const isOn = qualified === curVal || val === curVal;
          const dot = itemReady === undefined ? '' : `<span class="av4-dot ${itemReady ? 'ready' : 'parked'}" style="margin-right:4px"></span>`;
          return `<button type="button" role="option" class="aw-mm-item${isOn ? ' on' : ''}${disabled ? ' off' : ''}" data-v="${esc(qualified)}"${disabled ? ' disabled' : ''}>
            <span class="aw-mm-check">${isOn ? '✓' : ''}</span>
            <span class="aw-mm-name">${dot}${esc(lbl)}</span>
            ${sub ? `<span class="aw-mm-sub">${esc(sub)}</span>` : ''}
          </button>`;
        };

        const extrasHtml = (!words.length && provFilter === 'all' && typeFilter === 'all' && extras.length)
          ? `<div class="aw-mm-group">${extras.map((e) => renderOpt(e.id, e.label, e.sub || '', false, '', undefined)).join('')}</div>`
          : '';

        const listHtml = [...groups.entries()].map(([g, items]) => `
          <div class="aw-mm-group">
            <div class="aw-menu-label">${esc(g)} <span class="aw-mm-count">${items.length}</span></div>
            ${items.map((m) => {
              const rdy = isItemReady(m);
              const sub = m.disabled
                ? m.why
                : (!rdy
                  ? (m.reason || 'Needs setup in Settings → Providers')
                  : (m.sources ? m.sources : ''));
              return renderOpt(
                m.id,
                m.label || m.id,
                sub,
                !!m.disabled,
                providerBucket(m),
                rdy
              );
            }).join('')}
          </div>`).join('');

        bodyHtml = `<div class="av4-mp-list">${extrasHtml}${listHtml || '<div class="aw-menu-empty">No models match the active filters. Try switching to All Models.</div>'}</div>`;
      }

      const readyCount = rawList.filter(isItemReady).length;
      menu.innerHTML = `
        <div class="av4-mp-top">
          <input type="search" id="av4MpSearch" value="${esc(query)}" placeholder="Search ${basePool.length} ${readyOnly ? 'ready ' : ''}models…" autocomplete="off" spellcheck="false">
          <div class="av4-mp-tabs">
            <button type="button" class="av4-tab-btn${viewMode === 'models' && readyOnly ? ' on' : ''}" data-ready-mode="ready" title="Show only ready, authenticated models">Ready (${readyCount})</button>
            <button type="button" class="av4-tab-btn${viewMode === 'models' && !readyOnly ? ' on' : ''}" data-ready-mode="all" title="Show all models including ones needing setup">All (${rawList.length})</button>
            <button type="button" class="av4-tab-btn${viewMode === 'oauth' ? ' on' : ''}" data-view="oauth">Accounts (${allAccts.length})</button>
          </div>
        </div>
        ${viewMode === 'models' ? `<div class="av4-pills">${oauthPills.map(([id, lbl]) => `<button type="button" class="av4-pill${provFilter === id ? ' on' : ''}" data-prov="${esc(id)}">${id !== 'all' && readyProvSet.has(id) ? '<span class="av4-dot ready"></span>' : ''}${esc(lbl)}</button>`).join('')}</div>` : ''}
        ${viewMode === 'models' && typePills.length > 2 ? `<div class="av4-pills">${typePills.map(([id, lbl]) => `<button type="button" class="av4-pill type-pill${typeFilter === id ? ' on' : ''}" data-type="${esc(id)}">${esc(lbl)}</button>`).join('')}</div>` : ''}
        ${acctBarHtml}
        ${bodyHtml}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding-top:4px;border-top:1px solid rgba(255,255,255,.08)">
          ${picker.routing ? '<button type="button" class="av4-mini-btn" data-open-routing="1">Task Auto-Routing…</button>' : '<span></span>'}
          <button type="button" class="av4-mini-btn" data-open-oauth-settings="1">Manage OAuth Pool &amp; Brains…</button>
        </div>`;

      const inp = menu.querySelector('#av4MpSearch');
      if (inp) {
        inp.addEventListener('input', () => {
          query = inp.value;
          redraw();
          const nextInp = menu.querySelector('#av4MpSearch');
          if (nextInp) {
            nextInp.focus();
            nextInp.setSelectionRange(query.length, query.length);
          }
        });
      }
    }

    menu.addEventListener('click', (e) => {
      const readyBtn = e.target.closest('[data-ready-mode]');
      if (readyBtn) {
        viewMode = 'models';
        readyOnly = readyBtn.dataset.readyMode === 'ready';
        provFilter = 'all';
        redraw();
        return;
      }
      const viewBtn = e.target.closest('[data-view]');
      if (viewBtn) { viewMode = viewBtn.dataset.view; redraw(); return; }
      const provBtn = e.target.closest('[data-prov]');
      if (provBtn) { provFilter = provBtn.dataset.prov; redraw(); return; }
      const typeBtn = e.target.closest('[data-type]');
      if (typeBtn) { typeFilter = typeBtn.dataset.type; redraw(); return; }
      const acctBtn = e.target.closest('[data-acct]');
      if (acctBtn) {
        selectedOAuthAccount = acctBtn.dataset.acct;
        selectedOAuthProvider = acctBtn.dataset.acctProv || '';
        if (selectedOAuthProvider) provFilter = selectedOAuthProvider;
        redraw();
        return;
      }
      const useAcct = e.target.closest('[data-use-acct]');
      if (useAcct) {
        selectedOAuthAccount = useAcct.dataset.useAcct;
        selectedOAuthProvider = useAcct.dataset.useProv || '';
        provFilter = selectedOAuthProvider || 'all';
        viewMode = 'models';
        redraw();
        return;
      }
      const filtProv = e.target.closest('[data-filter-prov]');
      if (filtProv) {
        provFilter = filtProv.dataset.filterProv;
        viewMode = 'models';
        redraw();
        return;
      }
      if (e.target.closest('[data-open-routing]')) {
        closeMenus();
        if (window.AssimilisWorld && window.AssimilisWorld.openModelRouting) window.AssimilisWorld.openModelRouting();
        return;
      }
      if (e.target.closest('[data-open-oauth-settings]')) {
        closeMenus();
        if (window.AssimilisWorld && window.AssimilisWorld.openSettings) window.AssimilisWorld.openSettings('oauth');
        return;
      }
      const opt = e.target.closest('.aw-mm-item');
      if (opt && !opt.disabled) {
        closeMenus();
        picker.current = opt.dataset.v;
        registerModelPicker(key, picker);
        try { picker.onPick(opt.dataset.v); } catch (_) {}
      }
    });

    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeMenus(); anchor.focus(); }
    });

    redraw();
    loadOAuthPool(false).then(() => { if (document.body.contains(menu)) redraw(); });
    setTimeout(() => { const inp = menu.querySelector('#av4MpSearch'); if (inp) inp.focus(); }, 0);
  }

  // ── 2. Upgraded Tabbed Settings Menu + Live V4 Panels ────────────────────

  function renderOAuthPoolPane() {
    const pool = oauthPoolCache;
    if (!pool) return '<p class="o-muted">Loading Multi-OAuth Account Pool…</p>';
    const strat = pool.strategy || 'round_robin';
    const provOrder = ['antigravity', 'anthropic', 'openai-codex'];

    const flowBlocks = provOrder.map((pid) => {
      const f = activeOAuthFlows[pid];
      if (!f) return '';
      if (pid === 'antigravity') {
        return `<div class="av4-flow-box">
          <strong>Connect Antigravity OAuth Account</strong>
          <p style="margin:6px 0;white-space:pre-line">${esc(f.instructions || '')}</p>
          <div class="av4-row">
            <a class="aw-btn primary" href="${esc(f.verification_uri || '#')}" target="_blank" rel="noopener">1. Open Google Login ↗</a>
          </div>
          <form class="av4-row" onsubmit="event.preventDefault();AssimilisV4UI.completeAntigravityFlow('${esc(f.flow_id)}', this)">
            <input class="av4-input" name="code" style="flex:1;min-width:220px" placeholder="2. Paste redirect URL or code= value here…" required>
            <button type="submit" class="aw-btn primary">Complete Connection</button>
            <button type="button" class="aw-btn" onclick="AssimilisV4UI.clearFlow('antigravity')">Cancel</button>
          </form>
        </div>`;
      }
      if (pid === 'openai-codex') {
        return `<div class="av4-flow-box">
          <strong>Connect ChatGPT / Codex OAuth Account</strong>
          <p style="margin:6px 0;white-space:pre-line">${esc(f.instructions || '')}</p>
          <div class="av4-row">
            <a class="aw-btn primary" href="${esc(f.verification_uri || '#')}" target="_blank" rel="noopener">Open OpenAI Device Login ↗</a>
            <code style="font-size:15px;padding:4px 10px;border-radius:6px;background:rgba(0,0,0,.35)">${esc(f.user_code || '')}</code>
            <span class="av4-badge">${esc(f.status || 'pending')}…</span>
            <button type="button" class="aw-btn" onclick="AssimilisV4UI.clearFlow('openai-codex')">Cancel</button>
          </div>
        </div>`;
      }
      return `<div class="av4-flow-box">
        <strong>Connect Claude OAuth Account</strong>
        <p style="margin:6px 0;white-space:pre-line">${esc(f.instructions || '')}</p>
        <form class="av4-row" onsubmit="event.preventDefault();AssimilisV4UI.completeClaudeFlow('${esc(f.flow_id)}', this)">
          <input class="av4-input" name="token" type="password" style="flex:1;min-width:220px" placeholder="Paste Claude setup-token (sk-ant-oat01-…)">
          <input class="av4-input" name="email" style="width:180px" placeholder="Account email (optional)">
          <button type="submit" class="aw-btn primary">Save Claude OAuth</button>
          <button type="button" class="aw-btn" onclick="AssimilisV4UI.importLocalClaude('${esc(f.flow_id)}')">Import Local Claude Code</button>
          <button type="button" class="aw-btn" onclick="AssimilisV4UI.clearFlow('anthropic')">Cancel</button>
        </form>
      </div>`;
    }).join('');

    const cards = provOrder.map((pid) => {
      const p = (pool.providers && pool.providers[pid]) || { label: pid, description: '', accounts: [], total: 0, ready_count: 0 };
      const rows = (p.accounts || []).map((a) => `
        <div class="av4-oauth-card">
          <div class="av4-oauth-card-info">
            <div class="name">
              <span class="av4-dot ${esc(a.status)}"></span>
              ${esc(a.label)}
              <span class="av4-badge">${esc(a.auth_type)}</span>
              <span class="av4-badge">${esc(a.status)}</span>
            </div>
            <div class="meta">${esc(a.email || a.detail)} · id: <code>${esc(a.id)}</code> · uses: ${a.total_uses || 0}${a.active_requests ? ' · active: ' + a.active_requests : ''}</div>
          </div>
          <div class="av4-oauth-actions">
            <button type="button" class="av4-mini-btn" onclick="AssimilisV4UI.renameAccount('${esc(pid)}','${esc(a.id)}','${esc(a.label)}')">Rename</button>
            <button type="button" class="av4-mini-btn" onclick="AssimilisV4UI.manageAccount('${esc(pid)}','${esc(a.id)}','${a.parked ? 'unpark' : 'park'}')">${a.parked ? 'Resume' : 'Pause'}</button>
            ${a.status === 'rate_limited' ? `<button type="button" class="av4-mini-btn" onclick="AssimilisV4UI.manageAccount('${esc(pid)}','${esc(a.id)}','clear_cooldown')">Clear limit</button>` : ''}
            <button type="button" class="av4-mini-btn danger" onclick="AssimilisV4UI.manageAccount('${esc(pid)}','${esc(a.id)}','remove')">Remove</button>
          </div>
        </div>`).join('');

      return `<div class="av4-card">
        <h4>
          <span>${esc(p.label)} <span class="av4-badge">${p.ready_count || 0}/${p.total || 0} ready</span></span>
          <form class="av4-row" style="margin:0" onsubmit="event.preventDefault();AssimilisV4UI.startAddOAuth('${esc(pid)}', this)">
            <input class="av4-input" name="label" style="width:150px" placeholder="Label (e.g. Work #2)">
            <button type="submit" class="aw-btn primary">+ Connect Account</button>
          </form>
        </h4>
        <p class="o-muted" style="margin:0 0 8px">${esc(p.description || '')}</p>
        ${rows || '<p class="o-muted">No accounts connected yet. Click "+ Connect Account" above.</p>'}
      </div>`;
    }).join('');

    return `
      <div class="av4-card">
        <h4>
          <span>Multi-OAuth Pool · Simultaneous Brains</span>
          <div class="av4-row" style="margin:0">
            <label style="font-size:12px">Auto-Distribution:
              <select class="av4-select" onchange="AssimilisV4UI.setStrategy(this.value)">
                ${[['round_robin', 'Round Robin (spread across all accounts)'], ['least_used', 'Least Used / Lowest Load'], ['fill_first', 'Priority Order (fill #1 first)']].map(([v, l]) => `<option value="${v}"${v === strat ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </label>
            <button type="button" class="aw-btn" onclick="AssimilisV4UI.refreshAll()">Refresh</button>
          </div>
        </h4>
        <p class="o-muted" style="margin:0">Connect multiple Antigravity, Claude, and ChatGPT OAuth accounts at the same time. Each Assimilis agent can run on its own pinned OAuth account or auto-rotate across the pool.</p>
      </div>
      ${flowBlocks}
      ${cards}`;
  }

  function renderAgentBrainsEnhancer() {
    const pool = oauthPoolCache || { accounts: [] };
    const accts = pool.accounts || [];
    const assigns = pool.agent_assignments || {};
    const rows = document.querySelectorAll('#set-agent-models .aw-set-row');
    rows.forEach((row) => {
      if (row.querySelector('.av4-agent-acct-sel')) return;
      const sel = row.querySelector('select.aw-set-model');
      if (!sel) return;
      const m = (sel.getAttribute('onchange') || '').match(/setAgentModel\('([^']+)'/);
      if (!m) return;
      const aid = m[1];
      const curAcct = (assigns[aid] && assigns[aid].oauth_account) || 'auto';
      const acctSel = document.createElement('select');
      acctSel.className = 'av4-select av4-agent-acct-sel';
      acctSel.title = 'OAuth account for ' + aid;
      acctSel.innerHTML = `<option value="auto"${curAcct === 'auto' ? ' selected' : ''}>OAuth: Auto Pool</option>` +
        accts.map((a) => `<option value="${esc(a.id)}"${curAcct === a.id ? ' selected' : ''}>${esc(a.badge)}: ${esc(a.label)} (${esc(a.status)})</option>`).join('');
      acctSel.addEventListener('change', async () => {
        try {
          await apiFetch('/api/agents/models', {
            agent: aid,
            model: sel.value || ((assigns[aid] && assigns[aid].model) || ''),
            oauth_account: acctSel.value,
          });
          oauthPoolCache = null;
          await loadOAuthPool(true);
          notify(`Updated OAuth brain for ${aid}`);
        } catch (err) {
          notify('Could not save OAuth brain: ' + err.message);
        }
      });
      row.appendChild(acctSel);
    });
  }

  function renderAgentBusPane() {
    const bus = agentBusCache;
    if (!bus) return '<p class="o-muted">Loading Inter-Agent Messaging &amp; External Peers…</p>';
    const agents = bus.agents || [];
    const peers = bus.peers || [];
    const msgs = bus.messages || [];
    const destOpts = [
      ...agents.map((a) => `<option value="${esc(a.id)}">Agent · ${esc(a.label)}${a.multi_agent ? ' (Multi-Bot)' : ''}</option>`),
      ...peers.map((p) => `<option value="peer:${esc(p.id)}">External Assimilis · ${esc(p.name)} (${esc(p.url)})</option>`),
    ].join('');

    return `
      <div class="av4-card">
        <h4>
          <span>Send Text, Command or Media to Any Agent / External Assimilis</span>
          <button type="button" class="aw-btn primary" onclick="AssimilisV4UI.runRelayTest()">▶ Run Multi-Agent Relay Test (1 → N)</button>
        </h4>
        <form onsubmit="event.preventDefault();AssimilisV4UI.sendBusMessage(this)">
          <div class="av4-row">
            <select class="av4-select" name="to" style="flex:1;min-width:200px">${destOpts}</select>
            <select class="av4-select" name="kind">
              <option value="text">Normal Text</option>
              <option value="command">Command / Task</option>
              <option value="media">Media + Caption</option>
            </select>
            <label style="font-size:11.5px"><input type="checkbox" name="save_to_gdrive"> Also drop in Google Drive</label>
          </div>
          <textarea class="av4-textarea" name="text" placeholder="Text another agent or external Assimilis normally, or send a command telling it what to do…"></textarea>
          <div class="av4-row">
            <input class="av4-input" name="media_url" style="flex:1" placeholder="Optional media URL / local file path / Drive link">
            <button type="submit" class="aw-btn primary">Send Message</button>
          </div>
        </form>
        <div id="av4RelayResult" style="margin-top:8px"></div>
      </div>

      <div class="av4-card">
        <h4>
          <span>External Assimilis Peers (Desktop ↔ VPS ↔ Peer Nodes)</span>
          <button type="button" class="aw-btn" onclick="AssimilisV4UI.copyInboundInfo()">Copy This Node's Pairing Token</button>
        </h4>
        <p class="o-muted" style="margin:0 0 8px">Node: <strong>${esc(bus.node_id || 'assimilis')}</strong> · Inbound endpoint: <code>${esc(bus.inbound_endpoint || '/api/public/agent-bus/inbound')}</code> · Token: <code>${esc(bus.inbound_token_preview || '—')}</code></p>
        <form class="av4-row" onsubmit="event.preventDefault();AssimilisV4UI.addPeer(this)">
          <input class="av4-input" name="name" style="width:140px" placeholder="Peer name (MacBook)" required>
          <input class="av4-input" name="url" style="flex:1;min-width:190px" placeholder="https://peer-assimilis.example.com" required>
          <input class="av4-input" name="token" type="password" style="width:170px" placeholder="Peer inbound token" required>
          <button type="submit" class="aw-btn primary">Pair Peer</button>
        </form>
        ${peers.length ? peers.map((p) => `
          <div class="av4-oauth-card">
            <div class="av4-oauth-card-info">
              <div class="name"><span class="av4-dot ${p.last_ok === true ? 'ready' : (p.last_ok === false ? 'auth_error' : 'parked')}"></span>${esc(p.name)} <span class="av4-badge">peer:${esc(p.id)}</span></div>
              <div class="meta">${esc(p.url)} · default: ${esc(p.default_agent)} · token: ${esc(p.token_preview)}</div>
            </div>
            <div class="av4-oauth-actions">
              <button type="button" class="av4-mini-btn" onclick="AssimilisV4UI.pingPeer('${esc(p.id)}')">Ping</button>
              <button type="button" class="av4-mini-btn danger" onclick="AssimilisV4UI.removePeer('${esc(p.id)}')">Remove</button>
            </div>
          </div>`).join('') : '<p class="o-muted">No external Assimilis peers paired yet.</p>'}
      </div>

      <div class="av4-card">
        <h4><span>Recent Agent Messages (${msgs.length})</span><button type="button" class="aw-btn" onclick="AssimilisV4UI.refreshAll()">Refresh</button></h4>
        ${msgs.length ? msgs.slice(0, 15).map((m) => `
          <div class="av4-msg-item">
            <div class="av4-msg-meta">
              <span><strong>${esc(m.from_agent)}</strong> → <strong>${esc(m.to_label || m.to_agent)}</strong> · <span class="av4-badge">${esc(m.kind)}</span> <span class="av4-badge">${esc(m.status)}</span></span>
              <span>${esc(m.created_at || '')}</span>
            </div>
            <div style="white-space:pre-wrap">${esc(m.text || '')}</div>
            ${m.reply ? `<div class="av4-msg-reply"><strong>Reply:</strong> ${esc(m.reply)}</div>` : ''}
            ${m.error ? `<div class="av4-msg-reply" style="color:#fca5a5"><strong>Error:</strong> ${esc(m.error)}</div>` : ''}
          </div>`).join('') : '<p class="o-muted">No agent messages yet — send one above!</p>'}
      </div>`;
  }

  function renderGDrivePane() {
    const g = gdriveCache;
    if (!g) return '<p class="o-muted">Loading Google Drive Shared Memory…</p>';
    const files = g.files || [];
    return `
      <div class="av4-card">
        <h4>
          <span>Shared Memory via Google Drive Folder</span>
          <span class="av4-badge">${g.connected ? 'Connected · ' + esc(g.backend) : esc(g.backend || 'Unconfigured')}</span>
        </h4>
        <p class="o-muted" style="margin:0 0 8px">Point every Assimilis install (Desktop, VPS, laptop) to ONE shared Google Drive folder so they automatically share memory notes, handoffs, and media with zero custom sync servers.</p>
        <form onsubmit="event.preventDefault();AssimilisV4UI.saveGDrive(this)">
          <div class="av4-row">
            <input class="av4-input" name="folder" style="flex:1;min-width:240px" value="${esc(g.folder_url || g.folder_id || '')}" placeholder="Google Drive Folder URL or Folder ID">
            <input class="av4-input" name="node_name" style="width:150px" value="${esc(g.node_name || '')}" placeholder="This node name">
          </div>
          <div class="av4-row">
            <input class="av4-input" name="local_mount_path" style="flex:1;min-width:240px" value="${esc(g.local_mount_path || '')}" placeholder="Optional local Google Drive / rclone folder path (instant offline sync)">
            <label style="font-size:11.5px"><input type="checkbox" name="create_dir"> Create folder if missing</label>
          </div>
          <div class="av4-row">
            <label style="font-size:12px"><input type="checkbox" name="auto_sync_facts"${g.auto_sync_facts ? ' checked' : ''}> Auto-share memory facts &amp; handoffs</label>
            <button type="submit" class="aw-btn primary">Save Google Drive Folder</button>
            <button type="button" class="aw-btn" onclick="AssimilisV4UI.refreshAll()">Refresh</button>
          </div>
        </form>
        ${g.last_error ? `<p style="color:#fca5a5;font-size:12px;margin:6px 0 0">${esc(g.last_error)}</p>` : ''}
      </div>

      <div class="av4-card">
        <h4><span>Write Shared Memory Note to Drive</span></h4>
        <form onsubmit="event.preventDefault();AssimilisV4UI.writeGDriveNote(this)">
          <div class="av4-row">
            <input class="av4-input" name="title" style="flex:1" placeholder="Note title (e.g. project-brief)" required>
            <select class="av4-select" name="category">
              <option value="memory">memory/</option>
              <option value="handoffs">handoffs/</option>
              <option value="media">media/</option>
            </select>
          </div>
          <textarea class="av4-textarea" name="content" placeholder="Write shared knowledge every Assimilis install should see…" required></textarea>
          <div class="av4-row"><button type="submit" class="aw-btn primary">Save to Shared Drive Folder</button></div>
        </form>
      </div>

      <div class="av4-card">
        <h4><span>Shared Folder Files (${files.length})</span></h4>
        ${files.length ? files.slice(0, 20).map((f) => `
          <div class="av4-oauth-card">
            <div class="av4-oauth-card-info">
              <div class="name">${esc(f.name || f.id)}</div>
              <div class="meta">${esc(f.path || f.id)} · ${f.size || 0} bytes · ${esc(f.modified_at || '')}</div>
            </div>
            ${f.url ? `<a class="av4-mini-btn" href="${esc(f.url)}" target="_blank" rel="noopener">Open ↗</a>` : ''}
          </div>`).join('') : '<p class="o-muted">No files in the shared folder yet.</p>'}
      </div>`;
  }

  function enhanceSettingsModal(box, requestedSection) {
    injectStyles();
    if (!box) return;
    const origBody = box.querySelector('.aw-settings-body');
    if (!origBody || box.dataset.av4Enhanced === '1') {
      if (requestedSection) switchSettingsTab(mapSectionToTab(requestedSection));
      return;
    }

    if (requestedSection) {
      activeSettingsTab = mapSectionToTab(requestedSection);
    }

    const sections = [...origBody.querySelectorAll(':scope > section')];
    const buckets = {
      oauth: [],
      models: [],
      clis: [],
      messaging: [],
      gdrive: [],
      appearance: [],
      connections: [],
      usage: [],
    };

    sections.forEach((sec) => {
      const id = (sec.id || '').toLowerCase();
      const h3 = (sec.querySelector('h3') ? sec.querySelector('h3').textContent : '').toLowerCase();
      if (id === 'set-providers' || id === 'set-vault') buckets.oauth.push(sec);
      else if (id === 'set-agent-models' || id === 'set-local' || h3.startsWith('model') || h3.includes('backup model')) buckets.models.push(sec);
      else if (h3.startsWith('memory')) buckets.gdrive.push(sec);
      else if (id === 'set-fullauto' || id === 'set-usage' || h3.startsWith('password') || h3.startsWith('account')) buckets.usage.push(sec);
      else if (id === 'set-connections' || id === 'set-phones' || id === 'set-share' || h3.startsWith('devices') || h3.startsWith('this canvas')) buckets.connections.push(sec);
      else buckets.appearance.push(sec);
    });

    box.classList.add('av4-tabbed');
    box.dataset.av4Enhanced = '1';

    const tabs = [
      ['oauth', 'OAuth Pool & Keys'],
      ['models', 'Models & Agent Brains'],
      ['clis', 'Agent CLIs & Downloads'],
      ['messaging', 'Agent Messaging & Peers'],
      ['gdrive', 'Shared Memory (Drive)'],
      ['appearance', 'Appearance & Agent'],
      ['connections', 'Devices & Connections'],
      ['usage', 'Usage, Limits & Account'],
    ];

    const shell = document.createElement('div');
    shell.className = 'av4-set-shell';

    const nav = document.createElement('nav');
    nav.className = 'av4-set-nav';
    nav.innerHTML = `<input type="search" class="av4-set-search" id="av4SetSearch" value="${esc(settingsSearchQuery)}" placeholder="Search settings…" aria-label="Search settings">` +
      tabs.map(([id, lbl]) => `<button type="button" class="av4-nav-item${activeSettingsTab === id ? ' on' : ''}" data-tab="${id}"><span>${lbl}</span></button>`).join('');

    const content = document.createElement('div');
    content.className = 'av4-set-content';

    tabs.forEach(([id]) => {
      const pane = document.createElement('div');
      pane.className = `av4-set-pane${activeSettingsTab === id ? ' on' : ''}`;
      pane.id = `av4-pane-${id}`;
      if (id === 'oauth') {
        const host = document.createElement('div');
        host.id = 'av4OAuthPoolHost';
        host.innerHTML = renderOAuthPoolPane();
        pane.appendChild(host);
      } else if (id === 'clis') {
        const host = document.createElement('div');
        host.id = 'av4ClisHost';
        host.innerHTML = renderClisPane();
        pane.appendChild(host);
      } else if (id === 'messaging') {
        const host = document.createElement('div');
        host.id = 'av4AgentBusHost';
        host.innerHTML = renderAgentBusPane();
        pane.appendChild(host);
      } else if (id === 'gdrive') {
        const host = document.createElement('div');
        host.id = 'av4GDriveHost';
        host.innerHTML = renderGDrivePane();
        pane.appendChild(host);
      }
      buckets[id].forEach((sec) => pane.appendChild(sec));
      content.appendChild(pane);
    });

    shell.appendChild(nav);
    shell.appendChild(content);
    origBody.replaceWith(shell);

    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      switchSettingsTab(btn.dataset.tab);
    });

    const searchEl = nav.querySelector('#av4SetSearch');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        settingsSearchQuery = searchEl.value.trim().toLowerCase();
        applySettingsSearch(content, nav);
      });
    }

    // Hydrate live V4 data asynchronously
    Promise.all([loadOAuthPool(false), loadClis(false), loadAgentBus(false), loadGDrive(false)]).then(() => {
      refreshV4Hosts();
    });
  }

  function mapSectionToTab(sec) {
    const s = String(sec || '').toLowerCase();
    if (s === 'oauth' || s === 'providers' || s === 'vault') return 'oauth';
    if (s === 'models' || s === 'local' || s === 'agent-models') return 'models';
    if (s === 'clis' || s === 'cli' || s === 'downloads') return 'clis';
    if (s === 'messaging' || s === 'peers' || s === 'bus') return 'messaging';
    if (s === 'gdrive' || s === 'drive' || s === 'memory') return 'gdrive';
    if (s === 'usage' || s === 'fullauto') return 'usage';
    if (s === 'connections' || s === 'phones' || s === 'share' || s === 'devices') return 'connections';
    return 'appearance';
  }

  function switchSettingsTab(tabId) {
    activeSettingsTab = tabId || 'oauth';
    const box = document.getElementById('worldSettings');
    if (!box) return;
    box.querySelectorAll('.av4-nav-item').forEach((b) => b.classList.toggle('on', b.dataset.tab === activeSettingsTab));
    box.querySelectorAll('.av4-set-pane').forEach((p) => p.classList.toggle('on', p.id === `av4-pane-${activeSettingsTab}`));
    if (activeSettingsTab === 'models') renderAgentBrainsEnhancer();
  }

  function applySettingsSearch(content, nav) {
    if (!settingsSearchQuery) {
      content.querySelectorAll('.av4-set-pane').forEach((p) => p.classList.toggle('on', p.id === `av4-pane-${activeSettingsTab}`));
      content.querySelectorAll('section, .av4-card').forEach((el) => { el.style.display = ''; });
      return;
    }
    content.querySelectorAll('.av4-set-pane').forEach((p) => p.classList.add('on'));
    content.querySelectorAll('section, .av4-card').forEach((el) => {
      const txt = (el.textContent || '').toLowerCase();
      el.style.display = txt.includes(settingsSearchQuery) ? '' : 'none';
    });
  }

  function refreshV4Hosts() {
    const o = document.getElementById('av4OAuthPoolHost');
    if (o) o.innerHTML = renderOAuthPoolPane();
    const c = document.getElementById('av4ClisHost');
    if (c) c.innerHTML = renderClisPane();
    const b = document.getElementById('av4AgentBusHost');
    if (b) b.innerHTML = renderAgentBusPane();
    const g = document.getElementById('av4GDriveHost');
    if (g) g.innerHTML = renderGDrivePane();
    const navBtn = document.querySelector('.av4-nav-item[data-tab="clis"]');
    if (navBtn && clisCache && Array.isArray(clisCache.missing)) {
      const n = clisCache.missing.length;
      navBtn.innerHTML = n > 0
        ? `<span>Agent CLIs &amp; Downloads</span><span class="av4-badge" style="color:#fde047">${n} missing</span>`
        : '<span>Agent CLIs &amp; Downloads</span>';
    }
    renderAgentBrainsEnhancer();
  }

  // ── Action Handlers ──────────────────────────────────────────────────────
  async function startAddOAuth(provider, form) {
    const label = form && form.label ? form.label.value.trim() : '';
    try {
      const resp = await apiFetch('/api/oauth/pool/start', { provider, label });
      activeOAuthFlows[provider] = resp;
      refreshV4Hosts();
      if (provider === 'openai-codex' && resp.flow_id) {
        pollCodexFlow(resp.flow_id);
      }
    } catch (err) {
      notify('Could not start OAuth login: ' + err.message);
    }
  }

  async function pollCodexFlow(flowId) {
    const tick = async () => {
      if (!activeOAuthFlows['openai-codex'] || activeOAuthFlows['openai-codex'].flow_id !== flowId) return;
      try {
        const res = await apiFetch('/api/oauth/pool/poll?flow_id=' + encodeURIComponent(flowId));
        if (activeOAuthFlows['openai-codex']) activeOAuthFlows['openai-codex'].status = res.status;
        if (res.status === 'success') {
          delete activeOAuthFlows['openai-codex'];
          await loadOAuthPool(true);
          refreshV4Hosts();
          notify('ChatGPT / Codex OAuth account connected!');
          return;
        }
        if (res.status === 'error' || res.status === 'expired') {
          notify('Codex OAuth ' + (res.error || res.status));
          refreshV4Hosts();
          return;
        }
        setTimeout(tick, 4000);
      } catch (_) {}
    };
    setTimeout(tick, 4000);
  }

  async function completeAntigravityFlow(flowId, form) {
    const code = form && form.code ? form.code.value.trim() : '';
    if (!code) return;
    try {
      await apiFetch('/api/oauth/pool/exchange', { flow_id: flowId, provider: 'antigravity', code });
      delete activeOAuthFlows.antigravity;
      await loadOAuthPool(true);
      refreshV4Hosts();
      notify('Antigravity OAuth account added to pool!');
    } catch (err) {
      notify('Antigravity exchange failed: ' + err.message);
    }
  }

  async function completeClaudeFlow(flowId, form) {
    const token = form && form.token ? form.token.value.trim() : '';
    const email = form && form.email ? form.email.value.trim() : '';
    if (!token) { notify('Paste a Claude OAuth token first'); return; }
    try {
      await apiFetch('/api/oauth/pool/exchange', { flow_id: flowId, provider: 'anthropic', token, email });
      delete activeOAuthFlows.anthropic;
      await loadOAuthPool(true);
      refreshV4Hosts();
      notify('Claude OAuth account added to pool!');
    } catch (err) {
      notify('Claude OAuth save failed: ' + err.message);
    }
  }

  async function importLocalClaude(flowId) {
    try {
      await apiFetch('/api/oauth/pool/exchange', { flow_id: flowId, provider: 'anthropic', import_local: true });
      delete activeOAuthFlows.anthropic;
      await loadOAuthPool(true);
      refreshV4Hosts();
      notify('Imported local Claude Code OAuth credentials!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function manageAccount(provider, accountId, op) {
    if (op === 'remove' && !confirm('Remove this account from the OAuth pool?')) return;
    try {
      const res = await apiFetch('/api/oauth/pool/manage', { provider, account_id: accountId, op });
      oauthPoolCache = res.pool || await loadOAuthPool(true);
      refreshV4Hosts();
      notify('Account updated');
    } catch (err) {
      notify(err.message);
    }
  }

  async function renameAccount(provider, accountId, currentLabel) {
    const next = prompt('New label for this OAuth account:', currentLabel || '');
    if (!next || !next.trim()) return;
    try {
      const res = await apiFetch('/api/oauth/pool/manage', { provider, account_id: accountId, op: 'rename', label: next.trim() });
      oauthPoolCache = res.pool || await loadOAuthPool(true);
      refreshV4Hosts();
    } catch (err) {
      notify(err.message);
    }
  }

  async function setStrategy(strategy) {
    try {
      const res = await apiFetch('/api/oauth/pool/manage', { op: 'set_strategy', strategy });
      oauthPoolCache = res.pool || await loadOAuthPool(true);
      refreshV4Hosts();
      notify('OAuth distribution strategy updated');
    } catch (err) {
      notify(err.message);
    }
  }

  async function sendBusMessage(form) {
    const to = form.to.value;
    const kind = form.kind.value;
    const text = form.text.value.trim();
    const mediaUrl = form.media_url.value.trim();
    const saveToDrive = !!(form.save_to_gdrive && form.save_to_gdrive.checked);
    if (!text && !mediaUrl) { notify('Enter a message or media link'); return; }
    notify('Sending to ' + to + '…');
    try {
      await apiFetch('/api/agent-bus/send', {
        to,
        kind,
        text,
        media: mediaUrl ? [{ name: mediaUrl.split('/').pop() || 'attachment', url: mediaUrl, mime: 'application/octet-stream' }] : [],
        auto_reply: true,
        save_to_gdrive: saveToDrive,
      });
      form.text.value = '';
      form.media_url.value = '';
      await loadAgentBus(true);
      refreshV4Hosts();
      notify('Message delivered!');
    } catch (err) {
      notify('Send failed: ' + err.message);
    }
  }

  async function addPeer(form) {
    try {
      await apiFetch('/api/agent-bus/peers', {
        op: 'add',
        name: form.name.value.trim(),
        url: form.url.value.trim(),
        token: form.token.value.trim(),
      });
      form.reset();
      await loadAgentBus(true);
      refreshV4Hosts();
      notify('External Assimilis peer paired!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function pingPeer(id) {
    try {
      const res = await apiFetch('/api/agent-bus/peers', { op: 'ping', id });
      await loadAgentBus(true);
      refreshV4Hosts();
      notify(res.ok ? `Peer ${id} is online!` : `Peer ${id} unreachable`);
    } catch (err) {
      notify(err.message);
    }
  }

  async function removePeer(id) {
    if (!confirm(`Unpair external peer ${id}?`)) return;
    try {
      await apiFetch('/api/agent-bus/peers', { op: 'remove', id });
      await loadAgentBus(true);
      refreshV4Hosts();
      notify('Peer removed');
    } catch (err) {
      notify(err.message);
    }
  }

  async function copyInboundInfo() {
    try {
      const data = await apiFetch('/api/agent-bus/token');
      const clip = `${window.location.origin} | token: ${data.inbound_token}`;
      if (navigator.clipboard) await navigator.clipboard.writeText(clip);
      notify('Copied pairing URL + token to clipboard');
    } catch (err) {
      notify(err.message);
    }
  }

  async function runRelayTest() {
    const outEl = document.getElementById('av4RelayResult');
    if (outEl) outEl.innerHTML = '<p class="o-muted">Running live Multi-Agent Relay Test (1 → N) across all real agents…</p>';
    try {
      const res = await apiFetch('/api/agents/delegation/relay', { manager: 'hermes' });
      if (outEl) {
        outEl.innerHTML = `<div class="av4-flow-box">
          <strong>Relay ${esc(res.relay_id)} · ${res.passed_hops}/${res.total_hops} verified (${Math.round((res.elapsed_ms || 0) / 1000)}s)</strong>
          <pre style="white-space:pre-wrap;font-size:11px;margin:6px 0 0;max-height:240px;overflow:auto">${esc(res.manager_report || res.audit_digest || '')}</pre>
        </div>`;
      }
      await loadAgentBus(true);
    } catch (err) {
      if (outEl) outEl.innerHTML = `<p style="color:#fca5a5">${esc(err.message)}</p>`;
    }
  }

  async function saveGDrive(form) {
    try {
      gdriveCache = await apiFetch('/api/memory/gdrive', {
        op: 'configure',
        folder: form.folder.value.trim(),
        node_name: form.node_name.value.trim(),
        local_mount_path: form.local_mount_path.value.trim(),
        create_dir: !!(form.create_dir && form.create_dir.checked),
        auto_sync_facts: !!(form.auto_sync_facts && form.auto_sync_facts.checked),
      });
      refreshV4Hosts();
      notify('Google Drive Shared Memory saved!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function writeGDriveNote(form) {
    try {
      await apiFetch('/api/memory/gdrive', {
        op: 'write',
        title: form.title.value.trim(),
        category: form.category.value,
        content: form.content.value,
      });
      form.reset();
      await loadGDrive(true);
      refreshV4Hosts();
      notify('Shared memory note saved to Google Drive folder!');
    } catch (err) {
      notify(err.message);
    }
  }

  async function installCli(cliId, btn) {
    const logEl = document.getElementById('av4CliInstallLog');
    if (btn) { btn.disabled = true; btn.textContent = 'Installing…'; }
    if (logEl) logEl.innerHTML = `<p class="o-muted">Installing ${esc(cliId)}… this may take 30–60s.</p>`;
    try {
      const res = await apiFetch('/api/clis/install', { cli: cliId });
      await loadClis(true);
      refreshV4Hosts();
      const nextLog = document.getElementById('av4CliInstallLog');
      if (nextLog) {
        nextLog.innerHTML = `<div class="av4-flow-box"><strong>${res.ok ? 'Installed!' : 'Finished with notice'}</strong><pre style="white-space:pre-wrap;font-size:11px;margin:4px 0 0;max-height:160px;overflow:auto">${esc(res.output || res.message || res.error || '')}</pre></div>`;
      }
      notify(res.ok ? `${cliId} is ready!` : (res.error || 'Check install log'));
    } catch (err) {
      if (logEl) logEl.innerHTML = `<p style="color:#fca5a5">${esc(err.message)}</p>`;
      notify(err.message);
    } finally {
      if (btn) { btn.disabled = false; }
    }
  }

  async function refreshClis() {
    await loadClis(true);
    refreshV4Hosts();
  }

  async function refreshAll() {
    await Promise.all([loadOAuthPool(true), loadClis(true), loadAgentBus(true), loadGDrive(true)]);
    refreshV4Hosts();
  }

  window.AssimilisV4UI = {
    version: VERSION,
    renderModelPickerMenu,
    enhanceSettingsModal,
    switchSettingsTab,
    startAddOAuth,
    completeAntigravityFlow,
    completeClaudeFlow,
    importLocalClaude,
    clearFlow(pid) { delete activeOAuthFlows[pid]; refreshV4Hosts(); },
    manageAccount,
    renameAccount,
    setStrategy,
    sendBusMessage,
    addPeer,
    pingPeer,
    removePeer,
    copyInboundInfo,
    runRelayTest,
    saveGDrive,
    writeGDriveNote,
    installCli,
    refreshClis,
    refreshAll,
  };
})();
