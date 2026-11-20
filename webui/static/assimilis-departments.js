/* Assimilis Business OS — Fast Department Dashboards + Visual Output Canvas Switcher
 *
 * Hierarchy:
 *   Business / Workspace (biz-*)
 *    └── Built-In Departments (dept-*) [Dashboard GUI with inline tool tabs, zero canvas overhead]
 *         ├── Department Manager Agent (own session + 4-tier memory + 3-level model cascade)
 *         ├── Worker Agents (native engines + Hermes backbone + Boot Swarm)
 *         ├── Consolidated Tools (rendered as fast dashboard tabs, or sent to Visual Output Canvas)
 *         └── Hardcoded 0-Token Cross-Department Handoffs
 */
(function () {
  'use strict';

  const MODEL_PRESETS = [
    { value: '', label: 'Inherit (Dept / Business Default)' },
    { value: 'assimilis-hermes', label: 'Assimilis Hermes (Default Backbone)' },
    { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast / Low Cost)' },
    { value: 'claude-sonnet-4', label: 'Claude Sonnet 4 (Coding & Reasoning)' },
    { value: 'gpt-4.1', label: 'OpenAI GPT-4.1 (General)' },
    { value: 'ollama/llama3.1:8b', label: 'Local Ollama (llama3.1:8b · Free)' },
  ];

  const ENGINE_OPTIONS = [
    { value: 'hermes', label: 'Hermes / Assimilis' },
    { value: 'opencode', label: 'OpenCode (IT / Coding)' },
    { value: 'opendesign', label: 'Open Design (Brand / UI)' },
    { value: 'openhiggsfield', label: 'Open Higgsfield (Image / Video)' },
    { value: 'swarm', label: 'All Agents in One (Swarm)' },
  ];

  const st = {
    open: false,
    catalog: { departments: [], presets: [] },
    businesses: [],
    activeBusinessId: null,
    activeBusiness: null,
    activeDeptId: null,
    activeTab: 'workspace', // 'workspace' | 'tool:<id>' | 'memory' | 'handoffs'
    activeAgentId: null,
    transcripts: {},        // agentId -> [{ role, text, sender, ts, error }]
    memoryCache: {},        // deptId:agentId -> recall payload
    busyAgents: new Set(),
    modal: null,            // 'new-business' | 'spawn-dept' | 'add-worker' | null
    toastMsg: '',
  };

  function apiRoot() {
    const p = window.location.pathname || '';
    if (p.startsWith('/assimilis/')) return window.location.origin + '/assimilis/';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/') + 1);
    return window.location.origin + '/';
  }

  function readCsrf() {
    try {
      if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) return window.__HERMES_CONFIG__.csrfToken;
      const m = document.cookie.match(/(?:^|;\s*)hermes_csrf=([^;]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (_) { return ''; }
  }

  async function api(path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const csrf = readCsrf();
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const url = apiRoot() + String(path || '').replace(/^\/+/, '');
    const res = await fetch(url, {
      method: body !== undefined ? 'POST' : 'GET',
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function jsStr(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  function notify(msg) {
    if (window.AssimilisWorld && typeof window.AssimilisWorld.toast === 'function') {
      window.AssimilisWorld.toast(msg);
      return;
    }
    st.toastMsg = msg;
    setTimeout(() => { if (st.toastMsg === msg) { st.toastMsg = ''; render(); } }, 2800);
    render();
  }

  function currentDept() {
    if (!st.activeBusiness || !st.activeDeptId) return null;
    return (st.activeBusiness.departments || []).find((d) => d.id === st.activeDeptId) || null;
  }

  function currentAgent(dept) {
    if (!dept) return null;
    if (!st.activeAgentId || (dept.manager && dept.manager.id === st.activeAgentId)) return dept.manager;
    return (dept.workers || []).find((w) => w.id === st.activeAgentId) || dept.manager;
  }

  async function refreshAll(bizId) {
    const [cat, list] = await Promise.all([
      st.catalog.departments.length ? Promise.resolve(st.catalog) : api('/api/world/departments', { op: 'catalog' }),
      api('/api/world/departments', { op: 'list_businesses', business_id: bizId || st.activeBusinessId || undefined }),
    ]);
    st.catalog = cat;
    st.businesses = list.businesses || [];
    st.activeBusinessId = list.active_business_id;
    st.activeBusiness = list.active_business;
    if (st.activeDeptId && !currentDept()) {
      st.activeDeptId = null;
      st.activeAgentId = null;
      st.activeTab = 'workspace';
    }
    render();
  }

  async function refreshMemory(dept, agent) {
    if (!st.activeBusiness || !dept) return;
    try {
      const mem = await api('/api/world/departments', {
        op: 'memory_recall',
        business_id: st.activeBusiness.id,
        department_id: dept.id,
        agent_id: agent ? agent.id : dept.manager.id,
        query: '',
      });
      st.memoryCache[`${dept.id}:${agent ? agent.id : dept.manager.id}`] = mem;
      render();
    } catch (_) {}
  }

  function ensureShell() {
    let el = document.getElementById('bizOsShell');
    if (!el) {
      el = document.createElement('section');
      el.id = 'bizOsShell';
      el.className = 'bos-shell hidden';
      el.setAttribute('aria-label', 'Assimilis Business OS');
      document.body.appendChild(el);
    }
    return el;
  }

  function syncTopbarButton() {
    const btn = document.getElementById('businessOsToggleBtn');
    if (btn) {
      btn.classList.toggle('primary', st.open);
      const lbl = btn.querySelector('.lbl');
      if (lbl) lbl.textContent = st.open ? 'Output Canvas' : 'Business OS';
    }
  }

  async function open(deptTemplateOrId) {
    st.open = true;
    ensureShell().classList.remove('hidden');
    syncTopbarButton();
    try {
      await refreshAll();
      if (deptTemplateOrId && st.activeBusiness) {
        const hit = (st.activeBusiness.departments || []).find(
          (d) => d.id === deptTemplateOrId || d.template_id === deptTemplateOrId
        );
        if (hit) {
          st.activeDeptId = hit.id;
          st.activeAgentId = hit.manager ? hit.manager.id : null;
          st.activeTab = 'workspace';
          await refreshMemory(hit, hit.manager);
        }
      }
    } catch (e) {
      notify('Business OS load warning: ' + (e.message || e));
    }
    render();
  }

  function close() {
    st.open = false;
    const el = document.getElementById('bizOsShell');
    if (el) el.classList.add('hidden');
    syncTopbarButton();
  }

  function toggle() {
    if (st.open) close();
    else open();
  }

  async function switchBusiness(bizId) {
    if (!bizId) return;
    const res = await api('/api/world/departments', { op: 'get_business', business_id: bizId, set_active: true });
    st.activeBusinessId = res.business.id;
    st.activeBusiness = res.business;
    st.activeDeptId = null;
    st.activeAgentId = null;
    st.activeTab = 'workspace';
    await refreshAll(res.business.id);
    notify(`Switched to "${res.business.name}"`);
  }

  async function openDepartment(deptId) {
    st.activeDeptId = deptId;
    st.activeTab = 'workspace';
    const d = currentDept();
    st.activeAgentId = d && d.manager ? d.manager.id : null;
    render();
    if (d) await refreshMemory(d, currentAgent(d));
  }

  function backToOverview() {
    st.activeDeptId = null;
    st.activeAgentId = null;
    st.activeTab = 'workspace';
    render();
  }

  function selectTab(tab) {
    st.activeTab = tab;
    const d = currentDept();
    if (tab === 'memory' && d) refreshMemory(d, currentAgent(d));
    render();
  }

  async function selectAgent(agentId) {
    st.activeAgentId = agentId;
    st.activeTab = 'workspace';
    const d = currentDept();
    render();
    if (d) await refreshMemory(d, currentAgent(d));
  }

  async function createBusiness(form) {
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    if (!name) return notify('Enter a business or workspace name');
    const preset = String(fd.get('preset') || 'small_business');
    const description = String(fd.get('description') || '').trim();
    const allowGlobal = fd.get('allow_global_memory') === 'on';
    const res = await api('/api/world/departments', {
      op: 'create_business',
      name,
      preset,
      description,
      allow_global_memory: allowGlobal,
    });
    st.modal = null;
    st.activeBusinessId = res.business.id;
    st.activeBusiness = res.business;
    st.activeDeptId = null;
    await refreshAll(res.business.id);
    notify(`Created "${res.business.name}" with ${res.business.departments.length} departments`);
  }

  async function spawnDepartment(templateId) {
    if (!st.activeBusiness) return;
    const res = await api('/api/world/departments', {
      op: 'spawn_department',
      business_id: st.activeBusiness.id,
      template_id: templateId,
    });
    st.modal = null;
    if (res.business) st.activeBusiness = res.business;
    await refreshAll(st.activeBusiness.id);
    if (res.department) {
      await openDepartment(res.department.id);
      notify(res.already_exists ? `Opened existing ${res.department.name}` : `Spawned ${res.department.name}`);
    }
  }

  async function addWorker(form) {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    if (!name) return notify('Worker name is required');
    const res = await api('/api/world/departments', {
      op: 'add_worker',
      business_id: st.activeBusiness.id,
      department_id: d.id,
      worker: {
        name,
        role: String(fd.get('role') || 'Specialist').trim(),
        engine: String(fd.get('engine') || 'hermes'),
        model_override: String(fd.get('model_override') || '').trim(),
        can_boot_swarm: fd.get('can_boot_swarm') === 'on',
        share_to_dept_memory: fd.get('share_to_dept_memory') !== 'off',
      },
    });
    st.modal = null;
    await refreshAll(st.activeBusiness.id);
    if (res.worker) st.activeAgentId = res.worker.id;
    render();
    notify(`Added worker "${name}"`);
  }

  async function updateAgentSetting(agentId, patch) {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    await api('/api/world/departments', Object.assign({
      op: 'update_worker',
      business_id: st.activeBusiness.id,
      department_id: d.id,
      agent_id: agentId,
    }, patch));
    await refreshAll(st.activeBusiness.id);
    notify('Saved agent settings');
  }

  async function updateDeptModel(model) {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    await api('/api/world/departments', {
      op: 'update_department',
      business_id: st.activeBusiness.id,
      department_id: d.id,
      default_model: model,
    });
    await refreshAll(st.activeBusiness.id);
    notify(`Department default model: ${model || 'Inherit Business/Global'}`);
  }

  async function toggleGlobalMemory(checked) {
    if (!st.activeBusiness) return;
    await api('/api/world/departments', {
      op: 'update_business',
      business_id: st.activeBusiness.id,
      allow_global_memory: Boolean(checked),
    });
    await refreshAll(st.activeBusiness.id);
    notify(checked ? 'Owner Global Memory enabled for this workspace' : 'Strict Business Memory isolation ON');
  }

  async function saveMemory(form) {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    const fd = new FormData(form);
    const scope = String(fd.get('scope') || 'department');
    const text = String(fd.get('text') || '').trim();
    if (!text) return;
    const agent = currentAgent(d);
    try {
      await api('/api/world/departments', {
        op: 'memory_write',
        business_id: st.activeBusiness.id,
        department_id: d.id,
        agent_id: agent ? agent.id : d.manager.id,
        scope,
        text,
        also_share_to_department: scope === 'agent' && Boolean(agent && agent.share_to_dept_memory),
      });
      form.reset();
      await refreshMemory(d, agent);
      await refreshAll(st.activeBusiness.id);
      notify(`Saved to ${scope} memory`);
    } catch (e) {
      notify(e.message || String(e));
    }
  }

  async function runHandoff(toTemplate, kind) {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    const noteEl = document.getElementById('bosHandoffNote');
    const note = noteEl ? noteEl.value.trim() : '';
    const res = await api('/api/world/departments', {
      op: 'handoff',
      business_id: st.activeBusiness.id,
      from_department_id: d.id,
      to_template: toTemplate,
      kind,
      note,
      auto_spawn: true,
    });
    if (noteEl) noteEl.value = '';
    if (res.business) st.activeBusiness = res.business;
    await refreshAll(st.activeBusiness.id);
    notify(`0-token handoff sent: ${d.name} → ${res.handoff.to_name}`);
  }

  function launchTool(toolId) {
    const d = currentDept();
    if (!d) return;
    const tool = (d.tools || []).find((t) => t.id === toolId);
    if (!tool) return;
    if (tool.kind === 'url') {
      selectTab('tool:' + tool.id);
      return;
    }
    if (tool.kind === 'mode' && tool.target === 'canvas') {
      close();
      return;
    }
    if (tool.kind === 'settings' && window.AssimilisWorld && window.AssimilisWorld.openSettings) {
      close();
      window.AssimilisWorld.openSettings();
      return;
    }
    // Canvas-native interactive tools (Graph, Math, Circuit, Quiz, Notes, OpenCode, Open Design, etc.)
    close();
    if (window.AssimilisWorld && typeof window.AssimilisWorld.spawnObject === 'function') {
      if (tool.kind === 'canvas_app') {
        window.AssimilisWorld.spawnObject('app', undefined, undefined, { appId: tool.target, title: tool.label });
      } else {
        window.AssimilisWorld.spawnObject(tool.target, undefined, undefined, { title: tool.label });
      }
    }
  }

  function bootSwarmForAgent(agentId) {
    const d = currentDept();
    if (!d) return;
    const ag = (d.workers || []).find((w) => w.id === agentId) || d.manager;
    window.open('bothq.html', '_blank', 'noopener');
    notify(`Booted Bot HQ Swarm for ${ag ? ag.name : d.name}`);
  }

  function extractSessionAssistant(session) {
    const msgs = session && Array.isArray(session.messages) ? session.messages : [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m && m.role === 'assistant' && typeof m.content === 'string' && m.content.trim()) return m.content.trim();
    }
    return '';
  }

  async function sendChat() {
    const d = currentDept();
    if (!st.activeBusiness || !d) return;
    const agent = currentAgent(d);
    if (!agent || st.busyAgents.has(agent.id)) return;
    const ta = document.getElementById('bosChatInput');
    const text = ta ? ta.value.trim() : '';
    if (!text) return;
    ta.value = '';

    const log = (st.transcripts[agent.id] = st.transcripts[agent.id] || []);
    log.push({ role: 'user', sender: 'You', text, ts: Date.now() });
    const replyRow = { role: 'assistant', sender: agent.name, text: '', streaming: true, ts: Date.now() };
    log.push(replyRow);
    st.busyAgents.add(agent.id);
    render();

    try {
      const brief = await api('/api/world/departments', {
        op: 'manager_brief',
        business_id: st.activeBusiness.id,
        department_id: d.id,
        agent_id: agent.id,
        query: text,
      });
      const resolved = brief.model || {};
      let sid = agent.session_id;
      if (!sid) {
        const sPayload = { source: 'business-os' };
        if (resolved.model && resolved.model !== 'assimilis-hermes') sPayload.model = resolved.model;
        if (resolved.provider && resolved.provider !== 'hermes') sPayload.model_provider = resolved.provider;
        const sRes = await api('/api/session/new', sPayload);
        sid = sRes && sRes.session && sRes.session.session_id;
        if (sid) {
          agent.session_id = sid;
          await api('/api/world/departments', {
            op: 'update_worker',
            business_id: st.activeBusiness.id,
            department_id: d.id,
            agent_id: agent.id,
            session_id: sid,
          }).catch(() => {});
        }
      }
      if (!sid) throw new Error('Could not start agent session');

      const fullMsg = brief.prompt_prefix ? `${brief.prompt_prefix}\n\nUser:\n${text}` : text;
      const startRes = await api('/api/chat/start', { session_id: sid, message: fullMsg, goal_continuation_id: '' });
      const streamId = startRes && startRes.stream_id;
      if (!streamId) throw new Error('No stream_id returned');

      await new Promise((resolve, reject) => {
        let done = false;
        const es = new EventSource(apiRoot() + 'api/chat/stream?stream_id=' + encodeURIComponent(streamId), { withCredentials: true });
        const parse = (ev) => { try { return ev && ev.data ? JSON.parse(ev.data) : null; } catch (_) { return null; } };
        const finish = (err) => {
          if (done) return;
          done = true;
          replyRow.streaming = false;
          try { es.close(); } catch (_) {}
          if (err) reject(err);
          else resolve();
        };
        const onTok = (m) => {
          if (!m) return;
          const p = String(m.text || m.content || m.delta || '');
          if (p) { replyRow.text += p; render(); }
        };
        const onDone = (m) => {
          if (m && typeof m === 'object') {
            const direct = m.answer || m.response || m.content || '';
            if (typeof direct === 'string' && direct.length >= replyRow.text.length) replyRow.text = direct;
            const sessTxt = extractSessionAssistant(m.session);
            if (sessTxt && (!replyRow.text || sessTxt.length >= replyRow.text.length)) replyRow.text = sessTxt;
          }
          finish();
        };
        es.addEventListener('token', (ev) => onTok(parse(ev)));
        es.addEventListener('delta', (ev) => onTok(parse(ev)));
        es.addEventListener('content', (ev) => onTok(parse(ev)));
        es.addEventListener('interim_assistant', (ev) => {
          const m = parse(ev);
          if (m && m.text && !m.already_streamed) { replyRow.text += (replyRow.text ? '\n\n' : '') + m.text; render(); }
        });
        es.addEventListener('done', (ev) => onDone(parse(ev)));
        es.addEventListener('end', (ev) => onDone(parse(ev)));
        es.addEventListener('stream_end', (ev) => onDone(parse(ev)));
        es.addEventListener('cancel', () => finish());
        es.addEventListener('apperror', (ev) => {
          const m = parse(ev);
          finish(new Error((m && (m.message || m.error)) || 'Agent run failed'));
        });
        es.onmessage = (ev) => {
          const m = parse(ev);
          if (!m) return;
          const typ = m.type || m.event || '';
          if (typ === 'token' || typ === 'delta' || typ === 'content') onTok(m);
          else if (typ === 'done' || typ === 'final' || typ === 'complete') onDone(m);
          else if (typ === 'error' || typ === 'apperror') finish(new Error(m.message || m.error || 'Agent run failed'));
        };
        es.onerror = () => {
          if (replyRow.text) finish();
          else finish(new Error('Stream disconnected'));
        };
      });
      replyRow.text = replyRow.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || '(Done)';
    } catch (e) {
      replyRow.streaming = false;
      replyRow.error = true;
      replyRow.text = 'Error: ' + (e.message || String(e));
    } finally {
      st.busyAgents.delete(agent.id);
      render();
      const box = document.getElementById('bosChatLog');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  // -------------------------------------------------------------------------
  // Phase 2A: Multi-Input Department Chat Portals & Batch Broadcast on Canvas
  // -------------------------------------------------------------------------
  function findDeptChatOnCanvas(deptId) {
    if (!window.AssimilisWorld || !window.AssimilisWorld.getStateSnapshot) return null;
    const snap = window.AssimilisWorld.getStateSnapshot();
    return (snap.objects || []).find((o) => o && o.type === 'ai' && o.departmentId === deptId) || null;
  }

  function spawnDepartmentChatOnCanvas(deptId, opts) {
    const biz = st.activeBusiness;
    if (!biz || !window.AssimilisWorld || typeof window.AssimilisWorld.spawnObject !== 'function') return null;
    const dept = (biz.departments || []).find((d) => d.id === deptId || d.template_id === deptId);
    if (!dept) return null;
    const mgr = dept.manager || {};
    let existing = findDeptChatOnCanvas(dept.id);
    if (!existing) {
      const x = opts && typeof opts.x === 'number' ? opts.x : undefined;
      const y = opts && typeof opts.y === 'number' ? opts.y : undefined;
      existing = window.AssimilisWorld.spawnObject('ai', x, y, {
        title: `${dept.icon || '🏢'} ${dept.name}`,
        rolePrompt: mgr.instructions || dept.description || '',
        sessionId: mgr.session_id || '',
        businessId: biz.id,
        departmentId: dept.id,
        departmentTemplate: dept.template_id,
        agentId: mgr.id || '',
        w: (opts && opts.w) || 440,
        h: (opts && opts.h) || 460,
      });
    }
    if (!opts || opts.switchToCanvas !== false) {
      close();
      if (window.AssimilisWorld.fitWorld) window.AssimilisWorld.fitWorld();
      notify(`Opened ${dept.name} chat portal on Canvas`);
    }
    return existing;
  }

  function spawnAllDepartmentChatsOnCanvas(deptIds) {
    const biz = st.activeBusiness;
    if (!biz || !window.AssimilisWorld) return [];
    const depts = (Array.isArray(deptIds) && deptIds.length)
      ? (biz.departments || []).filter((d) => deptIds.includes(d.id) || deptIds.includes(d.template_id))
      : (biz.departments || []);
    if (!depts.length) return [];
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(depts.length))));
    const cellW = 470, cellH = 490;
    const startX = 100, startY = 120;
    const rows = Math.ceil(depts.length / cols);
    const frameW = cols * cellW + 60;
    const frameH = rows * cellH + 90;
    window.AssimilisWorld.spawnObject('frame', startX - 30, startY - 56, {
      title: `💬 ${biz.name} · Multi-Department Command Wall (${depts.length} Chats)`,
      w: frameW,
      h: frameH,
    });
    const spawned = depts.map((d, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return spawnDepartmentChatOnCanvas(d.id, {
        x: startX + col * cellW,
        y: startY + row * cellH,
        w: 440,
        h: 460,
        switchToCanvas: false,
      });
    }).filter(Boolean);
    close();
    if (window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld(true);
    if (window.AssimilisWorld.fitWorld) window.AssimilisWorld.fitWorld();
    notify(`Command Wall ready: ${spawned.length} Department Chats side-by-side`);
    return spawned;
  }

  async function batchBroadcastToDepartments(message, deptIds, opts) {
    const text = String(message || '').trim();
    const biz = st.activeBusiness;
    if (!text || !biz) return { sent: 0, portals: [] };
    const depts = (Array.isArray(deptIds) && deptIds.length)
      ? (biz.departments || []).filter((d) => deptIds.includes(d.id) || deptIds.includes(d.template_id))
      : (biz.departments || []);
    if (!depts.length) return { sent: 0, portals: [] };

    // Fetch all scoped manager briefs in one single fast backend call
    await api('/api/world/departments', {
      op: 'batch_brief',
      business_id: biz.id,
      department_ids: depts.map((d) => d.id),
      query: text,
    }).catch(() => {});

    const portals = spawnAllDepartmentChatsOnCanvas(depts.map((d) => d.id));
    st.modal = null;
    if (!opts || opts.dispatch !== false) {
      portals.forEach((p) => {
        if (window.AssimilisWorld && typeof window.AssimilisWorld.sendAi === 'function') {
          window.AssimilisWorld.sendAi(p.id, text);
        }
      });
    }
    notify(`Broadcast sent to ${portals.length} departments in parallel`);
    return { sent: portals.length, portals: portals.map((p) => p.id) };
  }

  async function submitBroadcastForm(form) {
    const fd = new FormData(form);
    const msg = String(fd.get('message') || '').trim();
    const ids = fd.getAll('dept_id').map(String).filter(Boolean);
    if (!msg) return notify('Enter a broadcast directive');
    if (!ids.length) return notify('Select at least one department');
    await batchBroadcastToDepartments(msg, ids);
  }

  // -------------------------------------------------------------------------
  // Phase 2B: Batch Output Gallery (up to 100+ items) & Live System Map
  // -------------------------------------------------------------------------
  function sendBatchOutputsToCanvas(items, title) {
    if (!window.AssimilisWorld || typeof window.AssimilisWorld.spawnObject !== 'function') return null;
    const list = Array.isArray(items) && items.length ? items : [];
    if (!list.length) {
      notify('No output items to place on Canvas');
      return null;
    }
    const count = list.length;
    const cols = Math.min(10, Math.max(2, Math.ceil(Math.sqrt(count))));
    const compact = count > 16;
    const cardW = compact ? 240 : 340;
    const cardH = compact ? 220 : 300;
    const gap = compact ? 20 : 28;
    const startX = 120, startY = 140;
    const rows = Math.ceil(count / cols);
    const frame = window.AssimilisWorld.spawnObject('frame', startX - 32, startY - 56, {
      title: `🖼️ ${title || 'Batch Output Gallery'} (${count} item${count === 1 ? '' : 's'})`,
      w: cols * (cardW + gap) + 44,
      h: rows * (cardH + gap) + 76,
    });
    const spawnedIds = [];
    list.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gap);
      const y = startY + row * (cardH + gap);
      const kind = (item && item.type) || 'image';
      const extra = Object.assign({
        title: (item && item.title) || `Output #${idx + 1}`,
        w: cardW,
        h: cardH,
      }, item || {});
      delete extra.type;
      const o = window.AssimilisWorld.spawnObject(kind, x, y, extra);
      if (o && o.id) spawnedIds.push(o.id);
    });
    close();
    if (window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld(true);
    if (window.AssimilisWorld.fitWorld) window.AssimilisWorld.fitWorld();
    notify(`Placed ${spawnedIds.length} outputs in "${frame.title}" on Visual Canvas`);
    return { frameId: frame.id, itemIds: spawnedIds, count: spawnedIds.length };
  }

  function renderLiveSystemMapOnCanvas() {
    const biz = st.activeBusiness;
    if (!biz || !window.AssimilisWorld) return null;
    const depts = biz.departments || [];
    const W = window.AssimilisWorld;
    const cx = 820, cy = 540;
    const core = W.spawnObject('ai', cx - 220, cy - 160, {
      title: `◉ ${biz.name} · Assimilis Core (Executive Hub)`,
      rolePrompt: `Executive orchestrator for ${biz.name} across ${depts.length} departments.`,
      businessId: biz.id,
      w: 440,
      h: 320,
    });
    const sysmap = W.spawnObject('sysmap', cx - 220, cy + 220, {
      title: `🌌 ${biz.name} · 4-Tier Memory Galaxy`,
      w: 440,
      h: 280,
    });
    W.connectObjects(core.id, sysmap.id, 'out', 'in', true);

    const byTpl = {};
    const radiusX = 640, radiusY = 440;
    depts.forEach((d, idx) => {
      const angle = (Math.PI * 2 * idx) / Math.max(1, depts.length) - Math.PI / 2;
      const x = Math.round(cx + Math.cos(angle) * radiusX - 190);
      const y = Math.round(cy + Math.sin(angle) * radiusY - 140);
      const badges = (d.metrics && d.metrics.badges) || [];
      const workers = [d.manager, ...(d.workers || [])].filter(Boolean);
      const html = `<p><strong>${esc(d.description || '')}</strong></p>` +
        `<p><strong>KPIs (0 tokens):</strong> ${esc(badges.join(' · ') || 'Ready')}</p>` +
        `<p><strong>Agents (${workers.length}):</strong> ${esc(workers.map((w) => `${w.name} [${w.engine}]`).join(', '))}</p>` +
        `<p><strong>Tools:</strong> ${esc((d.tools || []).map((t) => t.label).join(', '))}</p>`;
      const node = W.spawnObject('note', x, y, {
        title: `${d.icon || '🏢'} ${d.name}`,
        pageTitle: d.name,
        content: html,
        departmentId: d.id,
        businessId: biz.id,
        w: 380,
        h: 260,
      });
      byTpl[d.template_id] = node;
      W.connectObjects(core.id, node.id, 'out', 'in', true);
    });

    // Wire hardcoded cross-department handoff routes visually
    let handoffWires = 0;
    depts.forEach((d) => {
      const fromNode = byTpl[d.template_id];
      if (!fromNode) return;
      (d.handoff_routes || []).forEach((r) => {
        const toNode = byTpl[r.to];
        if (toNode && toNode.id !== fromNode.id) {
          if (W.connectObjects(fromNode.id, toNode.id, 'out', 'in', false)) handoffWires++;
        }
      });
    });

    close();
    if (W.saveWorld) W.saveWorld(true);
    if (W.fitWorld) W.fitWorld();
    notify(`Rendered Live System Map: ${depts.length} departments + Memory Galaxy + ${handoffWires} handoff routes`);
    return { coreId: core.id, sysmapId: sysmap.id, departmentNodes: Object.keys(byTpl).length, handoffWires };
  }

  // -------------------------------------------------------------------------
  // Phase 2C: Multi-User & Multi-Assimilis Collaboration
  // -------------------------------------------------------------------------
  async function loadCollabState() {
    if (!st.activeBusiness) return;
    try {
      st.collab = await api('/api/world/departments', { op: 'collab_list', business_id: st.activeBusiness.id });
    } catch (_) {
      st.collab = { invites: [], collaborators: [], presence: [] };
    }
    render();
  }

  async function openCollabModal() {
    st.modal = 'collab';
    render();
    await loadCollabState();
  }

  async function createCollabInvite(form) {
    if (!st.activeBusiness) return;
    const fd = new FormData(form);
    const label = String(fd.get('label') || '').trim() || 'Collaborator';
    const role = String(fd.get('role') || 'editor');
    const depts = fd.getAll('allowed_dept').map(String).filter(Boolean);
    const res = await api('/api/world/departments', {
      op: 'collab_invite',
      business_id: st.activeBusiness.id,
      label,
      role,
      allowed_departments: depts.length ? depts : ['*'],
    });
    st.lastInviteCode = res.invite && res.invite.code;
    await loadCollabState();
    notify(`Invite code created for ${label}`);
  }

  async function joinCollabCode(form) {
    const fd = new FormData(form);
    const code = String(fd.get('code') || '').trim();
    const actor_name = String(fd.get('actor_name') || 'Peer Assimilis').trim();
    const actor_kind = String(fd.get('actor_kind') || 'assimilis_peer');
    if (!code) return notify('Paste an invite code');
    try {
      const res = await api('/api/world/departments', { op: 'collab_join', code, actor_name, actor_kind });
      await loadCollabState();
      await refreshAll(st.activeBusiness && st.activeBusiness.id);
      notify(`Connected "${res.collaborator.name}" (${res.collaborator.role}) to ${res.business_name}`);
    } catch (e) {
      notify(e.message || String(e));
    }
  }

  async function revokeCollab(id) {
    if (!st.activeBusiness || !id) return;
    await api('/api/world/departments', { op: 'collab_revoke', business_id: st.activeBusiness.id, id });
    await loadCollabState();
    notify('Access revoked');
  }

  async function sendPresenceHeartbeat(status) {
    if (!st.activeBusiness) return;
    try {
      await api('/api/world/departments', {
        op: 'collab_presence',
        business_id: st.activeBusiness.id,
        actor_id: 'owner-browser',
        actor_name: 'Owner',
        actor_kind: 'human',
        department_id: st.activeDeptId || '',
        view: st.open ? 'dashboard' : 'canvas',
        status: status || 'active',
      });
    } catch (_) {}
  }

  function renderModal() {
    if (!st.modal) return '';
    if (st.modal === 'new-business') {
      const presets = st.catalog.presets || [];
      return `<div class="bos-modal-backdrop" onclick="if(event.target===this)AssimilisBusinessOS.closeModal()">
        <form class="bos-modal" onsubmit="event.preventDefault();AssimilisBusinessOS.createBusiness(this)">
          <h3>+ Add Business or Personal Workspace</h3>
          <div style="display:flex;flex-direction:column;gap:10px;margin:12px 0">
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Name
              <input class="bos-input" name="name" required placeholder="e.g. CyberRock Enterprises or Personal & UWI">
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Description
              <input class="bos-input" name="description" placeholder="What this business or workspace runs">
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Starter Departments Preset
              <select class="bos-select" name="preset">
                ${presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} — ${esc(p.description)}</option>`).join('')}
              </select>
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px">
              <input type="checkbox" name="allow_global_memory"> Allow reading Owner Global Memory (off by default to isolate businesses)
            </label>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.closeModal()">Cancel</button>
            <button type="submit" class="bos-btn primary">Create Workspace</button>
          </div>
        </form>
      </div>`;
    }
    if (st.modal === 'spawn-dept') {
      const existing = new Set(((st.activeBusiness && st.activeBusiness.departments) || []).map((d) => d.template_id));
      return `<div class="bos-modal-backdrop" onclick="if(event.target===this)AssimilisBusinessOS.closeModal()">
        <div class="bos-modal">
          <h3>+ Spawn Built-In Department</h3>
          <p style="margin:0;font-size:12.5px;opacity:.78">Each built-in department comes with a Department Manager, specialist workers, consolidated tools, 4-tier scoped memory, and 0-token cross-department handoffs.</p>
          <div class="bos-catalog-grid">
            ${(st.catalog.departments || []).map((t) => `
              <button type="button" class="bos-catalog-item${existing.has(t.template_id) ? ' exists' : ''}" onclick="AssimilisBusinessOS.spawnDepartment('${jsStr(t.template_id)}')">
                <div style="font-size:18px;margin-bottom:4px">${esc(t.icon)} <strong>${esc(t.name)}</strong></div>
                <div style="font-size:11.5px;opacity:.78;line-height:1.4">${esc(t.description)}</div>
                <div style="margin-top:6px;font-size:11px;color:#9ae6c5">${existing.has(t.template_id) ? 'Already active · Click to open' : '+ Spawn Department'}</div>
              </button>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:flex-end">
            <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.closeModal()">Close</button>
          </div>
        </div>
      </div>`;
    }
    if (st.modal === 'add-worker') {
      return `<div class="bos-modal-backdrop" onclick="if(event.target===this)AssimilisBusinessOS.closeModal()">
        <form class="bos-modal" onsubmit="event.preventDefault();AssimilisBusinessOS.addWorker(this)">
          <h3>+ Add Worker Agent to Department</h3>
          <div style="display:flex;flex-direction:column;gap:10px;margin:12px 0">
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Worker Name
              <input class="bos-input" name="name" required placeholder="e.g. UWI Calculus Tutor or WhatsApp Specialist">
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Role
              <input class="bos-input" name="role" placeholder="Focused responsibility">
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Native Engine
              <select class="bos-select" name="engine">
                ${ENGINE_OPTIONS.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">Model Override (optional)
              <select class="bos-select" name="model_override">
                ${MODEL_PRESETS.map((m) => `<option value="${esc(m.value)}">${esc(m.label)}</option>`).join('')}
              </select>
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px">
              <input type="checkbox" name="can_boot_swarm" checked> Allow this worker to Boot Swarm (All Agents in One)
            </label>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px">
            <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.closeModal()">Cancel</button>
            <button type="submit" class="bos-btn primary">Add Worker</button>
          </div>
        </form>
      </div>`;
    }
    if (st.modal === 'broadcast') {
      const depts = (st.activeBusiness && st.activeBusiness.departments) || [];
      return `<div class="bos-modal-backdrop" onclick="if(event.target===this)AssimilisBusinessOS.closeModal()">
        <form class="bos-modal" onsubmit="event.preventDefault();AssimilisBusinessOS.submitBroadcastForm(this)">
          <h3>⚡ Multi-Department Batch Input (Broadcast to Canvas Command Wall)</h3>
          <p style="margin:0 0 10px;font-size:12.5px;opacity:.78">Send one executive brief to multiple departments at once. Each department opens side-by-side on the Canvas using its own session, 4-tier memory, and model.</p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
            ${depts.map((d) => `<label class="bos-btn subtle"><input type="checkbox" name="dept_id" value="${esc(d.id)}" checked> ${esc(d.icon)} ${esc(d.name)}</label>`).join('')}
          </div>
          <textarea class="bos-input" name="message" rows="4" required style="width:100%;box-sizing:border-box" placeholder="e.g. Launch our Q4 promo: Finance verify top-3 stock items, Media draft 5 posters, Sales prepare WhatsApp campaign, Projects open delivery sprint."></textarea>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
            <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.closeModal()">Cancel</button>
            <button type="submit" class="bos-btn primary">⚡ Broadcast to Selected Departments</button>
          </div>
        </form>
      </div>`;
    }
    if (st.modal === 'collab') {
      const c = st.collab || { invites: [], collaborators: [], presence: [] };
      const depts = (st.activeBusiness && st.activeBusiness.departments) || [];
      return `<div class="bos-modal-backdrop" onclick="if(event.target===this)AssimilisBusinessOS.closeModal()">
        <div class="bos-modal">
          <h3>🤝 Multi-User & Multi-Assimilis Collaboration</h3>
          <p style="margin:0 0 12px;font-size:12.5px;opacity:.78">Invite teammates or connect peer Assimilis instances to co-write notes, annotate canvas outputs, and collaborate across scoped departments.</p>
          <form style="display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:10px;background:rgba(255,255,255,.04);margin-bottom:12px" onsubmit="event.preventDefault();AssimilisBusinessOS.createCollabInvite(this)">
            <strong style="font-size:13px">Create Scoped Invite / Peer Assimilis Code</strong>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input class="bos-input" name="label" style="flex:1" placeholder="e.g. Darnell's Assimilis or Design Teammate" required>
              <select class="bos-select" name="role">
                <option value="peer_assimilis">Peer Assimilis Instance</option>
                <option value="editor">Teammate (Editor)</option>
                <option value="viewer">Guest (Viewer)</option>
              </select>
              <button type="submit" class="bos-btn primary">Generate Code</button>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px">
              <span style="opacity:.7">Scope (leave unchecked = all departments):</span>
              ${depts.map((d) => `<label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" name="allowed_dept" value="${esc(d.id)}">${esc(d.short)}</label>`).join('')}
            </div>
            ${st.lastInviteCode ? `<div class="bos-pill">Latest Invite Code: <code>${esc(st.lastInviteCode)}</code></div>` : ''}
          </form>

          <form style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px" onsubmit="event.preventDefault();AssimilisBusinessOS.joinCollabCode(this)">
            <input class="bos-input" name="code" style="flex:1" placeholder="Connect a Peer Assimilis / Teammate with invite code…">
            <input class="bos-input" name="actor_name" placeholder="Name (e.g. Peer Assimilis)">
            <select class="bos-select" name="actor_kind">
              <option value="assimilis_peer">Peer Assimilis</option>
              <option value="human">Human</option>
            </select>
            <button type="submit" class="bos-btn">Connect</button>
          </form>

          <div class="bos-section-title"><span>Connected Collaborators & Peer Assimilis (${(c.collaborators || []).length})</span></div>
          ${(c.collaborators || []).map((p) => `<div class="bos-handoff-item">
            <span>${p.kind === 'assimilis_peer' ? '🤖' : '👤'} <strong>${esc(p.name)}</strong> · ${esc(p.role)} · scope: ${esc((p.allowed_departments || ['*']).join(', '))}</span>
            <button type="button" class="bos-btn subtle danger" onclick="AssimilisBusinessOS.revokeCollab('${jsStr(p.id)}')">Revoke</button>
          </div>`).join('') || '<div style="font-size:12px;opacity:.65">No external collaborators connected yet.</div>'}

          <div class="bos-section-title" style="margin-top:10px"><span>Active Invites (${(c.invites || []).length})</span></div>
          ${(c.invites || []).map((i) => `<div class="bos-handoff-item">
            <span>🔑 <strong>${esc(i.label)}</strong> (<code>${esc(i.code)}</code> · ${esc(i.role)})</span>
            <button type="button" class="bos-btn subtle danger" onclick="AssimilisBusinessOS.revokeCollab('${jsStr(i.id)}')">Revoke</button>
          </div>`).join('') || '<div style="font-size:12px;opacity:.65">No active invite codes.</div>'}

          <div style="display:flex;justify-content:flex-end;margin-top:12px">
            <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.closeModal()">Close</button>
          </div>
        </div>
      </div>`;
    }
    return '';
  }

  function renderOverview(biz) {
    const depts = biz.departments || [];
    const totalWorkers = depts.reduce((acc, d) => acc + 1 + (d.workers || []).length, 0);
    const handoffs = (biz.handoff_log || []).slice(-6).reverse();
    return `
      <div class="bos-hero">
        <div>
          <h2>${esc(biz.name)}</h2>
          <p>${esc(biz.description || 'Fast Department Dashboards (0-token plumbing) + Spatial Canvas for Multi-Chat Command Wall, Batch Outputs & Collaboration.')}</p>
        </div>
        <div class="bos-hero-meta">
          <span class="bos-pill">🏢 ${depts.length} Departments</span>
          <span class="bos-pill muted">🤖 ${totalWorkers} Agents</span>
          ${biz.collaborator_count ? `<span class="bos-pill">🤝 ${biz.collaborator_count} Connected</span>` : ''}
          <label class="bos-btn subtle" title="Isolate this business from Owner Global Memory">
            <input type="checkbox" ${biz.allow_global_memory ? 'checked' : ''} onchange="AssimilisBusinessOS.toggleGlobalMemory(this.checked)">
            Global Memory
          </label>
          <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.spawnAllDepartmentChatsOnCanvas()" title="Open all department chats side-by-side on the Canvas">💬 Command Wall</button>
          <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.openModal('broadcast')" title="Send one directive to multiple departments in parallel">⚡ Broadcast</button>
          <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.renderLiveSystemMapOnCanvas()" title="Visualize the whole Business, Departments, Handoffs & Memory Galaxy on Canvas">🗺️ System Map</button>
          <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.openCollabModal()" title="Invite teammates or connect Peer Assimilis instances">🤝 Collaborate</button>
          <button type="button" class="bos-btn primary" onclick="AssimilisBusinessOS.openModal('spawn-dept')">+ Spawn Department</button>
        </div>
      </div>

      <div class="bos-dept-grid">
        ${depts.map((d) => {
          const badges = (d.metrics && d.metrics.badges) || [];
          const agents = [d.manager, ...(d.workers || [])].filter(Boolean);
          return `<div class="bos-dept-card" data-dept-template="${esc(d.template_id)}" style="--dept-color:${esc(d.color || '#3d8c6e')}" onclick="AssimilisBusinessOS.openDepartment('${jsStr(d.id)}')">
            <div class="bos-dept-head">
              <div class="bos-dept-title">
                <span class="bos-dept-ico">${esc(d.icon || '🏢')}</span>
                <div>
                  <div>${esc(d.name)}</div>
                  <div style="font-size:11px;font-weight:500;opacity:.68">${esc((d.manager && d.manager.name) || 'Manager')} · ${agents.length} agent${agents.length === 1 ? '' : 's'}</div>
                </div>
              </div>
              <span class="bos-pill muted">${esc(d.default_model || 'Auto Model')}</span>
            </div>
            <p class="bos-dept-desc">${esc(d.description || '')}</p>
            <div class="bos-kpi-row">
              ${badges.map((b) => `<span class="bos-pill">${esc(b)}</span>`).join('')}
            </div>
            <div class="bos-worker-chips">
              ${(d.tools || []).slice(0, 5).map((t) => `<span class="bos-pill muted">${esc(t.label)}</span>`).join('')}
            </div>
            <div class="bos-dept-foot">
              <span>Dept memory: ${(d.memory_counts && d.memory_counts.department) || 0} facts</span>
              <span style="display:inline-flex;gap:8px;align-items:center">
                <button type="button" class="bos-btn subtle" onclick="event.stopPropagation();AssimilisBusinessOS.spawnDepartmentChatOnCanvas('${jsStr(d.id)}')" title="Open this department's chat on the Canvas">💬 Canvas Chat</button>
                <span>Dashboard →</span>
              </span>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class="bos-handoff-strip">
        <h4>Live 0-Token Cross-Department Handoffs</h4>
        ${handoffs.length
          ? `<div class="bos-handoff-list">${handoffs.map((h) => `
              <div class="bos-handoff-item">
                <span>⚡ <strong>${esc(h.from_name)}</strong> → <strong>${esc(h.to_name)}</strong> · ${esc(h.summary)}</span>
                <span class="bos-pill">0 tokens</span>
              </div>`).join('')}</div>`
          : `<div style="font-size:12.5px;opacity:.7">No handoffs logged yet. Open any department and trigger a hardcoded cross-department route (e.g. Research → HES XP, Sales → Finance Stock, HR → Finance Payroll).</div>`}
      </div>
    `;
  }

  function renderDepartmentWorkspace(biz, d) {
    const agent = currentAgent(d) || d.manager;
    const allAgents = [d.manager, ...(d.workers || [])].filter(Boolean);
    const log = (agent && st.transcripts[agent.id]) || [];
    const mem = (agent && st.memoryCache[`${d.id}:${agent.id}`]) || { agent_private: [], department_shared: [], business_shared: [], owner_global: [] };
    const urlTools = (d.tools || []).filter((t) => t.kind === 'url');
    const activeTool = st.activeTab.startsWith('tool:') ? (d.tools || []).find((t) => 'tool:' + t.id === st.activeTab) : null;

    let mainContent = '';
    if (activeTool && activeTool.kind === 'url') {
      mainContent = `<div class="bos-panel" style="height:calc(100vh - 180px)">
        <div class="bos-panel-head">
          <strong>${esc(activeTool.label)}</strong>
          <div style="display:flex;gap:8px">
            <a class="bos-btn subtle" href="${esc(activeTool.target)}" target="_blank" rel="noopener">Open Full Window ↗</a>
            <button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.selectTab('workspace')">← Back to Manager & Workers</button>
          </div>
        </div>
        <iframe src="${esc(activeTool.target)}" style="flex:1;border:0;width:100%;background:#121820" title="${esc(activeTool.label)}"></iframe>
      </div>`;
    } else {
      mainContent = `<div class="bos-ws">
        <!-- Left: Direct Manager / Worker Chat -->
        <div class="bos-panel">
          <div class="bos-panel-head">
            <div>
              <strong>${esc(agent ? agent.name : d.name)}</strong>
              <span class="bos-pill muted" style="margin-left:6px">${esc((agent && agent.engine) || 'hermes')} · ${esc((agent && agent.resolved_model && agent.resolved_model.model) || 'assimilis-hermes')}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${(d.metrics && d.metrics.badges || []).slice(0, 2).map((b) => `<span class="bos-pill">${esc(b)}</span>`).join('')}
            </div>
          </div>
          <div class="bos-chat-log" id="bosChatLog">
            ${log.length
              ? log.map((m) => `<div class="bos-msg ${m.error ? 'error' : m.role}">
                  <div class="bos-msg-meta">${esc(m.sender)}${m.streaming ? ' · streaming…' : ''}</div>
                  <div>${esc(m.text || (m.streaming ? 'Thinking…' : ''))}</div>
                </div>`).join('')
              : `<div style="margin:auto;text-align:center;max-width:420px;opacity:.75;font-size:13px">
                  <div style="font-size:28px;margin-bottom:6px">${esc(d.icon || '🏢')}</div>
                  <strong>${esc(d.name)} — ${esc(agent ? agent.name : 'Manager')}</strong>
                  <p style="margin:6px 0 0">${esc(d.lightweight_chat ? 'Ask any normal question, chat casually, or check your HES stats & quests.' : 'Direct this department in plain English. Your manager already sees all workers, tools, live 0-token KPIs, and scoped memory.')}</p>
                </div>`}
          </div>
          <div class="bos-composer">
            <textarea id="bosChatInput" rows="2" placeholder="Message ${esc(agent ? agent.name : d.name)}… (Enter to send)" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();AssimilisBusinessOS.sendChat();}"></textarea>
            <button type="button" class="bos-btn primary" onclick="AssimilisBusinessOS.sendChat()">Send ↵</button>
          </div>
        </div>

        <!-- Right: Workers, Model Cascade, Tools, 4-Tier Memory & Hardcoded Handoffs -->
        <div class="bos-panel">
          <div class="bos-panel-head">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="bos-btn ${st.activeTab === 'workspace' ? 'primary' : 'subtle'}" onclick="AssimilisBusinessOS.selectTab('workspace')">Workers & Tools</button>
              <button type="button" class="bos-btn ${st.activeTab === 'memory' ? 'primary' : 'subtle'}" onclick="AssimilisBusinessOS.selectTab('memory')">4-Tier Memory</button>
              <button type="button" class="bos-btn ${st.activeTab === 'handoffs' ? 'primary' : 'subtle'}" onclick="AssimilisBusinessOS.selectTab('handoffs')">0-Token Handoffs</button>
            </div>
            <select class="bos-select" title="Department Default Model" onchange="AssimilisBusinessOS.updateDeptModel(this.value)">
              ${MODEL_PRESETS.map((m) => `<option value="${esc(m.value)}"${(d.default_model || '') === m.value ? ' selected' : ''}>Dept: ${esc(m.label)}</option>`).join('')}
            </select>
          </div>
          <div class="bos-panel-body">
            ${st.activeTab === 'memory' ? `
              <div class="bos-section-title"><span>Save Scoped Memory (Credentials Blocked)</span></div>
              <form style="display:flex;flex-direction:column;gap:8px" onsubmit="event.preventDefault();AssimilisBusinessOS.saveMemory(this)">
                <div style="display:flex;gap:6px">
                  <select class="bos-select" name="scope">
                    <option value="department">Department Shared (${esc(d.short)})</option>
                    <option value="agent">Agent Private (${esc(agent ? agent.name : '')})</option>
                    <option value="business">Business Shared (${esc(biz.name)})</option>
                    <option value="global">Owner Global</option>
                  </select>
                  <input class="bos-input" name="text" style="flex:1" required placeholder="Add SOP, formula, course note, or business rule…">
                  <button type="submit" class="bos-btn primary">Save</button>
                </div>
              </form>
              <div class="bos-section-title"><span>1. Agent Private (${(mem.agent_private || []).length})</span></div>
              ${(mem.agent_private || []).map((e) => `<div class="bos-mem-item">${esc(e.text)}</div>`).join('') || '<div style="font-size:12px;opacity:.6">No private entries yet.</div>'}
              <div class="bos-section-title"><span>2. Department Shared (${(mem.department_shared || []).length})</span></div>
              ${(mem.department_shared || []).map((e) => `<div class="bos-mem-item dept"><strong>${esc(e.by || 'dept')}:</strong> ${esc(e.text)}</div>`).join('') || '<div style="font-size:12px;opacity:.6">No shared department entries yet.</div>'}
              <div class="bos-section-title"><span>3. Business Shared (${(mem.business_shared || []).length})</span></div>
              ${(mem.business_shared || []).map((e) => `<div class="bos-mem-item biz">${esc(e.text)}</div>`).join('') || '<div style="font-size:12px;opacity:.6">No business-wide entries yet.</div>'}
              <div class="bos-section-title"><span>4. Owner Global (${biz.allow_global_memory ? (mem.owner_global || []).length : 'Isolated / Off'})</span></div>
              ${biz.allow_global_memory
                ? ((mem.owner_global || []).map((e) => `<div class="bos-mem-item global">${esc(e.text)}</div>`).join('') || '<div style="font-size:12px;opacity:.6">No global entries yet.</div>')
                : '<div style="font-size:12px;opacity:.6">Global Memory is OFF for this business (strict cross-business isolation).</div>'}
            ` : st.activeTab === 'handoffs' ? `
              <div class="bos-section-title"><span>Hardcoded Cross-Department Bridges (0 LLM Tokens)</span></div>
              <input class="bos-input" id="bosHandoffNote" placeholder="Optional distilled note to pass into target department memory…">
              ${(d.handoff_routes || []).length
                ? (d.handoff_routes || []).map((r) => `
                  <div class="bos-agent-card">
                    <div class="bos-agent-row">
                      <div>
                        <strong>→ ${esc(r.to)}</strong>
                        <div style="font-size:12px;opacity:.78">${esc(r.label)}</div>
                      </div>
                      <button type="button" class="bos-btn primary" onclick="AssimilisBusinessOS.runHandoff('${jsStr(r.to)}','${jsStr(r.kind)}')">Run 0-Token Handoff</button>
                    </div>
                  </div>`).join('')
                : '<div style="font-size:12.5px;opacity:.7">No hardcoded routes on this custom department.</div>'}
            ` : `
              <div class="bos-section-title">
                <span>Department Manager & Workers (${allAgents.length})</span>
                <button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.openModal('add-worker')">+ Add Worker</button>
              </div>
              ${allAgents.map((a) => `
                <div class="bos-agent-card${agent && agent.id === a.id ? ' active' : ''}">
                  <div class="bos-agent-row">
                    <div style="cursor:pointer" onclick="AssimilisBusinessOS.selectAgent('${jsStr(a.id)}')">
                      <strong>${a.is_manager ? '👑 ' : '🤖 '}${esc(a.name)}</strong>
                      <span class="bos-pill muted" style="margin-left:5px">${esc(a.engine)}</span>
                      <div style="font-size:11.5px;opacity:.75">${esc(a.role)}</div>
                    </div>
                    <div style="display:flex;gap:5px">
                      <button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.selectAgent('${jsStr(a.id)}')">Chat</button>
                      ${a.can_boot_swarm ? `<button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.bootSwarmForAgent('${jsStr(a.id)}')">⚡ Swarm</button>` : ''}
                    </div>
                  </div>
                  <div class="bos-agent-row" style="font-size:11.5px">
                    <select class="bos-select" aria-label="Model for ${esc(a.name)}" onchange="AssimilisBusinessOS.updateAgentSetting('${jsStr(a.id)}',{model_override:this.value})">
                      ${MODEL_PRESETS.map((m) => `<option value="${esc(m.value)}"${(a.model_override || '') === m.value ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}
                    </select>
                    <label style="display:inline-flex;align-items:center;gap:5px;opacity:.85">
                      <input type="checkbox" ${a.share_to_dept_memory !== false ? 'checked' : ''} onchange="AssimilisBusinessOS.updateAgentSetting('${jsStr(a.id)}',{share_to_dept_memory:this.checked})">
                      Share to Dept Memory
                    </label>
                  </div>
                </div>
              `).join('')}

              <div class="bos-section-title" style="margin-top:8px">
                <span>Consolidated Tools (Zero Duplicates · Inherits Agent Brain)</span>
              </div>
              <div class="bos-tool-grid">
                ${(d.tools || []).map((t) => `
                  <button type="button" class="bos-tool-btn" onclick="AssimilisBusinessOS.launchTool('${jsStr(t.id)}')">
                    <strong>${esc(t.label)}</strong>
                    <span>${esc(t.desc || '')}</span>
                  </button>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      </div>`;
    }

    return `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap">
        <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.backToOverview()">← All Departments</button>
        <span style="font-size:16px;font-weight:700">${esc(d.icon)} ${esc(d.name)}</span>
        <span class="bos-spacer"></span>
        ${urlTools.map((t) => `<button type="button" class="bos-btn ${st.activeTab === 'tool:' + t.id ? 'primary' : 'subtle'}" onclick="AssimilisBusinessOS.selectTab('tool:${jsStr(t.id)}')">${esc(t.label)}</button>`).join('')}
        <button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.spawnDepartmentChatOnCanvas('${jsStr(d.id)}')">💬 Pin Chat on Canvas</button>
        <button type="button" class="bos-btn subtle" onclick="AssimilisBusinessOS.close()">🖼️ Output & System Canvas</button>
      </div>
      ${mainContent}
    `;
  }

  function render() {
    const shell = ensureShell();
    if (!st.open) return;
    const biz = st.activeBusiness;
    const dept = currentDept();
    shell.innerHTML = `
      <div class="bos-bar">
        <strong>🏢 Business OS</strong>
        <select class="bos-biz-select" id="bosBusinessSelect" aria-label="Active Business" onchange="AssimilisBusinessOS.switchBusiness(this.value)">
          ${st.businesses.map((b) => `<option value="${esc(b.id)}"${biz && b.id === biz.id ? ' selected' : ''}>${esc(b.name)} (${b.department_count} depts)</option>`).join('')}
        </select>
        <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.openModal('new-business')">+ Add Business</button>
        ${biz ? `<button type="button" class="bos-btn" onclick="AssimilisBusinessOS.openModal('spawn-dept')">+ Spawn Department</button>` : ''}
        <div class="bos-spacer"></div>
        ${st.toastMsg ? `<span class="bos-pill">${esc(st.toastMsg)}</span>` : ''}
        <button type="button" class="bos-btn" onclick="AssimilisBusinessOS.close()" title="Switch to the Visual Output & System Canvas (multi-chat, 100-image gallery, memory map, collaboration)">🖼️ Visual Output Canvas</button>
      </div>
      <div class="bos-body">
        ${!biz
          ? '<div style="padding:40px;text-align:center;opacity:.75">Loading Business OS…</div>'
          : (dept ? renderDepartmentWorkspace(biz, dept) : renderOverview(biz))}
      </div>
      ${renderModal()}
    `;
  }

  window.AssimilisBusinessOS = {
    open,
    close,
    toggle,
    refreshAll,
    switchBusiness,
    openDepartment,
    backToOverview,
    selectTab,
    selectAgent,
    openModal(m) { st.modal = m; render(); },
    closeModal() { st.modal = null; render(); },
    createBusiness,
    spawnDepartment,
    addWorker,
    updateAgentSetting,
    updateDeptModel,
    toggleGlobalMemory,
    saveMemory,
    runHandoff,
    launchTool,
    bootSwarmForAgent,
    sendChat,
    spawnDepartmentChatOnCanvas,
    spawnAllDepartmentChatsOnCanvas,
    batchBroadcastToDepartments,
    submitBroadcastForm,
    sendBatchOutputsToCanvas,
    renderLiveSystemMapOnCanvas,
    openCollabModal,
    createCollabInvite,
    joinCollabCode,
    revokeCollab,
    sendPresenceHeartbeat,
    getState() { return st; },
  };
})();
