/* Assimilis V2 command centre: the 4-pillar Object Taxonomy on the Core.
 *
 *   1. Agent Objects    (Agents ring)   — Real autonomous agents ONLY:
 *        • Personal: OpenMausBot, Bot Kit, Companion
 *        • Coding:   Hermes, OpenCode, T3 Code, Bot HQ
 *        • Design:   Open Design
 *   2. Tool Objects     (Tools ring)    — Studios & utilities humans + agents use:
 *        Carmic, Open Higgsfield, VoiceStudio, OpenWhispr, Cap, Agent Reach, Holo Studio, Holo Output
 *   3. System Objects   (System ring)   — Assimilis OS centers & modes (NOT agents):
 *        Wha Gwan (Communication Center), Assimilis Memory, Chappa (Security & OSINT mode),
 *        HES, UWI Academic, Hermes WebUI
 *   4. External Objects (External ring) — Standalone apps & outside services connected via HTTP/API/MCP
 *        (Quantgent, Vigil AI SOC, external CRMs/ERPs, etc. from /api/world/external)
 *
 * Hooks used in assimilis-notes.js: coreGraph() asks agentNodes / toolNodes / systemNodes / externalNodes /
 * skillNodes / memoryFileNodes / filterGraph; corePick() asks pick(); right-click calls onContext().
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisCommand) return;

  const AGENT_CATEGORIES = [
    { id: 'all', label: 'All Agents', short: 'All' },
    { id: 'personal', label: 'Personal & Bots', short: 'Personal' },
    { id: 'coding', label: 'Coding & Engine', short: 'Coding' },
    { id: 'design', label: 'Design', short: 'Design' }
  ];
  const CAT_SHORT = Object.fromEntries(AGENT_CATEGORIES.map((c) => [c.id, c.short]));

  // Pillar 1: REAL AGENTS ONLY (8)
  const AGENTS = [
    // Personal & Bots
    { id: 'openmausbot', label: 'OpenMausBot', kind: 'agent', category: 'personal', multiAgent: true, delegatable: true,
      info: 'Multi-bot personal & team workspace with browser, routines & shared models', url: '../mausbot/', engine: true, preferredType: 'text' },
    { id: 'botkit', label: 'Bot Kit', kind: 'agent', category: 'personal', multiAgent: true, delegatable: true,
      info: 'Bot Mode chat, Email Drafts, Remote Mac CUA & Slack agent', url: '../botkit', engine: true, preferredType: 'text' },
    { id: 'companion', label: 'Companion', kind: 'agent', category: 'personal', delegatable: true,
      info: 'Roamies, the Assimilis Companion agent on your desktop', url: '', preferredType: 'text' },
    // Coding & Engine
    { id: 'hermes', label: 'Hermes', kind: 'agent', category: 'coding', multiAgent: true, delegatable: true,
      info: 'The core engine: orchestrates agents, tools, skills, memory & Antigravity', url: '../sessions', engine: true, preferredType: 'text' },
    { id: 'opencode', label: 'OpenCode', info: 'Coding agent', url: '../opencode/', engine: true, kind: 'agent', category: 'coding', delegatable: true, preferredType: 'code' },
    { id: 't3code', label: 'T3 Code', kind: 'agent', category: 'coding', multiAgent: true, delegatable: true,
      info: 'Unified coding-agent control plane (Claude Code, Codex, OpenCode, Cursor)', url: '../t3code/', engine: true, preferredType: 'code' },
    { id: 'bothq', label: 'Bot HQ', kind: 'agent', category: 'coding', multiAgent: true, delegatable: true,
      info: 'All Agents in One: specialist squad (Lead, Coder, Researcher, Reviewer)', url: '../bothq', engine: true, preferredType: 'code' },
    // Design
    { id: 'opendesign', label: 'Open Design', kind: 'agent', category: 'design', delegatable: true,
      info: 'Design agent: UI briefs, design systems, layouts & brand kits', url: '../design/', engine: true, preferredType: 'image' }
  ];

  // Pillar 2: TOOL OBJECTS (Studios, editors & utilities — NOT agents)
  const TOOLS = [
    { id: 'carmic', label: 'Carmic', kind: 'tool', sub: 'Creative Studio',
      info: 'Motion comics, video editor, proof sheets & clips (human + agent tool)', url: '../world?solo=carmic', engine: true },
    { id: 'higgsfield', label: 'Open Higgsfield', kind: 'tool', sub: 'Creative Studio',
      info: 'AI image & video generation studio (Flux, Kling, Wan, ComfyUI)', url: '../higgsfield', engine: true },
    { id: 'voicestudio', label: 'VoiceStudio', kind: 'tool', sub: 'Audio & Capture',
      info: 'Fish Audio + Edge Neural voice studio: profiles, stories & dubs', url: '../world?solo=voicestudio', engine: true },
    { id: 'openwhispr', label: 'OpenWhispr', kind: 'tool', sub: 'Audio & Capture',
      info: 'Voice typing & dictation across apps', url: '../world?solo=openwhispr', engine: true },
    { id: 'cap', label: 'Cap', kind: 'tool', sub: 'Audio & Capture',
      info: 'Screen & webcam recorder with shareable clips', url: '../world?solo=cap', engine: true },
    { id: 'agent-reach', label: 'Agent Reach', kind: 'tool', sub: 'Web & Research',
      info: 'Multi-platform web & social reader (GitHub, YouTube, Reddit, X)', url: '../world?solo=agent-reach', engine: true }
  ];

  // Pillar 3: SYSTEM OBJECTS (OS centers, modes & admin — NOT agents)
  const SYSTEMS = [
    { id: 'wahgwan', label: 'Wha Gwan', kind: 'system', sub: 'Communication Center',
      info: 'Assimilis Communication Center: business WhatsApp, client inbox & follow-ups', url: '/wahgwan', engine: false },
    { id: 'memory', label: 'Assimilis Memory', kind: 'system', sub: 'Knowledge & Vault',
      info: 'Unified memory, Obsidian Markdown vault, Graphify & Supermemory', url: '../world?solo=memory', engine: true },
    { id: 'hes', label: 'HES', kind: 'system', sub: 'Personal OS',
      info: 'Human Efficiency System — stats, quests, habits & life ops', url: '/hes', engine: false },
    { id: 'uwi', label: 'UWI Academic', kind: 'system', sub: 'Personal OS',
      info: 'UWI Mona Academic Intelligence — courses, timetable & study desk', url: '../uwi', engine: true },
    { id: 'hermes-ui', label: 'Hermes WebUI', kind: 'system', sub: 'Engine Admin',
      info: 'Full Hermes v0.23.3 admin dashboard & native Plugins view', url: '../hermes-ui/', engine: true }
  ];

  const ALL_CATALOG = AGENTS.concat(TOOLS, SYSTEMS);

  const FILTERS = [
    ['all', 'Everything'],
    ['agents', 'Agents'],
    ['tools', 'Tools'],
    ['system', 'System'],
    ['external', 'External'],
    ['memory', 'Memory'],
    ['skills', 'Skills']
  ];
  const FILTER_RINGS = {
    all: null,
    agents: ['agents', 'brains'],
    tools: ['tools'],
    system: ['server', 'canvas', 'records'],
    external: ['external'],
    memory: ['memory', 'promises'],
    skills: ['skills']
  };
  const FILTER_KEY = 'assimilis_core_filter';
  const CAT_KEY = 'assimilis_core_agent_cat';
  const MAX_FILES = 400;
  const MAX_SKILLS = 300;

  const st = {
    skills: [],
    files: [],
    external: [],
    unifiedCatalog: null,
    unifiedCatalogAt: 0,
    agentModels: {},
    busy: {},
    loadedAt: 0
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (path) => new URL('../' + path.replace(/^\//, ''), document.baseURI).href;
  let cachedCsrf = '';
  const readWindowCsrf = () => {
    try {
      if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) return String(window.__HERMES_CONFIG__.csrfToken);
      if (window.parent && window.parent !== window && window.parent.__HERMES_CONFIG__ && window.parent.__HERMES_CONFIG__.csrfToken) {
        return String(window.parent.__HERMES_CONFIG__.csrfToken);
      }
      if (window.opener && window.opener.__HERMES_CONFIG__ && window.opener.__HERMES_CONFIG__.csrfToken) {
        return String(window.opener.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    return '';
  };
  async function ensureCsrf(force) {
    if (!force && cachedCsrf) return cachedCsrf;
    if (!force) {
      const fromWin = readWindowCsrf();
      if (fromWin) { cachedCsrf = fromWin; return cachedCsrf; }
    }
    try {
      const r = await fetch(api('api/auth/status'), { credentials: 'same-origin' });
      const d = await r.json().catch(() => ({}));
      if (d && d.csrf_token) {
        cachedCsrf = String(d.csrf_token);
        window.__HERMES_CONFIG__ = Object.assign(window.__HERMES_CONFIG__ || {}, { csrfToken: cachedCsrf });
        return cachedCsrf;
      }
    } catch (_) {}
    return cachedCsrf || readWindowCsrf() || '';
  }
  function urlFor(a) {
    if (!a || !a.url) return '';
    if (/^https?:\/\//i.test(a.url)) return a.url;
    return a.engine ? new URL(a.url, document.baseURI).href : new URL(a.url, window.location.origin).href;
  }
  function store(key, val) { try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (_) {} return null; }
  function filterNow() { const f = store(FILTER_KEY); return FILTER_RINGS.hasOwnProperty(f) ? f : 'all'; }
  function catNow() { const c = store(CAT_KEY); return AGENT_CATEGORIES.some((x) => x.id === c) ? c : 'all'; }

  async function getJSON(path) { const r = await fetch(api(path), { credentials: 'same-origin' }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }
  async function postJSON(path, body, _isRetry) {
    const tok = await ensureCsrf(false);
    const headers = { 'Content-Type': 'application/json' };
    if (tok) headers['X-Hermes-CSRF-Token'] = tok;
    const r = await fetch(api(path), {
      method: 'POST', credentials: 'same-origin',
      headers,
      body: JSON.stringify(body || {})
    });
    if (r.status === 403 && !_isRetry) {
      cachedCsrf = '';
      const fresh = await ensureCsrf(true);
      if (fresh) return postJSON(path, body, true);
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }
  function redraw() { try { if (window.AssimilisWorld && window.AssimilisWorld.coreRedraw) window.AssimilisWorld.coreRedraw(); } catch (_) {} }

  async function refresh() {
    const jobs = [
      getJSON('api/skills').then((d) => { st.skills = (d.skills || []).slice(0, MAX_SKILLS); }).catch(() => { st.skills = []; }),
      postJSON('api/world/vault', { op: 'tree' }).then((d) => { st.files = (d.files || []).filter((f) => f.note).slice(0, MAX_FILES); }).catch(() => {}),
      getJSON('api/agents/models').then((d) => { st.agentModels = (d && d.agents) || {}; }).catch(() => {}),
      getJSON('api/world/external').then((d) => { st.external = Array.isArray(d && d.items) ? d.items : []; }).catch(() => {})
    ];
    await Promise.all(jobs);
    st.loadedAt = Date.now();
    redraw();
  }

  // ---- nodes for the Core ----
  function modelLabel(id) {
    const m = st.agentModels[id];
    if (!m || !m.model) return 'Same as Assimilis chat';
    if (m.model === 'auto') return 'Auto (by task)';
    return m.model.replace(/^@[^:]+:/, '').replace(/^(openmausbot|opencode|higgsfield|assimilis):/, '');
  }
  function agentNodes() {
    const activeCat = filterNow() === 'agents' ? catNow() : 'all';
    const list = activeCat === 'all' ? AGENTS : AGENTS.filter((a) => a.category === activeCat);
    return list.map((a) => {
      const catTag = CAT_SHORT[a.category] || 'Agent';
      const multi = a.multiAgent ? ' · multi-agent' : '';
      return {
        id: 'agent:' + a.id,
        label: a.label,
        info: `${a.info}${multi} · model: ${modelLabel(a.id)}`,
        sub: catTag,
        category: a.category,
        kind: 'agent',
        state: st.busy[a.id] ? 'busy' : '',
        busy: !!st.busy[a.id],
        agent: a.id
      };
    });
  }
  function toolNodes() {
    return TOOLS.map((t) => ({
      id: 'tool:' + t.id,
      label: t.label,
      info: `${t.info} · Tool Object`,
      sub: t.sub || 'Tool',
      kind: 'tool',
      toolId: t.id
    }));
  }
  function systemNodes() {
    return SYSTEMS.map((s) => ({
      id: 'system:' + s.id,
      label: s.label,
      info: `${s.info} · System Object`,
      sub: s.sub || 'System',
      kind: 'system',
      systemId: s.id
    }));
  }
  function externalNodes() {
    if (!st.external.length) {
      return [{
        id: 'external:__add__',
        label: '+ Connect External App',
        info: 'Connect standalone apps (Quantgent, Vigil AI SOC, ERPNext, MCP/API services) from outside Assimilis',
        sub: 'External',
        kind: 'external'
      }];
    }
    return st.external.map((e) => ({
      id: 'external:' + e.id,
      label: e.name || e.id,
      info: `${e.url}${e.notes ? ' · ' + e.notes : ''} · External Object`,
      sub: e.tag ? String(e.tag).toUpperCase() : 'External',
      state: (e.health && e.health.state) || '',
      kind: 'external',
      externalId: e.id
    }));
  }
  function skillNodes() {
    return st.skills.map((s) => ({
      id: 'skill:' + (s.name || s.id),
      label: s.name || s.id,
      info: s.description || '',
      sub: s.category || 'Skill',
      skill: s.name || s.id
    }));
  }
  function memoryFileNodes() {
    return st.files.map((f) => {
      const parts = f.path.split('/');
      return {
        id: 'vault:' + f.path,
        label: parts[parts.length - 1].replace(/\.md$/, ''),
        info: f.path,
        sub: parts.length > 1 ? parts.slice(0, -1).join('/') : 'Vault',
        vault: f.path
      };
    });
  }
  function filterGraph(g) {
    const keep = FILTER_RINGS[filterNow()];
    if (!keep) return g;
    Object.keys(g.rings).forEach((k) => { if (!keep.includes(k)) g.rings[k] = []; });
    const ids = new Set(Object.values(g.rings).flat().map((n) => n.id));
    return { rings: g.rings, memories: keep.includes('memory') ? g.memories : [], links: g.links.filter((l) => ids.has(l.a) && ids.has(l.b)) };
  }

  // ---- open things ----
  function agentById(id) { return AGENTS.find((a) => a.id === id) || null; }
  function toolById(id) { return TOOLS.find((t) => t.id === id) || null; }
  function systemById(id) { return SYSTEMS.find((s) => s.id === id) || null; }
  function externalById(id) { return st.external.find((e) => e.id === id) || null; }
  function objectById(id) { return ALL_CATALOG.find((x) => x.id === id) || null; }

  async function openCatalogObject(item) {
    if (!item || !window.AssimilisHolo) return;
    if (!item.url) {
      window.AssimilisHolo.summon({
        media: 'text',
        title: item.label,
        body: `# ${item.label}\n${item.info}.\n\n- Kind: **${item.kind || 'agent'}**${item.kind === 'agent' ? `\n- Model: \`${modelLabel(item.id)}\`\n- Right-click it on the Core to choose any shared model or delegate a task.` : ''}\n- Connect desktop Companion once: \`node roamies/showcase/tauri/sidecar/connect-assimilis.mjs\``
      });
      return;
    }
    const url = urlFor(item);
    let ok = true;
    try { const r = await fetch(url, { credentials: 'same-origin', method: 'GET' }); ok = r.ok; } catch (_) { ok = false; }
    if (!ok) {
      const hint = item.kind === 'agent'
        ? `You can still **delegate tasks** to **${item.label}** from the Core right-click menu or Delegation Hub.`
        : `Start **${item.label}** or open it directly when its service is up.`;
      window.AssimilisHolo.summon({
        media: 'text',
        title: item.label,
        body: `# ${item.label}\n${item.info}.\n\nIts surface did not answer at \`${item.url}\` yet. ${hint}`
      });
      return;
    }
    const suffix = item.kind === 'agent' ? ' // agent' : (item.kind === 'system' ? ' // system' : ' // tool');
    const p = window.AssimilisHolo.summon({ media: 'iframe', src: url, title: item.label + suffix });
    if (p) p.classList.add('full');
  }

  async function openAgent(id) {
    const item = agentById(id) || objectById(id);
    if (item) return openCatalogObject(item);
  }

  function openExternal(id, ownWindow) {
    if (id === '__add__') {
      if (window.AssimilisWorld && window.AssimilisWorld.spawnObject) {
        if (window.AssimilisWorld.depthGo) window.AssimilisWorld.depthGo('canvas');
        window.AssimilisWorld.spawnObject('external');
      }
      return;
    }
    const ext = externalById(id);
    if (!ext || !ext.url) return;
    if (ownWindow) { window.open(ext.url, '_blank', 'noopener'); return; }
    if (window.AssimilisHolo) {
      const p = window.AssimilisHolo.summon({ media: 'iframe', src: ext.url, title: (ext.name || ext.id) + ' // external' });
      if (p) p.classList.add('full');
    } else {
      window.open(ext.url, '_blank', 'noopener');
    }
  }

  async function openVault(path) {
    try {
      const d = await postJSON('api/world/vault', { op: 'read', path });
      window.AssimilisHolo.summon({ media: 'text', title: path.split('/').pop().replace(/\.md$/, ''), body: d.content || d.text || '', position: 'right' });
    } catch (e) { window.AssimilisHolo.summon({ media: 'text', title: 'Vault', body: 'Could not open ' + path + ': ' + e.message }); }
  }
  function openSkill(name) {
    const s = st.skills.find((x) => (x.name || x.id) === name) || { name };
    window.AssimilisHolo.summon({
      media: 'text', title: 'Skill · ' + name, position: 'right',
      body: `# ${s.name}\n${s.description || 'No description.'}\n\n- Category: ${s.category || '—'}`
    });
  }
  function pick(n) {
    if (!n || !window.AssimilisHolo) return false;
    const id = String(n.id || '');
    if (id.startsWith('agent:')) { openCatalogObject(agentById(id.slice(6))); return true; }
    if (id.startsWith('tool:')) { openCatalogObject(toolById(id.slice(5))); return true; }
    if (id.startsWith('system:')) { openCatalogObject(systemById(id.slice(7))); return true; }
    if (id.startsWith('external:')) { openExternal(id.slice(9), false); return true; }
    if (id.startsWith('vault:')) { openVault(id.slice(6)); return true; }
    if (id.startsWith('skill:')) { openSkill(id.slice(6)); return true; }
    return false;
  }

  // ---- unified model catalog (all agents, grouped by model type) ----
  async function unifiedModels(force) {
    if (!force && st.unifiedCatalog && Date.now() - st.unifiedCatalogAt < 30000) return st.unifiedCatalog;
    try {
      const d = await getJSON('api/models/all' + (force ? '?refresh=1' : ''));
      if (d && Array.isArray(d.models)) {
        st.unifiedCatalog = d;
        st.unifiedCatalogAt = Date.now();
        return d;
      }
    } catch (_) {}
    try {
      const d = await getJSON('api/models');
      const models = [];
      (d.groups || []).forEach((g) => {
        (g.models || []).forEach((m) => {
          models.push({
            key: m.id,
            label: m.label || m.id,
            type: 'text',
            provider: g.provider || g.provider_id || 'Assimilis',
            sources: g.provider_id === 'antigravity' ? ['Assimilis', 'Antigravity'] : ['Assimilis'],
            runs: { assimilis: m.id, hermes: m.id }
          });
        });
      });
      st.unifiedCatalog = {
        types: [{ id: 'text', label: 'Text' }, { id: 'code', label: 'Code' }, { id: 'image', label: 'Image' }, { id: 'video', label: 'Video' }, { id: 'audio', label: 'Audio and voice' }, { id: 'embedding', label: 'Embedding' }],
        models,
        sources: {}
      };
      st.unifiedCatalogAt = Date.now();
      return st.unifiedCatalog;
    } catch (_) {
      return { types: [], models: [], sources: {} };
    }
  }

  function canonicalIdFor(m) {
    const r = (m && m.runs) || {};
    return r.assimilis || r.hermes || (r.openmausbot && !String(r.openmausbot).startsWith('openai-compat-assimilis/') ? 'openmausbot:' + r.openmausbot : '') || (r.opencode && !String(r.opencode).startsWith('assimilis-') ? 'opencode:' + r.opencode : '') || r.studio || m.key || '';
  }

  // ---- right-click menu & delegation ----
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function place(el, x, y) {
    el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, x)) + 'px';
    el.style.top = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, y)) + 'px';
  }

  async function setModel(agent, model, provider) {
    try {
      const d = await postJSON('api/agents/models', { agent, model, provider });
      if (d && d.ok === false) throw new Error(d.error || 'Model save rejected');
      st.agentModels = d.agents || {};
      redraw();
      const a = agentById(agent);
      activity((a ? a.label : agent) + ' now uses ' + (model || 'the Assimilis chat model'));
    } catch (e) {
      const msg = 'Could not set the model: ' + (e.message || String(e));
      activity(msg);
      if (window.AssimilisWorld && window.AssimilisWorld.toast) window.AssimilisWorld.toast(msg);
    }
  }

  async function delegateTask(agentId, task, opts) {
    const a = agentById(agentId);
    const label = a ? a.label : agentId;
    if (!task || !task.trim()) return;
    st.busy[agentId] = true;
    redraw();
    activity(`Delegating to ${label}…`);
    try {
      const res = await postJSON('api/agents/delegate', Object.assign({
        agent: agentId,
        task: task.trim(),
        show_panel: false,
        delegated_by: 'core'
      }, opts || {}));
      activity(`${res.agent_label || label} finished (${res.elapsed_ms || 0} ms)`);
      if (window.AssimilisHolo) {
        if (res.media_url && (res.media_kind === 'image' || res.media_kind === 'video')) {
          window.AssimilisHolo.summon({ media: res.media_kind, src: res.media_url, title: `${res.agent_label || label} · Result` });
        } else {
          const meta = [
            `- Agent: **${res.agent_label || label}** (${res.category_label || ''})`,
            `- Model: \`${res.model || 'auto'}\``,
            res.bot_name ? `- Bot: **${res.bot_name}**` : '',
            res.brief_path ? `- Saved brief: \`${res.brief_path}\`` : ''
          ].filter(Boolean).join('\n');
          window.AssimilisHolo.summon({
            media: 'text',
            title: `${res.agent_label || label} · Delegated Result`,
            body: `${meta}\n\n---\n\n${res.text || '(No text returned)'}`
          });
        }
      }
      return res;
    } catch (e) {
      activity(`Delegation to ${label} failed: ${e.message}`);
      if (window.AssimilisHolo) {
        window.AssimilisHolo.summon({ media: 'text', title: `${label} · Delegation Error`, body: `Could not delegate task to **${label}**:\n\n\`${e.message}\`` });
      }
    } finally {
      delete st.busy[agentId];
      redraw();
    }
  }

  function showDelegateBox(a, x, y) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'cmd-menu cmd-delegate';
    menuEl.setAttribute('role', 'dialog');
    menuEl.setAttribute('aria-label', 'Delegate task to ' + a.label);
    const botHint = a.multiAgent
      ? `<input type="text" class="cmd-menu-search cmd-bot-input" placeholder="Optional bot/role name (e.g. Coder, Researcher)…" aria-label="Target bot name">`
      : '';
    menuEl.innerHTML = `<div class="cmd-menu-head">Delegate → ${esc(a.label)}<small>${esc(CAT_SHORT[a.category] || 'Agent')}${a.multiAgent ? ' · Multi-agent workspace' : ''} · Model: ${esc(modelLabel(a.id))}</small></div>
      ${botHint}
      <textarea class="cmd-delegate-text" rows="4" placeholder="Describe the task for ${esc(a.label)}…"></textarea>
      <div class="cmd-delegate-actions">
        <button type="button" class="cmd-btn-primary" data-act="send">Delegate Task</button>
        <button type="button" data-act="cancel">Cancel</button>
      </div>`;
    document.body.appendChild(menuEl);
    place(menuEl, x, y);
    const ta = menuEl.querySelector('.cmd-delegate-text');
    const botInp = menuEl.querySelector('.cmd-bot-input');
    const go = () => {
      const task = ta.value.trim();
      if (!task) { ta.focus(); return; }
      const botName = botInp ? botInp.value.trim() : '';
      closeMenu();
      delegateTask(a.id, task, botName ? { bot_name: botName } : {});
    };
    menuEl.querySelector('[data-act="send"]').onclick = go;
    menuEl.querySelector('[data-act="cancel"]').onclick = closeMenu;
    ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); go(); } });
    ta.focus();
  }

  async function agentMenu(a, x, y) {
    if (!a) return;
    const catName = CAT_SHORT[a.category] || 'Agent';
    const badges = `<span class="cmd-badge">Agent · ${esc(catName)}</span>${a.multiAgent ? '<span class="cmd-badge cmd-badge-multi">Multi-Agent</span>' : ''}`;

    menuEl.innerHTML = `<div class="cmd-menu-head">${esc(a.label)} ${badges}<small>${esc(a.info)}</small></div>
      <div class="cmd-menu-quick">
        <button type="button" data-act="open">Open dashboard</button>
        ${a.delegatable ? '<button type="button" data-act="delegate">Delegate task…</button>' : ''}
      </div>
      <div class="cmd-menu-sec">Shared Model · <b>${esc(modelLabel(a.id))}</b></div>
      <div class="cmd-type-tabs" role="tablist" aria-label="Model types"></div>
      <input type="search" class="cmd-menu-search" placeholder="Search Assimilis, Antigravity, OpenMausBot, OpenCode…" aria-label="Search models">
      <div class="cmd-menu-models" role="listbox" aria-label="Models"><div class="cmd-menu-note">Loading unified model catalog…</div></div>`;
    place(menuEl, x, y);
    menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openCatalogObject(a); };
    const delBtn = menuEl.querySelector('[data-act="delegate"]');
    if (delBtn) delBtn.onclick = () => showDelegateBox(a, x, y);

    const list = menuEl.querySelector('.cmd-menu-models');
    const search = menuEl.querySelector('.cmd-menu-search');
    const tabsEl = menuEl.querySelector('.cmd-type-tabs');
    const cat = await unifiedModels();
    const types = (cat.types && cat.types.length)
      ? cat.types
      : [{ id: 'text', label: 'Text' }, { id: 'code', label: 'Code' }, { id: 'image', label: 'Image' }, { id: 'video', label: 'Video' }, { id: 'audio', label: 'Audio' }, { id: 'embedding', label: 'Embedding' }];
    const typeLabelMap = Object.fromEntries(types.map((t) => [t.id, t.label]));
    let activeType = 'all';

    const drawTabs = () => {
      const counts = {};
      (cat.models || []).forEach((m) => { counts[m.type || 'text'] = (counts[m.type || 'text'] || 0) + 1; });
      const tabItems = [{ id: 'all', label: 'All' }].concat(types.filter((t) => counts[t.id] > 0));
      tabsEl.innerHTML = tabItems.map((t) => `<button type="button" role="tab" class="cmd-type-tab ${activeType === t.id ? 'on' : ''}" data-t="${esc(t.id)}" aria-selected="${activeType === t.id}">${esc(t.label.replace(' and voice', ''))}</button>`).join('');
      tabsEl.querySelectorAll('button').forEach((b) => {
        b.onclick = () => { activeType = b.dataset.t; drawTabs(); draw(); };
      });
    };

    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const cur = (st.agentModels[a.id] || {}).model || '';
      const rows = [
        `<button type="button" role="option" data-m="" data-p="" class="${!cur ? 'on' : ''}">Same as Assimilis chat</button>`,
        `<button type="button" role="option" data-m="auto" data-p="assimilis" class="${cur === 'auto' ? 'on' : ''}">Auto · Assimilis picks by task</button>`
      ];

      const filtered = (cat.models || []).filter((m) => {
        if (activeType !== 'all' && (m.type || 'text') !== activeType) return false;
        if (!q) return true;
        const hay = `${m.label || ''} ${canonicalIdFor(m)} ${m.provider || ''} ${m.type || ''} ${(m.sources || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      });

      const byGroup = new Map();
      filtered.forEach((m) => {
        const tl = typeLabelMap[m.type || 'text'] || (m.type || 'Text');
        const gKey = `${tl} · ${m.provider || 'Assimilis'}`;
        if (!byGroup.has(gKey)) byGroup.set(gKey, []);
        byGroup.get(gKey).push(m);
      });

      let shown = 0;
      byGroup.forEach((items, groupName) => {
        if (shown > 240) return;
        rows.push(`<div class="cmd-menu-group">${esc(groupName)}</div>`);
        items.slice(0, 35).forEach((m) => {
          shown += 1;
          const mid = canonicalIdFor(m);
          const pid = m.provider_id || '';
          const srcs = (m.sources || []).map((s) => `<span class="cmd-src-badge">${esc(s)}</span>`).join('')
            + (m.ready === false ? '<span class="cmd-src-badge" title="Provider needs API key or sign-in">setup</span>' : '');
          rows.push(`<button type="button" role="option" data-m="${esc(mid)}" data-p="${esc(pid)}" class="cmd-model-row ${mid === cur ? 'on' : ''}"><span>${esc(m.label || mid)}</span><span class="cmd-model-srcs">${srcs}</span></button>`);
        });
      });

      list.innerHTML = (rows.length > 2 || !q) ? rows.join('') : '<div class="cmd-menu-note">No model matches.</div>';
      list.querySelectorAll('button').forEach((b) => {
        b.onclick = () => { closeMenu(); setModel(a.id, b.dataset.m || '', b.dataset.p || ''); };
      });
    };

    search.oninput = draw;
    drawTabs();
    draw();
    search.focus();
  }

  function objectMenu(item, kindLabel, x, y) {
    if (!item) return;
    menuEl.innerHTML = `<div class="cmd-menu-head">${esc(item.label)} <span class="cmd-badge">${esc(kindLabel)}</span><small>${esc(item.info)}</small></div>
      <button type="button" data-act="open">Open ${esc(item.label)}</button>`;
    place(menuEl, x, y);
    menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openCatalogObject(item); };
  }

  function externalMenu(ext, x, y) {
    if (!ext) return;
    const h = ext.health || {};
    const statusLine = h.state ? `Status: ${h.state}${h.why ? ' (' + h.why + ')' : ''}` : ext.url;
    menuEl.innerHTML = `<div class="cmd-menu-head">${esc(ext.name || ext.id)} <span class="cmd-badge">External</span><small>${esc(statusLine)}</small></div>
      <button type="button" data-act="open">Open in Panel</button>
      <button type="button" data-act="win">Open in Own Window</button>
      <button type="button" data-act="health">Check Health Now</button>`;
    place(menuEl, x, y);
    menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openExternal(ext.id, false); };
    menuEl.querySelector('[data-act="win"]').onclick = () => { closeMenu(); openExternal(ext.id, true); };
    menuEl.querySelector('[data-act="health"]').onclick = async () => {
      closeMenu();
      activity(`Checking ${ext.name || ext.id}…`);
      try {
        const res = await postJSON('api/world/external', { op: 'health', id: ext.id, force: true });
        const stInfo = (res && res.health) || {};
        activity(`${ext.name || ext.id}: ${stInfo.state || 'unknown'} (${stInfo.why || ''})`);
        await refresh();
      } catch (e) { activity('Health check failed: ' + e.message); }
    };
  }

  // ---- 4-Pillar Directory Drawer (Agents, Tools, System, External) ----
  function openDirectory(anchorEl) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'cmd-menu cmd-drawer';
    menuEl.setAttribute('role', 'dialog');
    menuEl.setAttribute('aria-label', 'Assimilis Object Directory');

    const agentSections = AGENT_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => {
      const list = AGENTS.filter((a) => a.category === cat.id);
      const cards = list.map((a) => `
        <div class="cmd-dir-row" data-agent="${esc(a.id)}">
          <div class="cmd-dir-meta">
            <strong>${esc(a.label)}${a.multiAgent ? ' <span class="cmd-badge cmd-badge-multi">Multi-Agent</span>' : ''}</strong>
            <small>${esc(a.info)}</small>
            <span class="cmd-dir-model">Model: <b>${esc(modelLabel(a.id))}</b></span>
          </div>
          <div class="cmd-dir-btns">
            <button type="button" data-act="open" data-kind="agent" data-id="${esc(a.id)}">Open</button>
            <button type="button" data-act="model" data-kind="agent" data-id="${esc(a.id)}">Model</button>
            <button type="button" data-act="delegate" data-kind="agent" data-id="${esc(a.id)}">Delegate</button>
          </div>
        </div>`).join('');
      return `<div class="cmd-menu-group">Agent Objects · ${esc(cat.label)} (${list.length})</div>${cards}`;
    }).join('');

    const toolRows = TOOLS.map((t) => `
      <div class="cmd-dir-row">
        <div class="cmd-dir-meta">
          <strong>${esc(t.label)} <span class="cmd-badge">${esc(t.sub || 'Tool')}</span></strong>
          <small>${esc(t.info)}</small>
        </div>
        <div class="cmd-dir-btns">
          <button type="button" data-act="open" data-kind="tool" data-id="${esc(t.id)}">Open</button>
        </div>
      </div>`).join('');

    const systemRows = SYSTEMS.map((s) => `
      <div class="cmd-dir-row">
        <div class="cmd-dir-meta">
          <strong>${esc(s.label)} <span class="cmd-badge">${esc(s.sub || 'System')}</span></strong>
          <small>${esc(s.info)}</small>
        </div>
        <div class="cmd-dir-btns">
          <button type="button" data-act="open" data-kind="system" data-id="${esc(s.id)}">Open</button>
        </div>
      </div>`).join('');

    const extRows = st.external.length
      ? st.external.map((e) => `
        <div class="cmd-dir-row">
          <div class="cmd-dir-meta">
            <strong>${esc(e.name || e.id)} <span class="cmd-badge">${esc((e.tag || 'external').toUpperCase())}</span></strong>
            <small>${esc(e.url)}${e.notes ? ' · ' + esc(e.notes) : ''}</small>
          </div>
          <div class="cmd-dir-btns">
            <button type="button" data-act="open" data-kind="external" data-id="${esc(e.id)}">Open</button>
          </div>
        </div>`).join('')
      : `<div class="cmd-menu-note">No external apps connected yet (e.g. Quantgent, Vigil AI SOC, ERPNext). Add an External Object on the Canvas to connect any outside app.</div>`;

    menuEl.innerHTML = `<div class="cmd-menu-head">Assimilis Object Directory<small>Agents · Tools · System · External — cleanly separated.</small></div>
      <div class="cmd-menu-models cmd-dir-list">
        ${agentSections}
        <div class="cmd-menu-group">Tool Objects (${TOOLS.length})</div>${toolRows}
        <div class="cmd-menu-group">System Objects (${SYSTEMS.length})</div>${systemRows}
        <div class="cmd-menu-group">External Objects (${st.external.length})</div>${extRows}
        <div style="padding:8px 10px"><button type="button" class="cmd-btn-primary" data-act="add-external">+ Connect External App on Canvas</button></div>
      </div>`;
    document.body.appendChild(menuEl);
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : { left: 20, bottom: 56 };
    place(menuEl, rect.left, rect.bottom + 8);
    menuEl.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.onclick = (ev) => {
        const act = btn.dataset.act;
        if (act === 'add-external') { closeMenu(); openExternal('__add__', false); return; }
        const kind = btn.dataset.kind;
        const id = btn.dataset.id;
        if (kind === 'tool') { closeMenu(); openCatalogObject(toolById(id)); return; }
        if (kind === 'system') { closeMenu(); openCatalogObject(systemById(id)); return; }
        if (kind === 'external') { closeMenu(); openExternal(id, false); return; }
        const a = agentById(id);
        if (!a) return;
        if (act === 'open') { closeMenu(); openCatalogObject(a); }
        else if (act === 'delegate') { showDelegateBox(a, ev.clientX, ev.clientY); }
        else if (act === 'model') {
          closeMenu();
          menuEl = document.createElement('div');
          menuEl.className = 'cmd-menu';
          menuEl.setAttribute('role', 'menu');
          document.body.appendChild(menuEl);
          agentMenu(a, ev.clientX, ev.clientY);
        }
      };
    });
  }

  function onContext(n, x, y) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'cmd-menu';
    menuEl.setAttribute('role', 'menu');
    document.body.appendChild(menuEl);
    const id = String((n && n.id) || '');
    if (id.startsWith('agent:')) { agentMenu(agentById(id.slice(6)), x, y); return; }
    if (id.startsWith('tool:')) { objectMenu(toolById(id.slice(5)), 'Tool Object', x, y); return; }
    if (id.startsWith('system:')) { objectMenu(systemById(id.slice(7)), 'System Object', x, y); return; }
    if (id.startsWith('external:')) {
      const eid = id.slice(9);
      if (eid === '__add__') { closeMenu(); openExternal('__add__', false); return; }
      externalMenu(externalById(eid), x, y);
      return;
    }
    if (!n) {
      menuEl.innerHTML = '<div class="cmd-menu-head">The Core<small>Agents, Tools, System &amp; External rings — right-click any Agent for models or delegation.</small></div>'
        + FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${filterNow() === k ? 'on' : ''}">Show: ${l}</button>`).join('')
        + '<div class="cmd-menu-sec">Object Directory</div><button type="button" data-act="dir">Browse Agents, Tools, System &amp; External…</button>';
      menuEl.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { closeMenu(); setFilter(b.dataset.f); }; });
      const dirBtn = menuEl.querySelector('[data-act="dir"]');
      if (dirBtn) dirBtn.onclick = () => openDirectory(null);
    } else {
      menuEl.innerHTML = `<div class="cmd-menu-head">${esc(n.label)}<small>${esc(n.info || n.sub || '')}</small></div>
        <button type="button" data-act="open">Open</button><button type="button" data-act="screen">Show on screen</button>`;
      menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); if (!pick(n) && window.AssimilisWorld.coreCard) window.AssimilisWorld.coreCard(n.id); };
      menuEl.querySelector('[data-act="screen"]').onclick = () => {
        closeMenu();
        window.AssimilisHolo.summon({ media: 'text', title: n.label, body: `# ${n.label}\n${n.info || ''}\n\n${n.sub ? '- ' + n.sub : ''}` });
      };
    }
    place(menuEl, x, y);
  }

  // ---- the filter + agent-type sub-filter in the Core's top bar ----
  function syncCatBar() {
    const bar = document.querySelector('#awCore .cmd-cat-filter');
    if (!bar) return;
    const show = filterNow() === 'agents';
    bar.classList.toggle('hidden', !show);
    const cur = catNow();
    bar.querySelectorAll('button[data-cat]').forEach((b) => {
      const on = b.dataset.cat === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  function setAgentCategory(c) {
    store(CAT_KEY, c);
    syncCatBar();
    redraw();
  }
  function setFilter(f) {
    store(FILTER_KEY, f);
    document.querySelectorAll('.cmd-filter:not(.cmd-cat-filter) button[data-f]').forEach((b) => {
      const on = b.dataset.f === f;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    syncCatBar();
    redraw();
  }
  function mountFilter() {
    const top = document.querySelector('#awCore .core-top');
    if (!top || top.querySelector('.cmd-filter')) return !!top;
    const g = document.createElement('span');
    g.className = 'cmd-filter';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', 'Show in the Core');
    g.innerHTML = FILTERS.map(([k, l]) => `<button type="button" class="core-pill" data-f="${k}" aria-pressed="false">${l}</button>`).join('')
      + '<button type="button" class="core-pill cmd-dir-btn" data-act="dir" title="Browse Agents, Tools, System &amp; External Objects">Directory</button>'
      + '<button type="button" class="core-pill cmd-deleg-btn" data-act="deleg" title="Delegation Hub — pick a Manager, delegate &amp; watch live agent thoughts">Delegation</button>';

    const catBar = document.createElement('span');
    catBar.className = 'cmd-filter cmd-cat-filter hidden';
    catBar.setAttribute('role', 'group');
    catBar.setAttribute('aria-label', 'Filter agents by type');
    catBar.innerHTML = AGENT_CATEGORIES.map((c) => `<button type="button" class="core-pill" data-cat="${c.id}" aria-pressed="false">${esc(c.short)}</button>`).join('');

    const themes = top.querySelector('.core-themes');
    top.insertBefore(g, themes || null);
    top.insertBefore(catBar, themes || null);

    g.querySelectorAll('button[data-f]').forEach((b) => { b.onclick = () => setFilter(b.dataset.f); });
    const dirBtn = g.querySelector('button[data-act="dir"]');
    if (dirBtn) dirBtn.onclick = () => openDirectory(dirBtn);
    const delegBtn = g.querySelector('button[data-act="deleg"]');
    if (delegBtn) {
      delegBtn.onclick = () => { if (window.AssimilisDelegation) window.AssimilisDelegation.toggleHud(); };
      if (window.AssimilisDelegation && window.AssimilisDelegation.bindIndicator) {
        window.AssimilisDelegation.bindIndicator(delegBtn);
      }
    }
    catBar.querySelectorAll('button[data-cat]').forEach((b) => { b.onclick = () => setAgentCategory(b.dataset.cat); });
    setFilter(filterNow());
    return true;
  }

  let activityHideTimer = 0;
  function activity(text) {
    const say = document.getElementById('awCoreSay');
    if (!say) return;
    const msg = String(text || '').trim();
    say.textContent = msg;
    if (activityHideTimer) { clearTimeout(activityHideTimer); activityHideTimer = 0; }
    if (!msg) {
      say.classList.remove('hud-visible', 'cmd-flash');
      return;
    }
    say.classList.add('hud-visible', 'cmd-flash');
    setTimeout(() => say.classList.remove('cmd-flash'), 1600);
    activityHideTimer = setTimeout(() => {
      activityHideTimer = 0;
      if (say.textContent === msg) say.classList.remove('hud-visible');
    }, 4500);
  }

  function start() {
    document.addEventListener('pointerdown', (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    let tries = 0;
    const iv = setInterval(() => { if (mountFilter() || ++tries > 60) clearInterval(iv); }, 500);
    refresh();
    let lastRefreshAt = Date.now();
    const maybeRefresh = () => {
      if (document.hidden) return;
      if (!document.body || !document.body.classList.contains('core-on')) return;
      lastRefreshAt = Date.now();
      refresh();
    };
    setInterval(maybeRefresh, 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - lastRefreshAt > 45000) maybeRefresh();
    });
  }

  window.AssimilisCommand = {
    agentNodes, toolNodes, systemNodes, externalNodes, skillNodes, memoryFileNodes,
    filterGraph, pick, onContext, openAgent, openExternal,
    setFilter, setAgentCategory, openDirectory, delegateTask, activity, refresh,
    AGENTS, TOOLS, SYSTEMS, AGENT_CATEGORIES
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
