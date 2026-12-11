(function () {
  "use strict";
  const HOST_ID = "assimilisBookHologramWidget";

  function chunkText(text, size = 340) {
    const clean = String(text || "").trim();
    if (!clean) return ["Empty page."];
    const pages = [];
    for (let i = 0; i < clean.length; i += size) {
      pages.push(clean.slice(i, i + size));
    }
    return pages.length ? pages : ["Empty page."];
  }

  const DEFAULT_PAGES = [
    { title: "ASSIMILIS 3 · LIVING OS", body: "This 3D Book Hologram is a live hot-loaded addon from server/addons/book-hologram/.\n\nDrop any new hologram, canvas object, or plugin into data/addons/<name>/ and Assimilis loads it immediately — zero .exe rebuilds!" },
    { title: "HOW TO SUMMON MORE", body: "Ask Assimilis in chat:\n\"Create a new 3D hologram addon in data/addons/solar-system/ using POST /api/addons/create\"\n\nRefresh or click Reload Addons and it appears live in your Desktop App." },
    { title: "ICM WORKBENCH SYNC", body: "Switch your active ICM Workbench in /delegation and click Sync to flip through your repo's AGENTS.md, CONTEXT.md, and OPINION.md as holographic pages." },
    { title: "11-AGENT SWARM", body: "Hermes · Antigravity · Codex · OpenCode · OpenMausBot · T3 Code · Bot HQ · Open Design · Bot Kit · Companion · Claude Code.\n\nOne native app window. Zero browser tabs." },
  ];

  async function loadWorkbenchBook() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const wbs = await fetch("/api/workbenches", { credentials: "same-origin", signal: ctrl.signal }).then((r) => r.json());
      clearTimeout(t);
      const active = (wbs.workbenches || []).find((w) => w.id === wbs.active_id) || (wbs.workbenches || [])[0];
      if (!active) return DEFAULT_PAGES;
      const files = ["AGENTS.md", "CONTEXT.md", "OPINION.md"];
      const spreads = [];
      for (const f of files) {
        const res = await fetch(`/api/workbenches/${encodeURIComponent(active.id)}/file?path=${encodeURIComponent(f)}`, { credentials: "same-origin" }).then((r) => r.json()).catch(() => null);
        if (res && res.ok && res.content) {
          const chunks = chunkText(res.content, 300);
          chunks.slice(0, 4).forEach((c, idx) => spreads.push({ title: `${active.name} · ${f} (${idx + 1})`, body: c }));
        }
      }
      if (spreads.length >= 2) return spreads;
    } catch (_) {}
    return DEFAULT_PAGES;
  }

  function openBookHologram() {
    const existing = document.getElementById(HOST_ID);
    if (existing) { existing.remove(); return; }

    let pages = DEFAULT_PAGES.slice();
    let idx = 0;

    const el = document.createElement("div");
    el.id = HOST_ID;
    el.className = "ah-book-shell";
    el.innerHTML = `
      <div class="ah-book-bar" id="ahBookDrag">
        <span>📖 3D BOOK HOLOGRAM · LIVE ADDON</span>
        <div style="display:flex;gap:6px">
          <button class="ah-book-btn" id="ahBookSync" title="Reload pages from active ICM Workbench">↻ Sync</button>
          <button class="ah-book-btn" id="ahBookClose" title="Close hologram">✕</button>
        </div>
      </div>
      <div class="ah-book-stage">
        <div class="ah-book-3d">
          <div class="ah-book-page left">
            <div class="ah-book-ch" id="ahBookLTitle"></div>
            <div class="ah-book-txt" id="ahBookLBody"></div>
          </div>
          <div class="ah-book-spine"></div>
          <div class="ah-book-page right" id="ahBookRPage">
            <div class="ah-book-ch" id="ahBookRTitle"></div>
            <div class="ah-book-txt" id="ahBookRBody"></div>
          </div>
        </div>
        <div class="ah-book-glow-base"></div>
        <div class="ah-book-controls">
          <button class="ah-book-btn" id="ahBookPrev">◀ Prev</button>
          <span id="ahBookIdx" style="font-size:11px;color:#94a3b8"></span>
          <button class="ah-book-btn" id="ahBookNext">Next ▶</button>
        </div>
      </div>
    `;
    document.body.appendChild(el);

    function paint(flip) {
      const L = pages[idx] || { title: "END", body: "" };
      const R = pages[idx + 1] || { title: "FIN", body: "End of holographic volume." };
      el.querySelector("#ahBookLTitle").textContent = L.title;
      el.querySelector("#ahBookLBody").textContent = L.body;
      el.querySelector("#ahBookRTitle").textContent = R.title;
      el.querySelector("#ahBookRBody").textContent = R.body;
      el.querySelector("#ahBookIdx").textContent = `Pages ${idx + 1}-${Math.min(idx + 2, pages.length)} of ${pages.length}`;
      if (flip) {
        const rp = el.querySelector("#ahBookRPage");
        rp.classList.remove("flipping");
        void rp.offsetWidth;
        rp.classList.add("flipping");
      }
    }

    el.querySelector("#ahBookClose").onclick = () => el.remove();
    el.querySelector("#ahBookPrev").onclick = () => { if (idx >= 2) { idx -= 2; paint(true); } };
    el.querySelector("#ahBookNext").onclick = () => { if (idx + 2 < pages.length) { idx += 2; paint(true); } };
    el.querySelector("#ahBookSync").onclick = async () => { pages = await loadWorkbenchBook(); idx = 0; paint(true); };

    // Draggable titlebar
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    const bar = el.querySelector("#ahBookDrag");
    bar.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      const r = el.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
      el.style.right = "auto"; el.style.bottom = "auto";
      el.style.left = ox + "px"; el.style.top = oy + "px";
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      el.style.left = Math.max(8, ox + (e.clientX - sx)) + "px";
      el.style.top = Math.max(8, oy + (e.clientY - sy)) + "px";
    });
    window.addEventListener("mouseup", () => { dragging = false; });

    paint(false);
    // Sync active ICM Workbench AGENTS.md/CONTEXT.md in background without blocking instant open
    loadWorkbenchBook().then((loaded) => {
      if (!document.getElementById(HOST_ID)) return;
      pages = loaded;
      paint(false);
    });
  }

  if (window.AssimilisAddons && window.AssimilisAddons.register) {
    window.AssimilisAddons.register({
      id: "book-hologram",
      name: "3D Book Hologram",
      kind: "hologram",
      icon: "📖",
      open: openBookHologram,
    });
  }
  window.openAssimilisBookHologram = openBookHologram;
})();
