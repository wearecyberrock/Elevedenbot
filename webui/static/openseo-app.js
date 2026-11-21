/* OpenSEO standalone full-window GUI for Assimilis (/openseo).
 * Renders OpenSEO's exact Shell, PageHeader, Tabs, Overview gauges/BarLists/Meters/TrendStrips,
 * All 117 Issues accordion, Pages & Links tables, Local Fix Brief / CSV exports, Page Analyser,
 * Lighthouse, AI Visibility with Lobe AI icons, and 17 SEO Tools catalog — using OpenSEO's exact
 * stylesheet (vendor/openseo/openseo.css) and lib helpers (vendor/openseo/openseo.js).
 * Routed to /api/world/seo & Hermes (/api/session/new, /api/chat/start) with bi-directional live
 * sync to the canvas object via window.opener/parent, localStorage, and BroadcastChannel.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'assimilis_world_state_v0_10';
  const ACTIVE_CANVAS_ID_KEY = 'assimilis_active_canvas_id';
  const CANVAS_STORAGE_PREFIX = 'assimilis_world_canvas_state_';
  const STANDALONE_KEY = 'assimilis_openseo_standalone_v1';
  const THEME_KEY = 'openseo-theme';

  const OSEO = root.OpenSEO || {};
  const esc = OSEO.escHtml || ((s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'));
  const icon = OSEO.iconSvg || (() => '');
  const scoreGaugeHtml = OSEO.scoreGaugeHtml || (() => '');
  const trendStripHtml = OSEO.trendStripHtml || (() => '');
  const msLabel = OSEO.msLabel || ((v) => (v == null ? '—' : `${Math.round(v)} ms`));

  const params = new URLSearchParams(location.search);
  const OBJ_ID = params.get('obj') || '';
  const EMBED = params.get('embed') === '1';
  const IN_SHELL = (function () { try { return window.self !== window.top; } catch (_) { return true; } })();

  const state = {
    view: 'audit',       // 'audit' | 'page' | 'speed' | 'visibility' | 'tools'
    auditTab: 'overview', // 'overview' | 'issues' | 'pages' | 'links' | 'exports' | 'history'
    url: '',
    maxPages: 30,
    strategy: 'mobile',
    brand: '',
    rivals: '',
    prompts: '',
    runId: '',
    runs: [],
    busy: false,
    progress: '',
    error: '',
    infoMsg: '',
    issueFilterMode: 'actual', // 'actual' | 'all'
    issueSeverity: 'all',      // 'all' | 'critical' | 'warning' | 'info'
    issueSearch: '',
    openIssueKey: '',
    overviewIssueView: 'top',  // 'top' | 'new'
    pageSearch: '',
    pageStatusFilter: 'all',
    pageSort: 'issues',
    openPageUrl: '',
    mobileNavOpen: false,
    theme: 'light',
  };

  let chan = null;
  if (typeof BroadcastChannel === 'function') {
    try { chan = new BroadcastChannel('assimilis-openseo'); } catch (_) {}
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

  async function hermesApi(path, body, opts) {
    const cleanPath = String(path || '').replace(/^\/+/, '');
    const method = (opts && opts.method) || (body === undefined ? 'GET' : 'POST');
    let csrf = (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || readCookieCsrf() || '';
    const doFetch = async (tok) => {
      const headers = { 'Content-Type': 'application/json' };
      if (tok) headers['X-Hermes-CSRF-Token'] = tok;
      return fetch(apiPrefix() + cleanPath, {
        method,
        credentials: 'include',
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    };
    let res = await doFetch(csrf);
    if (res.status === 403 && !readCookieCsrf()) {
      csrf = await refreshCsrfToken();
      if (csrf) res = await doFetch(csrf);
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch (_) { json = null; }
    if (!res.ok) {
      const msg = (json && (json.error || json.detail || json.message)) || text || ('HTTP ' + res.status);
      throw new Error(msg);
    }
    return json || {};
  }

  function getHostBridge() {
    for (const win of [window.parent, window.opener]) {
      try {
        if (win && win !== window && win.AssimilisWorld && typeof win.AssimilisWorld.getSeoState === 'function') {
          return win.AssimilisWorld;
        }
      } catch (_) {}
    }
    return null;
  }

  function readStorageObj() {
    try {
      const cid = localStorage.getItem(ACTIVE_CANVAS_ID_KEY);
      const keys = cid ? [CANVAS_STORAGE_PREFIX + cid, STORAGE_KEY] : [STORAGE_KEY];
      for (const k of keys) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const objs = Array.isArray(parsed && parsed.objects) ? parsed.objects : [];
        const match = OBJ_ID
          ? objs.find((o) => o && o.id === OBJ_ID)
          : objs.find((o) => o && o.type === 'plugin' && o.pluginId === 'open-seo');
        if (match) return match;
      }
    } catch (_) {}
    try {
      const raw = localStorage.getItem(STANDALONE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  function persistLocalStandalone() {
    try {
      localStorage.setItem(STANDALONE_KEY, JSON.stringify({
        seoKind: state.view === 'tools' ? 'audit' : state.view,
        seoTab: state.auditTab,
        seoUrl: state.url,
        seoPages: state.maxPages,
        seoStrategy: state.strategy,
        seoBrand: state.brand,
        seoRivals: state.rivals,
        seoPrompts: state.prompts,
        seoRunId: state.runId,
      }));
    } catch (_) {}
  }

  function applyPatch(p) {
    if (!p || typeof p !== 'object') return;
    if (p.seoKind && ['audit', 'page', 'speed', 'visibility', 'tools'].includes(p.seoKind)) state.view = p.seoKind;
    if (p.seoTab && ['overview', 'issues', 'pages', 'links', 'exports', 'history'].includes(p.seoTab)) state.auditTab = p.seoTab;
    if (p.seoUrl !== undefined) state.url = String(p.seoUrl || '');
    if (p.seoPages !== undefined) state.maxPages = Number(p.seoPages) || 30;
    if (p.seoStrategy && ['mobile', 'desktop'].includes(p.seoStrategy)) state.strategy = p.seoStrategy;
    if (p.seoBrand !== undefined) state.brand = String(p.seoBrand || '');
    if (p.seoRivals !== undefined) state.rivals = String(p.seoRivals || '');
    if (p.seoPrompts !== undefined) state.prompts = String(p.seoPrompts || '');
    if (p.seoRunId !== undefined) state.runId = String(p.seoRunId || '');
    if (p.seoError !== undefined) state.error = String(p.seoError || '');
  }

  function loadInitialState() {
    try {
      state.theme = (localStorage.getItem('hermes-theme') || localStorage.getItem(THEME_KEY) || 'dark').toLowerCase();
    } catch (_) {}
    const bridge = getHostBridge();
    if (bridge && OBJ_ID) {
      try {
        const remote = bridge.getSeoState(OBJ_ID);
        if (remote) applyPatch(remote);
      } catch (_) {}
    } else {
      const local = readStorageObj();
      if (local) applyPatch(local);
    }
    const qView = params.get('view');
    if (qView && ['audit', 'page', 'speed', 'visibility', 'tools'].includes(qView)) state.view = qView;
    const qUrl = params.get('url');
    if (qUrl) state.url = qUrl;
  }

  function syncBackToCanvas(extra) {
    persistLocalStandalone();
    const patch = Object.assign({
      seoKind: state.view === 'tools' ? 'audit' : state.view,
      seoTab: state.auditTab,
      seoUrl: state.url,
      seoPages: state.maxPages,
      seoStrategy: state.strategy,
      seoBrand: state.brand,
      seoRivals: state.rivals,
      seoPrompts: state.prompts,
      seoRunId: state.runId,
      seoError: state.error,
    }, extra && extra.patch ? extra.patch : {});

    const bridge = getHostBridge();
    if (bridge && OBJ_ID) {
      try { bridge.seoApplySync(OBJ_ID, patch, extra && extra.run ? extra.run : null); } catch (_) {}
    }
    if (chan) {
      try {
        chan.postMessage({
          type: 'seo-sync',
          source: 'standalone',
          objId: OBJ_ID,
          patch,
          run: extra && extra.run ? extra.run : null,
          forgetId: extra && extra.forgetId ? extra.forgetId : '',
        });
      } catch (_) {}
    }
  }

  if (chan) {
    chan.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || msg.type !== 'seo-sync' || msg.source === 'standalone') return;
      if (OBJ_ID && msg.objId && msg.objId !== OBJ_ID) return;
      if (msg.run) {
        state.runs = [msg.run].concat(state.runs.filter((r) => r.id !== msg.run.id));
      }
      if (msg.forgetId) {
        state.runs = state.runs.filter((r) => r.id !== msg.forgetId);
      }
      if (msg.patch) applyPatch(msg.patch);
      render();
    };
  }

  function activeRun(kind) {
    const k = kind || (state.view === 'tools' ? 'audit' : state.view);
    return state.runs.find((r) => r.id === state.runId && r.kind === k) || state.runs.find((r) => r.kind === k) || null;
  }

  function setTheme(next, fromShell) {
    state.theme = next;
    const eff = next === 'system'
      ? (window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')
      : (next === 'light' ? 'light' : 'dark');
    try { localStorage.setItem(THEME_KEY, next); localStorage.setItem('hermes-theme', eff); } catch (_) {}
    document.documentElement.dataset.theme = eff;
    if (!fromShell && IN_SHELL) {
      try { window.parent.postMessage({ assimilisShell: 'theme', theme: eff }, window.location.origin); } catch (_) {}
    }
    render();
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.assimilisShell === 'theme' && (e.data.theme === 'dark' || e.data.theme === 'light')) {
      setTheme(e.data.theme, true);
    }
  });

  async function loadHistory(force) {
    if (!force && state.runs.length) return;
    try {
      const res = await hermesApi('/api/world/seo', { op: 'history' });
      state.runs = Array.isArray(res && res.runs) ? res.runs : [];
      if (!state.url && state.runs[0] && state.runs[0].url) state.url = state.runs[0].url;
      render();
    } catch (_) {}
  }

  function safeLink(u, cls) {
    const s = String(u || '');
    const safe = OSEO.safeHref ? OSEO.safeHref(s) : (/^https?:\/\//i.test(s) ? s : undefined);
    return safe
      ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer" class="oseo-link ${cls || ''}">${esc(s)}</a>`
      : `<span class="${cls || ''}">${esc(s)}</span>`;
  }

  function severityIconHtml(sev, withLabel) {
    const tone = sev === 'critical' || sev === 'error' || sev === 'high'
      ? 'critical'
      : sev === 'warning' || sev === 'medium'
        ? 'warning'
        : 'info';
    const cls = tone === 'critical' ? 'oseo-neg' : tone === 'warning' ? 'oseo-warn' : 'oseo-muted';
    const lbl = (OSEO.SEVERITY_LABEL && OSEO.SEVERITY_LABEL[tone]) || (tone === 'critical' ? 'Error' : tone === 'warning' ? 'Warning' : 'Notice');
    return `<span class="${cls}" style="display:inline-flex;align-items:center;gap:5px">${icon(tone, 'oseo-ic oseo-ic--sm')}${withLabel ? `<span class="oseo-mono" style="font-size:11px;text-transform:uppercase">${esc(lbl)}</span>` : ''}</span>`;
  }

  function severityBadge(sev) {
    const tone = sev === 'critical' || sev === 'error' || sev === 'high' ? 'neg' : sev === 'warning' || sev === 'medium' ? 'warn' : 'neutral';
    const lbl = (OSEO.SEVERITY_LABEL && OSEO.SEVERITY_LABEL[sev]) || sev;
    return `<span class="oseo-badge oseo-badge--${tone}">${esc(lbl)}</span>`;
  }

  function barListHtml(items, caption, explicitTotal) {
    const max = Math.max(1, ...items.map((i) => Number(i.value || 0)));
    const sum = explicitTotal != null ? explicitTotal : items.reduce((a, i) => a + Number(i.value || 0), 0);
    return `<ul class="oseo-barlist" aria-label="${esc(caption)}">${items.map((item) => {
      const val = Number(item.value || 0);
      const share = sum > 0 ? Math.round((100 * val) / sum) : 0;
      const w = val > 0 ? Math.max(2, (100 * val) / max) : 0;
      return `<li class="oseo-bar-row" title="${esc(`${val} (${share}%)`)}">
        <span class="oseo-bar-lbl">${esc(item.label)}</span>
        <span class="oseo-bar-track"><span class="oseo-bar-fill" style="width:${w.toFixed(1)}%"></span></span>
        <span class="oseo-bar-num tabular">${esc(val.toLocaleString())} <span class="oseo-faint">${share}%</span></span>
      </li>`;
    }).join('')}</ul>`;
  }

  function meterHtml(value, total, label, tone) {
    const share = total > 0 ? (100 * value) / total : 0;
    const w = value > 0 ? Math.max(1, share) : 0;
    return `<div>
      <div class="oseo-meter-track" role="img" aria-label="${esc(`${label}: ${value} of ${total}`)}">
        <div class="oseo-meter-fill${tone === 'accent' ? ' oseo-meter-fill--accent' : ''}" style="width:${w.toFixed(1)}%"></div>
      </div>
      <p class="oseo-meter-meta tabular">
        <span>${esc(label)}: <strong style="color:var(--color-ink)">${esc(value.toLocaleString())}</strong> (${Math.round(share)}%)</span>
        <span>of ${esc(total.toLocaleString())}</span>
      </p>
    </div>`;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  function buildAuditGroups(run) {
    const cat = OSEO.ISSUE_CATALOG || {};
    const cats = OSEO.ISSUE_CATEGORY || {};
    const foundMap = new Map();
    for (const f of (run.findings || [])) {
      const sev = f.level === 'error' ? 'critical' : f.level === 'warning' ? 'warning' : 'info';
      foundMap.set(f.id, {
        type: f.id,
        key: f.id,
        severity: sev,
        urls: Number(f.count || 0),
        title: f.label || (cat[f.id] && cat[f.id].title) || f.id,
        description: f.about || (cat[f.id] && cat[f.id].description) || '',
        howToFix: f.fix || (cat[f.id] && cat[f.id].howToFix) || '',
        category: f.category || cats[f.id] || 'Technical',
        pages: f.pages || [],
        details: f.details || [],
      });
    }
    const all = [...foundMap.values()];
    if (state.issueFilterMode === 'all') {
      for (const [id, def] of Object.entries(cat)) {
        if (foundMap.has(id)) continue;
        all.push({
          type: id,
          key: id,
          severity: def.severity || 'info',
          urls: 0,
          title: def.title || id,
          description: def.description || '',
          howToFix: def.howToFix || '',
          category: cats[id] || 'Technical',
          pages: [],
          details: [],
        });
      }
    }
    return all;
  }

  function renderAuditOverview(run) {
    const sum = run.summary || {};
    const ai = run.ai || null;
    const groups = buildAuditGroups(run);
    const sevRank = { critical: 0, warning: 1, info: 2 };
    const sortedTop = [...groups].filter((g) => g.urls > 0).sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.urls - a.urls).slice(0, 12);

    const audited = (sum.urlsWithErrors != null && sum.urlsWithoutErrors != null)
      ? sum.urlsWithErrors + sum.urlsWithoutErrors
      : (run.pages || 0);
    const urlsWithErrors = sum.urlsWithErrors != null ? sum.urlsWithErrors : Math.min(audited, run.errors > 0 ? Math.max(1, Math.round(audited * (1 - (run.health || 0) / 100))) : 0);

    const ttfb = sum.ttfbBuckets || null;
    const statuses = sum.statusClasses || null;
    const contentTypes = sum.contentTypes || null;
    const linkStatus = sum.linkStatus || null;
    const byDepth = sum.statusByDepth || null;

    const historyRuns = state.runs.filter((r) => r.kind === 'audit' && r.url === run.url).slice(0, 12).reverse();
    const blockedText = ai && (ai.blocked_bots || []).length
      ? `robots.txt blocks ${ai.blocked_bots.join(', ')}.`
      : 'robots.txt lets every AI crawler in.';

    return `<div class="oseo-stack">
      <div class="oseo-grid-3">
        <section class="oseo-panel">
          <div class="oseo-panel-head"><h3 class="oseo-panel-title">Health score</h3></div>
          <div class="oseo-gauge-row">
            ${scoreGaugeHtml('Health', run.health, 80, 50, 96)}
            <div style="min-width:0;flex:1;font-size:13px" class="oseo-muted">
              <p>The share of crawled URLs without an error.</p>
              <p style="margin-top:6px">${esc(String(run.pages || 0))} pages crawled in ${esc(String(Math.round((run.ms || 0) / 1000)))} s.</p>
            </div>
          </div>
          ${historyRuns.length > 1 ? `<div style="margin-top:12px"><p class="oseo-muted" style="font-size:11px;margin-bottom:4px">Trend across ${historyRuns.length} audits</p>${trendStripHtml(historyRuns.map((x) => Number(x.health || 0)), 'Health score')}</div>` : '<p class="oseo-muted" style="font-size:12px;margin-top:10px">The trend appears after the next audit.</p>'}
        </section>

        <section class="oseo-panel">
          <div class="oseo-panel-head"><h3 class="oseo-panel-title">AI discoverability</h3>${icon('bot', 'oseo-ic oseo-muted')}</div>
          ${ai ? `
            <div class="oseo-gauge-row">
              ${scoreGaugeHtml('AI score', ai.score, 80, 50, 96)}
              <dl style="display:grid;grid-template-columns:1fr auto;gap:4px 12px;flex:1;font-size:13px">
                <dt class="oseo-muted">Bot access</dt><dd class="oseo-mono tabular" style="text-align:right">${esc(String(ai.botAccess ?? '—'))}</dd>
                <dt class="oseo-muted">Readable without JS</dt><dd class="oseo-mono tabular" style="text-align:right">${esc(String(ai.readability ?? '—'))}</dd>
                <dt class="oseo-muted">Fast enough for AI bots</dt><dd class="oseo-mono tabular" style="text-align:right">${esc(String(ai.speed ?? '—'))}</dd>
                <dt class="oseo-muted">llms.txt</dt><dd class="${ai.llmsTxt ? 'oseo-pos' : 'oseo-muted'}" style="text-align:right">${ai.llmsTxt ? 'Found' : 'Missing'}</dd>
              </dl>
            </div>
            <p class="oseo-muted" style="font-size:12px;margin-top:10px">${esc(blockedText)}</p>
          ` : `<p class="oseo-muted" style="font-size:13px">No indexable page was crawled, so there is nothing to score.</p>`}
        </section>

        <section class="oseo-panel">
          <div class="oseo-panel-head"><h3 class="oseo-panel-title">Issues distribution</h3></div>
          <div style="display:flex;flex-direction:column;gap:12px">
            <ul style="display:flex;flex-direction:column;gap:6px;font-size:13px">
              <li style="display:flex;justify-content:space-between">${severityIconHtml('critical', true)}<strong class="oseo-mono tabular">${esc(String(run.errors || 0))}</strong></li>
              <li style="display:flex;justify-content:space-between">${severityIconHtml('warning', true)}<strong class="oseo-mono tabular">${esc(String(run.warnings || 0))}</strong></li>
              <li style="display:flex;justify-content:space-between">${severityIconHtml('info', true)}<strong class="oseo-mono tabular">${esc(String(run.notices || 0))}</strong></li>
            </ul>
            ${meterHtml(urlsWithErrors, Math.max(1, audited), 'URLs with errors', 'neg')}
          </div>
        </section>
      </div>

      <section class="oseo-card">
        <div class="oseo-card-head">
          <div style="display:flex;align-items:center;gap:10px">
            <strong class="oseo-card-title">Top issues</strong>
            <span class="oseo-badge">${esc(String(groups.filter((g) => g.urls > 0).length))} found</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px">
            <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-brief">${icon('sparkles', 'oseo-ic oseo-ic--sm')} AI fix brief</button>
            <button type="button" class="oseo-btn oseo-btn--sm oseo-btn--primary" data-act="send-hermes">${icon('bot', 'oseo-ic oseo-ic--sm')} Send brief to Hermes</button>
            <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-issues">${icon('download', 'oseo-ic oseo-ic--sm')} Export issues CSV</button>
          </div>
        </div>
        ${sortedTop.length === 0
          ? `<p class="oseo-muted" style="padding:20px;text-align:center">No issues reported in this audit.</p>`
          : `<div class="oseo-table-wrap"><table class="oseo-table">
              <thead><tr><th>Issue</th><th>Category</th><th style="text-align:right">URLs</th></tr></thead>
              <tbody>${sortedTop.map((g) => `<tr>
                <td><button type="button" class="oseo-btn--ghost" style="border:0;background:transparent;padding:0;display:inline-flex;align-items:center;gap:8px;font-weight:500;text-align:left" data-act="open-issue" data-key="${esc(g.key)}">${severityIconHtml(g.severity, false)}<span>${esc(g.title)}</span></button></td>
                <td><span class="oseo-badge">${esc(g.category)}</span></td>
                <td class="oseo-mono tabular" style="text-align:right">${esc(String(g.urls))}</td>
              </tr>`).join('')}</tbody>
            </table></div>`}
      </section>

      <div class="oseo-grid-3">
        ${ttfb ? `<section class="oseo-panel"><div class="oseo-panel-head"><h3 class="oseo-panel-title">Time to first byte</h3>${sum.avgResponseTimeMs != null ? `<span class="oseo-mono oseo-muted" style="font-size:12px">avg ${esc(msLabel(sum.avgResponseTimeMs))}</span>` : ''}</div>${barListHtml([
          { label: 'Under 500 ms', value: ttfb.fast || 0 },
          { label: '500–1,000 ms', value: ttfb.medium || 0 },
          { label: '1,000–2,000 ms', value: ttfb.slow || 0 },
          { label: 'Over 2,000 ms', value: ttfb.tooSlow || 0 },
        ], 'Time to first byte')}</section>` : ''}

        ${statuses ? `<section class="oseo-panel"><div class="oseo-panel-head"><h3 class="oseo-panel-title">HTTP status codes</h3></div>${barListHtml([
          { label: '2XX OK', value: statuses['2xx'] || 0 },
          { label: '3XX redirect', value: statuses['3xx'] || 0 },
          { label: '4XX client error', value: statuses['4xx'] || 0 },
          { label: '5XX server error', value: statuses['5xx'] || 0 },
          { label: 'No response', value: statuses.none || 0 },
        ], 'HTTP status codes')}</section>` : ''}

        ${contentTypes ? `<section class="oseo-panel"><div class="oseo-panel-head"><h3 class="oseo-panel-title">Content types</h3></div>${barListHtml(
          Object.entries(contentTypes).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ label: k, value: v })),
          'Content types'
        )}</section>` : ''}
      </div>

      <div class="oseo-grid-2">
        ${linkStatus ? `<section class="oseo-panel"><div class="oseo-panel-head"><h3 class="oseo-panel-title">Crawl status of links found</h3></div>${barListHtml([
          { label: 'Crawled', value: linkStatus.crawled || 0 },
          { label: 'Uncrawled (over limit or excluded)', value: linkStatus.uncrawled || 0 },
          { label: 'Disallowed by robots.txt', value: linkStatus.robotsBlocked || 0 },
        ], 'Crawl link status')}</section>` : ''}

        <section class="oseo-panel">
          <div class="oseo-panel-head"><h3 class="oseo-panel-title">Crawl</h3></div>
          <dl class="oseo-facts">
            <dt>Start URL</dt><dd>${safeLink(run.url, 'oseo-mono')}</dd>
            <dt>Pages crawled</dt><dd class="oseo-mono tabular">${esc(String(run.pages || 0))}${sum.urlsDiscovered ? ` of ${sum.urlsDiscovered} discovered` : ''}</dd>
            <dt>robots.txt</dt><dd>${run.robots ? 'Found' : 'Not found'}</dd>
            <dt>Sitemap</dt><dd>${run.sitemap ? `${esc(String(run.sitemap))} URLs` : 'Not found'}</dd>
            <dt>llms.txt</dt><dd>${run.llms ? 'Found' : 'Missing'}</dd>
            <dt>Broken resources</dt><dd class="oseo-mono tabular">${esc(String(run.broken_files || 0))}</dd>
            <dt>Engine</dt><dd class="oseo-mono">${esc(run.engine || 'OpenSEO')}</dd>
          </dl>
        </section>
      </div>

      ${byDepth && Object.keys(byDepth).length ? `<section class="oseo-card">
        <div class="oseo-card-head"><strong class="oseo-card-title">HTTP status by click depth</strong></div>
        <div class="oseo-table-wrap"><table class="oseo-table">
          <thead><tr><th>Depth</th><th style="text-align:right">2XX</th><th style="text-align:right">3XX</th><th style="text-align:right">4XX</th><th style="text-align:right">5XX</th><th style="text-align:right">None</th></tr></thead>
          <tbody>${Object.entries(byDepth).map(([d, c]) => `<tr>
            <td class="oseo-mono">${esc(d)}</td>
            <td class="oseo-mono tabular" style="text-align:right">${esc(String(c['2xx'] || 0))}</td>
            <td class="oseo-mono tabular" style="text-align:right">${esc(String(c['3xx'] || 0))}</td>
            <td class="oseo-mono tabular" style="text-align:right">${esc(String(c['4xx'] || 0))}</td>
            <td class="oseo-mono tabular" style="text-align:right">${esc(String(c['5xx'] || 0))}</td>
            <td class="oseo-mono tabular" style="text-align:right">${esc(String(c.none || 0))}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </section>` : ''}
    </div>`;
  }

  function renderAuditIssues(run) {
    const q = state.issueSearch.trim().toLowerCase();
    const groups = buildAuditGroups(run).filter((g) => {
      if (state.issueFilterMode === 'actual' && g.urls === 0) return false;
      if (state.issueSeverity !== 'all' && g.severity !== state.issueSeverity) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.category.toLowerCase().includes(q) && !g.type.toLowerCase().includes(q)) return false;
      return true;
    });
    const order = OSEO.ISSUE_CATEGORIES || [];
    const byCat = new Map();
    for (const g of groups) {
      if (!byCat.has(g.category)) byCat.set(g.category, []);
      byCat.get(g.category).push(g);
    }
    const sortedCats = [...byCat.keys()].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

    return `<div class="oseo-stack">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
        <div class="oseo-seg" role="radiogroup" aria-label="Show issues">
          <button type="button" class="oseo-seg-btn${state.issueFilterMode === 'actual' ? ' is-active' : ''}" data-act="issue-mode" data-val="actual">Found (${esc(String((run.findings || []).length))})</button>
          <button type="button" class="oseo-seg-btn${state.issueFilterMode === 'all' ? ' is-active' : ''}" data-act="issue-mode" data-val="all">All tracked (${esc(String(Object.keys(OSEO.ISSUE_CATALOG || {}).length))})</button>
        </div>
        <div class="oseo-seg" role="radiogroup" aria-label="Filter by severity">
          ${[['all', 'All'], ['critical', 'Errors'], ['warning', 'Warnings'], ['info', 'Notices']].map(([k, l]) =>
            `<button type="button" class="oseo-seg-btn${state.issueSeverity === k ? ' is-active' : ''}" data-act="issue-sev" data-val="${k}">${esc(l)}</button>`).join('')}
        </div>
        <input class="oseo-input oseo-input--sm" style="max-width:260px" type="search" placeholder="Filter issues…" value="${esc(state.issueSearch)}" data-field="issueSearch">
      </div>

      ${sortedCats.length === 0
        ? `<div class="oseo-empty"><p class="oseo-empty-title">No matching issues</p><p class="oseo-empty-sub">Adjust the severity filter or search query.</p></div>`
        : sortedCats.map((catName) => {
            const list = byCat.get(catName);
            return `<section class="oseo-issue-cat">
              <div class="oseo-issue-cat-head"><span>${esc(catName)}</span><span class="oseo-badge">${esc(String(list.length))}</span></div>
              ${list.map((g) => `<details class="oseo-issue-det"${state.openIssueKey === g.key ? ' open' : ''}>
                <summary data-act="toggle-issue" data-key="${esc(g.key)}">
                  <span style="display:inline-flex;align-items:center;gap:8px;min-width:0">${severityIconHtml(g.severity, false)}<span>${esc(g.title)}</span></span>
                  <span class="oseo-mono tabular ${g.urls > 0 ? '' : 'oseo-faint'}">${esc(String(g.urls))} URLs</span>
                </summary>
                <div class="oseo-issue-body">
                  ${g.description ? `<p class="oseo-muted">${esc(g.description)}</p>` : ''}
                  ${g.howToFix ? `<p><strong class="oseo-mono" style="font-size:11px;text-transform:uppercase;margin-right:6px">How to fix</strong>${esc(g.howToFix)}</p>` : ''}
                  ${g.pages.length ? `<ul class="oseo-issue-urls">${g.pages.map((u, idx) => `<li>${safeLink(u)}${g.details[idx] ? ` <span class="oseo-muted">— ${esc(g.details[idx])}</span>` : ''}</li>`).join('')}</ul>` : '<p class="oseo-muted">0 affected URLs in this crawl.</p>'}
                </div>
              </details>`).join('')}
            </section>`;
          }).join('')}
    </div>`;
  }

  function renderAuditPages(run) {
    const q = state.pageSearch.trim().toLowerCase();
    let rows = [...(run.checked || [])].filter((pg) => {
      if (state.pageStatusFilter === '2xx' && (pg.status < 200 || pg.status >= 300)) return false;
      if (state.pageStatusFilter === '3xx' && (pg.status < 300 || pg.status >= 400)) return false;
      if (state.pageStatusFilter === '4xx' && (pg.status < 400 || pg.status >= 500)) return false;
      if (state.pageStatusFilter === '5xx' && pg.status < 500) return false;
      if (q && !String(pg.url || '').toLowerCase().includes(q) && !String(pg.title || '').toLowerCase().includes(q)) return false;
      return true;
    });
    const sortBy = state.pageSort;
    rows.sort((a, b) => {
      if (sortBy === 'response') return (b.ms || 0) - (a.ms || 0);
      if (sortBy === 'status') return (b.status || 0) - (a.status || 0);
      if (sortBy === 'depth') return (b.depth || 0) - (a.depth || 0);
      if (sortBy === 'words') return (a.words || 0) - (b.words || 0);
      if (sortBy === 'url') return String(a.url || '').localeCompare(String(b.url || ''));
      return (b.issues || 0) - (a.issues || 0) || String(a.url || '').localeCompare(String(b.url || ''));
    });

    return `<section class="oseo-card">
      <div class="oseo-card-head">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input class="oseo-input oseo-input--sm" style="width:240px" type="search" placeholder="Search URL or title…" value="${esc(state.pageSearch)}" data-field="pageSearch">
          <select class="oseo-select oseo-select--sm" data-field="pageStatusFilter" aria-label="HTTP status filter">
            ${[['all', 'All statuses'], ['2xx', '2XX'], ['3xx', '3XX'], ['4xx', '4XX'], ['5xx', '5XX']].map(([v, l]) => `<option value="${v}"${state.pageStatusFilter === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <select class="oseo-select oseo-select--sm" data-field="pageSort" aria-label="Sort pages">
            ${[['issues', 'Most issues'], ['response', 'Slowest TTFB'], ['status', 'Status'], ['depth', 'Click depth'], ['words', 'Fewest words'], ['url', 'URL (A–Z)']].map(([v, l]) => `<option value="${v}"${state.pageSort === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
        </div>
        <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-pages">${icon('download', 'oseo-ic oseo-ic--sm')} Pages CSV</button>
      </div>
      ${rows.length === 0
        ? `<p class="oseo-muted" style="padding:24px;text-align:center">No pages match this filter.</p>`
        : `<div class="oseo-table-wrap"><table class="oseo-table">
            <thead><tr><th>URL &amp; Title</th><th>Status</th><th>Indexable</th><th style="text-align:right">Depth</th><th style="text-align:right">Words</th><th style="text-align:right">TTFB</th><th style="text-align:right">Issues</th><th></th></tr></thead>
            <tbody>${rows.slice(0, 100).map((pg) => `<tr>
              <td style="max-width:340px">
                <div class="oseo-mono" style="font-size:12px">${safeLink(pg.url)}</div>
                ${pg.title ? `<div class="oseo-muted" style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(pg.title)}</div>` : ''}
              </td>
              <td class="oseo-mono ${pg.status >= 400 ? 'oseo-neg' : pg.status >= 300 ? 'oseo-warn' : ''}">${esc(String(pg.status ?? '—'))}</td>
              <td>${pg.indexable == null ? '—' : pg.indexable ? '<span class="oseo-badge oseo-badge--pos">Yes</span>' : '<span class="oseo-badge oseo-badge--neutral">No</span>'}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(pg.depth == null ? '—' : String(pg.depth))}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(pg.words == null ? '—' : String(pg.words))}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(msLabel(pg.ms))}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(pg.issues || 0))}</td>
              <td><button type="button" class="oseo-btn oseo-btn--sm oseo-btn--ghost" data-act="inspect-page" data-url="${esc(pg.url)}">Analyse</button></td>
            </tr>`).join('')}</tbody>
          </table></div>`}
    </section>`;
  }

  function renderAuditLinks(run) {
    const resources = run.resources || [];
    const linkStatus = (run.summary && run.summary.linkStatus) || null;
    return `<div class="oseo-stack">
      ${linkStatus ? `<section class="oseo-panel"><div class="oseo-panel-head"><h3 class="oseo-panel-title">Crawl link summary</h3></div>${barListHtml([
        { label: 'Crawled internal URLs', value: linkStatus.crawled || 0 },
        { label: 'Uncrawled URLs', value: linkStatus.uncrawled || 0 },
        { label: 'Blocked by robots.txt', value: linkStatus.robotsBlocked || 0 },
      ], 'Links')}</section>` : ''}
      <section class="oseo-card">
        <div class="oseo-card-head"><strong class="oseo-card-title">Broken resources (${esc(String(resources.length))})</strong></div>
        ${resources.length === 0
          ? `<p class="oseo-muted" style="padding:20px;text-align:center">No broken images, scripts or stylesheets recorded.</p>`
          : `<div class="oseo-table-wrap"><table class="oseo-table">
              <thead><tr><th>Resource URL</th><th>Kind</th><th>Status</th><th>Referenced on</th></tr></thead>
              <tbody>${resources.map((res) => `<tr>
                <td class="oseo-mono" style="font-size:12px">${safeLink(res.url || res.target || '')}</td>
                <td><span class="oseo-badge">${esc(res.kind || res.type || 'asset')}</span></td>
                <td class="oseo-mono oseo-neg">${esc(String(res.status || res.error || 'err'))}</td>
                <td class="oseo-mono" style="font-size:12px">${safeLink(res.source || res.page || '')}</td>
              </tr>`).join('')}</tbody>
            </table></div>`}
      </section>
    </div>`;
  }

  function renderAuditExports(run) {
    return `<div class="oseo-grid-3">
      <section class="oseo-panel">
        <div class="oseo-panel-head"><h3 class="oseo-panel-title">AI fix brief (Markdown)</h3></div>
        <p class="oseo-muted" style="font-size:13px;margin-bottom:14px">Prioritized audit brief formatted for AI coding agents — severity, fixes, and affected URLs.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-brief">${icon('download', 'oseo-ic oseo-ic--sm')} Download .md</button>
          <button type="button" class="oseo-btn oseo-btn--sm oseo-btn--primary" data-act="send-hermes">${icon('bot', 'oseo-ic oseo-ic--sm')} Send to Hermes</button>
        </div>
      </section>
      <section class="oseo-panel">
        <div class="oseo-panel-head"><h3 class="oseo-panel-title">Issues export (CSV)</h3></div>
        <p class="oseo-muted" style="font-size:13px;margin-bottom:14px">Every detected technical issue with severity, category, counts, fixes and sample URLs.</p>
        <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-issues">${icon('download', 'oseo-ic oseo-ic--sm')} Download issues CSV</button>
      </section>
      <section class="oseo-panel">
        <div class="oseo-panel-head"><h3 class="oseo-panel-title">Crawled URLs (CSV)</h3></div>
        <p class="oseo-muted" style="font-size:13px;margin-bottom:14px">Every crawled page with HTTP status, response time, click depth, word count and title.</p>
        <button type="button" class="oseo-btn oseo-btn--sm" data-act="dl-pages">${icon('download', 'oseo-ic oseo-ic--sm')} Download pages CSV</button>
      </section>
    </div>`;
  }

  function renderAuditHistory(run) {
    const audits = state.runs.filter((r) => r.kind === 'audit');
    return `<section class="oseo-card">
      <div class="oseo-card-head"><strong class="oseo-card-title">Saved site audits (${esc(String(audits.length))})</strong></div>
      ${audits.length === 0
        ? `<p class="oseo-muted" style="padding:20px;text-align:center">No audits recorded yet.</p>`
        : `<div class="oseo-table-wrap"><table class="oseo-table">
            <thead><tr><th>URL</th><th>Date</th><th style="text-align:right">Pages</th><th style="text-align:right">Health</th><th style="text-align:right">Errors</th><th></th></tr></thead>
            <tbody>${audits.map((a) => `<tr>
              <td class="oseo-mono" style="font-size:12px">${safeLink(a.url)}</td>
              <td class="oseo-muted">${esc(a.at ? new Date(a.at * 1000).toLocaleString() : '—')}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(a.pages || 0))}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(a.health ?? '—'))}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(a.errors ?? 0))}</td>
              <td style="text-align:right;white-space:nowrap">
                <button type="button" class="oseo-btn oseo-btn--sm" data-act="show-run" data-id="${esc(a.id)}">${run && a.id === run.id ? 'Viewing' : 'Open'}</button>
                <button type="button" class="oseo-btn oseo-btn--sm oseo-btn--danger" data-act="forget-run" data-id="${esc(a.id)}">${icon('trash', 'oseo-ic oseo-ic--sm')}</button>
              </td>
            </tr>`).join('')}</tbody>
          </table></div>`}
    </section>`;
  }

  function renderAuditSection() {
    const run = activeRun('audit');
    const tabs = [
      { id: 'overview', label: 'Overview' },
      { id: 'issues', label: 'All issues', count: run ? (run.findings || []).length : null },
      { id: 'pages', label: 'Pages', count: run ? (run.checked || []).length : null },
      { id: 'links', label: 'Links & resources' },
      { id: 'exports', label: 'Exports' },
      { id: 'history', label: 'History', count: state.runs.filter((r) => r.kind === 'audit').length },
    ];
    let panel = `<div class="oseo-empty"><p class="oseo-empty-title">Crawl any website with OpenSEO</p><p class="oseo-empty-sub">Enter any domain or URL above to run OpenSEO's 117 technical &amp; AI discoverability checks.</p></div>`;
    if (run) {
      if (state.auditTab === 'overview') panel = renderAuditOverview(run);
      else if (state.auditTab === 'issues') panel = renderAuditIssues(run);
      else if (state.auditTab === 'pages') panel = renderAuditPages(run);
      else if (state.auditTab === 'links') panel = renderAuditLinks(run);
      else if (state.auditTab === 'exports') panel = renderAuditExports(run);
      else panel = renderAuditHistory(run);
    }

    return `<div>
      <div class="oseo-page-head">
        <div>
          <h1 class="oseo-page-title">Site audit</h1>
          <p class="oseo-page-desc">OpenSEO crawler &amp; 117 technical checks — respects robots.txt, reads sitemaps and scores AI discoverability.</p>
        </div>
      </div>
      <section class="oseo-card" style="margin-bottom:20px">
        <form class="oseo-run-bar" id="oseoAuditForm">
          <label class="oseo-field oseo-run-grow">
            <span class="oseo-field-label">Site URL</span>
            <input class="oseo-input" type="url" placeholder="https://example.com" value="${esc(state.url)}" data-field="url" required>
          </label>
          <label class="oseo-field">
            <span class="oseo-field-label">Page limit</span>
            <select class="oseo-select" data-field="maxPages">
              ${[10, 30, 100].map((n) => `<option value="${n}"${state.maxPages === n ? ' selected' : ''}>${n} pages</option>`).join('')}
            </select>
          </label>
          <button type="submit" class="oseo-btn oseo-btn--primary" ${state.busy ? 'disabled' : ''}>${icon('play', 'oseo-ic oseo-ic--sm')} ${esc(state.busy ? (state.progress || 'Crawling…') : 'Start crawl')}</button>
        </form>
      </section>
      ${state.error ? `<div class="oseo-error-note" style="margin-bottom:14px">${esc(state.error)}</div>` : ''}
      ${state.infoMsg ? `<div class="oseo-note" style="margin-bottom:14px">${esc(state.infoMsg)}</div>` : ''}
      <div class="oseo-tabs" role="tablist">${tabs.map((t) =>
        `<button type="button" role="tab" class="oseo-tab${state.auditTab === t.id ? ' is-active' : ''}" aria-selected="${state.auditTab === t.id}" data-act="audit-tab" data-tab="${t.id}">${esc(t.label)}${t.count != null ? `<span class="oseo-tab-count tabular">${esc(String(t.count))}</span>` : ''}</button>`).join('')}</div>
      ${panel}
    </div>`;
  }

  function lengthNote(len, min, max) {
    const tone = len === 0 ? 'neg' : (len < min || len > max ? 'warn' : 'pos');
    const txt = len === 0 ? 'missing' : len < min ? 'short' : len > max ? 'may be cut off' : 'good length';
    return `<span class="oseo-badge oseo-badge--${tone}">${esc(`${len} chars · ${txt}`)}</span>`;
  }

  function renderPageSection() {
    const run = activeRun('page');
    let body = `<div class="oseo-empty"><p class="oseo-empty-title">Start with a URL</p><p class="oseo-empty-sub">Paste any page URL to inspect title &amp; description length, headings, links, structured data and top keywords.</p></div>`;
    if (run) {
      const issues = run.issues || [];
      const titleStr = String(run.title || '');
      const descStr = String(run.description || '');
      body = `<div class="oseo-stack">
        <div class="oseo-grid-4">
          <div class="oseo-stat"><p class="oseo-stat-label">Status</p><p class="oseo-stat-val tabular">${esc(String(run.status ?? '—'))}</p><p class="oseo-stat-sub">${esc(msLabel(run.ms))}</p></div>
          <div class="oseo-stat"><p class="oseo-stat-label">Words</p><p class="oseo-stat-val tabular">${esc(String(run.words ?? 0))}</p><p class="oseo-stat-sub">${run.indexable ? 'Indexable' : 'Not indexable'}</p></div>
          <div class="oseo-stat"><p class="oseo-stat-label">Internal / External links</p><p class="oseo-stat-val tabular">${run.links ? esc(`${run.links.internal} / ${run.links.external}`) : '—'}</p><p class="oseo-stat-sub">${esc(String(run.images_no_alt ?? 0))} images missing alt</p></div>
          <div class="oseo-stat"><p class="oseo-stat-label">Checks flagged</p><p class="oseo-stat-val tabular">${esc(String(issues.length))}</p><p class="oseo-stat-sub">${safeLink(run.url)}</p></div>
        </div>
        <section class="oseo-card">
          <div class="oseo-card-head"><strong class="oseo-card-title">On-page metadata</strong></div>
          <div style="padding:16px">
            <dl class="oseo-facts">
              <dt>Title</dt><dd><div>${esc(titleStr || '—')}</div><div style="margin-top:4px">${lengthNote(titleStr.length, 30, 60)}</div></dd>
              <dt>Meta description</dt><dd><div>${esc(descStr || '—')}</div><div style="margin-top:4px">${lengthNote(descStr.length, 70, 160)}</div></dd>
              <dt>H1</dt><dd>${esc((run.h1 || []).join(' · ') || '—')}</dd>
              <dt>Canonical</dt><dd>${run.canonical ? safeLink(run.canonical, 'oseo-mono') : 'None'}</dd>
              <dt>Language</dt><dd>${esc(run.lang || '—')}</dd>
              <dt>Structured data</dt><dd>${esc((run.structured_data || []).join(', ') || 'None detected')}</dd>
            </dl>
          </div>
        </section>
        ${(run.top_words || []).length || (run.top_phrases || []).length ? `<section class="oseo-panel">
          <div class="oseo-panel-head"><h3 class="oseo-panel-title">Top words &amp; phrases</h3></div>
          <div class="oseo-chips-wrap">
            ${(run.top_words || []).slice(0, 16).map((w) => `<span class="oseo-word-chip">${esc(w.word)} <span class="oseo-faint oseo-mono">${esc(String(w.count))}</span></span>`).join('')}
            ${(run.top_phrases || []).slice(0, 10).map((w) => `<span class="oseo-word-chip">${esc(w.phrase)} <span class="oseo-faint oseo-mono">${esc(String(w.count))}</span></span>`).join('')}
          </div>
        </section>` : ''}
        <section class="oseo-issue-cat">
          <div class="oseo-issue-cat-head"><span>Page issues</span><span class="oseo-badge">${esc(String(issues.length))}</span></div>
          ${issues.length === 0 ? `<p class="oseo-muted" style="padding:16px">No on-page issues found.</p>` : issues.map((f) => `<details class="oseo-issue-det">
            <summary><span style="display:inline-flex;align-items:center;gap:8px">${severityIconHtml(f.level, false)}<span>${esc(f.label)}</span></span>${f.detail ? `<span class="oseo-muted">${esc(f.detail)}</span>` : ''}</summary>
            <div class="oseo-issue-body">${f.about ? `<p class="oseo-muted">${esc(f.about)}</p>` : ''}<p><strong>Fix:</strong> ${esc(f.fix)}</p></div>
          </details>`).join('')}
        </section>
      </div>`;
    }
    return `<div>
      <div class="oseo-page-head"><div><h1 class="oseo-page-title">Page analyser</h1><p class="oseo-page-desc">On-page SEO inspection for one URL: title, meta description, headings, links, images, schema and top keywords.</p></div></div>
      <section class="oseo-card" style="margin-bottom:20px">
        <form class="oseo-run-bar" id="oseoPageForm">
          <label class="oseo-field oseo-run-grow"><span class="oseo-field-label">Page URL</span><input class="oseo-input" type="url" placeholder="https://example.com/pricing" value="${esc(state.url)}" data-field="url" required></label>
          <button type="submit" class="oseo-btn oseo-btn--primary" ${state.busy ? 'disabled' : ''}>${icon('filesearch', 'oseo-ic oseo-ic--sm')} ${esc(state.busy ? 'Checking…' : 'Analyse page')}</button>
        </form>
      </section>
      ${state.error ? `<div class="oseo-error-note" style="margin-bottom:14px">${esc(state.error)}</div>` : ''}
      ${body}
    </div>`;
  }

  function renderSpeedSection() {
    const run = activeRun('speed');
    let body = `<div class="oseo-empty"><p class="oseo-empty-title">Run Lighthouse</p><p class="oseo-empty-sub">Performance, accessibility, best practices and SEO scores for one URL via PageSpeed Insights, graded by OpenSEO's severity rule.</p></div>`;
    if (run) {
      const s = run.scores || {};
      const metrics = run.metrics || [];
      const failed = run.failed || [];
      body = `<div class="oseo-stack">
        <p class="oseo-mono oseo-muted" style="font-size:12px">${safeLink(run.url)} · ${esc(run.strategy === 'desktop' ? 'Desktop' : 'Mobile')} · Lighthouse ${esc(run.lighthouse || '')}</p>
        <div class="oseo-grid-4">
          ${scoreGaugeHtml('Performance', s.performance, 90, 50, 82)}
          ${scoreGaugeHtml('Accessibility', s.accessibility, 90, 50, 82)}
          ${scoreGaugeHtml('Best practices', s['best-practices'], 90, 50, 82)}
          ${scoreGaugeHtml('SEO', s.seo, 90, 50, 82)}
        </div>
        ${metrics.length ? `<dl class="oseo-vitals-grid">${metrics.map((m) => `<div class="oseo-vital"><dt>${esc(m.title)}</dt><dd><span class="oseo-vital-val tabular">${esc(m.value)}</span></dd></div>`).join('')}</dl>` : ''}
        <section class="oseo-card">
          <div class="oseo-card-head"><strong class="oseo-card-title">Failed audits (${esc(String(failed.length))})</strong></div>
          ${failed.length === 0 ? `<p class="oseo-muted" style="padding:16px">Nothing scored under 0.9.</p>` : `<div class="oseo-table-wrap"><table class="oseo-table">
            <thead><tr><th>Severity</th><th>Audit</th><th style="text-align:right">Est. saving</th></tr></thead>
            <tbody>${failed.map((a) => `<tr>
              <td>${severityBadge(a.severity || 'info')}</td>
              <td><div style="font-weight:500">${esc(a.title)}</div>${a.how ? `<div class="oseo-muted" style="font-size:12px">${esc(a.how)}</div>` : ''}</td>
              <td class="oseo-mono tabular" style="text-align:right;white-space:nowrap">${esc(a.value || '—')}</td>
            </tr>`).join('')}</tbody>
          </table></div>`}
        </section>
      </div>`;
    }
    return `<div>
      <div class="oseo-page-head"><div><h1 class="oseo-page-title">Lighthouse speed test</h1><p class="oseo-page-desc">Google PageSpeed Insights scores, Core Web Vitals and prioritized Lighthouse opportunities.</p></div></div>
      <section class="oseo-card" style="margin-bottom:20px">
        <form class="oseo-run-bar" id="oseoSpeedForm">
          <label class="oseo-field oseo-run-grow"><span class="oseo-field-label">URL</span><input class="oseo-input" type="url" placeholder="https://example.com" value="${esc(state.url)}" data-field="url" required></label>
          <div class="oseo-seg" role="radiogroup" aria-label="Device">
            <button type="button" class="oseo-seg-btn${state.strategy === 'mobile' ? ' is-active' : ''}" data-act="strategy" data-val="mobile">Mobile</button>
            <button type="button" class="oseo-seg-btn${state.strategy === 'desktop' ? ' is-active' : ''}" data-act="strategy" data-val="desktop">Desktop</button>
          </div>
          <button type="submit" class="oseo-btn oseo-btn--primary" ${state.busy ? 'disabled' : ''}>${icon('gauge', 'oseo-ic oseo-ic--sm')} ${esc(state.busy ? 'Running…' : 'Run Lighthouse')}</button>
        </form>
      </section>
      ${state.error ? `<div class="oseo-error-note" style="margin-bottom:14px">${esc(state.error)}</div>` : ''}
      ${body}
    </div>`;
  }

  function assistantChipsHtml() {
    const models = OSEO.CURATED_MODELS || [
      { id: 'openai/gpt-6-sol', assistant: 'ChatGPT', default: true },
      { id: 'google/gemini-3.8-flash', assistant: 'Gemini', default: true },
      { id: 'anthropic/claude-sonnet-5', assistant: 'Claude', default: true },
      { id: 'perplexity/sonar', assistant: 'Perplexity', default: true },
      { id: 'x-ai/grok-4.7', assistant: 'Grok', default: false },
      { id: 'meta/muse-spark-1.3', assistant: 'Meta AI', default: false },
      { id: 'deepseek/deepseek-v4-pro', assistant: 'DeepSeek', default: false },
    ];
    return `<div class="oseo-ai-chips">${models.map((m) => {
      const k = m.assistant.toLowerCase().replace(/[^a-z]/g, '');
      const src = `vendor/openseo/ai-icons/${k}.svg`;
      const iconHtml = (k === 'chatgpt' || k === 'grok')
        ? `<span aria-hidden="true" class="oseo-ai-mono" style="mask-image:url(${src});-webkit-mask-image:url(${src})"></span>`
        : `<img src="${src}" alt="" aria-hidden="true">`;
      return `<span class="oseo-ai-chip" title="${esc(m.id)}">${iconHtml}<span>${esc(m.assistant)}</span></span>`;
    }).join('')}</div>`;
  }

  function renderVisibilitySection() {
    const run = activeRun('visibility');
    let body = '';
    if (run) {
      body = `<div class="oseo-stack">
        <div class="oseo-grid-4">
          <div class="oseo-stat"><p class="oseo-stat-label">Visibility</p><p class="oseo-stat-val tabular">${esc(String(run.visibility ?? '—'))}%</p><p class="oseo-stat-sub">Named in ${esc(String(run.asked || 0))} answers</p></div>
          <div class="oseo-stat"><p class="oseo-stat-label">Share of voice</p><p class="oseo-stat-val tabular">${esc(String(run.share ?? '—'))}%</p><p class="oseo-stat-sub">Against tracked rivals</p></div>
          <div class="oseo-stat"><p class="oseo-stat-label">Avg position</p><p class="oseo-stat-val tabular">${esc(run.avg_position == null ? '—' : '#' + run.avg_position)}</p><p class="oseo-stat-sub">${esc(run.model || 'Hermes model')}</p></div>
          ${run.cited != null ? `<div class="oseo-stat"><p class="oseo-stat-label">Brand cited</p><p class="oseo-stat-val tabular">${esc(String(run.cited))}%</p><p class="oseo-stat-sub">${esc(run.domain || '')}</p></div>` : ''}
        </div>
        <section class="oseo-card">
          <div class="oseo-card-head"><strong class="oseo-card-title">Brand vs competitors</strong></div>
          <div class="oseo-table-wrap"><table class="oseo-table">
            <thead><tr><th>Brand</th><th style="text-align:right">Visibility</th><th style="text-align:right">Share of voice</th></tr></thead>
            <tbody>${(run.table || []).map((t) => `<tr class="${t.you ? 'is-you' : ''}">
              <td><strong>${esc(t.name)}</strong> ${t.you ? '<span class="oseo-badge oseo-badge--accent">you</span>' : ''}</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(t.visibility))}%</td>
              <td class="oseo-mono tabular" style="text-align:right">${esc(String(t.share))}%</td>
            </tr>`).join('')}</tbody>
          </table></div>
        </section>
        <section class="oseo-issue-cat">
          <div class="oseo-issue-cat-head"><span>Model answers</span><span class="oseo-badge">${esc(String((run.answers || []).length))}</span></div>
          ${(run.answers || []).map((a) => `<details class="oseo-issue-det">
            <summary><span style="display:inline-flex;align-items:center;gap:8px">${a.mentioned ? `<span class="oseo-badge oseo-badge--pos">#${esc(String(a.position))}</span>` : '<span class="oseo-badge oseo-badge--neg">Not named</span>'}<span>${esc(a.prompt)}</span></span></summary>
            <div class="oseo-issue-body"><p>${esc(a.excerpt || '')}</p>${(a.cites || []).length ? `<p class="oseo-muted">Cites: ${a.cites.map(esc).join(', ')}</p>` : ''}</div>
          </details>`).join('')}
        </section>
      </div>`;
    }
    return `<div>
      <div class="oseo-page-head">
        <div><h1 class="oseo-page-title">AI visibility checker</h1><p class="oseo-page-desc">See how often AI assistants name your brand, in what position against competitors, and which sites get cited.</p></div>
        ${assistantChipsHtml()}
      </div>
      <section class="oseo-card" style="margin-bottom:20px">
        <form id="oseoVisForm" style="padding:16px;display:flex;flex-direction:column;gap:12px">
          <div class="oseo-grid-2">
            <label class="oseo-field"><span class="oseo-field-label">Your brand or product</span><input class="oseo-input" placeholder="e.g. Acme" value="${esc(state.brand)}" data-field="brand" required></label>
            <label class="oseo-field"><span class="oseo-field-label">Your website (optional)</span><input class="oseo-input" type="url" placeholder="https://example.com" value="${esc(state.url)}" data-field="url"></label>
          </div>
          <div class="oseo-grid-2">
            <label class="oseo-field"><span class="oseo-field-label">Competitors (one per line, max 8)</span><textarea class="oseo-textarea" rows="3" placeholder="Globex\nInitech" data-field="rivals">${esc(state.rivals)}</textarea></label>
            <label class="oseo-field"><span class="oseo-field-label">Buyer questions (one per line, max 8)</span><textarea class="oseo-textarea" rows="3" placeholder="What is the best widget maker?" data-field="prompts">${esc(state.prompts)}</textarea></label>
          </div>
          <div style="display:flex;justify-content:flex-end">
            <button type="submit" class="oseo-btn oseo-btn--primary" ${state.busy ? 'disabled' : ''}>${icon('bot', 'oseo-ic oseo-ic--sm')} ${esc(state.busy ? (state.progress || 'Asking model…') : 'Check AI visibility')}</button>
          </div>
        </form>
      </section>
      ${state.error ? `<div class="oseo-error-note" style="margin-bottom:14px">${esc(state.error)}</div>` : ''}
      ${body}
    </div>`;
  }

  function renderToolsSection() {
    const tools = OSEO.TOOLS || [];
    const groups = ['Keywords', 'Domains', 'AI and local'];
    const mapSlug = { 'site-audit': 'audit', 'seo-audit': 'audit', 'page-analyser': 'page', 'ai-visibility-checker': 'visibility' };
    return `<div>
      <div class="oseo-page-head"><div><h1 class="oseo-page-title">SEO tools</h1><p class="oseo-page-desc">All 17 tools from OpenSEO's catalog. Site crawl, On-Page, Lighthouse &amp; Hermes AI Visibility run natively without external paid APIs.</p></div></div>
      <div class="oseo-stack">
        ${groups.map((grp) => {
          const list = tools.filter((t) => t.group === grp);
          if (!list.length) return '';
          return `<section>
            <p class="oseo-nav-section" style="padding-left:0;margin-bottom:10px">${esc(grp)}</p>
            <div class="oseo-tools-grid">${list.map((t) => {
              const targetView = mapSlug[t.slug];
              return `<button type="button" class="oseo-tool-card" data-act="pick-tool" data-slug="${esc(t.slug)}" data-target="${esc(targetView || '')}">
                <div class="oseo-tool-title">${icon(t.icon, 'oseo-ic')}<span>${esc(t.title)}</span><span style="flex:1"></span>${targetView ? '<span class="oseo-badge oseo-badge--accent">Ready</span>' : '<span class="oseo-badge">API key</span>'}</div>
                <p class="oseo-tool-blurb">${esc(t.blurb)}</p>
              </button>`;
            }).join('')}</div>
          </section>`;
        }).join('')}
      </div>
    </div>`;
  }

  async function runActiveForm(kind) {
    if (state.busy) return;
    state.error = '';
    state.infoMsg = '';
    const k = kind || state.view;
    if (k === 'visibility') {
      const prompts = String(state.prompts || '').split(/\n/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
      if (!state.brand.trim()) { state.error = 'Enter your brand or product name.'; render(); return; }
      if (!prompts.length) { state.error = 'Enter at least one buyer question.'; render(); return; }
      const rivals = String(state.rivals || '').split(/[\n,]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
      const base = { brand: state.brand.trim(), domain: state.url.trim(), competitors: rivals };
      state.busy = true;
      const answers = [];
      try {
        for (let i = 0; i < prompts.length; i++) {
          state.progress = `Asking ${i + 1} of ${prompts.length}…`;
          render();
          const res = await hermesApi('/api/world/seo', { op: 'ask', ...base, prompt: prompts[i] });
          answers.push({ prompt: res.answer.prompt, text: res.answer.text });
        }
        const finalRes = await hermesApi('/api/world/seo', { op: 'visibility', ...base, answers });
        state.runs.unshift(finalRes.run);
        state.runId = finalRes.run.id;
        syncBackToCanvas({ run: finalRes.run });
      } catch (e) {
        state.error = e.message || String(e);
      } finally {
        state.busy = false;
        state.progress = '';
        render();
      }
      return;
    }

    const u = state.url.trim();
    if (!u) { state.error = 'Enter a URL or domain first.'; render(); return; }
    state.busy = true;
    state.progress = k === 'audit' ? 'Crawling…' : 'Checking…';
    render();
    try {
      const body = { op: k, url: u };
      if (k === 'audit') body.max_pages = state.maxPages;
      if (k === 'speed') body.strategy = state.strategy;
      const res = await hermesApi('/api/world/seo', body);
      state.runs.unshift(res.run);
      state.runId = res.run.id;
      syncBackToCanvas({ run: res.run });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.progress = '';
      render();
    }
  }

  async function sendFixBriefToHermes() {
    const run = activeRun('audit');
    if (!run || !OSEO.buildFixBriefMd) return;
    const md = OSEO.buildFixBriefMd(run);
    state.infoMsg = 'Sending AI fix brief to Hermes…';
    render();
    try {
      const ses = await hermesApi('/api/session/new', { worktree: false });
      const sid = ses && ((ses.session && ses.session.session_id) || ses.session_id || ses.id);
      if (!sid) throw new Error('Could not open Hermes session');
      try {
        await hermesApi('/api/session/rename', { session_id: sid, title: 'OpenSEO AI Fix Brief' });
      } catch (_) {}
      const msg = 'Review this OpenSEO site audit AI Fix Brief and outline the highest-impact technical & content fixes:\n\n' + md.slice(0, 12000);
      await hermesApi('/api/chat/start', { session_id: sid, message: msg, goal_continuation_id: '' });
      state.infoMsg = 'Sent AI fix brief to Hermes session (' + sid.slice(0, 8) + '). Check main Assimilis chat for the response.';
    } catch (e) {
      state.error = 'Could not send brief to Hermes: ' + (e.message || String(e));
      state.infoMsg = '';
    }
    render();
  }

  function render() {
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    const navItems = [
      { id: 'audit', label: 'Site audit', ic: 'activity' },
      { id: 'page', label: 'Page analyser', ic: 'filesearch' },
      { id: 'speed', label: 'Lighthouse speed', ic: 'gauge' },
      { id: 'visibility', label: 'AI visibility', ic: 'bot' },
      { id: 'tools', label: 'SEO tools', ic: 'wrench' },
    ];
    let mainHtml = '';
    if (state.view === 'page') mainHtml = renderPageSection();
    else if (state.view === 'speed') mainHtml = renderSpeedSection();
    else if (state.view === 'visibility') mainHtml = renderVisibilitySection();
    else if (state.view === 'tools') mainHtml = renderToolsSection();
    else mainHtml = renderAuditSection();

    rootEl.innerHTML = `<div class="oseo-shell">
      <header class="oseo-mobile-header">
        <span class="oseo-logo" style="padding:0">${OSEO.LOGO_SVG || ''}<span class="oseo-logo-wordmark">OpenSEO</span></span>
        <button type="button" class="oseo-btn oseo-btn--sm" data-act="toggle-nav">${state.mobileNavOpen ? 'Close' : 'Menu'}</button>
      </header>
      <aside class="oseo-aside${state.mobileNavOpen ? ' is-open' : ''}">
        <div class="oseo-logo">${OSEO.LOGO_SVG || ''}<span class="oseo-logo-wordmark">OpenSEO</span></div>
        <div class="oseo-aside-scroll">
          <nav class="oseo-nav" aria-label="Main">
            ${navItems.map((it) => `<button type="button" class="oseo-nav-link${state.view === it.id ? ' is-active' : ''}" aria-current="${state.view === it.id ? 'page' : 'false'}" data-act="nav" data-view="${it.id}">${icon(it.ic, 'oseo-ic')}<span>${esc(it.label)}</span></button>`).join('')}
          </nav>
          <nav class="oseo-nav" aria-label="Quick tools">
            <p class="oseo-nav-section">Tools catalog</p>
            ${(OSEO.TOOLS || []).filter((t) => !t.slug.includes('?')).slice(0, 8).map((t) =>
              `<button type="button" class="oseo-nav-link" data-act="pick-tool" data-slug="${esc(t.slug)}">${icon(t.icon, 'oseo-ic')}<span>${esc(t.title)}</span></button>`).join('')}
          </nav>
        </div>
        <div class="oseo-aside-foot">
          <div class="oseo-seg" role="radiogroup" aria-label="Theme">
            ${[['light', 'sun', 'Light'], ['dark', 'moon', 'Dark'], ['system', 'monitor', 'System']].map(([id, ic, lbl]) =>
              `<button type="button" class="oseo-seg-btn${state.theme === id ? ' is-active' : ''}" title="${lbl}" data-act="theme" data-val="${id}">${icon(ic, 'oseo-ic oseo-ic--sm')}</button>`).join('')}
          </div>
          ${!EMBED && !IN_SHELL ? `<a class="oseo-btn oseo-btn--sm" href="${esc(apiPrefix())}" style="width:100%">← Assimilis</a>` : ''}
        </div>
      </aside>
      <main class="oseo-main"><div class="oseo-container">${mainHtml}</div></main>
    </div>`;

    bindEvents(rootEl);
  }

  function bindEvents(rootEl) {
    rootEl.querySelectorAll('[data-field]').forEach((el) => {
      const f = el.dataset.field;
      const evName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        if (f === 'maxPages') state.maxPages = Number(el.value) || 30;
        else state[f] = el.value;
        if (['pageSearch', 'pageStatusFilter', 'pageSort', 'issueSearch'].includes(f)) {
          render();
          const refocused = document.querySelector(`[data-field="${f}"]`);
          if (refocused && typeof refocused.focus === 'function') {
            refocused.focus();
            if (typeof refocused.setSelectionRange === 'function') {
              const len = String(refocused.value || '').length;
              refocused.setSelectionRange(len, len);
            }
          }
          return;
        }
        syncBackToCanvas();
      });
    });

    const fAudit = rootEl.querySelector('#oseoAuditForm');
    if (fAudit) fAudit.onsubmit = (e) => { e.preventDefault(); runActiveForm('audit'); };
    const fPage = rootEl.querySelector('#oseoPageForm');
    if (fPage) fPage.onsubmit = (e) => { e.preventDefault(); runActiveForm('page'); };
    const fSpeed = rootEl.querySelector('#oseoSpeedForm');
    if (fSpeed) fSpeed.onsubmit = (e) => { e.preventDefault(); runActiveForm('speed'); };
    const fVis = rootEl.querySelector('#oseoVisForm');
    if (fVis) fVis.onsubmit = (e) => { e.preventDefault(); runActiveForm('visibility'); };

    rootEl.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', async () => {
        const act = el.dataset.act;
        if (act === 'toggle-nav') { state.mobileNavOpen = !state.mobileNavOpen; render(); }
        else if (act === 'nav') { state.view = el.dataset.view; state.mobileNavOpen = false; state.error = ''; syncBackToCanvas(); render(); }
        else if (act === 'theme') { setTheme(el.dataset.val); }
        else if (act === 'audit-tab') { state.auditTab = el.dataset.tab; syncBackToCanvas(); render(); }
        else if (act === 'strategy') { state.strategy = el.dataset.val; syncBackToCanvas(); render(); }
        else if (act === 'issue-mode') { state.issueFilterMode = el.dataset.val; render(); }
        else if (act === 'issue-sev') { state.issueSeverity = el.dataset.val; render(); }
        else if (act === 'toggle-issue') { state.openIssueKey = state.openIssueKey === el.dataset.key ? '' : el.dataset.key; }
        else if (act === 'open-issue') { state.auditTab = 'issues'; state.openIssueKey = el.dataset.key; syncBackToCanvas(); render(); }
        else if (act === 'inspect-page') { state.url = el.dataset.url; state.view = 'page'; syncBackToCanvas(); render(); runActiveForm('page'); }
        else if (act === 'show-run') { state.runId = el.dataset.id; state.auditTab = 'overview'; syncBackToCanvas(); render(); }
        else if (act === 'forget-run') {
          const id = el.dataset.id;
          try { await hermesApi('/api/world/seo', { op: 'forget', id }); } catch (_) {}
          state.runs = state.runs.filter((r) => r.id !== id);
          if (state.runId === id) state.runId = '';
          syncBackToCanvas({ forgetId: id });
          render();
        }
        else if (act === 'dl-brief') {
          const r = activeRun('audit');
          if (r && OSEO.buildFixBriefMd) downloadFile('openseo-fix-brief.md', OSEO.buildFixBriefMd(r), 'text/markdown;charset=utf-8');
        }
        else if (act === 'dl-issues') {
          const r = activeRun('audit');
          if (r && OSEO.buildIssuesCsv) downloadFile('openseo-issues.csv', OSEO.buildIssuesCsv(r), 'text/csv;charset=utf-8');
        }
        else if (act === 'dl-pages') {
          const r = activeRun('audit');
          if (r && OSEO.buildPagesCsv) downloadFile('openseo-pages.csv', OSEO.buildPagesCsv(r), 'text/csv;charset=utf-8');
        }
        else if (act === 'send-hermes') { sendFixBriefToHermes(); }
        else if (act === 'pick-tool') {
          const mapSlug = { 'site-audit': 'audit', 'seo-audit': 'audit', 'page-analyser': 'page', 'ai-visibility-checker': 'visibility' };
          const target = el.dataset.target || mapSlug[el.dataset.slug] || '';
          if (target) { state.view = target; state.error = ''; syncBackToCanvas(); render(); }
          else {
            state.view = 'tools';
            state.infoMsg = 'Tool "' + (el.dataset.slug || '') + '" requires an upstream YepAPI SEO data key; Site audit, Page analyser, Lighthouse & AI visibility run locally.';
            render();
          }
        }
      });
    });
  }

  loadInitialState();
  render();
  loadHistory(true);
})(typeof window !== 'undefined' ? window : globalThis);
