/* Assimilis V2: the arc reactor in place of the eye (AGENTS.md: no eye, no mascot).
 *
 * Same API as V1's eye (window.AssimilisEye.mount(host, opts) -> { setThinking, setMood, look, setStyle, setMode,
 * wake, reboot, mode, style, thinking, mood, running }), so every place that mounted the eye now shows the reactor
 * with no other change. Thinking spins it faster; listening and speaking pulse its core. Respects reduced motion and
 * stops animating while the page is hidden (CSS animations pause with the tab).
 */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;
  const STYLE_ID = 'assimilis-reactor-style';
  const CSS = `
.as-reactor{display:block;width:100%;height:100%;overflow:visible}
.as-reactor .r-glow{fill:var(--holo,#c77dff);opacity:.18;filter:blur(5px)}
.as-reactor .r-ring{fill:none;stroke:var(--holo,#c77dff);stroke-width:2;stroke-dasharray:14 6;transform-origin:32px 32px;animation:asRxSpin 9s linear infinite}
.as-reactor .r-ring2{stroke:var(--holo-2,#ff3fa4);stroke-width:1.5;stroke-dasharray:3 5;animation-duration:6s;animation-direction:reverse}
.as-reactor .r-coils rect{fill:var(--holo,#c77dff);opacity:.8}
.as-reactor .r-coils{transform-origin:32px 32px;animation:asRxSpin 24s linear infinite reverse}
.as-reactor .r-core{fill:#fff;stroke:var(--holo-2,#ff3fa4);stroke-width:2;transform-origin:32px 32px}
.as-reactor[data-thinking="1"] .r-ring{animation-duration:1.6s}
.as-reactor[data-thinking="1"] .r-ring2{animation-duration:1.1s}
.as-reactor[data-mood="listening"] .r-core{animation:asRxPulse 1.1s ease-in-out infinite}
.as-reactor[data-mood="speaking"] .r-core{animation:asRxPulse .45s ease-in-out infinite}
@keyframes asRxSpin{to{transform:rotate(360deg)}}
@keyframes asRxPulse{50%{transform:scale(1.2)}}
@media (prefers-reduced-motion:reduce){.as-reactor *{animation:none!important}}`;

  function ensureStyle(doc) {
    if (!doc || typeof doc.getElementById !== 'function' || typeof doc.createElement !== 'function') return;
    if (doc.getElementById(STYLE_ID)) return;
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }
  function svg(lite) {
    const coils = Array.from({ length: 8 }, (_, i) =>
      `<rect x="29" y="9" width="6" height="9" rx="1.5" transform="rotate(${i * 45} 32 32)"/>`).join('');
    return `<svg class="as-reactor" viewBox="0 0 64 64" aria-hidden="true">${lite ? '' : '<circle class="r-glow" cx="32" cy="32" r="20"/>'}`
      + '<circle class="r-ring" cx="32" cy="32" r="28"/><circle class="r-ring r-ring2" cx="32" cy="32" r="22"/>'
      + `<g class="r-coils">${coils}</g><circle class="r-core" cx="32" cy="32" r="8"/></svg>`;
  }

  function mount(host, opts) {
    opts = opts || {};
    const doc = host.ownerDocument || (typeof document !== 'undefined' ? document : null);
    ensureStyle(doc);
    host.innerHTML = svg(opts.look === 'lite');
    const el = host.firstElementChild || { dataset: {} };
    let thinking = false, mood = '', style = opts.look || 'orb';
    const sync = () => { el.dataset.thinking = thinking ? '1' : '0'; el.dataset.mood = mood; };
    sync();
    return {
      mode: 'reactor',
      setMode() {},
      setThinking(b) { thinking = !!b; sync(); },
      setMood(name) { mood = String(name || ''); sync(); },
      look() {},
      setStyle(s) { style = s || style; },
      get style() { return style; },
      get thinking() { return thinking; },
      get mood() { return mood; },
      get running() { return true; },
      wake() {},
      reboot() {}
    };
  }

  window.AssimilisEye = { mount };
})();
