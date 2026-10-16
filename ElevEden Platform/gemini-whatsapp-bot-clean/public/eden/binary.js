/* A single, viewport-sized Chappa backdrop. Never reads input or sends requests. */
(() => {
  'use strict';
  if (window.top !== window.self || document.getElementById('eden-binary')) return;
  const canvas = document.createElement('canvas');
  canvas.id = 'eden-binary';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: '0', opacity: '.34',
  });
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  document.body.prepend(canvas);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = 0, time = 0, width = 0, height = 0, streams = [];
  function paint() {
    ctx.clearRect(0, 0, width, height);
    ctx.font = '13px ui-monospace, Consolas, monospace';
    streams.forEach(stream => {
      const head = (stream.start + time * stream.speed) % (height + 140);
      for (let row = 0; row < 7; row++) {
        const y = head - row * 20;
        const bit = (stream.seed + row + Math.floor(time * 2.5)) % 2;
        ctx.fillStyle = row ? `rgba(255,55,83,${.62 - row * .075})` : '#ff9aaa';
        ctx.fillText(String(bit), stream.x, y);
      }
    });
  }
  function resize() {
    width = innerWidth; height = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.ceil(width * dpr); canvas.height = Math.ceil(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    streams = Array.from({ length: Math.ceil(width / 32) }, (_, i) => ({
      x: i * 32 + 9, start: 60 + Math.random() * height,
      speed: 18 + Math.random() * 20, seed: i % 2,
    }));
    paint();
  }
  function frame(now) {
    raf = 0;
    if (now - last >= 80) { time += Math.min((now - last) / 1000, .12); last = now; paint(); }
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    cancelAnimationFrame(raf); raf = 0;
    const body = document.body;
    const active = body.dataset.hudState
      ? body.dataset.hudMode === 'chappa'
      : body.dataset.edenMode === 'chappa';
    canvas.hidden = !active || body.dataset.lowPower === 'true';
    const editing = !!document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
      !!document.querySelector('#core[data-paused=true],#chappa-core-slot[data-paused=true]');
    const animate = !canvas.hidden && !document.hidden && !motion.matches && !editing;
    canvas.dataset.animated = String(animate);
    if (!canvas.hidden && !document.hidden) paint();
    if (animate) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  resize(); sync();
  addEventListener('resize', () => { resize(); sync(); });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', () => queueMicrotask(sync));
  motion.addEventListener('change', sync);
  new MutationObserver(sync).observe(document.body, {
    attributes: true, subtree: true,
    attributeFilter: ['data-hud-state', 'data-hud-mode', 'data-low-power', 'data-paused'],
  });
})();
