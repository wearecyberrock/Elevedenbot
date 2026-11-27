/* ==========================================================================
   Assimilis Spatial Stage — Clean Still 3D Holographic Space Backdrop
   Owner direction (2026-11-26):
     - ZERO moving background elements, zero spinning rings, zero floating
       clutter, zero idle animation loop (0% idle CPU/GPU).
     - Renders a clean, still 3D perspective holographic floor grid + subtle
       horizon line + faint Agentsar CMYK origin axes that ONLY re-render when
       the user pans, zooms, orbits 3D space, resizes, or changes theme.
     - Quiet flat architectural grid in Graphite mode (AGENTS.md).
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisSpatialStage) return;

  const PALETTES = {
    violet:   { grid: [8, 182, 232],   horizonA: 'rgba(8,182,232,0.22)',   horizonB: 'rgba(232,28,46,0.16)',   axisX: 'rgba(8,182,232,0.34)',   axisZ: 'rgba(232,28,46,0.30)',   glow: [199, 125, 255], flat: false },
    cyan:     { grid: [8, 182, 232],   horizonA: 'rgba(92,229,245,0.24)',  horizonB: 'rgba(232,28,46,0.16)',   axisX: 'rgba(92,229,245,0.36)',  axisZ: 'rgba(232,28,46,0.28)',   glow: [8, 182, 232],   flat: false },
    amber:    { grid: [255, 179, 71],  horizonA: 'rgba(255,179,71,0.22)',  horizonB: 'rgba(232,28,46,0.16)',   axisX: 'rgba(255,179,71,0.34)',  axisZ: 'rgba(232,28,46,0.28)',   glow: [255, 179, 71],  flat: false },
    graphite: { grid: [141, 145, 153], horizonA: 'rgba(141,145,153,0.10)', horizonB: 'rgba(141,145,153,0.06)', axisX: 'rgba(122,167,238,0.20)', axisZ: 'rgba(141,145,153,0.16)', glow: [122, 167, 238], flat: true  }
  };

  let canvas = null;
  let ctx = null;
  let vp = null;
  let width = 0, height = 0, dpr = 1;
  let cam = { panX: 0, panY: 0, zoom: 1, spatial3d: true, pitch: 12, yaw: -6, onTwos: false };

  function themeKey() {
    const k = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
    return PALETTES[k] ? k : 'violet';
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

    // Graphite mode: quiet, zero-glow flat architectural grid only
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

    const vanishX = width * 0.5 + (cam.yaw || 0) * -4.2;
    const tiltFactor = cam.spatial3d ? (0.58 + Math.max(-18, Math.min(34, cam.pitch || 12)) * 0.005) : 0.74;
    const horizonY = Math.max(height * 0.34, Math.min(height * 0.84, height * tiltFactor));

    // 1. Subtle static studio depth vignette (no motion)
    const atm = ctx.createRadialGradient(vanishX, horizonY * 0.85, 24, vanishX, horizonY, Math.max(width, height) * 0.68);
    atm.addColorStop(0, `rgba(${P.glow[0]},${P.glow[1]},${P.glow[2]},0.08)`);
    atm.addColorStop(0.45, `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},0.035)`);
    atm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = atm;
    ctx.fillRect(0, 0, width, height);

    // 2. Subtle horizon line (Agentsar CMYK hairline fade)
    const hGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
    hGrad.addColorStop(0, 'rgba(8,182,232,0)');
    hGrad.addColorStop(0.28, P.horizonA);
    hGrad.addColorStop(0.5, P.horizonB);
    hGrad.addColorStop(0.72, P.horizonA);
    hGrad.addColorStop(1, 'rgba(8,182,232,0)');
    ctx.strokeStyle = hGrad;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(width, horizonY);
    ctx.stroke();

    // 3. Static 3D Perspective Floor Grid (moves ONLY when the user pans/orbits/zooms)
    const panPhaseX = ((cam.panX * 0.012) % 1 + 1) % 1;
    const panPhaseZ = ((cam.panY * 0.004) % 1 + 1) % 1;
    const floorAlpha = cam.spatial3d ? 0.13 : 0.075;

    ctx.strokeStyle = `rgba(${P.grid[0]},${P.grid[1]},${P.grid[2]},${floorAlpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();

    const rows = cam.spatial3d ? 11 : 7;
    for (let i = 1; i <= rows; i++) {
      const frac = (i - panPhaseZ) / rows;
      if (frac <= 0.03) continue;
      const yy = horizonY + (height - horizonY) * Math.pow(frac, 1.85);
      ctx.moveTo(0, yy);
      ctx.lineTo(width, yy);
    }

    const cols = 12;
    for (let i = -cols; i <= cols; i++) {
      const ii = i + panPhaseX;
      ctx.moveTo(vanishX + ii * 26, horizonY);
      ctx.lineTo(vanishX + ii * width * 0.16, height);
    }
    ctx.stroke();

    // 4. Crisp static origin axis crosshairs on the floor (X = cyan, Z = crimson)
    const floorMidY = horizonY + (height - horizonY) * 0.36;
    ctx.save();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = P.axisX;
    ctx.beginPath();
    ctx.moveTo(vanishX - 42, floorMidY);
    ctx.lineTo(vanishX + 42, floorMidY);
    ctx.stroke();

    ctx.strokeStyle = P.axisZ;
    ctx.beginPath();
    ctx.moveTo(vanishX, floorMidY - 12);
    ctx.lineTo(vanishX, floorMidY + 26);
    ctx.stroke();
    ctx.restore();
  }

  function wake() {
    if (!canvas) return;
    resize();
    render();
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
    try {
      const mo = new MutationObserver(() => wake());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-core-theme'] });
    } catch (_) {}

    wake();
  }

  function syncCamera(next) {
    if (!next) return;
    if (next.panX != null) cam.panX = next.panX;
    if (next.panY != null) cam.panY = next.panY;
    if (next.zoom != null) cam.zoom = next.zoom;
    if (next.spatial3d != null) cam.spatial3d = !!next.spatial3d;
    if (next.pitch != null) cam.pitch = next.pitch;
    if (next.yaw != null) cam.yaw = next.yaw;
    if (next.onTwos != null) cam.onTwos = !!next.onTwos;
    wake();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.AssimilisSpatialStage = { init, syncCamera, wake, render };
})();
