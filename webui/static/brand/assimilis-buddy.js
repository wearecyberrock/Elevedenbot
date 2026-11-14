/* Assimilis buddy: the floating character (owner, 2026-11-14). It is the Assimilis icon whose seven arms turn into
   the magenta eye and its pixel cloud, and the eye's pixels gather into the pixel mascot; then back again:
   tentacles > eye > mascot > eye > tentacles … (AGENTS.md section 6: same arms, colours, eye and mouth).

     const buddy = AssimilisBuddy.mount(host, { assetBase: 'brand/', size: 120, cycle: true });
     buddy.setMode('tentacles' | 'eye' | 'mascot');   buddy.setThinking(true);   buddy.next();   buddy.wake();
     opts.isVisible: () => boolean, an extra "may I animate" check (a hide toggle); opts.onMode(mode) on each change.

   Needs AssimilisLogo (assimilis-logo-live.js) loaded first. Plain script, no network, CSP "script-src 'self'" safe.
   Respects prefers-reduced-motion (a still logo, no cycling) and stops scheduling frames while hidden. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisBuddy) return;
  const COLOURS = ['#3d8c6e', '#52b58f', '#3d8c6e', '#e61478', '#6fd3a5'];
  const HOLD = { tentacles: 6000, eye: 2200, mascot: 6500 };
  const ORDER = ['tentacles', 'eye', 'mascot', 'eye'];
  let counter = 0;

  function mount(host, opts) {
    opts = opts || {};
    if (!host) return null;
    const base = opts.assetBase || 'brand/';
    const size = opts.size || 120;
    const id = 'buddy' + (++counter);
    const visible = () => !document.hidden && host.isConnected && (!opts.isVisible || opts.isVisible());
    const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
    host.classList.add('assimilis-buddy');
    host.style.position = host.style.position || 'relative';
    host.style.width = host.style.width || size + 'px';
    host.style.height = host.style.height || size + 'px';
    host.innerHTML = `<div class="ab-logo" style="position:absolute;inset:0;transition:opacity .45s ease,transform .6s cubic-bezier(.3,.7,.3,1)"></div>
      <img class="ab-mascot" alt="" draggable="false" src="${base}assimilis-mascot-animated.svg" style="visibility:hidden;position:absolute;inset:6%;width:88%;height:88%;opacity:0;transform:scale(.55);transition:opacity .5s ease,transform .7s cubic-bezier(.2,1.4,.4,1);image-rendering:pixelated;pointer-events:none">
      <canvas class="ab-pixels" style="position:absolute;inset:-25%;width:150%;height:150%;pointer-events:none"></canvas>`;
    const logoEl = host.querySelector('.ab-logo');
    const mascotEl = host.querySelector('.ab-mascot');
    const canvas = host.querySelector('.ab-pixels');
    const ctx = canvas.getContext('2d');
    const logo = window.AssimilisLogo ? window.AssimilisLogo.mount(logoEl, {
      idPrefix: id, firstDispersionAt: 9999, dispersionEvery: 9999,
      isVisible: () => visible() && mode !== 'mascot'
    }) : null;

    let mode = 'tentacles', step = 0, timer = 0, raf = 0, thinking = false;
    const parts = [];

    // A burst of pixels between the eye and the mascot's body (gather = inwards to the mascot, scatter = outwards).
    function burst(kind) {
      const W = canvas.width = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
      const H = canvas.height = Math.round(canvas.clientHeight * (window.devicePixelRatio || 1));
      if (!W || !H) return;
      parts.length = 0;
      const cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.32;
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * Math.PI * 2, d = r * (0.15 + Math.random() * 0.85);
        const body = [cx + Math.cos(a) * d * 0.6, cy + Math.sin(a) * d * 0.75];       // a point on the mascot's body
        const eye = [cx + (Math.random() - 0.5) * r * 0.25, cy + (Math.random() - 0.5) * r * 0.25];
        const out = [cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 1.35];
        const [from, to] = kind === 'gather' ? [Math.random() < 0.5 ? eye : out, body] : [body, Math.random() < 0.5 ? eye : out];
        parts.push({ from, to, s: (2 + Math.random() * 3) * (window.devicePixelRatio || 1), c: COLOURS[i % COLOURS.length], delay: Math.random() * 0.25 });
      }
      const t0 = performance.now();
      cancelAnimationFrame(raf);
      const frame = (now) => {
        const t = (now - t0) / 800;
        ctx.clearRect(0, 0, W, H);
        let alive = false;
        parts.forEach((p) => {
          const u = Math.min(1, Math.max(0, (t - p.delay) / (1 - p.delay)));
          if (u < 1) alive = true;
          const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          const x = p.from[0] + (p.to[0] - p.from[0]) * e, y = p.from[1] + (p.to[1] - p.from[1]) * e;
          ctx.globalAlpha = kind === 'gather' ? 1 - u * 0.9 : 0.25 + (1 - u) * 0.75;
          ctx.fillStyle = p.c;
          ctx.fillRect(Math.round(x), Math.round(y), Math.round(p.s), Math.round(p.s));
        });
        if (alive && visible()) raf = requestAnimationFrame(frame);
        else ctx.clearRect(0, 0, W, H);
      };
      raf = requestAnimationFrame(frame);
    }

    function show(next) {
      const prev = mode;
      mode = next;
      host.dataset.mode = mode;
      if (mode === 'mascot') {
        if (!reduced()) burst('gather');
        logoEl.style.opacity = '0'; logoEl.style.transform = 'scale(.35)';
        mascotEl.style.visibility = 'visible'; mascotEl.style.opacity = '1'; mascotEl.style.transform = 'scale(1)';
      } else {
        if (prev === 'mascot' && !reduced()) burst('scatter');
        mascotEl.style.opacity = '0'; mascotEl.style.transform = 'scale(.55)';
        setTimeout(() => { if (mode !== 'mascot') mascotEl.style.visibility = 'hidden'; }, 700);   // its SVG animation rests
        logoEl.style.opacity = '1'; logoEl.style.transform = 'scale(1)';
        if (logo) { logo.wake(); if (mode === 'eye') logo.triggerDispersion(); }
      }
      if (opts.onMode) try { opts.onMode(mode); } catch (_) {}
    }

    function schedule() {
      clearTimeout(timer);
      if (opts.cycle === false || reduced() || thinking) return;
      timer = setTimeout(() => { if (!visible()) { schedule(); return; } next(); }, HOLD[mode] || 4000);
    }
    function next() {
      step = (step + 1) % ORDER.length;
      show(ORDER[step]);
      schedule();
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (logo) logo.wake(); schedule(); } });

    show(opts.start || 'tentacles');
    schedule();
    return {
      setMode(m) { if (!HOLD[m]) return; step = ORDER.indexOf(m); show(m); schedule(); },
      next,
      // Thinking: the eye, held (the pixel cloud keeps moving) until the answer is ready.
      setThinking(b) { thinking = !!b; if (logo) logo.setThinking(thinking); if (thinking) { step = 1; show('eye'); } schedule(); },
      // Wake after the page's own hide toggle comes back on.
      wake() { if (logo) logo.wake(); schedule(); },
      get mode() { return mode; }
    };
  }

  window.AssimilisBuddy = { mount };
})();
