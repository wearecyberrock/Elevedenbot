(() => {
  "use strict";
  const modes = {
    chappa: {
      label: "CHAPPA MODE",
      colors: {
        blue: "#ff344e",
        violet: "#b51d45",
        cyan: "#ff8794",
        orange: "#ffb07a",
        soft: "#ffadb8",
        ink: "#fff2f4",
      },
      actions: [
        ["Tools", "tools"],
        ["Terminal", "terminal"],
        ["History", "history"],
      ],
    },
    quantgent: {
      label: "QUANTGENT MODE",
      colors: {
        blue: "#3a9bc8",
        violet: "#5878b8",
        cyan: "#63d4dd",
        orange: "#f4a65a",
        soft: "#a2cbd8",
        ink: "#edf8ff",
      },
      actions: [
        ["Trade", "trade"],
        ["Research", "research"],
        ["Journal", "journal"],
      ],
    },
  };
  for (const mount of document.querySelectorAll("[data-eden-specialist]")) {
    const mode = mount.dataset.edenSpecialist,
      config = modes[mode];
    if (!config || !window.EdenCore) continue;
    if (mount.dataset.edenLayout === 'center' && window.EdenStage) { window.EdenStage.create(mount,{mode,config}); continue; }
    const panel = document.createElement("section");
    panel.className = "eden-specialist";
    panel.dataset.mode = mode;
    panel.innerHTML =
      '<button class="eden-specialist-toggle" aria-expanded="true" aria-label="Collapse Eden core">−</button><div class="eden-specialist-core jarvis-core"></div><div class="eden-specialist-copy"><strong>E.D.E.N.</strong><span class="eden-specialist-mode"></span><span class="eden-specialist-status" role="status">Workspace ready</span></div><div class="eden-specialist-actions"></div>';
    mount.append(panel);
    panel.querySelector(".eden-specialist-mode").textContent = config.label;
    const core = window.EdenCore.create(
      panel.querySelector(".eden-specialist-core"),
      { colors: config.colors, label: config.label },
    );
    core.setState("idle", config.label);
    for (const [label, action] of config.actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onclick = () => {
        core.pulse(0.7);
        window.dispatchEvent(
          new CustomEvent("eden-mode-action", { detail: action }),
        );
      };
      panel.querySelector(".eden-specialist-actions").append(button);
    }
    const hello = document.createElement('button');
    hello.type = 'button'; hello.textContent = 'Say hello'; hello.dataset.edenGreet = '';
    hello.setAttribute('aria-label', 'Hear Eden’s welcome');
    panel.querySelector('.eden-specialist-actions').append(hello);
    panel.querySelector(".eden-specialist-toggle").onclick = () => {
      const compact = panel.classList.toggle("compact");
      const b = panel.querySelector(".eden-specialist-toggle");
      b.textContent = compact ? "+" : "−";
      b.setAttribute("aria-expanded", String(!compact));
      b.setAttribute(
        "aria-label",
        compact ? "Expand Eden core" : "Collapse Eden core",
      );
    };
    window.addEventListener("eden:status", (e) => {
      const d = e.detail || {};
      core.setState(d.phase || "idle", d.label || config.label);
      panel.querySelector(".eden-specialist-status").textContent =
        d.message || d.label || "Workspace ready";
    });
    const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
    if (!window.__edenConsole) {
      let saved;
      try {
        saved = JSON.parse(sessionStorage.getItem("eden-morph") || "null");
        sessionStorage.removeItem("eden-morph");
      } catch {}
      if (saved && !reduce)
        panel.animate(
          [
            { opacity: 0.2, transform: "translateY(25px) scale(.75)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
      document.addEventListener("click", (e) => {
        const a = e.target.closest?.("a[href]");
        if (
          !a ||
          e.defaultPrevented ||
          e.button ||
          e.metaKey ||
          e.ctrlKey ||
          a.target === "_blank" ||
          a.hasAttribute("download")
        )
          return;
        let url;
        try {
          url = new URL(a.href, location.href);
        } catch {
          return;
        }
        if (
          url.origin !== location.origin ||
          url.pathname === location.pathname
        )
          return;
        try {
          const r = panel.getBoundingClientRect();
          sessionStorage.setItem(
            "eden-morph",
            JSON.stringify({ from: "corner", x: r.x, y: r.y }),
          );
        } catch {}
        if (!reduce) {
          e.preventDefault();
          panel.animate(
            [
              { opacity: 1, transform: "none" },
              { opacity: 0.2, transform: "translateY(15px) scale(.8)" },
            ],
            { duration: 180, fill: "forwards" },
          );
          setTimeout(() => (location.href = url.href), 180);
        }
      });
    }
    window.addEventListener("pagehide", (e) => {
      if (!e.persisted) core.destroy();
    });
  }
})();
