/* ============================================================================
   Assimilis Delegation Object (`window.AssimilisDelegation`)
   Live Multi-Agent Manager, Agent Roster (all agents with icons), Real-Time
   Agent Thoughts & Work Summary Stream, and Direct Prompt Composer.

   Powers BOTH:
     1. Placeable Canvas Object (`type: 'delegation'`) in Assimilis World
     2. Floating Core / HUD Panel (`AssimilisDelegation.toggleHud()`) accessible
        from the Core, Canvas, and Shell navbar — pulsing live whenever ANY
        chat anywhere in Assimilis delegates work.
   ============================================================================ */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisDelegation) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  // Crisp 24x24 geometric line icons for every Assimilis agent
  const AGENT_ICON_PATHS = {
    mausbot:       '<circle cx="7.5" cy="7.5" r="3"/><circle cx="16.5" cy="7.5" r="3"/><rect x="5.5" y="9.5" width="13" height="10" rx="5"/><circle cx="9.8" cy="14" r="1" fill="currentColor"/><circle cx="14.2" cy="14" r="1" fill="currentColor"/><path d="M10.5 17h3"/>',
    companion:     '<circle cx="12" cy="12" r="5.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5"/><circle cx="10.2" cy="11.5" r="0.8" fill="currentColor"/><circle cx="13.8" cy="11.5" r="0.8" fill="currentColor"/><path d="M10.2 14.2c1 .8 2.6.8 3.6 0"/>',
    botkit:        '<rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><circle cx="9.5" cy="13.5" r="1" fill="currentColor"/><circle cx="14.5" cy="13.5" r="1" fill="currentColor"/><path d="M9.5 16.8h5"/>',
    hes:           '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5v4.5M16 12h4.5M12 16v4.5"/>',
    hermes:        '<path d="M12 3l7 4v10l-7 4-7-4V7z"/><circle cx="12" cy="12" r="2.6"/><path d="M12 3v6.4M12 14.6V21M5 7l4.6 3.5M19 7l-4.6 3.5"/>',
    coder:         '<path d="M8.5 7.5L3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5M13.5 5.5l-3 13"/>',
    bothq:         '<circle cx="12" cy="6" r="2.6"/><circle cx="6" cy="17" r="2.6"/><circle cx="18" cy="17" r="2.6"/><path d="M10.5 8.2L7.3 14.6M13.5 8.2l3.2 6.4M8.6 17h6.8"/>',
    'hermes-ui':   '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="17" r="2" fill="currentColor"/>',
    higgsfield:    '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 8.2l1.2 2.6 2.6 1.2-2.6 1.2-1.2 2.6-1.2-2.6-2.6-1.2 2.6-1.2z"/>',
    carmic:        '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M10.5 4v16M10.5 12h10M3.5 13h7"/>',
    'holo-studio': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    'holo-output': '<path d="M4 18h16M7 18l3-11h4l3 11"/><circle cx="12" cy="5.5" r="2"/><path d="M6 12h12"/>',
    wahgwan:       '<path d="M5 19l1.4-4.2A7.5 7.5 0 1 1 19.5 12a7.5 7.5 0 0 1-10.3 6.9z"/><path d="M9 11.5h6M9 14.5h4"/>',
    'agent-reach': '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5a12 12 0 0 1 0 17M12 3.5a12 12 0 0 0 0 17"/>',
    quantgent:     '<path d="M3.5 19.5h17"/><path d="M5.5 15l4-4 3.5 3 5.5-7"/><path d="M15 7h3.5v3.5"/>',
    chappa:        '<path d="M12 3l7.5 3.2v5.3c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6.2z"/><circle cx="12" cy="11.5" r="2.2"/>',
    crown:         '<path d="M3 17.5L5.5 7.5l4.5 4.2L12 5.5l2 6.2 4.5-4.2 2.5 10z"/><path d="M4 20h16"/>',
    hub:           '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M6.8 7.4l3 2.6M17.2 7.4l-3 2.6M6.8 16.6l3-2.6M17.2 16.6l-3-2.6"/>'
  };

  function agentIconSvg(iconName, size) {
    const px = size || 14;
    const body = AGENT_ICON_PATHS[iconName] || AGENT_ICON_PATHS.hermes;
    return `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  // Fallback roster used before first server snapshot arrives (ONLY real autonomous Agents)
  const FALLBACK_AGENTS = [
    { id: 'companion',   label: 'Companion',   icon: 'companion', accent: '#f472b6', kind: 'agent', category: 'personal', category_label: 'Personal', multi_agent: false, delegatable: true, url: '' },
    { id: 'hermes',      label: 'Hermes',      icon: 'hermes', accent: '#a855f7', kind: 'agent', category: 'coding', category_label: 'Coding', multi_agent: true, delegatable: true, url: '../sessions' },
    { id: 'coder',       label: 'Coder',       icon: 'coder', accent: '#38bdf8', kind: 'agent', category: 'coding', category_label: 'Coding', multi_agent: false, delegatable: true, url: '' },
    { id: 'bothq',       label: 'Bot HQ',      icon: 'bothq', accent: '#818cf8', kind: 'agent', category: 'coding', category_label: 'Coding', multi_agent: true, delegatable: true, url: '../bothq' },
  ];

  const CAT_TABS = [
    { id: 'all', label: 'All Agents' },
    { id: 'personal', label: 'Personal' },
    { id: 'coding', label: 'Coding' }
  ];

  // ── API helpers (with dynamic X-Hermes-CSRF-Token bootstrap + 403 retry) ─
  function apiOrigin() {
    const b = document.querySelector('base');
    if (b && /static\/?$/.test(b.getAttribute('href') || '')) {
      return new URL('..', b.href).href.replace(/\/$/, '');
    }
    const p = window.location.pathname || '/';
    if (p.startsWith('/assimilis')) return window.location.origin + '/assimilis';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/'));
    return window.location.origin;
  }

  function apiUrl(path) {
    return apiOrigin() + path;
  }

  let cachedCsrf = '';
  let csrfPromise = null;

  function readWindowCsrf() {
    try {
      if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) return String(window.__HERMES_CONFIG__.csrfToken);
    } catch (_) {}
    try {
      if (window.parent && window.parent !== window && window.parent.__HERMES_CONFIG__ && window.parent.__HERMES_CONFIG__.csrfToken) {
        return String(window.parent.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    try {
      const m = document.querySelector('meta[name="csrf-token"]');
      if (m && m.content) return String(m.content);
    } catch (_) {}
    return '';
  }

  async function ensureCsrf(forceRefresh) {
    if (!forceRefresh) {
      if (cachedCsrf) return cachedCsrf;
      const w = readWindowCsrf();
      if (w) { cachedCsrf = w; return cachedCsrf; }
    }
    if (csrfPromise && !forceRefresh) return csrfPromise;
    csrfPromise = (async () => {
      try {
        const res = await fetch(apiOrigin() + '/', { method: 'GET', credentials: 'include', cache: 'no-store' });
        if (res.ok) {
          const html = await res.text();
          const m = html.match(/csrfToken\s*:\s*"([^"]*)"/);
          if (m && m[1]) { cachedCsrf = m[1]; return cachedCsrf; }
        }
      } catch (_) {}
      return cachedCsrf || '';
    })();
    try { return await csrfPromise; } finally { csrfPromise = null; }
  }

  async function postJson(path, body, _retry) {
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    const tok = await ensureCsrf(false);
    if (tok) {
      headers['X-Hermes-CSRF-Token'] = tok;
      headers['X-CSRF-Token'] = tok;
    }
    const res = await fetch(apiUrl(path), {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(body || {})
    });
    if (res.status === 403 && !_retry) {
      cachedCsrf = '';
      const fresh = await ensureCsrf(true);
      if (fresh) return postJson(path, body, true);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = 'HTTP ' + res.status;
    return data;
  }

  // ── Shared Live Store (single SSE connection across all views) ───────────
  const store = {
    connected: false,
    manager: 'hermes',
    agents: FALLBACK_AGENTS.slice(),
    runs: [],          // newest first
    engines: [],       // Hermes and the coding CLIs on this machine (api/cli_engines.py)
    board: null,       // the Board: { columns: {todo, running, done, failed}, counts }
    routines: null,    // scheduled jobs from the Main Object's deck
    boardAt: 0,
    selectedRunId: '', // empty = always follow newest run
    es: null,
    reconnectTimer: null,
    retryDelay: 1200
  };

  const views = new Map();        // viewId -> { container, mode, canvasObjId, catFilter, pinAgent, sending }
  const indicators = new Set();   // indicator buttons that pulse when live runs exist
  let hudBackdrop = null;
  let hudWide = false;

  function agentById(id) {
    return store.agents.find((a) => a.id === id) || FALLBACK_AGENTS.find((a) => a.id === id) || {
      id: id || 'hermes',
      label: id || 'Agent',
      icon: id || 'hermes',
      accent: '#c084fc',
      category: 'coding',
      category_label: 'Coding'
    };
  }

  function activeRuns() {
    return store.runs.filter((r) => r && (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing'));
  }

  function upsertRun(run) {
    if (!run || !run.id) return;
    const idx = store.runs.findIndex((r) => r.id === run.id);
    if (idx >= 0) {
      store.runs[idx] = Object.assign({}, store.runs[idx], run);
    } else {
      store.runs.unshift(run);
      if (store.runs.length > 40) store.runs.length = 40;
    }
  }

  function findRun(runId) {
    return store.runs.find((r) => r.id === runId) || null;
  }

  function applyEvent(type, payload) {
    if (type === 'snapshot') {
      if (payload.manager) store.manager = payload.manager;
      if (Array.isArray(payload.agents) && payload.agents.length) store.agents = payload.agents;
      if (Array.isArray(payload.runs)) store.runs = payload.runs;
      if (Array.isArray(payload.engines)) store.engines = payload.engines;
      renderAll();
      return;
    }

    const d = (payload && payload.data) ? payload.data : (payload || {});
    if (type === 'manager.changed') {
      if (d.manager) store.manager = d.manager;
      renderAll();
      return;
    }
    if (type === 'run.started') {
      upsertRun(d);
      // Auto-focus newly started runs from any chat!
      store.selectedRunId = d.id || '';
      renderAll();
      return;
    }
    if (type === 'manager.thinking' || type === 'run.synthesizing') {
      const r = findRun(d.run_id);
      if (r) {
        if (type === 'run.synthesizing') r.status = 'synthesizing';
        r.manager_thoughts = Array.isArray(r.manager_thoughts) ? r.manager_thoughts : [];
        if (d.thought && r.manager_thoughts[r.manager_thoughts.length - 1] !== d.thought) {
          r.manager_thoughts.push(d.thought);
        }
        renderAll();
      }
      return;
    }
    if (type === 'manager.plan') {
      const r = findRun(d.run_id);
      if (r) {
        r.status = 'running';
        if (d.plan_summary) r.plan_summary = d.plan_summary;
        if (Array.isArray(d.steps)) r.steps = d.steps;
        renderAll();
      }
      return;
    }
    if (type === 'agent.status') {
      const r = findRun(d.run_id);
      if (r && Array.isArray(r.steps)) {
        const st = r.steps.find((s) => s.step_id === d.step_id);
        if (st) {
          st.status = d.status || st.status;
          if (d.model) st.model = d.model;
          renderAll();
        }
      }
      return;
    }
    if (type === 'agent.thought') {
      const r = findRun(d.run_id);
      if (r && Array.isArray(r.steps)) {
        const st = r.steps.find((s) => s.step_id === d.step_id);
        if (st && d.thought) {
          st.thoughts = Array.isArray(st.thoughts) ? st.thoughts : [];
          if (st.thoughts[st.thoughts.length - 1] !== d.thought) st.thoughts.push(d.thought);
          renderAll();
        }
      }
      return;
    }
    if (type === 'agent.summary') {
      const r = findRun(d.run_id);
      if (r && Array.isArray(r.steps)) {
        const idx = r.steps.findIndex((s) => s.step_id === d.step_id);
        if (idx >= 0) {
          r.steps[idx] = Object.assign({}, r.steps[idx], d);
          renderAll();
        }
      }
      return;
    }
    if (type === 'run.completed') {
      upsertRun(d);
      if (d.source === 'board' || boardHasRun(d.id)) setTimeout(() => fetchBoard(), 400); // its card moves, the next starts
      renderAll();
      // Propagate downstream in Canvas if a Canvas Delegation Object is mounted
      views.forEach((v) => {
        if (v.canvasObjId && window.AssimilisWorld && window.AssimilisWorld.getObject) {
          const obj = window.AssimilisWorld.getObject(v.canvasObjId);
          if (obj) {
            obj.lastRunId = d.id || '';
            obj.lastSummary = d.final_summary || '';
            obj.lastOutput = d.final_output || d.final_summary || '';
            if (window.AssimilisWorld.propagateDownstreamFrom) {
              try { window.AssimilisWorld.propagateDownstreamFrom(obj.id); } catch (_) {}
            }
          }
        }
      });
    }
  }

  function ensureStream() {
    if (store.es || typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource(apiUrl('/api/agents/delegation/stream'), { withCredentials: true });
      store.es = es;
      es.onopen = () => {
        store.connected = true;
        store.retryDelay = 1200;
      };
      const evNames = [
        'snapshot', 'manager.changed', 'run.started', 'manager.thinking',
        'manager.plan', 'agent.status', 'agent.thought', 'agent.summary',
        'run.synthesizing', 'run.completed'
      ];
      evNames.forEach((name) => {
        es.addEventListener(name, (ev) => {
          try {
            const parsed = JSON.parse(ev.data || '{}');
            applyEvent(name, parsed);
          } catch (_) {}
        });
      });
      es.onerror = () => {
        store.connected = false;
        try { es.close(); } catch (_) {}
        store.es = null;
        clearTimeout(store.reconnectTimer);
        store.reconnectTimer = setTimeout(() => {
          store.retryDelay = Math.min(store.retryDelay * 1.6, 15000);
          ensureStream();
        }, store.retryDelay);
      };
    } catch (_) {
      fetchSnapshot();
    }
  }

  async function fetchSnapshot() {
    try {
      const res = await fetch(apiUrl('/api/agents/delegation/state'), { credentials: 'same-origin' });
      if (res.ok) {
        const snap = await res.json();
        applyEvent('snapshot', snap);
      }
    } catch (_) {}
  }

  // ── Indicator Pulse Updater (Core, Shell, Canvas buttons) ────────────────
  function syncIndicators() {
    const live = activeRuns();
    let workingAgents = 0;
    live.forEach((r) => {
      const busy = (r.steps || []).filter((s) => s.status === 'thinking' || s.status === 'working').length;
      workingAgents += busy || 1;
    });
    const hasLive = live.length > 0;
    indicators.forEach((btn) => {
      if (!btn || !btn.isConnected) {
        indicators.delete(btn);
        return;
      }
      btn.classList.toggle('dl-has-live', hasLive);
      let countEl = btn.querySelector('.dl-ind-count');
      if (hasLive) {
        if (!countEl) {
          countEl = document.createElement('span');
          countEl.className = 'dl-ind-count';
          btn.appendChild(countEl);
        }
        countEl.textContent = workingAgents + ' live';
        btn.title = `Delegation Hub — ${workingAgents} active right now (click to watch live thoughts)`;
      } else {
        if (countEl) countEl.remove();
        btn.title = 'Delegation Hub — pick a Manager, delegate & watch live agent thoughts';
      }
    });
  }

  // ── Rendering helpers ────────────────────────────────────────────────────
  function fmtDuration(ms) {
    const n = Number(ms || 0);
    if (!n) return '';
    return n < 1000 ? `${n}ms` : `${(n / 1000).toFixed(1)}s`;
  }

  function statusLabel(st) {
    switch (st) {
      case 'planning': return 'Manager planning…';
      case 'running': return 'Delegating live';
      case 'synthesizing': return 'Synthesizing…';
      case 'thinking': return 'Thinking…';
      case 'working': return 'Working…';
      case 'queued': return 'Queued';
      case 'done': return 'Done';
      case 'error': return 'Error';
      default: return 'Idle';
    }
  }

  function sourceLabel(src) {
    const s = String(src || 'delegation-object').toLowerCase();
    if (s === 'delegation-object') return 'Delegation Hub';
    if (s === 'canvas-delegation-object') return 'Delegation Hub · Canvas';
    if (s === 'hermes') return 'From Hermes Chat';
    if (s === 'core') return 'From Core';
    if (s.includes('canvas') || s.includes('ai')) return 'From Canvas AI';
    return 'From ' + src;
  }

  function currentRunForView() {
    if (store.selectedRunId) {
      const found = findRun(store.selectedRunId);
      if (found) return found;
    }
    return store.runs[0] || null;
  }

  function buildSkeletonHtml(view) {
    const isHud = view.mode === 'hud';
    const mgr = agentById(store.manager);
    return `
      <div class="dl-root" data-dl-view="${esc(view.id)}">
        <div class="dl-head" data-dl-head></div>
        <div class="dl-os" data-dl-os></div>
        <div class="dl-office-host" data-dl-office style="flex:1 1 auto;min-height:520px;display:none;flex-direction:column;"></div>
        <div class="dl-panel" data-dl-panel style="display:none"></div>
        <div class="dl-roster-sec" data-dl-feed-sec>
          <div class="dl-roster-bar">
            <div class="dl-cat-tabs" data-dl-cats></div>
            <span class="dl-roster-hint">Click any agent to set as Manager</span>
          </div>
          <div class="dl-roster-grid" data-dl-roster></div>
        </div>
        <div class="dl-stage" data-dl-stage data-dl-feed-sec></div>
        <form class="dl-composer" data-dl-form data-dl-feed-sec>
          <div class="dl-composer-meta">
            <span data-dl-composer-mgr>Manager: <strong>${esc(mgr.label)}</strong></span>
            <span>·</span>
            <label style="display:inline-flex;align-items:center;gap:5px">
              Route:
              <select class="dl-target-select" data-dl-pin aria-label="Delegation routing mode"></select>
            </label>
          </div>
          <div class="dl-missions" data-dl-missions>${missionsHtml()}</div>
          <div class="dl-composer-row">
            <label class="dl-goal-toggle" title="Goal mode: the task goes on the Board and the agents keep working, round after round, until it is done">
              <input type="checkbox" data-dl-goal> Goal
            </label>
            <textarea class="dl-input" data-dl-input rows="1" placeholder="Ask ${esc(mgr.label)} to plan &amp; delegate across your agents…" aria-label="Delegation prompt"></textarea>
            <button type="submit" class="dl-send-btn" data-dl-send>Delegate</button>
          </div>
        </form>
      </div>
    `;
  }

  function renderView(view) {
    const root = view.container && view.container.querySelector('.dl-root');
    if (!root) return;

    const mgr = agentById(store.manager);
    const run = currentRunForView();
    const liveList = activeRuns();

    // 1. Header
    const headEl = root.querySelector('[data-dl-head]');
    if (headEl) {
      let stCls = '';
      let stTxt = 'Idle';
      if (liveList.length > 0) {
        stCls = 'is-live';
        stTxt = run ? statusLabel(run.status) : `${liveList.length} live`;
      } else if (run) {
        stCls = run.status === 'error' ? 'is-error' : 'is-done';
        stTxt = statusLabel(run.status);
      }
      const mcLink = `<a href="/delegation" class="dl-btn-sm" style="text-decoration:none;border-color:rgba(34,211,238,0.45);color:#7dd3fc" title="Open Dedicated Full-Screen Mission Control, ICM Workbench &amp; Git CLI">Mission Control ↗</a>`;
      const hudBtns = view.mode === 'hud'
        ? mcLink
          + `${window.AssimilisWorld && window.AssimilisWorld.spawnObject ? '<button type="button" class="dl-btn-sm" data-dl-act="pin-canvas" title="Place a Delegation Object on your Canvas">+ Canvas</button>' : ''}`
          + `<button type="button" class="dl-btn-sm" data-dl-act="wide" title="Toggle wide view">${hudWide ? 'Compact' : 'Wide'}</button>`
          + `<button type="button" class="dl-btn-sm" data-dl-act="close-hud" aria-label="Close Delegation Hub">×</button>`
        : mcLink + `<button type="button" class="dl-btn-sm" data-dl-act="refresh" title="Refresh live state">Refresh</button>`;

      const modeBtn = (key, label) => `<button type="button" class="${view.displayMode === key ? 'on' : ''}" aria-pressed="${view.displayMode === key}" data-dl-mode="${key}">${label}</button>`;
      const viewToggle = `<div class="dl-view-switch" role="group" aria-label="Delegation view">${window.AssimilisCommandOffice ? modeBtn('office', 'Office') : ''}${modeBtn('feed', 'Feed')}${modeBtn('board', 'Board')}${modeBtn('routines', 'Routines')}</div>`;
      headEl.innerHTML = `
        <div class="dl-title-wrap">
          <span class="dl-title-ico">${agentIconSvg('hub', 14)}</span>
          <span class="dl-title">Delegation Hub</span>
        </div>
        ${viewToggle}
        <span class="dl-mgr-chip" title="Current Manager agent — click any agent below to change">
          ${agentIconSvg('crown', 11)}
          ${agentIconSvg(mgr.icon || mgr.id, 12)}
          <span>Manager: ${esc(mgr.label)}</span>
        </span>
        <span class="dl-status-pill ${stCls}">
          <span class="dl-live-dot"></span>
          <span>${esc(stTxt)}</span>
        </span>
        <span class="dl-head-spacer"></span>
        <div class="dl-head-actions">${hudBtns}</div>
      `;
    }

    // 1a. The Agent OS strip: engines (green = can work now) and the swarm counter, in every view
    const osEl = root.querySelector('[data-dl-os]');
    if (osEl) osEl.innerHTML = osStripHtml();

    // 1b. Holographic Command Office, Feed, Board or Routines
    const officeHost = root.querySelector('[data-dl-office]');
    const panelEl = root.querySelector('[data-dl-panel]');
    const feedEls = root.querySelectorAll('[data-dl-feed-sec]');
    const useOffice = view.displayMode === 'office' && !!window.AssimilisCommandOffice;
    const usePanel = view.displayMode === 'board' || view.displayMode === 'routines';
    if (panelEl) {
      panelEl.style.display = usePanel ? 'flex' : 'none';
      if (usePanel) renderPanel(view, panelEl);
    }
    if (officeHost) {
      officeHost.style.display = useOffice ? 'flex' : 'none';
      feedEls.forEach((el) => { el.style.display = useOffice || usePanel ? 'none' : ''; });
      if (useOffice && !view.officeMounted) {
        window.AssimilisCommandOffice.mount(officeHost, { id: 'dl:' + view.id });
        view.officeMounted = true;
      } else if (!useOffice && view.officeMounted) {
        window.AssimilisCommandOffice.unmount('dl:' + view.id);
        officeHost.innerHTML = '';
        view.officeMounted = false;
      }
    }
    if (useOffice || usePanel) return;

    // 2. Category tabs
    const catsEl = root.querySelector('[data-dl-cats]');
    if (catsEl) {
      catsEl.innerHTML = CAT_TABS.map((c) => {
        const count = c.id === 'all'
          ? store.agents.length
          : store.agents.filter((a) => a.category === c.id).length;
        return `<button type="button" class="dl-cat-tab ${view.catFilter === c.id ? 'on' : ''}" data-dl-cat="${c.id}">${esc(c.label)} (${count})</button>`;
      }).join('');
    }

    // 3. Agent Roster (ALL agents with icon, name, Manager badge & live activity state)
    const rosterEl = root.querySelector('[data-dl-roster]');
    if (rosterEl) {
      const stepByAgent = new Map();
      if (run && Array.isArray(run.steps)) {
        run.steps.forEach((s) => stepByAgent.set(s.agent, s));
      }
      const list = view.catFilter === 'all'
        ? store.agents
        : store.agents.filter((a) => a.category === view.catFilter);

      rosterEl.innerHTML = list.map((ag) => {
        const isMgr = ag.id === store.manager;
        const st = stepByAgent.get(ag.id);
        const stName = st ? st.status : '';
        const isActive = stName === 'thinking' || stName === 'working' || stName === 'queued';
        const isDone = stName === 'done';
        const isErr = stName === 'error';
        const cls = [
          'dl-agent-chip',
          isMgr ? 'is-manager' : '',
          isActive ? 'is-active' : '',
          isDone ? 'is-done' : '',
          isErr ? 'is-error' : ''
        ].filter(Boolean).join(' ');
        const stateBadge = isActive
          ? `<span class="dl-badge-state">${esc(stName === 'thinking' ? 'Thinking' : stName === 'queued' ? 'Queued' : 'Working')}</span>`
          : (isDone ? '<span class="dl-badge-state">Done</span>' : (isErr ? '<span class="dl-badge-state">Err</span>' : ''));
        return `
          <button type="button" class="${cls}" data-dl-agent="${esc(ag.id)}" style="--ag-accent:${esc(ag.accent || '#c084fc')}" title="${esc(ag.label)} — ${esc(ag.info || '')}${isMgr ? ' (Current Manager)' : ' (Click to select as Manager)'}">
            <span class="dl-ag-ico">${agentIconSvg(ag.icon || ag.id, 13)}</span>
            <span class="dl-ag-name">${esc(ag.label)}</span>
            ${ag.multi_agent ? '<span class="dl-badge-multi" title="Multi-agent workspace">MULTI</span>' : ''}
            ${isMgr ? '<span class="dl-badge-mgr">MGR</span>' : ''}
            ${stateBadge}
          </button>
        `;
      }).join('');
    }

    // 4. Live Stage (Run Switcher + Manager Thoughts + Agent Cards + Final Synthesis)
    const stageEl = root.querySelector('[data-dl-stage]');
    if (stageEl) {
      if (!run) {
        stageEl.innerHTML = `
          <div class="dl-empty">
            <div style="color:var(--core-glow,#c084fc)">${agentIconSvg('hub', 32)}</div>
            <h4>Live Multi-Agent Delegation Ready</h4>
            <p>
              Pick any of your <strong>${store.agents.length} agents</strong> above as the <strong>Manager</strong> (currently <strong>${esc(mgr.label)}</strong>), then send a prompt below — or delegate from <strong>any chat</strong> in Assimilis.
              You'll watch the Manager's plan, each agent's live thoughts, and a crisp summary of the work they complete.
            </p>
          </div>
        `;
      } else {
        const runMgr = agentById(run.manager || store.manager);
        const runOptions = store.runs.map((r) => {
          const badge = (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing') ? '● LIVE · ' : '';
          const txt = String(r.prompt || 'Delegation').slice(0, 62);
          return `<option value="${esc(r.id)}" ${r.id === run.id ? 'selected' : ''}>${esc(badge + txt)} (${esc(r.manager_label || r.manager)})</option>`;
        }).join('');

        const steps = Array.isArray(run.steps) ? run.steps : [];
        const flowNodes = steps.map((s) => {
          const ag = agentById(s.agent);
          return `<span class="dl-flow-node" style="border-color:${esc(ag.accent || '#38bdf8')}55">${agentIconSvg(ag.icon || ag.id, 11)} ${esc(s.agent_label || ag.label)}</span>`;
        }).join('');

        const mgrThoughts = Array.isArray(run.manager_thoughts) ? run.manager_thoughts : [];
        const runIsLive = run.status === 'planning' || run.status === 'running' || run.status === 'synthesizing';

        const stepsHtml = steps.map((s) => {
          const ag = agentById(s.agent);
          const sLive = s.status === 'thinking' || s.status === 'working' || s.status === 'queued';
          const sCls = s.status === 'error' ? 'is-error' : (sLive ? 'is-working' : '');
          const pillCls = sLive ? 'is-live' : (s.status === 'error' ? 'is-error' : 'is-done');
          const thoughts = Array.isArray(s.thoughts) ? s.thoughts : [];
          const dur = fmtDuration(s.elapsed_ms);
          const mediaHtml = s.media_url
            ? (s.media_kind === 'video'
              ? `<video class="dl-media-preview" src="${esc(s.media_url)}" controls muted playsinline></video>`
              : `<img class="dl-media-preview" src="${esc(s.media_url)}" alt="${esc(s.agent_label || ag.label)} output">`)
            : '';
          const openBtn = (s.url || ag.url)
            ? `<button type="button" class="dl-btn-sm" data-dl-open-agent="${esc(ag.id)}">Open</button>`
            : '';
          return `
            <div class="dl-card dl-step-card ${sCls}" data-dl-step="${esc(s.step_id)}" data-dl-step-agent="${esc(s.agent)}" style="--ag-accent:${esc(ag.accent || '#38bdf8')}">
              <div class="dl-card-head">
                <span class="dl-ag-ico" style="color:${esc(ag.accent || '#38bdf8')}">${agentIconSvg(ag.icon || ag.id, 13)}</span>
                <span class="dl-card-title">${esc(s.agent_label || ag.label)}</span>
                ${s.model ? `<span class="dl-model-tag" title="Model used">${esc(s.model)}</span>` : ''}
                <span class="dl-status-pill ${pillCls}"><span class="dl-live-dot"></span><span>${esc(statusLabel(s.status))}${dur ? ' · ' + dur : ''}</span></span>
                <span class="dl-head-spacer"></span>
                ${openBtn}
              </div>
              <div class="dl-task-line"><strong>Task:</strong> ${esc(s.task || '')}</div>
              ${thoughts.length ? `
                <details class="dl-thoughts" open>
                  <summary>Thoughts (${thoughts.length})</summary>
                  <ul class="dl-thoughts-list">${thoughts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
                </details>
              ` : ''}
              ${s.summary ? `
                <div class="dl-summary-box">
                  <div class="dl-summary-label">${s.ok === false ? 'Error Summary' : 'Work Summary'}</div>
                  <div>${esc(s.summary)}</div>
                </div>
              ` : ''}
              ${mediaHtml}
              ${s.output && s.output !== s.summary ? `
                <details class="dl-output-details">
                  <summary>View full output</summary>
                  <pre class="dl-output-pre">${esc(s.output)}</pre>
                </details>
              ` : ''}
            </div>
          `;
        }).join('');

        const finalCardHtml = (run.final_summary || run.final_output) && !runIsLive ? `
          <div class="dl-card dl-card-final">
            <div class="dl-card-head">
              <span class="dl-ag-ico" style="color:#34d399">${agentIconSvg('crown', 13)}</span>
              <span class="dl-card-title">${esc(runMgr.label)} · Final Summary</span>
              ${run.elapsed_ms ? `<span class="dl-source-tag">${esc(fmtDuration(run.elapsed_ms))}</span>` : ''}
              <span class="dl-head-spacer"></span>
              <button type="button" class="dl-btn-sm" data-dl-copy="final">Copy</button>
            </div>
            <div class="dl-summary-box">${esc(run.final_summary || '')}</div>
            ${run.final_output && run.final_output !== run.final_summary ? `
              <details class="dl-output-details" open>
                <summary>Combined result</summary>
                <pre class="dl-output-pre">${esc(run.final_output)}</pre>
              </details>
            ` : ''}
          </div>
        ` : '';

        stageEl.innerHTML = `
          <div class="dl-run-bar">
            <select class="dl-run-select" data-dl-run-select aria-label="Select delegation run">${runOptions}</select>
            <span class="dl-source-tag">${esc(sourceLabel(run.source))}</span>
          </div>

          <div class="dl-card dl-card-manager">
            <div class="dl-card-head">
              <span class="dl-ag-ico" style="color:${esc(runMgr.accent || '#c084fc')}">${agentIconSvg(runMgr.icon || runMgr.id, 13)}</span>
              <span class="dl-card-title">${esc(runMgr.label)}</span>
              <span class="dl-badge-mgr">Manager</span>
              <span class="dl-status-pill ${runIsLive ? 'is-live' : (run.status === 'error' ? 'is-error' : 'is-done')}">
                <span class="dl-live-dot"></span><span>${esc(statusLabel(run.status))}</span>
              </span>
            </div>
            <div class="dl-prompt-box">${esc(run.prompt || '')}</div>
            ${steps.length ? `
              <div class="dl-flow-strip">
                <span class="dl-flow-node">${agentIconSvg(runMgr.icon || runMgr.id, 11)} ${esc(runMgr.label)}</span>
                <span class="dl-flow-arrow">→</span>
                ${flowNodes}
              </div>
            ` : ''}
            ${mgrThoughts.length ? `
              <details class="dl-thoughts" open>
                <summary>Manager Thoughts (${mgrThoughts.length})</summary>
                <ul class="dl-thoughts-list">${mgrThoughts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
              </details>
            ` : ''}
          </div>

          <div class="dl-steps">${stepsHtml}</div>
          ${finalCardHtml}
        `;
      }
    }

    // 5. Composer metadata (never clobber the textarea value!)
    const cmgrEl = root.querySelector('[data-dl-composer-mgr]');
    if (cmgrEl) cmgrEl.innerHTML = `Manager: <strong>${esc(mgr.label)}</strong>`;
    const inputEl = root.querySelector('[data-dl-input]');
    if (inputEl) inputEl.placeholder = `Ask ${mgr.label} to plan & delegate across your agents…`;
    const pinEl = root.querySelector('[data-dl-pin]');
    if (pinEl) {
      const curVal = view.pinAgent || 'auto';
      const opts = ['<option value="auto">Auto-delegate (Manager picks)</option>'].concat(
        store.agents.filter((a) => a.delegatable !== false).map((a) =>
          `<option value="${esc(a.id)}">Pin: ${esc(a.label)} (${esc(a.category_label || a.category)})</option>`
        )
      );
      pinEl.innerHTML = opts.join('');
      pinEl.value = curVal;
    }
    const sendBtn = root.querySelector('[data-dl-send]');
    if (sendBtn) sendBtn.disabled = !!view.sending;
  }

  // ── Agent OS: engines, swarm counter, Board, Routines, missions ─────────────
  const MISSIONS = [
    { label: 'Build', text: 'Plan and build this end to end, with tests, and show me it working: ' },
    { label: 'Fix', text: 'Find the cause of this problem, fix it and prove it is fixed: ' },
    { label: 'Research', text: 'Research this and give me a short brief with sources: ' },
    { label: 'Make money', text: 'Find one realistic way to earn from this in the next 7 days and do the first step: ' },
    { label: 'Study', text: 'Teach me this step by step, then quiz me: ' },
    { label: 'Ship', text: 'Review, test and get this ready to ship. List anything that blocks it: ' }
  ];
  const ENGINE_WORDS = { ready: 'ready', 'sign-in': 'sign in', missing: 'not installed' };

  function missionsHtml() {
    return MISSIONS.map((m, i) => `<button type="button" class="dl-mission" data-dl-mission="${i}" title="${esc(m.text)}">${esc(m.label)}</button>`).join('');
  }

  function isToday(at) {
    const t = typeof at === 'number' ? at * (at < 1e12 ? 1000 : 1) : Date.parse(at || '');
    if (!t) return false;
    const d = new Date(t), n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  }

  function swarmCounts() {
    const live = activeRuns();
    let working = 0;
    live.forEach((r) => (r.steps || []).forEach((st) => { if (['running', 'working', 'thinking'].includes(st.status)) working += 1; }));
    const done = store.runs.filter((r) => r.status === 'done' && isToday(r.completed_at)).length;
    const waiting = store.board && store.board.counts ? store.board.counts.todo || 0 : 0;
    return { working, live: live.length, done, waiting };
  }

  // External connections (MCP servers & External Objects), from assimilis-connections.js: in every view, beside the
  // engines. Each chip: the external icon, the name, an EXT tag and a status dot; the tool count is in the tooltip.
  function externalStripHtml() {
    const CONN = window.AssimilisConnections;
    const conns = CONN ? CONN.list : [];
    if (!conns.length) return '';
    return `<div class="dl-ext-row" role="list" aria-label="External connections"><span class="dl-ext-label">External</span>` + conns.map((c) => `
      <span role="listitem" class="dl-ext-chip is-${esc(c.state)}" title="${esc(CONN.title(c))}">
        <span class="dl-ext-ico">${CONN.iconSvg(13)}<i class="dl-engine-dot"></i></span>
        <span class="dl-ag-name">${esc(c.name)}</span>
        <span class="dl-badge-ext">EXT</span>
      </span>`).join('') + `</div>`;
  }

  function osStripHtml() {
    const engines = store.engines.length ? store.engines : [{ id: 'hermes', label: 'Hermes', state: 'ready', note: 'The engine every agent runs through' }];
    const dots = engines.map((e) => `<button type="button" class="dl-engine is-${esc(e.state)}" data-dl-engine="${esc(e.id)}" data-dl-state="${esc(e.state)}" title="${esc(e.label)}: ${esc(e.note || ENGINE_WORDS[e.state] || '')}"><i class="dl-engine-dot"></i>${esc(e.label)}${e.state === 'ready' ? '' : `<small>${esc(ENGINE_WORDS[e.state] || e.state)}</small>`}</button>`).join('');
    const c = swarmCounts();
    return `<div class="dl-engines" role="list" aria-label="Engines">${dots}</div>${externalStripHtml()}<span class="dl-head-spacer"></span>
      <div class="dl-swarm" role="status" aria-live="polite"><b class="${c.working ? 'on' : ''}">${c.working}</b> working <span>·</span> <b>${c.live}</b> live <span>·</span> <b>${c.done}</b> done today <span>·</span> <b>${c.waiting}</b> waiting</div>`;
  }

  function boardHasRun(runId) {
    const b = store.board;
    return !!(b && b.columns && (b.columns.running || []).some((t) => t.run_id === runId));
  }

  async function fetchBoard() {
    store.boardAt = Date.now();
    try {
      const res = await fetch(apiUrl('/api/agents/delegation/board'), { credentials: 'same-origin' });
      if (res.ok) { store.board = await res.json(); store.boardAt = Date.now(); renderAll(); }
    } catch (_) {}
  }

  async function boardPost(body) {
    const res = await postJson('/api/agents/delegation/board', body).catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
    if (res && res.columns) store.board = res;
    if (res && res.ok === false && window.AssimilisCommand && window.AssimilisCommand.activity) {
      window.AssimilisCommand.activity('Board: ' + (res.error || 'could not save'));
    }
    store.boardError = res && res.ok === false ? (res.error || 'Could not save') : '';
    renderAll();
    return res;
  }

  // A new client from the Agentsar client-delivery pack: its folder, and a card that works in it (api/packs.py).
  async function newClient(name, about, agent) {
    const res = await postJson('/api/packs', { op: 'new', id: 'client-delivery', name, about, agent: agent || 'auto' })
      .catch((err) => ({ ok: false, error: String((err && err.message) || err) }));
    if (res && res.columns) store.board = res;
    store.boardError = res && res.ok === false ? (res.error || 'Could not start the client') : '';
    if (window.AssimilisCommand && window.AssimilisCommand.activity) {
      window.AssimilisCommand.activity(res && res.ok !== false ? `Client ${name.trim()}: folder made, intake is on the Board` : 'New client: ' + store.boardError);
    }
    renderAll();
    return res;
  }

  function cardHtml(t) {
    const ag = t.agent && t.agent !== 'auto' ? agentById(t.agent) : null;
    const who = ag ? `<span class="dl-card-agent" style="--ag:${esc(ag.accent || '#a855f7')}">${agentIconSvg(ag.icon || ag.id, 11)}${esc(ag.label)}</span>`
      : '<span class="dl-card-agent">Manager picks</span>';
    const goal = t.goal ? `<span class="dl-card-goal${t.goal_met ? ' met' : ''}">${t.goal_met ? 'Goal met' : 'Goal'} · round ${Number(t.rounds) || 0}</span>` : '';
    const note = t.error ? `<p class="dl-card-note bad">${esc(t.error)}</p>` : t.summary ? `<p class="dl-card-note">${esc(t.summary)}</p>` : '';
    const btn = (act, label, extra) => `<button type="button" class="dl-btn-sm" data-dl-card="${esc(t.id)}" data-dl-card-act="${act}"${extra || ''}>${label}</button>`;
    const acts = t.status === 'running' ? btn('open', 'Watch', ` data-dl-run="${esc(t.run_id || '')}"`)
      : t.status === 'todo' ? btn('delete', 'Remove')
      : `${t.run_id ? btn('open', 'Result', ` data-dl-run="${esc(t.run_id)}"`) : ''}${btn('todo', 'Again')}${btn('delete', 'Remove')}`;
    // A pack card (a client) shows its short label; its full instructions are the tooltip. "Again" runs its next stage.
    const pack = t.workdir ? '<span class="dl-card-goal">Next stage on "Again"</span>' : '';
    const title = t.label ? `<p class="dl-card-title" title="${esc(t.title)}">${esc(t.label)}</p>` : `<p class="dl-card-title">${esc(t.title)}</p>`;
    return `<article class="dl-card is-${esc(t.status)}">${title}<div class="dl-card-meta">${who}${goal}${pack}</div>${note}<div class="dl-card-acts">${acts}</div></article>`;
  }

  function boardHtml(view) {
    if (!store.board) { if (!store.boardAt) fetchBoard(); return '<div class="dl-panel-empty">Loading the Board…</div>'; }
    const options = '<option value="auto">Manager picks</option>' + store.agents.map((a) =>
      `<option value="${esc(a.id)}"${view.boardAgent === a.id ? ' selected' : ''}>${esc(a.label)}</option>`).join('');
    return `<form class="dl-board-add" data-dl-board-form>
        <input class="dl-input" data-dl-board-title maxlength="2000" placeholder="Add a task: the agents pull it when one is free" aria-label="New task">
        <select class="dl-target-select" data-dl-board-agent aria-label="Which agent">${options}</select>
        <label class="dl-goal-toggle" title="Keep going, round after round, until the goal is met"><input type="checkbox" data-dl-board-goal> Goal mode</label>
        <button type="submit" class="dl-send-btn">Add</button>
      </form>
      <form class="dl-board-add dl-client-add" data-dl-client-form title="Agentsar client delivery: intake, SRS, proposal, build, handover, support. Each run does one stage and stops at its check.">
        <input class="dl-input" data-dl-client-name maxlength="120" placeholder="New client: their name" aria-label="New client's name">
        <input class="dl-input" data-dl-client-about maxlength="300" placeholder="What they need, in one line (optional)" aria-label="What the client needs">
        <button type="submit" class="dl-send-btn">New client</button>
      </form>
      <div class="dl-missions">${missionsHtml()}</div>
      <div data-dl-board-live>${boardLiveHtml()}</div>`;
  }

  function boardLiveHtml() {
    const cols = (store.board && store.board.columns) || {};
    const names = [['todo', 'To do'], ['running', 'Working'], ['done', 'Done'], ['failed', 'Needs you']];
    const col = ([key, label]) => {
      const cards = cols[key] || [];
      return `<section class="dl-col is-${key}"><h5>${label}<span>${cards.length}</span></h5>${cards.map(cardHtml).join('') || '<p class="dl-col-empty">Nothing here</p>'}</section>`;
    };
    return `${store.boardError ? `<p class="dl-card-note bad">${esc(store.boardError)}</p>` : ''}
      <div class="dl-cols">${names.map(col).join('')}</div>
      <p class="dl-panel-foot">Agents take up to ${Number((store.board && store.board.max_parallel)) || 2} tasks at a time; when one finishes, the next starts by itself.</p>`;
  }

  // The Board's form is drawn once (so a task being typed survives live updates); its columns redraw.
  function renderPanel(view, panelEl) {
    if (view.displayMode === 'routines') { panelEl.dataset.built = ''; panelEl.innerHTML = routinesHtml(); return; }
    const live = panelEl.querySelector('[data-dl-board-live]');
    if (panelEl.dataset.built === 'board' && live && store.board) { live.innerHTML = boardLiveHtml(); return; }
    panelEl.innerHTML = boardHtml(view);
    panelEl.dataset.built = store.board ? 'board' : '';
  }

  function when(at) {
    const t = typeof at === 'number' ? at * (at < 1e12 ? 1000 : 1) : Date.parse(at || '');
    if (!t) return '·';
    const mins = Math.round((t - Date.now()) / 60000);
    const abs = Math.abs(mins);
    const span = abs < 1 ? 'now' : abs < 60 ? `${abs} min` : abs < 1440 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} d`;
    return span === 'now' ? 'now' : mins > 0 ? `in ${span}` : `${span} ago`;
  }

  async function fetchRoutines() {
    const res = await postJson('/api/world/main', { op: 'snapshot' }).catch(() => null);
    store.routines = res && Array.isArray(res.deck) ? res.deck : (store.routines || []);
    store.routinesError = res && Array.isArray(res.deck) ? '' : 'Could not load the scheduled jobs';
    renderAll();
  }

  async function runRoutine(jobId, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Starting…'; }
    const res = await postJson('/api/crons/run', { job_id: jobId }).catch(() => ({ ok: false }));
    if (window.AssimilisCommand && window.AssimilisCommand.activity) {
      window.AssimilisCommand.activity(res && res.ok !== false ? 'Routine started' : 'Routine did not start: ' + ((res && res.error) || 'error'));
    }
    setTimeout(fetchRoutines, 1500);
  }

  function routinesHtml() {
    if (!store.routines) { fetchRoutines(); return '<div class="dl-panel-empty">Loading routines…</div>'; }
    const rows = store.routines.map((j) => {
      const state = j.running ? 'running' : !j.enabled ? 'off' : j.last_status && !/^(ok|success|done)$/i.test(j.last_status) ? 'broken' : 'idle';
      const word = { running: 'Running', off: 'Paused', broken: 'Broken', idle: 'Idle' }[state];
      return `<div class="dl-routine is-${state}"><i class="dl-engine-dot"></i><div class="dl-routine-main"><b>${esc(j.name)}</b><span>${esc(j.schedule || '')}</span></div>
        <span class="dl-routine-state">${word}</span><span class="dl-routine-when">Last ${esc(when(j.last_run))}</span><span class="dl-routine-when">Next ${esc(j.enabled ? when(j.next_run) : '·')}</span>
        <button type="button" class="dl-btn-sm" data-dl-job="${esc(j.id)}"${j.running ? ' disabled' : ''}>${j.running ? 'Running…' : 'Run now'}</button></div>`;
    }).join('');
    return `<div class="dl-routines-head"><b>Routines</b><span>Jobs that run on a schedule, by themselves</span><span class="dl-head-spacer"></span>
        <button type="button" class="dl-btn-sm" data-dl-act="routines-refresh">Refresh</button><button type="button" class="dl-btn-sm" data-dl-act="routines-manage">Add or change</button></div>
      ${store.routinesError ? `<p class="dl-card-note bad">${esc(store.routinesError)}</p>` : ''}
      <div class="dl-routines">${rows || '<p class="dl-col-empty">No routines yet. "Add or change" opens the Jobs object, where you schedule one.</p>'}</div>`;
  }

  function renderAll() {
    syncIndicators();
    views.forEach((v) => renderView(v));
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  async function selectManager(agentId, view) {
    if (!agentId) return;
    store.manager = agentId;
    renderAll();
    // If this agent has a card in the active run, scroll it into view
    if (view && view.container) {
      const card = view.container.querySelector(`[data-dl-step-agent="${CSS.escape(agentId)}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    try {
      await postJson('/api/agents/delegation/manager', { manager: agentId });
      if (window.AssimilisCommand && window.AssimilisCommand.activity) {
        window.AssimilisCommand.activity(`Delegation Manager → ${agentById(agentId).label}`);
      }
    } catch (_) {}
  }

  async function submitPrompt(view, promptText) {
    const clean = String(promptText || '').trim();
    if (!clean || view.sending) return;
    const goalBox = view.container && view.container.querySelector('[data-dl-goal]');
    if (goalBox && goalBox.checked) {  // Goal mode: onto the Board, where the agents keep at it until it is met
      goalBox.checked = false;
      view.displayMode = 'board';
      boardPost({ op: 'add', title: clean, agent: view.pinAgent || 'auto', goal: true });
      renderView(view);
      return;
    }
    view.sending = true;
    renderView(view);
    try {
      const payload = {
        prompt: clean,
        manager: store.manager,
        source: view.mode === 'canvas' ? 'canvas-delegation-object' : 'delegation-object'
      };
      if (view.pinAgent && view.pinAgent !== 'auto') {
        payload.agents = [view.pinAgent];
      }
      const res = await postJson('/api/agents/delegation/run', payload);
      if (res && res.run) {
        upsertRun(res.run);
        store.selectedRunId = res.run.id;
      }
      if (window.AssimilisCommand && window.AssimilisCommand.activity) {
        window.AssimilisCommand.activity(`${agentById(store.manager).label} is delegating…`);
      }
    } catch (err) {
      if (window.AssimilisCommand && window.AssimilisCommand.activity) {
        window.AssimilisCommand.activity('Delegation failed: ' + ((err && err.message) || err));
      }
    } finally {
      view.sending = false;
      renderAll();
    }
  }

  function bindViewEvents(view) {
    const root = view.container.querySelector('.dl-root');
    if (!root) return;

    root.addEventListener('click', (e) => {
      const modeBtn = e.target.closest('[data-dl-mode]');
      if (modeBtn) {
        const want = modeBtn.dataset.dlMode;
        view.displayMode = ['office', 'feed', 'board', 'routines'].includes(want) ? want : 'feed';
        if (want === 'board') fetchBoard();
        if (want === 'routines') fetchRoutines();
        renderView(view);
        return;
      }
      const mission = e.target.closest('[data-dl-mission]');
      if (mission) {
        const m = MISSIONS[Number(mission.dataset.dlMission)];
        const box = root.querySelector(view.displayMode === 'board' ? '[data-dl-board-title]' : '[data-dl-input]');
        if (m && box) { box.value = m.text; box.focus(); }
        return;
      }
      const cardBtn = e.target.closest('[data-dl-card]');
      if (cardBtn) {
        const act = cardBtn.dataset.dlCardAct;
        if (act === 'open') {
          store.selectedRunId = cardBtn.dataset.dlRun || '';
          view.displayMode = 'feed';
          renderView(view);
        } else {
          boardPost({ op: 'move', id: cardBtn.dataset.dlCard, status: act });
        }
        return;
      }
      const jobBtn = e.target.closest('[data-dl-job]');
      if (jobBtn) {
        runRoutine(jobBtn.dataset.dlJob, jobBtn);
        return;
      }
      const engBtn = e.target.closest('[data-dl-engine]');
      if (engBtn && engBtn.dataset.dlState !== 'ready' && window.AssimilisWorld && window.AssimilisWorld.mainOpen) {
        window.AssimilisWorld.mainOpen('agents');  // where the agent CLIs are installed and signed in
        return;
      }
      const catBtn = e.target.closest('[data-dl-cat]');
      if (catBtn) {
        view.catFilter = catBtn.dataset.dlCat || 'all';
        renderView(view);
        return;
      }
      const agBtn = e.target.closest('[data-dl-agent]');
      if (agBtn) {
        selectManager(agBtn.dataset.dlAgent, view);
        return;
      }
      const openBtn = e.target.closest('[data-dl-open-agent]');
      if (openBtn) {
        const ag = agentById(openBtn.dataset.dlOpenAgent);
        if (window.AssimilisCommand && window.AssimilisCommand.openAgent) {
          window.AssimilisCommand.openAgent(ag);
        } else if (ag && ag.url) {
          window.open(ag.url, '_blank', 'noopener');
        }
        return;
      }
      const copyBtn = e.target.closest('[data-dl-copy]');
      if (copyBtn) {
        const run = currentRunForView();
        const txt = run ? (run.final_output || run.final_summary || '') : '';
        if (txt && navigator.clipboard) {
          navigator.clipboard.writeText(txt).then(() => {
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
          }).catch(() => {});
        }
        return;
      }
      const actBtn = e.target.closest('[data-dl-act]');
      if (actBtn) {
        const act = actBtn.dataset.dlAct;
        if (act === 'close-hud') closeHud();
        else if (act === 'wide') {
          hudWide = !hudWide;
          if (hudBackdrop) {
            const panel = hudBackdrop.querySelector('.dl-hud-panel');
            if (panel) panel.classList.toggle('is-wide', hudWide);
          }
          renderView(view);
        } else if (act === 'refresh') {
          fetchSnapshot();
        } else if (act === 'pin-canvas' && window.AssimilisWorld && window.AssimilisWorld.spawnObject) {
          window.AssimilisWorld.spawnObject('delegation');
          closeHud();
        } else if (act === 'routines-manage' && window.AssimilisWorld && window.AssimilisWorld.mainOpen) {
          window.AssimilisWorld.mainOpen('tasks');
        } else if (act === 'routines-refresh') {
          fetchRoutines();
        }
      }
    });

    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-dl-run-select]')) {
        store.selectedRunId = e.target.value || '';
        renderAll();
      } else if (e.target.matches('[data-dl-pin]')) {
        view.pinAgent = e.target.value || 'auto';
      }
    });

    root.addEventListener('submit', (e) => {
      const cf = e.target.closest('[data-dl-client-form]');
      if (cf) {
        e.preventDefault();
        const name = cf.querySelector('[data-dl-client-name]');
        const about = cf.querySelector('[data-dl-client-about]');
        if (!name || !name.value.trim()) return;
        const agentSel = root.querySelector('[data-dl-board-agent]');
        newClient(name.value, about ? about.value : '', agentSel ? agentSel.value : 'auto').then((res) => {
          if (res && res.ok !== false) { name.value = ''; if (about) about.value = ''; }
        });
        return;
      }
      const bf = e.target.closest('[data-dl-board-form]');
      if (!bf) return;
      e.preventDefault();
      const title = bf.querySelector('[data-dl-board-title]');
      const agent = bf.querySelector('[data-dl-board-agent]');
      const goal = bf.querySelector('[data-dl-board-goal]');
      if (!title || !title.value.trim()) return;
      view.boardAgent = agent ? agent.value : 'auto';
      boardPost({ op: 'add', title: title.value, agent: view.boardAgent, goal: !!(goal && goal.checked) });
      title.value = '';
    });

    const form = root.querySelector('[data-dl-form]');
    const input = root.querySelector('[data-dl-input]');
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          const val = input.value;
          input.value = '';
          submitPrompt(view, val);
        }
      });
    }
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!input) return;
        const val = input.value;
        input.value = '';
        submitPrompt(view, val);
      });
    }
  }

  // External connections come from assimilis-connections.js (shared with Mission Control); load it once, on first mount.
  let connWired = false;
  function wireConnections() {
    if (connWired) return;
    connWired = true;
    const start = () => {
      if (!window.AssimilisConnections) return;
      window.AssimilisConnections.subscribe(() => views.forEach((v) => renderView(v)));
      window.AssimilisConnections.watch(30000);
    };
    if (window.AssimilisConnections) return start();
    const s = document.createElement('script');
    s.src = apiUrl('/static/assimilis-connections.js?v=4.5.1');
    s.onload = start;
    document.head.appendChild(s);
  }

  function mountInto(container, opts) {
    if (!container) return null;
    wireConnections();
    const id = (opts && opts.id) || ('dlv_' + Math.random().toString(36).slice(2, 9));
    const existing = views.get(id);
    if (existing) views.delete(id);

    const view = {
      id,
      container,
      mode: (opts && opts.mode) || 'canvas',
      canvasObjId: (opts && opts.canvasObjId) || '',
      displayMode: window.AssimilisCommandOffice ? 'office' : 'feed',
      officeMounted: false,
      catFilter: 'all',
      pinAgent: 'auto',
      sending: false
    };
    views.set(id, view);
    container.innerHTML = buildSkeletonHtml(view);
    bindViewEvents(view);
    renderView(view);
    ensureStream();
    if (!store.connected && store.runs.length === 0) fetchSnapshot();
    if (!store.boardAt) fetchBoard();  // the swarm counter's "waiting" comes from the Board
    return view;
  }

  // ── Canvas Object Interface (`type: 'delegation'`) ───────────────────────
  function defaultData(extra) {
    return Object.assign({
      title: 'Delegation Hub',
      manager: store.manager || 'hermes',
      lastRunId: '',
      lastSummary: '',
      lastOutput: ''
    }, extra || {});
  }

  function buildBodyHtml(obj) {
    return `<div class="dl-canvas-host" id="dl-host-${esc(obj.id)}" style="height:100%;min-height:420px;"></div>`;
  }

  function mount(obj) {
    if (!obj || !obj.id) return;
    const host = document.getElementById('dl-host-' + obj.id);
    if (!host) return;
    mountInto(host, { id: 'canvas:' + obj.id, mode: 'canvas', canvasObjId: obj.id });
  }

  function unmount(objId) {
    const vid = 'canvas:' + objId;
    if (window.AssimilisCommandOffice) window.AssimilisCommandOffice.unmount('dl:' + vid);
    views.delete(vid);
  }

  function outputText(obj) {
    const run = (obj && obj.lastRunId && findRun(obj.lastRunId)) || store.runs[0];
    if (run && (run.final_output || run.final_summary)) {
      return run.final_output || run.final_summary;
    }
    return (obj && (obj.lastOutput || obj.lastSummary)) || '';
  }

  function receiveInput(obj, promptText) {
    const view = views.get('canvas:' + (obj && obj.id));
    if (view && promptText) {
      submitPrompt(view, promptText);
    }
  }

  // ── Floating Core / HUD Panel Interface ──────────────────────────────────
  function ensureHud() {
    if (hudBackdrop && hudBackdrop.isConnected) return hudBackdrop;
    hudBackdrop = document.createElement('div');
    hudBackdrop.id = 'asDelegHud';
    hudBackdrop.className = 'dl-hud-backdrop hidden';
    hudBackdrop.innerHTML = '<div class="dl-hud-panel" role="dialog" aria-label="Assimilis Delegation Hub"></div>';
    document.body.appendChild(hudBackdrop);
    const panel = hudBackdrop.querySelector('.dl-hud-panel');
    mountInto(panel, { id: 'hud:global', mode: 'hud' });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && hudBackdrop && !hudBackdrop.classList.contains('hidden')) {
        closeHud();
      }
    });
    return hudBackdrop;
  }

  function openHud(opts) {
    const bd = ensureHud();
    bd.classList.remove('hidden');
    if (opts && opts.runId) store.selectedRunId = opts.runId;
    renderAll();
    const input = bd.querySelector('[data-dl-input]');
    if (input && (!opts || opts.focus !== false)) {
      setTimeout(() => { try { input.focus(); } catch (_) {} }, 40);
    }
  }

  function closeHud() {
    if (hudBackdrop) hudBackdrop.classList.add('hidden');
  }

  function toggleHud() {
    if (hudBackdrop && !hudBackdrop.classList.contains('hidden')) closeHud();
    else openHud();
  }

  function bindIndicator(btnEl) {
    if (!btnEl) return;
    if (!btnEl.querySelector('.dl-ind-dot')) {
      const dot = document.createElement('span');
      dot.className = 'dl-ind-dot';
      dot.setAttribute('aria-hidden', 'true');
      btnEl.insertBefore(dot, btnEl.firstChild);
    }
    indicators.add(btnEl);
    ensureStream();
    syncIndicators();
  }

  // Bridge for any client-side chat (Canvas AI, the coding CLIs, Bot HQ, etc.) to emit live status/thoughts
  function reportEvent(payload) {
    return postJson('/api/agents/delegation/event', payload || {}).catch(() => null);
  }

  // Refresh state when tab returns to foreground
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (views.size > 0 || indicators.size > 0)) {
      ensureStream();
      fetchSnapshot();
    }
  });

  window.AssimilisDelegation = {
    // Canvas object API
    defaultData,
    buildBodyHtml,
    mount,
    unmount,
    outputText,
    receiveInput,
    // Floating Core / HUD API
    openHud,
    closeHud,
    toggleHud,
    bindIndicator,
    // Programmatic API & telemetry bridge
    selectManager: (id) => selectManager(id, null),
    reportEvent,
    refresh: fetchSnapshot,
    agentIconSvg,
    getState: () => ({
      manager: store.manager,
      agents: store.agents.slice(),
      runs: store.runs.slice(),
      activeCount: activeRuns().length
    })
  };
})();
