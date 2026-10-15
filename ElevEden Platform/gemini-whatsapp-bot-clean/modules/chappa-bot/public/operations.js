/* Host-aware controls for the same Chappa app on a Windows laptop or a Linux VPS. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const signal = (phase, message) =>
    window.dispatchEvent(
      new CustomEvent("eden:status", {
        detail: { phase, label: "CHAPPA MODE", message },
      }),
    );
  window.showToast =
    window.showToast ||
    ((message) => {
      let e = $("chappa-notice");
      if (!e) {
        e = document.createElement("div");
        e.id = "chappa-notice";
        e.setAttribute("role", "status");
        document.body.append(e);
      }
      e.textContent = message;
      e.hidden = false;
      clearTimeout(e.timer);
      e.timer = setTimeout(() => (e.hidden = true), 7000);
    });
  const bar = document.createElement("section");
  bar.className = "chappa-host-strip";
  bar.setAttribute("aria-label", "Execution environment");
  const label = document.createElement("strong"),
    summary = document.createElement("span"),
    help = document.createElement("span");
  label.textContent = "Detecting execution host…";
  bar.append(label, summary, help);
  document.querySelector(".top-bar")?.after(bar);
  const iconMap = {
    "fa-terminal": "⌘",
    "fa-magnifying-glass": "⌕",
    "fa-link": "↗",
    "fa-play": "▶",
    "fa-stop": "■",
    "fa-folder": "▱",
    "fa-folder-open": "▱",
    "fa-folder-tree": "▱",
    "fa-sitemap": "⌘",
    "fa-code": "‹›",
    "fa-clock-rotate-left": "◷",
    "fa-bookmark": "◇",
    "fa-shield-halved": "◈",
    "fa-lock": "▣",
    "fa-copy": "⧉",
    "fa-plus": "+",
    "fa-xmark": "×",
    "fa-trash": "⌫",
    "fa-arrow-right": "→",
    "fa-chevron-down": "⌄",
    "fa-chevron-right": "›",
    "fa-bolt": "ϟ",
    "fa-list-check": "☷",
  };
  function localIcons(scope) {
    for (const i of scope.querySelectorAll(
      'i[class*="fa-"]:not([data-local-icon])',
    )) {
      const key = [...i.classList].find((c) => iconMap[c]);
      i.dataset.localIcon = "true";
      i.textContent = key ? iconMap[key] : "·";
      i.setAttribute("aria-hidden", "true");
    }
  }
  localIcons(document);
  new MutationObserver((m) => {
    for (const record of m)
      for (const n of record.addedNodes)
        if (n.nodeType === 1) {
          if (n.matches('i[class*="fa-"]')) {
            n.dataset.localIcon = "true";
            n.textContent =
              iconMap[[...n.classList].find((c) => iconMap[c])] || "·";
            n.setAttribute("aria-hidden", "true");
          }
          localIcons(n);
        }
  }).observe(document.body, { subtree: true, childList: true });
  async function runtime() {
    try {
      const response = await fetch("/api/chappa/runtime");
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Host status unavailable");
      window.ChappaRuntime = data;
      document.body.dataset.chappaHost = data.platform;
      label.textContent = data.label + " · " + data.hostname;
      summary.textContent = data.note;
      $("env-text").textContent =
        data.platform === "win32" ? "Local Windows / WSL" : data.label;
      $("env-badge").title = data.commandWorkspace || data.workspace;
      for (const id of ["open-vscode-btn", "open-win-explorer-btn"]) {
        const b = $(id);
        if (b) {
          b.disabled = !data.desktopActions;
          b.title = data.desktopActions
            ? "Open this directory on the local Windows desktop"
            : "Desktop apps are available when running Chappa locally on Windows. Use Files or an SSH editor for this server.";
        }
      }
      const absent = data.tools.filter((t) =>
        ["missing", "not_configured"].includes(t.state),
      );
      help.textContent =
        data.platform === "win32"
          ? "WSL tools and your Windows desktop actions remain available."
          : data.tools.length -
            absent.length +
            " of " +
            data.tools.length +
            " tool definitions are ready on this host. Unavailable tools show a reason.";
      signal(
        "idle",
        data.platform === "win32"
          ? "Local laptop connected"
          : "Host connected · " + data.hostname,
      );
    } catch (e) {
      label.textContent = "Host status unavailable";
      summary.textContent = e.message;
      signal("error", e.message);
    }
  }
  window.addEventListener("eden-mode-action", (e) => {
    if (e.detail === "tools") {
      $("tool-search")?.focus();
      $("tool-list")?.scrollIntoView({ block: "nearest" });
    }
    if (e.detail === "terminal") {
      $("toggle-raw-view")?.click();
      $("output-panel")?.scrollIntoView({ block: "nearest" });
      $("terminal-cli-input")?.focus();
    }
    if (e.detail === "history") $("view-history-btn")?.click();
    if (e.detail === 'files') $('open-explorer-btn')?.click();
  });
  const socket = window.ChappaSocket;
  if (socket) {
    socket.on("connect", () => signal("idle", "Host connection ready"));
    socket.on("disconnect", () => signal("error", "Host disconnected"));
    socket.on("run_started", (d) =>
      signal(
        "thinking",
        "Running · " + (d.commandLabel || d.toolId || "command"),
      ),
    );
    socket.on("run_completed", (d) =>
      signal(
        d.exitCode === 0 ? "idle" : "error",
        d.exitCode === 0
          ? "Command completed"
          : "Command ended · inspect output",
      ),
    );
  }
  runtime();
})();
