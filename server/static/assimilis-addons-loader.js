/* Assimilis 3 — Native Addons & Hologram Bridge (zero floating buttons; registers straight into native HOLO & OBJECTS systems) */
(function () {
  "use strict";
  if (window.AssimilisAddons) return;

  const loadedScripts = new Set();
  const registry = new Map();

  function registerIntoNative(addon) {
    if (!addon || !addon.id) return;
    registry.set(addon.id, addon);
    // Rule 12: Hologram addons ALWAYS register into Assimilis's native HOLO system (Three.js WebGL holo3d + HOLO sidebar tab)
    if (addon.kind === "hologram" && addon.spec && window.AssimilisHoloObjects && typeof window.AssimilisHoloObjects.registerAddonHologram === "function") {
      window.AssimilisHoloObjects.registerAddonHologram(addon.id, addon.name || addon.id, addon.spec);
    }
  }

  async function fetchAndLoad() {
    try {
      const res = await fetch("/api/addons", { credentials: "same-origin" }).then((r) => r.json());
      const addons = (res && res.addons) || [];
      for (const a of addons) {
        if (!a.enabled) continue;
        registerIntoNative(a);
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
    } catch (_) {}
  }

  window.AssimilisAddons = {
    register: registerIntoNative,
    list: () => [...registry.values()],
    reload: fetchAndLoad,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fetchAndLoad);
  } else {
    fetchAndLoad();
  }
})();
