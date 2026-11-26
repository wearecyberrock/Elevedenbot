/* All Agents in One (Bot HQ, MIT) standalone full-window GUI for Assimilis.
 * Uses Bot HQ's exact stylesheet (vendor/all-agents-in-one/bothq.css) & lib helpers
 * (vendor/all-agents-in-one/all-agents-in-one.js), routed to Assimilis's Hermes backend
 * and live-synced with the canvas object via window.opener/parent, localStorage, and BroadcastChannel.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'assimilis_world_state_v0_10';
  const ACTIVE_CANVAS_ID_KEY = 'assimilis_active_canvas_id';
  const CANVAS_STORAGE_PREFIX = 'assimilis_world_canvas_state_';
  const STANDALONE_STORAGE_KEY = 'assimilis_bothq_standalone_v1';

  const PICKER_SHAPES = ['blob', 'clover', 'cloud', 'diamond', 'hex', 'orbit', 'rounded', 'square', 'squircle', 'star'];

  const DEFAULT_BOTS = [
    {
      id: 'bot-manager',
      kind: 'bot',
      name: 'Manager',
      role: 'Swarm Manager & Lead Architect',
      isPrimary: true,
      color: 'cyan',
      avatarColor: 'cyan',
      avatarShape: 'squircle',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'ara', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['orchestrate', 'canvas-topology', 'task-routing'],
      memories: ['Lead coordinator of the Assimilis Swarm on Hermes'],
      routines: [{ id: 'rt-daily-triage', title: 'Swarm workspace triage', schedule: 'Daily · 09:00', enabled: true }],
      enabled: true,
      instructions: 'You are Manager, the primary Swarm coordinator on Assimilis Hermes. Break goals down cleanly, assign specialist agents, ensure System Check and Correction run on deliverables, and synthesize one verified final answer.'
    },
    {
      id: 'room-swarm',
      kind: 'room',
      name: 'Swarm HQ',
      role: 'Multi-Agent Room · 5 Specialists',
      isPrimary: false,
      color: 'cyan',
      avatarColor: 'cyan',
      avatarShape: 'clover',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'ara', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['swarm-orchestration', 'system-check', 'self-correction'],
      memories: [],
      routines: [],
      enabled: true,
      memberIds: ['bot-manager', 'bot-coder', 'bot-researcher', 'bot-syscheck', 'bot-correction'],
      instructions: 'Collaborative team room combining Manager, Coder, Researcher, System Check, and Correction on Assimilis Hermes.'
    },
    {
      id: 'bot-syscheck',
      kind: 'bot',
      name: 'System Check',
      role: 'Health, Invariant & Verification Agent',
      isPrimary: false,
      color: 'yellow',
      avatarColor: 'yellow',
      avatarShape: 'diamond',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'rex', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['invariant-check', 'edge-case-audit', 'regression-test'],
      memories: ['Always verify assumptions, wiring, error paths, and edge cases'],
      routines: [{ id: 'rt-syscheck-audit', title: 'Workspace integrity check', schedule: 'Daily · 18:00', enabled: true }],
      enabled: true,
      instructions: 'You are System Check. Audit plans, code, wired inputs, and outputs for broken assumptions, missing edge cases, race conditions, and invariant violations. Report concrete pass/fail checks.'
    },
    {
      id: 'bot-correction',
      kind: 'bot',
      name: 'Correction',
      role: 'Self-Correction & QA Patcher',
      isPrimary: false,
      color: 'orange',
      avatarColor: 'orange',
      avatarShape: 'star',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'eve', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['self-correction', 'patch-fix', 'defensive-qa'],
      memories: ['Fix every flaw found by System Check before returning to the user'],
      routines: [],
      enabled: true,
      instructions: 'You are Correction. Take findings from System Check and prior specialists, resolve ambiguities, patch defects or omissions directly, and produce crisp corrected fixes.'
    },
    {
      id: 'bot-coder',
      kind: 'bot',
      name: 'Coder',
      role: 'Software Engineer',
      isPrimary: false,
      color: 'green',
      avatarColor: 'green',
      avatarShape: 'hex',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'leo', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['coding', 'debugging', 'refactor', 'opencode-handoff'],
      memories: ['Prefer clean, testable implementations ready for OpenCode execution'],
      routines: [],
      enabled: true,
      instructions: 'Write clean, tested, production-ready code, architecture diffs, and shell verification steps.'
    },
    {
      id: 'bot-researcher',
      kind: 'bot',
      name: 'Researcher',
      role: 'Deep Analysis & Synthesis',
      isPrimary: false,
      color: 'blue',
      avatarColor: 'blue',
      avatarShape: 'orbit',
      provider: 'hermes',
      model: 'assimilis-hermes',
      voice: { voice: 'sal', speed: 1.0, language: 'en' },
      computer: { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 },
      skills: ['research', 'synthesis', 'doc-audit'],
      memories: [],
      routines: [],
      enabled: true,
      instructions: 'Investigate APIs, docs, trade-offs, and constraints carefully and cite concrete findings.'
    }
  ];

  const params = new URLSearchParams(window.location.search || '');
  const requestedObjId = params.get('obj') || '';
  const isEmbed = params.get('embed') === '1';
  const inShell = (() => { try { return window.self !== window.top; } catch (_) { return true; } })();
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.assimilisShell === 'theme' && (e.data.theme === 'dark' || e.data.theme === 'light')) {
      document.documentElement.dataset.theme = e.data.theme;
      if (typeof team !== 'undefined' && team) { team.theme = e.data.theme; try { render(); } catch (_) {} }
    }
  });

  let idSeq = 0;
  const uid = (p) => (p || 'id') + '-' + Date.now().toString(36) + '-' + (++idSeq);

  function lib() {
    return typeof window !== 'undefined' && window.AllAgentsInOne ? window.AllAgentsInOne : null;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function jsStr(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '');
  }

  function apiRoot() {
    const p = window.location.pathname || '';
    if (p.startsWith('/assimilis/')) return window.location.origin + '/assimilis/';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/') + 1);
    return window.location.origin + '/';
  }

  let cachedCsrfToken = '';
  let csrfPromise = null;

  function readWindowCsrfToken() {
    try {
      if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) {
        return String(window.__HERMES_CONFIG__.csrfToken);
      }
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
    return '';
  }

  async function ensureCsrfToken(forceRefresh) {
    if (!forceRefresh) {
      if (cachedCsrfToken) return cachedCsrfToken;
      const wTok = readWindowCsrfToken();
      if (wTok) {
        cachedCsrfToken = wTok;
        return cachedCsrfToken;
      }
    }
    if (csrfPromise && !forceRefresh) return csrfPromise;
    csrfPromise = (async () => {
      try {
        const res = await fetch(apiRoot(), { method: 'GET', credentials: 'include', cache: 'no-store' });
        if (res.ok) {
          const html = await res.text();
          const m = html.match(/csrfToken\s*:\s*"([^"]*)"/);
          if (m && m[1]) {
            cachedCsrfToken = m[1];
            return cachedCsrfToken;
          }
        }
      } catch (_) {}
      return cachedCsrfToken || '';
    })();
    try {
      return await csrfPromise;
    } finally {
      csrfPromise = null;
    }
  }

  async function hermesApi(path, body, method, _retry) {
    const clean = path.startsWith('/') ? path.slice(1) : path;
    const url = apiRoot() + clean;
    const reqMethod = (method || (body !== undefined ? 'POST' : 'GET')).toUpperCase();
    const isUnsafe = /^(POST|PUT|PATCH|DELETE)$/.test(reqMethod);
    const headers = { 'Content-Type': 'application/json' };
    if (isUnsafe) {
      const csrf = await ensureCsrfToken(false);
      if (csrf) headers['X-Hermes-CSRF-Token'] = csrf;
    }
    const opts = { method: reqMethod, credentials: 'include', headers };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    if (res.status === 403 && isUnsafe && !_retry) {
      cachedCsrfToken = '';
      const fresh = await ensureCsrfToken(true);
      if (fresh) return hermesApi(path, body, method, true);
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ---------- a picture, video or sound a reply points at ----------
  // A studio model (ComfyUI, Higgsfield, Open Generative AI) answers with the address of the file it kept on this
  // server: "![prompt](api/media?path=<file>)" for a picture, "[Open generated video](api/media?path=<file>)" for a
  // video. The rules are the World chat's (chatMediaSource in assimilis-notes.js): that address is used as it is,
  // never wrapped in api/media a second time, and its kind is read from the file's own name. Nothing else is loaded:
  // a picture at another site stays a link, so that site cannot see this page being read.
  const MEDIA_IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
  const MEDIA_AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|flac|opus|oga)$/i;
  const MEDIA_VIDEO_EXT = /\.(mp4|webm|mkv|mov|ogv|m4v)$/i;

  function ownMediaSource(ref) {
    let r = String(ref || '').trim();
    if (r.startsWith(apiRoot())) r = r.slice(apiRoot().length);
    const own = /^\/?api\/media\?path=([^&#\s]+)$/.exec(r);
    if (!own) return null;
    let file = '';
    try { file = decodeURIComponent(own[1]); } catch (_) { return null; }
    const kind = MEDIA_VIDEO_EXT.test(file) ? 'video' : MEDIA_AUDIO_EXT.test(file) ? 'audio' : MEDIA_IMAGE_EXT.test(file) ? 'image' : 'file';
    return { url: apiRoot() + 'api/media?path=' + own[1], kind, name: file.split('/').pop() || 'file' };
  }

  // The picture, or a player, with a way to open the file and to keep it. No handler is written into the page here.
  function mediaHtml(src, alt) {
    const url = escHtml(src.url), name = escHtml(src.name);
    const label = escHtml(String(alt || src.name).replace(/\s+/g, ' ').trim().slice(0, 120) || src.name);
    const link = (href, text, extra) => `<a class="link-btn link-btn--small" href="${href}" ${extra}>${text}</a>`;
    const save = link(url, 'Download', `download="${name}"`);
    if (src.kind === 'image') {
      return `<span class="hq-media hq-media--image"><a class="hq-media__view" href="${url}" target="_blank" rel="noopener" title="Open the picture in a new tab"><img src="${url}" alt="${label}" loading="lazy"></a><span class="hq-media__foot">${link(url, 'Open', 'target="_blank" rel="noopener"')}${save}</span></span>`;
    }
    if (src.kind === 'video' || src.kind === 'audio') {
      // The server sends a video or a sound as a download unless it is asked for inline.
      const play = url + '&amp;inline=1';
      const tag = src.kind === 'video'
        ? `<video src="${play}" controls playsinline preload="metadata" aria-label="${label}"></video>`
        : `<audio src="${play}" controls preload="metadata" aria-label="${label}"></audio>`;
      return `<span class="hq-media hq-media--${src.kind}">${tag}<span class="hq-media__foot">${link(play, 'Open', 'target="_blank" rel="noopener"')}${save}</span></span>`;
    }
    return `<span class="hq-media hq-media--file"><span class="hq-media__name">${name}</span><span class="hq-media__foot">${save}</span></span>`;
  }

  // Each picture or file link is taken out of the text before the markdown is read and put back, drawn, after it.
  // Inside code it is put back as it was written.
  const HELD = /(\d+)/g;
  let mdHeld = [];
  function holdMedia(raw) {
    mdHeld = [];
    const put = (html, src) => { mdHeld.push({ html, src }); return '' + (mdHeld.length - 1) + ''; };
    let text = String(raw == null ? '' : raw).replace(/[]/g, '');
    text = text.replace(/!\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g, (all, alt, ref) => {
      const src = ownMediaSource(ref);
      if (src) return put(mediaHtml(src, alt), all);
      if (!/^https?:\/\//i.test(ref)) return all;
      let host = '';
      try { host = new URL(ref).host; } catch (_) { return all; }
      return put(`<a href="${escHtml(ref)}" target="_blank" rel="noopener noreferrer" title="Not loaded automatically, so the site cannot see you read this. Opens ${escHtml(host)}.">Open image · ${escHtml(host)}</a>`, all);
    });
    text = text.replace(/\[([^\]\n]+)\]\(\s*(\/?api\/media\?path=[^\s)&#]+)\s*\)/g, (all, _t, ref) => {
      const src = ownMediaSource(ref);
      return src ? put(mediaHtml(src, ''), all) : all;                      // the link's words ("Open generated video") name an action, not the file
    });
    return text;
  }
  const heldHtml = (s) => escHtml(s).replace(HELD, (_, i) => (mdHeld[i] ? mdHeld[i].html : ''));
  const heldSrc = (s) => String(s == null ? '' : s).replace(HELD, (_, i) => (mdHeld[i] ? mdHeld[i].src : ''));

  function renderInlineSpansHtml(spans) {
    if (!Array.isArray(spans)) return heldHtml(spans || '');
    return spans.map((sp) => {
      if (!sp) return '';
      if (sp.t === 'text') return heldHtml(sp.s);
      if (sp.t === 'code') return `<code>${escHtml(heldSrc(sp.s))}</code>`;
      if (sp.t === 'b') return `<strong>${renderInlineSpansHtml(sp.c)}</strong>`;
      if (sp.t === 'i') return `<em>${renderInlineSpansHtml(sp.c)}</em>`;
      if (sp.t === 's') return `<del>${renderInlineSpansHtml(sp.c)}</del>`;
      if (sp.t === 'a') return `<a href="${escHtml(heldSrc(sp.href))}" target="_blank" rel="noopener noreferrer">${renderInlineSpansHtml(sp.c)}</a>`;
      return '';
    }).join('');
  }

  function renderMdBlocksHtml(blocks) {
    return blocks.map((b) => {
      if (b.t === 'p' || b.t === 'src') return `<p>${renderInlineSpansHtml(b.c)}</p>`;
      if (b.t === 'h') {
        const lvl = Math.min(6, Math.max(1, b.level || 3));
        return `<h${lvl}>${renderInlineSpansHtml(b.c)}</h${lvl}>`;
      }
      if (b.t === 'hr') return '<hr>';
      if (b.t === 'code') return `<pre><code>${escHtml(heldSrc(b.s))}</code></pre>`;
      if (b.t === 'quote') return `<blockquote>${renderMdBlocksHtml(b.c || [])}</blockquote>`;
      if (b.t === 'ul' || b.t === 'ol') {
        const tag = b.t;
        return `<${tag}>${(b.items || []).map((it) => `<li>${renderInlineSpansHtml(it.c)}${it.sub ? renderMdBlocksHtml([it.sub]) : ''}</li>`).join('')}</${tag}>`;
      }
      if (b.t === 'table') {
        const ths = (b.head || []).map((c) => `<th>${renderInlineSpansHtml(c)}</th>`).join('');
        const trs = (b.rows || []).map((r) => `<tr>${r.map((c) => `<td>${renderInlineSpansHtml(c)}</td>`).join('')}</tr>`).join('');
        return `<div class="md-table"><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
      }
      return '';
    }).join('');
  }

  function renderMarkdownSafe(text) {
    const raw = holdMedia(text);
    try {
      if (window.Roamie && window.Roamie.md && typeof window.Roamie.md.blocks === 'function') {
        try {
          return renderMdBlocksHtml(window.Roamie.md.blocks(raw));
        } catch (_) {}
      }
      return raw.split(/\n{2,}/).map((p) => `<p>${heldHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
    } finally {
      mdHeld = [];
    }
  }

  function getCanvasStorageKey(id) {
    if (!id || id === 'default') return STORAGE_KEY;
    return CANVAS_STORAGE_PREFIX + id;
  }

  function findHostWorld() {
    try {
      if (window.parent && window.parent !== window && window.parent.AssimilisWorld) return window.parent.AssimilisWorld;
    } catch (_) {}
    try {
      if (window.opener && window.opener.AssimilisWorld) return window.opener.AssimilisWorld;
    } catch (_) {}
    return null;
  }

  function readCanvasSnapshotFromStorage() {
    try {
      const cid = localStorage.getItem(ACTIVE_CANVAS_ID_KEY) || 'default';
      const keys = [getCanvasStorageKey(cid), STORAGE_KEY];
      for (const key of keys) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.objects)) {
          // Only the object this view was opened for: the navbar tab never reads a canvas's Bot HQ.
          const obj = requestedObjId ? parsed.objects.find((o) => o && o.id === requestedObjId) : null;
          if (obj) return { storageKey: key, worldState: parsed, obj };
        }
      }
    } catch (_) {}
    return null;
  }

  function upgradeBot(b, idx) {
    const def = DEFAULT_BOTS[idx] || DEFAULT_BOTS[0];
    const color = b.avatarColor || b.color || def.color || 'cyan';
    b.color = color;
    b.avatarColor = color;
    if (!b.kind) b.kind = b.id === 'room-swarm' || Array.isArray(b.memberIds) ? 'room' : 'bot';
    if (!b.avatarShape) b.avatarShape = def.avatarShape || PICKER_SHAPES[idx % PICKER_SHAPES.length];
    if (b.enabled === undefined) b.enabled = true;
    if (!b.provider) b.provider = 'hermes';
    if (!b.model) b.model = 'assimilis-hermes';
    if (!b.voice || typeof b.voice !== 'object') b.voice = { voice: (def.voice && def.voice.voice) || 'ara', speed: 1.0, language: 'en' };
    if (!b.computer || typeof b.computer !== 'object') b.computer = { status: 'on', mode: 'agent-desk', vncUrl: '', width: 1280, height: 800 };
    if (!Array.isArray(b.skills)) b.skills = (def.skills || ['hermes-agent']).slice();
    if (!Array.isArray(b.memories)) b.memories = (def.memories || []).slice();
    if (!Array.isArray(b.routines)) b.routines = (def.routines || []).map((r) => Object.assign({}, r));
    return b;
  }

  function normalizeTeamState(raw) {
    const t = (raw && typeof raw === 'object') ? JSON.parse(JSON.stringify(raw)) : {
      roomName: 'Swarm HQ',
      mode: 'swarm',
      theme: (localStorage.getItem('hermes-theme') || localStorage.getItem('bothq-theme') || 'dark') === 'light' ? 'light' : 'dark',
      view: 'chat',
      detailsTab: 'activity',
      tasksFilter: 'all',
      selectedBotId: 'room-swarm',
      bots: DEFAULT_BOTS.map((b) => JSON.parse(JSON.stringify(b))),
      transcripts: {},
      botTasks: [],
      library: [],
      tasks: [],
      connectedApps: { wahgwan: true, github: true, orgo: true, telegram: false, slack: false, discord: false }
    };
    if (!Array.isArray(t.bots) || !t.bots.length) {
      t.bots = DEFAULT_BOTS.map((b) => JSON.parse(JSON.stringify(b)));
    } else {
      const haveRoom = t.bots.some((b) => b.kind === 'room' || b.id === 'room-swarm');
      const haveManager = t.bots.some((b) => b.id === 'bot-manager' || b.name === 'Manager');
      const haveSysCheck = t.bots.some((b) => b.id === 'bot-syscheck' || b.name === 'System Check');
      const haveCorrection = t.bots.some((b) => b.id === 'bot-correction' || b.name === 'Correction');
      if (!haveManager) t.bots.unshift(JSON.parse(JSON.stringify(DEFAULT_BOTS[0])));
      if (!haveRoom) t.bots.splice(1, 0, JSON.parse(JSON.stringify(DEFAULT_BOTS[1])));
      if (!haveSysCheck) t.bots.push(JSON.parse(JSON.stringify(DEFAULT_BOTS[2])));
      if (!haveCorrection) t.bots.push(JSON.parse(JSON.stringify(DEFAULT_BOTS[3])));
      t.bots.forEach((b, i) => upgradeBot(b, i));
      if (!t.bots.some((b) => b.isPrimary && b.kind !== 'room')) {
        const fb = t.bots.find((b) => b.kind !== 'room');
        if (fb) fb.isPrimary = true;
      }
      const rm = t.bots.find((b) => b.kind === 'room');
      if (rm && (!Array.isArray(rm.memberIds) || !rm.memberIds.length)) {
        rm.memberIds = t.bots.filter((b) => b.kind !== 'room').map((b) => b.id);
      }
    }
    if (!Array.isArray(t.tasks)) t.tasks = [];
    if (!Array.isArray(t.botTasks)) t.botTasks = [];
    if (!Array.isArray(t.library)) t.library = [];
    if (!t.transcripts || typeof t.transcripts !== 'object') t.transcripts = {};
    if (!t.connectedApps || typeof t.connectedApps !== 'object') {
      t.connectedApps = { wahgwan: true, github: true, orgo: true, telegram: false, slack: false, discord: false };
    }
    if (!t.mode) t.mode = 'swarm';
    if (!t.theme) t.theme = 'dark';
    if (!t.view) t.view = 'chat';
    if (!t.detailsTab) t.detailsTab = 'activity';
    if (!t.tasksFilter) t.tasksFilter = 'all';
    if (!t.selectedBotId || !t.bots.some((b) => b.id === t.selectedBotId)) {
      const rm = t.bots.find((b) => b.kind === 'room');
      t.selectedBotId = rm ? rm.id : t.bots[0].id;
    }
    t.bots.forEach((b) => {
      if (!Array.isArray(t.transcripts[b.id]) || !t.transcripts[b.id].length) {
        const now = Date.now() - 60000;
        if (b.kind === 'room') {
          t.transcripts[b.id] = [
            { type: 'event', id: uid('ev'), label: 'Swarm HQ linked to Assimilis Hermes backend', timestamp: now },
            {
              type: 'message',
              id: uid('msg'),
              sender: 'bot',
              senderBotId: 'bot-manager',
              senderName: 'Manager',
              senderColor: 'cyan',
              text: 'Swarm HQ is online on Assimilis Hermes. Assign any goal below — **Manager** coordinates **Coder** & **Researcher**, runs **System Check**, and passes through **Correction** before delivering the final verified result.',
              timestamp: now + 1000
            }
          ];
        } else {
          t.transcripts[b.id] = [
            { type: 'event', id: uid('ev'), label: `Hermes · profile ${b.id} · ready`, timestamp: now },
            {
              type: 'message',
              id: uid('msg'),
              sender: 'bot',
              senderBotId: b.id,
              senderName: b.name,
              senderColor: b.color,
              text: `Hi, I'm **${b.name}** (${b.role}). My session runs on Assimilis's Hermes backend and stays synced with the canvas.`,
              timestamp: now + 1000
            }
          ];
        }
      }
    });
    return t;
  }

  let activeObjId = requestedObjId || '';
  let activeTitle = 'All Agents in One · Bot HQ';
  let upstreamList = [];
  let downstreamList = [];
  let team = null;

  const NARROW = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 780px)').matches;

  const rt = {
    busy: false,
    runId: 0,
    streams: new Map(),
    botLive: new Map(),
    sidebarCollapsed: NARROW,   // on a narrow screen the chat takes the width (bothq.css, max-width: 780px)
    detailsOpen: !NARROW,
    modal: null,
    botSettingsTab: 'general',
    appSettingsTab: 'general',
    botSettingsTargetId: null,
    pillMenuOpen: false,
    plusMenuOpen: false,
    accountMenuOpen: false,
    searchQuery: '',
    createShape: 'squircle',
    createColor: 'orange',
    groupMembers: new Set(['bot-manager', 'bot-coder', 'bot-researcher', 'bot-syscheck', 'bot-correction']),
    expandedSteps: new Set(),
    openedSteps: null,          // the steps chip the reader has just opened (its list rises in once)
    viewer: null,
    voiceCall: null,
    dictating: false,
    _sr: null,
    lastToolLog: new Map(),
    toastMsg: '',
    tick: 0
  };

  let chan = null;
  if (typeof BroadcastChannel === 'function') {
    try { chan = new BroadcastChannel('assimilis-aaio'); } catch (_) {}
  }

  // DAOP2 step 2 (owner, 2026-11-20): every Bot HQ is its own instance, and its team lives on the server
  // (/api/world/bothq). The navbar tab is instance "tab"; a Bot HQ on a canvas is its object's id. Views of the same
  // instance only tell each other "it changed" (BroadcastChannel 'assimilis-aaio', {type:'aaio-updated'}) and read it
  // back from the server, so no view ever overwrites another with a stale copy, and nothing here writes the canvas.
  const INSTANCE_ID = requestedObjId || 'tab';
  const VIEW_ID = Math.random().toString(36).slice(2);
  let teamRev = 0;
  let lastSavedJson = '';
  let saveTimer = null;
  let saving = false;
  let loaded = false;                         // nothing is saved before this view has read the server copy

  // What this browser already had for the instance, read once to seed its first server copy (never written back).
  function seedTeam() {
    if (requestedObjId) {
      const found = readCanvasSnapshotFromStorage();
      if (found && found.obj) {
        activeTitle = found.obj.title || activeTitle;
        return found.obj.aaioTeam || null;
      }
      return null;
    }
    try {
      const raw = localStorage.getItem(STANDALONE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return null;
  }

  // The wires of a canvas Bot HQ (read only, for the details panel), when its World opened this view.
  function readWiring() {
    const host = findHostWorld();
    if (!requestedObjId || !host || typeof host.aaioGetObjState !== 'function') return;
    try {
      const snap = host.aaioGetObjState(requestedObjId);
      if (snap) {
        activeTitle = snap.title || activeTitle;
        upstreamList = snap.upstream || [];
        downstreamList = snap.downstream || [];
      }
    } catch (_) {}
  }

  // One model list for every agent (DAOP2 step 3): every bot picks from every agent's models, grouped by type.
  // A bot runs on Hermes, so a model it can run has runs.hermes; the others are listed, greyed, with where they run.
  let sharedModels = null;
  async function loadSharedModels() {
    try {
      const d = await hermesApi('/api/models/all', undefined, 'GET');
      sharedModels = d && Array.isArray(d.models) ? d : { types: [], models: [] };
    } catch (_) { sharedModels = { types: [], models: [] }; }
    try { await loadModelRouting(true); } catch (_) {}
    render();
  }
  // A model by task (owner order 2026-11-22, item 1): a bot set to "Auto" asks the server which model fits the goal
  // of each run (api/model_router.py), or the owner's own choice for that task. The page only offers it.
  let modelRouting = null;
  let modelRoutingAt = 0;
  async function loadModelRouting(force) {
    if (modelRouting && !force && Date.now() - modelRoutingAt < 60000) return modelRouting;
    try {
      const d = await hermesApi('/api/models/routing', undefined, 'GET');
      modelRouting = d && Array.isArray(d.tasks) ? d : { tasks: [], auto_default: false };
    } catch (_) { modelRouting = modelRouting || { tasks: [], auto_default: false }; }
    modelRoutingAt = Date.now();
    return modelRouting;
  }
  function isAutoModel(id) { return /^auto(:[a-z]+)?$/.test(String(id || '')); }
  function isMediaModel(id) { return /^(higgsfield|ogai|comfyui|speech):/.test(String(id || '')); }
  // -> { model, complete: it runs through /api/world/models/complete, routed: what Auto chose (or null) }
  async function routeModel(picked, text) {
    let want = String(picked || '');
    if (!want || want === 'assimilis-hermes') { want = ''; const r = await loadModelRouting(); if (r.auto_default) want = 'auto'; }
    if (!isAutoModel(want)) return { model: want, complete: isMediaModel(want) || want.startsWith('opencode:') || want.startsWith('openmausbot:'), routed: null };
    try {
      const r = await hermesApi('/api/models/route', { model: want, prompt: String(text || '').slice(0, 8000) });
      if (!r || typeof r.model !== 'string') throw new Error('No route');
      return { model: r.model, complete: r.via === 'complete', routed: { task: r.task, taskLabel: r.task_label, label: r.label, by: r.by, say: r.say || '' } };
    } catch (_) {
      return { model: '', complete: false, routed: null };       // the server could not say: the Settings model answers
    }
  }
  function sharedModelLabel(id) {
    if (isAutoModel(id)) return 'Auto';
    if (!id || id === 'assimilis-hermes') return modelRouting && modelRouting.auto_default ? 'Auto (default)' : 'Assimilis default';
    const m = sharedModels && sharedModels.models.find((x) => x.runs && (x.runs.hermes === id || x.runs.assimilis === id));
    return m ? m.label : id;
  }
  function sharedModelOptions(cur) {
    const current = cur && cur !== 'assimilis-hermes' ? cur : '';
    if (!sharedModels) return `<option value="${escHtml(current || 'assimilis-hermes')}" selected>${escHtml(sharedModelLabel(current))}</option>`;
    const types = sharedModels.types || [];
    const rank = (t) => (t === 'text' || t === 'code' ? 0 : 100) + Math.max(0, types.findIndex((x) => x.id === t));
    const groups = new Map();
    sharedModels.models.slice().sort((a, b) => rank(a.type) - rank(b.type)).forEach((m) => {
      const g = ((types.find((x) => x.id === m.type) || {}).label || m.type) + ' · ' + m.provider;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(m);
    });
    const autoOn = Boolean(modelRouting && modelRouting.auto_default);
    let html = `<option value="assimilis-hermes"${current ? '' : ' selected'}>${autoOn ? 'Auto (default): on for every chat with no model picked' : 'Assimilis default (the model set in Settings)'}</option>`;
    html += `<option value="auto"${isAutoModel(current) ? ' selected' : ''}>Auto · Assimilis picks the model for each task</option>`;
    if (current && !isAutoModel(current) && !sharedModels.models.some((m) => m.runs && (m.runs.hermes === current || m.runs.assimilis === current))) html += `<option value="${escHtml(current)}" selected>${escHtml(current)}</option>`;
    groups.forEach((list, g) => {
      html += `<optgroup label="${escHtml(g)}">` + list.map((m) => {
        const run = (m.runs && (m.runs.hermes || m.runs.assimilis)) || m.key;
        const via = m.runs && m.runs.hermes ? (m.sources || []).join(', ') : ((m.sources || []).join(', ') + ' · via Assimilis');
        return `<option value="${escHtml(run)}"${run === current ? ' selected' : ''}>${escHtml(m.label)} · ${escHtml(via)}</option>`;
      }).join('') + '</optgroup>';
    });
    return html;
  }

  function loadInitialState() {
    team = normalizeTeamState(null);          // drawn until the server answers
  }

  async function loadFromServer() {
    readWiring();
    try {
      const r = await hermesApi('/api/world/bothq', { op: 'get', id: INSTANCE_ID });
      loaded = true;
      if (r && r.team) {
        team = normalizeTeamState(r.team);
        teamRev = r.rev || 0;
        lastSavedJson = JSON.stringify(team);
      } else {
        team = normalizeTeamState(seedTeam());
        teamRev = 0;
        await saveNow();
      }
    } catch (e) {
      showToast('Bot HQ could not load this team from the server: ' + (e.message || e));
    }
    render();
  }

  function persistAndSync() {
    try {
      localStorage.setItem('bothq-theme', team.theme || 'dark');
    } catch (_) {}
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  async function saveNow() {
    if (!team || !loaded) return;
    const json = JSON.stringify(team);
    if (json === lastSavedJson) return;
    if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); return; }
    saving = true;
    try {
      const r = await hermesApi('/api/world/bothq', { op: 'put', id: INSTANCE_ID, team: JSON.parse(json), rev: teamRev });
      teamRev = r.rev;
      lastSavedJson = json;
      if (chan) {
        try { chan.postMessage({ type: 'aaio-updated', id: INSTANCE_ID, rev: teamRev, view: VIEW_ID }); } catch (_) {}
      }
    } catch (e) {
      if (e.status === 409 && e.data && e.data.team) {
        // Another view of this instance saved first: show its team (this view's unsaved change is dropped).
        team = normalizeTeamState(e.data.team);
        teamRev = e.data.rev || teamRev;
        lastSavedJson = JSON.stringify(team);
        render();
        showToast('This team was changed in another window; showing the latest.');
      } else {
        showToast('Not saved: ' + (e.message || e));
      }
    } finally {
      saving = false;
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    rt.toastMsg = String(msg || '');
    render();
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      rt.toastMsg = '';
      render();
    }, 2600);
  }

  function colorPalette(c) {
    const L = lib();
    if (L && typeof L.palette === 'function') return L.palette(c);
    return { fill: '#13B7A2', bubble: '#0D9381', action: '#10A693', hover: '#0D9381' };
  }

  function botVarsInline(c) {
    const L = lib();
    if (L && typeof L.botVars === 'function') {
      const v = L.botVars(c);
      return Object.keys(v).map((k) => `${k}:${v[k]}`).join(';');
    }
    return '--bot-fill:#13B7A2;--bot-bubble:#0D9381;--bot-action:#10A693;--bot-action-hover:#0D9381;--bot-on-action:#FFFFFF';
  }

  function shapeSvg(shape) {
    switch (shape) {
      case 'squircle': return '<rect x="3" y="3" width="26" height="26" rx="8"/>';
      case 'rounded': return '<rect x="3" y="3" width="26" height="26" rx="6"/>';
      case 'square': return '<rect x="4" y="4" width="24" height="24" rx="2"/>';
      case 'diamond': return '<path d="M16 2.5 29.5 16 16 29.5 2.5 16Z"/>';
      case 'hex': return '<path d="M16 2.5 27.5 9v14L16 29.5 4.5 23V9Z"/>';
      case 'clover': return '<path d="M16 4c3 0 5.2 2 5.2 4.8 0 0.7-.2 1.4-.4 2 .7-.2 1.4-.4 2.2-.4 2.8 0 5 2.2 5 5.2s-2.2 5.2-5 5.2c-.8 0-1.5-.2-2.2-.4.2.6.4 1.3.4 2 0 2.8-2.2 4.8-5.2 4.8s-5.2-2-5.2-4.8c0-.7.2-1.4.4-2-.7.2-1.4.4-2.2.4-2.8 0-5-2.2-5-5.2s2.2-5.2 5-5.2c.8 0 1.5.2 2.2.4-.2-.6-.4-1.3-.4-2C10.8 6 13 4 16 4Z"/>';
      case 'star': return '<path d="M16 2.5 19.8 11l9.2.9-6.9 6.2 2 9-8.1-4.8L7.9 27l2-9L3 11.9l9.2-.9Z"/>';
      case 'cloud': return '<path d="M9.5 26h13.5a5.5 5.5 0 0 0 1.2-10.9A7 7 0 0 0 10.6 12a5.5 5.5 0 0 0-1.1 14Z"/>';
      case 'orbit': return '<circle cx="16" cy="16" r="10.5"/><ellipse cx="16" cy="16" rx="14.5" ry="5" transform="rotate(-24 16 16)" opacity="0.35"/>';
      default: return '<path d="M16 3c7.4 0 13 5.2 13 12.6 0 7.2-5.3 13.4-12.7 13.4C8.9 29 3 23.8 3 16.3 3 8.8 8.6 3 16 3Z"/>';
    }
  }

  function singleAvatarSvg(bot, size) {
    const s = size || 28;
    const fill = colorPalette((bot && (bot.avatarColor || bot.color)) || 'cyan').fill;
    return `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none" style="flex-shrink:0;display:block" aria-hidden="true">
      <g fill="${fill}">${shapeSvg((bot && bot.avatarShape) || 'blob')}</g>
      <ellipse cx="12.5" cy="15.5" rx="1.65" ry="2.2" fill="#FFFFFF"/>
      <ellipse cx="19.5" cy="15.5" rx="1.65" ry="2.2" fill="#FFFFFF"/>
    </svg>`;
  }

  function avatarHtml(bot, size, allBots) {
    const s = size || 28;
    if (bot && bot.kind === 'room' && Array.isArray(allBots) && allBots.length) {
      const members = (bot.memberIds || []).map((id) => allBots.find((b) => b.id === id)).filter(Boolean);
      const shown = (members.length ? members : allBots.filter((b) => b.kind !== 'room')).slice(0, 4);
      if (shown.length > 1) {
        const sub = Math.round(s * 0.56);
        const step = s - sub;
        const pos = [[0, 0], [step, 0], [0, step], [step, step]];
        return `<span style="position:relative;width:${s}px;height:${s}px;flex-shrink:0;display:inline-block" aria-hidden="true">${shown.map((m, i) => {
          const [x, y] = pos[i] || [0, 0];
          return `<span style="position:absolute;left:${x}px;top:${y}px;line-height:0">${singleAvatarSvg(m, sub)}</span>`;
        }).join('')}</span>`;
      }
    }
    return singleAvatarSvg(bot, s);
  }

  function iconHtml(name, size) {
    const s = size || 16;
    const paths = {
      sidebar: '<rect x="2.25" y="3.25" width="11.5" height="9.5" rx="2"/><path d="M6 3.5v9"/>',
      search: '<circle cx="7.25" cy="7.25" r="4.25"/><path d="M10.5 10.5L13.5 13.5"/>',
      compose: '<path d="M9 3.25H4.75A1.5 1.5 0 0 0 3.25 4.75v6.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5V7"/><path d="M11.75 2.5l1.75 1.75-5.5 5.5-2.25.5.5-2.25 5.5-5.5z"/>',
      chevronDown: '<path d="M4.5 6.25L8 9.75l3.5-3.5"/>',
      chevronRight: '<path d="M6.25 4.5L9.75 8l-3.5 3.5"/>',
      plus: '<path d="M8 3.25v9.5M3.25 8h9.5"/>',
      globe: '<circle cx="8" cy="8" r="5.5"/><path d="M2.75 8h10.5M8 2.5c1.75 1.75 2.25 3.6 2.25 5.5S9.75 11.75 8 13.5c-1.75-1.75-2.25-3.6-2.25-5.5S6.25 4.25 8 2.5z"/>',
      mic: '<rect x="6" y="2.5" width="4" height="6.5" rx="2"/><path d="M4 7.5a4 4 0 0 0 8 0M8 11.5v2"/>',
      arrowUp: '<path d="M8 12.25V3.75M4.5 7l3.5-3.5L11.5 7"/>',
      arrowDown: '<path d="M8 3.75v8.5M4.5 9l3.5 3.5L11.5 9"/>',
      stop: '<rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="currentColor" stroke="none"/>',
      voiceWave: '<path d="M3.5 6.5v3M6.5 4v8M9.5 5.25v5.5M12.5 6.75v2.5"/>',
      gear: '<circle cx="8" cy="8" r="2"/><path d="M8 2.25v1.4M8 12.35v1.4M13.75 8h-1.4M3.65 8h-1.4M12.07 3.93l-1 1M4.93 11.07l-1 1M12.07 12.07l-1-1M4.93 4.93l-1-1"/>',
      close: '<path d="M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5"/>',
      expand: '<path d="M9.5 3.25h3.25V6.5M6.5 12.75H3.25V9.5M12.5 3.5L9 7M3.5 12.5L7 9"/>',
      eye: '<path d="M2 8s2.25-4 6-4 6 4 6 4-2.25 4-6 4-6-4-6-4z"/><circle cx="8" cy="8" r="1.75"/>',
      cursor: '<path d="M4.5 3l7.25 5.25-3.5.75-1.75 3.5L4.5 3z"/>',
      clock: '<circle cx="8" cy="8" r="5.25"/><path d="M8 5.25V8l2 1.25"/>',
      terminal: '<path d="M3.5 5.25L6.75 8 3.5 10.75M8 10.75h4.25"/>',
      file: '<path d="M4.5 2.5h4.75L12 5.25v7.25a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M9 2.5v3h3"/>',
      spark: '<path d="M8 2.25l1.3 3.7 3.7 1.3-3.7 1.3L8 12.25l-1.3-3.7-3.7-1.3 3.7-1.3L8 2.25z"/>',
      check: '<path d="M3.5 8.25l3 3 6-6.5"/>',
      trash: '<path d="M3.5 4.75h9M6 4.75V3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.25M5 4.75l.5 8a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1l.5-8"/>',
      play: '<path d="M5 3.75l7 4.25-7 4.25V3.75z" fill="currentColor"/>'
    };
    return `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.spark}</svg>`;
  }

  function botLive(botId) {
    return rt.botLive.get(botId) || { isRunning: false, waiting: null, activity: null, startedAt: null, steps: 0 };
  }

  function activeSubjectBot() {
    const sel = team.bots.find((b) => b.id === team.selectedBotId) || team.bots[0];
    if (!sel || sel.kind !== 'room') return sel;
    for (const b of team.bots) {
      if (b.kind !== 'room' && botLive(b.id).isRunning) return b;
    }
    return team.bots.find((b) => b.kind !== 'room') || sel;
  }

  function screenDataUrl(bot, running, detail) {
    const pal = colorPalette(bot.color);
    const title = String(bot.name || 'Bot').replace(/[<>&]/g, '');
    const role = String(bot.role || 'Agent').replace(/[<>&]/g, '');
    const st = String(detail || (running ? 'Executing Hermes task…' : 'Awake · Hermes profile ready')).replace(/[<>&]/g, '').slice(0, 56);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" fill="#10131a"/>
      <rect x="0" y="0" width="640" height="30" fill="#171b24"/>
      <circle cx="16" cy="15" r="5" fill="#FF5F57"/><circle cx="32" cy="15" r="5" fill="#FEBC2E"/><circle cx="48" cy="15" r="5" fill="#28C840"/>
      <text x="72" y="19" fill="#9ca3af" font-family="ui-monospace,monospace" font-size="11">${title} · Hermes Agent Desk (1280×800)</text>
      <rect x="20" y="46" width="600" height="332" rx="8" fill="#0b0e14" stroke="#262c3a"/>
      <text x="36" y="76" fill="${pal.fill}" font-family="ui-monospace,monospace" font-size="13" font-weight="700">$ hermes agent --bot "${title}" --role "${role}"</text>
      <text x="36" y="102" fill="#e5e7eb" font-family="ui-monospace,monospace" font-size="12">Status: ${st}</text>
      <rect x="36" y="124" width="568" height="1" fill="#1f2532"/>
      <text x="36" y="152" fill="#94a3b8" font-family="ui-monospace,monospace" font-size="11">• Connected to Assimilis Hermes Backend (/api/chat/start, /api/chat/stream)</text>
      <text x="36" y="174" fill="#94a3b8" font-family="ui-monospace,monospace" font-size="11">• Upstream wired: ${upstreamList.length} | Downstream wired: ${downstreamList.length}</text>
      <text x="36" y="196" fill="#94a3b8" font-family="ui-monospace,monospace" font-size="11">• Set Orgo / noVNC URL in Bot Settings → General to attach live remote desktop</text>
      <rect x="36" y="236" width="${running ? 320 : 120}" height="10" rx="5" fill="${pal.fill}" opacity="0.8"/>
      <rect x="36" y="258" width="440" height="8" rx="4" fill="#1f2937"/>
      <rect x="36" y="276" width="380" height="8" rx="4" fill="#1f2937"/>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  let tickTimer = null;
  function kickTick() {
    if (tickTimer) return;
    tickTimer = setInterval(() => {
      const anyRunning = Array.from(rt.botLive.values()).some((l) => l && l.isRunning) || Boolean(rt.voiceCall);
      if (!anyRunning) {
        clearInterval(tickTimer);
        tickTimer = null;
        return;
      }
      rt.tick++;
      render();
    }, 1000);
  }

  function appendTranscript(botId, row) {
    if (!Array.isArray(team.transcripts[botId])) team.transcripts[botId] = [];
    team.transcripts[botId].push(Object.assign({ id: uid('row'), timestamp: Date.now() }, row));
    if (team.transcripts[botId].length > 160) {
      team.transcripts[botId] = team.transcripts[botId].slice(-160);
    }
  }

  function speakBotText(bot, text) {
    const clean = String(text || '').replace(/```[\s\S]*?```/g, ' [code block] ').replace(/[#*_`~>-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 700);
    if (!clean) return;
    if (rt.voiceCall) {
      rt.voiceCall.state = 'speaking';
      rt.voiceCall.transcript = clean.slice(0, 140);
      render();
    }
    if (typeof window.jarvisSpeechEngine === 'function') {
      try {
        const eng = window.jarvisSpeechEngine();
        if (eng && typeof eng.speak === 'function') {
          eng.speak(clean, () => {
            if (rt.voiceCall) {
              rt.voiceCall.state = 'listening';
              render();
            }
          });
          return;
        }
      } catch (_) {}
    }
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean);
        const vcfg = (bot && bot.voice) || {};
        u.rate = Math.max(0.5, Math.min(2.0, Number(vcfg.speed || 1.0)));
        u.lang = vcfg.language || 'en-US';
        u.onend = () => {
          if (rt.voiceCall) {
            rt.voiceCall.state = 'listening';
            render();
          }
        };
        window.speechSynthesis.speak(u);
      } catch (_) {}
    }
  }

  async function ensureBotSession(bot) {
    if (bot.sessionId) return bot.sessionId;
    const payload = { source: 'bothq-standalone' };
    if (bot.model && bot.model !== 'assimilis-hermes' && !isAutoModel(bot.model)) {
      payload.model = bot.model;
      if (bot.provider && bot.provider !== 'hermes') payload.model_provider = bot.provider;
    }
    const data = await hermesApi('/api/session/new', payload);
    const sid = data && data.session && data.session.session_id;
    if (!sid) throw new Error('Could not create Hermes session for ' + bot.name);
    bot.sessionId = sid;
    try {
      await hermesApi('/api/session/rename', { session_id: sid, title: `🤖 ${bot.name} (${bot.role || 'Swarm'})` });
    } catch (_) {}
    persistAndSync();
    return sid;
  }

  async function askBot(bot, prompt, runId, targetTranscriptBotId, goalText) {
    const startedAt = Date.now();
    const live = { isRunning: true, waiting: null, activity: { kind: 'thinking', startedAt }, startedAt, steps: 0 };
    rt.botLive.set(bot.id, live);
    const stepRow = {
      type: 'tool-call',
      id: uid('tc'),
      icon: 'spark',
      label: `${bot.name} (${bot.role || 'Specialist'}) · reasoning on Hermes`,
      status: 'running',
      timestamp: startedAt
    };
    if (targetTranscriptBotId) appendTranscript(targetTranscriptBotId, stepRow);
    rt.lastToolLog.set(bot.id, `Running ${bot.name}: thinking…`);
    kickTick();
    render();

    try {
      // "Auto" asks the server which model fits the goal; a studio or OpenCode model runs through Assimilis itself.
      const route = await routeModel(bot && bot.model, goalText || prompt);
      if (rt.runId !== runId) return '';
      if (route.routed) { stepRow.label = `${bot.name} (${bot.role || 'Specialist'}) · Auto: ${route.routed.taskLabel || route.routed.task} · ${route.routed.label}`; render(); }
      if (route.complete) {
        // A picture or video model that Auto chose draws from the goal alone, not from the whole swarm prompt; a
        // speech engine says everything it is given, so it only ever gets the goal (the words to say, on Auto).
        const own = goalText || prompt;
        const say = /^speech:/.test(route.model) ? ((route.routed && route.routed.say) || own) : (route.routed && isMediaModel(route.model) ? own : prompt);
        const res = await hermesApi('/api/world/models/complete', { model: route.model, prompt: say });
        if (!res || res.ok === false) throw new Error((res && res.error) || 'Cross-agent model run failed');
        return String(res.text || '').trim();
      }
      const sid = await ensureBotSession(bot);
      if (rt.runId !== runId) return '';
      const startBody = { session_id: sid, message: prompt, goal_continuation_id: '' };
      if (route.routed) startBody.model = route.model || 'auto:general';
      const startRes = await hermesApi('/api/chat/start', startBody);
      const streamId = startRes && startRes.stream_id;
      if (!streamId) throw new Error('No stream_id returned');

      return await new Promise((resolve, reject) => {
        let content = '';
        let done = false;
        const url = apiRoot() + 'api/chat/stream?stream_id=' + encodeURIComponent(streamId);
        const es = new EventSource(url, { withCredentials: true });
        rt.streams.set(bot.id, { es, streamId });
        const finish = (err) => {
          if (done) return;
          done = true;
          stepRow.status = 'done';
          try { es.close(); } catch (_) {}
          rt.streams.delete(bot.id);
          if (err) reject(err);
          else resolve(content.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '').trim());
        };
        es.onmessage = (ev) => {
          if (rt.runId !== runId) { finish(); return; }
          let msg;
          try { msg = JSON.parse(ev.data); } catch (_) { return; }
          const typ = msg.type || msg.event || '';
          if (typ === 'token' || typ === 'delta' || typ === 'content') {
            content += String(msg.content || msg.delta || msg.text || '');
          } else if (typ === 'message' || typ === 'final' || typ === 'done' || typ === 'complete') {
            if (typeof msg.content === 'string' && msg.content.length >= content.length) content = msg.content;
            if (typeof msg.response === 'string' && msg.response.length >= content.length) content = msg.response;
            if (typ !== 'message') finish();
          } else if (typ === 'tool_start' || typ === 'tool_call' || typ === 'tool') {
            const tName = msg.tool || msg.name || 'tool';
            live.steps = (live.steps || 0) + 1;
            const l = String(tName).toLowerCase();
            const kind = l.includes('search') ? 'searching_web' : l.includes('browse') || l.includes('web') ? 'browsing_web' : l.includes('write') || l.includes('edit') ? 'drafting_file' : 'running_commands';
            live.activity = { kind, startedAt: Date.now() };
            rt.lastToolLog.set(bot.id, `${bot.name} → ${tName}`);
            if (targetTranscriptBotId) {
              appendTranscript(targetTranscriptBotId, {
                type: 'tool-call',
                id: uid('tc'),
                icon: 'terminal',
                label: `${bot.name}: ${tName}`,
                status: 'done',
                timestamp: Date.now()
              });
            }
            render();
          } else if (typ === 'error') {
            finish(new Error(msg.error || msg.message || 'Bot run failed'));
          }
        };
        es.addEventListener('done', () => finish());
        es.addEventListener('end', () => finish());
        es.onerror = () => {
          if (content) finish();
          else finish(new Error('Stream disconnected'));
        };
      });
    } finally {
      stepRow.status = 'done';
      live.isRunning = false;
      live.activity = null;
      rt.botLive.set(bot.id, live);
      rt.lastToolLog.set(bot.id, `${bot.name} · finished turn`);
      render();
    }
  }

  async function runTeamTask(rawGoal, opts) {
    const goal = String(rawGoal || '').trim();
    if (!goal) return;
    if (rt.busy) {
      showToast('A run is already in progress. Press Stop to cancel.');
      return;
    }
    const mode = (opts && (opts.mode === 'parallel' || opts.mode === 'handoff' || opts.mode === 'swarm')) ? opts.mode : (team.mode || 'swarm');
    team.mode = mode;

    const sel = team.bots.find((b) => b.id === team.selectedBotId) || team.bots[0];
    const roomBot = (sel && sel.kind === 'room') ? sel : (team.bots.find((b) => b.kind === 'room') || sel);
    const individualBots = team.bots.filter((b) => b.kind !== 'room');

    let chosen = [];
    let targetTranscriptId = (sel && sel.id) || (roomBot && roomBot.id) || 'room-swarm';
    if (opts && Array.isArray(opts.bots) && opts.bots.length) {
      const want = opts.bots.map((x) => String(x || '').toLowerCase().trim()).filter(Boolean);
      chosen = individualBots.filter((b) => want.some((w) => b.name.toLowerCase().includes(w) || (b.role || '').toLowerCase().includes(w)));
      if (chosen.length === 1 && sel && sel.id === chosen[0].id) targetTranscriptId = chosen[0].id;
      else if (roomBot) targetTranscriptId = roomBot.id;
    }
    if (!chosen.length) {
      const lower = goal.toLowerCase();
      const mentioned = individualBots.filter((b) => lower.includes('@' + b.name.toLowerCase()));
      if (mentioned.length) chosen = mentioned;
    }
    if (!chosen.length && sel && sel.kind !== 'room') {
      chosen = [sel];
      targetTranscriptId = sel.id;
    }
    if (!chosen.length) {
      const memberSet = roomBot && Array.isArray(roomBot.memberIds) && roomBot.memberIds.length ? new Set(roomBot.memberIds) : null;
      chosen = individualBots.filter((b) => b.enabled !== false && (!memberSet || memberSet.has(b.id)));
      if (roomBot) targetTranscriptId = roomBot.id;
    }
    if (!chosen.length) chosen = individualBots.slice(0, 1);

    const rankOf = (b) => {
      const n = b.name.toLowerCase();
      if (b.isPrimary || n === 'manager' || n === 'lead') return 1;
      if (n.includes('research')) return 2;
      if (n.includes('coder')) return 3;
      if (n.includes('system check') || n.includes('syscheck')) return 8;
      if (n.includes('correction') || n.includes('reviewer')) return 9;
      return 5;
    };
    chosen = chosen.slice().sort((a, b) => rankOf(a) - rankOf(b));

    const task = {
      id: uid('aaio'),
      goal: goal.slice(0, 1500),
      status: 'working',
      mode,
      delegatedBy: (opts && opts.delegatedBy) || '',
      startedAt: Date.now(),
      doneAt: null,
      roomLog: [],
      final: '',
      error: ''
    };
    team.tasks = [task].concat(team.tasks || []).slice(0, 16);
    team.view = 'chat';
    team.selectedBotId = targetTranscriptId;

    appendTranscript(targetTranscriptId, { type: 'message', sender: 'user', text: goal, timestamp: Date.now() });

    rt.busy = true;
    const runId = ++rt.runId;
    render();
    persistAndSync();

    try {
      const buildPrompt = (bot, priorLog, stageNote) => {
        const memories = Array.isArray(bot.memories) && bot.memories.length ? `\nPersistent memories:\n- ${bot.memories.join('\n- ')}\n` : '';
        const skills = Array.isArray(bot.skills) && bot.skills.length ? `\nActive skills: ${bot.skills.join(', ')}\n` : '';
        const prior = priorLog.length
          ? '\n\nSwarm Room work so far:\n' + priorLog.map((e) => `[${e.from} — ${e.role}]:\n${String(e.text).slice(0, 1800)}`).join('\n\n')
          : '';
        return `[All Agents in One · Bot HQ Swarm "${team.roomName}"]\n` +
          `You are ${bot.name} (${bot.role}).\nStanding instructions: ${bot.instructions || 'Contribute your expertise clearly.'}` +
          skills + memories +
          `Swarm pipeline (${mode}): ${chosen.map((b) => `${b.name} (${b.role})`).join(' → ')}.\n` +
          (stageNote ? `Current Swarm stage: ${stageNote}\n` : '') +
          prior +
          `\n\nGoal:\n${goal}\n\nProvide your focused contribution as ${bot.name}.`;
      };

      const recordBotReply = (bot, text, isFinal) => {
        if (!text) return;
        task.roomLog.push({ botId: bot.id, from: bot.name, role: bot.role, color: bot.color, text, ts: Date.now() });
        const msgRow = {
          type: 'message',
          id: uid('msg'),
          sender: 'bot',
          senderBotId: bot.id,
          senderName: bot.name,
          senderColor: bot.color,
          text,
          taskId: isFinal ? task.id : undefined,
          timestamp: Date.now()
        };
        appendTranscript(targetTranscriptId, msgRow);
        if (targetTranscriptId !== bot.id) {
          appendTranscript(bot.id, Object.assign({}, msgRow, { id: uid('msg') }));
        }
        if (isFinal || text.length > 240 || /```/.test(text)) {
          team.library = [{
            id: uid('lib'),
            botId: bot.id,
            botName: bot.name,
            name: `${bot.name} — ${goal.slice(0, 42)}`,
            size: `${Math.max(1, Math.round(text.length / 1024))} KB`,
            content: text,
            taskId: task.id,
            ts: Date.now()
          }].concat(team.library || []).slice(0, 24);
        }
        render();
        persistAndSync();
      };

      if (mode === 'parallel' && chosen.length > 1) {
        const results = await Promise.all(chosen.map(async (bot) => {
          const text = await askBot(bot, buildPrompt(bot, [], 'Parallel Specialist Execution'), runId, targetTranscriptId, goal);
          if (rt.runId === runId && text) recordBotReply(bot, text, false);
          return { bot, text };
        }));
        if (rt.runId !== runId) return;
        if (!results.some((r) => r.text)) throw new Error('No agent returned an answer.');
      } else {
        for (let i = 0; i < chosen.length; i++) {
          const bot = chosen[i];
          if (rt.runId !== runId) return;
          const stage = i === 0 && (bot.isPrimary || bot.name === 'Manager')
            ? 'Stage 1: Manager Task Decomposition'
            : bot.name === 'System Check'
              ? 'Stage: System Check Invariant Verification'
              : bot.name === 'Correction'
                ? 'Stage: Self-Correction & Patching'
                : `Stage ${i + 1}: Specialist Execution (${bot.name})`;
          const text = await askBot(bot, buildPrompt(bot, task.roomLog, stage), runId, targetTranscriptId, goal);
          if (rt.runId !== runId) return;
          if (text) recordBotReply(bot, text, chosen.length === 1);
        }
      }

      if (rt.runId !== runId) return;
      if (chosen.length === 1) {
        task.final = (task.roomLog[0] && task.roomLog[0].text) || '';
      } else {
        const manager = team.bots.find((b) => b.isPrimary || b.name.toLowerCase() === 'manager') || chosen[0];
        const synthPrompt = `[All Agents in One · Final Swarm Synthesis by ${manager.name}]\nGoal: ${goal}\n\n` +
          task.roomLog.map((e) => `### ${e.from} (${e.role})\n${String(e.text).slice(0, 2200)}`).join('\n\n') +
          '\n\nSynthesize the verified, self-corrected work into one cohesive final answer.';
        const finalText = await askBot(manager, synthPrompt, runId, targetTranscriptId, goal);
        if (rt.runId !== runId) return;
        task.final = finalText || task.roomLog.map((e) => `**${e.from}:** ${e.text}`).join('\n\n');
        if (finalText) recordBotReply(manager, finalText, true);
      }

      task.status = 'done';
      task.doneAt = Date.now();
      if (rt.voiceCall && task.final) speakBotText(sel, task.final);
      showToast(`Finished: ${goal.slice(0, 48)}`);
    } catch (e) {
      task.status = 'failed';
      task.error = e.message || String(e);
      task.doneAt = Date.now();
      appendTranscript(targetTranscriptId, { type: 'event', label: 'Error: ' + task.error.slice(0, 140), timestamp: Date.now() });
    } finally {
      if (rt.runId === runId) rt.busy = false;
      render();
      persistAndSync();
    }
  }

  // The original's ThinkingBlock (components/all-agents-in-one/web/src/components/ActivityLine.tsx), one for each bot
  // that is working: its mascot on a dark pill with its name and a status word, a line on what it is doing, a timer.
  // The page is drawn whole once a second during a run, which would start each of the block's motions over, so each
  // is given the point it had reached (the lengths are chat.css's: rise once, bob 2.4 s, thinking-pulse and breathe 1.6 s).
  function renderThinkingHtml() {
    const running = Array.from(rt.botLive.entries()).filter(([, l]) => l && l.isRunning);
    if (!running.length) return '';
    const L = lib();
    return running.map(([botId, l]) => {
      const b = team.bots.find((x) => x.id === botId) || { name: 'Agent' };
      const ms = l.startedAt ? Math.max(0, Date.now() - l.startedAt) : 0;
      const at = (period) => `style="animation-delay:-${period ? ms % period : ms}ms"`;
      const waiting = L ? L.isWaitingForYou(l) : Boolean(l.waiting);
      const status = L ? L.activityStatus(l, []) : 'Thinking';
      const caption = L ? L.activityPhrase(l, [], Math.floor(ms / 6000)) : 'Working on it';
      const timer = ms >= 1000 ? `${waiting ? 'Waiting' : 'Working'} for ${L ? L.duration(ms) : Math.round(ms / 1000) + 's'}` : '';
      return `<div class="thinking${waiting ? ' is-waiting' : ''}" ${at(0)}>
        <div class="thinking__badge">
          <span class="thinking__mascot" ${at(2400)}>${avatarHtml(b, 36, team.bots)}</span>
          ${waiting ? '<span class="thinking__alert" aria-hidden="true"></span>' : `<svg class="thinking__idea" ${at(1600)} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path class="thinking__idea-glass" d="M12 2.5a6.6 6.6 0 0 0-4.1 11.8c.7.55 1.1 1.3 1.1 2.1v.6h6v-.6c0-.8.4-1.55 1.1-2.1A6.6 6.6 0 0 0 12 2.5Z"/>
            <path class="thinking__idea-base" d="M9.6 18.4h4.8a.8.8 0 0 1 0 1.6H9.6a.8.8 0 0 1 0-1.6Zm.9 2.5h3a.8.8 0 0 1 0 1.6h-3a.8.8 0 0 1 0-1.6Z"/>
          </svg>`}
          <div class="thinking__pill">
            <span class="thinking__name">${escHtml(b.name)}</span>
            <span class="thinking__status" ${at(1600)}>${escHtml(status)}</span>
          </div>
        </div>
        <div class="thinking__side">
          <span class="thinking__caption"><span class="thinking__caption-line">${escHtml(caption)}</span></span>
          ${timer ? `<span class="thinking__meta">${escHtml(timer)}</span>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  // The transcript, with the markup the original's stylesheet is written for
  // (components/all-agents-in-one/web/src/components/Transcript.tsx): a box that scrolls (.transcript) holding one
  // column of time dividers, event lines, steps chips and groups of bubbles, and a reply's text in .md.
  const GROUP_GAP = 5 * 60 * 1000;       // the original's: one sender's messages within five minutes share a group

  function renderTranscriptHtml(selBot) {
    const L = lib();
    const rows = (team.transcripts && team.transcripts[selBot.id]) || [];
    const blocks = [];
    let lastTs = 0;
    let run = null;                      // the group of bubbles being gathered

    const bubbleHtml = (r, side, pos) => {
      const time = L && r.timestamp ? `<span class="bubble__time">${escHtml(L.clock(r.timestamp))}</span>` : '';
      if (side === 'right') {
        return `<div class="bubble-wrap is-right"><div class="bubble is-user${pos}"><div class="bubble__plain">${escHtml(r.text)}</div></div>${time}</div>`;
      }
      return `<div class="bubble-wrap is-left">
        <div class="bubble is-agent${pos}"><div class="md">${renderMarkdownSafe(r.text)}</div></div>
        <button type="button" class="link-btn link-btn--small" onclick="BotHQApp.copyMessage('${jsStr(selBot.id)}','${jsStr(r.id)}')">Copy</button>
        ${time}
      </div>`;
    };
    const closeRun = () => {
      if (!run) return;
      const n = run.rows.length;
      blocks.push(`<div class="group is-${run.side}">${run.label}${run.rows.map((r, i) =>
        bubbleHtml(r, run.side, n < 2 ? '' : i === 0 ? ' is-first' : i === n - 1 ? ' is-last' : ' is-mid')).join('')}</div>`);
      run = null;
    };

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      if (r.type === 'event') {
        closeRun();
        blocks.push(`<div class="system-event">${escHtml(r.label || '')}</div>`);
        continue;
      }
      if (r.type === 'tool-call') {
        closeRun();
        const group = [r];
        while (i + 1 < rows.length && rows[i + 1] && rows[i + 1].type === 'tool-call') group.push(rows[++i]);
        const gid = group[0].id || ('sg-' + i);
        const expanded = rt.expandedSteps.has(gid);
        const hasRunning = group.some((g) => g.status === 'running');
        if (hasRunning && rt.busy) continue;
        // The list rises into place when it is opened, not on every later redraw of the page.
        blocks.push(`<div class="steps${expanded ? ' is-open' : ''}">
          <button type="button" class="steps__toggle" aria-expanded="${expanded ? 'true' : 'false'}" onclick="BotHQApp.toggleSteps('${jsStr(gid)}')">
            <span class="steps__count">${group.length} ${group.length === 1 ? 'step' : 'steps'}</span>
            <span class="steps__chev">${iconHtml('chevronRight', 10)}</span>
          </button>
          ${expanded ? `<ul class="steps__list"${rt.openedSteps === gid ? '' : ' style="animation:none"'}>${group.map((g) => `<li class="step${g.status === 'error' || g.status === 'denied' ? ' is-' + g.status : ''}">
            <div class="step__row"><span class="step__mark" aria-hidden="true"><span class="step__dot"></span></span><span class="step__label">${escHtml(g.label)}</span></div>
          </li>`).join('')}</ul>` : ''}
        </div>`);
        continue;
      }
      if (r.type === 'message') {
        if (r.timestamp && (!lastTs || r.timestamp - lastTs > 15 * 60 * 1000)) {
          closeRun();
          const dLbl = L ? L.dividerLabel(r.timestamp) : new Date(r.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
          blocks.push(`<div class="divider">${escHtml(dLbl)}</div>`);
        }
        const before = lastTs;
        lastTs = r.timestamp || lastTs;
        const side = r.sender === 'user' ? 'right' : 'left';
        const key = side === 'right' ? 'user' : 'bot:' + (r.senderBotId || r.senderName || selBot.id);
        if (run && run.key === key && (r.timestamp || 0) - before < GROUP_GAP) {
          run.rows.push(r);
          continue;
        }
        closeRun();
        let label = '';
        if (side === 'left' && selBot.kind === 'room') {
          const senderBot = team.bots.find((b) => b.id === r.senderBotId || b.name === r.senderName) || selBot;
          label = `<div class="sender-label">${avatarHtml(senderBot, 16, team.bots)}<span>${escHtml(r.senderName || senderBot.name)}${senderBot.role ? ' · ' + escHtml(senderBot.role) : ''}</span></div>`;
        }
        run = { key, side, label, rows: [r] };
      }
    }
    closeRun();

    return `<div class="transcript-wrap">
      <div class="transcript" id="bothq-transcript">
        <div class="transcript__col">
          ${blocks.join('')}
          ${renderThinkingHtml()}
        </div>
      </div>
      <button type="button" class="jump-btn" id="bothq-jump" style="display:none" onclick="BotHQApp.jumpToEnd()" aria-label="Go to the latest message" title="Go to the latest message">${iconHtml('arrowDown', 16)}</button>
    </div>`;
  }

  // Where the reader is in the transcript. The page is drawn whole on every change, so the box that scrolls is a new
  // element each time and its place is put back by hand: at the end (within 40 px, as the original) it follows what
  // arrives; anywhere else it stays where the reader left it.
  const place = { botId: null, stick: true, top: 0, jump: false };
  const mediaHeights = new WeakMap();
  let viewWatch = null;

  function showJump(far, quiet) {
    const btn = document.getElementById('bothq-jump');
    place.jump = far;
    if (!btn || far === (btn.style.display !== 'none')) return;
    btn.style.animation = quiet ? 'none' : '';
    btn.style.display = far ? '' : 'none';
  }

  function noteScroll(tw) {
    const fromEnd = tw.scrollHeight - tw.scrollTop - tw.clientHeight;
    place.top = tw.scrollTop;
    place.stick = fromEnd < 40;
    showJump(fromEnd > 200, false);
  }

  // Something changed size with no redraw: the window, or a picture or player whose size came after it was drawn
  // (pictures are loaded when the reader comes near them). At the end the reader stays at the end; elsewhere, what
  // grew above them is scrolled past, so what they are reading does not move.
  function settleTranscript(entries) {
    const tw = document.getElementById('bothq-transcript');
    if (!tw) return;
    const top = tw.getBoundingClientRect().top;
    let above = 0;
    entries.forEach((entry) => {
      const el = entry.target;
      if (!el.classList.contains('hq-media')) return;
      const box = el.getBoundingClientRect(), was = mediaHeights.get(el);
      mediaHeights.set(el, box.height);
      if (was !== undefined && box.top < top) above += box.height - was;
    });
    if (place.stick) tw.scrollTop = tw.scrollHeight;
    else if (above) tw.scrollTop += above;
    place.top = tw.scrollTop;
  }

  function placeTranscript(botId) {
    if (viewWatch) viewWatch.disconnect();
    const tw = document.getElementById('bothq-transcript');
    if (!tw) { place.botId = null; return; }                               // the Tasks view: a chat opens at its end
    const shown = place.jump;
    if (place.botId !== botId) { place.botId = botId; place.stick = true; }
    tw.scrollTop = place.stick ? tw.scrollHeight : place.top;
    place.top = tw.scrollTop;
    showJump(tw.scrollHeight - tw.scrollTop - tw.clientHeight > 200, shown);
    tw.addEventListener('scroll', () => noteScroll(tw), { passive: true });
    if (typeof ResizeObserver !== 'function') return;
    if (!viewWatch) viewWatch = new ResizeObserver(settleTranscript);
    viewWatch.observe(tw);
    if (tw.firstElementChild) viewWatch.observe(tw.firstElementChild);
    tw.querySelectorAll('.hq-media').forEach((el) => viewWatch.observe(el));
  }

  function renderDetailsPanel(selBot) {
    if (!rt.detailsOpen) return '';
    const L = lib();
    const subject = activeSubjectBot() || selBot;
    const live = botLive(subject.id);
    const screenUrl = (subject.computer && subject.computer.vncUrl) || '';
    const statusText = selBot.kind === 'room'
      ? `${(selBot.memberIds || []).length} swarm members · ${team.mode} pipeline`
      : (live.isRunning ? (L ? L.activityPhrase(live, [], rt.tick) : 'Working') : 'Computer Awake · Idle');
    const tab = team.detailsTab || 'activity';

    let tabBody = '';
    if (tab === 'activity') {
      const routines = Array.isArray(selBot.routines) ? selBot.routines : [];
      const curModel = selBot.model || 'assimilis-hermes';
      const modeLabels = { swarm: 'Swarm (Manager → Check → Fix)', handoff: 'Sequential Handoff', parallel: 'Parallel + Synthesis' };
      const vcfg = selBot.voice || { voice: 'ara', speed: 1.0, language: 'en' };

      tabBody = `<section>
        <div class="section-label">Computer</div>
        <div class="screen screen--panel is-live" style="--screen-ratio:1.6">
          <div class="screen__body">
            <div class="screen__view" style="aspect-ratio:16 / 10">
              <img src="${screenDataUrl(subject, live.isRunning, rt.lastToolLog.get(subject.id))}" alt="${escHtml(subject.name)}'s screen" style="width:100%;height:100%;object-fit:cover;display:block">
              <button type="button" class="screen__expand" title="Expand ${escHtml(subject.name)}'s computer" onclick="BotHQApp.openViewer('${jsStr(subject.id)}','watch')"></button>
              <div class="screen__badge"><span class="screen__live-dot"></span><span>${live.isRunning ? 'Watching' : 'Awake'}</span></div>
              <div class="screen__pill">
                <span class="screen__pill-text">${screenUrl ? 'Remote VNC' : 'Hermes Desk'}</span>
                <button type="button" class="screen__pill-btn" onclick="event.stopPropagation();BotHQApp.openViewer('${jsStr(subject.id)}','control')">Drive</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div class="section-label section-label--row">
          <span>Upcoming</span>
          <button type="button" class="link-btn link-btn--small" onclick="BotHQApp.openBotSettings('${jsStr(selBot.id)}','routines')">+ Add</button>
        </div>
        <div class="panel-card">
          ${routines.length ? routines.map((r) => `<div class="panel-row panel-row--routine">
            <div class="panel-row__text">
              <span class="panel-row__title">${escHtml(r.title)}</span>
              <span class="panel-row__sub">${escHtml(r.schedule)}</span>
            </div>
            <button type="button" class="toggle${r.enabled ? ' is-on' : ''}" role="switch" aria-checked="${r.enabled ? 'true' : 'false'}"
              onclick="BotHQApp.toggleRoutine('${jsStr(selBot.id)}','${jsStr(r.id)}')"><span class="toggle__knob"></span></button>
          </div>`).join('') : '<div class="panel-empty">No routines yet</div>'}
        </div>
      </section>

      ${selBot.kind === 'room' ? `<section>
        <div class="section-label">Members · ${(selBot.memberIds || []).length}</div>
        <div class="panel-card members">
          ${team.bots.filter((b) => b.kind !== 'room').map((m) => {
            const on = (selBot.memberIds || []).includes(m.id);
            return `<div class="panel-row members__row">
              <button type="button" style="display:flex;align-items:center;gap:8px;flex:1;min-width:0" onclick="BotHQApp.selectBot('${jsStr(m.id)}')">
                ${avatarHtml(m, 24, team.bots)}
                <span class="members__text">
                  <span class="members__name">${escHtml(m.name)}</span>
                  <span class="members__label">${escHtml(m.role || '')}</span>
                </span>
              </button>
              <input type="checkbox" ${on ? 'checked' : ''} onclick="event.stopPropagation();BotHQApp.toggleRoomMember('${jsStr(selBot.id)}','${jsStr(m.id)}',this.checked)">
            </div>`;
          }).join('')}
        </div>
      </section>` : ''}

      <section>
        <div class="section-label">Swarm Pipeline</div>
        <div class="panel-card">
          <div class="panel-row panel-row--setting">
            <span>Mode</span>
            <div class="mini-select mini-select--native engine__select">
              <span>${escHtml(modeLabels[team.mode] || modeLabels.swarm)}</span>
              ${iconHtml('chevronDown', 12)}
              <select onchange="BotHQApp.setMode(this.value)">
                <option value="swarm"${team.mode === 'swarm' ? ' selected' : ''}>Swarm (Manager → Check → Fix)</option>
                <option value="handoff"${team.mode === 'handoff' ? ' selected' : ''}>Sequential Handoff</option>
                <option value="parallel"${team.mode === 'parallel' ? ' selected' : ''}>Parallel + Synthesis</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div class="section-label section-label--row"><span>Engine</span><span class="panel-row__meta">Hermes Backend</span></div>
        <div class="panel-card">
          <div class="panel-row panel-row--setting">
            <span>Model</span>
            <div class="mini-select mini-select--native engine__select">
              <span>${escHtml(sharedModelLabel(curModel))}</span>
              ${iconHtml('chevronDown', 12)}
              <select aria-label="Model for ${escHtml(selBot.name)}" onchange="BotHQApp.setBotEngine('${jsStr(selBot.id)}','hermes',this.value)">${sharedModelOptions(curModel)}</select>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div class="section-label section-label--row">
          <span>Voice</span>
          <button type="button" class="link-btn link-btn--small" onclick="BotHQApp.previewVoice('${jsStr(selBot.id)}')">Preview</button>
        </div>
        <div class="panel-card">
          <div class="panel-row panel-row--setting">
            <span>Voice</span>
            <div class="mini-select mini-select--native">
              <span>${escHtml(vcfg.voice || 'ara')}</span>
              ${iconHtml('chevronDown', 12)}
              <select onchange="BotHQApp.setBotVoice('${jsStr(selBot.id)}','voice',this.value)">
                ${['ara', 'rex', 'sal', 'eve', 'leo'].map((v) => `<option value="${v}"${vcfg.voice === v ? ' selected' : ''}>${v}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="panel-row panel-row--setting">
            <span>Speed</span>
            <div class="mini-select mini-select--native">
              <span>${Number(vcfg.speed || 1.0).toFixed(2).replace(/\.?0+$/, '')}×</span>
              ${iconHtml('chevronDown', 12)}
              <select onchange="BotHQApp.setBotVoice('${jsStr(selBot.id)}','speed',this.value)">
                ${[0.75, 1.0, 1.15, 1.25, 1.5].map((sp) => `<option value="${sp}"${Number(vcfg.speed || 1) === sp ? ' selected' : ''}>${sp}×</option>`).join('')}
              </select>
            </div>
          </div>
        </div>
      </section>`;
    } else if (tab === 'library') {
      const items = team.library || [];
      tabBody = `<section>
        <div class="section-label">Library · ${items.length}</div>
        <div class="panel-card">
          ${items.length ? items.map((it) => `<div class="panel-row">
            <div class="panel-row__text">
              <span class="panel-row__title">${escHtml(it.name)}</span>
              <span class="panel-row__sub">${escHtml(it.botName || '')} · ${escHtml(it.size || '1 KB')}</span>
            </div>
          </div>`).join('') : '<div class="panel-empty">Deliverables generated during Swarm tasks appear here.</div>'}
        </div>
      </section>`;
    } else {
      tabBody = `<section>
        <div class="section-label">Standing Instructions</div>
        <div class="panel-card" style="padding:12px">
          <textarea class="text-input cfg-textarea cfg-textarea--tall" rows="5"
            onchange="BotHQApp.updateInstructions('${jsStr(selBot.id)}',this.value)">${escHtml(selBot.instructions || '')}</textarea>
        </div>
      </section>
      <section>
        <div class="section-label section-label--row">
          <span>Skills</span>
          <button type="button" class="link-btn link-btn--small" onclick="BotHQApp.openBotSettings('${jsStr(selBot.id)}','skills')">Manage</button>
        </div>
        <div class="panel-card" style="padding:12px">
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${(selBot.skills || []).map((sk) => `<span class="cfg-chip">${escHtml(sk)}</span>`).join('')}
          </div>
        </div>
      </section>`;
    }

    return `<aside class="details" style="${botVarsInline(selBot.color)}">
      <div class="details__top">
        <button type="button" class="icon-btn icon-btn--bordered" title="Hide details" onclick="BotHQApp.toggleDetails()">${iconHtml('sidebar', 15)}</button>
      </div>
      <div class="details__scroll">
        <div class="details__hero">
          <div class="details__who">
            ${avatarHtml(selBot, 38, team.bots)}
            <div class="details__who-text">
              <div class="details__who-head"><span class="details__who-name">${escHtml(selBot.name)}</span></div>
              <span class="details__who-sub">${escHtml(statusText)}</span>
            </div>
            <button type="button" class="btn btn--secondary btn--sm details__open" onclick="BotHQApp.openBotSettings('${jsStr(selBot.id)}','general')">Open</button>
          </div>
        </div>
        <div class="details__tabs">
          <div class="segmented segmented--pill">
            ${[['activity', 'Activity'], ['library', 'Library'], ['specs', 'Specs']].map(([k, lbl]) =>
              `<button type="button" class="${tab === k ? 'is-active' : ''}" onclick="BotHQApp.setDetailsTab('${k}')">${lbl}</button>`
            ).join('')}
          </div>
        </div>
        <div class="details__sections">${tabBody}</div>
      </div>
    </aside>`;
  }

  function renderModalsHtml(selBot) {
    if (rt.viewer) {
      const bot = team.bots.find((b) => b.id === rt.viewer.botId) || activeSubjectBot() || selBot;
      const mode = rt.viewer.mode === 'control' ? 'control' : 'watch';
      const vncUrl = (bot.computer && bot.computer.vncUrl) || '';
      const live = botLive(bot.id);
      return `<div class="viewer">
        <div class="viewer__top">
          <div class="viewer__who">
            ${avatarHtml(bot, 22, team.bots)}
            <span class="viewer__name">${escHtml(bot.name)}'s computer</span>
            <span class="viewer__tag ${mode === 'watch' ? 'is-watch' : 'is-control'}">${mode === 'watch' ? 'Watching' : 'In control'}</span>
          </div>
          <div class="viewer__actions">
            ${mode === 'watch'
              ? `<button type="button" class="viewer__btn" onclick="BotHQApp.setViewerMode('control')">${iconHtml('cursor', 13)}<span>Take control</span></button>`
              : `<button type="button" class="viewer__btn" onclick="BotHQApp.setViewerMode('watch')">${iconHtml('eye', 13)}<span>Hand back</span></button>`}
            <button type="button" class="viewer__btn viewer__btn--done" onclick="BotHQApp.closeViewer()">Done driving</button>
          </div>
        </div>
        <div class="viewer__frame">
          <div class="viewer__screen">
            <div class="screen screen--stage is-live${mode === 'control' ? ' is-driving' : ''}" style="--screen-ratio:1.6">
              <div class="screen__body">
                <div class="screen__view" style="aspect-ratio:16 / 10">
                  ${vncUrl
                    ? `<iframe src="${escHtml(vncUrl)}" referrerpolicy="same-origin" style="width:100%;height:100%;border:0"></iframe>`
                    : `<img src="${screenDataUrl(bot, live.isRunning, rt.lastToolLog.get(bot.id))}" alt="${escHtml(bot.name)}'s screen" style="width:100%;height:100%;object-fit:cover;display:block">`}
                  <div class="screen__badge"><span class="screen__live-dot"></span><span>${mode === 'control' ? 'Driving' : 'Watching'}</span></div>
                  <div class="screen__pill is-pinned">
                    <div class="screen__seg">
                      <button type="button" class="screen__seg-btn${mode !== 'control' ? ' is-active' : ''}" onclick="BotHQApp.setViewerMode('watch')">Watch</button>
                      <button type="button" class="screen__seg-btn${mode === 'control' ? ' is-active' : ''}" onclick="BotHQApp.setViewerMode('control')">Drive</button>
                    </div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;background:rgba(0,0,0,0.45);font-size:12px;color:#cbd5e1">
                  <span>Orgo / VNC URL:</span>
                  <input type="text" class="text-input" style="max-width:340px;height:26px;padding:2px 8px;font-size:11px"
                    value="${escHtml(vncUrl)}" placeholder="https://orgo.ai/..."
                    onchange="BotHQApp.setBotVncUrl('${jsStr(bot.id)}',this.value)">
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="viewer__hint">${mode === 'watch' ? 'Viewing live Hermes Agent Desk' : 'Click & drag inside Orgo VNC or press Esc to return'}</div>
      </div>`;
    }

    if (!rt.modal) return '';

    if (rt.modal === 'create-bot') {
      const L = lib();
      const colors = L ? L.COLOR_ORDER : ['cyan', 'orange', 'green', 'blue', 'violet', 'magenta'];
      const previewBot = { name: 'New', color: rt.createColor, avatarShape: rt.createShape };
      return `<div class="modal-root">
        <div class="modal-scrim" onclick="BotHQApp.openModal(null)"></div>
        <form class="modal create-modal" onclick="event.stopPropagation()" onsubmit="event.preventDefault();BotHQApp.addBot(this)">
          <button type="button" class="modal__close create-modal__close" onclick="BotHQApp.openModal(null)">${iconHtml('close', 14)}</button>
          <div class="create-modal__head"><div class="modal__title">Create New Bot</div></div>
          <div class="create-modal__avatar">${avatarHtml(previewBot, 72, team.bots)}</div>
          <div class="create-modal__picker">
            <div class="shape-grid">
              ${PICKER_SHAPES.map((sh) => `<button type="button" class="shape-chip${rt.createShape === sh ? ' is-selected' : ''}" onclick="BotHQApp.setCreateAvatar('${sh}',null)">${singleAvatarSvg({ color: rt.createColor, avatarShape: sh }, 24)}</button>`).join('')}
            </div>
            <div class="color-row">
              ${colors.map((c) => `<button type="button" class="swatch${rt.createColor === c ? ' is-selected' : ''}" style="background:${colorPalette(c).fill}" onclick="BotHQApp.setCreateAvatar(null,'${c}')"></button>`).join('')}
            </div>
          </div>
          <div class="create-modal__fields">
            <div class="create-modal__row">
              <div class="field-box"><input name="name" placeholder="Bot name (e.g. Auditor)" required maxlength="32"></div>
              <div class="field-box"><input name="role" placeholder="Role (e.g. SQL Security Reviewer)" maxlength="64"></div>
            </div>
            <div class="field-box"><textarea name="instructions" rows="2" placeholder="Standing instructions / Hermes system prompt…"></textarea></div>
          </div>
          <div class="create-modal__footer">
            <button type="button" class="cfg-btn cfg-btn--secondary" onclick="BotHQApp.openModal(null)">Cancel</button>
            <button type="submit" class="cfg-btn cfg-btn--primary">Create bot</button>
          </div>
        </form>
      </div>`;
    }

    if (rt.modal === 'create-group') {
      return `<div class="modal-root">
        <div class="modal-scrim" onclick="BotHQApp.openModal(null)"></div>
        <form class="modal group-modal" onclick="event.stopPropagation()" onsubmit="event.preventDefault();BotHQApp.createGroup(this)">
          <button type="button" class="modal__close" style="position:absolute;right:14px;top:14px" onclick="BotHQApp.openModal(null)">${iconHtml('close', 14)}</button>
          <div class="modal__title" style="padding:20px 24px 0">New group chat</div>
          <div class="group-modal__fields">
            <div class="field-box"><input name="name" placeholder="Group name (e.g. Code Review Swarm)" required maxlength="36"></div>
            <div class="group-modal__members">
              ${team.bots.filter((b) => b.kind !== 'room').map((b) => {
                const picked = rt.groupMembers.has(b.id);
                return `<label class="member-pick${picked ? ' is-picked' : ''}">
                  <input type="checkbox" ${picked ? 'checked' : ''} style="display:none" onchange="BotHQApp.toggleGroupMember('${jsStr(b.id)}',this.checked)">
                  ${avatarHtml(b, 20, team.bots)}<span>${escHtml(b.name)}</span>
                </label>`;
              }).join('')}
            </div>
          </div>
          <div class="create-modal__footer">
            <button type="button" class="cfg-btn cfg-btn--secondary" onclick="BotHQApp.openModal(null)">Cancel</button>
            <button type="submit" class="cfg-btn cfg-btn--primary">Create group</button>
          </div>
        </form>
      </div>`;
    }

    if (rt.modal === 'search') {
      const q = (rt.searchQuery || '').toLowerCase().trim();
      const hits = [];
      team.bots.forEach((b) => {
        const rows = (team.transcripts && team.transcripts[b.id]) || [];
        const lastMsg = [...rows].reverse().find((r) => r.type === 'message');
        if (!q || b.name.toLowerCase().includes(q) || (b.role || '').toLowerCase().includes(q)) {
          hits.push({ bot: b, snippet: (lastMsg && lastMsg.text) || b.role || '' });
        } else {
          const m = rows.find((r) => r.type === 'message' && String(r.text || '').toLowerCase().includes(q));
          if (m) hits.push({ bot: b, snippet: m.text });
        }
      });
      return `<div class="modal-root">
        <div class="modal-scrim" onclick="BotHQApp.openModal(null)"></div>
        <div class="modal search-modal" onclick="event.stopPropagation()">
          <div class="search-modal__field">
            <span class="search-modal__icon">${iconHtml('search', 18)}</span>
            <input placeholder="Search bots, swarm runs, and transcripts…" value="${escHtml(rt.searchQuery || '')}"
              oninput="BotHQApp.setSearchQuery(this.value)" autofocus>
            <button type="button" class="link-btn link-btn--small" onclick="BotHQApp.openModal(null)">ESC</button>
          </div>
          <div class="search-modal__results">
            <div class="search-modal__section">Bots &amp; Swarm Rooms</div>
            ${hits.map((h, i) => `<button type="button" class="search-row${i === 0 ? ' is-active' : ''}" onclick="BotHQApp.selectBot('${jsStr(h.bot.id)}');BotHQApp.openModal(null)">
              ${avatarHtml(h.bot, 32, team.bots)}
              <span class="search-row__text">
                <span class="search-row__name">${escHtml(h.bot.name)}</span>
                <span class="search-row__sub">${escHtml(String(h.snippet || '').slice(0, 110))}</span>
              </span>
            </button>`).join('')}
          </div>
        </div>
      </div>`;
    }

    if (rt.modal === 'connect-apps') {
      const apps = [
        { id: 'wahgwan', name: 'Wha Gwan · Assimilis Comms', desc: 'Bridge Swarm bots to WhatsApp, Email, and client threads', color: '#14C16F' },
        { id: 'orgo', name: 'Orgo Remote Computer VNC', desc: 'Live remote desktop driving inside ComputerViewer', color: '#13B7A2' },
        { id: 'github', name: 'GitHub & OpenCode', desc: 'Delegate repository PRs, commits, and code diffs', color: '#1E86FC' },
        { id: 'telegram', name: 'Telegram Bot Bridge', desc: 'Talk to Manager from Telegram', color: '#2AABEE' }
      ];
      return `<div class="modal-root">
        <div class="modal-scrim" onclick="BotHQApp.openModal(null)"></div>
        <div class="modal apps-modal" onclick="event.stopPropagation()">
          <button type="button" class="modal__close apps-modal__close" onclick="BotHQApp.openModal(null)">${iconHtml('close', 14)}</button>
          <div class="apps-modal__head" style="padding-top:24px">
            <div class="apps-modal__titlerow"><div class="apps-modal__title">Connect apps</div></div>
          </div>
          <div class="apps-modal__body">
            <div class="app-grid">
              ${apps.map((a) => {
                const on = Boolean(team.connectedApps && team.connectedApps[a.id]);
                return `<div class="app-row">
                  <span class="toolkit-logo app-row__glyph" style="background:${a.color};color:#fff">${escHtml(a.name.slice(0, 2).toUpperCase())}</span>
                  <div class="app-row__text"><div class="app-row__name">${escHtml(a.name)}</div><div class="app-row__desc" style="max-height:16px;opacity:1">${escHtml(a.desc)}</div></div>
                  <button type="button" class="${on ? 'app-row__connected is-static' : 'app-row__connect'}" onclick="BotHQApp.toggleConnectedApp('${a.id}')">${on ? 'Connected ✓' : 'Connect'}</button>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>`;
    }

    if (rt.modal === 'bot-settings') {
      const target = team.bots.find((b) => b.id === (rt.botSettingsTargetId || selBot.id)) || selBot;
      const bTab = rt.botSettingsTab || 'general';
      let pane = '';
      if (bTab === 'general') {
        pane = `<div class="cfg-page">
          <div class="cfg-page__head"><div><div class="cfg-page__title">${escHtml(target.name)} · General</div><div class="cfg-page__sub">Identity, instructions &amp; Orgo/VNC screen</div></div></div>
          <form class="cfg-section" onsubmit="event.preventDefault();BotHQApp.saveBotGeneral('${jsStr(target.id)}',this)">
            <div class="cfg-grid">
              <div class="cfg-field"><span class="cfg-field__label">Name</span><input class="text-input" name="name" value="${escHtml(target.name)}" required maxlength="32"></div>
              <div class="cfg-field"><span class="cfg-field__label">Role</span><input class="text-input" name="role" value="${escHtml(target.role || '')}" maxlength="64"></div>
            </div>
            <div class="cfg-field"><span class="cfg-field__label">Standing instructions</span><textarea class="text-input cfg-textarea cfg-textarea--tall" name="instructions" rows="4">${escHtml(target.instructions || '')}</textarea></div>
            <div class="cfg-field"><span class="cfg-field__label">Orgo / VNC URL</span><input class="text-input" name="vncUrl" value="${escHtml((target.computer && target.computer.vncUrl) || '')}" placeholder="https://orgo.ai/..."></div>
            <div class="cfg-savebar is-dirty"><span class="cfg-savebar__note">Synced with Assimilis canvas</span><button type="submit" class="cfg-btn cfg-btn--primary">Save changes</button></div>
          </form>
        </div>`;
      } else if (bTab === 'skills') {
        const skills = target.skills || [];
        pane = `<div class="cfg-page">
          <div class="cfg-page__head"><div><div class="cfg-page__title">Skills</div></div></div>
          <form style="display:flex;gap:8px" onsubmit="event.preventDefault();BotHQApp.addBotSkill('${jsStr(target.id)}',this)">
            <input class="text-input" name="skill" placeholder="Add skill…" required><button type="submit" class="cfg-btn cfg-btn--primary">Add</button>
          </form>
          <div class="cfg-list">${skills.map((sk, idx) => `<div class="cfg-item"><div class="cfg-item__text"><div class="cfg-item__title">${escHtml(sk)}</div></div><button type="button" class="cfg-icon-btn" onclick="BotHQApp.removeBotSkill('${jsStr(target.id)}',${idx})">${iconHtml('trash', 13)}</button></div>`).join('')}</div>
        </div>`;
      } else if (bTab === 'memories') {
        const mems = target.memories || [];
        pane = `<div class="cfg-page">
          <div class="cfg-page__head"><div><div class="cfg-page__title">Memories</div></div></div>
          <form style="display:flex;gap:8px" onsubmit="event.preventDefault();BotHQApp.addBotMemory('${jsStr(target.id)}',this)">
            <input class="text-input" name="memory" placeholder="Add memory…" required><button type="submit" class="cfg-btn cfg-btn--primary">Remember</button>
          </form>
          <div class="cfg-list">${mems.map((m, idx) => `<div class="cfg-item"><div class="cfg-item__text"><div class="cfg-item__body">${escHtml(m)}</div></div><button type="button" class="cfg-icon-btn" onclick="BotHQApp.removeBotMemory('${jsStr(target.id)}',${idx})">${iconHtml('trash', 13)}</button></div>`).join('')}</div>
        </div>`;
      } else {
        const rots = target.routines || [];
        pane = `<div class="cfg-page">
          <div class="cfg-page__head"><div><div class="cfg-page__title">Routines</div></div></div>
          <form style="display:flex;gap:8px" onsubmit="event.preventDefault();BotHQApp.addBotRoutine('${jsStr(target.id)}',this)">
            <input class="text-input" name="title" placeholder="Routine title…" required><input class="text-input" style="max-width:140px" name="schedule" value="Daily · 09:00"><button type="submit" class="cfg-btn cfg-btn--primary">Add</button>
          </form>
          <div class="cfg-list">${rots.map((r) => `<div class="cfg-item cfg-item--routine"><div class="cfg-item__text"><div class="cfg-item__title">${escHtml(r.title)}</div><div class="cfg-item__sub">${escHtml(r.schedule)}</div></div><button type="button" class="toggle${r.enabled ? ' is-on' : ''}" onclick="BotHQApp.toggleRoutine('${jsStr(target.id)}','${jsStr(r.id)}')"><span class="toggle__knob"></span></button></div>`).join('')}</div>
        </div>`;
      }
      return `<div class="modal-root">
        <div class="modal-scrim" onclick="BotHQApp.openModal(null)"></div>
        <div class="modal bot-settings" style="${botVarsInline(target.color)}" onclick="event.stopPropagation()">
          <div class="modal__header">
            <div class="bot-settings__title">${avatarHtml(target, 28, team.bots)}<span class="modal__title">${escHtml(target.name)}</span><span class="cfg-chip cfg-chip--muted">${escHtml(target.role || 'Specialist')}</span></div>
            <button type="button" class="modal__close" onclick="BotHQApp.openModal(null)">${iconHtml('close', 14)}</button>
          </div>
          <div class="bot-settings__body">
            <nav class="cfg-nav">
              ${[['general', 'General', ''], ['skills', 'Skills', (target.skills || []).length], ['memories', 'Memories', (target.memories || []).length], ['routines', 'Routines', (target.routines || []).length]].map(([k, lbl, cnt]) =>
                `<button type="button" class="cfg-nav__item${bTab === k ? ' is-active' : ''}" onclick="BotHQApp.openBotSettings('${jsStr(target.id)}','${k}')"><span>${lbl}</span>${cnt ? `<span class="cfg-nav__count">${cnt}</span>` : ''}</button>`
              ).join('')}
            </nav>
            <div class="cfg-content">${pane}</div>
          </div>
        </div>
      </div>`;
    }

    return '';
  }

  function render() {
    document.documentElement.dataset.theme = team.theme === 'light' ? 'light' : 'dark';
    const L = lib();
    const selBot = team.bots.find((b) => b.id === team.selectedBotId) || team.bots[0];
    const primaryBot = team.bots.find((b) => b.isPrimary && b.kind !== 'room') || team.bots[0];
    const otherBots = team.bots.filter((b) => !primaryBot || b.id !== primaryBot.id);
    const totalTasks = (team.tasks || []).filter((t) => t.status === 'working').length;

    const sidebarHtml = `<aside class="sidebar${rt.sidebarCollapsed ? ' is-collapsed' : ''}">
      <div class="sidebar__titlebar">
        <div class="traffic-lights" title="Toggle Dark/Light Theme" onclick="BotHQApp.toggleTheme()" style="cursor:pointer">
          <span style="background:#FF5F57"></span><span style="background:#FEBC2E"></span><span style="background:#28C840"></span>
        </div>
        <div class="sidebar__controls">
          <button type="button" class="icon-btn icon-btn--plain" title="Toggle sidebar (Cmd/Ctrl+B)" onclick="BotHQApp.toggleSidebar()">${iconHtml('sidebar', 15)}</button>
          ${!rt.sidebarCollapsed ? `<button type="button" class="icon-btn icon-btn--plain" title="Search (Cmd/Ctrl+K)" onclick="BotHQApp.openModal('search')">${iconHtml('search', 15)}</button>` : ''}
          ${!rt.sidebarCollapsed ? `<button type="button" class="icon-btn" title="Create new bot" onclick="BotHQApp.openModal('create-bot')">${iconHtml('compose', 15)}</button>` : ''}
        </div>
      </div>
      <div class="sidebar__scroll">
        <button type="button" class="sidebar-island${team.view === 'tasks' ? ' is-active' : ''}" onclick="BotHQApp.setView('${team.view === 'tasks' ? 'chat' : 'tasks'}')">
          <span class="sidebar-island__icon">${iconHtml('clock', 16)}</span>
          <span class="sidebar-island__label">Tasks</span>
          ${totalTasks > 0 ? `<span class="sidebar-island__count">${totalTasks}</span>` : ''}
        </button>
        ${primaryBot ? `<div class="pinned">
          <button type="button" class="pinned__tile${team.view === 'chat' && selBot.id === primaryBot.id ? ' is-selected' : ''}" onclick="BotHQApp.selectBot('${jsStr(primaryBot.id)}')">
            <span class="pinned__avatar">${avatarHtml(primaryBot, 54, team.bots)}</span>
            <span class="pinned__label">${escHtml(primaryBot.name)}</span>
          </button>
        </div>` : ''}
        <div class="bot-list">
          ${otherBots.map((b) => {
            const bLive = botLive(b.id);
            const active = team.view === 'chat' && selBot.id === b.id;
            const rows = (team.transcripts && team.transcripts[b.id]) || [];
            const lastMsg = [...rows].reverse().find((r) => r.type === 'message');
            if (rt.sidebarCollapsed) {
              return `<button type="button" class="bot-rail-item${active ? ' is-selected' : ''}" onclick="BotHQApp.selectBot('${jsStr(b.id)}')" title="${escHtml(b.name)}"><span class="bot-row__avatar">${avatarHtml(b, 34, team.bots)}</span></button>`;
            }
            return `<button type="button" class="bot-row${active ? ' is-selected' : ''}" onclick="BotHQApp.selectBot('${jsStr(b.id)}')">
              <span class="bot-row__avatar">${avatarHtml(b, 36, team.bots)}${bLive.isRunning ? '<span class="status-dot is-working"></span>' : ''}</span>
              <span class="bot-row__text">
                <span class="bot-row__name">${escHtml(b.name)}</span>
                <span class="bot-row__preview">${escHtml(bLive.isRunning && L ? L.activityPhrase(bLive, [], rt.tick) : (lastMsg ? String(lastMsg.text).replace(/[#*`]/g, '').slice(0, 64) : (b.role || 'Ready')))}</span>
              </span>
            </button>`;
          }).join('')}
        </div>
      </div>
      <div class="sidebar__footer">
        <div class="sidebar__fade"></div>
        <div class="account">
          <button type="button" class="account__btn" onclick="BotHQApp.toggleAccountMenu()">
            <span class="account__initials">A</span>
            ${!rt.sidebarCollapsed ? '<span class="account__name">Assimilis Swarm</span>' : ''}
          </button>
          ${rt.accountMenuOpen ? `<div class="menu is-above is-left">
            <div class="menu__header">All Agents in One · Bot HQ</div>
            <button type="button" class="menu__item" onclick="BotHQApp.openModal('create-group')"><span>New group chat…</span></button>
            <button type="button" class="menu__item" onclick="BotHQApp.toggleTheme()"><span>Switch to ${team.theme === 'dark' ? 'light' : 'dark'} theme</span></button>
            <button type="button" class="menu__item" onclick="BotHQApp.openBotSettings('${jsStr(selBot.id)}','general')"><span>Bot settings…</span></button>
          </div>` : ''}
        </div>
        ${!rt.sidebarCollapsed ? `<button type="button" class="icon-btn icon-btn--bordered" title="Connect apps" onclick="BotHQApp.openModal('connect-apps')">${iconHtml('globe', 15)}</button>` : ''}
      </div>
    </aside>`;

    let mainHtml = '';
    if (team.view === 'tasks') {
      const tasks = team.tasks || [];
      mainHtml = `<main class="tasks-view">
        <header class="tasks-view__header">
          <span class="panel-row__title">Swarm Runs (${tasks.length})</span>
          <button type="button" class="btn btn--secondary btn--sm" onclick="BotHQApp.setView('chat')">Chat</button>
        </header>
        <div class="tasks-view__scroll"><div class="tasks-view__inner">
          <div class="task-list">
            ${tasks.length ? tasks.map((t) => `<div class="task-row">
              <div class="task-row__main">
                <div class="task-row__title">${escHtml(t.goal)}</div>
                <div class="task-row__meta"><span>${escHtml(t.status)}</span><span>${escHtml(t.mode || 'swarm')}</span></div>
              </div>
              <div class="task-row__actions">
                <button type="button" class="cfg-btn cfg-btn--secondary" onclick="BotHQApp.setView('chat')">Open</button>
              </div>
            </div>`).join('') : '<div class="tasks-empty"><div class="tasks-empty__title">No Swarm runs yet</div></div>'}
          </div>
        </div></div>
      </main>`;
    } else {
      mainHtml = `<main class="chat" style="${botVarsInline(selBot.color)}">
        <div class="chat__header">
          <div class="chat__header-left">
            ${!isEmbed && !inShell ? `<a class="share-btn" href="../" onclick="if(window.opener){window.close();return false;}">← Assimilis</a>` : ''}
          </div>
          <div class="chat__pill-anchor">
            <button type="button" class="chat__pill" onclick="BotHQApp.togglePillMenu()">
              ${avatarHtml(selBot, 22, team.bots)}
              <span class="chat__pill-name">${escHtml(selBot.name)}</span>
              ${iconHtml('chevronDown', 12)}
            </button>
            ${rt.pillMenuOpen ? `<div class="menu is-below is-center">
              <button type="button" class="menu__item" onclick="BotHQApp.newConversation('${jsStr(selBot.id)}')"><span>New conversation</span></button>
              <button type="button" class="menu__item" onclick="BotHQApp.openBotSettings('${jsStr(selBot.id)}','general')"><span>Bot settings…</span></button>
              <button type="button" class="menu__item" onclick="BotHQApp.runSwarmVerification()"><span>Run System Check &amp; Correction</span></button>
              <button type="button" class="menu__item is-danger" onclick="BotHQApp.clearTranscript('${jsStr(selBot.id)}')"><span>Clear transcript</span></button>
            </div>` : ''}
          </div>
          <div class="chat__header-right">
            ${!rt.detailsOpen ? `<button type="button" class="icon-btn icon-btn--bordered" title="Show details" onclick="BotHQApp.toggleDetails()">${iconHtml('sidebar', 15)}</button>` : ''}
          </div>
        </div>

        ${renderTranscriptHtml(selBot)}

        ${rt.voiceCall ? `<div class="vcall">
          <div class="vcall__main">
            <div class="vcall__who">${avatarHtml(selBot, 28, team.bots)}<span>${escHtml(selBot.name)}</span><span class="vcall__state">${escHtml(rt.voiceCall.state || 'listening')}</span></div>
            <div class="vcall__actions">
              <button type="button" class="btn btn--secondary btn--sm" onclick="BotHQApp.toggleVoiceMute()">${rt.voiceCall.muted ? 'Unmute' : 'Mute'}</button>
              <button type="button" class="btn btn--danger btn--sm" onclick="BotHQApp.endVoiceCall()">End call</button>
            </div>
          </div>
          ${rt.voiceCall.transcript ? `<div class="vcall__captions">“${escHtml(rt.voiceCall.transcript)}”</div>` : ''}
        </div>` : ''}

        <div class="composer-area">
          <div class="composer">
            <div class="composer__left">
              <div class="composer__plus-anchor">
                <button type="button" class="composer__btn" onclick="BotHQApp.togglePlusMenu()">${iconHtml('plus', 15)}</button>
                ${rt.plusMenuOpen ? `<div class="menu is-above is-left">
                  <button type="button" class="menu__item" onclick="BotHQApp.runSwarmVerification()"><span>Run Swarm Verification (Manager → Check → Fix)</span></button>
                </div>` : ''}
              </div>
              <textarea id="bothq-input" class="composer__input" rows="1" placeholder="Message ${escHtml(selBot.name)}… (or @BotName)"
                oninput="this.style.height='auto';this.style.height=Math.min(140,this.scrollHeight)+'px'"
                onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();BotHQApp.sendComposer();}"></textarea>
            </div>
            <div class="composer__right">
              <button type="button" class="composer__btn${rt.dictating ? ' is-recording' : ''}" onclick="BotHQApp.toggleDictation()" title="Dictate">${iconHtml('mic', 15)}</button>
              ${rt.busy
                ? `<button type="button" class="composer__cta" onclick="BotHQApp.stop()" title="Stop">${iconHtml('stop', 13)}</button>`
                : `<button type="button" class="composer__cta" onclick="BotHQApp.primaryCta()" title="Send (Enter)">${iconHtml('arrowUp', 15)}</button>`}
            </div>
          </div>
        </div>
      </main>`;
    }

    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    const prevInp = document.getElementById('bothq-input');
    const draft = prevInp ? prevInp.value : '';
    const hadFocus = prevInp && document.activeElement === prevInp;
    // The page is drawn whole on every change (and once a second during a run). A picture or player that is drawn
    // again with the same markup stays the element it was, so a video keeps playing and a picture is not loaded twice.
    const twBefore = document.getElementById('bothq-transcript');
    if (twBefore && twBefore.scrollTop !== place.top) noteScroll(twBefore);  // a scroll whose event has not come yet
    const kept = new Map();
    rootEl.querySelectorAll('.hq-media').forEach((el) => {
      const k = el.outerHTML;
      if (!kept.has(k)) kept.set(k, []);
      kept.get(k).push(el);
    });
    rootEl.innerHTML = `<div class="app">
      ${rt.toastMsg ? `<div class="toast">${escHtml(rt.toastMsg)}</div>` : ''}
      ${sidebarHtml}
      ${mainHtml}
      ${renderDetailsPanel(selBot)}
      ${renderModalsHtml(selBot)}
    </div>`;
    if (kept.size) {
      rootEl.querySelectorAll('.hq-media').forEach((el) => {
        const old = (kept.get(el.outerHTML) || []).shift();
        if (old) el.replaceWith(old);
      });
    }
    const nextInp = document.getElementById('bothq-input');
    if (nextInp) {
      nextInp.value = draft;
      if (hadFocus) nextInp.focus();
    }
    placeTranscript(selBot.id);
    rt.openedSteps = null;
  }

  const API = {
    selectBot(botId) {
      team.view = 'chat';
      team.selectedBotId = botId;
      rt.pillMenuOpen = false;
      render();
      persistAndSync();
    },
    setView(v) { team.view = v === 'tasks' ? 'tasks' : 'chat'; render(); persistAndSync(); },
    setDetailsTab(t) { team.detailsTab = t; render(); persistAndSync(); },
    setMode(m) { team.mode = m; render(); persistAndSync(); },
    toggleTheme() {
      team.theme = team.theme === 'dark' ? 'light' : 'dark';
      rt.accountMenuOpen = false;
      try { localStorage.setItem('hermes-theme', team.theme); } catch (_) {}
      if (inShell) { try { window.parent.postMessage({ assimilisShell: 'theme', theme: team.theme }, window.location.origin); } catch (_) {} }
      render();
      persistAndSync();
    },
    toggleSidebar() { rt.sidebarCollapsed = !rt.sidebarCollapsed; render(); },
    toggleDetails() { rt.detailsOpen = !rt.detailsOpen; render(); },
    togglePillMenu() { rt.pillMenuOpen = !rt.pillMenuOpen; rt.plusMenuOpen = false; rt.accountMenuOpen = false; render(); },
    togglePlusMenu() { rt.plusMenuOpen = !rt.plusMenuOpen; rt.pillMenuOpen = false; rt.accountMenuOpen = false; render(); },
    toggleAccountMenu() { rt.accountMenuOpen = !rt.accountMenuOpen; rt.pillMenuOpen = false; rt.plusMenuOpen = false; render(); },
    toggleSteps(gid) {
      if (rt.expandedSteps.has(gid)) rt.expandedSteps.delete(gid);
      else { rt.expandedSteps.add(gid); rt.openedSteps = gid; }
      render();
    },
    jumpToEnd() {
      const tw = document.getElementById('bothq-transcript');
      if (!tw) return;
      tw.scrollTop = tw.scrollHeight;
      noteScroll(tw);
    },
    openModal(m) { rt.modal = m || null; rt.pillMenuOpen = false; rt.plusMenuOpen = false; rt.accountMenuOpen = false; render(); },
    openBotSettings(botId, tab) { rt.botSettingsTargetId = botId; rt.botSettingsTab = tab || 'general'; rt.modal = 'bot-settings'; rt.pillMenuOpen = false; rt.accountMenuOpen = false; render(); },
    setCreateAvatar(shape, color) { if (shape) rt.createShape = shape; if (color) rt.createColor = color; render(); },
    addBot(form) {
      const name = String((form.elements.name && form.elements.name.value) || '').trim().slice(0, 32);
      if (!name) return;
      const bot = upgradeBot({
        id: uid('bot'),
        kind: 'bot',
        name,
        role: String((form.elements.role && form.elements.role.value) || '').trim() || 'Specialist Agent',
        color: rt.createColor,
        avatarColor: rt.createColor,
        avatarShape: rt.createShape,
        enabled: true,
        instructions: String((form.elements.instructions && form.elements.instructions.value) || '').trim()
      }, team.bots.length);
      team.bots.push(bot);
      const rm = team.bots.find((b) => b.kind === 'room');
      if (rm && Array.isArray(rm.memberIds)) rm.memberIds.push(bot.id);
      team.selectedBotId = bot.id;
      rt.modal = null;
      normalizeTeamState(team);
      render();
      persistAndSync();
    },
    toggleGroupMember(botId, checked) { if (checked) rt.groupMembers.add(botId); else rt.groupMembers.delete(botId); render(); },
    createGroup(form) {
      const name = String((form.elements.name && form.elements.name.value) || '').trim().slice(0, 36);
      if (!name) return;
      const grp = upgradeBot({ id: uid('room'), kind: 'room', name, role: 'Group Room', color: 'green', avatarColor: 'green', avatarShape: 'clover', memberIds: Array.from(rt.groupMembers) }, team.bots.length);
      team.bots.push(grp);
      team.selectedBotId = grp.id;
      rt.modal = null;
      normalizeTeamState(team);
      render();
      persistAndSync();
    },
    setSearchQuery(q) {
      rt.searchQuery = String(q || '');
      render();
      const inp = document.querySelector('.search-modal__field input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    },
    toggleConnectedApp(id) { team.connectedApps[id] = !team.connectedApps[id]; render(); persistAndSync(); },
    toggleRoomMember(roomId, mId, checked) {
      const room = team.bots.find((b) => b.id === roomId);
      if (!room) return;
      const set = new Set(room.memberIds || []);
      if (checked) set.add(mId); else if (set.size > 1) set.delete(mId);
      room.memberIds = Array.from(set);
      render();
      persistAndSync();
    },
    updateInstructions(botId, val) {
      const b = team.bots.find((x) => x.id === botId);
      if (b) { b.instructions = String(val || '').slice(0, 1500); persistAndSync(); }
    },
    saveBotGeneral(botId, form) {
      const b = team.bots.find((x) => x.id === botId);
      if (!b) return;
      const name = String((form.elements.name && form.elements.name.value) || '').trim().slice(0, 32);
      if (name) b.name = name;
      b.role = String((form.elements.role && form.elements.role.value) || '').trim() || b.role;
      b.instructions = String((form.elements.instructions && form.elements.instructions.value) || '').trim();
      if (!b.computer) b.computer = { status: 'on', width: 1280, height: 800 };
      b.computer.vncUrl = String((form.elements.vncUrl && form.elements.vncUrl.value) || '').trim();
      rt.modal = null;
      render();
      persistAndSync();
      showToast(`Saved ${b.name}`);
    },
    addBotSkill(botId, form) {
      const b = team.bots.find((x) => x.id === botId);
      const val = String((form.elements.skill && form.elements.skill.value) || '').trim();
      if (b && val) { b.skills.push(val); render(); persistAndSync(); }
    },
    removeBotSkill(botId, idx) {
      const b = team.bots.find((x) => x.id === botId);
      if (b) { b.skills.splice(idx, 1); render(); persistAndSync(); }
    },
    addBotMemory(botId, form) {
      const b = team.bots.find((x) => x.id === botId);
      const val = String((form.elements.memory && form.elements.memory.value) || '').trim();
      if (b && val) { b.memories.push(val); render(); persistAndSync(); }
    },
    removeBotMemory(botId, idx) {
      const b = team.bots.find((x) => x.id === botId);
      if (b) { b.memories.splice(idx, 1); render(); persistAndSync(); }
    },
    addBotRoutine(botId, form) {
      const b = team.bots.find((x) => x.id === botId);
      const title = String((form.elements.title && form.elements.title.value) || '').trim();
      const schedule = String((form.elements.schedule && form.elements.schedule.value) || 'Daily · 09:00').trim();
      if (b && title) { b.routines.push({ id: uid('rt'), title, schedule, enabled: true }); render(); persistAndSync(); }
    },
    toggleRoutine(botId, rid) {
      const b = team.bots.find((x) => x.id === botId);
      const r = b && (b.routines || []).find((x) => x.id === rid);
      if (r) { r.enabled = !r.enabled; render(); persistAndSync(); }
    },
    setBotEngine(botId, provider, model) {
      const b = team.bots.find((x) => x.id === botId);
      if (!b) return;
      if (provider != null) b.provider = String(provider);
      if (model != null) b.model = String(model).trim() || 'assimilis-hermes';
      b.sessionId = undefined;
      render();
      persistAndSync();
    },
    setBotVoice(botId, field, value) {
      const b = team.bots.find((x) => x.id === botId);
      if (!b) return;
      if (!b.voice) b.voice = { voice: 'ara', speed: 1.0, language: 'en' };
      if (field === 'speed') b.voice.speed = Number(value) || 1.0;
      else b.voice[field] = String(value);
      render();
      persistAndSync();
    },
    previewVoice(botId) {
      const b = team.bots.find((x) => x.id === botId) || team.bots[0];
      speakBotText(b, `Hi, I am ${b.name}, connected to Assimilis Hermes.`);
    },
    openViewer(botId, mode) { rt.viewer = { botId: botId || team.selectedBotId, mode: mode || 'watch' }; render(); },
    setViewerMode(mode) { if (rt.viewer) { rt.viewer.mode = mode === 'control' ? 'control' : 'watch'; render(); } },
    setBotVncUrl(botId, url) {
      const b = team.bots.find((x) => x.id === botId);
      if (b) { b.computer.vncUrl = String(url || '').trim(); render(); persistAndSync(); }
    },
    closeViewer() { rt.viewer = null; render(); },
    newConversation(botId) {
      const b = team.bots.find((x) => x.id === botId);
      if (b) {
        b.sessionId = undefined;
        team.transcripts[b.id] = [{ type: 'event', id: uid('ev'), label: `Started new Hermes conversation with ${b.name}`, timestamp: Date.now() }];
      }
      rt.pillMenuOpen = false;
      render();
      persistAndSync();
    },
    clearTranscript(botId) {
      team.transcripts[botId] = [{ type: 'event', id: uid('ev'), label: 'Transcript cleared', timestamp: Date.now() }];
      rt.pillMenuOpen = false;
      render();
      persistAndSync();
    },
    copyMessage(botId, msgId) {
      const rows = (team.transcripts || {})[botId] || [];
      const m = rows.find((r) => r.id === msgId);
      if (m && m.text && navigator.clipboard) {
        navigator.clipboard.writeText(m.text).then(() => showToast('Copied')).catch(() => {});
      }
    },
    primaryCta() {
      const inp = document.getElementById('bothq-input');
      if (inp && inp.value.trim()) API.sendComposer();
      else API.startVoiceCall();
    },
    sendComposer() {
      const inp = document.getElementById('bothq-input');
      const txt = inp ? inp.value.trim() : '';
      if (!txt) return;
      inp.value = '';
      inp.style.height = 'auto';
      place.stick = true;                                                  // the reader's own message is shown, wherever they were
      const sel = team.bots.find((b) => b.id === team.selectedBotId);
      runTeamTask(txt, sel && sel.kind !== 'room' ? { bots: [sel.name] } : {});
    },
    runSwarmVerification() {
      rt.pillMenuOpen = false;
      rt.plusMenuOpen = false;
      runTeamTask('Perform a full Swarm readiness, System Check invariant audit, and self-correction pass.', { mode: 'swarm', bots: ['Manager', 'System Check', 'Correction'] });
    },
    stop() {
      rt.runId++;
      rt.busy = false;
      rt.streams.forEach((s) => { try { s.es.close(); } catch (_) {} });
      rt.streams.clear();
      rt.botLive.clear();
      render();
    },
    startVoiceCall() {
      const sel = team.bots.find((b) => b.id === team.selectedBotId) || team.bots[0];
      rt.voiceCall = { botId: sel.id, state: 'listening', muted: false, transcript: '', startedAt: Date.now() };
      kickTick();
      render();
    },
    endVoiceCall() { rt.voiceCall = null; render(); },
    toggleVoiceMute() { if (rt.voiceCall) { rt.voiceCall.muted = !rt.voiceCall.muted; render(); } },
    toggleDictation() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (rt.dictating && rt._sr) {
        try { rt._sr.stop(); } catch (_) {}
        rt.dictating = false;
        render();
        return;
      }
      if (!SR) { showToast('Speech recognition unavailable in this browser'); return; }
      const sr = new SR();
      sr.lang = 'en-US';
      sr.interimResults = true;
      sr.continuous = false;
      rt._sr = sr;
      rt.dictating = true;
      render();
      sr.onresult = (ev) => {
        let txt = '';
        for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
        const inp = document.getElementById('bothq-input');
        if (inp) inp.value = txt;
        if (rt.voiceCall) rt.voiceCall.transcript = txt;
      };
      sr.onend = () => {
        rt.dictating = false;
        const inp = document.getElementById('bothq-input');
        const txt = inp ? inp.value.trim() : '';
        render();
        if (txt && rt.voiceCall && !rt.voiceCall.muted) API.sendComposer();
      };
      sr.onerror = () => { rt.dictating = false; render(); };
      sr.start();
    }
  };

  // For the agent navbar's status dot (same as AssimilisWorld.status).
  API.status = () => ({ working: Boolean(rt.busy), attention: 0 });
  root.BotHQApp = API;

  window.addEventListener('keydown', (e) => {
    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      API.openModal(rt.modal === 'search' ? null : 'search');
      return;
    }
    if (isMod && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      API.toggleSidebar();
      return;
    }
    if (e.key === 'Escape') {
      if (rt.viewer) { e.preventDefault(); API.closeViewer(); }
      else if (rt.modal) { e.preventDefault(); API.openModal(null); }
      else if (rt.pillMenuOpen || rt.plusMenuOpen || rt.accountMenuOpen) {
        e.preventDefault();
        rt.pillMenuOpen = false;
        rt.plusMenuOpen = false;
        rt.accountMenuOpen = false;
        render();
      }
    }
  });

  if (chan) {
    chan.addEventListener('message', async (ev) => {
      const msg = ev && ev.data;
      // Only news about this instance, from another view, newer than what this view has.
      if (!msg || msg.type !== 'aaio-updated' || msg.id !== INSTANCE_ID || msg.view === VIEW_ID || !(msg.rev > teamRev)) return;
      try {
        const r = await hermesApi('/api/world/bothq', { op: 'get', id: INSTANCE_ID });
        if (r && r.team && r.rev > teamRev) {
          team = normalizeTeamState(r.team);
          teamRev = r.rev;
          lastSavedJson = JSON.stringify(team);
          render();
        }
      } catch (_) {}
    });
  }

  function boot() {
    loadInitialState();
    render();
    loadFromServer();
    loadSharedModels();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
