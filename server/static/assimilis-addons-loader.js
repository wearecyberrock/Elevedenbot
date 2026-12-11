/* Assimilis 3 — Hot-Load Addons, Custom Canvas Objects & 3D Holograms Runtime Loader */
(function () {
  "use strict";
  if (window.AssimilisAddons) return;

  const registry = new Map();
  const loadedScripts = new Set();

  const API = {
    register(addon) {
      if (!addon || !addon.id) return;
      registry.set(addon.id, addon);
      renderLauncher();
    },
    open(id) {
      const a = registry.get(id);
      if (a && typeof a.open === "function") a.open();
    },
    list() {
      return [...registry.values()];
    },
    async reload() {
      await fetchAndLoad();
    },
  };
  window.AssimilisAddons = API;

  let dockEl = null;
  let menuOpen = false;

  function ensureStyles() {
    if (document.getElementById("assimilisAddonsStyle")) return;
    const st = document.createElement("style");
    st.id = "assimilisAddonsStyle";
    st.textContent = `
      .aa-fab-wrap { position: fixed; left: 14px; bottom: 72px; z-index: 9300; font-family: Inter, "Segoe UI", system-ui, sans-serif; }
      .aa-fab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px;
        background: rgba(13, 19, 36, 0.92); border: 1px solid rgba(56, 189, 248, 0.45); color: #e0f2fe;
        font-size: 11.5px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,0.45); backdrop-filter: blur(10px); }
      .aa-fab:hover { border-color: #22d3ee; background: rgba(20, 30, 56, 0.98); }
      .aa-menu { position: absolute; left: 0; bottom: 38px; width: 280px; border-radius: 12px;
        background: rgba(10, 15, 29, 0.97); border: 1px solid rgba(139, 92, 246, 0.4);
        box-shadow: 0 18px 48px rgba(0,0,0,0.65); padding: 10px; display: flex; flex-direction: column; gap: 6px; }
      .aa-menu-head { display: flex; align-items: center; justify-content: space-between; font-size: 10.5px;
        font-weight: 800; letter-spacing: 0.07em; color: #94a3b8; padding-bottom: 4px; border-bottom: 1px solid rgba(148,163,184,0.16); }
      .aa-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px;
        border-radius: 8px; background: rgba(255,255,255,0.04); border: 1px solid rgba(148,163,184,0.15);
        color: #f8fafc; cursor: pointer; font-size: 12px; font-weight: 600; text-align: left; }
      .aa-item:hover { border-color: #22d3ee; background: rgba(34,211,238,0.1); }
      .aa-kind { font-size: 10px; color: #7dd3fc; padding: 1px 6px; border-radius: 999px; background: rgba(34,211,238,0.14); }
    `;
    document.head.appendChild(st);
  }

  function renderLauncher() {
    ensureStyles();
    if (!dockEl) {
      dockEl = document.createElement("div");
      dockEl.className = "aa-fab-wrap";
      document.body.appendChild(dockEl);
    }
    const items = API.list();
    dockEl.innerHTML = `
      ${menuOpen ? `<div class="aa-menu">
        <div class="aa-menu-head">
          <span>ADDONS &amp; HOLOGRAMS (${items.length})</span>
          <button id="aaReloadBtn" style="background:none;border:none;color:#38bdf8;cursor:pointer;font-size:11px">↻ Reload</button>
        </div>
        ${items.length ? items.map((a) => `
          <button class="aa-item" data-aa-open="${a.id}">
            <span>${a.icon || "✨"} ${a.name || a.id}</span>
            <span class="aa-kind">${a.kind || "plugin"}</span>
          </button>`).join("") : `<div style="font-size:11px;color:#94a3b8;padding:4px">No active addons yet.</div>`}
        <div style="font-size:10.5px;color:#64748b;padding-top:4px;border-top:1px solid rgba(148,163,184,0.12)">
          Hot-loaded live from <code>data/addons/</code>
        </div>
      </div>` : ""}
      <button class="aa-fab" id="aaFabBtn" title="Hot-loaded 3D Holograms, Custom Objects & Plugins">🔮 Addons (${items.length})</button>
    `;
    dockEl.querySelector("#aaFabBtn").onclick = () => { menuOpen = !menuOpen; renderLauncher(); };
    const rbtn = dockEl.querySelector("#aaReloadBtn");
    if (rbtn) rbtn.onclick = () => { API.reload(); };
    dockEl.querySelectorAll("[data-aa-open]").forEach((b) => {
      b.onclick = () => { menuOpen = false; renderLauncher(); API.open(b.dataset.aaOpen); };
    });
  }

  async function fetchAndLoad() {
    try {
      const res = await fetch("/api/addons", { credentials: "same-origin" }).then((r) => r.json());
      const addons = (res && res.addons) || [];
      for (const a of addons) {
        if (!a.enabled) continue;
        if (a.css_url && !document.querySelector(`link[data-addon-css="${a.id}"]`)) {
          const lk = document.createElement("link");
          lk.rel = "stylesheet";
          lk.href = a.css_url + "?v=" + Date.now();
          lk.dataset.addonCss = a.id;
          document.head.appendChild(lk);
        }
        if (a.entry_url && !loadedScripts.has(a.id)) {
          loadedScripts.add(a.id);
          const sc = document.createElement("script");
          sc.src = a.entry_url + "?v=" + Date.now();
          sc.async = true;
          document.head.appendChild(sc);
        }
      }
      renderLauncher();
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fetchAndLoad);
  } else {
    fetchAndLoad();
  }
})();
