(() => {
  'use strict';
  if (window.parent !== window && window.frameElement?.hasAttribute('data-eden-app')) return;
  // Chappa "red channel" matrix: falling 1s and 0s behind the interface.
  if (window.__chappaMatrix) return; window.__chappaMatrix = true;

  const canvas = document.createElement('canvas');
  canvas.id = 'chappa-matrix';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed', inset: '0', width: '100%', height: '100%',
    zIndex: '0', pointerEvents: 'none', opacity: '0.5'
  });
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FONT = 15, GLYPHS = '01';
  let cols = 0, drops = [], w = 0, h = 0, raf = 0;

  function resize() {
    w = canvas.width = Math.floor(innerWidth * devicePixelRatio);
    h = canvas.height = Math.floor(innerHeight * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    cols = Math.ceil(innerWidth / FONT);
    drops = Array.from({ length: cols }, () => Math.random() * -50);
  }

  function frame() {
    // translucent black wash leaves fading trails
    ctx.fillStyle = 'rgba(12, 8, 11, 0.12)';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.font = FONT + 'px ui-monospace, "Cascadia Mono", Consolas, monospace';
    for (let i = 0; i < cols; i++) {
      const x = i * FONT, y = drops[i] * FONT;
      const ch = GLYPHS[(Math.random() * GLYPHS.length) | 0];
      // lead glyph bright, trail crimson
      ctx.fillStyle = Math.random() > 0.975 ? '#ffd0d6' : '#ff475c';
      ctx.fillText(ch, x, y);
      if (y > innerHeight && Math.random() > 0.975) drops[i] = Math.random() * -20;
      drops[i] += 0.5 + Math.random() * 0.4;
    }
    raf = requestAnimationFrame(frame);
  }

  resize();
  addEventListener('resize', resize);
  if (reduced) {
    // one static dim pass, no animation
    ctx.fillStyle = 'rgba(12,8,11,1)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.font = FONT + 'px monospace'; ctx.fillStyle = 'rgba(255,71,92,0.25)';
    for (let i = 0; i < cols; i++) for (let j = 0; j < innerHeight / FONT; j += 2) ctx.fillText(GLYPHS[(Math.random() * 2) | 0], i * FONT, j * FONT);
  } else {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(frame);
    });
    raf = requestAnimationFrame(frame);
  }
})();
