/* Assimilated: the layer Assimilis adds on top of the open-source apps it runs (OpenCode, Open Design), injected by
   nginx (sub_filter) without changing their code (owner, 2026-11-14).

   * Appearance: follows the Assimilis theme (dark unless the person chose light). Apps that only ship a light
     theme get a careful dark rendering; media keeps its real colours.
   * The Assimilis live logo roams over the app as an overlay (the arms turning into the eye), never blocking a
     click. A small "Assimilated" chip in the corner hides or shows it; the choice is remembered in this browser.
   * Respects prefers-reduced-motion (the logo parks in the corner, still) and stops moving while the tab is hidden.
   * Upstream names, notices and licences stay as they are. */
(function () {
  'use strict';
  if (window.__assimilisAssimilated || window.top !== window) return;
  window.__assimilisAssimilated = true;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  };
  // nginx names the app on the script tag (data-app); the path is the fallback.
  const me = document.currentScript;
  const app = (me && me.dataset.app) || (/^\/(design|projects)\b/.test(location.pathname) ? 'Open Design' : 'OpenCode');

  // ── Appearance ────────────────────────────────────────────────────────────────────────────────────────────
  const chosen = (store.get('hermes-theme') || 'dark').toLowerCase();
  const dark = chosen === 'light' ? false : chosen === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
  const root = document.documentElement;
  root.dataset.assimilisTheme = dark ? 'dark' : 'light';
  if (dark) {
    // Hints most apps understand (class, data attribute, colour scheme, the common stored theme keys).
    root.classList.add('dark'); root.dataset.theme = 'dark'; root.style.colorScheme = 'dark';
    ['theme', 'color-theme', 'od-theme', 'opencode-theme-mode'].forEach((k) => { if (!store.get(k)) store.set(k, 'dark'); });
  }
  function luminance(color) {
    const m = String(color).match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return null;
    if (m.length > 3 && Number(m[3]) === 0) return null;      // transparent
    const [r, g, b] = m.slice(0, 3).map((v) => Number(v) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function checkDark() {
    if (!dark || !document.body || root.classList.contains('assimilis-force-dark')) return;   // once on, it stays
    const bg = luminance(getComputedStyle(document.body).backgroundColor) ?? luminance(getComputedStyle(root).backgroundColor);
    if (bg !== null && bg > 0.6) root.classList.add('assimilis-force-dark');
  }

  // ── Overlay: the live logo roaming over the app ─────────────────────────────────────────────────────────────
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hidden = store.get('assimilis-overlay') === 'off';
  let el = null, chip = null, ctrl = null, raf = 0;
  const pos = { x: 0, y: 0, tx: 0, ty: 0, t: 0, last: 0 };

  function newTarget() {
    const m = 90, w = innerWidth, h = innerHeight;
    pos.tx = m + Math.random() * Math.max(10, w - 2 * m);
    pos.ty = m + Math.random() * Math.max(10, h - 2 * m);
  }
  function place() { el.style.transform = `translate(${(pos.x - 36).toFixed(1)}px, ${(pos.y - 36).toFixed(1)}px)`; }
  function step(now) {
    raf = 0;
    if (hidden || document.hidden || reduced()) return;
    const dt = Math.min(0.05, (now - (pos.last || now)) / 1000); pos.last = now; pos.t += dt;
    const dx = pos.tx - pos.x, dy = pos.ty - pos.y, d = Math.hypot(dx, dy);
    if (d < 12) newTarget();
    const speed = 38;                                               // px a second: a slow wander
    pos.x += (dx / (d || 1)) * speed * dt + Math.sin(pos.t * 1.3) * 0.25;
    pos.y += (dy / (d || 1)) * speed * dt + Math.cos(pos.t * 1.1) * 0.25;
    place();
    raf = requestAnimationFrame(step);
  }
  function park() { pos.x = innerWidth - 64; pos.y = innerHeight - 96; place(); }
  function resume() {
    if (!el) return;
    el.hidden = hidden;
    chip.setAttribute('aria-pressed', hidden ? 'false' : 'true');
    chip.title = hidden ? 'Show the Assimilis overlay' : 'Hide the Assimilis overlay';
    if (hidden) return;
    if (ctrl) ctrl.wake();
    if (reduced()) { park(); return; }
    if (!raf) { pos.last = 0; raf = requestAnimationFrame(step); }
  }
  function build() {
    if (el || !document.body) return;
    el = document.createElement('div');
    el.className = 'assimilis-overlay'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="assimilis-overlay-logo"></div>';
    chip = document.createElement('button');
    chip.type = 'button'; chip.className = 'assimilis-chip';
    chip.innerHTML = '<span class="assimilis-chip-dot"></span>' + app + ' \u00b7 assimilated';
    chip.addEventListener('click', () => { hidden = !hidden; store.set('assimilis-overlay', hidden ? 'off' : 'on'); resume(); });
    document.body.append(el, chip);
    pos.x = innerWidth * 0.7; pos.y = innerHeight * 0.3; newTarget(); place();
    if (window.AssimilisBuddy && window.AssimilisLogo) {
      // The floating character: the icon's arms turn into the eye, and the eye's pixels into the mascot, and back.
      ctrl = window.AssimilisBuddy.mount(el.firstChild, {
        assetBase: '/assimilis-brand/', size: 72, isVisible: () => !hidden && !document.hidden
      });
    } else if (window.AssimilisLogo) {
      ctrl = window.AssimilisLogo.mount(el.firstChild, {
        idPrefix: 'assimLogo', firstDispersionAt: 2, dispersionEvery: 6,
        isVisible: () => !hidden && !document.hidden
      });
    }
    resume();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  addEventListener('resize', () => { if (pos.tx > innerWidth || pos.ty > innerHeight) newTarget(); });

  function start() { build(); checkDark(); setTimeout(checkDark, 1500); setTimeout(checkDark, 5000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
