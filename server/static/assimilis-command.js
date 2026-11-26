/* Assimilis V2 command centre: what the Core adds on top of V1's Jarvis Core.
 *
 * - Agents ring, separated cleanly by type into 4 sub-orbits:
 *     1. Personal       (OpenMausBot, Companion, Bot Kit, HES)
 *     2. Coding         (Hermes, OpenCode, Bot HQ, Hermes WebUI)
 *     3. Image & Design (Open Design, Higgsfield, Carmic, Holo Studio, Holo Output)
 *     4. Messaging & Ops (Wha Gwan, Agent Reach, Quantgent, Chappa)
 * - Unified cross-agent Model Picker (GET /api/models/all) grouped by model type (Text, Code, Image,
 *   Video, Audio, Embedding) sharing Assimilis, Antigravity, OpenMausBot, OpenCode & Studio models.
 * - Direct Task Delegation from the Core (right-click any agent or open the Agents Directory) calling
 *   POST /api/agents/delegate.
 * - Core filter: Everything / Agents (+ type sub-filter) / Memory / Skills / System.
 *
 * Hooks used in assimilis-notes.js: coreGraph() asks agentNodes / skillNodes / memoryFileNodes / filterGraph;
 * corePick() asks pick(); the Core's right-click calls onContext(). Panels go through window.AssimilisHolo.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisCommand) return;

  const AGENT_CATEGORIES = [
    { id: 'all', label: 'All Types', short: 'All' },
    { id: 'personal', label: 'Personal & Bots', short: 'Personal' },
    { id: 'coding', label: 'Coding & Engine', short: 'Coding' },
    { id: 'image', label: 'Image, Video & Design', short: 'Image & Design' },
    { id: 'ops', label: 'Messaging, Research & Ops', short: 'Messaging & Ops' }
  ];
  const CAT_SHORT = Object.fromEntries(AGENT_CATEGORIES.map((c) => [c.id, c.short]));

  // Dashboards: engine pages are relative to the engine (works at / on a desktop and /assimilis/ on the VPS);
  // gateway pages (HES, Wha Gwan) are at the site root in both.
  const AGENTS = [
    // Personal & Bots
    { id: 'openmausbot', label: 'OpenMausBot', category: 'personal', multiAgent: true, delegatable: true,
      info: 'Multi-bot personal & team workspace with browser, routines & shared models', url: '../mausbot/', engine: true, preferredType: 'text' },
    { id: 'companion', label: 'Companion', category: 'personal', delegatable: true,
      info: 'Roamies, the Assimilis Companion on your desktop', url: '', preferredType: 'text' },
    { id: 'botkit', label: 'Bot Kit', category: 'personal', multiAgent: true, delegatable: true,
      info: 'Bot Mode chat, Email Drafts, Remote Mac CUA & Slack plugins', url: '../botkit', engine: true, preferredType: 'text' },
    { id: 'hes', label: 'HES', category: 'personal', delegatable: true,
      info: 'Human Efficiency System — stats, quests, habits & life ops', url: '/hes', preferredType: 'text' },
    // Coding & Engine
    { id: 'hermes', label: 'Hermes', category: 'coding', multiAgent: true, delegatable: true,
      info: 'The core engine: runs every agent, skills, memory & Antigravity', url: '../sessions', engine: true, preferredType: 'text' },
    { id: 'opencode', label: 'OpenCode', info: 'Coding agent', url: '../opencode/', engine: true, category: 'coding', delegatable: true, preferredType: 'code' },
    { id: 't3code', label: 'T3 Code', category: 'coding', multiAgent: true, delegatable: true,
      info: 'Unified coding-agent control plane (Claude Code, Codex, OpenCode, Cursor)', url: '../t3code/', engine: true, preferredType: 'code' },
    { id: 'bothq', label: 'Bot HQ', category: 'coding', multiAgent: true, delegatable: true,
      info: 'All Agents in One: specialist squad (Lead, Coder, Researcher, Reviewer)', url: '../bothq', engine: true, preferredType: 'code' },
    { id: 'hermes-ui', label: 'Hermes WebUI', category: 'coding', tool: true, delegatable: false,
      info: 'Full Hermes v0.23.3 dashboard & native Plugins view (Remote Mac, Slack)', url: '../hermes-ui/', engine: true, preferredType: 'text' },
    // Image, Video & Design
    { id: 'opendesign', label: 'Open Design', category: 'image', delegatable: true,
      info: 'Design agent: UI briefs, design systems, layouts & brand kits', url: '../design/', engine: true, preferredType: 'image' },
    { id: 'higgsfield', label: 'Higgsfield', category: 'image', delegatable: true,
      info: 'AI image & video generation studio (Flux, Kling, Wan, ComfyUI)', url: '../higgsfield', engine: true, preferredType: 'image' },
    { id: 'carmic', label: 'Carmic', category: 'image', tool: true, delegatable: true,
      info: 'Motion comics, video editor, proof sheets & clips', url: '../world?solo=carmic', engine: true, preferredType: 'video' },
    { id: 'holo-studio', label: 'Holo Studio', category: 'image', tool: true, delegatable: true,
      info: 'Interactive 3D particle morph lab: AI shape chat, Image-to-Hologram & CAD', url: '../world?solo=holo_morph', engine: true, preferredType: 'image' },
    { id: 'holo-output', label: 'Holo Output', category: 'image', tool: true, delegatable: true,
      info: 'Iron Man 3D hologram stage: car parts CAD, live code, charts, video & audio', url: '../world?solo=output', engine: true, preferredType: 'image' },
    // Messaging, Research & Ops
    { id: 'wahgwan', label: 'Wha Gwan', category: 'ops', delegatable: true,
      info: 'Business WhatsApp, client inbox, AI replies & follow-ups', url: '/wahgwan', preferredType: 'text' },
    { id: 'agent-reach', label: 'Agent Reach', category: 'ops', delegatable: true,
      info: 'Multi-platform web & social intelligence (GitHub, YouTube, Reddit, X)', url: '../world?solo=agent-reach', engine: true, preferredType: 'text' },
    { id: 'quantgent', label: 'Quantgent', category: 'ops', delegatable: true,
      info: 'Deriv trading desk: live charts, strategy lab & demo-first bot', url: '/assimilis/quantgent/', preferredType: 'text' },
    { id: 'chappa', label: 'Chappa', category: 'ops', delegatable: true,
      info: 'Security & OSINT mode (God\'s Red Eye, Blue Team Sekki)', url: '../chappa', engine: true, preferredType: 'text' }
  ];

  const FILTERS = [['all', 'Everything'], ['agents', 'Agents'], ['memory', 'Memory'], ['skills', 'Skills'], ['system', 'System']];
  const FILTER_RINGS = {
    all: null,
    agents: ['agents', 'brains'],
    memory: ['memory', 'promises'],
    skills: ['skills', 'tools'],
    system: ['server', 'tools', 'canvas', 'records']
  };
  const FILTER_KEY = 'assimilis_core_filter';
  const CAT_KEY = 'assimilis_core_agent_cat';
  const MAX_FILES = 400;
  const MAX_SKILLS = 300;

  const st = {
    skills: [],
    files: [],
    unifiedCatalog: null,
    unifiedCatalogAt: 0,
    agentModels: {},
    busy: {},
    loadedAt: 0
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (path) => new URL('../' + path.replace(/^\//, ''), document.baseURI).href;
  const csrf = () => ((window.__HERMES_CONFIG__ || {}).csrfToken || '');
  function urlFor(a) { return a.engine ? new URL(a.url, document.baseURI).href : new URL(a.url, window.location.origin).href; }
  function store(key, val) { try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (_) {} return null; }
  function filterNow() { const f = store(FILTER_KEY); return FILTER_RINGS.hasOwnProperty(f) ? f : 'all'; }
  function catNow() { const c = store(CAT_KEY); return AGENT_CATEGORIES.some((x) => x.id === c) ? c : 'all'; }

  async function getJSON(path) { const r = await fetch(api(path), { credentials: 'same-origin' }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }
  async function postJSON(path, body) {
    const r = await fetch(api(path), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrf() },
      body: JSON.stringify(body || {})
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }
  function redraw() { try { if (window.AssimilisWorld && window.AssimilisWorld.coreRedraw) window.AssimilisWorld.coreRedraw(); } catch (_) {} }

  async function refresh() {
    const jobs = [
      getJSON('api/skills').then((d) => { st.skills = (d.skills || []).slice(0, MAX_SKILLS); }).catch(() => { st.skills = []; }),
      postJSON('api/world/vault', { op: 'tree' }).then((d) => { st.files = (d.files || []).filter((f) => f.note).slice(0, MAX_FILES); }).catch(() => {}),
      getJSON('api/agents/models').then((d) => { st.agentModels = (d && d.agents) || {}; }).catch(() => {})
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
      const infoText = a.tool ? `${a.info} · ${catTag}` : `${a.info}${multi} · model: ${modelLabel(a.id)}`;
      return {
        id: 'agent:' + a.id,
        label: a.label,
        info: infoText,
        sub: catTag, // Places each agent type on its own clean sub-orbit bundle on the Core
        category: a.category,
        state: st.busy[a.id] ? 'busy' : '',
        busy: !!st.busy[a.id],
        agent: a.id
      };
    });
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
  async function openAgent(id) {
    const a = agentById(id);
    if (!a || !window.AssimilisHolo) return;
    if (!a.url) {
      window.AssimilisHolo.summon({
        media: 'text',
        title: a.label,
        body: `# ${a.label}\n${a.info}.\n\n- Type: ${CAT_SHORT[a.category] || a.category}\n- Model: \`${modelLabel(a.id)}\`\n- Right-click it on the Core to choose any shared model (Assimilis, Antigravity, OpenMausBot, OpenCode) or delegate a task.\n- Connect desktop Companion once: \`node roamies/showcase/tauri/sidecar/connect-assimilis.mjs\``
      });
      return;
    }
    const url = urlFor(a);
    let ok = true;
    try { const r = await fetch(url, { credentials: 'same-origin', method: 'GET' }); ok = r.ok; } catch (_) { ok = false; }
    if (!ok) {
      window.AssimilisHolo.summon({
        media: 'text',
        title: a.label,
        body: `# ${a.label}\n${a.info}.\n\nIts dashboard did not answer at \`${a.url}\` yet. You can still **delegate tasks** to **${a.label}** from the Core right-click menu or chat.`
      });
      return;
    }
    const p = window.AssimilisHolo.summon({ media: 'iframe', src: url, title: a.tool ? a.label : a.label + ' // dashboard' });
    if (p) p.classList.add('full');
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
    if (id.startsWith('agent:')) { openAgent(id.slice(6)); return true; }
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
    // Fallback to /api/models if /api/models/all is unavailable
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
      st.agentModels = d.agents || {};
      redraw();
      const a = agentById(agent);
      activity((a ? a.label : agent) + ' now uses ' + (model || 'the Assimilis chat model'));
    } catch (e) { activity('Could not set the model: ' + e.message); }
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
    const badges = `<span class="cmd-badge">${esc(catName)}</span>${a.multiAgent ? '<span class="cmd-badge cmd-badge-multi">Multi-Agent</span>' : ''}`;
    if (a.tool) {
      menuEl.innerHTML = `<div class="cmd-menu-head">${esc(a.label)} ${badges}<small>${esc(a.info)}</small></div>
        <button type="button" data-act="open">Open</button>
        ${a.delegatable ? '<button type="button" data-act="delegate">Delegate a task…</button>' : ''}`;
      place(menuEl, x, y);
      menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openAgent(a.id); };
      const db = menuEl.querySelector('[data-act="delegate"]');
      if (db) db.onclick = () => showDelegateBox(a, x, y);
      return;
    }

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
    menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openAgent(a.id); };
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

      // Group cleanly by Model Type -> Provider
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
          const srcs = (m.sources || []).map((s) => `<span class="cmd-src-badge">${esc(s)}</span>`).join('');
          rows.push(`<button type="button" role="option" data-m="${esc(mid)}" data-p="${esc(m.provider || '')}" class="cmd-model-row ${mid === cur ? 'on' : ''}"><span>${esc(m.label || mid)}</span><span class="cmd-model-srcs">${srcs}</span></button>`);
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

  // ---- Agents & Models Directory Drawer (grouped cleanly by Agent Type) ----
  function openDirectory(anchorEl) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'cmd-menu cmd-drawer';
    menuEl.setAttribute('role', 'dialog');
    menuEl.setAttribute('aria-label', 'Agents by Type');
    const sections = AGENT_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => {
      const list = AGENTS.filter((a) => a.category === cat.id);
      const cards = list.map((a) => `
        <div class="cmd-dir-row" data-agent="${esc(a.id)}">
          <div class="cmd-dir-meta">
            <strong>${esc(a.label)}${a.multiAgent ? ' <span class="cmd-badge cmd-badge-multi">Multi-Agent</span>' : ''}</strong>
            <small>${esc(a.info)}</small>
            ${a.tool ? '' : `<span class="cmd-dir-model">Model: <b>${esc(modelLabel(a.id))}</b></span>`}
          </div>
          <div class="cmd-dir-btns">
            <button type="button" data-act="open" data-id="${esc(a.id)}">Open</button>
            ${a.tool ? '' : `<button type="button" data-act="model" data-id="${esc(a.id)}">Model</button>`}
            ${a.delegatable ? `<button type="button" data-act="delegate" data-id="${esc(a.id)}">Delegate</button>` : ''}
          </div>
        </div>`).join('');
      return `<div class="cmd-menu-group">${esc(cat.label)} (${list.length})</div>${cards}`;
    }).join('');
    menuEl.innerHTML = `<div class="cmd-menu-head">Agents by Type<small>All agents share Assimilis, Antigravity, OpenMausBot &amp; OpenCode models.</small></div>
      <div class="cmd-menu-models cmd-dir-list">${sections}</div>`;
    document.body.appendChild(menuEl);
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : { left: 20, bottom: 56 };
    place(menuEl, rect.left, rect.bottom + 8);
    menuEl.querySelectorAll('button[data-act]').forEach((btn) => {
      btn.onclick = (ev) => {
        const a = agentById(btn.dataset.id);
        if (!a) return;
        const act = btn.dataset.act;
        if (act === 'open') { closeMenu(); openAgent(a.id); }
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
    if (!n) {
      menuEl.innerHTML = '<div class="cmd-menu-head">The Core<small>Right-click any agent to pick its shared model or delegate a task.</small></div>'
        + FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${filterNow() === k ? 'on' : ''}">Show: ${l}</button>`).join('')
        + '<div class="cmd-menu-sec">Agents Directory</div><button type="button" data-act="dir">Browse agents by type…</button>';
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
      + '<button type="button" class="core-pill cmd-dir-btn" data-act="dir" title="Browse all agents separated by type, models &amp; delegation">Directory</button>'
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

  // A short line in the Core's speech strip (what the AI just put on screen, model changes, delegations).
  function activity(text) {
    const say = document.getElementById('awCoreSay');
    if (!say) return;
    say.textContent = text;
    say.classList.add('cmd-flash');
    setTimeout(() => say.classList.remove('cmd-flash'), 1600);
  }

  function start() {
    document.addEventListener('pointerdown', (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    let tries = 0;
    const iv = setInterval(() => { if (mountFilter() || ++tries > 60) clearInterval(iv); }, 500);
    refresh();
    setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  }

  window.AssimilisCommand = {
    agentNodes, skillNodes, memoryFileNodes, filterGraph, pick, onContext, openAgent,
    setFilter, setAgentCategory, openDirectory, delegateTask, activity, refresh,
    AGENTS, AGENT_CATEGORIES
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
