/* Assimilis 3 — Full-Screen Mission Control, Advanced Delegation & ICM Workbench Controller */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const STATE = {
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
  function toast(msg, ms = 3600) {
    const el = $("mcToast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function activeWorkbench() {
    return STATE.workbenches.find((w) => w.id === STATE.activeWbId) || STATE.workbenches[0] || null;
  }

  // ── Load All Data ──────────────────────────────────────────────────────────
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
    STATE.activeWbId = wbs.active_id || (STATE.workbenches[0] ? STATE.workbenches[0].id : "");
    STATE.busMessages = bus.messages || [];
    STATE.airlock = (live.airlock || []);
    STATE.emergencyLocked = Boolean(live.emergency_stopped);

    // Check ?share=<token> query param (EdubaWare shared link)
    const params = new URLSearchParams(window.location.search);
    const shareTok = params.get("share");
    if (shareTok) {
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

  // ── Header: Engines + Active Workbench ─────────────────────────────────────
  function renderHeader() {
    const engHost = $("mcEnginePills");
    engHost.innerHTML = (STATE.engines || []).map((e) => {
      const st = e.state || "missing";
      const note = st === "ready" ? "" : st === "sign-in" ? "sign in" : "install";
      return `<button class="mc-eng-pill" data-eng="${esc(e.id)}" data-state="${esc(st)}" title="${esc(e.note || "")}">
        <span class="mc-eng-dot ${esc(st)}"></span>
        <span>${esc(e.label)}</span>
        ${note ? `<span class="mc-eng-note">${esc(note)}</span>` : ""}
      </button>`;
    }).join("");

    engHost.querySelectorAll(".mc-eng-pill").forEach((b) => {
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
          renderRightInspector();
          toast(`${id} engine is Ready and in the delegation loop.`);
        }
      });
    });

    const sel = $("mcWbSelect");
    sel.innerHTML = STATE.workbenches.map((w) =>
      `<option value="${esc(w.id)}" ${w.id === STATE.activeWbId ? "selected" : ""}>${esc(w.name)}${w.branch ? ` (${esc(w.branch)})` : ""}</option>`
    ).join("");
    const wb = activeWorkbench();
    const badge = $("mcWbBadge");
    if (wb) {
      badge.textContent = wb.icm_ready ? `ICM · ${wb.stages.length} stages` : (wb.is_git ? `git:${wb.branch || "main"}` : "folder");
      badge.className = "mc-pill " + (wb.icm_ready ? "green" : "subtle");
    }

    const killBtn = $("mcBtnKill");
    killBtn.classList.toggle("active", STATE.emergencyLocked);
    killBtn.textContent = STATE.emergencyLocked ? "RESUME ALL" : "KILL SWITCH";

    const stBadge = $("mcRunStatus");
    const activeRuns = (STATE.liveState && STATE.liveState.active_runs) || [];
    if (STATE.emergencyLocked) {
      stBadge.textContent = "● FROZEN";
      stBadge.className = "mc-status-badge error";
    } else if (activeRuns.length > 0) {
      stBadge.textContent = `● WORKING (${activeRuns.length})`;
      stBadge.className = "mc-status-badge working";
    } else {
      stBadge.textContent = "● IDLE";
      stBadge.className = "mc-status-badge idle";
    }
  }

  // ── Left Fleet Rail (All 11 agents including standby CLIs like Claude Code) ─
  function buildFullRoster() {
    const regAgents = (STATE.registry && STATE.registry.agents) || [];
    const byId = new Map();
    regAgents.forEach((a) => byId.set(a.id, { ...a, standby: false }));
    // Ensure standby CLIs (e.g. Claude Code needing sign-in) are ALWAYS visible in Mission Control!
    (STATE.engines || []).forEach((e) => {
      if (!byId.has(e.id)) {
        byId.set(e.id, {
          id: e.id,
          label: e.label,
          accent: e.accent || "#f59e0b",
          category_label: "CLI Engine",
          standby: e.state !== "ready",
          engine_state: e.state,
          info: e.note || "Sign in to activate",
        });
      }
    });
    return [...byId.values()];
  }

  function renderFleet() {
    const roster = buildFullRoster();
    const activeRuns = (STATE.liveState && STATE.liveState.active_runs) || [];
    const workingSet = new Set();
    activeRuns.forEach((r) => {
      (r.agents || []).forEach((a) => { if (a.status === "working") workingSet.add(a.id || a.agent); });
    });

    const filtered = roster.filter((a) => {
      if (STATE.machineFilter === "remote") return a.id === "companion";
      if (STATE.machineFilter === "local") return a.id !== "companion";
      return true;
    });

    const readyCnt = roster.filter((a) => !a.standby).length;
    $("mcFleetCount").textContent = `${readyCnt}/${roster.length} ready`;

    $("mcFleetList").innerHTML = filtered.map((a) => {
      const isWorking = workingSet.has(a.id);
      const isSel = STATE.inspectAgent === a.id;
      const isPinned = STATE.pinnedSplit.has(a.id);
      const stPill = a.standby
        ? `<span class="mc-pill amber">${a.engine_state === "sign-in" ? "Sign in →" : "Install"}</span>`
        : isWorking
          ? `<span class="mc-pill green">WORKING</span>`
          : `<span class="mc-pill subtle">READY</span>`;
      const modelTxt = a.model ? String(a.model).replace(/^@[^:]+:/, "").slice(0, 22) : (a.standby ? "Standby CLI" : "Auto Brain");
      return `<div class="mc-agent-card ${a.standby ? "standby" : ""} ${isWorking ? "working" : ""} ${isSel ? "selected" : ""}" data-aid="${esc(a.id)}">
        <div class="mc-ac-top">
          <div class="mc-ac-name">
            <span class="mc-ac-dot" style="background:${esc(a.accent || "#8b5cf6")}"></span>
            <span>${esc(a.label)}</span>
          </div>
          ${stPill}
        </div>
        <div class="mc-ac-sub">
          <span>${esc(modelTxt)}</span>
          <button class="mc-ac-pin ${isPinned ? "pinned" : ""}" data-pin="${esc(a.id)}" title="Pin to Split Compare">${isPinned ? "Pinned" : "+ Split"}</button>
        </div>
      </div>`;
    }).join("");

    $("mcFleetList").querySelectorAll(".mc-agent-card").forEach((card) => {
      card.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-pin]")) return;
        const aid = card.dataset.aid;
        const item = roster.find((x) => x.id === aid);
        if (item && item.standby) {
          toast(`${item.label} is in standby (${item.engine_state}). Sign in via terminal (\`${aid} login\`) or Settings → Agent CLIs to add it to live delegations.`, 6000);
          return;
        }
        STATE.inspectAgent = STATE.inspectAgent === aid ? "" : aid;
        renderFleet();
        renderRightInspector();
      });
    });

    $("mcFleetList").querySelectorAll("[data-pin]").forEach((btn) => {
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
      host.innerHTML = `<div class="mc-oauth-row"><span style="color:var(--muted)">No OAuth pool accounts</span></div>`;
      return;
    }
    host.innerHTML = accts.map((a) => `
      <div class="mc-oauth-row">
        <span><strong style="color:${esc(a.accent || "#34d399")}">${esc(a.badge || a.provider)}</strong> ${esc(a.email || a.label)}</span>
        <span class="mc-pill ${a.status === "ready" ? "green" : "amber"}">${esc(a.status)}</span>
      </div>`).join("");
  }

  // ── Dock & Board Selects ───────────────────────────────────────────────────
  function renderDockOptions() {
    const roster = buildFullRoster().filter((a) => !a.standby);
    const profs = (STATE.routes && STATE.routes.profile_routes) || {};

    const targetOpts = [
      `<option value="auto">👑 Manager Auto (Hermes)</option>`,
      `<optgroup label="Profile Routes (Advanced Delegation)">`,
      ...Object.entries(profs).map(([k, v]) => `<option value="profile:${esc(k)}">🎯 Profile: ${esc(v.label || k)} (${esc(v.agent)})</option>`),
      `</optgroup>`,
      `<optgroup label="Direct Agents">`,
      ...roster.map((a) => `<option value="${esc(a.id)}">🤖 ${esc(a.label)}</option>`),
      `</optgroup>`,
    ];
    $("mcDockTarget").innerHTML = targetOpts.join("");

    $("mcCardAgent").innerHTML = `<option value="auto">Agent: Auto</option>` +
      roster.map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join("");

    const mRoutes = (STATE.routes && STATE.routes.model_routes) || {};
    const topBrains = STATE.models.filter((m) => m.provider_id === "openai-codex" || m.provider_id === "antigravity").slice(0, 16);
    const modelOpts = [
      `<option value="">Default Brain</option>`,
      `<optgroup label="Model Tiers (Hermes Advanced Delegation)">`,
      ...Object.entries(mRoutes).map(([k, v]) => `<option value="route:${esc(k)}">⚡ Route: ${esc(v.label || k)}</option>`),
      `</optgroup>`,
      `<optgroup label="Ready Brains (Codex & Antigravity)">`,
      ...topBrains.map((m) => {
        const ref = (m.runs && (m.runs.hermes || m.runs.assimilis)) || m.key;
        return `<option value="${esc(ref)}">${esc(m.label)} (${esc(m.provider_id)})</option>`;
      }),
      `</optgroup>`,
    ];
    $("mcDockModel").innerHTML = modelOpts.join("");
  }

  // ── TAB 1: Left-to-Right Flow & Stage Map (Zero Overlap!) ──────────────────
  function renderFlowGraph() {
    const live = STATE.liveState || {};
    const mgrId = live.manager || "hermes";
    const mgrLabel = (buildFullRoster().find((a) => a.id === mgrId) || { label: "Hermes" }).label;
    $("mcMgrLabel").textContent = mgrLabel;

    const runs = [...(live.active_runs || []), ...(live.recent_runs || [])];
    const latestRun = runs[0] || null;
    $("mcActiveRunId").textContent = latestRun ? (latestRun.id || latestRun.relay_id || "active") : "ready";
    const doneToday = ((live.recent_runs || []).length) + ((STATE.board && STATE.board.counts && STATE.board.counts.done) || 0);
    $("mcDoneToday").textContent = `${doneToday} completed`;

    const wb = activeWorkbench();
    const roster = buildFullRoster();
    const recentMsgs = (STATE.busMessages || []).slice(0, 12);

    // Build agent activity map from latest run + recent bus messages
    const agentLatest = new Map();
    if (latestRun && Array.isArray(latestRun.agents)) {
      latestRun.agents.forEach((a, idx) => {
        agentLatest.set(a.id || a.agent, {
          hop: idx + 1,
          status: a.status || "done",
          model: a.model || "",
          output: a.summary || a.output || a.thought || "",
          via: a.via || "",
        });
      });
    }
    recentMsgs.forEach((m) => {
      const aid = m.to_agent;
      if (aid && !agentLatest.has(aid)) {
        agentLatest.set(aid, {
          hop: null,
          status: m.status === "failed" ? "failed" : (m.status === "replied" ? "done" : "working"),
          model: (m.reply_meta && m.reply_meta.model) || "",
          output: m.reply || m.text || "",
          via: (m.reply_meta && m.reply_meta.via) || "",
        });
      }
    });

    const stagesHtml = (wb && wb.stages && wb.stages.length)
      ? wb.stages.map((s) => `
          <div class="mc-stage-node" data-stage-file="${esc(s.name)}/CONTEXT.md">
            <div class="mc-stage-name">📁 ${esc(s.name)}/</div>
            <div class="mc-stage-st">status: ${esc(s.status)} ${s.has_output ? "· output/" : ""}${s.check ? ` · check: ${esc(s.check)}` : ""}</div>
          </div>`).join("")
      : `<div class="mc-stage-node" data-open-wb="1">
           <div class="mc-stage-name">📄 ${esc(wb ? wb.name : "No Workbench")}</div>
           <div class="mc-stage-st">${wb && wb.icm_ready ? "AGENTS.md + CONTEXT.md ready" : "Click to scaffold ICM stages"}</div>
         </div>`;

    const modeName = (STATE.routes && STATE.routes.mode) || "model_routes";
    const activeCards = roster.map((a, idx) => {
      const info = agentLatest.get(a.id) || {};
      const cls = a.standby ? "standby" : (info.status === "working" ? "active" : info.status === "failed" ? "failed" : "");
      const hopNum = info.hop || (idx + 1);
      return `<div class="mc-node ${cls}" data-flow-agent="${esc(a.id)}">
        <div class="mc-node-head">
          <span><span class="mc-ac-dot" style="display:inline-block;margin-right:6px;background:${esc(a.accent || "#8b5cf6")}"></span>${esc(a.label)}</span>
          <span class="mc-hop-badge">${a.standby ? "SIGN IN" : `#${hopNum}`}</span>
        </div>
        <div class="mc-node-meta">${esc(info.via || a.category_label || "Agent")}${info.model ? ` · ${esc(String(info.model).slice(0, 26))}` : ""}</div>
        ${info.output ? `<div class="mc-node-out">${esc(String(info.output).slice(0, 150))}</div>` : ""}
      </div>`;
    }).join("");

    $("mcFlowCols").innerHTML = `
      <div class="mc-flow-col" data-col="owner">
        <div class="mc-flow-col-title">1. Owner &amp; Triggers</div>
        <div class="mc-node" id="mcNodeOwner">
          <div class="mc-node-head"><span>👤 Command Input</span><span class="mc-pill violet">LIVE</span></div>
          <div class="mc-node-meta">${latestRun ? esc(String(latestRun.prompt || "").slice(0, 120)) : "Dispatch a task below or click ⚡ Relay Test to watch live directional delegation."}</div>
        </div>
        <div class="mc-node" data-open-tab="kanban">
          <div class="mc-node-head"><span>📋 Kanban Queue</span><span class="mc-pill subtle">${(STATE.board && STATE.board.counts && STATE.board.counts.todo) || 0} todo</span></div>
          <div class="mc-node-meta">Auto-pulls queued cards into isolated ICM workspaces.</div>
        </div>
      </div>

      <div class="mc-flow-col" data-col="manager">
        <div class="mc-flow-col-title">2. Manager &amp; Routing</div>
        <div class="mc-node manager" id="mcNodeManager">
          <div class="mc-node-head"><span>👑 ${esc(mgrLabel)}</span><span class="mc-pill green">MGR</span></div>
          <div class="mc-node-meta">Plans delegations, routes by tier (${esc(modeName)}), injects <code>AGENTS.md</code>, and audits final results.</div>
        </div>
        <div class="mc-node" data-open-tab="kanban">
          <div class="mc-node-head"><span>⚡ Active Routes</span><span class="mc-pill subtle">${Object.keys((STATE.routes && STATE.routes.model_routes) || {}).length} tiers</span></div>
          <div class="mc-node-meta">fast · balanced · deep · gemini · local</div>
        </div>
      </div>

      <div class="mc-flow-col" data-col="agents">
        <div class="mc-flow-col-title">3. Specialist Fleet (${roster.length} Agents)</div>
        ${activeCards}
      </div>

      <div class="mc-flow-col" data-col="workbench">
        <div class="mc-flow-col-title">4. ICM Workbench &amp; Repo</div>
        <div class="mc-node" id="mcNodeWb" data-open-tab="workbench">
          <div class="mc-node-head"><span>🗂 ${esc(wb ? wb.name : "Workbench")}</span><span class="mc-pill ${wb && wb.icm_ready ? "green" : "subtle"}">${wb && wb.icm_ready ? "ICM" : "DIR"}</span></div>
          <div class="mc-node-meta">${wb && wb.is_git ? `Git: <code>${esc(wb.branch)}</code> (${wb.dirty_count} changed)` : "Plain folder workbench"}</div>
        </div>
        ${stagesHtml}
      </div>
    `;

    // Wire clicks
    $("mcFlowCols").querySelectorAll("[data-flow-agent]").forEach((el) => {
      el.addEventListener("click", () => {
        STATE.inspectAgent = el.dataset.flowAgent;
        renderFleet();
        renderRightInspector();
      });
    });
    $("mcFlowCols").querySelectorAll("[data-open-tab]").forEach((el) => {
      el.addEventListener("click", () => switchTab(el.dataset.openTab));
    });
    $("mcFlowCols").querySelectorAll("[data-stage-file]").forEach((el) => {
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
    if (!canvas || !svg) return;
    const cRect = canvas.getBoundingClientRect();
    const w = Math.max(canvas.scrollWidth, cRect.width);
    const h = Math.max(canvas.scrollHeight, cRect.height);
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;

    const ptRight = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.right - cRect.left + canvas.scrollLeft, y: r.top - cRect.top + canvas.scrollTop + r.height / 2 };
    };
    const ptLeft = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - cRect.left + canvas.scrollLeft, y: r.top - cRect.top + canvas.scrollTop + r.height / 2 };
    };
    const curve = (a, b, color, width = 1.6, dash = "") => {
      const mx = (a.x + b.x) / 2;
      return `<path d="M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}" fill="none" stroke="${color}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ""} opacity="0.65" />`;
    };

    const paths = [];
    const owner = $("mcNodeOwner");
    const mgr = $("mcNodeManager");
    const wbNode = $("mcNodeWb");
    if (owner && mgr) paths.push(curve(ptRight(owner), ptLeft(mgr), "#a855f7", 2.2));

    const agentNodes = $("mcFlowCols").querySelectorAll("[data-flow-agent]");
    agentNodes.forEach((an) => {
      const isAct = an.classList.contains("active");
      const isStandby = an.classList.contains("standby");
      if (mgr) paths.push(curve(ptRight(mgr), ptLeft(an), isAct ? "#34d399" : (isStandby ? "#fbbf24" : "#38bdf8"), isAct ? 2.4 : 1.2, isStandby ? "4 4" : ""));
      if (wbNode && !isStandby) paths.push(curve(ptRight(an), ptLeft(wbNode), isAct ? "#34d399" : "#6366f1", isAct ? 2.0 : 0.9, "3 4"));
    });

    svg.innerHTML = paths.join("");
  }

  // ── TAB 2: Persistent Kanban & Model/Profile Routes ────────────────────────
  function renderKanbanAndRoutes() {
    const cfg = STATE.routes || { mode: "model_routes", model_routes: {}, profile_routes: {} };
    document.querySelectorAll("[data-rmode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.rmode === cfg.mode);
    });

    const grid = $("mcRoutesGrid");
    if (cfg.mode === "profile_routes") {
      grid.innerHTML = Object.entries(cfg.profile_routes || {}).map(([k, v]) => `
        <div class="mc-route-card">
          <div class="mc-route-card-title"><span>🎯 ${esc(v.label || k)}</span><span class="mc-pill violet">${esc(v.agent)}</span></div>
          <div class="mc-route-card-desc">${esc(v.instructions || "").slice(0, 110)}</div>
          <select class="mc-select sm" data-prof-tier="${esc(k)}">
            ${Object.keys(cfg.model_routes || {}).map((t) => `<option value="${esc(t)}" ${v.model_route === t ? "selected" : ""}>Tier: ${esc(t)}</option>`).join("")}
          </select>
        </div>`).join("");
      grid.querySelectorAll("[data-prof-tier]").forEach((sel) => {
        sel.addEventListener("change", async () => {
          const pk = sel.dataset.profTier;
          const res = await apiPost("/api/agents/delegation/routes", { profile_routes: { [pk]: { model_route: sel.value } } });
          if (res.data.ok) { STATE.routes = res.data; toast(`Updated profile '${pk}' → ${sel.value} tier`); }
        });
      });
    } else {
      grid.innerHTML = Object.entries(cfg.model_routes || {}).map(([k, v]) => `
        <div class="mc-route-card">
          <div class="mc-route-card-title"><span>⚡ ${esc(v.label || k)}</span><span class="mc-pill subtle">${esc(k)}</span></div>
          <div class="mc-route-card-desc">${esc(v.description || "")}</div>
          <input class="mc-input xs" data-mroute="${esc(k)}" value="${esc(v.model || "")}" title="Press Enter to save model for tier '${esc(k)}'" />
        </div>`).join("");
      grid.querySelectorAll("[data-mroute]").forEach((inp) => {
        inp.addEventListener("change", async () => {
          const mk = inp.dataset.mroute;
          const res = await apiPost("/api/agents/delegation/routes", { model_routes: { [mk]: { model: inp.value.trim() } } });
          if (res.data.ok) { STATE.routes = res.data; renderDockOptions(); toast(`Saved route '${mk}' → ${inp.value.trim()}`); }
        });
      });
    }

    const cols = (STATE.board && STATE.board.columns) || {};
    const colMeta = [
      ["todo", "Backlog / To Do"],
      ["running", "Running"],
      ["review", "Check / Airlock"],
      ["done", "Done"],
      ["failed", "Failed"],
    ];
    $("mcKanbanBoard").innerHTML = colMeta.map(([key, title]) => {
      const items = cols[key] || [];
      return `<div class="mc-kcol">
        <div class="mc-kcol-head"><span>${esc(title)}</span><span class="mc-count">${items.length}</span></div>
        ${items.length === 0 ? `<div style="font-size:11px;color:var(--muted);padding:6px 0">Empty</div>` : items.map((t) => `
          <div class="mc-kcard">
            <div class="mc-kcard-title">${esc(t.label || t.title)}</div>
            <div class="mc-kcard-tags">
              <span class="mc-pill subtle">${esc(t.agent || "auto")}</span>
              ${t.model_route ? `<span class="mc-pill violet">⚡ ${esc(t.model_route)}</span>` : ""}
              ${t.profile_route ? `<span class="mc-pill green">🎯 ${esc(t.profile_route)}</span>` : ""}
              ${t.goal ? `<span class="mc-pill amber">GOAL r${t.rounds || 0}</span>` : ""}
            </div>
            ${t.summary || t.error ? `<div class="mc-kcard-sum">${esc(t.error || t.summary)}</div>` : ""}
            <div class="mc-kcard-actions">
              ${key !== "running" && key !== "todo" ? `<button class="mc-btn xs" data-kmove="${esc(t.id)}" data-kst="todo">↻ Re-run</button>` : ""}
              ${key !== "review" && key !== "running" ? `<button class="mc-btn xs" data-kmove="${esc(t.id)}" data-kst="review">✓ Review</button>` : ""}
              ${key !== "done" ? `<button class="mc-btn xs accent" data-kmove="${esc(t.id)}" data-kst="done">Done</button>` : ""}
              <button class="mc-btn xs ghost" data-kmove="${esc(t.id)}" data-kst="delete">✕</button>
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

  // ── TAB 3: Workbench, ICM Architect & Git CLI Studio ───────────────────────
  async function renderWorkbenchSelectorAndFiles() {
    const wb = activeWorkbench();
    if (!wb) {
      $("mcWbFileTree").innerHTML = `<div style="padding:10px;color:var(--muted)">Create or open a workbench above.</div>`;
      return;
    }
    $("mcWbPathSmall").textContent = wb.path || "";
    $("mcWbPathSmall").title = wb.path || "";

    // Load file tree and Git CLI status independently so file tree paints instantly
    apiGet(`/api/workbenches/${encodeURIComponent(wb.id)}/files`)
      .then((filesRes) => {
        const files = (filesRes && filesRes.files) || [];
        $("mcWbFileTree").innerHTML = files.map((f) => {
          const pad = 6 + (f.depth || 0) * 10;
          if (f.type === "dir") {
            return `<div class="mc-fitem dir" style="padding-left:${pad}px">📁 ${esc(f.path.split("/").pop())}</div>`;
          }
          const isAct = f.path === STATE.activeFilePath;
          return `<div class="mc-fitem ${isAct ? "active" : ""}" style="padding-left:${pad}px" data-fpath="${esc(f.path)}">📄 ${esc(f.path.split("/").pop())}</div>`;
        }).join("");

        $("mcWbFileTree").querySelectorAll("[data-fpath]").forEach((el) => {
          el.addEventListener("click", () => openWorkbenchFile(el.dataset.fpath));
        });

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
    $("mcWbFileTree").querySelectorAll("[data-fpath]").forEach((el) => {
      el.classList.toggle("active", el.dataset.fpath === relPath);
    });
  }

  function renderGitBox(g) {
    if (!g || !g.is_git) {
      $("mcGitBranch").textContent = "not git";
      $("mcGitStatusBox").textContent = "Not a Git repository yet.\nClick 'git init' to enable branches, diffs, commits, and isolated per-agent Git worktrees.";
      return;
    }
    $("mcGitBranch").textContent = g.branch || "HEAD";
    const lines = [
      `Branch: ${g.branch}  (branches: ${(g.branches || []).join(", ")})`,
      `Worktrees (${(g.worktrees || []).length}):`,
      ...(g.worktrees || []).map((w) => `  • [${w.branch || "detached"}] ${w.path}`),
      "",
      `Working Tree (${(g.status_lines || []).length} changes):`,
      ...((g.status_lines || []).length ? g.status_lines.slice(0, 20).map((s) => "  " + s) : ["  (clean)"]),
      "",
      "Recent Commits:",
      ...(g.commits || []).map((c) => "  " + c),
    ];
    $("mcGitStatusBox").textContent = lines.join("\n");
  }

  // ── TAB 4: Clean Non-Overlapping Holo Office ───────────────────────────────
  function renderHoloOffice() {
    const svg = $("mcHoloSvg");
    if (!svg) return;
    const roster = buildFullRoster();
    const cx = 480, cy = 260, rx = 340, ry = 175;
    const parts = [
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="rgba(139,92,246,0.22)" stroke-width="1.5" stroke-dasharray="5 6" />`,
      `<ellipse cx="${cx}" cy="${cy}" rx="98" ry="60" fill="rgba(139,92,246,0.16)" stroke="#a855f7" stroke-width="2" />`,
      `<text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">MGR · HERMES</text>`,
      `<text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#a5b4fc" font-size="11">ASSIMILIS 3 CORE</text>`,
    ];
    roster.forEach((a, i) => {
      const ang = (i / Math.max(1, roster.length)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(ang) * rx;
      const y = cy + Math.sin(ang) * ry;
      const stroke = a.standby ? "#fbbf24" : (a.accent || "#38bdf8");
      parts.push(`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${stroke}" stroke-opacity="0.28" stroke-width="1.3" ${a.standby ? 'stroke-dasharray="4 4"' : ""} />`);
      parts.push(`<g data-holo-aid="${esc(a.id)}" style="cursor:pointer">
        <rect x="${x - 66}" y="${y - 22}" width="132" height="44" rx="10" fill="#0d1426" stroke="${stroke}" stroke-width="1.6" ${a.standby ? 'stroke-dasharray="4 3"' : ""} />
        <text x="${x}" y="${y - 3}" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">${esc(a.label)}</text>
        <text x="${x}" y="${y + 13}" text-anchor="middle" fill="${a.standby ? "#fde68a" : "#6ee7b7"}" font-size="10">${a.standby ? "SIGN IN" : "READY"}</text>
      </g>`);
    });
    svg.innerHTML = parts.join("");
    svg.querySelectorAll("[data-holo-aid]").forEach((g) => {
      g.addEventListener("click", () => {
        STATE.inspectAgent = g.getAttribute("data-holo-aid");
        renderFleet();
        renderRightInspector();
      });
    });
  }

  // ── Right Inspector (Stream, Split Compare, Agent Bus, Airlock) ────────────
  function renderRightInspector() {
    $("mcInspectAgentLabel").textContent = STATE.inspectAgent || "All Agents";
    $("mcAirlockBadge").textContent = String((STATE.airlock || []).length);

    const filt = (ev) => {
      if (!STATE.inspectAgent) return true;
      const hay = `${ev.agent || ""} ${ev.from_agent || ""} ${ev.to_agent || ""}`.toLowerCase();
      return hay.includes(STATE.inspectAgent.toLowerCase());
    };

    const evs = STATE.streamEvents.filter(filt).slice(-60).reverse();
    $("mcRightStream").innerHTML = evs.length
      ? evs.map((e) => `<div class="mc-ev ${esc(e.cls || "")}">
          <div class="mc-ev-head"><strong>${esc(e.title)}</strong><span>${esc(e.time)}</span></div>
          <div class="mc-ev-body">${esc(e.body)}</div>
        </div>`).join("")
      : `<div style="color:var(--muted);padding:12px">Live SSE connected. Dispatch a task or click <strong>⚡ Relay Test</strong> to stream real-time agent thoughts, tool calls, and handoffs here.</div>`;

    // Multi-Agent Split View
    const pinned = [...STATE.pinnedSplit];
    $("mcRightSplit").innerHTML = pinned.length
      ? `<div class="mc-split-grid">${pinned.map((aid) => {
          const items = STATE.streamEvents.filter((e) => `${e.agent || ""} ${e.to_agent || ""}`.toLowerCase().includes(aid.toLowerCase())).slice(-3).reverse();
          const lastBus = (STATE.busMessages || []).find((m) => m.to_agent === aid);
          const body = items.length ? items.map((x) => `[${x.time}] ${x.body}`).join("\n---\n") : (lastBus ? (lastBus.reply || lastBus.text) : "No events yet for this agent.");
          return `<div class="mc-split-card">
            <div class="mc-ev-head"><strong>🤖 ${esc(aid)}</strong><span class="mc-pill subtle">pinned</span></div>
            <div class="mc-ev-body">${esc(String(body || "").slice(0, 600))}</div>
          </div>`;
        }).join("")}</div>`
      : `<div style="color:var(--muted);padding:12px">Click <strong>+ Split</strong> on 1–4 agents in the left rail to watch their live output side-by-side.</div>`;

    // Agent Bus
    const msgs = (STATE.busMessages || []).filter(filt).slice(0, 30);
    $("mcRightBus").innerHTML = msgs.length
      ? msgs.map((m) => `<div class="mc-ev ${m.status === "failed" ? "error" : "done"}">
          <div class="mc-ev-head"><strong>${esc(m.from_agent)} → ${esc(m.to_agent)}</strong><span>${esc(m.status)}</span></div>
          <div class="mc-ev-body">${esc(String(m.reply || m.error || m.text || "").slice(0, 420))}</div>
        </div>`).join("")
      : `<div style="color:var(--muted);padding:12px">No bus messages yet.</div>`;

    // Airlock Approvals
    const air = STATE.airlock || [];
    $("mcRightAirlock").innerHTML = air.length
      ? air.map((a) => `<div class="mc-ev handoff">
          <div class="mc-ev-head"><strong>🛡 ${esc(a.agent || "Agent")}</strong><span>${esc(a.status || "pending")}</span></div>
          <div class="mc-ev-body">${esc(a.summary || a.action || JSON.stringify(a))}</div>
          <div style="margin-top:6px;display:flex;gap:6px">
            <button class="mc-btn xs accent" data-air-id="${esc(a.id)}" data-air-op="approve">Approve</button>
            <button class="mc-btn xs danger" data-air-id="${esc(a.id)}" data-air-op="reject">Reject</button>
          </div>
        </div>`).join("")
      : `<div style="color:var(--muted);padding:12px">Airlock clear — no pending human-in-the-loop approvals.</div>`;

    $("mcRightAirlock").querySelectorAll("[data-air-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await apiPost("/api/agents/delegation/airlock", { op: btn.dataset.airOp, id: btn.dataset.airId });
        loadAll();
      });
    });
  }

  function pushStreamEvent(title, body, { cls = "", agent = "", from_agent = "", to_agent = "" } = {}) {
    STATE.streamEvents.push({
      title,
      body: String(body || "").slice(0, 1200),
      cls,
      agent,
      from_agent,
      to_agent,
      time: new Date().toLocaleTimeString(),
    });
    if (STATE.streamEvents.length > 150) STATE.streamEvents.shift();
    renderRightInspector();
  }

  // ── Live SSE Stream ────────────────────────────────────────────────────────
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
        renderHeader();
        renderFlowGraph();
        return;
      }
      if (type === "handoff.peer") {
        pushStreamEvent(`⚡ Handoff: ${d.from_label || d.from_agent} → ${d.to_label || d.to_agent}`, d.task || "", { cls: "handoff", from_agent: d.from_agent, to_agent: d.to_agent });
      } else if (type === "agent.thought" || type === "agent.delta") {
        pushStreamEvent(`🧠 ${d.agent_label || d.agent || "Agent"}`, d.thought || d.delta || d.text || "", { agent: d.agent });
      } else if (type === "run.completed" || type === "agent.done") {
        pushStreamEvent(`✓ ${d.agent_label || d.agent || "Run"} Done`, d.final_summary || d.summary || d.output || "Completed", { cls: "done", agent: d.agent });
        loadAll();
      } else if (type === "run.error" || type === "agent.error") {
        pushStreamEvent(`✕ ${d.agent || "Error"}`, d.error || "Failed", { cls: "error", agent: d.agent });
        loadAll();
      } else {
        pushStreamEvent(type, d.summary || d.message || d.prompt || JSON.stringify(d).slice(0, 260), { agent: d.agent || "" });
      }
    };
    ["snapshot", "run.started", "run.completed", "run.error", "agent.started", "agent.thought", "agent.delta", "agent.done", "agent.error", "handoff.peer"].forEach((t) => {
      es.addEventListener(t, (ev) => handle(t, ev.data));
    });
  }

  // ── Tabs & Actions Wiring ──────────────────────────────────────────────────
  function switchTab(tabId) {
    document.querySelectorAll(".mc-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".mc-pane").forEach((p) => p.classList.remove("active"));
    const map = { flow: "mcTabFlow", kanban: "mcTabKanban", workbench: "mcTabWorkbench", holo: "mcTabHolo" };
    const pane = $(map[tabId]);
    if (pane) pane.classList.add("active");
    if (tabId === "flow") requestAnimationFrame(drawFlowBeams);
    if (tabId === "workbench") renderWorkbenchSelectorAndFiles();
  }

  function showWbDrawer(html, onBind) {
    const host = $("mcWbModalHost");
    host.innerHTML = html + `<button id="mcDrawerClose" class="mc-btn xs ghost">✕</button>`;
    host.hidden = false;
    $("mcDrawerClose").addEventListener("click", () => { host.hidden = true; });
    if (onBind) onBind(host);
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
        if (res.data.ok) { STATE.routes = res.data; renderKanbanAndRoutes(); renderFlowGraph(); toast(`Routing mode → ${b.dataset.rmode}`); }
      });
    });

    $("mcClearInspectBtn").addEventListener("click", () => { STATE.inspectAgent = ""; renderFleet(); renderRightInspector(); });
    $("mcBtnRefresh").addEventListener("click", () => { loadAll(); toast("Refreshed live state"); });
    window.addEventListener("resize", () => requestAnimationFrame(drawFlowBeams));

    // Active Workbench switch
    $("mcWbSelect").addEventListener("change", async () => {
      const id = $("mcWbSelect").value;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(id)}/activate`, {});
      if (res.data.ok) {
        STATE.activeWbId = id;
        STATE.activeFilePath = "";
        await loadAll();
        toast(`Active workbench: ${(activeWorkbench() || {}).name}`);
      }
    });

    // Kill switch
    $("mcBtnKill").addEventListener("click", async () => {
      const res = await apiPost("/api/agents/delegation/emergency-stop", { clear: STATE.emergencyLocked });
      STATE.emergencyLocked = !STATE.emergencyLocked;
      renderHeader();
      toast(STATE.emergencyLocked ? "EMERGENCY STOP ENGAGED — all active runs frozen" : "Operations resumed");
      if (res.data) loadAll();
    });

    // Standup buttons
    const runStandup = async () => {
      toast("Requesting executive standup from Manager…");
      const res = await apiPost("/api/agents/delegation/standup", { question: "Give a crisp Mission Control status standup across our fleet and active workbench." });
      pushStreamEvent("🎙 Manager Standup", (res.data && (res.data.report || res.data.text || res.data.summary)) || JSON.stringify(res.data), { cls: "done", agent: "hermes" });
    };
    $("mcBtnStandup").addEventListener("click", runStandup);
    $("mcHoloStandupBtn").addEventListener("click", runStandup);

    // Quick Walk-Test from Flow tab
    $("mcBtnWalkQuick").addEventListener("click", () => { switchTab("workbench"); triggerIcm("walk_test"); });

    // 10-Agent Sequential Relay Test
    $("mcBtnRelay").addEventListener("click", async () => {
      const model = $("mcDockModel").value || "@openai-codex:gpt-6-luna";
      toast("Starting full multi-agent sequential count relay (1 → N)… Watch Live Stream!", 5000);
      pushStreamEvent("⚡ Relay Started", `Running sequential 1..N count relay with model=${model || "default"}`, { cls: "handoff" });
      const res = await apiPost("/api/agents/delegation/relay", {
        manager: "hermes",
        model,
        context: "Triggered from Assimilis 3 Mission Control.",
      });
      if (res.data && res.data.ok) {
        pushStreamEvent(`✓ Relay ${res.data.passed_hops}/${res.data.total_hops} Passed`, res.data.manager_report || res.data.audit_digest || "", { cls: "done", agent: "hermes" });
        toast(`Relay finished: ${res.data.passed_hops}/${res.data.total_hops} passed!`);
      } else {
        pushStreamEvent("✕ Relay Error", (res.data && res.data.error) || "Relay failed", { cls: "error" });
      }
      loadAll();
    });

    // Kanban Add Form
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
        toast("Card queued on persistent Kanban board!");
      } else {
        toast(res.data.error || "Could not add card");
      }
    });

    // Workbench: New ICM / Clone / Register / Export / Import / Share
    $("mcWbNewBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dWbName" class="mc-input sm" placeholder="Workspace name (e.g. Ace Surfaces)" />
        <select id="dWbForm" class="mc-select sm">
          <option value="pipeline">Sequential Pipeline (01 → 02 → 03)</option>
          <option value="record-library">Record Library (_shared + records/)</option>
          <option value="knowledge-bundle">Knowledge Bundle (sources/claims/synthesis)</option>
          <option value="context-map">Context Map (domains + playbooks)</option>
          <option value="system-map">System Map (architecture + execution)</option>
        </select>
        <input id="dWbDesc" class="mc-input sm" style="min-width:220px" placeholder="One-line mission / goal..." />
        <label class="mc-check"><input type="checkbox" id="dWbGit" checked /> git init</label>
        <button id="dWbGo" class="mc-btn sm accent">Create ICM Workspace</button>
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
            await loadAll();
            toast(`Created ICM workspace: ${res.data.workbench.name}`);
          } else toast(res.data.error || "Failed");
        });
      });
    });

    $("mcWbCloneBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dGitUrl" class="mc-input sm" style="min-width:300px" placeholder="https://github.com/owner/repo.git" />
        <input id="dGitName" class="mc-input sm" placeholder="Display name (optional)" />
        <label class="mc-check"><input type="checkbox" id="dGitIcm" /> Add ICM AGENTS.md if missing</label>
        <button id="dGitGo" class="mc-btn sm accent">Clone Repo</button>
      `, () => {
        $("dGitGo").addEventListener("click", async () => {
          toast("Cloning Git repository…");
          const res = await apiPost("/api/workbenches", {
            name: $("dGitName").value,
            git_url: $("dGitUrl").value,
            scaffold_icm: $("dGitIcm").checked,
          });
          if (res.data.ok) {
            $("mcWbModalHost").hidden = true;
            STATE.activeFilePath = "";
            await loadAll();
            toast(`Cloned repo: ${res.data.workbench.name}`);
          } else toast(res.data.error || "Clone failed");
        });
      });
    });

    $("mcWbRegisterBtn").addEventListener("click", () => {
      showWbDrawer(`
        <input id="dRegPath" class="mc-input sm" style="min-width:300px" placeholder="C:\\Users\\shaki\\Desktop\\MyProject" />
        <input id="dRegName" class="mc-input sm" placeholder="Display name" />
        <label class="mc-check"><input type="checkbox" id="dRegIcm" /> Scaffold missing ICM files</label>
        <button id="dRegGo" class="mc-btn sm accent">Register Folder</button>
      `, () => {
        $("dRegGo").addEventListener("click", async () => {
          const res = await apiPost("/api/workbenches", {
            name: $("dRegName").value,
            path: $("dRegPath").value,
            scaffold_icm: $("dRegIcm").checked,
          });
          if (res.data.ok) {
            $("mcWbModalHost").hidden = true;
            STATE.activeFilePath = "";
            await loadAll();
            toast(`Registered: ${res.data.workbench.name}`);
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
        const res = await apiPost("/api/workbenches/import-zip", {
          name: file.name.replace(/\.zip$/i, ""),
          zip_base64: String(reader.result || ""),
          ensure_icm: true,
        });
        if (res.data.ok) {
          STATE.activeFilePath = "";
          await loadAll();
          toast(`Imported ZIP (${res.data.extracted_files} files) → ${res.data.workbench.name}`);
        } else toast(res.data.error || "ZIP import failed");
      };
      reader.readAsDataURL(file);
      ev.target.value = "";
    });

    $("mcWbShareBtn").addEventListener("click", () => {
      const wb = activeWorkbench();
      if (!wb) return;
      showWbDrawer(`
        <span>Share <strong>${esc(wb.name)}</strong>:</span>
        <select id="dShMode" class="mc-select sm">
          <option value="shared">Shared Workbench</option>
          <option value="clone">Per-Person Clone</option>
        </select>
        <select id="dShPerm" class="mc-select sm">
          <option value="read">Read-Only</option>
          <option value="write">Read + Write</option>
        </select>
        <button id="dShGo" class="mc-btn sm accent">Generate Link</button>
        <input id="dShOut" class="mc-input sm" style="min-width:260px" readonly placeholder="Share URL appears here..." />
      `, () => {
        $("dShGo").addEventListener("click", async () => {
          const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/share`, {
            mode: $("dShMode").value,
            permission: $("dShPerm").value,
          });
          if (res.data.ok && res.data.share) {
            const fullUrl = window.location.origin + res.data.share.url_path;
            $("dShOut").value = fullUrl;
            try { await navigator.clipboard.writeText(fullUrl); } catch (_) {}
            toast("Share link generated & copied!");
          }
        });
      });
    });

    // ICM Actions
    const triggerIcm = async (action) => {
      const wb = activeWorkbench();
      if (!wb) return;
      const box = $("mcIcmOutput");
      box.hidden = false;
      box.textContent = `Running icm-architect ${action} on ${wb.name}…`;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/icm`, { action });
      if (action === "walk_test" && res.data.checks) {
        const lines = [
          `ICM Walk-Test Score: ${res.data.score} (${res.data.ok ? "PASS" : "NEEDS FIX"})`,
          ...res.data.checks.map((c) => `  [${c.ok ? "PASS" : "MISS"}] ${c.check}: ${c.detail}`),
        ];
        if (res.data.viz) lines.push("", "Folder Graph (viz.py):", res.data.viz);
        box.textContent = lines.join("\n");
      } else {
        box.textContent = (res.data.stdout || res.data.stderr || JSON.stringify(res.data, null, 2)).trim();
      }
      if (action === "scaffold") await loadAll();
    };
    document.querySelectorAll("[data-icm]").forEach((b) => b.addEventListener("click", () => triggerIcm(b.dataset.icm)));

    // Save edited markdown file
    $("mcSaveFileBtn").addEventListener("click", async () => {
      const wb = activeWorkbench();
      if (!wb || !STATE.activeFilePath) return;
      const res = await apiPost(`/api/workbenches/${encodeURIComponent(wb.id)}/file`, {
        path: STATE.activeFilePath,
        content: $("mcFileEditor").value,
      });
      if (res.data.ok) {
        toast(`Saved ${STATE.activeFilePath} (${res.data.bytes} bytes)`);
        renderWorkbenchSelectorAndFiles();
      } else toast(res.data.error || "Save failed");
    });

    // Git CLI buttons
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
      if (d && d.ok) $("mcGitStatusBox").textContent = d.diff || "(No unstaged diff)";
    });
    $("mcGitWorktreeBtn").addEventListener("click", async () => {
      const agent = STATE.inspectAgent || "coder";
      const d = await runGit({ op: "worktree_add", agent, branch_slug: "task-" + Math.random().toString(36).slice(2, 6) });
      if (d && d.ok) { toast(`Created isolated worktree: ${d.branch}`); renderWorkbenchSelectorAndFiles(); }
    });
    $("mcGitCommitBtn").addEventListener("click", async () => {
      const msg = $("mcGitCommitMsg").value.trim();
      if (!msg) return toast("Enter a commit message first");
      const d = await runGit({ op: "commit", message: msg });
      if (d && d.ok) { $("mcGitCommitMsg").value = ""; toast("Committed cleanly!"); renderWorkbenchSelectorAndFiles(); }
    });
    $("mcGitPushBtn").addEventListener("click", async () => {
      const d = await runGit({ op: "push" });
      if (d && d.ok) toast("Pushed to remote!");
    });

    // Bottom Dock Dispatch
    const doDispatch = async () => {
      const prompt = $("mcDockPrompt").value.trim();
      if (!prompt) return;
      const target = $("mcDockTarget").value || "auto";
      const model = $("mcDockModel").value || "";
      const useWb = $("mcDockUseWb").checked;
      $("mcDockPrompt").value = "";

      const payload = {
        prompt,
        model,
        workbench_id: useWb ? STATE.activeWbId : "",
        source: "mission-control",
      };
      if (target.startsWith("profile:")) payload.profile_route = target;
      else if (target !== "auto") payload.agents = [target];

      pushStreamEvent("🚀 Dispatched", `[target=${target} | model=${model || "default"}] ${prompt}`, { cls: "handoff" });
      const res = await apiPost("/api/agents/delegation/run", payload);
      if (res.data && res.data.ok) {
        toast(`Run started: ${res.data.run_id || "live"}`);
      } else {
        toast((res.data && res.data.error) || "Dispatch failed");
      }
    };
    $("mcDockDispatch").addEventListener("click", doDispatch);
    $("mcDockPrompt").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); doDispatch(); }
    });
  }

  bindEvents();
  connectStream();
  loadAll();
})();
