/* ============================================================================
   Assimilis V4 — J.A.R.V.I.S. Holographic AI Command Office
   (`window.AssimilisCommandOffice`)

   Interactive 2.5D/3D isometric holographic floorplan & multi-agent command
   centre powering:
     1. Main Object (`type: 'main'`, `mainView: 'office'`) in Assimilis World
     2. Delegation Hub Canvas Object (`type: 'delegation'`) & Floating HUD

   Strictly aligned with AGENTS.md:
     - Zero external frontend framework dependencies (pure vanilla JS + HiDPI 2.5D/3D Canvas)
     - Respects all 4 Core themes (violet, cyan, amber, flat graphite)
     - Respects prefers-reduced-motion & pauses drawing when hidden
     - Driven by real Assimilis backend APIs (agent_registry, agent_delegation SSE,
       world_vault, gdrive_memory, world_main, cli_installer)
   ============================================================================ */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisCommandOffice) return;

  const TAU = Math.PI * 2;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const FALLBACK_AGENTS = [
    { id: 'hermes',      label: 'Hermes',      icon: 'hermes',      accent: '#a855f7', category: 'coding',   multi_agent: true,  url: '../sessions' },
    { id: 'opencode',    label: 'OpenCode',    icon: 'opencode',    accent: '#38bdf8', category: 'coding',   multi_agent: false, url: '../opencode/' },
    { id: 't3code',      label: 'T3 Code',     icon: 't3code',      accent: '#22d3ee', category: 'coding',   multi_agent: true,  url: '../t3code/' },
    { id: 'bothq',       label: 'Bot HQ',      icon: 'bothq',       accent: '#818cf8', category: 'coding',   multi_agent: true,  url: '../bothq' },
    { id: 'openmausbot', label: 'OpenMausBot', icon: 'mausbot',     accent: '#c084fc', category: 'personal', multi_agent: true,  url: '../mausbot/' },
    { id: 'botkit',      label: 'Bot Kit',     icon: 'botkit',      accent: '#fb923c', category: 'personal', multi_agent: true,  url: '../botkit' },
    { id: 'opendesign',  label: 'Open Design', icon: 'opendesign',  accent: '#ec4899', category: 'design',   multi_agent: false, url: '../design/' },
    { id: 'companion',   label: 'Companion',   icon: 'companion',   accent: '#f472b6', category: 'personal', multi_agent: false, url: '' }
  ];

  // ── Office layout: any number of agents, and the subagents they spawn ────
  // The floor holds up to FLOOR_MAX pods in rows round the Manager Core: a back row, one pod each side of the core,
  // a front row. With more agents than that, the floor shows who matters now (the Manager, the agents at work, a
  // pinned pod) and everyone else waits in the Standby dock above the floor: one small chip per agent, grouped by
  // category, scrolling, so a hundred agents stay readable. Click a chip to bring that agent onto the floor.
  // Pods glide to their new place when an agent starts or stops.
  // A subagent an agent spawns (a Hermes subagent, a Bot HQ bot, a handed-on run of the same agent) orbits its
  // parent's pod as a satellite; another agent handed work by an agent gets a violet spawn link from it.
  const FLOOR_MAX = 12;
  const ROW_BACK_Z = -2.6;
  const ROW_FRONT_Z = 2.8;
  const SIDE_POS = [{ x: -2.55, z: 0.15 }, { x: 2.55, z: 0.15 }];
  const SAT_MAX = 8;               // satellites drawn per pod; the rest show as "+N"
  const ACTIVE_STATES = new Set(['working', 'thinking', 'queued', 'awaiting_approval', 'planning', 'synthesizing']);

  // Floor spots for n pods (n <= FLOOR_MAX): sides from 7 pods up, the rest split between the rows, centred.
  function floorSpots(n) {
    const sides = n >= 7 ? 2 : 0;
    const rest = n - sides;
    const back = Math.min(5, Math.ceil(rest / 2));
    const front = Math.min(5, rest - back);
    const row = (k, z, gap) => Array.from({ length: k }, (_, i) => ({ x: (i - (k - 1) / 2) * gap, z }));
    return row(back, ROW_BACK_Z, 1.2).concat(SIDE_POS.slice(0, sides)).concat(row(front, ROW_FRONT_Z, 1.5));
  }

  // Places every pod: sets x, z, scale and docked (true = shown in the Standby dock, not on the floor).
  function layoutPods(inst, pods) {
    const all = Array.from(pods.values());
    let floor = all;
    let dock = [];
    if (all.length > FLOOR_MAX) {
      const rank = (p) => (p.agent.id === inst.pinnedPodId ? 0 : p.agent.id === live.manager ? 1
        : (p.status === 'awaiting_approval' ? 2 : ACTIVE_STATES.has(p.status) || p.subs.length ? 3 : p.status === 'error' ? 4 : 9));
      // Stable: registry order within the same rank, so pods do not shuffle while they work.
      const order = all.map((p, i) => ({ p, i })).sort((u, v) => rank(u.p) - rank(v.p) || u.i - v.i);
      const onFloor = new Set(order.slice(0, FLOOR_MAX).filter((o) => rank(o.p) < 9).map((o) => o.p));
      // Free spots go to the first idle agents in registry order, so the floor is never half empty.
      for (const p of all) { if (onFloor.size >= FLOOR_MAX) break; onFloor.add(p); }
      floor = all.filter((p) => onFloor.has(p));
      dock = all.filter((p) => !onFloor.has(p));
    }
    const spots = floorSpots(floor.length);
    const k = reducedMotion() ? 1 : 0.14;
    if (!inst.podPos) inst.podPos = new Map();
    floor.forEach((p, i) => {
      const tgt = spots[i];
      const cur = inst.podPos.get(p.agent.id) || tgt;
      const nx = cur.x + (tgt.x - cur.x) * k;
      const nz = cur.z + (tgt.z - cur.z) * k;
      inst.podPos.set(p.agent.id, { x: nx, z: nz });
      live.layout.set(p.agent.id, { x: nx, z: nz });
      Object.assign(p, { x: nx, z: nz, scale: 1, docked: false });
    });
    dock.forEach((p) => { p.docked = true; inst.podPos.delete(p.agent.id); live.layout.delete(p.agent.id); });
    return dock;
  }

  // The Standby dock: a chip per agent off the floor (grouped by category) plus the roster counts.
  function syncDock(inst, scene) {
    const el = inst.root.querySelector('[data-hco-standby]');
    if (!el) return;
    let active = 0;
    let subs = 0;
    scene.pods.forEach((p) => {
      if (ACTIVE_STATES.has(p.status)) active += 1;
      subs += p.subs.filter((x) => ACTIVE_STATES.has(x.status)).length;
    });
    const dock = scene.dock.slice();
    const cats = new Map();
    dock.forEach((p) => { const c = p.agent.category_label || p.agent.category || 'Agents'; if (!cats.has(c)) cats.set(c, []); cats.get(c).push(p); });
    const key = [scene.pods.size, active, subs, inst.dockOpen ? 1 : 0].concat(dock.map((p) => p.agent.id + ':' + p.status)).join('|');
    if (inst.lastDockKey === key) return;
    inst.lastDockKey = key;
    const counts = `<span class="hco-dock-count"><b>${scene.pods.size}</b> agents · <b>${active}</b> active · <b>${subs}</b> subagents</span>`;
    if (!dock.length) {
      el.innerHTML = `<div class="hco-dock-head">${counts}</div>`;
      el.classList.remove('has-chips');
      return;
    }
    const chips = Array.from(cats.entries()).map(([cat, list]) => `
      <span class="hco-dock-cat">${esc(cat)}</span>
      ${list.map((p) => `<button type="button" class="hco-dock-chip is-${esc(p.status)}" data-hco-dock-agent="${esc(p.agent.id)}"
          title="${esc(p.agent.label)} · ${esc(p.status)}: bring onto the floor"><i style="background:${esc(ACTIVE_STATES.has(p.status) ? statusColor(p.status, currentTheme()) : (p.agent.accent || '#a855f7'))}"></i>${esc(p.agent.label)}</button>`).join('')}`).join('');
    el.classList.add('has-chips');
    el.innerHTML = `
      <div class="hco-dock-head">
        ${counts}
        <button type="button" class="hco-dock-toggle" data-hco-dock-toggle aria-expanded="${inst.dockOpen ? 'true' : 'false'}">Standby ${dock.length} ${inst.dockOpen ? '▴' : '▾'}</button>
      </div>
      <div class="hco-dock-chips" ${inst.dockOpen ? '' : 'hidden'}>${chips}</div>`;
  }

  const LOCAL_TOWER_POS = { x: -4.45, z: -0.35 };
  const CLOUD_SPIRE_POS = { x:  4.45, z: -0.35 };

  // ── Theme Palettes (strictly honoring Violet / Cyan / Amber / flat Graphite) ──
  function currentTheme() {
    const t = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
    if (t === 'cyan') {
      return {
        name: 'cyan', flat: false,
        grid: 'rgba(56, 189, 248, 0.14)', ring: 'rgba(56, 189, 248, 0.34)',
        primary: '#38bdf8', secondary: '#22d3ee', coreGlow: 'rgba(56, 189, 248, 0.48)',
        text: '#eefaff', muted: 'rgba(186, 230, 253, 0.72)'
      };
    }
    if (t === 'amber') {
      return {
        name: 'amber', flat: false,
        grid: 'rgba(251, 191, 36, 0.14)', ring: 'rgba(251, 191, 36, 0.35)',
        primary: '#fbbf24', secondary: '#fb923c', coreGlow: 'rgba(251, 191, 36, 0.45)',
        text: '#fffbeb', muted: 'rgba(254, 243, 199, 0.72)'
      };
    }
    if (t === 'graphite') {
      return {
        name: 'graphite', flat: true,
        grid: 'rgba(148, 154, 166, 0.14)', ring: 'rgba(148, 154, 166, 0.34)',
        primary: '#7aa7ee', secondary: '#9aa1ad', coreGlow: 'rgba(122, 167, 238, 0.0)',
        text: '#f1f3f5', muted: '#9aa1ad'
      };
    }
    return {
      name: 'violet', flat: false,
      grid: 'rgba(192, 132, 252, 0.14)', ring: 'rgba(192, 132, 252, 0.34)',
      primary: '#c084fc', secondary: '#38bdf8', coreGlow: 'rgba(192, 132, 252, 0.5)',
      text: '#f5f0ff', muted: 'rgba(221, 214, 254, 0.72)'
    };
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // Real Agent Live GUI URLs & Canvas Object `spawnApp` IDs (1-to-1 with APP_SPECS)
  const AGENT_GUI_META = {
    hermes:      { guiPath: '/hermes-ui/',  altPath: '/hermes-tui', altLabel: 'TUI', appId: 'hermes-ui' },
    opencode:    { guiPath: '/opencode/',   appId: 'opencode' },
    t3code:      { guiPath: '/t3code/',     appId: 't3code' },
    bothq:       { guiPath: '/bothq',       appId: 'all-agents-in-one' },
    openmausbot: { guiPath: '/mausbot/',    appId: 'openmausbot' },
    botkit:      { guiPath: '/botkit',      appId: 'botkit' },
    opendesign:  { guiPath: '/design/',     appId: 'opendesign' },
    companion:   { guiPath: '/companion/',  appId: '' }
  };

  function agentGuiUrl(agentId, useAlt) {
    const meta = AGENT_GUI_META[agentId] || AGENT_GUI_META.hermes;
    const path = (useAlt && meta.altPath) ? meta.altPath : meta.guiPath;
    return apiOrigin() + path;
  }

  function spawnAgentCanvasObject(agentId) {
    const meta = AGENT_GUI_META[agentId];
    if (window.AssimilisWorld) {
      if (meta && meta.appId && typeof window.AssimilisWorld.spawnApp === 'function') {
        window.AssimilisWorld.spawnApp(meta.appId);
        return true;
      }
      if (agentId === 'companion' && typeof window.AssimilisWorld.spawnObject === 'function') {
        window.AssimilisWorld.spawnObject('ai', undefined, undefined, { title: 'Companion' });
        return true;
      }
    }
    const url = agentGuiUrl(agentId, false);
    if (url) window.open(url, '_blank', 'noopener');
    return false;
  }

  // ── API Helpers (dynamic X-Hermes-CSRF-Token bootstrap + 403 retry) ──────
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
  const apiUrl = (path) => apiOrigin() + path;

  let cachedCsrf = '';
  let csrfFetchPromise = null;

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
      if (window.opener && window.opener.__HERMES_CONFIG__ && window.opener.__HERMES_CONFIG__.csrfToken) {
        return String(window.opener.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    try {
      const m = document.querySelector('meta[name="csrf-token"]');
      if (m && m.content) return String(m.content);
    } catch (_) {}
    return '';
  }

  async function ensureCsrfToken(forceRefresh) {
    if (!forceRefresh) {
      if (cachedCsrf) return cachedCsrf;
      const winTok = readWindowCsrf();
      if (winTok) { cachedCsrf = winTok; return cachedCsrf; }
    }
    if (csrfFetchPromise && !forceRefresh) return csrfFetchPromise;
    csrfFetchPromise = (async () => {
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
    try { return await csrfFetchPromise; } finally { csrfFetchPromise = null; }
  }

  async function apiFetch(path, body, method, _isRetry) {
    const m = (method || (body !== undefined ? 'POST' : 'GET')).toUpperCase();
    const isUnsafe = /^(POST|PUT|PATCH|DELETE)$/.test(m);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (isUnsafe) {
      const tok = await ensureCsrfToken(false);
      if (tok) {
        headers['X-Hermes-CSRF-Token'] = tok;
        headers['X-CSRF-Token'] = tok;
      }
    }
    const res = await fetch(apiUrl(path), {
      method: m,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (res.status === 403 && isUnsafe && !_isRetry) {
      cachedCsrf = '';
      const fresh = await ensureCsrfToken(true);
      if (fresh) return apiFetch(path, body, method, true);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = 'HTTP ' + res.status;
    return data;
  }

  // ── Assimilis Advanced Voice / Fish Audio TTS Integration ─────────────────
  // Uses AssimilisJarvis.createSpeechEngine -> POST /api/world/voice (Fish Audio s2.1-pro / Edge JARVIS)
  // with properly wired apiRoot + X-Hermes-CSRF-Token so Fish Audio never drops to browser speechSynthesis.
  const voice = {
    autoSpeak: false,
    speaking: false,
    engine: null,
    audioEl: null,
    lastSpokenRunId: '',
    activeEngineLabel: 'Fish',
    serverFish: null, // populated from POST /api/world/voice { op: 'state' }
    getPersona() {
      try {
        const p = String(localStorage.getItem('assimilis-jarvis-persona') || '').toLowerCase();
        if (p === 'jarvis' || p === 'ultron' || p === 'roamie') return p;
      } catch (_) {}
      return (this.serverFish && this.serverFish.persona) || 'jarvis';
    },
    setPersona(p) {
      const clean = (p === 'ultron' || p === 'roamie') ? p : 'jarvis';
      try { localStorage.setItem('assimilis-jarvis-persona', clean); } catch (_) {}
      syncAllChrome();
    },
    async loadServerConfig() {
      if (this.serverFish) return this.serverFish;
      try {
        const st = await apiFetch('/api/world/voice', { op: 'state' });
        if (st && st.fish) this.serverFish = st.fish;
      } catch (_) {}
      return this.serverFish;
    },
    resolveCfg() {
      const J = window.AssimilisJarvis || null;
      const persona = this.getPersona();
      const def = (J && J.PERSONAS && J.PERSONAS[persona]) || (J && J.JARVIS_DEFAULTS) || {
        profileId: 'vp-jarvis',
        edgeVoice: 'en-GB-RyanNeural',
        rate: -6,
        pitch: -3,
        fishVoice: 'e13fa398a7f445a685316a3de6089ce7',
        fishModel: 's2.1-pro-free'
      };
      let savedEngine = 'auto';
      let savedModel = '';
      try {
        savedEngine = String(localStorage.getItem('assimilis-jarvis-engine') || 'auto').toLowerCase() || 'auto';
        savedModel = String(localStorage.getItem('assimilis-jarvis-model') || '').trim();
      } catch (_) {}
      const sf = this.serverFish || {};
      const srvVoice = (sf.voice && String(sf.persona || '').toLowerCase() === persona) ? sf.voice : '';
      const fishVoice = srvVoice || def.fishVoice || '';
      const fishModel = savedModel || sf.model || def.fishModel || 's2.1-pro-free';
      const preferFish = !!fishVoice && (savedEngine === 'fish' || savedEngine === 'auto');
      return {
        persona,
        engine: savedEngine,
        preferFish,
        profile: def.profileId,
        voice: def.edgeVoice,
        rate: def.rate,
        pitch: def.pitch,
        fishVoice,
        fishModel
      };
    },
    cleanText(raw) {
      let s = String(raw || '');
      if (window.AssimilisJarvis && typeof window.AssimilisJarvis.speakable === 'function') {
        s = window.AssimilisJarvis.speakable(s);
      } else {
        s = s.replace(/```[\s\S]*?```/g, ' code block ').replace(/[*_`#>]/g, ' ').replace(/\s+/g, ' ').trim();
      }
      return s.slice(0, 900);
    },
    ensureEngine() {
      if (this.engine) return this.engine;
      if (window.AssimilisJarvis && typeof window.AssimilisJarvis.createSpeechEngine === 'function') {
        try {
          this.engine = window.AssimilisJarvis.createSpeechEngine({
            apiRoot: () => apiOrigin() + '/',
            getCsrfToken: () => cachedCsrf || readWindowCsrf() || '',
            onStart: (meta) => {
              this.speaking = true;
              if (meta && meta.engine) this.activeEngineLabel = String(meta.engine);
              syncAllChrome();
            },
            onEnd: () => { this.speaking = false; syncAllChrome(); },
            onError: () => { this.speaking = false; syncAllChrome(); }
          });
        } catch (_) { this.engine = null; }
      }
      return this.engine;
    },
    stop() {
      this.speaking = false;
      try { if (this.engine && this.engine.stop) this.engine.stop(); } catch (_) {}
      try { if (this.audioEl) { this.audioEl.pause(); this.audioEl.src = ''; } } catch (_) {}
      try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) {}
      syncAllChrome();
    },
    async speak(rawText) {
      const text = this.cleanText(rawText);
      if (!text) return;
      this.stop();
      // Ensure CSRF token + server Fish Audio config are loaded BEFORE calling /api/world/voice!
      await ensureCsrfToken(false);
      await this.loadServerConfig();
      const cfg = this.resolveCfg();

      const eng = this.ensureEngine();
      if (eng && typeof eng.speak === 'function') {
        try {
          if (eng.unlock) eng.unlock();
          this.speaking = true;
          syncAllChrome();
          await eng.speak(text, cfg);
          return;
        } catch (_) {
          this.speaking = false;
        }
      }
      // Direct Assimilis /api/world/voice (Fish Audio -> Edge JARVIS) fallback
      try {
        const res = await apiFetch('/api/world/voice', {
          op: 'speak',
          text,
          engine: cfg.engine,
          persona: cfg.persona,
          profile: cfg.profile,
          voice: cfg.voice,
          fish_voice: cfg.fishVoice,
          fish_model: cfg.fishModel,
          rate: cfg.rate,
          pitch: cfg.pitch,
          prefer_fish: cfg.preferFish,
          format: 'mp3'
        });
        if (res && res.audio_b64) {
          const bin = atob(res.audio_b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: res.mime || 'audio/mpeg' });
          const url = URL.createObjectURL(blob);
          const a = new Audio(url);
          this.audioEl = a;
          this.activeEngineLabel = String(res.engine || 'fish');
          this.speaking = true;
          syncAllChrome();
          a.onended = () => { this.speaking = false; URL.revokeObjectURL(url); syncAllChrome(); };
          a.onerror = () => { this.speaking = false; URL.revokeObjectURL(url); syncAllChrome(); };
          await a.play();
          return;
        }
      } catch (_) {}
      // Final fallback: browser speechSynthesis
      if (window.speechSynthesis) {
        try {
          const u = new SpeechSynthesisUtterance(text);
          this.activeEngineLabel = 'browser';
          this.speaking = true;
          syncAllChrome();
          u.onend = () => { this.speaking = false; syncAllChrome(); };
          u.onerror = () => { this.speaking = false; syncAllChrome(); };
          window.speechSynthesis.speak(u);
        } catch (_) { this.speaking = false; syncAllChrome(); }
      }
    }
  };

  // ── Spatial Web Audio Telemetry Cues (optional toggle, zero dependencies) ─
  const audio = {
    enabled: false,
    ctx: null,
    play(kind, pan) {
      if (!this.enabled || typeof window === 'undefined') return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        if (panner) {
          panner.pan.value = Math.max(-0.9, Math.min(0.9, Number(pan) || 0));
          osc.connect(gain);
          gain.connect(panner);
          panner.connect(this.ctx.destination);
        } else {
          osc.connect(gain);
          gain.connect(this.ctx.destination);
        }
        if (kind === 'dispatch') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.start(now); osc.stop(now + 0.19);
        } else if (kind === 'memory') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(880, now);
          osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
          gain.gain.setValueAtTime(0.045, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          osc.start(now); osc.stop(now + 0.17);
        } else if (kind === 'handoff') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(640, now);
          osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
          gain.gain.setValueAtTime(0.055, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
          osc.start(now); osc.stop(now + 0.21);
        } else {
          // alert / airlock / emergency
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(240, now);
          osc.frequency.linearRampToValueAtTime(175, now + 0.22);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
          osc.start(now); osc.stop(now + 0.27);
        }
      } catch (_) {}
    }
  };

  // ── Shared Live Telemetry Store (single SSE + polled vault/cloud/usage) ──
  const live = {
    connected: false,
    manager: 'hermes',
    agents: FALLBACK_AGENTS.slice(),
    runs: [],
    timeline: [],
    airlock: [],
    emergencyStopped: false,
    emergencyDumpUri: '',
    standup: null,
    // Dual-tier memory telemetry
    vault: { ok: false, notesCount: 0, name: 'assimilis-memory', mcpReady: false, obsidianInstalled: false, files: [] },
    cloud: { configured: false, backend: 'unconfigured', fileCount: 0, files: [] },
    // Token burn & cost radar (from /api/world/main)
    usage: { todayTokens: 0, todayCost: 0, monthTokens: 0, monthCost: 0, activeRate: 0, byAgent: [] },
    // Transient visual pulses (memory streams, peer handoffs, sync bridge)
    memPulses: [],      // { tier, agent, op, target, at }
    peerBeams: [],      // { from, to, task, at }
    syncPulses: [],     // { dir, at }
    crews: {},          // multi-bot agents' internal bots, shown as their pod's crew when it works
    layout: new Map(),  // agent id -> last drawn floor position (sound panning)
    es: null,
    reconnectTimer: null,
    retryDelay: 1400,
    metaLoaded: false,
    metaTimer: null
  };

  const instances = new Map(); // id -> officeInstance

  function agentById(id) {
    return live.agents.find((a) => a.id === id)
      || FALLBACK_AGENTS.find((a) => a.id === id)
      || { id: id || 'hermes', label: id || 'Agent', icon: 'hermes', accent: '#c084fc', category: 'coding' };
  }

  function upsertRun(run) {
    if (!run || !run.id) return;
    const idx = live.runs.findIndex((r) => r.id === run.id);
    if (idx >= 0) live.runs[idx] = Object.assign({}, live.runs[idx], run);
    else {
      live.runs.unshift(run);
      if (live.runs.length > 40) live.runs.length = 40;
    }
  }

  function pushTimeline(ev) {
    if (!ev) return;
    live.timeline.push(ev);
    if (live.timeline.length > 250) live.timeline.shift();
  }

  function podPanForAgent(agentId) {
    const pos = live.layout.get(agentId);
    return pos ? Math.max(-0.85, Math.min(0.85, pos.x / 4.5)) : 0;
  }

  function handleSseEvent(type, parsed) {
    if (type === 'snapshot') {
      if (parsed.manager) live.manager = parsed.manager;
      if (Array.isArray(parsed.agents) && parsed.agents.length) live.agents = parsed.agents;
      if (parsed.crews && typeof parsed.crews === 'object') live.crews = parsed.crews;
      if (Array.isArray(parsed.runs)) live.runs = parsed.runs;
      if (Array.isArray(parsed.timeline)) live.timeline = parsed.timeline.slice(-250);
      if (Array.isArray(parsed.airlock)) live.airlock = parsed.airlock;
      live.emergencyStopped = !!parsed.emergency_stopped;
      syncAllChrome();
      return;
    }

    const d = (parsed && parsed.data) ? parsed.data : (parsed || {});
    pushTimeline({ seq: parsed.seq || Date.now(), type, at: parsed.at || new Date().toISOString(), ts: parsed.ts || (Date.now() / 1000), data: d });

    if (type === 'manager.changed' && d.manager) {
      live.manager = d.manager;
    } else if (type === 'run.started') {
      upsertRun(d);
      audio.play('dispatch', 0);
    } else if (type === 'manager.plan') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r) {
        r.status = 'running';
        if (Array.isArray(d.steps)) r.steps = d.steps;
      }
      audio.play('dispatch', 0);
    } else if (type === 'manager.thinking' || type === 'run.synthesizing') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r) {
        if (type === 'run.synthesizing') r.status = 'synthesizing';
        r.manager_thoughts = r.manager_thoughts || [];
        if (d.thought) r.manager_thoughts.push(d.thought);
      }
    } else if (type === 'agent.status') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r && Array.isArray(r.steps)) {
        const st = r.steps.find((s) => s.step_id === d.step_id);
        if (st) {
          st.status = d.status || st.status;
          if (d.model) st.model = d.model;
          if (st.status === 'thinking') {
            live.memPulses.push({ tier: 'local', agent: st.agent, op: 'recall', target: 'Memory Hub', at: performance.now() });
          } else if (st.status === 'error') {
            audio.play('alert', podPanForAgent(st.agent));
          }
        }
      }
    } else if (type === 'agent.thought') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r && Array.isArray(r.steps)) {
        const st = r.steps.find((s) => s.step_id === d.step_id);
        if (st && d.thought) {
          st.thoughts = st.thoughts || [];
          if (st.thoughts[st.thoughts.length - 1] !== d.thought) st.thoughts.push(d.thought);
        }
      }
    } else if (type === 'agent.delta') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r && Array.isArray(r.steps)) {
        const st = r.steps.find((s) => s.step_id === d.step_id);
        if (st) {
          if (d.text) st.live_text = d.text;
          else if (d.delta) st.live_text = (st.live_text || '') + d.delta;
        }
      }
    } else if (type === 'agent.summary') {
      const r = live.runs.find((x) => x.id === d.run_id);
      if (r && Array.isArray(r.steps)) {
        const idx = r.steps.findIndex((s) => s.step_id === d.step_id);
        if (idx >= 0) r.steps[idx] = Object.assign({}, r.steps[idx], d);
      }
    } else if (type === 'run.completed') {
      upsertRun(d);
      if (voice.autoSpeak && d && d.id && d.id !== voice.lastSpokenRunId) {
        const spoken = d.final_output || d.final_summary || '';
        if (spoken) {
          voice.lastSpokenRunId = d.id;
          voice.speak(spoken);
        }
      }
    } else if (type === 'memory.access') {
      const tier = d.tier === 'cloud' ? 'cloud' : 'local';
      live.memPulses.push({ tier, agent: d.agent || live.manager, op: d.op || 'read', target: d.target || '', at: performance.now() });
      if (tier === 'cloud') live.syncPulses.push({ dir: 1, at: performance.now() });
      audio.play('memory', tier === 'local' ? -0.8 : 0.8);
    } else if (type === 'handoff.peer') {
      live.peerBeams.push({ from: d.from_agent, to: d.to_agent, task: d.task || 'Peer handoff', at: performance.now() });
      audio.play('handoff', podPanForAgent(d.to_agent));
    } else if (type === 'airlock.requested') {
      if (d.id && !live.airlock.some((a) => a.id === d.id)) live.airlock.unshift(d);
      audio.play('alert', podPanForAgent(d.agent));
    } else if (type === 'airlock.resolved') {
      live.airlock = live.airlock.filter((a) => a.id !== d.id);
    } else if (type === 'manager.standup') {
      live.standup = d;
    } else if (type === 'system.emergency_stop') {
      live.emergencyStopped = true;
      live.emergencyDumpUri = (d.dump && d.dump.uri) || 'assimilis://memory/local/EMERGENCY_DUMP.md';
      live.airlock = [];
      live.runs.forEach((r) => {
        if (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing') r.status = 'cancelled';
        (r.steps || []).forEach((s) => {
          if (s.status === 'queued' || s.status === 'thinking' || s.status === 'working' || s.status === 'awaiting_approval') {
            s.status = 'cancelled';
          }
        });
      });
      audio.play('alert', 0);
    } else if (type === 'system.emergency_cleared') {
      live.emergencyStopped = false;
    }
    syncAllChrome();
  }

  function ensureStream() {
    if (live.es || typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource(apiUrl('/api/agents/delegation/stream'), { withCredentials: true });
      live.es = es;
      es.onopen = () => { live.connected = true; live.retryDelay = 1400; syncAllChrome(); };
      const names = [
        'snapshot', 'manager.changed', 'run.started', 'manager.thinking', 'manager.plan',
        'agent.status', 'agent.thought', 'agent.delta', 'agent.summary', 'run.synthesizing', 'run.completed',
        'memory.access', 'handoff.peer', 'airlock.requested', 'airlock.resolved',
        'manager.standup', 'system.emergency_stop', 'system.emergency_cleared'
      ];
      names.forEach((n) => {
        es.addEventListener(n, (ev) => {
          try { handleSseEvent(n, JSON.parse(ev.data || '{}')); } catch (_) {}
        });
      });
      es.onerror = () => {
        live.connected = false;
        try { es.close(); } catch (_) {}
        live.es = null;
        clearTimeout(live.reconnectTimer);
        live.reconnectTimer = setTimeout(() => {
          live.retryDelay = Math.min(live.retryDelay * 1.6, 15000);
          if (instances.size > 0) ensureStream();
        }, live.retryDelay);
        syncAllChrome();
      };
    } catch (_) {
      refreshSnapshot();
    }
  }

  async function refreshSnapshot() {
    try {
      const snap = await apiFetch('/api/agents/delegation/state');
      if (snap && snap.agents) handleSseEvent('snapshot', snap);
    } catch (_) {}
  }

  async function refreshMeta() {
    try {
      const [vaultHealth, vaultTree, gdrive, mainSnap] = await Promise.all([
        apiFetch('/api/world/vault', { op: 'health' }).catch(() => null),
        apiFetch('/api/world/vault', { op: 'tree' }).catch(() => null),
        apiFetch('/api/memory/gdrive').catch(() => null),
        apiFetch('/api/world/main', { op: 'snapshot' }).catch(() => null)
      ]);
      if (vaultHealth && vaultHealth.ok) {
        live.vault.ok = true;
        live.vault.name = (vaultHealth.vault && vaultHealth.vault.name) || 'assimilis-memory';
        live.vault.notesCount = Number((vaultHealth.vault && vaultHealth.vault.notes) || 0);
        live.vault.mcpReady = !!vaultHealth.vault_mcp_ready;
        live.vault.obsidianInstalled = !!vaultHealth.obsidian_desktop_installed;
      }
      if (vaultTree && Array.isArray(vaultTree.files)) {
        live.vault.files = vaultTree.files.filter((f) => f.note).slice(0, 24);
        if (!live.vault.notesCount) live.vault.notesCount = live.vault.files.length;
      }
      if (gdrive) {
        live.cloud.configured = !!(gdrive.connected || gdrive.configured);
        live.cloud.backend = String(gdrive.backend || 'unconfigured');
        const cf = Array.isArray(gdrive.files) ? gdrive.files : [];
        live.cloud.files = cf.slice(0, 16);
        live.cloud.fileCount = Number(gdrive.file_count || cf.length || 0);
      }
      if (mainSnap && mainSnap.money && !mainSnap.money.unavailable) {
        const m = mainSnap.money;
        live.usage.todayTokens = Number((m.today && m.today.tokens) || 0);
        live.usage.todayCost = Number((m.today && m.today.cost) || 0);
        live.usage.monthTokens = Number((m.month && m.month.tokens) || 0);
        live.usage.monthCost = Number((m.month && m.month.cost) || 0);
        live.usage.byAgent = Array.isArray(m.agents) ? m.agents : [];
      }
      live.metaLoaded = true;
      syncAllChrome();
    } catch (_) {}
  }

  function ensureMetaPolling() {
    if (!live.metaLoaded) refreshMeta();
    if (live.metaTimer) return;
    live.metaTimer = setInterval(() => {
      if (instances.size === 0) {
        clearInterval(live.metaTimer);
        live.metaTimer = null;
        return;
      }
      if (!document.hidden) refreshMeta();
    }, 25000);
  }

  // ── Compute Per-Pod Live OR Replayed State ───────────────────────────────
  function computeSceneState(inst) {
    const now = performance.now();
    const pods = new Map();
    live.agents.forEach((ag, idx) => {
      pods.set(ag.id, {
        agent: ag,
        x: 0,
        z: 0,
        scale: 1,
        docked: false,
        subs: [],           // spawned subagents: { id, label, status, depth, task }
        crew: [],           // a multi-bot agent's bots at work
        spawnedBy: '',
        status: 'idle',
        task: '',
        model: '',
        thoughts: [],
        summary: '',
        output: '',
        error: '',
        elapsedMs: 0,
        contextPct: 12 + ((idx * 7) % 18), // lightweight baseline until real step text arrives
        runId: '',
        stepId: ''
      });
    });

    let activeBeams = [];
    let peerArcs = [];
    let memStreams = [];
    let syncStreams = [];
    const spawnLinks = [];
    let managerState = 'idle';

    if (inst.replayMode && live.timeline.length > 0) {
      // Time-Travel Replay reconstruction up to inst.replayIndex
      const maxIdx = Math.max(0, Math.min(inst.replayIndex, live.timeline.length - 1));
      for (let i = 0; i <= maxIdx; i++) {
        const ev = live.timeline[i];
        if (!ev) continue;
        const d = ev.data || {};
        if (ev.type === 'run.started') {
          managerState = 'planning';
          (d.steps || []).forEach((s) => {
            const p = pods.get(s.agent);
            if (p) {
              p.status = s.status || 'queued';
              p.task = s.task || d.prompt || '';
              p.runId = d.id || '';
              p.stepId = s.step_id || '';
            }
          });
        } else if (ev.type === 'manager.plan') {
          managerState = 'running';
          (d.steps || []).forEach((s) => {
            const p = pods.get(s.agent);
            if (p) {
              p.status = s.status || 'working';
              p.task = s.task || '';
              p.model = s.model || '';
              p.runId = d.run_id || '';
              p.stepId = s.step_id || '';
            }
          });
        } else if (ev.type === 'agent.status') {
          const p = pods.get(d.agent);
          if (p) {
            p.status = d.status || 'working';
            if (d.model) p.model = d.model;
          }
        } else if (ev.type === 'agent.thought') {
          const p = pods.get(d.agent);
          if (p && d.thought) {
            p.status = 'thinking';
            p.thoughts.push(d.thought);
          }
        } else if (ev.type === 'agent.summary') {
          const p = pods.get(d.agent);
          if (p) {
            p.status = d.status || (d.ok === false ? 'error' : 'done');
            p.summary = d.summary || '';
            p.elapsedMs = d.elapsed_ms || 0;
          }
        } else if (ev.type === 'airlock.requested') {
          const p = pods.get(d.agent);
          if (p) { p.status = 'awaiting_approval'; p.task = d.action || p.task; }
        } else if (ev.type === 'airlock.resolved') {
          const p = pods.get(d.agent);
          if (p) p.status = d.status === 'approved' ? 'working' : 'error';
        } else if (ev.type === 'memory.access' && i >= maxIdx - 2) {
          memStreams.push({ tier: d.tier === 'cloud' ? 'cloud' : 'local', agent: d.agent || live.manager, op: d.op || 'read', target: d.target || '' });
        } else if (ev.type === 'handoff.peer' && i >= maxIdx - 2) {
          peerArcs.push({ from: d.from_agent, to: d.to_agent, task: d.task || 'Peer handoff' });
        } else if (ev.type === 'run.completed') {
          managerState = d.status === 'error' ? 'error' : 'done';
        } else if (ev.type === 'system.emergency_stop') {
          managerState = 'emergency';
          pods.forEach((p) => { if (p.status === 'working' || p.status === 'thinking') p.status = 'cancelled'; });
        }
      }
    } else {
      // Live state from newest active or most recent run
      const activeRuns = live.runs.filter((r) => r && (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing'));
      const primaryRun = activeRuns[0] || live.runs[0] || null;
      if (live.emergencyStopped) managerState = 'emergency';
      else if (activeRuns.length > 0) managerState = activeRuns[0].status;
      else if (primaryRun) managerState = primaryRun.status || 'idle';

      // Populate pod state from recent runs (newest wins)
      const inspectRuns = activeRuns.length ? activeRuns : (primaryRun ? [primaryRun] : []);
      inspectRuns.forEach((r) => {
        (r.steps || []).forEach((s) => {
          const p = pods.get(s.agent);
          if (!p) return;
          // A subagent (named worker, or a handed-on run of the same agent) is a satellite of its parent's pod.
          const parentId = s.parent_agent || '';
          if (s.subagent || (parentId && parentId === s.agent)) {
            const host = pods.get(parentId) || p;
            host.subs.push({
              id: s.step_id || '', label: s.subagent || `${host.agent.label} #${(s.depth || host.subs.length + 1)}`,
              status: s.status || 'working', depth: Number(s.depth || 1), task: s.task || ''
            });
            if (host.status === 'idle' && ACTIVE_STATES.has(s.status)) host.status = 'working';
            return;
          }
          if (parentId && parentId !== s.agent && pods.has(parentId)) {
            p.spawnedBy = parentId;
            if (ACTIVE_STATES.has(s.status)) spawnLinks.push({ from: parentId, to: s.agent, status: s.status });
          }
          if (Array.isArray(s.subagents) && s.subagents.length) p.crew = s.subagents.slice();
          p.status = s.status || p.status;
          p.task = s.task || r.prompt || p.task;
          p.model = s.model || p.model;
          p.thoughts = Array.isArray(s.thoughts) ? s.thoughts : [];
          p.summary = s.summary || '';
          p.output = s.output || '';
          p.error = s.error || '';
          p.elapsedMs = Number(s.elapsed_ms || 0);
          p.runId = r.id || '';
          p.stepId = s.step_id || '';
          // Real context saturation estimate from task + thoughts + output chars (~4 chars/token vs 128k budget)
          const chars = (p.task.length + p.thoughts.join(' ').length + p.summary.length + p.output.length);
          const estPct = Math.min(96, Math.max(14, Math.round((chars / 1400) * 18) + (p.status === 'working' ? 28 : p.status === 'thinking' ? 22 : 12)));
          p.contextPct = estPct;
        });
      });

      // A multi-bot agent at work shows its crew (Bot HQ: Lead, Coder, Researcher, Reviewer...).
      pods.forEach((p) => {
        if (!p.crew.length && ACTIVE_STATES.has(p.status) && Array.isArray(live.crews[p.agent.id])) {
          p.crew = live.crews[p.agent.id].slice();
        }
      });

      // Overlay any pending HITL airlock items
      live.airlock.forEach((air) => {
        if (air.status !== 'pending') return;
        const p = pods.get(air.agent);
        if (p) {
          p.status = 'awaiting_approval';
          p.task = air.action || p.task;
          p.airlock = air;
        }
      });

      // Mirror active Manager Core status onto the Manager's outer pod so the
      // center orb and outer ring never contradict each other (e.g., ORCHESTRATING vs IDLE)
      const mgrPod = pods.get(live.manager);
      if (mgrPod) {
        if (live.emergencyStopped) {
          mgrPod.status = 'cancelled';
        } else if (mgrPod.status === 'idle') {
          if (managerState === 'planning' || managerState === 'synthesizing') {
            mgrPod.status = 'thinking';
          } else if (managerState === 'running') {
            mgrPod.status = 'working';
          } else if (managerState === 'done' || managerState === 'error') {
            mgrPod.status = managerState;
          }
          if (primaryRun && !mgrPod.task) {
            mgrPod.task = primaryRun.prompt || '';
            mgrPod.runId = primaryRun.id || '';
          }
        }
      }

      // Prune expired pulses (keep 7 seconds)
      live.memPulses = live.memPulses.filter((x) => now - x.at < 7000);
      live.peerBeams = live.peerBeams.filter((x) => now - x.at < 9000);
      live.syncPulses = live.syncPulses.filter((x) => now - x.at < 7000);

      memStreams = live.memPulses.slice();
      peerArcs = live.peerBeams.slice();
      syncStreams = live.syncPulses.slice();
    }

    const dock = layoutPods(inst, pods);

    // Build delegation beams from Manager Core -> active/working/thinking/airlock pods
    pods.forEach((p) => {
      if (p.agent.id === live.manager || p.docked) return;
      const fromParent = p.spawnedBy && p.spawnedBy !== live.manager;  // its spawn link from the parent says it
      if (!fromParent && (p.status === 'working' || p.status === 'thinking' || p.status === 'queued' || p.status === 'awaiting_approval')) {
        activeBeams.push({
          to: p.agent.id,
          status: p.status,
          badge: p.model ? String(p.model).slice(0, 12) : (p.stepId ? String(p.stepId).slice(0, 10) : p.status),
          task: p.task
        });
      }
      if (p.status === 'thinking') {
        memStreams.push({ tier: 'local', agent: p.agent.id, op: 'query', target: 'Vault Recall' });
      }
    });

    return { pods, activeBeams, peerArcs, memStreams, syncStreams, managerState, spawnLinks, dock };
  }

  // ── 3D Isometric Projection Helper ───────────────────────────────────────
  function makeProjector(w, h, cam) {
    const cx = w * 0.5;
    const cy = h * 0.54;
    const scale = Math.min(w * 0.090, h * 0.155) * cam.zoom;
    const cosY = Math.cos(cam.yaw);
    const sinY = Math.sin(cam.yaw);
    const sinP = Math.sin(cam.pitch);
    const cosP = Math.cos(cam.pitch);

    return function project(x, y, z) {
      const rx = x * cosY - z * sinY;
      const rz = x * sinY + z * cosY;
      const ry = y * cosP - rz * sinP;
      const depth = y * sinP + rz * cosP;
      const persp = 14 / (14 + depth * 0.65);
      return {
        x: cx + rx * scale * persp,
        y: cy - ry * scale * persp,
        s: scale * persp,
        depth
      };
    };
  }

  // ── Canvas Drawing Primitives ────────────────────────────────────────────
  function drawPoly3D(ctx, proj, pts, fill, stroke, lineWidth) {
    if (!pts.length) return;
    ctx.beginPath();
    const p0 = proj(pts[0][0], pts[0][1], pts[0][2]);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < pts.length; i++) {
      const p = proj(pts[i][0], pts[i][1], pts[i][2]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
  }

  function hexPoints(cx, y, cz, r, sides, rot) {
    const out = [];
    const n = sides || 6;
    const off = rot || 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + off;
      out.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
    }
    return out;
  }

  function drawRing3D(ctx, proj, cx, y, cz, r, stroke, lineWidth, startA, endA, dash) {
    const steps = 40;
    const a0 = startA != null ? startA : 0;
    const a1 = endA != null ? endA : TAU;
    ctx.save();
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const p = proj(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function drawCurvedBeam(ctx, proj, from, to, height, color, t, opts) {
    const p0 = proj(from.x, from.y || 0.45, from.z);
    const p2 = proj(to.x, to.y || 0.45, to.z);
    const mid = proj((from.x + to.x) * 0.5, (height || 1.5), (from.z + to.z) * 0.5);
    const frozen = !!(opts && opts.frozen);

    ctx.save();
    if (!(opts && opts.flat)) {
      ctx.shadowColor = color;
      ctx.shadowBlur = frozen ? 14 : 10;
    }
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(mid.x, mid.y, p2.x, p2.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = frozen ? 2.4 : 1.9;
    if (opts && opts.dashed) ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Animated light packets traveling along the quadratic Bezier curve
    if (!frozen) {
      const count = (opts && opts.particles) || 3;
      for (let i = 0; i < count; i++) {
        const u = (t * 0.55 + i / count) % 1;
        const inv = 1 - u;
        const bx = inv * inv * p0.x + 2 * inv * u * mid.x + u * u * p2.x;
        const by = inv * inv * p0.y + 2 * inv * u * mid.y + u * u * p2.y;
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, TAU);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    }

    // Floating packet badge or HITL frozen shield at midpoint
    const mx = 0.25 * p0.x + 0.5 * mid.x + 0.25 * p2.x;
    const my = 0.25 * p0.y + 0.5 * mid.y + 0.25 * p2.y;
    if (frozen) {
      ctx.beginPath();
      ctx.arc(mx, my, 15, 0, TAU);
      ctx.fillStyle = 'rgba(20, 16, 8, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '700 8.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LOCK', mx, my);
    } else if (opts && opts.badge) {
      const txt = String(opts.badge).slice(0, 14);
      ctx.font = '600 9.5px ui-monospace, monospace';
      const tw = ctx.measureText(txt).width + 10;
      ctx.fillStyle = 'rgba(9, 10, 22, 0.86)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(mx - tw * 0.5, my - 9, tw, 17, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mx, my);
    }
    ctx.restore();
  }

  function statusColor(st, theme) {
    if (st === 'working') return '#34d399';
    if (st === 'thinking' || st === 'queued') return '#fbbf24';
    if (st === 'awaiting_approval') return '#facc15';
    if (st === 'error' || st === 'cancelled') return '#f43f5e';
    if (st === 'done') return '#38bdf8';
    return theme.primary;
  }

  // ── Render One Frame of the Holographic Command Office ───────────────────
  function drawScene(inst, nowMs) {
    const canvas = inst.canvas;
    if (!canvas || !canvas.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    const wrap = inst.stageWrap || canvas.parentElement;
    const w = canvas.clientWidth || (wrap && wrap.clientWidth) || rect.width;
    const h = canvas.clientHeight || (wrap && wrap.clientHeight) || rect.height;
    if (w < 20 || h < 20) return;
    inst.layoutW = w;
    inst.layoutH = h;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Smooth camera damping
    inst.cam.yaw += (inst.cam.targetYaw - inst.cam.yaw) * 0.1;
    inst.cam.pitch += (inst.cam.targetPitch - inst.cam.pitch) * 0.1;
    inst.cam.zoom += (inst.cam.targetZoom - inst.cam.zoom) * 0.12;

    const theme = currentTheme();
    const t = reducedMotion() ? 0 : (nowMs * 0.001);
    const proj = makeProjector(w, h, inst.cam);
    const scene = computeSceneState(inst);

    // 1. Holographic Floorplate Grid & Radar Rings
    ctx.save();
    for (let g = -5; g <= 5; g++) {
      const a1 = proj(g, 0, -3.4);
      const a2 = proj(g, 0, 3.4);
      ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y);
      ctx.strokeStyle = theme.grid; ctx.lineWidth = 1; ctx.stroke();
    }
    for (let g = -3; g <= 3; g++) {
      const b1 = proj(-5.2, 0, g);
      const b2 = proj(5.2, 0, g);
      ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y);
      ctx.strokeStyle = theme.grid; ctx.lineWidth = 1; ctx.stroke();
    }
    drawRing3D(ctx, proj, 0, 0.01, 0, 1.45, theme.ring, 1.1);
    drawRing3D(ctx, proj, 0, 0.01, 0, 2.95, theme.grid, 1, 0, TAU, [5, 7]);
    drawRing3D(ctx, proj, 0, 0.01, 0, 4.15, theme.grid, 0.9);

    // Rotating subtle radar sweep arc (skipped in Graphite / reduced motion)
    if (!theme.flat && !reducedMotion()) {
      const sweepA = t * 0.45;
      drawRing3D(ctx, proj, 0, 0.02, 0, 2.95, theme.primary, 2.1, sweepA, sweepA + 0.55);
    }

    // Subtle floating ambient holo dust particles
    if (!theme.flat) {
      for (let i = 0; i < 24; i++) {
        const ang = i * 2.399 + t * 0.08;
        const rad = 1.2 + ((i * 1.37) % 3.6);
        const py = 0.2 + ((Math.sin(t * 0.7 + i) + 1) * 0.8);
        const pt = proj(Math.cos(ang) * rad, py, Math.sin(ang) * rad);
        ctx.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.4, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 2. Bi-Directional Sync Bridge between Local Memory Tower & Cloud Memory Spire
    const bridgeColor = scene.syncStreams.length || live.cloud.configured ? '#22d3ee' : 'rgba(148,163,184,0.34)';
    drawCurvedBeam(
      ctx, proj,
      { x: LOCAL_TOWER_POS.x, y: 1.55, z: LOCAL_TOWER_POS.z },
      { x: CLOUD_SPIRE_POS.x, y: 1.75, z: CLOUD_SPIRE_POS.z },
      2.65,
      bridgeColor,
      t * 0.8,
      {
        flat: theme.flat,
        dashed: !live.cloud.configured && !scene.syncStreams.length,
        particles: scene.syncStreams.length ? 4 : (live.cloud.configured ? 2 : 0),
        badge: scene.syncStreams.length ? 'SYNCING' : (live.cloud.configured ? 'DRIVE BRIDGE' : '')
      }
    );

    // 3. Collect all 3D entities (Local Tower, Cloud Spire, Manager Core, 8 Agent Pods) & depth-sort
    const drawList = [];
    const hitTargets = [];

    // Local Memory Tower
    drawList.push({
      depth: proj(LOCAL_TOWER_POS.x, 0, LOCAL_TOWER_POS.z).depth,
      draw() {
        const { x, z } = LOCAL_TOWER_POS;
        const isHov = inst.hoverTarget && inst.hoverTarget.kind === 'local-memory';
        const pulsing = scene.memStreams.some((m) => m.tier === 'local');
        const accent = live.vault.ok ? '#34d399' : '#fbbf24';
        drawRing3D(ctx, proj, x, 0.02, z, 0.88, isHov ? '#ffffff' : accent, isHov ? 2.2 : 1.5);
        // 5 stacked translucent holographic monolith blades
        for (let lv = 0; lv < 5; lv++) {
          const y0 = 0.14 + lv * 0.28;
          const r = 0.56 - lv * 0.03;
          const fill = pulsing ? 'rgba(52, 211, 153, 0.24)' : 'rgba(192, 132, 252, 0.14)';
          const stroke = lv === 4 ? accent : (isHov ? '#ffffff' : theme.primary);
          drawPoly3D(ctx, proj, hexPoints(x, y0, z, r, 6, Math.PI / 6), fill, stroke, lv === 4 ? 1.8 : 1.1);
        }
        // Central glowing data spine
        const btm = proj(x, 0.15, z);
        const top = proj(x, 1.75, z);
        ctx.save();
        if (!theme.flat) { ctx.shadowColor = accent; ctx.shadowBlur = pulsing ? 18 : 10; }
        ctx.beginPath(); ctx.moveTo(btm.x, btm.y); ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();

        // Rising pulse ring on vault read/write
        if (pulsing && !reducedMotion()) {
          const py = 0.2 + ((t * 1.4) % 1.4);
          drawRing3D(ctx, proj, x, py, z, 0.72, '#34d399', 2);
        }

        const lbl = proj(x, -0.35, z + 0.55);
        ctx.fillStyle = theme.text;
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('LOCAL VAULT', lbl.x, lbl.y);
        ctx.fillStyle = accent;
        ctx.font = '600 9.5px ui-monospace, monospace';
        ctx.fillText(`${live.vault.notesCount} notes · ${live.vault.mcpReady ? 'MCP ON' : 'VAULT'}`, lbl.x, lbl.y + 13);

        const ctr = proj(x, 0.85, z);
        hitTargets.push({ kind: 'local-memory', x: ctr.x, y: ctr.y, r: Math.max(30, ctr.s * 0.85) });
      }
    });

    // Cloud Memory Spire
    drawList.push({
      depth: proj(CLOUD_SPIRE_POS.x, 0, CLOUD_SPIRE_POS.z).depth,
      draw() {
        const { x, z } = CLOUD_SPIRE_POS;
        const isHov = inst.hoverTarget && inst.hoverTarget.kind === 'cloud-memory';
        const pulsing = scene.memStreams.some((m) => m.tier === 'cloud');
        const accent = live.cloud.configured ? '#22d3ee' : '#94a3b8';
        drawRing3D(ctx, proj, x, 0.02, z, 0.88, isHov ? '#ffffff' : accent, isHov ? 2.2 : 1.5);

        // Faceted crystalline spire
        const basePts = hexPoints(x, 0.14, z, 0.58, 6, 0);
        const midPts = hexPoints(x, 1.05, z, 0.36, 6, Math.PI / 6);
        const apex = proj(x, 1.92, z);
        drawPoly3D(ctx, proj, basePts, 'rgba(34, 211, 238, 0.13)', accent, 1.2);
        drawPoly3D(ctx, proj, midPts, 'rgba(34, 211, 238, 0.18)', isHov ? '#fff' : accent, 1.4);
        ctx.save();
        if (!theme.flat) { ctx.shadowColor = accent; ctx.shadowBlur = pulsing ? 18 : 10; }
        midPts.forEach((pt, idx) => {
          const p = proj(pt[0], pt[1], pt[2]);
          const bp = proj(basePts[idx][0], basePts[idx][1], basePts[idx][2]);
          ctx.beginPath(); ctx.moveTo(bp.x, bp.y); ctx.lineTo(p.x, p.y); ctx.lineTo(apex.x, apex.y);
          ctx.strokeStyle = accent; ctx.lineWidth = 1.2; ctx.stroke();
        });
        ctx.restore();

        // Orbiting sync halo
        drawRing3D(ctx, proj, x, 1.12, z, 0.65, accent, 1.4, t * 1.1, t * 1.1 + 2.4);

        const lbl = proj(x, -0.35, z + 0.55);
        ctx.fillStyle = theme.text;
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CLOUD SPIRE', lbl.x, lbl.y);
        ctx.fillStyle = accent;
        ctx.font = '600 9.5px ui-monospace, monospace';
        ctx.fillText(live.cloud.configured ? `${live.cloud.fileCount} files · ${live.cloud.backend}` : 'Google Drive · Standby', lbl.x, lbl.y + 13);

        const ctr = proj(x, 0.9, z);
        hitTargets.push({ kind: 'cloud-memory', x: ctr.x, y: ctr.y, r: Math.max(30, ctr.s * 0.85) });
      }
    });

    // Central Command Core (Manager Desk)
    drawList.push({
      depth: proj(0, 0, 0).depth,
      draw() {
        const mgr = agentById(live.manager);
        const isHov = inst.hoverTarget && inst.hoverTarget.kind === 'manager';
        const isBusy = scene.managerState === 'planning' || scene.managerState === 'running' || scene.managerState === 'synthesizing';
        const coreColor = scene.managerState === 'emergency' ? '#f43f5e' : (isBusy ? '#34d399' : theme.primary);

        // Multi-tiered hexagonal command dais
        drawPoly3D(ctx, proj, hexPoints(0, 0.04, 0, 1.12, 6, 0), 'rgba(20, 16, 42, 0.72)', coreColor, 1.6);
        drawPoly3D(ctx, proj, hexPoints(0, 0.24, 0, 0.78, 6, Math.PI / 6), 'rgba(192, 132, 252, 0.16)', isHov ? '#ffffff' : coreColor, 1.8);

        // Concentric pulsing telemetry rings
        const rot = t * (isBusy ? 1.8 : 0.45);
        drawRing3D(ctx, proj, 0, 0.36, 0, 0.98, coreColor, 1.8, rot, rot + 2.2);
        drawRing3D(ctx, proj, 0, 0.36, 0, 0.98, theme.secondary, 1.4, rot + Math.PI, rot + Math.PI + 1.8);
        drawRing3D(ctx, proj, 0, 0.62, 0, 0.56, coreColor, 1.5, -rot * 1.4, -rot * 1.4 + 3.5);

        // Vertical holographic command projection orb/core
        const base = proj(0, 0.25, 0);
        const orb = proj(0, 0.92 + (theme.flat ? 0 : Math.sin(t * 2.2) * 0.05), 0);
        ctx.save();
        if (theme.flat) {
          ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(orb.x, orb.y);
          ctx.strokeStyle = coreColor; ctx.lineWidth = 2; ctx.stroke();
          ctx.beginPath(); ctx.arc(orb.x, orb.y, 11, 0, TAU);
          ctx.fillStyle = '#1f232b'; ctx.fill();
          ctx.strokeStyle = coreColor; ctx.lineWidth = 2.2; ctx.stroke();
        } else {
          ctx.shadowColor = coreColor; ctx.shadowBlur = isBusy ? 24 : 14;
          const grad = ctx.createRadialGradient(orb.x, orb.y, 2, orb.x, orb.y, 22);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.45, coreColor);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(orb.x, orb.y, 22, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(orb.x, orb.y);
          ctx.strokeStyle = coreColor; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.restore();

        // Manager label & status
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        // Under the core, not above it: above, it runs into the back row's pod names.
        ctx.fillText(`MGR · ${mgr.label.toUpperCase()}`, base.x, base.y + 24);
        ctx.fillStyle = coreColor;
        ctx.font = '600 9.5px ui-monospace, monospace';
        const stateTxt = scene.managerState === 'emergency' ? 'EMERGENCY FREEZE' : (isBusy ? 'ORCHESTRATING' : 'COMMAND CORE · CLICK BRIEF');
        ctx.fillText(stateTxt, base.x, base.y + 38);

        hitTargets.push({ kind: 'manager', agentId: mgr.id, x: orb.x, y: (orb.y + base.y) * 0.5, r: Math.max(36, base.s * 0.95) });
      }
    });

    // Agent Pods on the floor, each with its subagent satellites
    scene.pods.forEach((pod) => {
      if (pod.docked) return;
      drawList.push({
        depth: proj(pod.x, 0, pod.z).depth,
        draw() {
          const ag = pod.agent;
          const sc = pod.scale || 1;
          const isMgr = ag.id === live.manager;
          const isHov = (inst.hoverTarget && inst.hoverTarget.kind === 'pod' && inst.hoverTarget.agentId === ag.id)
            || inst.pinnedPodId === ag.id;
          const isDrop = inst.dropTargetAgentId === ag.id;
          const stColor = statusColor(pod.status, theme);
          const podAccent = ag.accent || theme.primary;

          // Outer Context Window Saturation Ring (0% - 100%)
          const satColor = pod.contextPct >= 88 ? '#f43f5e' : (pod.contextPct >= 70 ? '#fbbf24' : '#22d3ee');
          drawRing3D(ctx, proj, pod.x, 0.02, pod.z, 0.72 * sc, 'rgba(255,255,255,0.10)', 2.4);
          drawRing3D(ctx, proj, pod.x, 0.03, pod.z, 0.72 * sc, satColor, 2.6, -Math.PI * 0.5, -Math.PI * 0.5 + (TAU * pod.contextPct) / 100);

          // Live Status Ring (spinning amber when thinking, emerald pulse when working, crimson flash on error)
          const lw = 2.4;
          if (pod.status === 'thinking' || pod.status === 'queued') {
            drawRing3D(ctx, proj, pod.x, 0.07, pod.z, 0.58 * sc, '#fbbf24', lw, t * 2.6, t * 2.6 + 2.5);
            drawRing3D(ctx, proj, pod.x, 0.07, pod.z, 0.58 * sc, '#fbbf24', lw, t * 2.6 + Math.PI, t * 2.6 + Math.PI + 2.5);
          } else if (pod.status === 'working') {
            const pulseR = (0.58 + Math.sin(t * 5) * 0.05) * sc;
            drawRing3D(ctx, proj, pod.x, 0.08, pod.z, pulseR, '#34d399', lw + 0.2);
          } else if (pod.status === 'awaiting_approval') {
            drawRing3D(ctx, proj, pod.x, 0.14, pod.z, 0.68 * sc, '#facc15', lw + 0.6);
          } else if (pod.status === 'error' || pod.status === 'cancelled') {
            const flash = Math.sin(t * 8) > 0 ? '#f43f5e' : 'rgba(244, 63, 94, 0.35)';
            drawRing3D(ctx, proj, pod.x, 0.10, pod.z, 0.64 * sc, flash, lw + 0.4);
          } else {
            drawRing3D(ctx, proj, pod.x, 0.05, pod.z, 0.55 * sc, isHov ? '#ffffff' : 'rgba(148,163,184,0.28)', isHov ? 2 : 1.1);
          }

          // Magnetic Drop-Target Reticle when dragging a memory chip
          if (isDrop) {
            drawRing3D(ctx, proj, pod.x, 0.25, pod.z, 0.92 * sc, '#22d3ee', 2.8, t * 2, t * 2 + 5.2, [6, 4]);
          }

          // Isometric Console Pedestal
          const padFill = isDrop
            ? 'rgba(34, 211, 238, 0.26)'
            : (pod.status === 'working' ? 'rgba(52, 211, 153, 0.18)' : 'rgba(15, 16, 32, 0.80)');
          drawPoly3D(ctx, proj, hexPoints(pod.x, 0.12, pod.z, 0.46 * sc, 6, 0), padFill, isHov ? '#ffffff' : stColor, isHov ? 2 : 1.4);

          // Floating Holographic Workstation Screen Prism
          const scr = proj(pod.x, 0.66 * sc, pod.z);
          const hitR = Math.max(24, scr.s * 0.65 * sc);
          {
            const sw = Math.max(22, scr.s * 0.56 * sc);
            const sh = Math.max(15, scr.s * 0.36 * sc);
            ctx.save();
            if (!theme.flat && (pod.status === 'working' || isHov || isDrop)) {
              ctx.shadowColor = stColor;
              ctx.shadowBlur = 14;
            }
            ctx.fillStyle = 'rgba(10, 14, 28, 0.88)';
            ctx.strokeStyle = isHov || isDrop ? '#ffffff' : (pod.status === 'idle' ? podAccent : stColor);
            ctx.lineWidth = isHov || isDrop ? 2 : 1.4;
            ctx.beginPath();
            ctx.roundRect(scr.x - sw * 0.5, scr.y - sh * 0.5, sw, sh, 5);
            ctx.fill();
            ctx.stroke();

            // Live telemetry bars inside mini holographic monitor
            const barCount = 5;
            for (let b = 0; b < barCount; b++) {
              const bx = scr.x - sw * 0.34 + (b * sw * 0.68) / (barCount - 1);
              const activeH = pod.status === 'working' || pod.status === 'thinking'
                ? (4 + Math.abs(Math.sin(t * 4.5 + b * 1.1)) * (sh * 0.5))
                : (3 + ((b * 3 + pod.contextPct) % 5));
              ctx.fillStyle = stColor;
              ctx.fillRect(bx - 1.5, scr.y + sh * 0.32 - activeH, 3, Math.min(activeH, sh * 0.7));
            }

            // HITL Airlock Golden Shield Icon above pod
            if (pod.status === 'awaiting_approval') {
              ctx.beginPath();
              ctx.arc(scr.x, scr.y - sh * 0.78, 9, 0, TAU);
              ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
              ctx.fill();
              ctx.strokeStyle = '#facc15';
              ctx.lineWidth = 1.8;
              ctx.stroke();
              ctx.fillStyle = '#fef9c3';
              ctx.font = '700 10px system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('!', scr.x, scr.y - sh * 0.78);
            }
            ctx.restore();
          }

          // Subagent satellites: spawned subagents (filled orbs) and a multi-bot agent's crew (hollow orbs)
          const sats = pod.subs.map((x) => ({ ...x, kind: 'sub' }))
            .concat(pod.crew.map((label, i) => ({ id: 'crew' + i, label, status: pod.status, kind: 'crew' })));
          if (sats.length) {
            const orbitR = 0.86 * sc;
            const orbitY = 0.42 * sc;
            drawRing3D(ctx, proj, pod.x, orbitY, pod.z, orbitR, 'rgba(192, 132, 252, 0.30)', 1, 0, TAU, [3, 5]);
            const shown = sats.slice(0, SAT_MAX);
            const spin = t * 0.5;
            const hub = proj(pod.x, orbitY, pod.z);
            shown.forEach((sat, i) => {
              const ang = spin + (TAU * i) / shown.length;
              const sp = proj(pod.x + Math.cos(ang) * orbitR, orbitY + (sat.kind === 'sub' ? 0.08 * Math.min(3, sat.depth || 1) : 0), pod.z + Math.sin(ang) * orbitR);
              const col = statusColor(sat.status, theme);
              const r = Math.max(2.6, sp.s * (sat.kind === 'sub' ? 0.075 : 0.06) * sc);
              ctx.save();
              ctx.strokeStyle = 'rgba(192, 132, 252, 0.35)';
              ctx.lineWidth = 0.8;
              ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(sp.x, sp.y); ctx.stroke();
              if (!theme.flat && ACTIVE_STATES.has(sat.status)) { ctx.shadowColor = col; ctx.shadowBlur = 8; }
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, r, 0, TAU);
              if (sat.kind === 'sub') {
                ctx.fillStyle = col; ctx.fill();
              } else {
                ctx.fillStyle = 'rgba(10, 14, 28, 0.9)'; ctx.fill();
                ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
              }
              ctx.restore();
              if (isHov) {
                ctx.fillStyle = theme.muted;
                ctx.font = '600 8.5px ui-monospace, monospace';
                ctx.textAlign = 'center';
                ctx.fillText(String(sat.label).slice(0, 14), sp.x, sp.y - r - 3);
              }
              hitTargets.push({ kind: 'pod', agentId: ag.id, pod, x: sp.x, y: sp.y, r: Math.max(7, r + 3) });
            });
            if (sats.length > SAT_MAX) {
              const tag = proj(pod.x + orbitR * 0.95, orbitY + 0.28 * sc, pod.z);
              ctx.fillStyle = '#e9d5ff';
              ctx.font = '700 9px ui-monospace, monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`+${sats.length - SAT_MAX}`, tag.x, tag.y);
            }
          }

          // Pod Label + status / context, and a subagent count badge
          const lbl = proj(pod.x, -0.18, pod.z + 0.52 * sc);
          const subTxt = pod.subs.length ? ` · ${pod.subs.length} sub` : '';
          ctx.textAlign = 'center';
          {
            ctx.fillStyle = theme.text;
            ctx.font = '700 10.5px system-ui, sans-serif';
            ctx.fillText(ag.label + (isMgr ? ' ★' : '') + subTxt, lbl.x, lbl.y);
            ctx.fillStyle = stColor;
            ctx.font = '600 9px ui-monospace, monospace';
            const stTxt = isDrop
              ? 'DROP TO RUN'
              : (isMgr
                ? `MGR · ${pod.status === 'idle' ? 'READY' : pod.status.toUpperCase()} · ${pod.contextPct}%`
                : `${pod.status.toUpperCase()} · ${pod.contextPct}%`);
            ctx.fillText(stTxt, lbl.x, lbl.y + 12);
          }

          hitTargets.push({ kind: 'pod', agentId: ag.id, pod, x: scr.x, y: scr.y, r: hitR });
        }
      });
    });

    // Painter's sort back-to-front
    drawList.sort((a, b) => a.depth - b.depth);
    drawList.forEach((item) => item.draw());

    // 4. Delegation Beams (Manager Core -> Active Agent Pods)
    scene.activeBeams.forEach((bm) => {
      const targetPod = scene.pods.get(bm.to);
      if (!targetPod || targetPod.docked) return;
      const frozen = bm.status === 'awaiting_approval';
      const col = frozen ? '#facc15' : (bm.status === 'thinking' ? '#fbbf24' : '#34d399');
      drawCurvedBeam(
        ctx, proj,
        { x: 0, y: 0.85, z: 0 },
        { x: targetPod.x, y: 0.65, z: targetPod.z },
        1.55,
        col,
        t,
        { flat: theme.flat, frozen, badge: bm.badge, particles: frozen ? 1 : 3 }
      );
    });

    // 4b. Spawn Links (an agent handed work to another agent: parent pod -> child pod, violet)
    scene.spawnLinks.forEach((sl) => {
      const pFrom = scene.pods.get(sl.from);
      const pTo = scene.pods.get(sl.to);
      if (!pFrom || !pTo || pFrom.docked || pTo.docked || sl.from === sl.to) return;
      drawCurvedBeam(
        ctx, proj,
        { x: pFrom.x, y: 0.62 * (pFrom.scale || 1), z: pFrom.z },
        { x: pTo.x, y: 0.62 * (pTo.scale || 1), z: pTo.z },
        1.35,
        '#c084fc',
        t * 1.2,
        { flat: theme.flat, dashed: true, particles: 2, badge: 'SPAWN' }
      );
    });

    // 5. Memory Flow Particle Streams (Local Tower / Cloud Spire -> Agent Pod)
    scene.memStreams.forEach((ms) => {
      const msPod = scene.pods.get(ms.agent);
      const targetPod = msPod && !msPod.docked ? msPod : null;
      const fromPos = ms.tier === 'cloud' ? CLOUD_SPIRE_POS : LOCAL_TOWER_POS;
      const toPos = targetPod ? { x: targetPod.x, y: 0.6, z: targetPod.z } : { x: 0, y: 0.8, z: 0 };
      const col = ms.tier === 'cloud' ? '#22d3ee' : '#fbbf24';
      drawCurvedBeam(
        ctx, proj,
        { x: fromPos.x, y: 1.15, z: fromPos.z },
        toPos,
        1.75,
        col,
        t * 1.25,
        { flat: theme.flat, dashed: true, particles: 4, badge: ms.op ? ms.op.toUpperCase() : 'MEM' }
      );
    });

    // 6. Agent-to-Agent Peer Handoff Beams (Electric Cyan direct pod-to-pod arcs)
    scene.peerArcs.forEach((arc) => {
      const pFrom = scene.pods.get(arc.from);
      const pTo = scene.pods.get(arc.to);
      if (!pFrom || !pTo || pFrom.docked || pTo.docked || arc.from === arc.to) return;
      drawCurvedBeam(
        ctx, proj,
        { x: pFrom.x, y: 0.72, z: pFrom.z },
        { x: pTo.x, y: 0.72, z: pTo.z },
        2.1,
        '#22d3ee',
        t * 1.1,
        { flat: theme.flat, particles: 4, badge: `${agentById(arc.from).label}→${agentById(arc.to).label}` }
      );
    });


    inst.hitTargets = hitTargets;
    ctx.restore();

    // Keep hover hologram positioned over hovered/pinned pod
    updateHoverHologramPosition(inst, scene);
    syncDock(inst, scene);
  }

  // ── Hover Thought-Stream Hologram Positioning & Rendering ────────────────
  function updateHoverHologramPosition(inst, scene) {
    const holo = inst.root.querySelector('[data-hco-hover]');
    if (!holo) return;
    const targetId = inst.pinnedPodId || (inst.hoverTarget && inst.hoverTarget.kind === 'pod' ? inst.hoverTarget.agentId : '');
    if (!targetId) {
      holo.hidden = true;
      inst.lastHoverKey = '';
      return;
    }
    const pod = scene.pods.get(targetId);
    const hit = (inst.hitTargets || []).find((h) => h.kind === 'pod' && h.agentId === targetId);
    if (!pod || !hit) {
      holo.hidden = true;
      return;
    }
    holo.hidden = false;
    const stageRect = inst.stageWrap.getBoundingClientRect();
    // Above the pod; when the Standby dock leaves no room there, beside it (right, or left near the edge).
    const dockEl = inst.root.querySelector('[data-hco-standby]');
    const minTop = dockEl && dockEl.offsetHeight ? dockEl.offsetTop + dockEl.offsetHeight + 6 : 10;
    let left = Math.max(10, Math.min(stageRect.width - 300, hit.x - 145));
    let top = Math.max(minTop, Math.min(stageRect.height - 230, hit.y - 215));
    if (hit.y - 215 < minTop) {
      left = hit.x + 330 < stageRect.width ? hit.x + 40 : Math.max(10, hit.x - 330);
      top = Math.max(minTop, Math.min(stageRect.height - 230, hit.y - 70));
    }
    holo.style.left = Math.round(left) + 'px';
    holo.style.top = Math.round(top) + 'px';

    const key = [
      targetId, pod.status, pod.contextPct, pod.task, pod.summary,
      (pod.thoughts || []).length, live.manager === targetId, inst.pinnedPodId === targetId,
      pod.subs.map((x) => x.id + x.status).join(','), pod.crew.join(','), pod.spawnedBy
    ].join('|');
    if (inst.lastHoverKey === key) return;
    inst.lastHoverKey = key;

    const ag = pod.agent;
    const isMgr = ag.id === live.manager;
    const satCls = pod.contextPct >= 88 ? 'crit' : (pod.contextPct >= 70 ? 'warn' : '');
    const lines = [];
    if (pod.task) lines.push('> TASK: ' + pod.task.slice(0, 140));
    (pod.thoughts || []).slice(-4).forEach((th) => lines.push('· ' + String(th).slice(0, 160)));
    if (pod.summary) lines.push('✓ ' + pod.summary.slice(0, 180));
    if (pod.error) lines.push('! ERR: ' + pod.error.slice(0, 160));
    if (pod.spawnedBy) lines.push('↳ spawned by ' + agentById(pod.spawnedBy).label);
    pod.subs.slice(0, 6).forEach((x) => lines.push(`↳ sub ${x.label} · ${String(x.status).toUpperCase()}${x.task ? ' · ' + x.task.slice(0, 60) : ''}`));
    if (pod.subs.length > 6) lines.push(`↳ +${pod.subs.length - 6} more subagents`);
    if (pod.crew.length) lines.push('◦ crew: ' + pod.crew.slice(0, 8).join(', '));
    if (!lines.length) lines.push(`// ${ag.label} standing by (${ag.category_label || ag.category || 'agents'}).\n// Drag a memory note here or click Dispatch.`);

    holo.innerHTML = `
      <div class="hco-holo-head">
        <span style="width:8px;height:8px;border-radius:99px;background:${esc(ag.accent || '#c084fc')}"></span>
        <strong>${esc(ag.label)}</strong>
        <span class="hco-pill">${esc(pod.status)}</span>
        <span class="hco-spacer"></span>
        ${inst.pinnedPodId === ag.id ? '<button type="button" class="hco-btn" data-hco-act="unpin-pod" title="Close">×</button>' : ''}
      </div>
      <div class="hco-holo-term">${esc(lines.join('\n'))}</div>
      <div class="hco-holo-sat">
        <span>Context</span>
        <div class="hco-sat-bar"><i class="${satCls}" style="width:${pod.contextPct}%"></i></div>
        <strong>${pod.contextPct}%</strong>
      </div>
      <div class="hco-holo-actions">
        ${!isMgr ? `<button type="button" class="hco-btn" data-hco-set-mgr="${esc(ag.id)}">Set Manager</button>` : '<span class="hco-pill is-ok">★ Manager</span>'}
        <button type="button" class="hco-btn is-active" data-hco-show-gui="${esc(ag.id)}" title="Open ${esc(ag.label)}'s real live GUI in the side panel">Live GUI</button>
        <button type="button" class="hco-btn" data-hco-spawn-canvas="${esc(ag.id)}" title="Spawn ${esc(ag.label)}'s Canvas Object in Assimilis World">+ Canvas</button>
        <button type="button" class="hco-btn" data-hco-compact="${esc(ag.id)}" title="Save compacted context to Local Obsidian Vault">Compact → Vault</button>
      </div>
    `;
  }

  // ── Chrome & HUD Sync (Topbar, Chat/Reasoning, Radar, Memory Dock, Overlays, Scrubber)
  function fmtTokens(n) {
    const v = Number(n) || 0;
    return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(v);
  }

  function renderReplyMarkup(raw) {
    const src = String(raw || '');
    // Safe minimal Markdown rendering (escaped HTML + code blocks + inline code + bold)
    const parts = src.split(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g);
    let out = '';
    for (let i = 0; i < parts.length; i += 3) {
      let chunk = esc(parts[i] || '');
      chunk = chunk.replace(/`([^`\n]+)`/g, '<code>$1</code>');
      chunk = chunk.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      out += chunk;
      if (i + 2 < parts.length) {
        out += `<pre><code>${esc(parts[i + 2] || '')}</code></pre>`;
      }
    }
    return out;
  }

  function syncChatPane(inst) {
    const pane = inst.root.querySelector('[data-hco-chat]');
    if (!pane) return;
    pane.hidden = !inst.showChat;
    pane.classList.toggle('is-gui-mode', inst.sideTab === 'gui');
    pane.classList.toggle('is-wide', !!inst.sideWide);
    const chatBtn = inst.root.querySelector('[data-hco-chat-btn]');
    if (chatBtn) chatBtn.classList.toggle('is-active', !!inst.showChat);
    if (!inst.showChat) return;

    const mgr = agentById(live.manager);
    const selId = inst.selectedAgentId || 'all';
    const selAgent = selId === 'all' ? null : agentById(selId);
    const guiAgentId = selId === 'all' ? live.manager : selId;
    const guiAgent = agentById(guiAgentId);
    const guiMeta = AGENT_GUI_META[guiAgentId] || AGENT_GUI_META.hermes;

    const activeRun = live.runs.find((r) => r && (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing')) || null;
    const stepByAgent = new Map();
    const statusRun = activeRun || live.runs[0] || null;
    if (statusRun && Array.isArray(statusRun.steps)) {
      statusRun.steps.forEach((s) => stepByAgent.set(s.agent, s));
    }

    const headerEl = pane.querySelector('[data-hco-chat-head]');
    if (headerEl) {
      const pills = [
        `<button type="button" class="hco-chat-pill ${selId === 'all' ? 'on' : ''}" data-hco-select-agent="all"><span class="hco-chat-pill-dot ${activeRun ? 'is-working' : ''}"></span>All · ${esc(mgr.label)}</button>`
      ].concat(live.agents.map((ag) => {
        const st = stepByAgent.get(ag.id);
        const stName = st ? st.status : '';
        const dotCls = (stName === 'working') ? 'is-working' : ((stName === 'thinking' || stName === 'queued') ? 'is-thinking' : ((stName === 'error' || stName === 'cancelled') ? 'is-error' : ''));
        return `<button type="button" class="hco-chat-pill ${selId === ag.id ? 'on' : ''}" data-hco-select-agent="${esc(ag.id)}" title="Inspect ${esc(ag.label)}'s live stream &amp; GUI"><span class="hco-chat-pill-dot ${dotCls}"></span>${esc(ag.label)}</button>`;
      })).join('');

      headerEl.innerHTML = `
        <div class="hco-chat-title-row">
          <div class="hco-mode-tabs" role="tablist" aria-label="Side panel mode">
            <button type="button" class="${inst.sideTab !== 'gui' ? 'on' : ''}" data-hco-side-tab="stream">Stream</button>
            <button type="button" class="${inst.sideTab === 'gui' ? 'on' : ''}" data-hco-side-tab="gui">Live GUI</button>
          </div>
          <span class="hco-spacer"></span>
          ${inst.sideTab !== 'gui'
            ? `<button type="button" class="hco-btn ${inst.showReasoning ? 'is-active' : ''}" data-hco-act="toggle-reasoning" title="Show or hide live reasoning &amp; thoughts">${inst.showReasoning ? 'Reasoning' : 'Reasoning Off'}</button>`
            : `${guiMeta.altPath ? `<button type="button" class="hco-btn ${inst.guiAlt ? 'is-active' : ''}" data-hco-act="toggle-gui-alt" title="Switch between ${esc(guiAgent.label)} WebUI and ${esc(guiMeta.altLabel || 'Alt')}">${esc(guiMeta.altLabel || 'Alt')}</button>` : ''}`}
          <button type="button" class="hco-btn" data-hco-spawn-canvas="${esc(guiAgentId)}" title="Spawn ${esc(guiAgent.label)}'s Canvas Object on Assimilis World">+ Canvas</button>
          <button type="button" class="hco-btn" data-hco-act="toggle-side-wide" title="Expand or compact side panel">${inst.sideWide ? 'Narrow' : 'Wide'}</button>
          <button type="button" class="hco-btn" data-hco-act="toggle-chat" title="Collapse side panel">×</button>
        </div>
        <div class="hco-chat-agents">${pills}</div>
      `;
    }

    const threadEl = pane.querySelector('[data-hco-chat-thread]');
    const guiWrap = pane.querySelector('[data-hco-gui-wrap]');
    if (inst.sideTab === 'gui') {
      if (threadEl) threadEl.hidden = true;
      if (guiWrap) {
        guiWrap.hidden = false;
        const targetUrl = agentGuiUrl(guiAgentId, !!inst.guiAlt);
        if (inst.lastGuiUrl !== targetUrl) {
          inst.lastGuiUrl = targetUrl;
          guiWrap.innerHTML = `
            <div class="hco-gui-bar">
              <strong>${esc(guiAgent.label)} Live GUI</strong>
              <span>${esc(targetUrl)}</span>
              <span class="hco-spacer"></span>
              <button type="button" class="hco-btn" data-hco-act="reload-gui" title="Reload agent GUI">Reload</button>
              <a class="hco-btn" href="${esc(targetUrl)}" target="_blank" rel="noopener" style="text-decoration:none">↗ Tab</a>
            </div>
            <iframe class="hco-gui-frame" data-hco-gui-frame src="${esc(targetUrl)}" title="${esc(guiAgent.label)} Live Agent Workspace" allow="microphone; clipboard-read; clipboard-write"></iframe>
          `;
        }
      }
      return;
    }

    if (guiWrap) guiWrap.hidden = true;
    if (!threadEl) return;
    threadEl.hidden = false;
    const wasNearBottom = threadEl.scrollHeight - threadEl.scrollTop - threadEl.clientHeight < 64;

    const chronoRuns = live.runs.slice().reverse();
    const visibleRuns = selId === 'all'
      ? chronoRuns
      : chronoRuns.filter((r) => (r.steps || []).some((s) => s.agent === selId) || r.manager === selId);

    // Fingerprint to avoid pointless DOM rebuilds when nothing changed
    const sig = [
      selId,
      inst.showReasoning ? '1' : '0',
      visibleRuns.map((r) => [
        r.id, r.status, (r.manager_thoughts || []).length,
        (r.final_output || '').length, (r.final_summary || '').length,
        (r.steps || []).map((s) => `${s.step_id}:${s.status}:${(s.thoughts || []).length}:${(s.live_text || '').length}:${(s.output || '').length}`).join(',')
      ].join(';')).join('|')
    ].join('#');
    if (inst.lastChatSig === sig) return;
    inst.lastChatSig = sig;

    if (!visibleRuns.length) {
      threadEl.innerHTML = `
        <div class="hco-chat-empty">
          <strong>${selAgent ? esc(selAgent.label) + ' is standing by' : 'Command Office Ready'}</strong><br>
          ${selAgent
            ? `No live turns for <strong>${esc(selAgent.label)}</strong> yet. Type a message below (it's routed to ${esc(selAgent.label)}) to watch its reasoning and reply stream live.`
            : `Send a message below or drag a Memory note onto any pod to watch real-time reasoning, thoughts, and replies stream here.`}
          ${selAgent ? `<div style="margin-top:8px"><button type="button" class="hco-btn" data-hco-select-agent="all">Show All Agents</button></div>` : ''}
        </div>
      `;
      return;
    }

    if (!inst.replyRegistry) inst.replyRegistry = new Map();
    inst.replyRegistry.clear();
    const registerReply = (key, text) => {
      if (!text) return '';
      inst.replyRegistry.set(key, text);
      return key;
    };

    threadEl.innerHTML = visibleRuns.map((r, rIdx) => {
      const rLive = r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing';
      const steps = Array.isArray(r.steps) ? r.steps : [];
      const rMgr = agentById(r.manager || live.manager);

      if (selAgent) {
        const matchedSteps = steps.filter((s) => s.agent === selId);
        const st = matchedSteps[0] || null;
        if (!st) {
          // Manager-only run without a step for itself
          const mgrThoughts = Array.isArray(r.manager_thoughts) ? r.manager_thoughts : [];
          const reply = r.final_output || r.final_summary || '';
          return `
            <div class="hco-msg-group">
              <div class="hco-msg-user">${esc(r.prompt || '')}</div>
              ${inst.showReasoning && mgrThoughts.length ? `
                <details class="hco-reason-box" ${rLive ? 'open' : ''}>
                  <summary><span>● ${esc(selAgent.label)} Reasoning (${mgrThoughts.length})</span></summary>
                  <ul class="hco-reason-list">${mgrThoughts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
                </details>
              ` : ''}
              <div class="hco-msg-assistant ${r.status === 'error' ? 'is-error' : ''}">
                <div class="hco-msg-meta"><strong>${esc(selAgent.label)}</strong><span>${esc(r.status)}</span></div>
                <div class="hco-msg-body">${reply ? renderReplyMarkup(reply) : (rLive ? '<span style="color:var(--hco-muted)">Thinking…</span><span class="hco-stream-cursor"></span>' : esc(r.final_summary || 'Done'))}</div>
              </div>
            </div>
          `;
        }
        const sLive = st.status === 'queued' || st.status === 'thinking' || st.status === 'working' || st.status === 'awaiting_approval';
        const thoughts = Array.isArray(st.thoughts) ? st.thoughts : [];
        const reply = st.output || st.live_text || st.summary || '';
        const errTxt = st.error ? `Error: ${st.error}` : '';
        const replyKey = registerReply(`step:${r.id || rIdx}:${st.step_id || selId}`, reply);
        return `
          <div class="hco-msg-group">
            <div class="hco-msg-user">${esc(st.task || r.prompt || '')}</div>
            ${inst.showReasoning && (thoughts.length || sLive) ? `
              <details class="hco-reason-box" ${sLive || inst.showReasoning ? 'open' : ''}>
                <summary><span>● ${esc(selAgent.label)} Thoughts (${thoughts.length}) · ${esc(st.status)}</span></summary>
                <ul class="hco-reason-list">${thoughts.length ? thoughts.map((t) => `<li>${esc(t)}</li>`).join('') : '<li>Initializing agent runtime…</li>'}</ul>
              </details>
            ` : ''}
            <div class="hco-msg-assistant ${st.status === 'error' ? 'is-error' : ''}">
              <div class="hco-msg-meta">
                <strong style="color:${esc(selAgent.accent || '#c084fc')}">${esc(selAgent.label)}</strong>
                ${st.model ? `<span>${esc(st.model)}</span>` : ''}
                <span>${esc(st.status)}</span>
                <span class="hco-spacer"></span>
                ${replyKey ? `<button type="button" class="hco-btn" style="padding:1px 6px;font-size:10px" data-hco-speak-key="${esc(replyKey)}" title="Speak reply using Assimilis Voice">Speak</button>` : ''}
                ${replyKey ? `<button type="button" class="hco-btn" style="padding:1px 6px;font-size:10px" data-hco-copy-key="${esc(replyKey)}">Copy</button>` : ''}
              </div>
              <div class="hco-msg-body">${errTxt ? esc(errTxt) : (reply ? renderReplyMarkup(reply) : '<span style="color:var(--hco-muted)">Waiting for response…</span>')}${sLive ? '<span class="hco-stream-cursor"></span>' : ''}</div>
            </div>
          </div>
        `;
      }

      // All / Manager combined view
      const mgrThoughts = Array.isArray(r.manager_thoughts) ? r.manager_thoughts : [];
      const liveStepText = steps.map((s) => s.live_text || s.output || s.summary).filter(Boolean).join('\n\n');
      const finalReply = r.final_output || r.final_summary || (!rLive ? liveStepText : '') || '';
      const finalKey = registerReply(`run:${r.id || rIdx}`, finalReply);
      const totalThoughts = mgrThoughts.length + steps.reduce((acc, s) => acc + (s.thoughts ? s.thoughts.length : 0), 0);

      const stepReasoningHtml = steps.map((s) => {
        const ag = agentById(s.agent);
        const ths = Array.isArray(s.thoughts) ? s.thoughts : [];
        return `
          <div class="hco-reason-step">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
              <strong style="color:${esc(ag.accent || '#38bdf8')}">${esc(s.agent_label || ag.label)}</strong>
              <span class="hco-pill" style="padding:1px 6px;font-size:9.5px">${esc(s.status)}</span>
              ${s.model ? `<span style="opacity:.7">${esc(s.model)}</span>` : ''}
            </div>
            ${ths.length ? `<ul class="hco-reason-list">${ths.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
          </div>
        `;
      }).join('');

      return `
        <div class="hco-msg-group">
          <div class="hco-msg-user">${esc(r.prompt || '')}</div>
          ${inst.showReasoning && (totalThoughts > 0 || rLive || r.plan_summary) ? `
            <details class="hco-reason-box" ${rLive ? 'open' : ''}>
              <summary><span>● Reasoning &amp; Delegation (${totalThoughts} thoughts · ${steps.length} pod${steps.length === 1 ? '' : 's'})</span></summary>
              ${r.plan_summary ? `<div style="margin-top:5px;color:var(--hco-text);font-size:11px"><strong>Plan:</strong> ${esc(r.plan_summary)}</div>` : ''}
              ${mgrThoughts.length ? `<ul class="hco-reason-list">${mgrThoughts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
              ${stepReasoningHtml}
            </details>
          ` : ''}
          <div class="hco-msg-assistant ${r.status === 'error' ? 'is-error' : ''}">
            <div class="hco-msg-meta">
              <strong style="color:${esc(rMgr.accent || '#c084fc')}">${esc(rMgr.label)}</strong>
              <span>${esc(r.status)}</span>
              <span class="hco-spacer"></span>
              ${finalKey ? `<button type="button" class="hco-btn" style="padding:1px 6px;font-size:10px" data-hco-speak-key="${esc(finalKey)}" title="Speak reply using Assimilis Voice">Speak</button>` : ''}
              ${finalKey ? `<button type="button" class="hco-btn" style="padding:1px 6px;font-size:10px" data-hco-copy-key="${esc(finalKey)}">Copy</button>` : ''}
            </div>
            <div class="hco-msg-body">${finalReply
              ? renderReplyMarkup(finalReply)
              : (liveStepText
                ? renderReplyMarkup(liveStepText)
                : `<span style="color:var(--hco-muted)">${r.status === 'planning' ? 'Manager is planning…' : r.status === 'synthesizing' ? 'Synthesizing final response…' : 'Agents are working…'}</span>`)}${rLive ? '<span class="hco-stream-cursor"></span>' : ''}</div>
          </div>
        </div>
      `;
    }).join('');

    if (wasNearBottom) {
      threadEl.scrollTop = threadEl.scrollHeight;
    }
  }

  function syncChrome(inst) {
    const root = inst.root;
    if (!root || !root.isConnected) return;
    const mgr = agentById(live.manager);
    const activeRuns = live.runs.filter((r) => r && (r.status === 'planning' || r.status === 'running' || r.status === 'synthesizing'));
    const pendingAir = live.airlock.filter((a) => a.status === 'pending');

    // Topbar
    const dot = root.querySelector('[data-hco-dot]');
    if (dot) {
      dot.classList.toggle('is-emergency', live.emergencyStopped);
      dot.classList.toggle('is-live', !live.emergencyStopped && activeRuns.length > 0);
    }
    const mgrPill = root.querySelector('[data-hco-mgr]');
    if (mgrPill) mgrPill.textContent = `Mgr: ${mgr.label}`;

    const airBtn = root.querySelector('[data-hco-airlock-btn]');
    if (airBtn) {
      airBtn.classList.toggle('is-gold', pendingAir.length > 0);
      airBtn.textContent = pendingAir.length ? `Airlock (${pendingAir.length})` : 'Airlock';
    }
    const audioBtn = root.querySelector('[data-hco-audio-btn]');
    if (audioBtn) {
      audioBtn.classList.toggle('is-active', audio.enabled);
      audioBtn.textContent = audio.enabled ? 'SFX: On' : 'SFX: Off';
    }
    const voiceBtn = root.querySelector('[data-hco-voice-btn]');
    if (voiceBtn) {
      voiceBtn.classList.toggle('is-active', voice.autoSpeak || voice.speaking);
      const pName = voice.getPersona().toUpperCase();
      voiceBtn.textContent = voice.speaking ? `Stop (${voice.activeEngineLabel})` : (voice.autoSpeak ? `Voice: ${pName}` : 'Voice: Off');
    }
    const personaSel = root.querySelector('[data-hco-voice-persona]');
    if (personaSel && personaSel.value !== voice.getPersona()) {
      personaSel.value = voice.getPersona();
    }

    // Emergency Banner
    const emBanner = root.querySelector('[data-hco-emergency]');
    if (emBanner) {
      emBanner.hidden = !live.emergencyStopped;
      if (live.emergencyStopped) {
        emBanner.innerHTML = `
          <span>EMERGENCY FREEZE ACTIVE — All active runs halted &amp; dumped to Vault</span>
          <button type="button" class="hco-btn" data-hco-open-uri="${esc(live.emergencyDumpUri || 'assimilis://memory/local/EMERGENCY_DUMP.md')}">Open EMERGENCY_DUMP.md</button>
          <button type="button" class="hco-btn is-active" data-hco-act="clear-emergency">Resume Operations</button>
        `;
      }
    }

    // Token Burn & Cost Radar
    const radar = root.querySelector('[data-hco-radar]');
    if (radar) {
      const pct = Math.min(100, Math.round((live.usage.todayTokens / 500000) * 100));
      const dash = `${Math.max(4, pct)} ${100 - Math.max(4, pct)}`;
      const stroke = pct >= 85 ? '#f43f5e' : (pct >= 60 ? '#fbbf24' : '#38bdf8');
      radar.innerHTML = `
        <svg class="hco-radar-svg" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="3.2"/>
          <circle cx="18" cy="18" r="15" fill="none" stroke="${stroke}" stroke-width="3.2" stroke-dasharray="${dash}" stroke-dashoffset="25" pathLength="100" transform="rotate(-90 18 18)"/>
          <text x="18" y="20" text-anchor="middle" fill="currentColor" font-size="7.5" font-weight="700">${pct}%</text>
        </svg>
        <div class="hco-radar-meta">
          <strong>Token Burn · ${fmtTokens(live.usage.todayTokens)}</strong>
          <span>Today $${live.usage.todayCost.toFixed(2)} · Month $${live.usage.monthCost.toFixed(2)}</span>
          <span>${activeRuns.length ? `${activeRuns.length} active stream(s)` : (pct >= 85 ? 'Throttle advisory' : 'Nominal velocity')}</span>
        </div>
      `;
    }

    // Draggable Dual-Tier Memory Dock
    const dock = root.querySelector('[data-hco-dock]');
    if (dock) {
      dock.hidden = !inst.showMemoryDock;
      if (inst.showMemoryDock) {
        const localChips = (live.vault.files || []).slice(0, 12).map((f) => {
          const name = f.path.split('/').pop().replace(/\.md$/i, '');
          const uri = 'assimilis://memory/local/' + encodeURI(f.path);
          const payload = JSON.stringify({ tier: 'local', path: f.path, title: name, uri });
          return `<span class="hco-mem-chip" draggable="true" data-hco-drag="${esc(payload)}" data-hco-open-uri="${esc(uri)}" title="Drag onto any Agent Pod to dispatch, or click to open">${esc(name)}</span>`;
        }).join('') || '<span class="hco-dock-label">No local notes yet</span>';

        const cloudChips = (live.cloud.files || []).slice(0, 10).map((f) => {
          const name = typeof f === 'string' ? f : (f.name || f.path || f.id || 'File');
          const id = typeof f === 'string' ? f : (f.id || f.name || name);
          const uri = 'assimilis://memory/cloud/' + encodeURIComponent(id);
          const payload = JSON.stringify({ tier: 'cloud', path: id, title: name, uri });
          return `<span class="hco-mem-chip is-cloud" draggable="true" data-hco-drag="${esc(payload)}" data-hco-open-uri="${esc(uri)}" title="Drag onto any Agent Pod to dispatch, or click to open">${esc(name)}</span>`;
        }).join('') || `<span class="hco-dock-label">${live.cloud.configured ? 'Drive folder empty' : 'Drive not connected'}</span>`;

        dock.innerHTML = `
          <div class="hco-dock-row">
            <span class="hco-dock-label">Local Vault (drag → pod):</span>
            ${localChips}
            <span class="hco-spacer"></span>
            <button type="button" class="hco-btn" data-hco-act="provision-mcp" title="Register direct Obsidian Vault MCP &amp; initialize .obsidian/">${live.vault.mcpReady ? 'Vault MCP ✓' : 'Provision Vault MCP'}</button>
            <button type="button" class="hco-btn" data-hco-open-uri="assimilis://memory/local/">Open Vault</button>
          </div>
          <div class="hco-dock-row">
            <span class="hco-dock-label">Cloud Spire:</span>
            ${cloudChips}
            <span class="hco-spacer"></span>
            <button type="button" class="hco-btn" data-hco-open-uri="assimilis://memory/cloud/">Open Drive</button>
          </div>
        `;
      }
    }

    // Active Overlay Card (Standup / Airlock / Peer Handoff)
    const overlay = root.querySelector('[data-hco-overlay]');
    if (overlay) {
      if (!inst.overlayMode) {
        overlay.hidden = true;
      } else if (inst.overlayMode === 'standup') {
        overlay.hidden = false;
        const st = live.standup;
        overlay.innerHTML = `
          <div class="hco-overlay-head">
            <span>Executive Manager Standup</span>
            <span class="hco-spacer"></span>
            <button type="button" class="hco-btn" data-hco-act="speak-standup" title="Speak briefing">Speak</button>
            <button type="button" class="hco-btn" data-hco-act="run-standup">Refresh</button>
            <button type="button" class="hco-btn" data-hco-act="close-overlay">×</button>
          </div>
          ${st ? `
            <div style="font-size:11px;color:var(--hco-muted)">Briefed by <strong>${esc(st.manager_label || mgr.label)}</strong> · ${esc(st.generated_at || '')}</div>
            <ul class="hco-standup-list">${(st.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
          ` : '<div style="font-size:12px;color:var(--hco-muted)">Aggregating live status across all pods…</div>'}
        `;
      } else if (inst.overlayMode === 'airlock') {
        overlay.hidden = false;
        overlay.innerHTML = `
          <div class="hco-overlay-head">
            <span>HITL Approval Airlock (${pendingAir.length} pending)</span>
            <span class="hco-spacer"></span>
            <button type="button" class="hco-btn" data-hco-act="test-airlock" title="Trigger a sample approval gate">Test Gate</button>
            <button type="button" class="hco-btn" data-hco-act="close-overlay">×</button>
          </div>
          ${pendingAir.length ? pendingAir.map((item) => `
            <div class="hco-airlock-item">
              <div><strong>${esc(item.agent_label || item.agent)}</strong> · <span style="color:var(--hco-amber)">${esc(String(item.risk || 'high').toUpperCase())}</span></div>
              <div><code>${esc(item.action)}</code></div>
              <div style="color:var(--hco-muted)">${esc(item.reason || '')}</div>
              <div class="hco-airlock-act">
                <button type="button" class="hco-btn is-active" data-hco-air-resolve="${esc(item.id)}" data-hco-air-op="approve">Approve</button>
                <button type="button" class="hco-btn is-kill" data-hco-air-resolve="${esc(item.id)}" data-hco-air-op="reject">Reject</button>
              </div>
            </div>
          `).join('') : '<div style="font-size:12px;color:var(--hco-muted)">Airlock clear. High-risk commands, pushes, or critical vault writes pause here with a golden shield until you approve.</div>'}
        `;
      } else if (inst.overlayMode === 'handoff') {
        overlay.hidden = false;
        const opts = live.agents.map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('');
        overlay.innerHTML = `
          <div class="hco-overlay-head">
            <span>Agent-to-Agent Peer Handoff</span>
            <span class="hco-spacer"></span>
            <button type="button" class="hco-btn" data-hco-act="close-overlay">×</button>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <select class="hco-select" style="flex:1" data-hco-ho-from>${opts}</select>
            <span>→</span>
            <select class="hco-select" style="flex:1" data-hco-ho-to>${opts}</select>
          </div>
          <textarea class="hco-field" rows="2" data-hco-ho-task placeholder="Describe work to pass directly between these two pods…"></textarea>
          <div style="display:flex;gap:6px;justify-content:flex-end">
            <button type="button" class="hco-btn" data-hco-act="fire-handoff-visual">Pulse Beam</button>
            <button type="button" class="hco-send" data-hco-act="fire-handoff">Dispatch Peer Handoff</button>
          </div>
        `;
        const toSel = overlay.querySelector('[data-hco-ho-to]');
        if (toSel && live.agents.length > 1) toSel.value = live.agents[1].id;
      }
    }

    // Time-Travel Replay Scrubber
    const scrub = root.querySelector('[data-hco-scrubber]');
    if (scrub) {
      const total = live.timeline.length;
      const maxIdx = Math.max(0, total - 1);
      if (!inst.replayMode) inst.replayIndex = maxIdx;
      const curEv = live.timeline[Math.min(inst.replayIndex, maxIdx)] || null;
      const modeBtn = scrub.querySelector('[data-hco-replay-toggle]');
      if (modeBtn) {
        modeBtn.classList.toggle('is-active', !inst.replayMode);
        modeBtn.classList.toggle('is-gold', inst.replayMode);
        modeBtn.textContent = inst.replayMode ? 'REPLAY' : '● LIVE';
      }
      const range = scrub.querySelector('[data-hco-scrub-range]');
      if (range) {
        range.max = String(maxIdx);
        range.value = String(Math.min(inst.replayIndex, maxIdx));
      }
      const info = scrub.querySelector('[data-hco-scrub-info]');
      if (info) {
        info.textContent = curEv
          ? `#${Math.min(inst.replayIndex, maxIdx) + 1}/${total} · ${curEv.type}${curEv.data && curEv.data.agent ? ' · ' + curEv.data.agent : ''}`
          : 'Timeline ready (0 events)';
      }
    }

    // Composer route select & placeholder
    const routeSel = root.querySelector('[data-hco-route]');
    if (routeSel && routeSel.options.length !== live.agents.length + 1) {
      const cur = inst.routeAgent || 'auto';
      routeSel.innerHTML = '<option value="auto">Auto (Manager)</option>' + live.agents.map((a) =>
        `<option value="${esc(a.id)}">Pod: ${esc(a.label)}</option>`
      ).join('');
      routeSel.value = cur;
    }
    const input = root.querySelector('[data-hco-input]');
    if (input) {
      const targetLbl = (inst.routeAgent && inst.routeAgent !== 'auto') ? agentById(inst.routeAgent).label : mgr.label;
      input.placeholder = `Message ${targetLbl} (or drop a memory chip onto any pod)…`;
    }

    // Live Chat & Streaming Reasoning Drawer
    syncChatPane(inst);
  }

  function syncAllChrome() {
    instances.forEach((inst) => {
      syncChrome(inst);
      if (reducedMotion()) drawScene(inst, performance.now());
    });
  }

  // ── Mount a Holographic Command Office Instance ──────────────────────────
  function mount(container, opts) {
    if (!container) return null;
    const id = (opts && opts.id) || ('hco_' + Math.random().toString(36).slice(2, 9));
    unmount(id);

    container.innerHTML = `
      <div class="hco-root" data-hco-id="${esc(id)}">
        <div class="hco-topbar">
          <div class="hco-brand">
            <span class="hco-brand-dot" data-hco-dot></span>
            <span>Command Office</span>
          </div>
          <span class="hco-pill" data-hco-mgr>Mgr: Hermes</span>
          <span class="hco-spacer"></span>
          <button type="button" class="hco-btn is-active" data-hco-chat-btn data-hco-act="toggle-chat" title="Toggle Live Chat, Reasoning &amp; Agent GUI Side Panel">Panel</button>
          <button type="button" class="hco-btn" data-hco-voice-btn data-hco-act="voice" title="Auto-speak replies using Assimilis Fish Audio / Advanced Voice">Voice: Off</button>
          <select class="hco-select" style="padding:3px 6px;font-size:11px" data-hco-voice-persona aria-label="Assimilis Fish Voice persona" title="Select Fish Audio / Advanced Voice persona">
            <option value="jarvis">JARVIS</option>
            <option value="ultron">Ultron</option>
            <option value="roamie">Roamie</option>
          </select>
          <button type="button" class="hco-btn" data-hco-act="standup" title="Manager Standup Briefing (Alt+B)">Standup</button>
          <button type="button" class="hco-btn" data-hco-act="handoff" title="Direct Agent-to-Agent Peer Handoff">Handoff</button>
          <button type="button" class="hco-btn" data-hco-act="airlock" data-hco-airlock-btn title="Human-in-the-Loop Approval Airlock">Airlock</button>
          <button type="button" class="hco-btn" data-hco-act="memory-dock" title="Toggle Draggable Dual-Tier Memory Dock">Memory</button>
          <button type="button" class="hco-btn" data-hco-act="audio" data-hco-audio-btn title="Spatial Web Audio Telemetry SFX">SFX: Off</button>
          <button type="button" class="hco-btn is-kill" data-hco-act="kill-switch" title="Emergency Freeze All &amp; Dump to Obsidian Vault (Ctrl+Shift+X)">KILL SWITCH</button>
        </div>

        <div class="hco-workspace">
          <div class="hco-stage-wrap" data-hco-stage>
            <canvas class="hco-canvas" data-hco-canvas></canvas>
            <div class="hco-scanlines" aria-hidden="true"></div>
            <div class="hco-emergency-banner" data-hco-emergency hidden></div>
            <div class="hco-hover-holo" data-hco-hover hidden></div>
            <div class="hco-dock" data-hco-standby aria-label="Standby agents"></div>
            <div class="hco-overlay-card" data-hco-overlay hidden></div>
            <div class="hco-radar-hud" data-hco-radar></div>
            <div class="hco-legend-hud" aria-hidden="true">
              <span class="hco-leg-item"><i class="hco-leg-dot" style="background:#34d399"></i>Exec</span>
              <span class="hco-leg-item"><i class="hco-leg-dot" style="background:#fbbf24"></i>Think/Mem</span>
              <span class="hco-leg-item"><i class="hco-leg-dot" style="background:#22d3ee"></i>Handoff</span>
              <span class="hco-leg-item"><i class="hco-leg-dot" style="background:#f43f5e"></i>Alert</span>
            </div>
          </div>

          <aside class="hco-chat-pane" data-hco-chat aria-label="Agent Stream and Live GUI Side Panel">
            <div class="hco-chat-head" data-hco-chat-head></div>
            <div class="hco-chat-thread" data-hco-chat-thread aria-live="polite"></div>
            <div class="hco-gui-wrap" data-hco-gui-wrap hidden></div>
          </aside>
        </div>

        <div class="hco-memory-dock" data-hco-dock hidden></div>

        <div class="hco-scrubber" data-hco-scrubber>
          <button type="button" class="hco-btn is-active" data-hco-replay-toggle data-hco-act="toggle-replay">● LIVE</button>
          <button type="button" class="hco-btn" data-hco-act="scrub-step" data-step="-1" title="Step back">◀</button>
          <input type="range" class="hco-scrub-range" data-hco-scrub-range min="0" max="0" value="0" aria-label="Time-travel workflow replay scrubber">
          <button type="button" class="hco-btn" data-hco-act="scrub-step" data-step="1" title="Step forward">▶</button>
          <span class="hco-scrub-info" data-hco-scrub-info>Timeline ready</span>
        </div>

        <form class="hco-composer" data-hco-form>
          <select class="hco-select" data-hco-route aria-label="Route directive to agent"></select>
          <input class="hco-composer-input" data-hco-input type="text" autocomplete="off" placeholder="Issue directive to Manager…" aria-label="Command Office directive">
          <button type="submit" class="hco-send" data-hco-send>Dispatch</button>
        </form>
      </div>
    `;

    const root = container.querySelector('.hco-root');
    const stageWrap = root.querySelector('[data-hco-stage]');
    const canvas = root.querySelector('[data-hco-canvas]');

    const inst = {
      id,
      container,
      root,
      stageWrap,
      canvas,
      cam: { yaw: 0.0, pitch: 0.62, zoom: 1.0, targetYaw: 0.0, targetPitch: 0.62, targetZoom: 1.0 },
      draggingCam: false,
      dragStart: null,
      hoverTarget: null,
      pinnedPodId: '',
      dropTargetAgentId: '',
      dockOpen: true,
      lastDockKey: '',
      podPos: new Map(),
      showMemoryDock: false,
      showChat: true,
      showReasoning: true,
      sideTab: 'stream',
      sideWide: false,
      guiAlt: false,
      lastGuiUrl: '',
      selectedAgentId: 'all',
      overlayMode: '',
      replayMode: false,
      replayIndex: 0,
      routeAgent: 'auto',
      hitTargets: [],
      replyRegistry: new Map(),
      lastHoverKey: '',
      lastChatSig: '',
      rafId: 0
    };

    function hitTest(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const sx = (inst.layoutW || canvas.clientWidth || r.width) / r.width;
      const sy = (inst.layoutH || canvas.clientHeight || r.height) / r.height;
      const x = (clientX - r.left) * sx;
      const y = (clientY - r.top) * sy;
      let best = null;
      let bestD = Infinity;
      for (const h of inst.hitTargets || []) {
        const d = Math.hypot(x - h.x, y - h.y);
        if (d <= h.r && d < bestD) { best = h; bestD = d; }
      }
      return best;
    }

    // Pointer orbit + hover thought stream + click actions
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      inst.draggingCam = true;
      inst.dragStart = { x: e.clientX, y: e.clientY, yaw: inst.cam.targetYaw, pitch: inst.cam.targetPitch, moved: false };
      stageWrap.classList.add('is-dragging-cam');
    });

    const onPointerMove = (e) => {
      if (inst.draggingCam && inst.dragStart) {
        const dx = e.clientX - inst.dragStart.x;
        const dy = e.clientY - inst.dragStart.y;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) inst.dragStart.moved = true;
        inst.cam.targetYaw = Math.max(-0.9, Math.min(0.9, inst.dragStart.yaw + dx * 0.0045));
        inst.cam.targetPitch = Math.max(0.32, Math.min(1.05, inst.dragStart.pitch + dy * 0.0035));
        return;
      }
      const hit = hitTest(e.clientX, e.clientY);
      inst.hoverTarget = hit;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (reducedMotion()) drawScene(inst, performance.now());
    };

    const onPointerUp = (e) => {
      if (!inst.draggingCam) return;
      const moved = inst.dragStart && inst.dragStart.moved;
      inst.draggingCam = false;
      inst.dragStart = null;
      stageWrap.classList.remove('is-dragging-cam');
      if (moved) return;

      const hit = hitTest(e.clientX, e.clientY);
      if (!hit) {
        inst.pinnedPodId = '';
        return;
      }
      if (hit.kind === 'manager') {
        if (inst.selectedAgentId === 'all' && inst.showChat) {
          triggerStandup(inst);
        } else {
          inst.selectedAgentId = 'all';
          inst.routeAgent = 'auto';
          inst.showChat = true;
          inst.pinnedPodId = '';
          const sel = root.querySelector('[data-hco-route]');
          if (sel) sel.value = 'auto';
          syncChrome(inst);
        }
      } else if (hit.kind === 'local-memory') {
        if (window.AssimilisWorld && window.AssimilisWorld.openMemoryUri) {
          window.AssimilisWorld.openMemoryUri('assimilis://memory/local/');
        } else {
          inst.showMemoryDock = true;
          syncChrome(inst);
        }
      } else if (hit.kind === 'cloud-memory') {
        if (window.AssimilisWorld && window.AssimilisWorld.openMemoryUri) {
          window.AssimilisWorld.openMemoryUri('assimilis://memory/cloud/');
        } else {
          inst.showMemoryDock = true;
          syncChrome(inst);
        }
      } else if (hit.kind === 'pod') {
        const same = inst.pinnedPodId === hit.agentId;
        inst.pinnedPodId = same ? '' : hit.agentId;
        inst.selectedAgentId = hit.agentId;
        inst.routeAgent = hit.agentId;
        inst.showChat = true;
        inst.lastHoverKey = '';
        const sel = root.querySelector('[data-hco-route]');
        if (sel) sel.value = hit.agentId;
        syncChrome(inst);
      }
    };

    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('dblclick', () => {
      inst.cam.targetYaw = 0; inst.cam.targetPitch = 0.62; inst.cam.targetZoom = 1.0;
    });
    canvas.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      inst.cam.targetZoom = Math.max(0.7, Math.min(1.65, inst.cam.targetZoom - e.deltaY * 0.001));
    }, { passive: false });

    // Interactive Drag-and-Drop Memory Chip -> Agent Pod Task Routing
    root.addEventListener('dragstart', (e) => {
      const chip = e.target.closest('[data-hco-drag]');
      if (!chip || !e.dataTransfer) return;
      e.dataTransfer.setData('application/x-assimilis-memory', chip.dataset.hcoDrag);
      e.dataTransfer.setData('text/plain', chip.dataset.hcoOpenUri || chip.textContent || '');
    });

    stageWrap.addEventListener('dragover', (e) => {
      e.preventDefault();
      stageWrap.classList.add('is-drop-active');
      const hit = hitTest(e.clientX, e.clientY);
      inst.dropTargetAgentId = (hit && hit.kind === 'pod') ? hit.agentId : (hit && hit.kind === 'manager' ? live.manager : '');
    });

    stageWrap.addEventListener('dragleave', () => {
      stageWrap.classList.remove('is-drop-active');
      inst.dropTargetAgentId = '';
    });

    stageWrap.addEventListener('drop', async (e) => {
      e.preventDefault();
      stageWrap.classList.remove('is-drop-active');
      const hit = hitTest(e.clientX, e.clientY);
      const targetAgent = (hit && hit.kind === 'pod') ? hit.agentId : live.manager;
      inst.dropTargetAgentId = '';
      const rawMem = e.dataTransfer && (e.dataTransfer.getData('application/x-assimilis-memory') || e.dataTransfer.getData('text/plain'));
      if (!rawMem) return;
      let memObj = null;
      try { memObj = JSON.parse(rawMem); } catch (_) { memObj = { tier: 'local', path: rawMem, title: rawMem, uri: rawMem }; }
      await dispatchMemoryToPod(inst, targetAgent, memObj);
    });

    // Click handlers for HUD controls
    root.addEventListener('click', async (e) => {
      const openUriEl = e.target.closest('[data-hco-open-uri]');
      if (openUriEl && !openUriEl.hasAttribute('data-hco-drag')) {
        openMemoryUri(openUriEl.dataset.hcoOpenUri);
        return;
      }
      const chipOpen = e.target.closest('.hco-mem-chip[data-hco-open-uri]');
      if (chipOpen) {
        openMemoryUri(chipOpen.dataset.hcoOpenUri);
        return;
      }
      const setMgrBtn = e.target.closest('[data-hco-set-mgr]');
      if (setMgrBtn) {
        const aid = setMgrBtn.dataset.hcoSetMgr;
        live.manager = aid;
        syncAllChrome();
        await apiFetch('/api/agents/delegation/manager', { manager: aid }).catch(() => {});
        return;
      }
      const dockToggle = e.target.closest('[data-hco-dock-toggle]');
      if (dockToggle) {
        inst.dockOpen = !inst.dockOpen;
        inst.lastDockKey = '';
        return;
      }
      const dockChip = e.target.closest('[data-hco-dock-agent]');
      if (dockChip) {
        // Bring a standby agent onto the floor (pinned, with its hologram open) and route the composer to it.
        const aid = dockChip.dataset.hcoDockAgent;
        inst.pinnedPodId = aid;
        inst.selectedAgentId = aid;
        inst.routeAgent = aid;
        inst.showChat = true;
        inst.lastHoverKey = '';
        const sel = root.querySelector('[data-hco-route]');
        if (sel) sel.value = aid;
        syncChrome(inst);
        return;
      }
      const compactBtn = e.target.closest('[data-hco-compact]');
      if (compactBtn) {
        const aid = compactBtn.dataset.hcoCompact;
        compactBtn.textContent = 'Compacting…';
        const res = await apiFetch('/api/agents/delegation/compact', { agent: aid }).catch(() => ({ ok: false }));
        compactBtn.textContent = res && res.ok ? 'Saved ✓' : 'Failed';
        setTimeout(() => { inst.lastHoverKey = ''; syncChrome(inst); }, 1400);
        return;
      }
      const pinRouteBtn = e.target.closest('[data-hco-pin-route]');
      if (pinRouteBtn) {
        inst.routeAgent = pinRouteBtn.dataset.hcoPinRoute;
        const sel = root.querySelector('[data-hco-route]');
        if (sel) sel.value = inst.routeAgent;
        const inp = root.querySelector('[data-hco-input]');
        if (inp) inp.focus();
        return;
      }
      const openAgentBtn = e.target.closest('[data-hco-open-agent]');
      if (openAgentBtn) {
        const ag = agentById(openAgentBtn.dataset.hcoOpenAgent);
        if (window.AssimilisCommand && window.AssimilisCommand.openAgent) window.AssimilisCommand.openAgent(ag);
        else if (ag.url) window.open(ag.url, '_blank', 'noopener');
        return;
      }
      const airResolve = e.target.closest('[data-hco-air-resolve]');
      if (airResolve) {
        await apiFetch('/api/agents/delegation/airlock', {
          op: airResolve.dataset.hcoAirOp,
          id: airResolve.dataset.hcoAirResolve
        }).catch(() => {});
        await refreshSnapshot();
        return;
      }

      const showGuiBtn = e.target.closest('[data-hco-show-gui]');
      if (showGuiBtn) {
        const aid = showGuiBtn.dataset.hcoShowGui || live.manager;
        inst.selectedAgentId = aid;
        inst.routeAgent = aid;
        inst.sideTab = 'gui';
        inst.guiAlt = false;
        inst.showChat = true;
        inst.pinnedPodId = '';
        const sel = root.querySelector('[data-hco-route]');
        if (sel) sel.value = aid;
        syncChrome(inst);
        return;
      }
      const spawnBtn = e.target.closest('[data-hco-spawn-canvas]');
      if (spawnBtn) {
        spawnAgentCanvasObject(spawnBtn.dataset.hcoSpawnCanvas || live.manager);
        return;
      }
      const sideTabBtn = e.target.closest('[data-hco-side-tab]');
      if (sideTabBtn) {
        inst.sideTab = sideTabBtn.dataset.hcoSideTab === 'gui' ? 'gui' : 'stream';
        syncChrome(inst);
        return;
      }
      const speakBtn = e.target.closest('[data-hco-speak-key], [data-hco-speak-text]');
      if (speakBtn) {
        const key = speakBtn.dataset.hcoSpeakKey;
        const txt = (key && inst.replyRegistry && inst.replyRegistry.get(key)) || speakBtn.dataset.hcoSpeakText || '';
        voice.speak(txt);
        return;
      }
      const selAgentBtn = e.target.closest('[data-hco-select-agent]');
      if (selAgentBtn) {
        const aid = selAgentBtn.dataset.hcoSelectAgent || 'all';
        inst.selectedAgentId = aid;
        inst.routeAgent = aid === 'all' ? 'auto' : aid;
        inst.guiAlt = false;
        const sel = root.querySelector('[data-hco-route]');
        if (sel) sel.value = inst.routeAgent;
        syncChrome(inst);
        return;
      }
      const copyTextBtn = e.target.closest('[data-hco-copy-key], [data-hco-copy-text]');
      if (copyTextBtn) {
        const key = copyTextBtn.dataset.hcoCopyKey;
        const txt = (key && inst.replyRegistry && inst.replyRegistry.get(key)) || copyTextBtn.dataset.hcoCopyText || '';
        if (txt && navigator.clipboard) {
          navigator.clipboard.writeText(txt).then(() => {
            copyTextBtn.textContent = 'Copied';
            setTimeout(() => { copyTextBtn.textContent = 'Copy'; }, 1200);
          }).catch(() => {});
        }
        return;
      }
      const actEl = e.target.closest('[data-hco-act]');
      if (!actEl) return;
      const act = actEl.dataset.hcoAct;
      if (act === 'toggle-chat') {
        inst.showChat = !inst.showChat;
        syncChrome(inst);
      } else if (act === 'toggle-reasoning') {
        inst.showReasoning = !inst.showReasoning;
        syncChrome(inst);
      } else if (act === 'toggle-side-wide') {
        inst.sideWide = !inst.sideWide;
        syncChrome(inst);
      } else if (act === 'toggle-gui-alt') {
        inst.guiAlt = !inst.guiAlt;
        inst.lastGuiUrl = '';
        syncChrome(inst);
      } else if (act === 'reload-gui') {
        const fr = root.querySelector('[data-hco-gui-frame]');
        if (fr) fr.src = fr.src;
      } else if (act === 'voice') {
        if (voice.speaking) {
          voice.stop();
        } else {
          voice.autoSpeak = !voice.autoSpeak;
          if (voice.autoSpeak) voice.speak('Assimilis Command Office voice online.');
          syncAllChrome();
        }
      } else if (act === 'standup' || act === 'run-standup') {
        await triggerStandup(inst);
      } else if (act === 'speak-standup') {
        if (live.standup && live.standup.summary) {
          voice.speak(live.standup.summary.replace(/[•]/g, ''));
        }
      } else if (act === 'airlock') {
        inst.overlayMode = inst.overlayMode === 'airlock' ? '' : 'airlock';
        syncChrome(inst);
      } else if (act === 'test-airlock') {
        await apiFetch('/api/agents/delegation/airlock', {
          op: 'request',
          agent: 'opencode',
          action: 'git push origin main --force',
          reason: 'Destructive git push intercepted by HITL Approval Airlock',
          risk: 'critical'
        }).catch(() => {});
        await refreshSnapshot();
      } else if (act === 'handoff') {
        inst.overlayMode = inst.overlayMode === 'handoff' ? '' : 'handoff';
        syncChrome(inst);
      } else if (act === 'fire-handoff' || act === 'fire-handoff-visual') {
        const fromSel = root.querySelector('[data-hco-ho-from]');
        const toSel = root.querySelector('[data-hco-ho-to]');
        const taskEl = root.querySelector('[data-hco-ho-task]');
        const fromA = (fromSel && fromSel.value) || 'opencode';
        const toA = (toSel && toSel.value) || 'opendesign';
        const task = (taskEl && taskEl.value.trim()) || `Direct peer handoff ${fromA} → ${toA}`;
        await apiFetch('/api/agents/delegation/handoff', {
          from_agent: fromA,
          to_agent: toA,
          task,
          dispatch: act === 'fire-handoff'
        }).catch(() => {});
        inst.overlayMode = '';
        syncChrome(inst);
      } else if (act === 'memory-dock') {
        inst.showMemoryDock = !inst.showMemoryDock;
        if (inst.showMemoryDock) refreshMeta();
        syncChrome(inst);
      } else if (act === 'provision-mcp') {
        actEl.textContent = 'Provisioning…';
        await apiFetch('/api/clis/install', { cli: 'obsidian-mcp' }).catch(() => {});
        await refreshMeta();
      } else if (act === 'audio') {
        audio.enabled = !audio.enabled;
        if (audio.enabled) audio.play('dispatch', 0);
        syncAllChrome();
      } else if (act === 'kill-switch') {
        await triggerEmergencyStop(inst);
      } else if (act === 'clear-emergency') {
        await apiFetch('/api/agents/delegation/emergency-stop', { clear: true }).catch(() => {});
        live.emergencyStopped = false;
        syncAllChrome();
      } else if (act === 'close-overlay') {
        inst.overlayMode = '';
        syncChrome(inst);
      } else if (act === 'unpin-pod') {
        inst.pinnedPodId = '';
        inst.lastHoverKey = '';
      } else if (act === 'toggle-replay') {
        inst.replayMode = !inst.replayMode;
        if (!inst.replayMode) inst.replayIndex = Math.max(0, live.timeline.length - 1);
        syncChrome(inst);
      } else if (act === 'scrub-step') {
        const delta = Number(actEl.dataset.step) || 0;
        inst.replayMode = true;
        inst.replayIndex = Math.max(0, Math.min(Math.max(0, live.timeline.length - 1), inst.replayIndex + delta));
        syncChrome(inst);
      }
    });

    // Scrubber range input
    const scrubRange = root.querySelector('[data-hco-scrub-range]');
    if (scrubRange) {
      scrubRange.addEventListener('input', () => {
        inst.replayMode = true;
        inst.replayIndex = Number(scrubRange.value) || 0;
        syncChrome(inst);
      });
    }

    // Composer submit
    const form = root.querySelector('[data-hco-form]');
    const routeSel = root.querySelector('[data-hco-route]');
    if (routeSel) {
      routeSel.addEventListener('change', () => {
        inst.routeAgent = routeSel.value || 'auto';
        inst.selectedAgentId = inst.routeAgent === 'auto' ? 'all' : inst.routeAgent;
        syncChrome(inst);
      });
    }
    const personaSelEl = root.querySelector('[data-hco-voice-persona]');
    if (personaSelEl) {
      personaSelEl.addEventListener('change', () => {
        voice.setPersona(personaSelEl.value);
      });
    }
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = root.querySelector('[data-hco-input]');
        const sendBtn = root.querySelector('[data-hco-send]');
        const text = input ? input.value.trim() : '';
        if (!text) return;
        if (input) input.value = '';
        if (sendBtn) sendBtn.disabled = true;
        inst.showChat = true;
        inst.replayMode = false;
        if (inst.routeAgent && inst.routeAgent !== 'auto') {
          inst.selectedAgentId = inst.routeAgent;
        }
        syncChrome(inst);
        try {
          const payload = { prompt: text, manager: live.manager, source: 'command-office' };
          if (inst.routeAgent && inst.routeAgent !== 'auto') payload.agents = [inst.routeAgent];
          const res = await apiFetch('/api/agents/delegation/run', payload);
          if (res && res.emergency_stopped) {
            live.emergencyStopped = true;
          }
          if (res && res.run) {
            upsertRun(res.run);
          } else if (res && res.error) {
            upsertRun({
              id: 'err_' + Date.now(),
              prompt: text,
              manager: live.manager,
              manager_label: agentById(live.manager).label,
              status: 'error',
              manager_thoughts: [],
              steps: [],
              final_summary: res.error,
              final_output: res.error
            });
          }
          syncAllChrome();
        } finally {
          if (sendBtn) sendBtn.disabled = false;
        }
      });
    }

    // Hotkeys (Alt+B for Standup, Ctrl+Shift+X for Emergency Kill Switch)
    const onKeydown = (e) => {
      if (!root.isConnected) return;
      if (e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        triggerStandup(inst);
      } else if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x')) {
        e.preventDefault();
        triggerEmergencyStop(inst);
      }
    };
    window.addEventListener('keydown', onKeydown);

    let resizeObs = null;
    if (typeof ResizeObserver === 'function' && stageWrap) {
      resizeObs = new ResizeObserver(() => {
        if (root.isConnected && !document.hidden) drawScene(inst, performance.now());
      });
      resizeObs.observe(stageWrap);
    }

    inst.cleanup = () => {
      if (inst.rafId) cancelAnimationFrame(inst.rafId);
      if (resizeObs) resizeObs.disconnect();
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeydown);
    };

    // RAF Animation Loop (strictly pauses when hidden or detached; static under reduced motion once laid out)
    let layoutRetries = 0;
    function loop(nowMs) {
      if (!root.isConnected) { unmount(id); return; }
      if (!document.hidden) drawScene(inst, nowMs);
      if (!reducedMotion()) {
        inst.rafId = requestAnimationFrame(loop);
      } else if ((!inst.layoutW || !inst.layoutH) && layoutRetries < 20) {
        layoutRetries += 1;
        inst.rafId = requestAnimationFrame(loop);
      } else {
        inst.rafId = 0;
      }
    }

    instances.set(id, inst);
    ensureStream();
    ensureMetaPolling();
    if (!live.connected && live.runs.length === 0) refreshSnapshot();
    syncChrome(inst);
    inst.rafId = requestAnimationFrame(loop);
    return inst;
  }

  function unmount(id) {
    const inst = instances.get(id);
    if (!inst) return;
    if (inst.cleanup) inst.cleanup();
    instances.delete(id);
  }

  // ── Command Office High-Level Actions ────────────────────────────────────
  function openMemoryUri(uri) {
    if (window.AssimilisWorld && window.AssimilisWorld.openMemoryUri) {
      window.AssimilisWorld.openMemoryUri(uri);
    }
  }

  async function triggerStandup(inst) {
    inst.overlayMode = 'standup';
    syncChrome(inst);
    const res = await apiFetch('/api/agents/delegation/standup', { question: "What's everyone working on?" }).catch(() => null);
    if (res && res.ok) live.standup = res;
    syncAllChrome();
  }

  async function triggerEmergencyStop(inst) {
    const res = await apiFetch('/api/agents/delegation/emergency-stop', {
      reason: 'Emergency Kill Switch triggered from Holographic Command Office'
    }).catch(() => null);
    if (res && res.ok) {
      live.emergencyStopped = true;
      live.emergencyDumpUri = (res.dump && res.dump.uri) || 'assimilis://memory/local/EMERGENCY_DUMP.md';
    }
    syncAllChrome();
  }

  async function dispatchMemoryToPod(inst, agentId, memObj) {
    const ag = agentById(agentId);
    const tier = memObj.tier === 'cloud' ? 'cloud' : 'local';
    let noteText = '';
    if (tier === 'local' && memObj.path) {
      const r = await apiFetch('/api/world/vault', { op: 'read', path: memObj.path }).catch(() => null);
      if (r && r.content) noteText = String(r.content).slice(0, 6000);
    } else if (tier === 'cloud' && memObj.path) {
      const r = await apiFetch('/api/memory/gdrive', { op: 'read', name: memObj.path, id: memObj.path }).catch(() => null);
      if (r && (r.content || r.text)) noteText = String(r.content || r.text).slice(0, 6000);
    }
    live.memPulses.push({ tier, agent: agentId, op: 'route', target: memObj.title || memObj.path || '', at: performance.now() });
    audio.play('memory', tier === 'local' ? -0.75 : 0.75);
    const prompt = `Analyze and act on memory context "${memObj.title || memObj.path}" (${memObj.uri || ''})`;
    await apiFetch('/api/agents/delegation/run', {
      prompt,
      manager: live.manager,
      agents: [agentId],
      context: noteText ? `Source URI: ${memObj.uri || ''}\n\n${noteText}` : `Source URI: ${memObj.uri || ''}`,
      source: 'command-office-drag-drop'
    }).catch(() => {});
    if (window.AssimilisCommand && window.AssimilisCommand.activity) {
      window.AssimilisCommand.activity(`Routed ${memObj.title || memObj.path} → ${ag.label}`);
    }
    inst.replayMode = false;
    syncAllChrome();
  }

  window.AssimilisCommandOffice = {
    mount,
    unmount,
    refresh: () => { refreshSnapshot(); refreshMeta(); },
    triggerStandup: () => { const first = instances.values().next().value; if (first) return triggerStandup(first); },
    emergencyStop: () => { const first = instances.values().next().value; if (first) return triggerEmergencyStop(first); },
    getState: () => ({
      connected: live.connected,
      manager: live.manager,
      agents: live.agents.slice(),
      runsCount: live.runs.length,
      timelineCount: live.timeline.length,
      pendingAirlock: live.airlock.filter((a) => a.status === 'pending').length,
      emergencyStopped: live.emergencyStopped,
      vault: Object.assign({}, live.vault),
      cloud: Object.assign({}, live.cloud),
      usage: Object.assign({}, live.usage)
    })
  };
})();
