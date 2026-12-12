/* Assimilis external connections (`window.AssimilisConnections`).
 *
 * One list of everything Assimilis reaches OUTSIDE itself, for the Delegation views (Mission Control's fleet and Flow,
 * and the World Delegation object / HUD): the MCP servers in Hermes's config (live status and tool count from
 * GET /api/mcp/servers) and the saved External Objects (GET /api/world/external?health=1). An MCP server and an
 * External Object with the same id are one connection (e.g. Assimilis Design: its MCP plus its gallery app).
 *
 * Each connection: { id, name, kinds: ["mcp"|"app"], state: "connected"|"offline"|"off", tools, note }
 * Disabled MCP servers are left out; they are not connections. Nothing here is written: read-only GETs.
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || window.AssimilisConnections) return;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Friendly names where the config key is not the app's name (the Carmic V3 app lives in the carmic-v2 repo).
  const KNOWN_NAMES = { "carmic-v2": "Carmic V3", "carmic": "Carmic V3", "assimilis-design": "Assimilis Design" };
  function prettyName(id) {
    if (KNOWN_NAMES[id]) return KNOWN_NAMES[id];
    return String(id || "").split(/[-_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  // The external mark: a plug with an arrow leaving the box, on the same 24px / 1.6 stroke grid as the agent icons.
  const EXTERNAL_PATH =
    '<path d="M9 3.5v3.5M14 3.5v3.5M6.5 7h10v3.5a5 5 0 0 1-10 0z"/><path d="M11.5 15.5v5"/>' +
    '<path d="M15.5 20.5h5v-5M20.5 20.5l-4.5-4.5" stroke-width="1.4"/>';
  function iconSvg(size) {
    const s = Number(size) || 16;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EXTERNAL_PATH}</svg>`;
  }

  function stateLabel(c) {
    if (c.state === "connected") return c.tools ? `${c.tools} tools` : "connected";
    if (c.state === "offline") return "not connected";
    return "off";
  }
  function kindLabel(c) {
    return c.kinds.includes("mcp") && c.kinds.includes("app") ? "MCP + app" : c.kinds.includes("mcp") ? "MCP" : "App";
  }
  function title(c) {
    return `${c.name}: external ${kindLabel(c)} · ${stateLabel(c)}${c.note ? " · " + c.note : ""}`;
  }

  const store = { list: [], loadedAt: 0, error: "" };
  const listeners = new Set();
  let inflight = null;

  // Same base-path rule as assimilis-delegation.js, so this also works when Assimilis is served under /assimilis.
  function apiBase() {
    const b = document.querySelector("base");
    if (b && /static\/?$/.test(b.getAttribute("href") || "")) return new URL("..", b.href).href.replace(/\/$/, "");
    const p = window.location.pathname || "/";
    if (p.startsWith("/assimilis")) return window.location.origin + "/assimilis";
    if (p.includes("/static/")) return window.location.origin + p.slice(0, p.indexOf("/static/"));
    return window.location.origin;
  }

  async function getJson(path) {
    const res = await fetch(apiBase() + path, { credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  }

  function merge(mcp, ext) {
    const byId = new Map();
    (mcp.servers || []).forEach((s) => {
      if (!s || s.enabled === false) return;
      const id = String(s.name || "").toLowerCase();
      if (!id) return;
      const up = s.active === true || s.status === "active";
      byId.set(id, {
        id,
        name: prettyName(id),
        kinds: ["mcp"],
        state: up ? "connected" : "offline",
        tools: Number(s.tool_count || 0),
        note: up ? "" : (s.error || s.status || "not connected"),
      });
    });
    (ext.items || []).forEach((it) => {
      const id = String(it.id || "").toLowerCase();
      if (!id) return;
      const h = it.health || {};
      const appUp = h.state === "ok";
      const prev = byId.get(id);
      if (prev) {
        prev.kinds.push("app");
        prev.name = it.name || prev.name;
        if (!appUp && h.state) prev.note = prev.note || `app ${h.why || "down"}`;
      } else {
        byId.set(id, {
          id,
          name: it.name || prettyName(id),
          kinds: ["app"],
          state: appUp ? "connected" : (h.state ? "offline" : "off"),
          tools: 0,
          note: appUp ? "" : (h.why || ""),
        });
      }
    });
    const order = { connected: 0, offline: 1, off: 2 };
    return [...byId.values()].sort((a, b) => (order[a.state] - order[b.state]) || a.name.localeCompare(b.name));
  }

  async function load() {
    if (inflight) return inflight;
    inflight = (async () => {
      const [mcp, ext] = await Promise.all([
        getJson("/api/mcp/servers").catch((e) => { store.error = String(e.message || e); return {}; }),
        getJson("/api/world/external?health=1").catch(() => ({})),
      ]);
      store.list = merge(mcp, ext);
      store.loadedAt = Date.now();
      listeners.forEach((fn) => { try { fn(store.list); } catch (_) {} });
      return store.list;
    })().finally(() => { inflight = null; });
    return inflight;
  }

  /** Call fn(list) now (if loaded) and after every refresh. Returns an unsubscribe function. */
  function subscribe(fn) {
    listeners.add(fn);
    if (store.loadedAt) { try { fn(store.list); } catch (_) {} }
    return () => listeners.delete(fn);
  }

  let timer = 0;
  /** Load now and keep refreshing while the page is visible (status changes when an app starts or stops). */
  function watch(intervalMs) {
    if (timer) return;
    const every = Math.max(10000, Number(intervalMs) || 30000);
    load();
    timer = setInterval(() => { if (!document.hidden) load(); }, every);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  }

  window.AssimilisConnections = {
    load,
    watch,
    subscribe,
    get list() { return store.list; },
    iconSvg,
    stateLabel,
    kindLabel,
    title,
    esc,
  };
})();
