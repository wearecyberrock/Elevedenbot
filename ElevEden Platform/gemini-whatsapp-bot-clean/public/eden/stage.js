(() => {
  "use strict";
  // A shared presentation shell. Existing controls are moved, never cloned;
  // opening/closing a surface does not execute commands or alter trading state.
  const actions = {
    chappa: [
      [
        "tools",
        "Tool library",
        "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
      ],
      ["workspace", "Command desk", "M4 6l6 6-6 6 M13 18h7"],
      ["terminal", "Terminal", "M3 4h18v16H3z M6 8l4 4-4 4 M13 16h5"],
      ["files", "Files", "M3 5h7l2 3h9v12H3z"],
      ["history", "History", "M3 12a9 9 0 1 0 3-6 M3 3v6h6 M12 7v5l3 2"],
      ["ask", "Ask Eden", "M3 4h18v13H9l-6 4z M7 9h10 M7 13h6"],
    ],
    quantgent: [
      ["trade", "Trading desk", "M3 18l5-8 5 3 8-9 M3 21h18"],
      ["research", "Strategy lab", "M12 3l9 9-9 9-9-9z M8 12h8 M12 8v8"],
      ["journal", "Journal", "M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5"],
      [
        "connections",
        "Connections",
        "M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6",
      ],
      ["guide", "Guide", "M4 4h6l2 2 2-2h6v16h-6l-2 2-2-2H4z M12 6v16"],
    ],
  };
  function create(mount, { mode, config }) {
    const stage = document.createElement("section");
    stage.className = "eden-stage";
    stage.dataset.mode = mode;
    stage.dataset.surface = "eden";
    stage.setAttribute("aria-label", "Eden " + mode + " workspace");
    stage.innerHTML =
      '<header class="es-chrome"><a class="es-brand" href="/hub"><span>E</span> ELEV EDEN</a><span class="es-mode"></span><button type="button" class="es-home">Return to Eden</button></header><div class="es-grid"><section class="es-presence"><div class="es-orbit"><span class="es-orbit-line es-orbit-line-a" aria-hidden="true"></span><span class="es-orbit-line es-orbit-line-b" aria-hidden="true"></span><span class="es-coordinate es-coordinate-a" aria-hidden="true">EDEN / CORE</span><span class="es-coordinate es-coordinate-b" aria-hidden="true">INTERFACE / ACTIVE</span><button type="button" class="es-face" data-eden-greet aria-label="Hear Eden’s welcome"><span class="eden-specialist-core"></span></button></div><div class="es-identity"><span class="es-eyebrow"></span><h1>E.D.E.N.</h1><p class="es-status" role="status">Choose a workspace. I’m right here.</p><p class="es-hint"></p></div><nav class="es-actions eden-specialist-actions" aria-label="Eden workspace panels"></nav><div class="es-presence-footer"><button type="button" class="es-hello" data-eden-greet>Say hello, Eden <span aria-hidden="true">◖))</span></button><span class="es-footnote">Your workspace. In focus.</span></div></section><section class="es-panel" hidden aria-labelledby="es-panel-title-' +
      mode +
      '"><header class="es-panel-head"><div><span class="es-eyebrow">WORKSPACE</span><h2 id="es-panel-title-' +
      mode +
      '"></h2></div><div><button type="button" class="es-focus" aria-pressed="false" title="Give this panel more room">Expand panel</button><button type="button" class="es-close" aria-label="Close workspace panel">×</button></div></header><div class="es-panel-body"></div></section></div><footer class="es-footer"><span class="es-footer-mode"></span><span class="es-task-note"></span></footer>';
    mount.append(stage);
    document.body.classList.add("eden-centered");
    const $ = (s) => stage.querySelector(s),
      presence = $(".es-presence"),
      face = $(".es-face"),
      panel = $(".es-panel"),
      body = $(".es-panel-body");
    $(".es-home").hidden = true;
    $(".eden-specialist-core").classList.add("jarvis-core");
    $(".es-mode").textContent = config.label;
    $(".es-eyebrow").textContent =
      mode === "chappa"
        ? "SYSTEMS / SECURITY / OPERATIONS"
        : "MARKETS / RESEARCH / EXECUTION";
    $(".es-hint").textContent =
      mode === "chappa"
        ? "Choose your tools. Let’s get to work."
        : "Charts, research or your next demo session?";
    $(".es-footer-mode").textContent = "EDEN · " + config.label;
    $(".es-task-note").textContent =
      mode === "chappa"
        ? "Closing a panel keeps running commands active."
        : "Closing a panel keeps trading sessions active. Use Stop new entries to halt entries.";
    const core = window.EdenCore.create($(".eden-specialist-core"), {
      colors: config.colors,
      label: config.label,
    });
    core.setState("idle", config.label);
    const surfaces =
      mode === "chappa"
        ? {
            tools: document.querySelector(".app-layout>.sidebar"),
            workspace: document.querySelector(".app-layout>.main-content"),
            history: document.getElementById("history-modal"),
            files: document.getElementById("explorer-modal"),
            presets: document.getElementById("saved-modal"),
          }
        : { workspace: document.querySelector("#desk .shell>main") };
    for (const node of Object.values(surfaces))
      if (node) {
        node.hidden = true;
        node.dataset.edenSurface = "";
        body.append(node);
      }
    if (mode === "chappa")
      document.querySelector(".app-layout")?.classList.add("es-parked");
    let active = "eden",
      returnFocus = null,
      animation = null,
      resizeTimer;
    const reduce = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
    function resize() {
      window.dispatchEvent(new Event("resize"));
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(
        () => window.dispatchEvent(new Event("resize")),
        380,
      );
    }
    function morph(change) {
      const before = face.getBoundingClientRect();
      animation?.cancel();
      face.style.pointerEvents = "";
      change();
      const after = face.getBoundingClientRect();
      if (!reduce() && before.width && after.width) {
        animation = face.animate(
          [
            {
              transform: `translate(${before.x - after.x}px,${before.y - after.y}px) scale(${before.width / after.width})`,
            },
            { transform: "none" },
          ],
          { duration: 440, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
        const moving = animation;
        face.style.pointerEvents = "none";
        const settle = () => {
          if (animation === moving) {
            face.style.pointerEvents = "";
            animation = null;
          }
        };
        moving.onfinish = settle;
        moving.oncancel = settle;
      }
      requestAnimationFrame(resize);
    }
    function setSurface(key) {
      if (key === active && key !== "eden") return;
      if (key === "eden") {
        morph(() => {
          active = "eden";
          stage.dataset.surface = "eden";
          stage.classList.remove("has-panel", "is-focused");
          panel.hidden = true;
          $(".es-home").hidden = true;
          for (const node of Object.values(surfaces))
            if (node) {
              node.hidden = true;
              if (node.classList.contains("modal"))
                node.classList.add("hidden");
            }
        });
        $(".es-focus").setAttribute("aria-pressed", "false");
        $(".es-focus").textContent = "Expand panel";
        $(".es-actions")
          .querySelectorAll("button")
          .forEach((b) => b.setAttribute("aria-expanded", "false"));
        if (returnFocus?.isConnected && returnFocus.getClientRects().length)
          returnFocus.focus({ preventScroll: true });
        else $(".es-actions button")?.focus({ preventScroll: true });
        return;
      }
      const node =
        mode === "chappa"
          ? surfaces[key] || surfaces.workspace
          : surfaces.workspace;
      if (!node) return;
      if (active === "eden") returnFocus = document.activeElement;
      morph(() => {
        active = key;
        stage.dataset.surface = key;
        stage.classList.add("has-panel");
        panel.hidden = false;
        $(".es-home").hidden = false;
        for (const n of Object.values(surfaces)) if (n) n.hidden = n !== node;
      });
      const found = actions[mode].find((a) => a[0] === key);
      body.scrollTop = 0;
      $("#es-panel-title-" + mode).textContent =
        found?.[1] ||
        (key === "presets"
          ? "Saved presets"
          : mode === "chappa"
            ? "Command desk"
            : "Trading desk");
      $(".es-actions")
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute("aria-expanded", String(b.dataset.edenAction === key)),
        );
      if (!reduce())
        panel.animate(
          [
            { opacity: 0.25, transform: "translateX(15px) scale(.99)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 260, easing: "ease-out" },
        );
    }
    function dispatch(action) {
      window.dispatchEvent(
        new CustomEvent("eden-mode-action", { detail: action }),
      );
    }
    function home() {
      if (mode === "quantgent") dispatch("eden");
      else setSurface("eden");
    }
    for (const [action, label, path] of actions[mode]) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.edenAction = action;
      b.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="' +
        path +
        '"></path></svg><span></span><i aria-hidden="true">+</i>';
      b.querySelector("span").textContent = label;
      if (action !== "guide" && action !== "ask") {
        b.setAttribute("aria-expanded", "false");
        b.setAttribute("aria-controls", mode + "-eden-surface");
      }
      b.onclick = () => {
        core.pulse(0.6);
        dispatch(action);
      };
      $(".es-actions").append(b);
    }
    panel.id = mode + "-eden-surface";
    $(".es-close").onclick = home;
    $(".es-home").onclick = home;
    $(".es-focus").onclick = () => {
      morph(() => stage.classList.toggle("is-focused"));
      const focused = stage.classList.contains("is-focused");
      $(".es-focus").setAttribute("aria-pressed", String(focused));
      $(".es-focus").textContent = focused ? "Restore layout" : "Expand panel";
    };
    window.addEventListener("eden:surface", (e) => {
      if (e.detail?.mode === mode) setSurface(e.detail.panel);
    });
    window.addEventListener("eden-mode-action", (e) => {
      if (mode === "chappa" && e.detail === "ask") window.EdenConsole?.open();
      if (
        mode === "chappa" &&
        ["tools", "workspace", "terminal", "files", "history"].includes(
          e.detail,
        )
      )
        setSurface(e.detail);
    });
    if (mode === "chappa") {
      const modalChanges = new MutationObserver((records) => {
        for (const r of records)
          if (
            r.target === surfaces[active] &&
            r.target.classList.contains("hidden")
          )
            setSurface("workspace");
      });
      for (const key of ["history", "files", "presets"])
        if (surfaces[key])
          modalChanges.observe(surfaces[key], {
            attributes: true,
            attributeFilter: ["class"],
          });
      document.addEventListener("click", (e) => {
        if (
          e.target.closest?.(
            ".tool-item:not(.unavailable),#custom-command-tab-btn",
          )
        )
          setSurface("workspace");
        if (e.target.closest?.("#open-explorer-btn")) setSurface("files");
        if (e.target.closest?.("#view-history-btn,#view-audit-btn"))
          setSurface("history");
        if (e.target.closest?.("#view-saved-btn")) setSurface("presets");
        if (e.target.closest?.("#inspect-edit-btn,#inspect-rerun-btn"))
          setSurface("workspace");
        if (
          e.target.closest?.(
            "#history-close-btn,#explorer-close-btn,#saved-close-btn",
          )
        )
          home();
      });
    }
    window.addEventListener("eden:status", (e) => {
      const d = e.detail || {};
      core.setState(d.phase || "idle", config.label);
      $(".es-status").textContent = d.message || d.label || "Workspace ready";
    });
    document.addEventListener("keydown", (e) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        active !== "eden" &&
        !document.querySelector(
          "dialog[open],.modal:not(.hidden):not([data-eden-surface]),.edc-panel:not([hidden])",
        )
      ) {
        e.preventDefault();
        home();
      }
    });
    window.addEventListener("pagehide", (e) => {
      clearTimeout(resizeTimer);
      animation?.cancel();
      if (!e.persisted) core.destroy();
    });
    window.EdenStages = window.EdenStages || {};
    window.EdenStages[mode] = {
      setSurface,
      home,
      get active() {
        return active;
      },
    };
    return window.EdenStages[mode];
  }
  window.EdenStage = { create };
})();
