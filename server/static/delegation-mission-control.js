/* Assimilis v4.5 — Mission Control, Advanced Delegation & ICM Workbench controller (/delegation).
 *
 * Owner → Hermes (manager) → workers → ICM stages. Every agent shows once: Hermes as the manager, the delegatable
 * workers (Coder, Companion), then the CLI engines (Codex, Antigravity, Claude Code). Bot HQ and its aliases are not
 * shown: they resolve to Hermes (AGENTS.md rule 5).
 *
 * External connections (MCP servers in Hermes's config + External Objects) come from assimilis-connections.js:
 * each shows with the external icon, its name, an EXT tag and its live state, in the left rail and in the Flow.
 *
 * Live data:
 *   GET /api/agents/delegation/state  → { manager, agents, runs[{id,prompt,status,steps[{agent,status,…}]}], timeline, airlock, engines, … }
 *   SSE /api/agents/delegation/stream → events framed as { seq, type, at, ts, data: {…payload} }
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ── Line icons (one set, 24px grid, 1.6 stroke) ─────────────────────────────────────────────────
  const ICONS = {
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    file: '<path d="M7 3.5h6.5L18.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.5v5h5"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    more: '<circle cx="5.5" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18.5" cy="12" r="1.1"/>',
    relay: '<path d="M13 3.5 5.5 13.5h6l-1 7 7.5-10h-6z"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
    download: '<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M4.5 19.5h15"/>',
    upload: '<path d="M12 15.5v-11m0 0L7.5 9M12 4.5 16.5 9M4.5 19.5h15"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
    flow: '<circle cx="5.5" cy="12" r="2"/><circle cx="18.5" cy="6" r="2"/><circle cx="18.5" cy="18" r="2"/><path d="M7.5 12h3c2 0 2.5-6 6-6M10.5 12c2 0 2.5 6 6 6"/>',
    board: '<rect x="3.5" y="4.5" width="5" height="15" rx="1.5"/><rect x="10" y="4.5" width="5" height="10" rx="1.5"/><rect x="16.5" y="4.5" width="4" height="7" rx="1.5"/>',
    orbit: '<circle cx="12" cy="12" r="2.5"/><ellipse cx="12" cy="12" rx="9" ry="4.5"/><circle cx="19.5" cy="9.5" r="1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    branch: '<circle cx="7" cy="5.5" r="2"/><circle cx="7" cy="18.5" r="2"/><circle cx="17" cy="8" r="2"/><path d="M7 7.5v9M17 10c0 4-10 2.5-10 6.5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    send: '<path d="M12 19V5m0 0-6 6m6-6 6 6"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
    core: '<path d="M12 3.5 19.4 7.75v8.5L12 20.5l-7.4-4.25v-8.5z"/><circle cx="12" cy="12" r="2.5"/>',
    code: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14"/>',
    spark: '<path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5z"/><path d="M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5z"/>',
    terminal: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4"/>',
    rocket: '<path d="M14.5 4.5c3-1 5 1 5 1s2 2 1 5l-6.5 6.5-5-5z"/><path d="m9 11.5-3.5.5-2 2.5 4 1M12.5 15l-.5 3.5-2.5 2-1-4"/><circle cx="15.5" cy="8.5" r="1.3"/>',
    cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/>',
    brain: '<path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V6a2.5 2.5 0 0 0-3-1.5zM15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
    shield: '<path d="M12 3.5 19 6v5.5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    arrow: '<path d="M5 12h14m0 0-5-5m5 5-5 5"/>',
    dot: '<circle cx="12" cy="12" r="3"/>',
  };
  function ic(name) {
    const body = ICONS[name] || ICONS.dot;
    return `<i data-ic="${esc(name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg></i>`;
  }
  function hydrateIcons(root = document) {
    root.querySelectorAll("i[data-ic]:empty").forEach((el) => { el.outerHTML = ic(el.dataset.ic); });
  }
  const AGENT_ICON = { hermes: "core", coder: "code", companion: "spark", codex: "terminal", claude: "terminal", antigravity: "rocket" };
  const agentIcon = (id) => AGENT_ICON[id] || "cpu";

  // Removed squads resolve to Hermes (AGENTS.md rule 5); never show them as a second fleet.
  const HIDDEN_AGENTS = new Set(["bothq", "bot-hq", "all-agents-in-one", "aaio", "team", "swarm", "squad"]);
  const ACTIVE_RUN = new Set(["planning", "running", "synthesizing"]);

  const STATE = {
    connections: [],
    registry: null,
    liveState: null,
    engines: [],
    oauthPool: null,
    models: [],
    routes: null,
    board: null,
    workbenches: [],
    activeWbId: "",
    activeFilePath: "",
    machineFilter: "all",
    inspectAgent: "",
    pinnedSplit: new Set(),
    streamEvents: [],
    busMessages: [],
    airlock: [],
    emergencyLocked: false,
    es: null,
  };

  function csrfHeaders(extra = {}) {
    const tok = (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || "";
    return tok ? { "X-CSRF-Token": tok, ...extra } : { ...extra };
  }

  async function apiGet(url) {
    const r = await fetch(url, { credentials: "same-origin" });
    return r.json();
  }

  async function apiPost(url, body = {}) {
    const r = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: csrfHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  }

  let toastTimer = null;
  function toast(msg, ms = 3600, iconHtml = "") {
    const el = $("mcToast");
    if (!el) return;
    el.textContent = String(msg || "");
    if (iconHtml) el.insertAdjacentHTML("afterbegin", `<span class="mc-toast-ic">${iconHtml}</span>`);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  const fmtTime = (v) => {
    const d = v ? new Date(typeof v === "number" ? v * 1000 : v) : new Date();
    return isNaN(d) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  function activeWorkbench() {
    return STATE.workbenches.find((w) => w.id === STATE.activeWbId) || STATE.workbenches[0] || null;
  }

  // ── Live run helpers ────────────────────────────────────────────────────────────────────────────
  const liveRuns = () => ((STATE.liveState && STATE.liveState.runs) || []);
  const activeRuns = () => liveRuns().filter((r) => ACTIVE_RUN.has(r.status));
  const latestRun = () => liveRuns()[0] || null;
  function stepState(st) {
    const s = String((st && st.status) || "").toLowerCase();
    if (/(error|fail)/.test(s)) return "failed";
    if (/(done|complete|ok|replied)/.test(s)) return "done";
    if (/(think|work|run|plan)/.test(s)) return "active";
    if (/queue/.test(s)) return "queued";
    return s || "";
  }

  // ── Load all data ───────────────────────────────────────────────────────────────────────────────
  async function loadAll() {
    const [reg, live, pool, mods, routes, board, wbs, bus] = await Promise.all([
      apiGet("/api/agents/registry").catch(() => ({})),
      apiGet("/api/agents/delegation/state?limit=25").catch(() => ({})),
      apiGet("/api/oauth/pool").catch(() => ({})),
      apiGet("/api/models/all").catch(() => ({})),
      apiGet("/api/agents/delegation/routes").catch(() => ({})),
      apiGet("/api/agents/delegation/board").catch(() => ({})),
      apiGet("/api/workbenches").catch(() => ({})),
      apiGet("/api/agent-bus/messages?limit=40").catch(() => ({})),
    ]);

    STATE.registry = reg;
    STATE.liveState = live;
    STATE.engines = live.engines || [];
    STATE.oauthPool = pool;
    STATE.models = (mods.models || []).filter((m) => m.ready !== false);
    STATE.routes = routes;
    STATE.board = board;
    STATE.workbenches = wbs.workbenches || [];
    if (!STATE.activeWbId || !STATE.workbenches.some((w) => w.id === STATE.activeWbId)) {
      STATE.activeWbId = wbs.active_id || (STATE.workbenches[0] ? STATE.workbenches[0].id : "");
    }
    STATE.busMessages = bus.messages || [];
    STATE.airlock = live.airlock || [];
    STATE.emergencyLocked = Boolean(live.emergency_stopped);
    if (!STATE.streamEvents.length) seedFromTimeline(live.timeline || []);

    // ?share=<token> opens a shared workbench
    const shareTok = new URLSearchParams(window.location.search).get("share");
    if (shareTok && !STATE._shareOpened) {
      STATE._shareOpened = true;
      const sh = await apiGet(`/api/workbenches/share/${encodeURIComponent(shareTok)}`).catch(() => null);
      if (sh && sh.ok && sh.workbench) {
        STATE.activeWbId = sh.workbench.id;
        toast(`Opened shared workbench: ${sh.workbench.name} (${sh.share.permission}, ${sh.share.mode})`);
      }
    }

    renderHeader();
    renderFleet();
    renderOAuth();
    renderDockOptions();
    renderFlowGraph();
    renderKanbanAndRoutes();
    renderWorkbenchSelectorAndFiles();
    renderHoloOffice();
    renderRightInspector();
  }

  let liveTimer = 0;
  function refreshLiveSoon() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(async () => {
      const live = await apiGet("/api/agents/delegation/state?limit=25").catch(() => null);
      if (!live) return;
      STATE.liveState = live;
      STATE.engines = live.engines || STATE.engines;
      STATE.airlock = live.airlock || [];
      STATE.emergencyLocked = Boolean(live.emergency_stopped);
      renderHeader();
      renderFleet();
      renderFlowGraph();
      renderHoloOffice();
      renderRightInspector();
    }, 350);
  }

  // ── Roster: each agent once ─────────────────────────────────────────────────────────────────────
  function buildFullRoster() {
    const live = STATE.liveState || {};
    const mgrId = live.manager || "hermes";
    const engineIds = new Set((STATE.engines || []).map((e) => e.id).filter((id) => id !== mgrId));
    const regAgents = ((STATE.registry && STATE.registry.agents) || []).filter((a) => !HIDDEN_AGENTS.has(a.id));
    const byId = new Map();
    regAgents.forEach((a) => {
      const role = a.id === mgrId ? "manager" : engineIds.has(a.id) ? "engine" : "worker";
      byId.set(a.id, { ...a, role, standby: false });
    });
    (STATE.engines || []).forEach((e) => {
      const known = byId.get(e.id);
      if (known) {
        if (known.role === "engine") { known.engine_state = e.state; known.standby = e.state !== "ready"; }
        return;
      }
      if (e.id === mgrId) return;
      byId.set(e.id, {
        id: e.id,
        label: e.label,
        accent: e.accent || "#f59e0b",
        category_label: "CLI engine",
        role: "engine",
        standby: e.state !== "ready",
        engine_state: e.state,
        info: e.note || "Sign in to activate",
      });
    });
    const order = { manager: 0, worker: 1, engine: 2 };
    return [...byId.values()].sort((a, b) => order[a.role] - order[b.role]);
  }

  function workingAgents() {
    const set = new Set();
    activeRuns().forEach((r) => {
      if (r.status === "planning" || r.status === "synthesizing") set.add(r.manager || "hermes");
      (r.steps || []).forEach((s) => { if (stepState(s) === "active") set.add(s.agent); });
    });
    return set;
  }

  // ── Header ──────────────────────────────────────────────────────────────────────────────────────
  function renderHeader() {
    const engHost = $("mcEnginePills");
    engHost.innerHTML = (STATE.engines || []).map((e) => {
      const st = e.state || "missing";
      const note = st === "ready" ? "" : st === "sign-in" ? "sign in" : "install";
      return `<button class="mc-eng" data-eng="${esc(e.id)}" data-state="${esc(st)}" title="${esc(e.label)}: ${esc(st)}${e.note ? " · " + esc(e.note) : ""}">
        <span class="mc-dot ${esc(st)}"></span><span>${esc(e.label)}</span>${note ? `<span class="mc-eng-note">${esc(note)}</span>` : ""}
      </button>`;
    }).join("");

    engHost.querySelectorAll(".mc-eng").forEach((b) => {
      b.addEventListener("click", () => {
        const st = b.dataset.state;
        const id = b.dataset.eng;
        if (st === "sign-in") {
          const hint = id === "claude"
            ? "Open a terminal and run `claude` → `/login` (or add Claude OAuth in Settings) to activate Claude Code."
            : id === "codex"
              ? "Sign in with ChatGPT/Codex OAuth in Settings → Providers or run `codex login`."
              : `Sign in to ${id} in Settings → Agent CLIs.`;
          toast(hint, 6500);
        } else if (st === "missing") {
          toast(`${id} CLI is not installed yet — install it in Settings → Agent CLIs.`, 5000);
        } else {
          STATE.inspectAgent = id;
          renderFleet();
          renderRightInspector();
          toast(`${id} is ready and in the delegation loop.`);
        }
      });
    });

    const sel = $("mcWbSelect");
    sel.innerHTML = STATE.workbenches.length
      ? STATE.workbenches.map((w) => `<option value="${esc(w.id)}" ${w.id === STATE.activeWbId ? "selected" : ""}>${esc(w.name)}${w.branch ? ` · ${esc(w.branch)}` : ""}</option>`).join("")
      : `<option value="">No workbench yet</option>`;
    const wb = activeWorkbench();
    const badge = $("mcWbBadge");
    if (wb) {
      badge.textContent = wb.icm_ready ? `ICM · ${(wb.stages || []).length}` : (wb.is_git ? (wb.dirty_count ? `${wb.dirty_count} changed` : "git") : "folder");
      badge.className = "mc-tag " + (wb.icm_ready ? "accent" : "");
    }

    const killBtn = $("mcBtnKill");
    killBtn.classList.toggle("active", STATE.emergencyLocked);
    killBtn.setAttribute("aria-pressed", String(STATE.emergencyLocked));
    killBtn.querySelector(".mc-stop-label").textContent = STATE.emergencyLocked ? "Resume" : "Stop all";
    killBtn.title = STATE.emergencyLocked ? "All agents are frozen. Click to resume." : "Emergency stop: freeze every agent run";

    const stBadge = $("mcRunStatus");
    const n = activeRuns().length || Number((STATE.liveState && STATE.liveState.active_count) || 0);
    if (STATE.emergencyLocked) { stBadge.textContent = "Frozen"; stBadge.className = "mc-status error"; }
    else if (n > 0) { stBadge.textContent = `Working · ${n}`; stBadge.className = "mc-status working"; }
    else { stBadge.textContent = "Idle"; stBadge.className = "mc-status idle"; }
  }

  // ── Left rail: fleet ────────────────────────────────────────────────────────────────────────────
  function renderFleet() {
    const roster = buildFullRoster();
    const working = workingAgents();
    const filtered = roster.filter((a) => {
      if (STATE.machineFilter === "remote") return a.id === "companion";
      if (STATE.machineFilter === "local") return a.id !== "companion";
      return true;
    });
    const readyCnt = roster.filter((a) => !a.standby).length;
    $("mcFleetCount").textContent = `${readyCnt}/${roster.length} ready`;

    const groups = [["manager", "Manager"], ["worker", "Workers"], ["engine", "CLI engines"]];
    $("mcFleetList").innerHTML = groups.map(([role, title]) => {
      const items = filtered.filter((a) => a.role === role);
      if (!items.length) return "";
      return `<div class="mc-group-label">${title}</div>` + items.map((a) => {
        const isWorking = working.has(a.id);
        const isSel = STATE.inspectAgent === a.id;
        const isPinned = STATE.pinnedSplit.has(a.id);
        const dot = a.standby ? (a.engine_state === "missing" ? "missing" : "standby") : isWorking ? "working" : "ready";
        const model = a.model ? String(a.model).replace(/^@[^:]+:/, "").slice(0, 26) : "";
        const sub = a.standby
          ? (a.engine_state === "sign-in" ? "Sign in to activate" : "Not installed")
          : isWorking ? "Working…" : (model || (role === "manager" ? "Plans & checks" : role === "engine" ? "Ready" : (a.category_label || "Ready")));
        return `<div class="mc-agent-card ${a.standby ? "standby" : ""} ${isWorking ? "working" : ""} ${isSel ? "selected" : ""}" data-aid="${esc(a.id)}" role="button" tabindex="0" title="${esc(a.info || a.label)}">
          <span class="mc-avatar" style="--ac:${esc(a.accent || "#8b5cf6")}">${ic(agentIcon(a.id))}<span class="mc-dot ${dot}"></span></span>
          <span class="mc-ac-text">
            <span class="mc-ac-name">${esc(a.label)}${role === "manager" ? ` <span class="mc-role">· manager</span>` : ""}</span>
            <span class="mc-ac-sub" style="display:block">${esc(sub)}</span>
          </span>
          <button class="mc-ac-pin ${isPinned ? "pinned" : ""}" data-pin="${esc(a.id)}" title="Pin to Split view">${isPinned ? "Pinned" : "Split"}</button>
        </div>`;
      }).join("");
    }).join("");

    const list = $("mcFleetList");
    list.querySelectorAll(".mc-agent-card").forEach((card) => {
      const act = (ev) => {
        if (ev.target.closest("[data-pin]")) return;
        const aid = card.dataset.aid;
        const item = roster.find((x) => x.id === aid);
        if (item && item.standby) {
          toast(`${item.label} is in standby (${item.engine_state}). Sign in via a terminal (\`${aid} login\`) or Settings → Agent CLIs to add it to live delegations.`, 6000);
          return;
        }
        STATE.inspectAgent = STATE.inspectAgent === aid ? "" : aid;
        renderFleet();
        renderFlowGraph();
        renderRightInspector();
      };
      card.addEventListener("click", act);
      card.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); act(ev); } });
    });
    list.querySelectorAll("[data-pin]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const aid = btn.dataset.pin;
        if (STATE.pinnedSplit.has(aid)) STATE.pinnedSplit.delete(aid);
        else if (STATE.pinnedSplit.size < 4) STATE.pinnedSplit.add(aid);
        else toast("Split view holds up to 4 agents at once.");
        $("mcSplitCount").textContent = String(STATE.pinnedSplit.size);
        renderFleet();
        renderRightInspector();
      });
    });
  }

  function renderOAuth() {
    const accts = (STATE.oauthPool && STATE.oauthPool.accounts) || [];
    const host = $("mcOAuthList");
    if (!accts.length) {
      host.innerHTML = `<div class="mc-oauth-row"><span class="mc-oauth-mail">No OAuth accounts yet</span></div>`;
      return;
    }
    host.innerHTML = accts.map((a) => `
      <div class="mc-oauth-row" title="${esc(a.provider || "")} · ${esc(a.status || "")}">
        <span class="mc-dot ${a.status === "ready" ? "ready" : "warn"}"></span>
        <span class="mc-oauth-badge" style="color:${esc(a.accent || "var(--mc-ok)")}">${esc(a.badge || a.provider)}</span>
        <span class="mc-oauth-mail">${esc(a.email || a.label)}</span>
      </div>`).join("");
  }

  // ── External connections (MCP servers & External Objects) ─────────────────────────────────────
  const CONN = window.AssimilisConnections || null;
  const connDot = (c) => (c.state === "connected" ? "ready" : c.state === "offline" ? "failed" : "missing");
  function connBadge(c, size = 14) {
    return `<span class="mc-ext-ico" data-state="${esc(c.state)}">${CONN.iconSvg(size)}<span class="mc-dot ${connDot(c)}"></span></span>`;
  }

  function renderExternal() {
    const host = $("mcExtList");
    if (!host || !CONN) return;
    const list = STATE.connections || [];
    const up = list.filter((c) => c.state === "connected").length;
    $("mcExtCount").textContent = list.length ? `${up}/${list.length} connected` : "none";
    host.innerHTML = list.length
      ? list.map((c) => `
        <div class="mc-ext-row ${esc(c.state)}" title="${esc(CONN.title(c))}" data-ext="${esc(c.id)}">
          ${connBadge(c, 15)}
          <span class="mc-ext-text">
            <span class="mc-ext-name">${esc(c.name)}</span>
            <span class="mc-ext-sub"><span class="mc-ext-tag" title="External: runs outside Assimilis">EXT · ${esc(CONN.kindLabel(c))}</span><span class="mc-ext-state">${esc(CONN.stateLabel(c))}</span></span>
          </span>
        </div>`).join("")
      : `<div class="mc-ext-empty">No MCP servers or external apps connected. Add one in Hermes's MCP settings or as an External Object.</div>`;
  }

  // Flow view: the external tools Hermes can call, under the manager.
  function externalFlowHtml() {
    const list = (STATE.connections || []).filter((c) => c.state !== "off");
    if (!CONN || !list.length) return "";
    return `<div class="mc-subgroup">External · MCP &amp; apps</div>` + list.map((c) => `
      <div class="mc-node compact ext ${esc(c.state)}" title="${esc(CONN.title(c))}">
        <div class="mc-node-head">${connBadge(c, 15)}<span class="mc-node-name">${esc(c.name)}</span></div>
        <div class="mc-node-meta mc-ext-sub"><span class="mc-ext-tag">EXT · ${esc(CONN.kindLabel(c))}</span><span class="mc-ext-state">${esc(CONN.stateLabel(c))}</span></div>
      </div>`).join("");
  }

  // A pop-up when a connection comes up or drops while the page is open (not on the first load).
  let connSeen = null;
  function onConnections(list) {
    const prev = connSeen;
    connSeen = new Map(list.map((c) => [c.id, c.state]));
    STATE.connections = list;
    renderExternal();
    if (STATE.registry) renderFlowGraph();   // the Flow draws once loadAll has the roster
    if (!prev) return;
    list.forEach((c) => {
      const was = prev.get(c.id);
      if (c.state === was) return;
      if (c.state === "connected") toast(`${c.name} connected · external ${CONN.kindLabel(c)} · ${CONN.stateLabel(c)}`, 5000, CONN.iconSvg(16));
      else if (was === "connected") toast(`${c.name} disconnected · external ${CONN.kindLabel(c)}`, 6000, CONN.iconSvg(16));
    });
  }

  // ── Composer & board selects ────────────────────────────────────────────────────────────────────
  function renderDockOptions() {
    const roster = buildFullRoster().filter((a) => !a.standby);
    const profs = (STATE.routes && STATE.routes.profile_routes) || {};
    const prevTarget = $("mcDockTarget").value;
    const prevModel = $("mcDockModel").value;

    $("mcDockTarget").innerHTML = [
      `<option value="auto">Hermes decides</option>`,
      Object.keys(profs).length ? `<optgroup label="Profile routes">` : "",
      ...Object.entries(profs).map(([k, v]) => `<option value="profile:${esc(k)}">Profile: ${esc(v.label || k)} (${esc(v.agent)})</option>`),
      Object.keys(profs).length ? `</optgroup>` : "",
      `<optgroup label="Direct to one agent">`,
      ...roster.map((a) => `<option value="${esc(a.id)}">${esc(a.label)}${a.role === "manager" ? " (manager)" : ""}</option>`),
      `</optgroup>`,
    ].join("");
    if (prevTarget) $("mcDockTarget").value = prevTarget;
    if (!$("mcDockTarget").value) $("mcDockTarget").value = "auto";

    $("mcCardAgent").innerHTML = `<option value="auto">Agent: auto</option>` +
      roster.map((a) => `<option value="${esc(a.id)}">Agent: ${esc(a.label)}</option>`).join("");

    const mRoutes = (STATE.routes && STATE.routes.model_routes) || {};
    const topBrains = STATE.models.filter((m) => m.provider_id === "openai-codex" || m.provider_id === "antigravity").slice(0, 16);
    $("mcDockModel").innerHTML = [
      `<option value="">Default brain</option>`,
      `<optgroup label="Route tiers">`,
      ...Object.entries(mRoutes).map(([k, v]) => `<option value="route:${esc(k)}">Tier: ${esc(v.label || k)}</option>`),
      `</optgroup>`,
      topBrains.length ? `<optgroup label="Ready brains">` : "",
      ...topBrains.map((m) => {
        const ref = (m.runs && (m.runs.hermes || m.runs.assimilis)) || m.key;
        return `<option value="${esc(ref)}">${esc(m.label)}</option>`;
      }),
      topBrains.length ? `</optgroup>` : "",
    ].join("");
    if (prevModel) $("mcDockModel").value = prevModel;
    if ($("mcDockModel").selectedIndex < 0) $("mcDockModel").value = "";
  }

  // ── Flow & stage map: Owner → Hermes → workers → ICM stages ─────────────────────────────────────
  function stageState(s) {
    const chk = String(s.check || "").toLowerCase();
    const st = String(s.status || "").toLowerCase();
    if (chk.startsWith("pass")) return "pass";
    if (chk.startsWith("fail")) return "fail";
    if (/(running|working|in progress|active)/.test(st)) return "running";
    return "waiting";
  }

  function renderFlowGraph() {
    const live = STATE.liveState || {};
    const roster = buildFullRoster();
    const mgr = roster.find((a) => a.role === "manager") || { id: live.manager || "hermes", label: "Hermes", accent: "#a855f7" };
    $("mcMgrLabel").textContent = mgr.label;

    const run = latestRun();
    const runActive = run && ACTIVE_RUN.has(run.status);
    $("mcActiveRunId").textContent = run ? `${run.id || "run"} · ${run.status || ""}` : "none yet";
    const doneCount = ((live.recent_log || []).length) + ((STATE.board && STATE.board.counts && STATE.board.counts.done) || 0);
    $("mcDoneToday").textContent = `${doneCount} completed`;

    // Agent → latest step info (from the newest run, then the bus)
    const info = new Map();
    if (run) (run.steps || []).forEach((s, idx) => {
      if (!info.has(s.agent)) info.set(s.agent, { hop: idx + 1, state: stepState(s), model: s.model || "", output: s.summary || s.error || (s.thoughts || []).slice(-1)[0] || s.task || "", via: s.via || "" });
    });
    (STATE.busMessages || []).slice(0, 12).forEach((m) => {
      const aid = m.to_agent;
      if (aid && !info.has(aid)) info.set(aid, { hop: null, state: m.status === "failed" ? "failed" : (m.status === "replied" ? "done" : "active"), model: (m.reply_meta && m.reply_meta.model) || "", output: m.reply || m.text || "", via: (m.reply_meta && m.reply_meta.via) || "", stale: true });
    });

    const stateLabel = { active: "working", done: "done", failed: "failed", queued: "queued" };
    const nodeFor = (a, compact) => {
      const inf = info.get(a.id) || {};
      const live = !inf.stale && runActive;
      const st = a.standby ? "standby" : (live || !inf.stale ? (inf.state || "") : "");
      const cls = [compact ? "compact" : "", a.standby ? "standby" : "", st === "active" && runActive ? "active" : "", st === "done" ? "done" : "", st === "failed" ? "failed" : "", STATE.inspectAgent === a.id ? "selected" : ""].join(" ");
      const right = a.standby ? (a.engine_state === "sign-in" ? "sign in" : "install") : (stateLabel[st] || (inf.hop ? `step ${inf.hop}` : "ready"));
      const meta = compact ? "" : `<div class="mc-node-meta">${esc(inf.via || a.category_label || "Agent")}${inf.model ? ` · <code>${esc(String(inf.model).replace(/^@[^:]+:/, "").slice(0, 28))}</code>` : ""}</div>`;
      const out = !compact && inf.output && !inf.stale ? `<div class="mc-node-out">${esc(String(inf.output).slice(0, 220))}</div>` : "";
      return `<div class="mc-node ${cls}" data-flow-agent="${esc(a.id)}" style="--ac:${esc(a.accent || "#8b5cf6")}">
        <div class="mc-node-head">${ic(agentIcon(a.id))}<span class="mc-node-name">${esc(a.label)}</span><span class="mc-node-state">${esc(right)}</span></div>
        ${meta}${out}
      </div>`;
    };

    const workers = roster.filter((a) => a.role === "worker");
    const engines = roster.filter((a) => a.role === "engine");
    const mgrInfo = info.get(mgr.id);
    const mgrBusy = runActive && (run.status === "planning" || run.status === "synthesizing" || (mgrInfo && mgrInfo.state === "active"));
    const modeName = (STATE.routes && STATE.routes.mode) || "model_routes";
    const tiers = Object.keys((STATE.routes && STATE.routes.model_routes) || {});
    const mgrStatus = !runActive ? "ready" : run.status === "planning" ? "planning" : run.status === "synthesizing" ? "checking" : mgrBusy ? "working" : "routing";
    const mgrThought = runActive ? ((run.manager_thoughts || []).slice(-1)[0] || run.plan_summary || "") : (run && run.final_summary) || "";

    const wb = activeWorkbench();
    const stages = (wb && wb.stages) || [];
    const stagesHtml = stages.length
      ? `<div class="mc-stepper" id="mcStepper">${stages.map((s) => {
          const ss = stageState(s);
          const mark = ss === "pass" ? ic("check") : ss === "fail" ? ic("x") : ss === "running" ? ic("dot") : "";
          const word = { pass: "passed", fail: "failed", running: "running", waiting: "waiting" }[ss];
          return `<div class="mc-step ${ss}" data-stage-file="${esc(s.name)}/CONTEXT.md" title="Open ${esc(s.name)}/CONTEXT.md">
            <span class="mc-step-mark">${mark}</span>
            <span class="mc-step-body">
              <span class="mc-step-name" style="display:block">${esc(s.name)}</span>
              <span class="mc-step-st">${esc(word)}${s.status && !["ready", "pending", word, ss].includes(String(s.status).toLowerCase()) ? ` · ${esc(s.status)}` : ""}</span>
              <span class="mc-step-check" style="display:block">check: ${esc(s.check || "not run")}</span>
            </span>
          </div>`;
        }).join("")}</div>`
      : `<div class="mc-node mc-empty-stage" id="mcStepper" data-open-wb="1">
           <div class="mc-node-head">${ic("flow")}<span class="mc-node-name">${wb ? "No stages yet" : "No workbench"}</span></div>
           <div class="mc-node-meta">${wb && wb.icm_ready ? "AGENTS.md + CONTEXT.md ready. Add numbered stage folders (01_…) to see them here." : "No ICM stages yet. Scaffold numbered stages, each ending in one check."}</div>
           <button class="mc-btn sm" data-scaffold-now="1">${ic("plus")}Scaffold ICM stages</button>
         </div>`;

    $("mcFlowCols").innerHTML = `
      <div class="mc-flow-col" data-col="owner">
        <div class="mc-flow-col-title"><b>01</b> Owner</div>
        <div class="mc-node ${runActive ? "active" : ""}" id="mcNodeOwner">
          <div class="mc-node-head">${ic("user")}<span class="mc-node-name">You</span><span class="mc-node-state">${runActive ? "sent" : "ready"}</span></div>
          <div class="mc-node-meta">${run ? esc(String(run.prompt || "").slice(0, 160)) : "Type a command below. Hermes plans it, hands it to the right agent and checks the result."}</div>
        </div>
        <div class="mc-node compact" data-open-tab="kanban">
          <div class="mc-node-head">${ic("board")}<span class="mc-node-name">Board</span><span class="mc-node-state">${(STATE.board && STATE.board.counts && STATE.board.counts.todo) || 0} queued</span></div>
        </div>
      </div>

      <div class="mc-flow-col" data-col="manager">
        <div class="mc-flow-col-title"><b>02</b> Manager</div>
        <div class="mc-node manager ${mgrBusy ? "active" : ""} ${STATE.inspectAgent === mgr.id ? "selected" : ""}" id="mcNodeManager" data-flow-agent="${esc(mgr.id)}" style="--ac:${esc(mgr.accent || "#a855f7")}">
          <div class="mc-node-head">${ic("core")}<span class="mc-node-name">${esc(mgr.label)}</span><span class="mc-node-state">${esc(mgrStatus)}</span></div>
          <div class="mc-node-meta">Plans, routes by tier (<code>${esc(modeName.replace("_routes", ""))}</code>), injects <code>AGENTS.md</code>, checks every result.</div>
          ${mgrThought ? `<div class="mc-node-out">${esc(String(mgrThought).slice(0, 220))}</div>` : ""}
        </div>
        <div class="mc-node compact" data-open-tab="kanban">
          <div class="mc-node-head">${ic("relay")}<span class="mc-node-name">Routes</span><span class="mc-node-state">${tiers.length} tiers</span></div>
          ${tiers.length ? `<div class="mc-node-meta">${esc(tiers.join(" · "))}</div>` : ""}
        </div>
        ${externalFlowHtml()}
      </div>

      <div class="mc-flow-col" data-col="agents">
        <div class="mc-flow-col-title"><b>03</b> Workers</div>
        ${workers.map((a) => nodeFor(a, false)).join("") || `<div class="mc-node-meta">No workers registered.</div>`}
        ${engines.length ? `<div class="mc-subgroup">CLI engines</div>${engines.map((a) => nodeFor(a, true)).join("")}` : ""}
      </div>

      <div class="mc-flow-col" data-col="workbench">
        <div class="mc-flow-col-title"><b>04</b> ICM stages</div>
        <div class="mc-node compact" id="mcNodeWb" data-open-tab="workbench">
          <div class="mc-node-head">${ic(wb && wb.is_git ? "branch" : "folder")}<span class="mc-node-name">${esc(wb ? wb.name : "Workbench")}</span><span class="mc-node-state">${wb && wb.is_git ? esc(wb.branch || "git") : (wb && wb.icm_ready ? "ICM" : "folder")}</span></div>
        </div>
        ${stagesHtml}
      </div>
    `;

    const cols = $("mcFlowCols");
    cols.querySelectorAll("[data-flow-agent]").forEach((el) => {
      el.addEventListener("click", () => {
        const aid = el.dataset.flowAgent;
        STATE.inspectAgent = STATE.inspectAgent === aid ? "" : aid;
        renderFleet();
        renderFlowGraph();
        renderRightInspector();
      });
    });
    cols.querySelectorAll("[data-open-tab]").forEach((el) => el.addEventListener("click", () => switchTab(el.dataset.openTab)));
    cols.querySelectorAll("[data-open-wb]").forEach((el) => el.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-scaffold-now]")) return;
      switchTab("workbench");
    }));
    cols.querySelectorAll("[data-scaffold-now]").forEach((el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      switchTab("workbench");
      triggerIcm("scaffold");
    }));
    cols.querySelectorAll("[data-stage-file]").forEach((el) => {
      el.addEventListener("click", () => {
        switchTab("workbench");
        openWorkbenchFile(el.dataset.stageFile);
      });
    });

    requestAnimationFrame(drawFlowBeams);
  }

  function drawFlowBeams() {
    const canvas = $("mcFlowCanvas");
    const svg = $("mcFlowSvg");
    if (!canvas || !svg || !canvas.offsetParent || getComputedStyle(svg).display === "none") return;
    const cRect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(cRect.width));
    const h = Math.max(1, Math.round(Math.max(canvas.scrollHeight, cRect.height)));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.style.height = `${h}px`;

    const pt = (el, side) => {
      const r = el.getBoundingClientRect();
      return { x: (side === "r" ? r.right : r.left) - cRect.left, y: r.top - cRect.top + Math.min(r.height / 2, 26) };
    };
    const curve = (a, b, cls) => {
      const dx = Math.max(24, (b.x - a.x) * 0.5);
      return `<path class="mc-wire ${cls}" d="M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}" /><circle class="mc-wire-end ${cls === "live" ? "live" : ""}" cx="${b.x}" cy="${b.y}" r="2.5" />`;
    };

    const run = latestRun();
    const runActive = run && ACTIVE_RUN.has(run.status);
    const paths = [];
    const owner = $("mcNodeOwner");
    const mgr = $("mcNodeManager");
    const wbNode = $("mcNodeWb");
    if (owner && mgr) paths.push(curve(pt(owner, "r"), pt(mgr, "l"), runActive ? "live" : "main"));

    $("mcFlowCols").querySelectorAll("[data-col='agents'] [data-flow-agent]").forEach((an) => {
      const isAct = an.classList.contains("active");
      const isStandby = an.classList.contains("standby");
      const isDone = an.classList.contains("done");
      if (mgr) paths.push(curve(pt(mgr, "r"), pt(an, "l"), isAct ? "live" : isStandby ? "dashed" : isDone ? "main" : ""));
      if (wbNode && !isStandby) paths.push(curve(pt(an, "r"), pt(wbNode, "l"), isAct ? "live" : "dashed"));
    });
    svg.innerHTML = paths.join("");
  }

  // ── Board: routes + persistent Kanban ───────────────────────────────────────────────────────────
  function renderKanbanAndRoutes() {
    const cfg = STATE.routes || { mode: "model_routes", model_routes: {}, profile_routes: {} };
    document.querySelectorAll("[data-rmode]").forEach((b) => b.classList.toggle("active", b.dataset.rmode === cfg.mode));

    const grid = $("mcRoutesGrid");
    if (cfg.mode === "profile_routes") {
      grid.innerHTML = Object.entries(cfg.profile_routes || {}).map(([k, v]) => `
        <div class="mc-route-card">
          <div class="mc-route-card-title"><span>${esc(v.label || k)}</span><span class="mc-tag accent">${esc(v.agent)}</span></div>
          <div class="mc-route-card-desc">${esc(String(v.instructions || "").slice(0, 120))}</div>
          <select class="mc-select sm" data-prof-tier="${esc(k)}">
            ${Object.keys(cfg.model_routes || {}).map((t) => `<option value="${esc(t)}" ${v.model_route === t ? "selected" : ""}>Tier: ${esc(t)}</option>`).join("")}
          </select>
        </div>`).join("");
      grid.querySelectorAll("[data-prof-tier]").forEach((sel) => {
        sel.addEventListener("change", async () => {
          const pk = sel.dataset.profTier;
          const res = await apiPost("/api/agents/delegation/routes", { profile_routes: { [pk]: { model_route: sel.value } } });
          if (res.data.ok) { STATE.routes = res.data; toast(`Profile '${pk}' → ${sel.value} tier`); }
        });
      });
    } else {
      grid.innerHTML = Object.entries(cfg.model_routes || {}).map(([k, v]) => `
        <div class="mc-route-card">
          <div class="mc-route-card-title"><span>${esc(v.label || k)}</span><span class="mc-tag">${esc(k)}</span></div>
          <div class="mc-route-card-desc">${esc(v.description || "")}</div>
          <input class="mc-input sm" data-mroute="${esc(k)}" value="${esc(v.model || "")}" placeholder="model id" title="Press Enter to save the model for tier '${esc(k)}'" />
        </div>`).join("");
      grid.querySelectorAll("[data-mroute]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const mk = inp.dataset.mroute;
          const res = await apiPost("/api/agents/delegation/routes", { model_routes: { [mk]: { model: inp.value.trim() } } });
          if (res.data.ok) { STATE.routes = res.data; renderDockOptions(); toast(`Saved tier '${mk}' → ${inp.value.trim()}`); }
        });
      });
    }

    const cols = (STATE.board && STATE.board.columns) || {};
    const colMeta = [
      ["todo", "To do", ""],
      ["running", "Running", "working"],
      ["review", "Check", "warn"],
      ["done", "Done", "ok"],
      ["failed", "Failed", "failed"],
    ];
    $("mcKanbanBoard").innerHTML = colMeta.map(([key, title, dot]) => {
      const items = cols[key] || [];
      return `<div class="mc-kcol">
        <div class="mc-kcol-head"><span class="mc-dot ${dot}"></span><span>${esc(title)}</span><span class="mc-count">${items.length}</span></div>
        ${items.length === 0 ? `<div class="mc-kempty">Nothing here</div>` : items.map((t) => `
          <div class="mc-kcard">
            <div class="mc-kcard-title">${esc(t.label || t.title)}</div>
            <div class="mc-kcard-tags">
              <span class="mc-tag">${esc(t.agent || "auto")}</span>
              ${t.model_route ? `<span class="mc-tag accent">${esc(t.model_route)}</span>` : ""}
              ${t.profile_route ? `<span class="mc-tag ok">${esc(t.profile_route)}</span>` : ""}
              ${t.goal ? `<span class="mc-tag warn">goal · r${t.rounds || 0}</span>` : ""}
            </div>
            ${t.summary || t.error ? `<div class="mc-kcard-sum">${esc(t.error || t.summary)}</div>` : ""}
            <div class="mc-kcard-actions">
              ${key !== "running" && key !== "todo" ? `<button class="mc-btn sm ghost" data-kmove="${esc(t.id)}" data-kst="todo">Re-run</button>` : ""}
              ${key !== "review" && key !== "running" ? `<button class="mc-btn sm ghost" data-kmove="${esc(t.id)}" data-kst="review">Check</button>` : ""}
              ${key !== "done" ? `<button class="mc-btn sm ghost accent" data-kmove="${esc(t.id)}" data-kst="done">Done</button>` : ""}
              <button class="mc-btn sm ghost" data-kmove="${esc(t.id)}" data-kst="delete" title="Delete card" aria-label="Delete card">${ic("x")}</button>
            </div>
          </div>`).join("")}
      </div>`;
    }).join("");

    $("mcKanbanBoard").querySelectorAll("[data-kmove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await apiPost("/api/agents/delegation/board", { op: "move", id: btn.dataset.kmove, status: btn.dataset.kst });
        if (res.data.ok) {
          STATE.board = res.data;
          renderKanbanAndRoutes();
          renderFlowGraph();
        } else {
          toast(res.data.error || "Could not move card");
        }
      });
    });
  }

  // ── Workbench: files, editor, Git ───────────────────────────────────────────────────────────────
  async function renderWorkbenchSelectorAndFiles() {
    const wb = activeWorkbench();
    if (!wb) {
      $("mcWbFileTree").innerHTML = `<div class="mc-empty">Create or open a workbench above.</div>`;
      return;
    }
    $("mcWbPathSmall").textContent = wb.path || "";
    $("mcWbPathSmall").title = wb.path || "";

    apiGet(`/api/workbenches/${encodeURIComponent(wb.id)}/files`)
      .then((filesRes) => {
        const files = (filesRes && filesRes.files) || [];
        $("mcWbFileTree").innerHTML = files.map((f) => {
          const pad = 8 + (f.depth || 0) * 14;
          const name = esc(f.path.split("/").pop());
          if (f.type === "dir") return `<div class="mc-fitem dir" style="padding-left:${pad}px">${ic("folder")}${name}</div>`;
          const isAct = f.path === STATE.activeFilePath;
          return `<div class="mc-fitem ${isAct ? "active" : ""}" style="padding-left:${pad}px" data-fpath="${esc(f.path)}" title="${esc(f.path)}">${ic("file")}${name}</div>`;
        }).join("") || `<div class="mc-empty">Empty folder</div>`;

        $("mcWbFileTree").querySelectorAll("[data-fpath]").forEach((el) => el.addEventListener("click", () => openWorkbenchFile(el.dataset.fpath)));

        if (!STATE.activeFilePath) {
          const preferred = files.find((f) => f.path === "AGENTS.md") || files.find((f) => f.path === "CONTEXT.md") || files.find((f) => f.type === "file");
          if (preferred) openWorkbenchFile(preferred.path);
        }
      })
      .catch(() => {});

    apiGet(`/api/workbenches/${encodeURIComponent(wb.id)}/git`)
      .then((gitRes) => renderGitBox(gitRes))
      .catch(() => renderGitBox({ is_git: false }));
  }

  async function openWorkbenchFile(relPath) {
    const wb = activeWorkbench();
    if (!wb) return;
    const res = await apiGet(`/api/workbenches/${encodeURIComponent(wb.id)}/file?path=${encodeURIComponent(relPath)}`).catch(() => null);
    if (!res || !res.ok) {
      toast((res && res.error) || `Could not open ${relPath}`);
      return;
    }
    STATE.activeFilePath = relPath;
    $("mcEditPath").textContent = relPath;
    $("mcFileEditor").value = res.content || "";
    $("mcSaveFileBtn").disabled = false;
    $("mcWbFileTree").querySelectorAll("[data-fpath]").forEach((el) => el.classList.toggle("active", el.dataset.fpath === relPath));
  }

  function renderGitBox(g) {
    if (!g || !g.is_git) {
      $("mcGitBranch").textContent = "not git";
      $("mcGitStatusBox").textContent = "Not a Git repository yet.\nUse 'init' to enable branches, diffs, commits and per-agent worktrees.";
      return;
    }
    $("mcGitBranch").textContent = g.branch || "HEAD";
    const lines = [
      `branch   ${g.branch}`,
      `others   ${(g.branches || []).filter((b) => b !== g.branch).join(", ") || "—"}`,
      "",
      `worktrees (${(g.worktrees || []).length})`,
      ...(g.worktrees || []).map((w) => `  ${w.branch || "detached"}  ${w.path}`),
      "",
      `changes (${(g.status_lines || []).length})`,
      ...((g.status_lines || []).length ? g.status_lines.slice(0, 20).map((s) => "  " + s) : ["  clean"]),
      "",
      "recent commits",
      ...(g.commits || []).map((c) => "  " + c),
    ];
    $("mcGitStatusBox").textContent = lines.join("\n");
  }

  // ── Office: spatial overview ────────────────────────────────────────────────────────────────────
  function renderHoloOffice() {
    const svg = $("mcHoloSvg");
    if (!svg) return;
    const roster = buildFullRoster();
    const working = workingAgents();
    const mgr = roster.find((a) => a.role === "manager") || { id: "hermes", label: "Hermes" };
    const inner = roster.filter((a) => a.role === "worker");
    const outer = roster.filter((a) => a.role === "engine");
    const cx = 480, cy = 260;
    const parts = [
      `<defs><radialGradient id="mcCoreGlow"><stop offset="0" stop-color="var(--mc-accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--mc-accent)" stop-opacity="0"/></radialGradient></defs>`,
      `<ellipse class="ring" cx="${cx}" cy="${cy}" rx="200" ry="118"/>`,
      `<ellipse class="ring" cx="${cx}" cy="${cy}" rx="360" ry="206"/>`,
      `<circle class="ring dash" cx="${cx}" cy="${cy}" r="96"/>`,
      `<circle class="ring dash rev" cx="${cx}" cy="${cy}" r="132"/>`,
    ];
    const place = (list, rx, ry, offset) => list.map((a, i) => {
      const ang = (i / Math.max(1, list.length)) * Math.PI * 2 + offset;
      return { a, x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry };
    });
    const pts = [...place(inner, 200, 118, -Math.PI / 2 - (inner.length === 2 ? Math.PI / 2 : 0)), ...place(outer, 360, 206, -Math.PI / 2 + Math.PI / Math.max(2, outer.length))];
    pts.forEach(({ a, x, y }) => {
      parts.push(`<line class="spoke ${working.has(a.id) ? "live" : ""}" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" ${a.standby ? 'stroke-dasharray="3 5"' : ""}/>`);
    });
    parts.push(
      `<circle class="core-halo" cx="${cx}" cy="${cy}" r="120"/>`,
      `<g data-holo-aid="${esc(mgr.id)}" class="${STATE.inspectAgent === mgr.id ? "sel" : ""}"><circle class="core" cx="${cx}" cy="${cy}" r="62"/>`,
      `<text class="core-lbl" x="${cx}" y="${cy + 2}" text-anchor="middle">${esc(mgr.label)}</text>`,
      `<text class="core-sub" x="${cx}" y="${cy + 22}" text-anchor="middle">MANAGER${working.has(mgr.id) ? " · LIVE" : ""}</text></g>`,
    );
    pts.forEach(({ a, x, y }) => {
      const w = 136, h = 46;
      const st = a.standby ? (a.engine_state === "sign-in" ? "sign in" : "install") : working.has(a.id) ? "working" : "ready";
      parts.push(`<g data-holo-aid="${esc(a.id)}" class="${STATE.inspectAgent === a.id ? "sel" : ""}">
        <rect class="pod ${a.standby ? "standby" : ""}" x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w}" height="${h}" rx="12"/>
        <circle cx="${(x - w / 2 + 16).toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${a.standby ? "var(--mc-warn)" : working.has(a.id) ? "var(--mc-accent)" : "var(--mc-ok)"}"/>
        <text class="lbl" x="${(x - w / 2 + 30).toFixed(1)}" y="${(y - 2).toFixed(1)}">${esc(a.label)}</text>
        <text class="sub" x="${(x - w / 2 + 30).toFixed(1)}" y="${(y + 13).toFixed(1)}">${esc(a.role === "engine" ? "CLI · " + st : st)}</text>
      </g>`);
    });
    svg.innerHTML = parts.join("");
    svg.querySelectorAll("[data-holo-aid]").forEach((g) => {
      g.addEventListener("click", () => {
        STATE.inspectAgent = g.getAttribute("data-holo-aid");
        renderFleet();
        renderHoloOffice();
        renderRightInspector();
      });
    });
  }

  // ── Activity panel ──────────────────────────────────────────────────────────────────────────────
  function evHtml(e) {
    const body = String(e.body || "");
    const long = body.length > 240 || body.split("\n").length > 4;
    const first = long ? body.slice(0, 200).split("\n").slice(0, 3).join("\n") + "…" : body;
    return `<div class="mc-ev ${esc(e.cls || "")}">
      <span class="mc-ev-ic">${ic(e.icon || "dot")}</span>
      <div class="mc-ev-main">
        <div class="mc-ev-head"><strong>${esc(e.title)}</strong><time>${esc(e.time)}</time></div>
        ${long ? `<details><summary>${esc(first)}</summary><pre>${esc(body)}</pre></details>` : (body ? `<div class="mc-ev-body">${esc(body)}</div>` : "")}
      </div>
    </div>`;
  }
  const emptyState = (icon, html) => `<div class="mc-empty">${ic(icon)}${html}</div>`;

  function renderRightInspector() {
    const label = STATE.inspectAgent ? ((buildFullRoster().find((a) => a.id === STATE.inspectAgent) || {}).label || STATE.inspectAgent) : "all agents";
    $("mcInspectAgentLabel").textContent = label;
    $("mcClearInspectBtn").hidden = !STATE.inspectAgent;
    $("mcAirlockBadge").textContent = String((STATE.airlock || []).length);
    $("mcSplitCount").textContent = String(STATE.pinnedSplit.size);

    const filt = (ev) => {
      if (!STATE.inspectAgent) return true;
      const hay = `${ev.agent || ""} ${ev.from_agent || ""} ${ev.to_agent || ""}`.toLowerCase();
      return hay.includes(STATE.inspectAgent.toLowerCase());
    };

    const evs = STATE.streamEvents.filter(filt).slice(-80).reverse();
    $("mcRightStream").innerHTML = evs.length
      ? evs.map(evHtml).join("")
      : emptyState("flow", `<strong>Live and listening.</strong><br/>Send a command below to watch Hermes plan, hand off and check the work here.`);

    const pinned = [...STATE.pinnedSplit];
    $("mcRightSplit").innerHTML = pinned.length
      ? `<div class="mc-split-grid">${pinned.map((aid) => {
          const items = STATE.streamEvents.filter((e) => `${e.agent || ""} ${e.to_agent || ""}`.toLowerCase().includes(aid.toLowerCase())).slice(-3).reverse();
          const lastBus = (STATE.busMessages || []).find((m) => m.to_agent === aid);
          const body = items.length ? items.map((x) => `[${x.time}] ${x.body}`).join("\n\n") : (lastBus ? (lastBus.reply || lastBus.text) : "No events yet for this agent.");
          return `<div class="mc-split-card">
            <div class="mc-ev-head"><strong>${esc(aid)}</strong><span class="mc-tag">pinned</span></div>
            <div class="mc-ev-body">${esc(String(body || "").slice(0, 800))}</div>
          </div>`;
        }).join("")}</div>`
      : emptyState("board", `Hover an agent in the fleet and choose <strong>Split</strong> to watch up to four side by side.`);

    const msgs = (STATE.busMessages || []).filter(filt).slice(0, 30);
    $("mcRightBus").innerHTML = msgs.length
      ? msgs.map((m) => evHtml({
          title: `${m.from_agent} → ${m.to_agent}`,
          body: String(m.reply || m.error || m.text || ""),
          cls: m.status === "failed" ? "error" : m.status === "replied" ? "done" : "handoff",
          icon: m.status === "failed" ? "x" : "arrow",
          time: m.status || "",
        })).join("")
      : emptyState("arrow", "No agent-to-agent messages yet.");

    const air = STATE.airlock || [];
    $("mcRightAirlock").innerHTML = air.length
      ? air.map((a) => `<div class="mc-ev handoff">
          <span class="mc-ev-ic">${ic("shield")}</span>
          <div class="mc-ev-main">
            <div class="mc-ev-head"><strong>${esc(a.agent || "Agent")}</strong><span class="mc-ev-meta">${esc(a.status || "pending")}</span></div>
            <div class="mc-ev-body">${esc(a.summary || a.action || JSON.stringify(a))}</div>
            <div class="mc-ev-actions">
              <button class="mc-btn sm primary" data-air-id="${esc(a.id)}" data-air-op="approve">Approve</button>
              <button class="mc-btn sm danger" data-air-id="${esc(a.id)}" data-air-op="reject">Reject</button>
            </div>
          </div>
        </div>`).join("")
      : emptyState("shield", "Airlock clear. No approvals waiting.");

    $("mcRightAirlock").querySelectorAll("[data-air-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await apiPost("/api/agents/delegation/airlock", { op: btn.dataset.airOp, id: btn.dataset.airId });
        loadAll();
      });
    });
  }

  // CLI spinners ("(¬‿¬) processing...", "(´・_・`) cogitating...") are progress, not content: keep one live row.
  const SPINNER_RE = /^\s*(\([^)]{1,18}\)\s*)?[a-z]+(ing)?\s*(\.{2,}|…)\s*$/i;
  function pushStreamEvent(title, body, { cls = "", icon = "", agent = "", from_agent = "", to_agent = "", time = "" } = {}) {
    const ephemeral = cls === "think" && SPINNER_RE.test(String(body || ""));
    if (ephemeral) {
      const recent = STATE.streamEvents.slice(-6);
      const prev = [...recent].reverse().find((e) => e.ephemeral && e.agent === agent);
      if (prev) {
        prev.body = String(body || "");
        prev.time = time || fmtTime();
        STATE.streamEvents.splice(STATE.streamEvents.indexOf(prev), 1);
        STATE.streamEvents.push(prev);
        renderRightInspector();
        return;
      }
    }
    STATE.streamEvents.push({
      ephemeral,
      title,
      body: String(body || "").slice(0, 4000),
      cls,
      icon: icon || ({ handoff: "arrow", done: "check", error: "x", think: "brain" }[cls] || "dot"),
      agent,
      from_agent,
      to_agent,
      time: time || fmtTime(),
    });
    if (STATE.streamEvents.length > 200) STATE.streamEvents.shift();
    renderRightInspector();
  }

  // One mapping from a delegation event to an activity row (used for live SSE and the stored timeline).
  function eventToRow(type, p, at) {
    const who = p.agent_label || p.agent || p.manager_label || p.manager || "";
    const time = fmtTime(at);
    switch (type) {
      case "run.started": return { title: `${p.manager_label || "Hermes"} took a task`, body: p.prompt || "", cls: "handoff", icon: "user", agent: p.manager, time };
      case "manager.thinking": case "manager.thought": return { title: `${who || "Hermes"} is thinking`, body: p.thought || "", cls: "think", icon: "brain", agent: p.manager, time };
      case "manager.plan": {
        const steps = (p.steps || []).map((s, i) => `${i + 1}. ${s.agent_label || s.agent}: ${s.task || ""}`).join("\n");
        return { title: `${p.manager_label || "Hermes"} planned ${(p.steps || []).length} step${(p.steps || []).length === 1 ? "" : "s"}`, body: [p.plan_summary, steps].filter(Boolean).join("\n\n"), cls: "handoff", icon: "flow", agent: p.manager, time };
      }
      case "agent.status": return { title: `${who} · ${p.status || "working"}`, body: p.model ? `model ${String(p.model).replace(/^@[^:]+:/, "")}` : "", cls: "", icon: agentIcon(p.agent), agent: p.agent, time };
      case "agent.thought": case "agent.delta": return { title: who || "Agent", body: p.thought || p.delta || p.text || "", cls: "think", icon: "brain", agent: p.agent, time };
      case "agent.summary": {
        const bad = p.ok === false || p.error;
        return { title: `${who} ${bad ? "failed" : "finished"}${p.elapsed_ms ? ` · ${(p.elapsed_ms / 1000).toFixed(1)}s` : ""}`, body: p.error || p.summary || p.output || "", cls: bad ? "error" : "done", icon: bad ? "x" : "check", agent: p.agent, time };
      }
      case "handoff.peer": return { title: `${p.from_label || p.from_agent} → ${p.to_label || p.to_agent}`, body: p.task || "", cls: "handoff", icon: "arrow", from_agent: p.from_agent, to_agent: p.to_agent, time };
      case "run.synthesizing": return { title: `${p.manager_label || "Hermes"} is checking the results`, body: p.thought || "", cls: "think", icon: "check", agent: p.manager, time };
      case "run.completed": {
        const bad = p.ok === false || p.status === "error";
        return { title: bad ? "Run failed" : `Run done${p.elapsed_ms ? ` · ${(p.elapsed_ms / 1000).toFixed(1)}s` : ""}`, body: p.final_summary || p.final_output || p.error || "", cls: bad ? "error" : "done", icon: bad ? "x" : "check", agent: p.manager, time };
      }
      case "run.error": case "agent.error": return { title: `${who || "Run"} error`, body: p.error || "Failed", cls: "error", icon: "x", agent: p.agent, time };
      case "airlock.requested": return { title: `Approval needed · ${who}`, body: p.summary || p.action || "", cls: "handoff", icon: "shield", agent: p.agent, time };
      case "airlock.resolved": return { title: `Approval ${p.status || "resolved"}`, body: p.summary || "", cls: "done", icon: "shield", agent: p.agent, time };
      case "manager.standup": return { title: "Manager standup", body: p.report || p.text || p.summary || "", cls: "done", icon: "mic", agent: p.manager || "hermes", time };
      case "manager.changed": return { title: `Manager is now ${p.manager_label || p.manager}`, body: "", cls: "", icon: "core", time };
      case "memory.access": return { title: `${who || "Agent"} used memory`, body: p.query || p.summary || "", cls: "", icon: "brain", agent: p.agent, time };
      case "system.emergency_stop": return { title: "Emergency stop engaged", body: "All active runs frozen.", cls: "error", icon: "stop", time };
      case "system.emergency_cleared": return { title: "Operations resumed", body: "", cls: "done", icon: "check", time };
      default: return { title: type, body: p.summary || p.message || p.prompt || JSON.stringify(p).slice(0, 300), cls: "", icon: "dot", agent: p.agent || "", time };
    }
  }

  function seedFromTimeline(items) {
    items.slice(-60).forEach((ev) => {
      const row = eventToRow(ev.type, ev.data || {}, ev.at || ev.ts);
      if (!row) return;
      if (row.cls === "think" && SPINNER_RE.test(String(row.body || ""))) return;
      STATE.streamEvents.push({ ...row, body: String(row.body || "").slice(0, 4000) });
    });
  }

  // ── Live SSE stream ─────────────────────────────────────────────────────────────────────────────
  const SSE_TYPES = [
    "snapshot", "run.started", "run.completed", "run.error", "run.synthesizing",
    "manager.thinking", "manager.thought", "manager.plan", "manager.changed", "manager.standup",
    "agent.started", "agent.status", "agent.thought", "agent.delta", "agent.summary", "agent.done", "agent.error",
    "handoff.peer", "airlock.requested", "airlock.resolved", "memory.access",
    "system.emergency_stop", "system.emergency_cleared",
  ];
  function connectStream() {
    if (STATE.es) { try { STATE.es.close(); } catch (_) {} }
    const es = new EventSource("/api/agents/delegation/stream");
    STATE.es = es;
    const handle = (type, raw) => {
      let d = {};
      try { d = JSON.parse(raw); } catch (_) { return; }
      if (type === "snapshot") {
        STATE.liveState = d;
        STATE.engines = d.engines || STATE.engines;
        STATE.emergencyLocked = Boolean(d.emergency_stopped);
        renderHeader();
        renderFlowGraph();
        return;
      }
      // Events are framed { seq, type, at, ts, data } (api/agent_delegation._emit).
      const p = (d && typeof d.data === "object" && d.data) ? d.data : d;
      if (type === "agent.delta" && !(p.delta || p.text)) return;
      const row = eventToRow(type, p, d.at || d.ts);
      pushStreamEvent(row.title, row.body, row);
      if (/^(run\.|manager\.plan|agent\.(status|summary|done|error)|airlock\.|system\.)/.test(type)) refreshLiveSoon();
      if (type === "run.completed") loadAll();
    };
    SSE_TYPES.forEach((t) => es.addEventListener(t, (ev) => handle(t, ev.data)));
  }

  // ── Tabs, menu & actions ────────────────────────────────────────────────────────────────────────
  function switchTab(tabId) {
    document.querySelectorAll(".mc-tab").forEach((b) => { const on = b.dataset.tab === tabId; b.classList.toggle("active", on); b.setAttribute("aria-selected", String(on)); });
    document.querySelectorAll(".mc-pane").forEach((p) => p.classList.remove("active"));
    const map = { flow: "mcTabFlow", kanban: "mcTabKanban", workbench: "mcTabWorkbench", holo: "mcTabHolo" };
    const pane = $(map[tabId]);
    if (pane) pane.classList.add("active");
    if (tabId === "flow") requestAnimationFrame(drawFlowBeams);
    if (tabId === "workbench") renderWorkbenchSelectorAndFiles();
  }

  function showWbDrawer(html, onBind) {
    const host = $("mcWbModalHost");
    host.innerHTML = html + `<button id="mcDrawerClose" class="mc-btn sm ghost" title="Close" aria-label="Close">${ic("x")}</button>`;
    host.hidden = false;
    $("mcDrawerClose").addEventListener("click", () => { host.hidden = true; });
    if (onBind) onBind(host);
    const first = host.querySelector("input, select");
    if (first) first.focus();
  }

  // ICM actions (icm-architect: scaffold / walk_test / links / quotes / viz)
  async function triggerIcm(action) {
    const wb = activeWorkbench();
    if (!wb) { toast("Open or create a workbench first."); return; }
    const box = $("mcIcmOutput");
    box.hidden = false;
    box.textContent = `Running icm-architect ${action} on ${wb.name}…`;
    const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/icm`, { action });
    if (action === "walk_test" && res.data.checks) {
      const lines = [
        `Walk-test ${res.data.ok ? "PASS" : "needs work"} · score ${res.data.score}`,
        "",
        ...res.data.checks.map((c) => `  ${c.ok ? "✓" : "·"} ${c.check}  ${c.detail}`),
      ];
      if (res.data.viz) lines.push("", "Folder graph (viz.py):", res.data.viz);
      box.textContent = lines.join("\n");
    } else {
      box.textContent = (res.data.stdout || res.data.stderr || JSON.stringify(res.data, null, 2)).trim();
    }
    if (action === "scaffold") await loadAll();
  }

  function setMenu(open) {
    const menu = $("mcMoreMenu");
    menu.hidden = !open;
    $("mcMoreBtn").setAttribute("aria-expanded", String(open));
    if (open) { const first = menu.querySelector(".mc-menu-item"); if (first) first.focus(); }
  }

  function bindEvents() {
    document.querySelectorAll(".mc-tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    document.querySelectorAll(".mc-rtab").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll(".mc-rtab").forEach((x) => x.classList.toggle("active", x === b));
        document.querySelectorAll(".mc-rpane").forEach((p) => p.classList.remove("active"));
        const map = { stream: "mcRightStream", split: "mcRightSplit", bus: "mcRightBus", airlock: "mcRightAirlock" };
        $(map[b.dataset.rtab]).classList.add("active");
      });
    });
    document.querySelectorAll("[data-machine]").forEach((b) => {
      b.addEventListener("click", () => {
        STATE.machineFilter = b.dataset.machine;
        document.querySelectorAll("[data-machine]").forEach((x) => x.classList.toggle("active", x === b));
        renderFleet();
      });
    });
    document.querySelectorAll("[data-rmode]").forEach((b) => {
      b.addEventListener("click", async () => {
        const res = await apiPost("/api/agents/delegation/routes", { mode: b.dataset.rmode });
        if (res.data.ok) { STATE.routes = res.data; renderKanbanAndRoutes(); renderFlowGraph(); toast(`Routing mode → ${b.dataset.rmode.replace("_routes", "")}`); }
      });
    });

    // Overflow menu
    $("mcMoreBtn").addEventListener("click", (ev) => { ev.stopPropagation(); setMenu($("mcMoreMenu").hidden); });
    document.addEventListener("click", (ev) => { if (!ev.target.closest(".mc-menu-wrap")) setMenu(false); });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !$("mcMoreMenu").hidden) { setMenu(false); $("mcMoreBtn").focus(); } });
    $("mcMoreMenu").addEventListener("click", (ev) => { if (ev.target.closest(".mc-menu-item")) setMenu(false); });

    $("mcClearInspectBtn").addEventListener("click", () => { STATE.inspectAgent = ""; renderFleet(); renderFlowGraph(); renderRightInspector(); });
    $("mcBtnRefresh").addEventListener("click", () => { loadAll(); if (CONN) CONN.load(); toast("Refreshed"); });
    let rz = 0;
    window.addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(drawFlowBeams); });

    $("mcWbSelect").addEventListener("change", async () => {
      const id = $("mcWbSelect").value;
      if (!id) return;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(id)}/activate`, {});
      if (res.data.ok) {
        STATE.activeWbId = id;
        STATE.activeFilePath = "";
        await loadAll();
        toast(`Active workbench: ${(activeWorkbench() || {}).name}`);
      }
    });

    // Stop all / resume
    $("mcBtnKill").addEventListener("click", async () => {
      const res = await apiPost("/api/agents/delegation/emergency-stop", { clear: STATE.emergencyLocked });
      STATE.emergencyLocked = !STATE.emergencyLocked;
      renderHeader();
      toast(STATE.emergencyLocked ? "Emergency stop engaged. All active runs frozen." : "Operations resumed");
      if (res.data) loadAll();
    });

    const runStandup = async () => {
      toast("Asking Hermes for a standup…");
      const res = await apiPost("/api/agents/delegation/standup", { question: "Give a crisp Mission Control status standup across our fleet and active workbench." });
      pushStreamEvent("Manager standup", (res.data && (res.data.report || res.data.text || res.data.summary)) || JSON.stringify(res.data), { cls: "done", icon: "mic", agent: "hermes" });
    };
    $("mcBtnStandup").addEventListener("click", runStandup);
    $("mcHoloStandupBtn").addEventListener("click", runStandup);

    $("mcBtnWalkQuick").addEventListener("click", () => { switchTab("workbench"); triggerIcm("walk_test"); });

    $("mcBtnRelay").addEventListener("click", async () => {
      const model = $("mcDockModel").value || "@openai-codex:gpt-6-luna";
      toast("Relay test started (1 → N). Watch Activity.", 5000);
      pushStreamEvent("Relay test started", `Sequential 1..N count relay · model ${model || "default"}`, { cls: "handoff", icon: "relay" });
      const res = await apiPost("/api/agents/delegation/relay", { manager: "hermes", model, context: "Triggered from Assimilis v4.5 Mission Control." });
      if (res.data && res.data.ok) {
        pushStreamEvent(`Relay ${res.data.passed_hops}/${res.data.total_hops} passed`, res.data.manager_report || res.data.audit_digest || "", { cls: "done", agent: "hermes" });
        toast(`Relay finished: ${res.data.passed_hops}/${res.data.total_hops} passed`);
      } else {
        pushStreamEvent("Relay error", (res.data && res.data.error) || "Relay failed", { cls: "error" });
      }
      loadAll();
    });

    $("mcBoardAddForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const title = $("mcCardTitle").value.trim();
      if (!title) return;
      const res = await apiPost("/api/agents/delegation/board", {
        op: "add",
        title,
        agent: $("mcCardAgent").value || "auto",
        model_route: $("mcCardModelRoute").value || "",
        profile_route: $("mcCardProfile").value || "",
        workbench_id: STATE.activeWbId || "",
        goal: $("mcCardGoal").checked,
      });
      if (res.data.ok) {
        $("mcCardTitle").value = "";
        STATE.board = res.data;
        renderKanbanAndRoutes();
        renderFlowGraph();
        toast("Card queued");
      } else {
        toast(res.data.error || "Could not add card");
      }
    });

    $("mcWbNewBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dWbName" class="mc-input sm" placeholder="Workspace name (e.g. Ace Surfaces)" />
        <select id="dWbForm" class="mc-select sm">
          <option value="pipeline">Pipeline (01 → 02 → 03)</option>
          <option value="record-library">Record library (_shared + records/)</option>
          <option value="knowledge-bundle">Knowledge bundle (sources / claims / synthesis)</option>
          <option value="context-map">Context map (domains + playbooks)</option>
          <option value="system-map">System map (architecture + execution)</option>
        </select>
        <input id="dWbDesc" class="mc-input sm" placeholder="One-line mission" />
        <label class="mc-check"><input type="checkbox" id="dWbGit" checked /> git init</label>
        <button id="dWbGo" class="mc-btn sm primary">Create</button>
      `, () => {
        $("dWbGo").addEventListener("click", async () => {
          const res = await apiPost("/api/workbenches", {
            name: $("dWbName").value,
            form: $("dWbForm").value,
            description: $("dWbDesc").value,
            scaffold_icm: true,
            git_init: $("dWbGit").checked,
          });
          if (res.data.ok) {
            $("mcWbModalHost").hidden = true;
            STATE.activeFilePath = "";
            STATE.activeWbId = res.data.workbench.id;
            await loadAll();
            toast(`Created ICM workspace: ${res.data.workbench.name}`);
          } else toast(res.data.error || "Failed");
        });
      });
    });

    $("mcWbCloneBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dGitUrl" class="mc-input sm" placeholder="https://github.com/owner/repo.git" />
        <input id="dGitName" class="mc-input sm" placeholder="Display name (optional)" />
        <label class="mc-check"><input type="checkbox" id="dGitIcm" /> Add ICM AGENTS.md if missing</label>
        <button id="dGitGo" class="mc-btn sm primary">Clone</button>
      `, () => {
        $("dGitGo").addEventListener("click", async () => {
          toast("Cloning…");
          const res = await apiPost("/api/workbenches", { name: $("dGitName").value, git_url: $("dGitUrl").value, scaffold_icm: $("dGitIcm").checked });
          if (res.data.ok) {
            $("mcWbModalHost").hidden = true;
            STATE.activeFilePath = "";
            await loadAll();
            toast(`Cloned: ${res.data.workbench.name}`);
          } else toast(res.data.error || "Clone failed");
        });
      });
    });

    $("mcWbRegisterBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dRegPath" class="mc-input sm" placeholder="C:\\Users\\you\\Desktop\\MyProject" />
        <input id="dRegName" class="mc-input sm" placeholder="Display name" />
        <label class="mc-check"><input type="checkbox" id="dRegIcm" /> Scaffold missing ICM files</label>
        <button id="dRegGo" class="mc-btn sm primary">Open</button>
      `, () => {
        $("dRegGo").addEventListener("click", async () => {
          const res = await apiPost("/api/workbenches", { name: $("dRegName").value, path: $("dRegPath").value, scaffold_icm: $("dRegIcm").checked });
          if (res.data.ok) {
            $("mcWbModalHost").hidden = true;
            STATE.activeFilePath = "";
            await loadAll();
            toast(`Opened: ${res.data.workbench.name}`);
          } else toast(res.data.error || "Failed");
        });
      });
    });

    $("mcWbExportZipBtn").addEventListener("click", () => {
      const wb = activeWorkbench();
      if (!wb) return;
      window.location.href = `/api/workbenches/${encodeURIComponent(wb.id)}/export.zip`;
    });

    $("mcWbImportZip").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const res = await apiPost("/api/workbenches/import-zip", { name: file.name.replace(/\.zip$/i, ""), zip_base64: String(reader.result || ""), ensure_icm: true });
        if (res.data.ok) {
          STATE.activeFilePath = "";
          await loadAll();
          toast(`Imported ${res.data.extracted_files} files → ${res.data.workbench.name}`);
        } else toast(res.data.error || "ZIP import failed");
      };
      reader.readAsDataURL(file);
      ev.target.value = "";
    });

    $("mcWbShareBtn").addEventListener("click", () => {
      const wb = activeWorkbench();
      if (!wb) return;
      showWbDrawer(`
        <span class="mc-muted">Share <strong>${esc(wb.name)}</strong></span>
        <select id="dShMode" class="mc-select sm"><option value="shared">Shared workbench</option><option value="clone">Per-person clone</option></select>
        <select id="dShPerm" class="mc-select sm"><option value="read">Read only</option><option value="write">Read + write</option></select>
        <button id="dShGo" class="mc-btn sm primary">Create link</button>
        <input id="dShOut" class="mc-input sm" readonly placeholder="Link appears here" />
      `, () => {
        $("dShGo").addEventListener("click", async () => {
          const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/share`, { mode: $("dShMode").value, permission: $("dShPerm").value });
          if (res.data.ok && res.data.share) {
            const fullUrl = window.location.origin + res.data.share.url_path;
            $("dShOut").value = fullUrl;
            try { await navigator.clipboard.writeText(fullUrl); } catch (_) {}
            toast("Share link created and copied");
          }
        });
      });
    });

    document.querySelectorAll("[data-icm]").forEach((b) => b.addEventListener("click", () => triggerIcm(b.dataset.icm)));

    $("mcSaveFileBtn").addEventListener("click", async () => {
      const wb = activeWorkbench();
      if (!wb || !STATE.activeFilePath) return;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/file`, { path: STATE.activeFilePath, content: $("mcFileEditor").value });
      if (res.data.ok) {
        toast(`Saved ${STATE.activeFilePath} (${res.data.bytes} bytes)`);
        renderWorkbenchSelectorAndFiles();
      } else toast(res.data.error || "Save failed");
    });
    $("mcFileEditor").addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") { ev.preventDefault(); $("mcSaveFileBtn").click(); }
    });

    const runGit = async (payload) => {
      const wb = activeWorkbench();
      if (!wb) return null;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/git`, payload);
      if (!res.data.ok) toast(res.data.error || "Git command failed");
      return res.data;
    };
    $("mcGitInitBtn").addEventListener("click", async () => { if ((await runGit({ op: "init" }))?.ok) { toast("Initialized Git repo"); renderWorkbenchSelectorAndFiles(); } });
    $("mcGitDiffBtn").addEventListener("click", async () => {
      const d = await runGit({ op: "diff" });
      if (d && d.ok) $("mcGitStatusBox").textContent = d.diff || "(no unstaged diff)";
    });
    $("mcGitWorktreeBtn").addEventListener("click", async () => {
      const agent = STATE.inspectAgent || "coder";
      const d = await runGit({ op: "worktree_add", agent, branch_slug: "task-" + Math.random().toString(36).slice(2, 6) });
      if (d && d.ok) { toast(`Created worktree: ${d.branch}`); renderWorkbenchSelectorAndFiles(); }
    });
    $("mcGitCommitBtn").addEventListener("click", async () => {
      const msg = $("mcGitCommitMsg").value.trim();
      if (!msg) return toast("Enter a commit message first");
      const d = await runGit({ op: "commit", message: msg });
      if (d && d.ok) { $("mcGitCommitMsg").value = ""; toast("Committed"); renderWorkbenchSelectorAndFiles(); }
    });
    $("mcGitPushBtn").addEventListener("click", async () => {
      const d = await runGit({ op: "push" });
      if (d && d.ok) toast("Pushed");
    });

    // Composer: the one main action
    const prompt = $("mcDockPrompt");
    const autosize = () => { prompt.style.height = "auto"; prompt.style.height = Math.min(168, prompt.scrollHeight) + "px"; };
    prompt.addEventListener("input", autosize);
    const doDispatch = async () => {
      const text = prompt.value.trim();
      if (!text) { prompt.focus(); return; }
      const target = $("mcDockTarget").value || "auto";
      const model = $("mcDockModel").value || "";
      const useWb = $("mcDockUseWb").checked;
      prompt.value = "";
      autosize();

      const payload = { prompt: text, model, workbench_id: useWb ? STATE.activeWbId : "", source: "mission-control" };
      if (target.startsWith("profile:")) payload.profile_route = target;
      else if (target !== "auto") payload.agents = [target];

      const targetLabel = target === "auto" ? "Hermes decides" : target;
      pushStreamEvent("You", `${text}\n\n→ ${targetLabel}${model ? ` · ${model}` : ""}${useWb ? " · ICM context" : ""}`, { cls: "handoff", icon: "user" });
      $("mcDockDispatch").disabled = true;
      const res = await apiPost("/api/agents/delegation/run", payload).catch(() => ({ data: { ok: false, error: "Network error" } }));
      $("mcDockDispatch").disabled = false;
      if (res.data && res.data.ok) toast(`Run started: ${res.data.run_id || "live"}`);
      else toast((res.data && res.data.error) || "Dispatch failed");
      refreshLiveSoon();
    };
    $("mcDockDispatch").addEventListener("click", doDispatch);
    prompt.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); doDispatch(); }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { ev.preventDefault(); prompt.focus(); }
    });

    // Pause animations while hidden (AGENTS.md: stop drawing when hidden)
    document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("mc-paused", document.hidden));
    window.addEventListener("storage", (ev) => {
      if (ev.key === "assimilis-core-theme" && /^(violet|amber|cyan|graphite)$/.test(String(ev.newValue || ""))) {
        document.documentElement.setAttribute("data-core-theme", ev.newValue);
      }
    });
  }

  hydrateIcons();
  bindEvents();
  connectStream();
  loadAll();
  if (CONN) { CONN.subscribe(onConnections); CONN.watch(30000); }
})();
