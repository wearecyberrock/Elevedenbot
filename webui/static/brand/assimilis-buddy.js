/* Assimilis buddy: the floating character (owner, 2026-11-14). It is the Assimilis icon: the seven arms burst into
   the magenta eye and its pixel cloud, then grow back, again and again (tentacles > eye > tentacles …). The owner
   chose the icon and the eye only; the mascot is not part of the floating character.

     const buddy = AssimilisBuddy.mount(host, { size: 120 });
     buddy.setMode('tentacles' | 'eye');   buddy.setThinking(true);   buddy.next();   buddy.wake();
     opts.isVisible: () => boolean, an extra "may I animate" check (a hide toggle); opts.onMode(mode) on each change;
     opts.cycle: false keeps it still until told otherwise.

   Needs AssimilisLogo (assimilis-logo-live.js) loaded first. Plain script, no network, CSP "script-src 'self'" safe.
   Respects prefers-reduced-motion (a still icon, no cycling) and stops scheduling frames while hidden. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisBuddy) return;
  const HOLD = { tentacles: 6000, eye: 3600 };   // the eye lasts as long as the logo's burst-and-reform
  const ORDER = ['tentacles', 'eye'];
  let counter = 0;

  function mount(host, opts) {
    opts = opts || {};
    if (!host || !window.AssimilisLogo) return null;
    const size = opts.size || 120;
    const visible = () => !document.hidden && host.isConnected && (!opts.isVisible || opts.isVisible());
    const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
    host.classList.add('assimilis-buddy');
    if (!host.style.width) host.style.width = size + 'px';
    if (!host.style.height) host.style.height = size + 'px';
    const logo = window.AssimilisLogo.mount(host, {
      idPrefix: 'buddy' + (++counter), firstDispersionAt: 9999, dispersionEvery: 9999, isVisible: visible
    });

    let mode = 'tentacles', step = 0, timer = 0, thinking = false;
    function show(next) {
      mode = next;
      host.dataset.mode = mode;
      if (logo) { logo.wake(); if (mode === 'eye') logo.triggerDispersion(); }
      if (opts.onMode) try { opts.onMode(mode); } catch (_) {}
    }
    function schedule() {
      clearTimeout(timer);
      if (opts.cycle === false || reduced()) return;
      // Thinking: the eye comes round sooner and its pixel cloud moves faster.
      const wait = thinking ? (mode === 'eye' ? 2400 : 900) : (HOLD[mode] || 4000);
      timer = setTimeout(() => { if (!visible()) { schedule(); return; } next(); }, wait);
    }
    function next() {
      step = (step + 1) % ORDER.length;
      show(ORDER[step]);
      schedule();
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (logo) logo.wake(); schedule(); } });

    show(opts.start === 'eye' ? 'eye' : 'tentacles');
    step = ORDER.indexOf(mode);
    schedule();
    return {
      setMode(m) { if (!HOLD[m]) return; step = ORDER.indexOf(m); show(m); schedule(); },
      next,
      setThinking(b) { thinking = !!b; if (logo) logo.setThinking(thinking); if (thinking && mode !== 'eye') { step = 1; show('eye'); } schedule(); },
      wake() { if (logo) logo.wake(); schedule(); },
      get mode() { return mode; }
    };
  }

  window.AssimilisBuddy = { mount };
})();
