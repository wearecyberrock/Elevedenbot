/* Assimilis V2 command centre: what the Core adds on top of V1's Jarvis Core.
 *
 * - Agents ring: Hermes, HES, Wha Gwan, Bot HQ, OpenCode, Open Design, Higgsfield, and the Carmic tool. Click one to
 *   open its dashboard as a hologram panel; right-click to choose its model (API or local) or open its dashboard.
 * - Skills ring (Hermes skills) and vault files (the Obsidian vault) as nodes, file by file.
 * - The Core filter: Everything / Agents / Memory / Skills / System, so the Core shows only what you want.
 *
 * Hooks used in assimilis-notes.js: coreGraph() asks agentNodes / skillNodes / memoryFileNodes / filterGraph;
 * corePick() asks pick(); the Core's right-click calls onContext(). Panels go through window.AssimilisHolo.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisCommand) return;

  // Dashboards: engine pages are relative to the engine (works at / on a desktop and /assimilis/ on the VPS);
  // gateway pages (HES, Wha Gwan) are at the site root in both.
  const AGENTS = [
    { id: 'hermes', label: 'Hermes', info: 'The engine: runs every agent', url: '../sessions', engine: true },
    { id: 'hermes-ui', label: 'Hermes WebUI', info: 'Full Hermes v0.23.3 dashboard & native Plugins view (Remote Mac, Slack)', url: '../hermes-ui/', engine: true, tool: true },
    { id: 'hes', label: 'HES', info: 'Human Efficiency System', url: '/hes' },
    { id: 'wahgwan', label: 'Wha Gwan', info: 'Business WhatsApp and inbox', url: '/wahgwan' },
    { id: 'bothq', label: 'Bot HQ', info: 'A team of specialist bots', url: '../bothq', engine: true },
    { id: 'botkit', label: 'Bot Kit', info: 'Bot Mode chat, Email Drafts, Remote Mac & Slack plugins', url: '../botkit', engine: true, tool: true },
    { id: 'holo-output', label: 'Holo Output', info: 'Iron Man 3D hologram stage: car parts CAD, live code, charts, video & audio', url: '../world?solo=output', engine: true, tool: true },
    { id: 'holo-studio', label: 'Holo Studio', info: 'Interactive 3D particle morph lab: AI shape chat, Image-to-Hologram & 3D callout labels', url: '../world?solo=holo_morph', engine: true, tool: true },
    { id: 'opencode', label: 'OpenCode', info: 'Coding agent', url: '../opencode/', engine: true },
    { id: 'opendesign', label: 'Open Design', info: 'Design agent', url: '/design/', stage: 2 },
    { id: 'higgsfield', label: 'Higgsfield', info: 'Images and video', url: '../higgsfield', engine: true },
    // Carmic is a tool, not an agent with a model of its own: its screen is the World's own Carmic Studio (editor
    // and clips), opened on its own ("world?solo=carmic") as a panel. The editor is built by components/carmic/build.sh.
    { id: 'carmic', label: 'Carmic', info: 'Motion comics, video editor and clips', url: '../world?solo=carmic', engine: true, tool: true },
    { id: 'companion', label: 'Companion', info: 'Roamies, the Assimilis Companion on your desktop', url: '' }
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
  const MAX_FILES = 400;
  const MAX_SKILLS = 300;

  const st = { skills: [], files: [], models: null, agentModels: {}, busy: {}, loadedAt: 0 };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (path) => new URL('../' + path.replace(/^\//, ''), document.baseURI).href;
  const csrf = () => ((window.__HERMES_CONFIG__ || {}).csrfToken || '');
  function urlFor(a) { return a.engine ? new URL(a.url, document.baseURI).href : new URL(a.url, window.location.origin).href; }
  function store(key, val) { try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (_) {} return null; }
  function filterNow() { const f = store(FILTER_KEY); return FILTER_RINGS.hasOwnProperty(f) ? f : 'all'; }

  async function getJSON(path) { const r = await fetch(api(path), { credentials: 'same-origin' }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }
  async function postJSON(path, body) {
    const r = await fetch(api(path), { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrf() }, body: JSON.stringify(body || {}) });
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
  function modelLabel(id) { const m = st.agentModels[id]; return m && m.model ? m.model : 'Same as Assimilis chat'; }
  function agentNodes() {
    return AGENTS.map((a) => ({ id: 'agent:' + a.id, label: a.label, info: a.tool ? a.info : a.info + ' · model: ' + modelLabel(a.id),
      sub: a.stage ? 'Coming in stage ' + a.stage : a.tool ? 'Tool' : 'Agent', state: st.busy[a.id] ? 'busy' : '', busy: !!st.busy[a.id], agent: a.id }));
  }
  function skillNodes() {
    return st.skills.map((s) => ({ id: 'skill:' + (s.name || s.id), label: s.name || s.id, info: s.description || '',
      sub: s.category || 'Skill', skill: s.name || s.id }));
  }
  function memoryFileNodes() {
    return st.files.map((f) => {
      const parts = f.path.split('/');
      return { id: 'vault:' + f.path, label: parts[parts.length - 1].replace(/\.md$/, ''), info: f.path,
        sub: parts.length > 1 ? parts.slice(0, -1).join('/') : 'Vault', vault: f.path };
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
    if (!a.url) {          // an agent with no web dashboard (the Companion is a desktop app)
      window.AssimilisHolo.summon({ media: 'text', title: a.label, body: `# ${a.label}\n${a.info}.\n\n`
        + '- Right-click it on the Core to choose its model.\n- Connect it once: `node roamies/showcase/tauri/sidecar/connect-assimilis.mjs`' });
      return;
    }
    const url = urlFor(a);
    let ok = true;
    try { const r = await fetch(url, { credentials: 'same-origin', method: 'GET' }); ok = r.ok; } catch (_) { ok = false; }
    if (!ok) {
      window.AssimilisHolo.summon({ media: 'text', title: a.label, body: `# ${a.label}\n${a.info}.\n\n`
        + (a.stage ? `**${a.label} comes in stage ${a.stage}** of Assimilis V2.` : `Its dashboard did not answer at \`${a.url}\`. Is it running?`) });
      return;
    }
    const p = window.AssimilisHolo.summon({ media: 'iframe', src: url, title: a.tool ? a.label : a.label + ' // dashboard' });
    if (p) p.classList.add('full');
  }
  async function openVault(path) {
    try {
      const d = await postJSON('api/world/vault', { op: 'read', path });
      window.AssimilisHolo.summon({ media: 'text', title: path.split('/').pop().replace(/\.md$/, ''), body: d.content || d.text || '' , position: 'right' });
    } catch (e) { window.AssimilisHolo.summon({ media: 'text', title: 'Vault', body: 'Could not open ' + path + ': ' + e.message }); }
  }
  function openSkill(name) {
    const s = st.skills.find((x) => (x.name || x.id) === name) || { name };
    window.AssimilisHolo.summon({ media: 'text', title: 'Skill · ' + name, position: 'right',
      body: `# ${s.name}\n${s.description || 'No description.'}\n\n- Category: ${s.category || '—'}` });
  }
  function pick(n) {
    if (!n || !window.AssimilisHolo) return false;
    const id = String(n.id || '');
    if (id.startsWith('agent:')) { openAgent(id.slice(6)); return true; }
    if (id.startsWith('vault:')) { openVault(id.slice(6)); return true; }
    if (id.startsWith('skill:')) { openSkill(id.slice(6)); return true; }
    return false;
  }

  // ---- right-click menu ----
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  async function models() {
    if (st.models) return st.models;
    try {
      const d = await getJSON('api/models');
      st.models = (d.groups || []).map((g) => ({ provider: g.provider, id: g.provider_id, models: (g.models || []).map((m) => ({ id: m.id, label: m.label || m.id })) }));
    } catch (_) { st.models = []; }
    return st.models;
  }
  function place(el, x, y) {
    el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, x)) + 'px';
    el.style.top = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, y)) + 'px';
  }
  async function setModel(agent, model, provider) {
    try {
      const d = await postJSON('api/agents/models', { agent, model, provider });
      st.agentModels = d.agents || {};
      redraw();
      activity(agentById(agent).label + ' now uses ' + (model || 'the Assimilis chat model'));
    } catch (e) { activity('Could not set the model: ' + e.message); }
  }
  async function agentMenu(a, x, y) {
    if (a.tool) {          // a tool has no model of its own to choose
      menuEl.innerHTML = `<div class="cmd-menu-head">${esc(a.label)}<small>${esc(a.info)}</small></div>
        <button type="button" data-act="open">Open</button>`;
      place(menuEl, x, y);
      menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openAgent(a.id); };
      return;
    }
    menuEl.innerHTML = `<div class="cmd-menu-head">${esc(a.label)}<small>${esc(a.info)}</small></div>
      <button type="button" data-act="open">Open dashboard</button>
      <div class="cmd-menu-sec">Model · <b>${esc(modelLabel(a.id))}</b></div>
      <input type="search" class="cmd-menu-search" placeholder="Search models (API or local)…" aria-label="Search models">
      <div class="cmd-menu-models" role="listbox" aria-label="Models"><div class="cmd-menu-note">Loading models…</div></div>`;
    place(menuEl, x, y);
    menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); openAgent(a.id); };
    const list = menuEl.querySelector('.cmd-menu-models');
    const search = menuEl.querySelector('.cmd-menu-search');
    const groups = await models();
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const cur = (st.agentModels[a.id] || {}).model || '';
      const rows = [`<button type="button" role="option" data-m="" class="${cur ? '' : 'on'}">Same as Assimilis chat</button>`];
      groups.forEach((g) => {
        const ms = g.models.filter((m) => !q || m.label.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || g.provider.toLowerCase().includes(q));
        if (!ms.length) return;
        rows.push(`<div class="cmd-menu-group">${esc(g.provider)}</div>`);
        ms.slice(0, 40).forEach((m) => rows.push(`<button type="button" role="option" data-m="${esc(m.id)}" data-p="${esc(g.id)}" class="${m.id === cur ? 'on' : ''}">${esc(m.label)}</button>`));
      });
      list.innerHTML = rows.length > 1 || !q ? rows.join('') : '<div class="cmd-menu-note">No model matches.</div>';
      list.querySelectorAll('button').forEach((b) => { b.onclick = () => { closeMenu(); setModel(a.id, b.dataset.m || '', b.dataset.p || ''); }; });
    };
    search.oninput = draw;
    draw();
    search.focus();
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
      menuEl.innerHTML = '<div class="cmd-menu-head">The Core<small>Right-click an agent to choose its model.</small></div>'
        + FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${filterNow() === k ? 'on' : ''}">Show: ${l}</button>`).join('');
      menuEl.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { closeMenu(); setFilter(b.dataset.f); }; });
    } else {
      menuEl.innerHTML = `<div class="cmd-menu-head">${esc(n.label)}<small>${esc(n.info || n.sub || '')}</small></div>
        <button type="button" data-act="open">Open</button><button type="button" data-act="screen">Show on screen</button>`;
      menuEl.querySelector('[data-act="open"]').onclick = () => { closeMenu(); if (!pick(n) && window.AssimilisWorld.coreCard) window.AssimilisWorld.coreCard(n.id); };
      menuEl.querySelector('[data-act="screen"]').onclick = () => { closeMenu();
        window.AssimilisHolo.summon({ media: 'text', title: n.label, body: `# ${n.label}\n${n.info || ''}\n\n${n.sub ? '- ' + n.sub : ''}` }); };
    }
    place(menuEl, x, y);
  }

  // ---- the filter, in the Core's top bar ----
  function setFilter(f) {
    store(FILTER_KEY, f);
    document.querySelectorAll('.cmd-filter button').forEach((b) => { const on = b.dataset.f === f; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    redraw();
  }
  function mountFilter() {
    const top = document.querySelector('#awCore .core-top');
    if (!top || top.querySelector('.cmd-filter')) return !!top;
    const g = document.createElement('span');
    g.className = 'cmd-filter';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', 'Show in the Core');
    g.innerHTML = FILTERS.map(([k, l]) => `<button type="button" class="core-pill" data-f="${k}" aria-pressed="false">${l}</button>`).join('');
    const themes = top.querySelector('.core-themes');
    top.insertBefore(g, themes || null);
    g.querySelectorAll('button').forEach((b) => { b.onclick = () => setFilter(b.dataset.f); });
    setFilter(filterNow());
    return true;
  }

  // A short line in the Core's speech strip (what the AI just put on screen, model changes).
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
  window.AssimilisCommand = { agentNodes, skillNodes, memoryFileNodes, filterGraph, pick, onContext, openAgent, setFilter, activity, refresh, AGENTS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
