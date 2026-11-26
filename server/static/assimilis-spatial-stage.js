/* ==========================================================================
   Assimilis Spatial Stage — JARVIS × Agentsar / Spider-Verse 3D Canvas Backdrop
   Renders behind #worldPlane inside #worldViewport:
     - Infinite 3D perspective holographic floor grid synced to pan / zoom / tilt
     - Agentsar CMYK dashed 3D orbital rings (#08B6E8 cyan + #E81C2E crimson +
       active Core glow) with pan/orbit velocity-reactive chromatic split
     - Floating 3D comic-holo wireframe frames with CMYK/rose top accent bars
     - Kirby-crackle 3D orbiting depth dots
     - Toggleable "On Twos" (12–13fps Spider-Verse) vs "Smooth" (60fps JARVIS)
     - Quiet flat zero-glow mode in Graphite, pauses on hidden / reduced-motion
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisSpatialStage) return;

  const TAU = Math.PI * 2;
  const PALETTES = {
    violet:   { grid: [8, 182, 232],   ringA: '#08B6E8', ringB: '#E81C2E', ringC: 'rgba(199,125,255,0.34)', dot: '#F26B9E', glow: [199, 125, 255], flat: false },
    cyan:     { grid: [8, 182, 232],   ringA: '#5CE5F5', ringB: '#E81C2E', ringC: 'rgba(8,182,232,0.32)',   dot: '#5CE5F5', glow: [8, 182, 232],   flat: false },
    amber:    { grid: [255, 179, 71],  ringA: '#FFB347', ringB: '#E81C2E', ringC: 'rgba(8,182,232,0.28)',   dot: '#FFB347', glow: [255, 179, 71],  flat: false },
    graphite: { grid: [141, 145, 153], ringA: '#7aa7ee', ringB: '#525660', ringC: 'rgba(141,145,153,0.16)', dot: '#7aa7ee', glow: [122, 167, 238], flat: true  }
  };

  let canvas = null;
  let ctx = null;
  let vp = null;
  let width = 0, height = 0, dpr = 1;
  let rafId = 0, lastMs = 0, timeSec = 0;
  let mouseX = 0, mouseY = 0, targetMX = 0, targetMY = 0;
  let cam = { panX: 0, panY: 0, zoom: 1, spatial3d: true, pitch: 12, yaw: -6, onTwos: false, vel: 0 };
  let prevPanX = 0, prevPanY = 0, prevPitch = 12, prevYaw = -6;

  // Deterministic Spider-Verse × JARVIS 3D floating wireframe panels
  const frames = Array.from({ length: 10 }, (_, i) => ({
    angle: (i / 10) * TAU + 0.35,
    radius: 300 + (i % 3) * 135,
    yOff: ((i % 5) - 2) * 115,
    w: 76 + (i % 4) * 26,
    h: 56 + ((i + 1) % 3) * 24,
    zBase: -180 + (i % 4) * 140,
    accent: i % 3 === 0 ? '#08B6E8' : (i % 3 === 1 ? '#E81C2E' : '#F26B9E'),
    speed: 0.08 + (i % 3) * 0.03
  }));

  // Kirby-crackle 3D spherical distribution dots
  const dots = Array.from({ length: 34 }, (_, i) => {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 34);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 230 + (i % 4) * 58;
    return {
      x: r * Math.sin(phi) * Math.cos(theta),
      y: r * Math.sin(phi) * Math.sin(theta),
      z: r * Math.cos(phi),
      size: 1.7 + (i % 3) * 1.0,
      kind: i % 5 === 0 ? 'crimson' : (i % 3 === 0 ? 'cyan' : 'rose')
    };
  });

  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
  }

  function themeKey() {
    const k = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
    return PALETTES[k] ? k : 'violet';
  }

  function rot3(p, rx, ry, rz) {
    const y = p.y * Math.cos(rx) - p.z * Math.sin(rx);
    const z = p.y * Math.sin(rx) + p.z * Math.cos(rx);
    const x = p.x;
    const x2 = x * Math.cos(ry) + z * Math.sin(ry);
    const z2 = -x * Math.sin(ry) + z * Math.cos(ry);
    return {
      x: x2 * Math.cos(rz) - y * Math.sin(rz),
      y: x2 * Math.sin(rz) + y * Math.cos(rz),
      z: z2
    };
  }

  function proj(p, cx, cy, f) {
    const sc = f / Math.max(150, f + p.z);
    return { x: cx + p.x * sc, y: cy + p.y * sc, scale: sc, z: p.z };
  }

  function resize() {
    if (!canvas || !vp) return;
    const r = vp.getBoundingClientRect();
    const nw = Math.max(200, Math.round(r.width));
    const nh = Math.max(200, Math.round(r.height));
    const ndpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw !== width || nh !== height || ndpr !== dpr) {
      width = nw; height = nh; dpr = ndpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function render() {
    if (!ctx || !width || !height) return;
    const P = PALETTES[themeKey()];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Graphite mode: quiet, zero-glow flat architectural grid only (AGENTS.md)
    if (P.flat) {
      const step = Math.max(24, Math.round(48 * Math.min(2, Math.max(0.5, cam.zoom))));
      const ox = ((cam.panX % step) + step) % step;
      const oy = ((cam.panY % step) + step) % step;
      ctx.strokeStyle = 'rgba(141, 145, 153, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = ox; x < width; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
      for (let y = oy; y < height; y += step) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
      ctx.stroke();
      return;
    }

    const cx = width * 0.5 + (cam.yaw || 0) * -2.6 + mouseX * 14;
    const cy = height * 0.48 + (cam.pitch || 0) * 1.4 + mouseY * 10;
    const f = 820;

    // 1. Subtle volumetric JARVIS atmospheric radial core glow
    const atm = ctx.createRadialGradient(cx, cy * 0.92, 20, cx, cy, Math.max(width, height) * 0.62);
    atm.addColorStop(0, `rgba(${P.glow[0]},${P.glow[1]},${P.glow[2]},0.11)`);
    atm.addColorStop(0.42, `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},0.05)`);
    atm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = atm;
    ctx.fillRect(0, 0, width, height);

    // 2. Infinite 3D Perspective Floor Grid (receding horizon — stronger in 3D Spatial mode)
    const tiltFactor = cam.spatial3d ? (0.64 + Math.max(-18, Math.min(34, cam.pitch || 12)) * 0.004) : 0.78;
    const horizonY = Math.max(height * 0.36, Math.min(height * 0.86, height * tiltFactor));
    const panPhaseX = ((cam.panX * 0.06) % 1 + 1) % 1;
    const panPhaseZ = ((cam.panY * 0.004) % 1 + 1) % 1;

    ctx.save();
    // Horizon line glow
    const hGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
    hGrad.addColorStop(0, 'rgba(8,182,232,0)');
    hGrad.addColorStop(0.3, `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},${cam.spatial3d ? 0.24 : 0.10})`);
    hGrad.addColorStop(0.5, `rgba(232,28,46,${cam.spatial3d ? 0.20 : 0.08})`);
    hGrad.addColorStop(0.7, `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},${cam.spatial3d ? 0.24 : 0.10})`);
    hGrad.addColorStop(1, 'rgba(8,182,232,0)');
    ctx.strokeStyle = hGrad;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY); ctx.lineTo(width, horizonY);
    ctx.stroke();

    // Floor perspective lat/long grid lines
    const floorAlpha = cam.spatial3d ? 0.14 : 0.065;
    ctx.strokeStyle = `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},${floorAlpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const rows = cam.spatial3d ? 10 : 6;
    for (let i = 1; i <= rows; i++) {
      const frac = ((i - panPhaseZ) / rows);
      if (frac <= 0.02) continue;
      const yy = horizonY + (height - horizonY) * Math.pow(frac, 1.85);
      ctx.moveTo(0, yy); ctx.lineTo(width, yy);
    }
    const cols = 12;
    const vanishX = cx;
    for (let i = -cols; i <= cols; i++) {
      const ii = i + panPhaseX;
      ctx.moveTo(vanishX + ii * 28, horizonY);
      ctx.lineTo(vanishX + ii * width * 0.16, height);
    }
    ctx.stroke();
    ctx.restore();

    // 3. Agentsar / Spider-Verse 3D Floating Wireframe Panels (deep background parallax)
    const rx = Math.sin(timeSec * 0.35) * 0.12 + ((cam.pitch || 0) * Math.PI) / 180 * 0.45 + mouseY * 0.14;
    const ry = Math.cos(timeSec * 0.28) * 0.18 + ((cam.yaw || 0) * Math.PI) / 180 * 0.55 + mouseX * 0.20;
    const rz = -0.22 + Math.sin(timeSec * 0.22) * 0.06;
    const shift = 2.5 + Math.min(12, cam.vel * 9);
    const mob = width < 820;

    for (const fr of frames) {
      const a = fr.angle + timeSec * fr.speed;
      const px = Math.cos(a) * fr.radius * (mob ? 0.65 : 1.05);
      const pz = Math.sin(a) * fr.radius + fr.zBase;
      const py = fr.yOff + Math.sin(a * 1.2) * 32;
      const cs = [
        { x: -fr.w / 2, y: -fr.h / 2, z: 0 },
        { x:  fr.w / 2, y: -fr.h / 2, z: 0 },
        { x:  fr.w / 2, y:  fr.h / 2, z: 0 },
        { x: -fr.w / 2, y:  fr.h / 2, z: 0 }
      ].map((c) => {
        const r = rot3(c, rx * 0.45, a + ry * 0.35, -0.15);
        return proj({ x: r.x + px, y: r.y + py, z: r.z + pz }, cx, cy, f);
      });
      const al = Math.max(0.035, Math.min(0.18, (1 - (pz + 320) / 960) * 0.18));
      ctx.save();
      ctx.beginPath();
      cs.forEach((p, idx) => (idx ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = `rgba(216, 232, 255, ${al})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Signature Agentsar / Spider-Verse colored comic top rail
      ctx.beginPath();
      ctx.moveTo(cs[0].x, cs[0].y);
      ctx.lineTo(cs[1].x, cs[1].y);
      ctx.strokeStyle = fr.accent;
      ctx.globalAlpha = al * 2.1;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Agentsar CMYK Dashed 3D Orbital Halftone Rings (velocity-reactive chromatic split!)
    const baseR = Math.min(width, height) * (cam.spatial3d ? 0.34 : 0.28);
    const rings = [
      { r: baseR,        tx: 1.08, ty: 0.34,  c: P.ringA, d: [7, 10],  w: 1.4, ox:  shift, al: cam.spatial3d ? 0.34 : 0.18 },
      { r: baseR * 1.18, tx: 0.68, ty: -0.54, c: P.ringB, d: [14, 11], w: 1.3, ox: -shift, al: cam.spatial3d ? 0.30 : 0.16 },
      { r: baseR * 1.36, tx: -0.45, ty: 0.82, c: P.ringC, d: [3, 9],   w: 1.1, ox: 0,      al: cam.spatial3d ? 0.36 : 0.20 }
    ];
    for (const rg of rings) {
      ctx.save();
      ctx.strokeStyle = rg.c;
      ctx.globalAlpha = rg.al;
      ctx.lineWidth = rg.w;
      ctx.setLineDash(rg.d);
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * TAU;
        const p = proj(
          rot3({ x: Math.cos(a) * rg.r, y: Math.sin(a) * rg.r, z: 0 }, rg.tx + rx * 0.55, rg.ty + ry * 0.55, rz * 0.4),
          cx + rg.ox, cy, f
        );
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Kirby-Crackle 3D Orbiting Dots
    for (const d of dots) {
      const p = proj(
        rot3(d, rx * 0.72 + timeSec * 0.08, ry * 0.82 + timeSec * 0.11, rz * 0.3),
        cx, cy, f
      );
      if (p.scale <= 0.16) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.0, d.size * p.scale), 0, TAU);
      ctx.fillStyle = d.kind === 'crimson' ? P.ringB : (d.kind === 'cyan' ? P.ringA : P.dot);
      ctx.globalAlpha = Math.min(0.44, Math.max(0.08, p.scale * 0.28));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    rafId = 0;
    if (!canvas || !document.body.contains(canvas)) return;
    if (document.hidden) return;
    // Pause when Core full-screen or Maximized object fully occludes Canvas
    if (document.body.classList.contains('core-on') || document.body.classList.contains('has-maximized-obj')) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const isFlat = PALETTES[themeKey()].flat;
    const still = reduced();
    const minInt = cam.onTwos ? (1000 / 13) : (1000 / 45);
    if (now - lastMs < minInt) {
      if (!isFlat && !still) rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.1, Math.max(0.004, (now - lastMs) / 1000 || 0.016));
    lastMs = now;
    if (!still && !isFlat) timeSec += dt;
    cam.vel *= 0.82;
    mouseX += (targetMX - mouseX) * 0.10;
    mouseY += (targetMY - mouseY) * 0.10;
    resize();
    render();
    if (!isFlat && !still) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function wake() {
    if (!canvas) return;
    resize();
    render();
    if (!rafId && !document.hidden && !PALETTES[themeKey()].flat && !reduced()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function init() {
    vp = document.getElementById('worldViewport');
    if (!vp) return;
    canvas = document.getElementById('worldSpatialBg');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'worldSpatialBg';
      canvas.className = 'aw-spatial-bg';
      canvas.setAttribute('aria-hidden', 'true');
      vp.insertBefore(canvas, vp.firstChild);
    }
    ctx = canvas.getContext('2d', { alpha: true });

    window.addEventListener('resize', wake, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }
      else wake();
    });
    vp.addEventListener('pointermove', (e) => {
      if (!width || !height) return;
      const r = vp.getBoundingClientRect();
      targetMX = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      targetMY = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    }, { passive: true });

    // Re-render cleanly when theme attribute changes (Violet / Cyan / Amber / Graphite)
    try {
      const mo = new MutationObserver(() => wake());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-core-theme'] });
    } catch (_) {}

    wake();
  }

  function syncCamera(next) {
    if (!next) return;
    const dx = (next.panX != null ? next.panX : cam.panX) - prevPanX;
    const dy = (next.panY != null ? next.panY : cam.panY) - prevPanY;
    const dp = (next.pitch != null ? next.pitch : cam.pitch) - prevPitch;
    const dw = (next.yaw != null ? next.yaw : cam.yaw) - prevYaw;
    const impulse = Math.hypot(dx, dy) * 0.015 + (Math.abs(dp) + Math.abs(dw)) * 0.08;
    cam.vel = Math.min(1.6, cam.vel * 0.65 + impulse);
    if (next.panX != null) { cam.panX = next.panX; prevPanX = next.panX; }
    if (next.panY != null) { cam.panY = next.panY; prevPanY = next.panY; }
    if (next.zoom != null) cam.zoom = next.zoom;
    if (next.spatial3d != null) cam.spatial3d = !!next.spatial3d;
    if (next.pitch != null) { cam.pitch = next.pitch; prevPitch = next.pitch; }
    if (next.yaw != null) { cam.yaw = next.yaw; prevYaw = next.yaw; }
    if (next.onTwos != null) cam.onTwos = !!next.onTwos;
    wake();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.AssimilisSpatialStage = { init, syncCamera, wake, render };
})();
