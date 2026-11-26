/* ==========================================================================
   Assimilis Holo Output Object — Manipulable Iron Man / JARVIS Stage
   Stores & renders:
     - 3D Hologram Animations (built-in Iron Man Exploded Car Parts + Arc Reactor
       + custom user/AI 3D HTML/JS/Canvas/WebGL code)
     - Interactive Code / SVG / HTML / CSS / JS Sandbox (sandbox="allow-scripts")
     - Holographic Telemetry Charts (Line / Bar / Radar JSON)
     - Video (Direct MP4/WebM/Blob + YouTube/Vimeo embeds)
     - Audio (Player + real-time Web Audio / procedural circular HUD spectrum)
     - Images (Holographic Blueprint / Fresnel inspector)
   Respects prefers-reduced-motion and pauses RAF when document.hidden is true.
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHoloOutput) return;

  const PALETTES = {
    cyan:    { c1: '#00e5ff', c2: '#38bdf8', hot: '#e0fbff', warn: '#ff8a3d', bg: '#030914' },
    amber:   { c1: '#ffb300', c2: '#ff6b00', hot: '#fff4d1', warn: '#ff3b30', bg: '#0f0a03' },
    violet:  { c1: '#e879f9', c2: '#38bdf8', hot: '#fdf2ff', warn: '#fb7185', bg: '#0b0614' },
    emerald: { c1: '#22c55e', c2: '#00e5ff', hot: '#e6ffef', warn: '#facc15', bg: '#04100b' }
  };

  const DEFAULT_CHART_JSON = JSON.stringify({
    kind: 'line',
    labels: ['1k', '2k', '3k', '4k', '5k', '6k', '7k', '8k'],
    series: [
      { name: 'HORSEPOWER', values: [120, 245, 380, 495, 590, 665, 680, 655] },
      { name: 'TORQUE (NM)', values: [340, 520, 640, 685, 670, 620, 540, 460] }
    ]
  }, null, 2);

  const CUSTOM_CAR_CODE_TEMPLATE = `<!-- Iron Man Hologram Sandbox: edit any HTML / CSS / JS / Canvas / WebGL / SVG -->
<canvas id="c"></canvas>
<script>
// Live procedural Iron Man Turbine & Car Rotor Hologram (runs safely in sandbox)
const c = document.getElementById('c');
const ctx = c.getContext('2d');
let w = c.width = innerWidth, h = c.height = innerHeight, t = 0;
addEventListener('resize', () => { w = c.width = innerWidth; h = c.height = innerHeight; });
function draw() {
  if (!document.hidden) {
    t += 0.022;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.34;
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 12;
    // Outer ventilated brake rotor
    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      ctx.lineWidth = ring === 0 ? 2 : 1;
      ctx.arc(cx, cy, R * (1 - ring * 0.24), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Rotating rotor vanes & cross-drilled cooling ports
    for (let i = 0; i < 12; i++) {
      const a = t + (i * Math.PI * 2) / 12;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.48, cy + Math.sin(a) * R * 0.48);
      ctx.lineTo(cx + Math.cos(a + 0.16) * R * 0.96, cy + Math.sin(a + 0.16) * R * 0.96);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a + 0.08) * R * 0.72, cy + Math.sin(a + 0.08) * R * 0.72, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#9ceeff';
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.fillText('MARK VII CARBON-CERAMIC ROTOR // ' + Math.round((t * 180) % 9000) + ' RPM', 16, h - 18);
  }
  requestAnimationFrame(draw);
}
draw();
</script>`;

  const PRESETS = {
    'car-parts': {
      name: 'Exploded Car Parts (V8 Mark VII)',
      tag: 'STARK CAD // MK-VII SUPERCAR EXPLODED ASSEMBLY',
      kind: 'native3d'
    },
    'arc-reactor': {
      name: 'Arc Reactor Core (3D)',
      tag: 'PALLADIUM-FREE MK-VII // MAGNETIC CONFINEMENT CORE',
      kind: 'native3d'
    },
    'custom-3d': {
      name: 'Custom 3D / Canvas Code',
      tag: 'SANDBOXED HOLOGRAM CODE STAGE',
      kind: 'code'
    }
  };

  // Active animation teardown handles keyed by canvas/object id
  const activeLoops = new Map();

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const jsStr = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const reducedMotion = () => {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (_) { return false; }
  };

  function safeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s) || /^blob:/i.test(s) || (s.startsWith('/') && !s.startsWith('//'))) return s;
    if (/^data:(?:image|audio|video)\//i.test(s)) return s;
    return '';
  }

  function embedVideoUrl(src) {
    const yt = src.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/);
    if (yt) return 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0';
    const vm = src.match(/vimeo\.com\/(?:video\/)?(\d{5,})/);
    if (vm) return 'https://player.vimeo.com/video/' + vm[1];
    return '';
  }

  function defaultData(extra) {
    const preset = (extra && extra.preset) || 'car-parts';
    const mode = (extra && extra.mode) || '3d';
    const base = {
      mode,
      view: (extra && extra.view) || 'stage',
      palette: (extra && extra.palette) || 'cyan',
      fx: extra && extra.fx === false ? false : true,
      preset,
      explode: typeof (extra && extra.explode) === 'number' ? extra.explode : 48,
      autoExplode: extra && extra.autoExplode === false ? false : true,
      playing: true,
      renderStyle: (extra && extra.renderStyle) || 'fresnel', // fresnel | wire | xray
      code: (extra && extra.code) || CUSTOM_CAR_CODE_TEMPLATE,
      chartJson: (extra && extra.chartJson) || DEFAULT_CHART_JSON,
      videoUrl: (extra && extra.videoUrl) || '',
      audioUrl: (extra && extra.audioUrl) || '',
      imageUrl: (extra && extra.imageUrl) || '',
      activeSlot: 0,
      slots: (extra && Array.isArray(extra.slots) && extra.slots.length) ? extra.slots : [
        { id: 'slot-car', name: 'Car Parts 3D', mode: '3d', preset: 'car-parts', explode: 48 },
        { id: 'slot-reactor', name: 'Arc Core 3D', mode: '3d', preset: 'arc-reactor', explode: 35 },
        { id: 'slot-chart', name: 'Dyno Chart', mode: 'chart', chartJson: DEFAULT_CHART_JSON },
        { id: 'slot-code', name: 'Rotor Code', mode: 'code', code: CUSTOM_CAR_CODE_TEMPLATE }
      ]
    };
    return Object.assign(base, extra || {});
  }

  function getObj(id) {
    try {
      if (window.AssimilisWorld && typeof window.AssimilisWorld.getObject === 'function') {
        return window.AssimilisWorld.getObject(id);
      }
    } catch (_) {}
    return null;
  }

  function persistAndRefresh(obj, rebuild) {
    try {
      if (window.AssimilisWorld && typeof window.AssimilisWorld.saveWorld === 'function') {
        window.AssimilisWorld.saveWorld();
      }
      if (rebuild && window.AssimilisWorld && typeof window.AssimilisWorld.refreshObjectBody === 'function') {
        window.AssimilisWorld.refreshObjectBody(obj.id);
      }
    } catch (_) {}
  }

  function stopLoop(key) {
    const fn = activeLoops.get(key);
    if (typeof fn === 'function') {
      try { fn(); } catch (_) {}
    }
    activeLoops.delete(key);
  }

  // ---- Sandboxed HTML/JS/CSS/SVG/3D Document Builder ----
  function buildSandboxDoc(rawCode, paletteName) {
    const pal = PALETTES[paletteName] || PALETTES.cyan;
    const code = String(rawCode || '').trim();
    const looksHtml = /<(?:!doctype|html|head|body|canvas|svg|div|style|script|section|main|h[1-6]|p|table)\b/i.test(code);
    const bodyInner = looksHtml
      ? code
      : `<canvas id="c"></canvas><script>\n${code.replace(/<\/script>/gi, '<\\/script>')}\n</script>`;
    const baseStyle = `<style>
      :root{--holo-accent:${pal.c1};--holo-accent-2:${pal.c2};--holo-hot:${pal.hot};--holo-bg:${pal.bg};}
      *{box-sizing:border-box}
      html,body{margin:0;padding:0;width:100%;height:100%;overflow:auto;background:transparent;color:${pal.hot};
        font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
      canvas,svg{display:block;max-width:100%}
    </style>`;
    if (/<html\b/i.test(bodyInner)) {
      return bodyInner.replace(/<head([^>]*)>/i, `<head$1>${baseStyle}`);
    }
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">${baseStyle}</head><body>${bodyInner}</body></html>`;
  }

  // ---- Interactive Holographic Telemetry Chart (SVG) ----
  function buildChartSvg(rawJson, paletteName) {
    const pal = PALETTES[paletteName] || PALETTES.cyan;
    let d = rawJson;
    if (typeof d === 'string') {
      try { d = JSON.parse(d); }
      catch (_) { return '<div class="ho-empty"><strong>Invalid Chart JSON</strong>Edit JSON in the Code view: {"kind":"line"|"bar","labels":[...],"series":[{"name":"...","values":[...]}]}</div>'; }
    }
    d = d || {};
    const labels = Array.isArray(d.labels) ? d.labels.map(String) : [];
    let series = Array.isArray(d.series) ? d.series : (Array.isArray(d.values) ? [{ name: d.name || 'SERIES', values: d.values }] : []);
    series = series.filter((s) => s && Array.isArray(s.values)).map((s) => ({
      name: String(s.name || ''),
      values: s.values.map(Number)
    }));
    if (!series.length) {
      return '<div class="ho-empty"><strong>No Telemetry Data</strong>Wire JSON data in or edit the chart series in Code view.</div>';
    }
    const n = Math.max(labels.length, ...series.map((s) => s.values.length));
    const all = series.flatMap((s) => s.values.filter(Number.isFinite));
    const lo = Math.min(0, ...all);
    const hi = Math.max(...all, lo + 1);
    const W = 760, H = 360, L = 58, R = 24, T = 36, B = 42;
    const x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const colors = [pal.c1, pal.warn, pal.c2, '#a78bfa'];
    const parts = [];
    for (let k = 0; k <= 4; k++) {
      const v = lo + ((hi - lo) * k) / 4;
      const yy = y(v);
      parts.push(`<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${pal.c1}" stroke-opacity="0.2" stroke-dasharray="3 4"/>`);
      parts.push(`<text x="${L - 8}" y="${yy + 4}" text-anchor="end">${esc(+v.toFixed(1))}</text>`);
    }
    labels.slice(0, n).forEach((lb, i) => {
      if (n <= 14 || i % Math.ceil(n / 14) === 0) {
        parts.push(`<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle">${esc(lb.slice(0, 12))}</text>`);
      }
    });
    const isBar = d.kind === 'bar';
    series.forEach((s, si) => {
      const col = colors[si % colors.length];
      if (isBar) {
        const bw = Math.max(6, ((W - L - R) / Math.max(n, 1)) / (series.length + 1));
        s.values.forEach((v, i) => {
          if (!Number.isFinite(v)) return;
          const cx = x(i) - (bw * series.length) / 2 + bw * si;
          const top = Math.min(y(v), y(0));
          const ht = Math.abs(y(0) - y(v));
          parts.push(`<rect x="${cx}" y="${top}" width="${Math.max(3, bw - 3)}" height="${ht}" fill="${col}" fill-opacity="0.45" stroke="${col}" stroke-width="1.5"/>`);
        });
      } else {
        const pts = s.values.map((v, i) => (Number.isFinite(v) ? `${x(i)},${y(v)}` : '')).filter(Boolean);
        if (pts.length) {
          const areaPts = `${x(0)},${y(lo)} ${pts.join(' ')} ${x(s.values.length - 1)},${y(lo)}`;
          parts.push(`<polygon points="${areaPts}" fill="${col}" fill-opacity="0.1"/>`);
          parts.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2.4" style="filter:drop-shadow(0 0 6px ${col})"/>`);
          s.values.forEach((v, i) => {
            if (!Number.isFinite(v)) return;
            parts.push(`<circle cx="${x(i)}" cy="${y(v)}" r="3.4" fill="${pal.hot}" stroke="${col}" stroke-width="1.6"/>`);
          });
        }
      }
      if (s.name) {
        parts.push(`<text x="${L + 10 + si * 165}" y="${T - 12}" style="fill:${col};font-weight:700">◈ ${esc(s.name)}</text>`);
      }
    });
    return `<svg class="ho-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Holographic Telemetry Chart">${parts.join('')}</svg>`;
  }

  // ---- Pure Offline 3D Hologram Engine (Car Parts Exploded View + Arc Reactor) ----
  function makeBox(cx, cy, cz, sx, sy, sz) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const verts = [
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    const faces = [
      [0, 1, 2, 3], [4, 5, 6, 7],
      [0, 1, 5, 4], [2, 3, 7, 6],
      [1, 2, 6, 5], [0, 3, 7, 4]
    ];
    return { verts, edges, faces };
  }

  function makeCylinder(cx, cy, cz, radius, width, segs, axis, spinAngle) {
    const verts = [];
    const edges = [];
    const faces = [];
    const half = width / 2;
    for (let ring = 0; ring < 2; ring++) {
      const off = ring === 0 ? -half : half;
      for (let i = 0; i < segs; i++) {
        const a = (spinAngle || 0) + (i * Math.PI * 2) / segs;
        const c = Math.cos(a) * radius;
        const s = Math.sin(a) * radius;
        if (axis === 'x') verts.push([cx + off, cy + c, cz + s]);
        else if (axis === 'y') verts.push([cx + c, cy + off, cz + s]);
        else verts.push([cx + c, cy + s, cz + off]);
      }
    }
    for (let i = 0; i < segs; i++) {
      const n = (i + 1) % segs;
      edges.push([i, n], [segs + i, segs + n], [i, segs + i]);
      if (i % 2 === 0) edges.push([i, (i + segs / 2) % segs]); // spoke
      faces.push([i, n, segs + n, segs + i]);
    }
    return { verts, edges, faces };
  }

  function makeCoupeShell() {
    // Sleek aerodynamic supercar silhouette profile extruded across width
    const profile = [
      [-1.78, -0.05], [-1.62, 0.22], [-0.95, 0.34], [-0.38, 0.72],
      [0.42, 0.74], [1.18, 0.42], [1.72, 0.26], [1.76, -0.04]
    ];
    const hw = 0.84;
    const verts = [];
    const edges = [];
    const faces = [];
    const n = profile.length;
    for (let side = 0; side < 2; side++) {
      const z = side === 0 ? -hw : hw;
      profile.forEach(([x, y]) => {
        const taper = (y > 0.55) ? 0.74 : 1.0;
        verts.push([x, y, z * taper]);
      });
    }
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      edges.push([i, ni], [n + i, n + ni], [i, n + i]);
      if (i < n - 1) faces.push([i, ni, n + ni, n + i]);
    }
    // Cockpit windshield ribs
    edges.push([2, n + 3], [3, n + 2], [4, n + 5], [5, n + 4]);
    return { verts, edges, faces };
  }

  function buildCarAssemblies(t, explodeFrac) {
    const e = explodeFrac; // 0..1
    const parts = [];

    // 1. Carbon Monocoque Chassis
    const chassis = makeBox(0, -0.22 - e * 0.25, 0, 3.1, 0.16, 1.38);
    parts.push({ name: 'CARBON CHASSIS', meshes: [chassis], colorRole: 'c2', callout: [0, -0.3 - e * 0.25, 0.72], spec: 'MONOCOQUE · 142 KG' });

    // 2. Twin-Turbo V8 Engine Block + 8 Firing Pistons
    const engY = 0.08 + e * 0.35;
    const engX = -0.68 - e * 0.22;
    const block = makeBox(engX, engY, 0, 0.88, 0.36, 0.56);
    const intake = makeBox(engX, engY + 0.26 + e * 0.22, 0, 0.72, 0.14, 0.38);
    const pistons = [];
    for (let bank = 0; bank < 2; bank++) {
      const bz = bank === 0 ? -0.17 : 0.17;
      for (let i = 0; i < 4; i++) {
        const phase = t * 9.5 + i * 1.57 + bank * 0.78;
        const lift = Math.sin(phase) * 0.075;
        pistons.push(makeBox(engX - 0.27 + i * 0.18, engY + 0.14 + lift + e * 0.14, bz, 0.11, 0.14, 0.11));
      }
    }
    parts.push({ name: 'V8 TWIN-TURBO', meshes: [block, intake, ...pistons], colorRole: 'hot', callout: [engX, engY + 0.38 + e * 0.22, 0], spec: '680 HP · 8200 RPM' });

    // 3. Double-Wishbone Suspension & Axles
    const axleF = makeBox(-1.12, -0.22 - e * 0.12, 0, 0.1, 0.08, 1.62 + e * 0.45);
    const axleR = makeBox(1.12, -0.22 - e * 0.12, 0, 0.1, 0.08, 1.66 + e * 0.45);
    const driveShaft = makeBox(0.18, -0.18 - e * 0.1, 0, 1.55, 0.08, 0.08);
    parts.push({ name: 'ACTIVE SUSPENSION', meshes: [axleF, axleR, driveShaft], colorRole: 'c2', callout: [1.12, -0.22 - e * 0.12, -0.85], spec: 'CARBON WISHBONE' });

    // 4. Four Rotating Wheels + Ceramic Brake Rotors
    const wheelSpin = t * 2.4;
    const wheelCoords = [
      [-1.12, -0.24, -0.88 - e * 0.62],
      [-1.12, -0.24,  0.88 + e * 0.62],
      [ 1.12, -0.24, -0.90 - e * 0.62],
      [ 1.12, -0.24,  0.90 + e * 0.62]
    ];
    const wheelMeshes = [];
    const rotorMeshes = [];
    wheelCoords.forEach(([wx, wy, wz]) => {
      wheelMeshes.push(makeCylinder(wx, wy, wz, 0.36, 0.26, 14, 'z', wheelSpin));
      const rz = wz > 0 ? wz - (0.14 + e * 0.22) : wz + (0.14 + e * 0.22);
      rotorMeshes.push(makeCylinder(wx, wy, rz, 0.24, 0.06, 12, 'z', wheelSpin));
    });
    parts.push({ name: 'CERAMIC ROTORS', meshes: rotorMeshes, colorRole: 'warn', callout: [-1.12, -0.24, 0.72 + e * 0.42], spec: '390MM · 6-PISTON' });
    parts.push({ name: 'ALLOY WHEELS', meshes: wheelMeshes, colorRole: 'c1', callout: [1.12, -0.24, 0.9 + e * 0.62], spec: '21" FORGED MAG' });

    // 5. Aerodynamic Coupe Body Shell (lifts cleanly on explode)
    const shell = makeCoupeShell();
    shell.verts.forEach((v) => { v[1] += 0.12 + e * 0.92; });
    parts.push({ name: 'AERO BODY SHELL', meshes: [shell], colorRole: 'c1', callout: [0.25, 0.88 + e * 0.92, 0], spec: 'Cd 0.27 · ACTIVE AERO' });

    return parts;
  }

  function buildArcReactorAssemblies(t, explodeFrac) {
    const e = explodeFrac;
    const parts = [];
    const outer = makeCylinder(0, 0, 0, 1.38 + e * 0.25, 0.22, 24, 'y', t * 0.7);
    const mid = makeCylinder(0, e * 0.45, 0, 0.96, 0.26, 18, 'y', -t * 1.4);
    const core = makeCylinder(0, -e * 0.35, 0, 0.46, 0.34, 12, 'y', t * 2.6);
    const coils = [];
    for (let i = 0; i < 10; i++) {
      const a = t * 0.7 + (i * Math.PI * 2) / 10;
      const r = 1.15 + e * 0.32;
      coils.push(makeBox(Math.cos(a) * r, e * 0.12, Math.sin(a) * r, 0.16, 0.26, 0.16));
    }
    parts.push({ name: 'CONTAINMENT RING', meshes: [outer], colorRole: 'c1', callout: [1.38 + e * 0.25, 0, 0], spec: 'TITANIUM TORUS' });
    parts.push({ name: 'COPPER COILS x10', meshes: coils, colorRole: 'warn', callout: [-1.15 - e * 0.32, e * 0.15, 0], spec: '3.0 GJ/SEC OUTPUT' });
    parts.push({ name: 'RESONANCE CHAMBER', meshes: [mid], colorRole: 'c2', callout: [0, 0.3 + e * 0.45, 0.96], spec: 'MK-VII SYNTH CORE' });
    parts.push({ name: 'PLASMA CORE', meshes: [core], colorRole: 'hot', callout: [0, -0.3 - e * 0.35, 0], spec: 'STABLE · 99.8%' });
    return parts;
  }

  function mountNative3D(canvas, statEl, obj) {
    const key = '3d-' + obj.id;
    stopLoop(key);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let yaw = -0.58;
    let pitch = 0.34;
    let zoom = 1.0;
    let dragging = false;
    let lastX = 0, lastY = 0;
    let t = 0;
    let rafId = 0;
    let alive = true;
    let lastTs = performance.now();

    const onDown = (ev) => {
      ev.stopPropagation();
      dragging = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
    };
    const onMove = (ev) => {
      if (!dragging) return;
      ev.stopPropagation();
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      yaw += dx * 0.0085;
      pitch = Math.max(-1.1, Math.min(1.25, pitch + dy * 0.0075));
    };
    const onUp = (ev) => {
      if (!dragging) return;
      dragging = false;
      try { canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
    };
    const onWheel = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      zoom = Math.max(0.55, Math.min(2.1, zoom * (ev.deltaY > 0 ? 0.92 : 1.08)));
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    function project(pt, w, h, scale) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = pt[0] * cy - pt[2] * sy;
      const z1 = pt[0] * sy + pt[2] * cy;
      const y2 = pt[1] * cp - z1 * sp;
      const z2 = pt[1] * sp + z1 * cp;
      const dist = 6.2;
      const persp = dist / Math.max(1.2, dist - z2);
      return [w * 0.5 + x1 * scale * persp, h * 0.54 - y2 * scale * persp, z2, persp];
    }

    let cullTimer = 0;
    const scheduleNext = () => {
      if (!alive || document.hidden) return;
      if (!rafId) rafId = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (cullTimer) { clearTimeout(cullTimer); cullTimer = 0; }
      } else {
        lastTs = performance.now();
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    function frame(now) {
      rafId = 0;
      if (!alive || !canvas.isConnected) {
        stopLoop(key);
        return;
      }
      if (document.hidden) return;
      const culledHost = canvas.closest && canvas.closest('.obj.is-culled');
      if (culledHost) {
        if (!cullTimer) {
          cullTimer = setTimeout(() => { cullTimer = 0; scheduleNext(); }, 250);
        }
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(160, Math.round(rect.width));
      const ch = Math.max(140, Math.round(rect.height));
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const pal = PALETTES[obj.palette] || PALETTES.cyan;
      const isGraphite = document.documentElement.dataset.coreTheme === 'graphite';
      const c1 = isGraphite ? '#60a5fa' : pal.c1;
      const c2 = isGraphite ? '#93c5fd' : pal.c2;
      const hot = isGraphite ? '#f1f5f9' : pal.hot;
      const warn = isGraphite ? '#fbbf24' : pal.warn;
      const roleColor = { c1, c2, hot, warn };

      const animOn = obj.playing !== false && !reducedMotion();
      if (animOn) {
        t += dt;
        if (!dragging) yaw += dt * 0.34;
      }

      const baseExplode = (Number(obj.explode) || 0) / 100;
      const explodeFrac = (obj.autoExplode && animOn)
        ? Math.max(0, Math.min(1, baseExplode * (0.55 + 0.45 * Math.sin(t * 0.95))))
        : baseExplode;

      const scale = Math.min(cw, ch) * 0.215 * zoom;

      // Holographic circular projection base rings
      ctx.save();
      ctx.strokeStyle = c1;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = 1;
      for (let r = 1; r <= 3; r++) {
        ctx.beginPath();
        ctx.ellipse(cw * 0.5, ch * 0.77, scale * (0.65 + r * 0.42), scale * (0.16 + r * 0.1), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const assemblies = obj.preset === 'arc-reactor'
        ? buildArcReactorAssemblies(t, explodeFrac)
        : buildCarAssemblies(t, explodeFrac);

      const style = obj.renderStyle || 'fresnel';
      const drawQueue = [];
      assemblies.forEach((part) => {
        const col = roleColor[part.colorRole] || c1;
        part.meshes.forEach((m) => {
          const proj = m.verts.map((v) => project(v, cw, ch, scale));
          if (style !== 'wire' && Array.isArray(m.faces)) {
            m.faces.forEach((f) => {
              const zAvg = f.reduce((acc, idx) => acc + proj[idx][2], 0) / f.length;
              drawQueue.push({ kind: 'face', z: zAvg, pts: f.map((idx) => proj[idx]), col, style });
            });
          }
          m.edges.forEach(([a, b]) => {
            const pa = proj[a], pb = proj[b];
            drawQueue.push({ kind: 'edge', z: (pa[2] + pb[2]) * 0.5, pa, pb, col, style });
          });
        });
      });
      drawQueue.sort((a, b) => a.z - b.z);

      const wantGlow = !isGraphite && obj.fx !== false;
      ctx.save();
      ctx.shadowBlur = 0;
      drawQueue.forEach((item) => {
        if (item.kind === 'face') {
          ctx.beginPath();
          ctx.moveTo(item.pts[0][0], item.pts[0][1]);
          for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i][0], item.pts[i][1]);
          ctx.closePath();
          ctx.fillStyle = item.col;
          ctx.globalAlpha = item.style === 'xray' ? 0.045 : 0.11;
          ctx.fill();
        } else {
          const depthAlpha = Math.max(0.24, Math.min(0.95, 0.58 + item.z * 0.16));
          ctx.beginPath();
          ctx.moveTo(item.pa[0], item.pa[1]);
          ctx.lineTo(item.pb[0], item.pb[1]);
          ctx.strokeStyle = item.col;
          if (wantGlow) {
            ctx.globalAlpha = depthAlpha * 0.24;
            ctx.lineWidth = item.style === 'wire' ? 3.2 : 2.8;
            ctx.stroke();
          }
          ctx.globalAlpha = depthAlpha;
          ctx.lineWidth = item.style === 'wire' ? 1.35 : 1.15;
          ctx.stroke();
        }
      });
      ctx.restore();

      // JARVIS Callout Leader Lines
      if (cw >= 320) {
        ctx.save();
        ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        assemblies.forEach((part, idx) => {
          if (!part.callout) return;
          const p = project(part.callout, cw, ch, scale);
          const col = roleColor[part.colorRole] || c1;
          const dir = (idx % 2 === 0) ? -1 : 1;
          const lx = Math.max(18, Math.min(cw - 115, p[0] + dir * 36));
          const ly = Math.max(30, Math.min(ch - 26, p[1] - 18));
          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.82;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p[0], p[1], 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(lx, ly);
          ctx.lineTo(lx + (dir > 0 ? 74 : -74), ly);
          ctx.stroke();
          ctx.textAlign = dir > 0 ? 'left' : 'right';
          ctx.fillText(part.name, lx + (dir > 0 ? 4 : -4), ly - 4);
          ctx.globalAlpha = 0.62;
          ctx.fillText(part.spec || '', lx + (dir > 0 ? 4 : -4), ly + 10);
        });
        ctx.restore();
      }

      if (statEl) {
        statEl.textContent = `EXPLODE ${Math.round(explodeFrac * 100)}% · ORBIT ${Math.round(((yaw * 57.3) % 360 + 360) % 360)}° · ${assemblies.length} ASSEMBLIES`;
      }

      if (animOn || dragging) {
        rafId = requestAnimationFrame(frame);
      }
    }

    const wake3D = () => { lastTs = performance.now(); scheduleNext(); };
    canvas.addEventListener('pointerdown', wake3D, { passive: true });
    canvas.addEventListener('wheel', wake3D, { passive: true });
    if (!document.hidden) rafId = requestAnimationFrame(frame);
    activeLoops.set(key, () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (cullTimer) clearTimeout(cullTimer);
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', wake3D);
      canvas.removeEventListener('wheel', wake3D);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    });
  }

  // ---- Holographic Audio Circular Spectrum Visualizer ----
  function mountAudioViz(canvas, audioEl, obj) {
    const key = 'aud-' + obj.id;
    stopLoop(key);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let alive = true;
    let rafId = 0;
    let cullTimer = 0;
    let t = 0;
    let analyser = null;
    let bins = null;

    const scheduleAudio = () => {
      if (!alive || document.hidden) return;
      if (!rafId) rafId = requestAnimationFrame(draw);
    };
    const onAudioPlay = () => {
      if (audioEl && !audioEl._hoConnected) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            const ac = new AC();
            const src = ac.createMediaElementSource(audioEl);
            analyser = ac.createAnalyser();
            analyser.fftSize = 128;
            src.connect(analyser);
            analyser.connect(ac.destination);
            bins = new Uint8Array(analyser.frequencyBinCount);
            audioEl._hoConnected = true;
          }
        } catch (_) {}
      }
      scheduleAudio();
    };
    if (audioEl) audioEl.addEventListener('play', onAudioPlay);

    const onVis = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (cullTimer) { clearTimeout(cullTimer); cullTimer = 0; }
      } else {
        scheduleAudio();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    function draw() {
      rafId = 0;
      if (!alive || !canvas.isConnected) {
        stopLoop(key);
        return;
      }
      if (document.hidden) return;
      const culledHost = canvas.closest && canvas.closest('.obj.is-culled');
      if (culledHost) {
        if (!cullTimer) {
          cullTimer = setTimeout(() => { cullTimer = 0; scheduleAudio(); }, 250);
        }
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(160, Math.round(rect.width));
      const ch = Math.max(120, Math.round(rect.height));
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const pal = PALETTES[obj.palette] || PALETTES.cyan;
      const cx = cw / 2, cy = ch / 2, baseR = Math.min(cw, ch) * 0.28;
      const playing = !!(audioEl && !audioEl.paused && !audioEl.ended);
      const red = reducedMotion();
      if (!red) t += playing ? 0.045 : 0.015;
      if (analyser && bins) analyser.getByteFrequencyData(bins);

      const count = 48;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = pal.c1;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.86, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < count; i++) {
        const a = (i * Math.PI * 2) / count - Math.PI / 2;
        const mag = (bins && playing)
          ? (bins[i % bins.length] / 255)
          : (playing ? (0.35 + 0.55 * Math.abs(Math.sin(t * 2.1 + i * 0.45))) : (0.12 + 0.08 * Math.sin(t + i * 0.35)));
        const r1 = baseR;
        const r2 = baseR + mag * Math.min(cw, ch) * 0.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.strokeStyle = i % 3 === 0 ? pal.c2 : pal.c1;
        ctx.stroke();
      }
      ctx.restore();
      if (!red || playing) {
        rafId = requestAnimationFrame(draw);
      }
    }

    if (!document.hidden) rafId = requestAnimationFrame(draw);
    activeLoops.set(key, () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (cullTimer) clearTimeout(cullTimer);
      document.removeEventListener('visibilitychange', onVis);
      if (audioEl) audioEl.removeEventListener('play', onAudioPlay);
    });
  }

  // ---- Body HTML Builder ----
  function buildStageHtml(obj) {
    const mode = obj.mode || '3d';
    if (mode === '3d' && obj.preset !== 'custom-3d') {
      return `<canvas class="ho-canvas" id="ho-3d-${esc(obj.id)}" aria-label="Interactive 3D Hologram Stage"></canvas>`;
    }
    if (mode === '3d' || mode === 'code') {
      const doc = buildSandboxDoc(obj.code || CUSTOM_CAR_CODE_TEMPLATE, obj.palette);
      return `<iframe class="ho-frame" id="ho-frame-${esc(obj.id)}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(doc)}" title="Holographic Code Sandbox"></iframe>`;
    }
    if (mode === 'chart') {
      return buildChartSvg(obj.chartJson || DEFAULT_CHART_JSON, obj.palette);
    }
    if (mode === 'video') {
      const url = safeUrl(obj.videoUrl);
      if (!url) {
        return `<div class="ho-empty"><strong>Holographic Video Deck</strong>Paste an MP4/WebM/YouTube URL above, upload a local video file, or wire a Video object into this Output Object.</div>`;
      }
      const embed = embedVideoUrl(url);
      if (embed) {
        return `<iframe class="ho-frame" src="${esc(embed)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen title="Holographic Video"></iframe>`;
      }
      return `<div class="ho-media-wrap"><video class="ho-video" src="${esc(url)}" controls playsinline></video></div>`;
    }
    if (mode === 'audio') {
      const url = safeUrl(obj.audioUrl);
      return `<div class="ho-audio-stage">
        <canvas class="ho-audio-viz" id="ho-aud-viz-${esc(obj.id)}"></canvas>
        ${url
          ? `<audio class="ho-audio-el" id="ho-aud-el-${esc(obj.id)}" src="${esc(url)}" controls crossorigin="anonymous"></audio>`
          : `<div class="ho-empty"><strong>Audio Spectrum Ready</strong>Paste an audio URL or upload MP3/WAV/OGG above to drive the holographic spectrum.</div>`}
      </div>`;
    }
    if (mode === 'image') {
      const url = safeUrl(obj.imageUrl);
      if (!url) {
        return `<div class="ho-empty"><strong>Holographic Image Inspector</strong>Paste an image URL, upload a file, or wire an Image object in.</div>`;
      }
      return `<div class="ho-media-wrap"><img class="ho-img ho-img-holo" src="${esc(url)}" alt="Holographic output image"></div>`;
    }
    return '';
  }

  function buildSubbarHtml(obj) {
    const id = jsStr(obj.id);
    const mode = obj.mode || '3d';
    if (mode === '3d') {
      const preset = obj.preset || 'car-parts';
      const isNative = preset !== 'custom-3d';
      return `<div class="ho-subbar">
        <select onchange="AssimilisHoloOutput.setPreset('${id}', this.value)" title="3D Hologram Assembly">
          <option value="car-parts" ${preset === 'car-parts' ? 'selected' : ''}>Car Parts Exploded 3D</option>
          <option value="arc-reactor" ${preset === 'arc-reactor' ? 'selected' : ''}>Arc Reactor Core 3D</option>
          <option value="custom-3d" ${preset === 'custom-3d' ? 'selected' : ''}>Custom 3D Code</option>
        </select>
        ${isNative ? `
          <label class="ho-slider-wrap" title="Explode / Assemble parts">
            <span>EXPLODE</span>
            <input type="range" min="0" max="100" value="${Number(obj.explode) || 0}" oninput="AssimilisHoloOutput.setExplode('${id}', this.value)">
          </label>
          <button type="button" class="ho-btn ${obj.autoExplode ? 'active' : 'act'}" onclick="AssimilisHoloOutput.toggleField('${id}','autoExplode')">Pulse</button>
          <button type="button" class="ho-btn ${obj.playing !== false ? 'active' : 'act'}" onclick="AssimilisHoloOutput.toggleField('${id}','playing')">${obj.playing !== false ? 'Pause' : 'Play'}</button>
          <select onchange="AssimilisHoloOutput.setRenderStyle('${id}', this.value)" title="Hologram Shader">
            <option value="fresnel" ${(obj.renderStyle || 'fresnel') === 'fresnel' ? 'selected' : ''}>Fresnel Glass</option>
            <option value="wire" ${obj.renderStyle === 'wire' ? 'selected' : ''}>Wireframe</option>
            <option value="xray" ${obj.renderStyle === 'xray' ? 'selected' : ''}>X-Ray CAD</option>
          </select>
        ` : `<button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.runCode('${id}')">▶ Run 3D Code</button>`}
      </div>`;
    }
    if (mode === 'code') {
      return `<div class="ho-subbar">
        <span>SANDBOXED HTML / JS / SVG / CANVAS / WEBGL</span>
        <span class="ho-spacer"></span>
        <button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.runCode('${id}')">▶ Run (Ctrl+Enter)</button>
      </div>`;
    }
    if (mode === 'chart') {
      return `<div class="ho-subbar">
        <span>HOLOGRAPHIC TELEMETRY JSON</span>
        <span class="ho-spacer"></span>
        <button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.toggleChartKind('${id}')">Switch Line / Bar</button>
        <button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.setView('${id}','split')">Edit JSON</button>
      </div>`;
    }
    const urlField = mode === 'video' ? 'videoUrl' : (mode === 'audio' ? 'audioUrl' : 'imageUrl');
    const accept = mode === 'video' ? 'video/*' : (mode === 'audio' ? 'audio/*' : 'image/*');
    const ph = mode === 'video' ? 'Paste MP4 / WebM / YouTube URL…' : (mode === 'audio' ? 'Paste MP3 / WAV / OGG URL…' : 'Paste Image URL…');
    return `<div class="ho-subbar">
      <input type="url" value="${esc(obj[urlField] || '')}" placeholder="${ph}" onchange="AssimilisHoloOutput.setMediaUrl('${id}','${urlField}',this.value)">
      <label class="ho-btn act" style="cursor:pointer">Upload<input type="file" accept="${accept}" hidden onchange="AssimilisHoloOutput.uploadLocal('${id}','${urlField}',this)"></label>
    </div>`;
  }

  function buildBodyHtml(obj) {
    if (!obj.mode) Object.assign(obj, defaultData(obj));
    const id = jsStr(obj.id);
    const mode = obj.mode || '3d';
    const view = obj.view || 'stage';
    const pal = obj.palette || 'cyan';
    const fx = obj.fx === false ? 'off' : 'on';
    const tag = mode === '3d'
      ? ((PRESETS[obj.preset] && PRESETS[obj.preset].tag) || 'STARK CAD // 3D HOLOGRAM')
      : (`ASSIMILIS HOLO OUTPUT // ${mode.toUpperCase()}`);
    const editorVal = mode === 'chart' ? (obj.chartJson || DEFAULT_CHART_JSON) : (obj.code || CUSTOM_CAR_CODE_TEMPLATE);
    const slots = Array.isArray(obj.slots) ? obj.slots : [];

    return `
      <div class="ho-shell" id="ho-shell-${esc(obj.id)}" data-palette="${esc(pal)}" data-fx="${fx}">
        <div class="ho-bar">
          <div class="ho-modes" role="tablist" aria-label="Output media mode">
            ${['3d', 'code', 'chart', 'video', 'audio', 'image'].map((m) =>
              `<button type="button" class="ho-btn ${mode === m ? 'active' : ''}" data-ho-mode="${m}" onclick="AssimilisHoloOutput.setMode('${id}','${m}')">${m.toUpperCase()}</button>`
            ).join('')}
          </div>
          <div class="ho-views" role="group" aria-label="Stage layout">
            ${[['stage', 'Stage'], ['split', 'Split'], ['code', 'Code']].map(([v, lbl]) =>
              `<button type="button" class="ho-btn ${view === v ? 'active' : ''}" onclick="AssimilisHoloOutput.setView('${id}','${v}')">${lbl}</button>`
            ).join('')}
          </div>
          <div class="ho-palettes" aria-label="Hologram palette">
            ${[['cyan', '#00e5ff'], ['amber', '#ffb300'], ['violet', '#e879f9'], ['emerald', '#22c55e']].map(([p, hex]) =>
              `<button type="button" class="ho-dot ${pal === p ? 'active' : ''}" style="--dot-c:${hex}" title="${p} hologram" aria-label="${p} hologram" onclick="AssimilisHoloOutput.setPalette('${id}','${p}')"></button>`
            ).join('')}
          </div>
          <span class="ho-spacer"></span>
          <button type="button" class="ho-btn ${fx === 'on' ? 'active' : 'act'}" title="Toggle Iron Man HUD glow & scanlines" onclick="AssimilisHoloOutput.toggleField('${id}','fx')">HUD FX</button>
          <button type="button" class="ho-btn act" title="Pull data from wired IN port" onclick="AssimilisHoloOutput.pullWire('${id}')">⬇ Wire</button>
          <button type="button" class="ho-btn act" title="Project to floating Core Hologram panel" onclick="AssimilisHoloOutput.popOutHud('${id}')">◈ Core HUD</button>
          <button type="button" class="ho-btn act" title="Export standalone HTML artifact" onclick="AssimilisHoloOutput.exportHtml('${id}')">Export</button>
        </div>
        ${buildSubbarHtml(obj)}
        <div class="ho-work" data-view="${esc(view)}">
          <div class="ho-stage" id="ho-stage-${esc(obj.id)}">
            <div class="ho-grid-bg" aria-hidden="true"></div>
            <div class="ho-reticle tl" aria-hidden="true"></div>
            <div class="ho-reticle tr" aria-hidden="true"></div>
            <div class="ho-reticle bl" aria-hidden="true"></div>
            <div class="ho-reticle br" aria-hidden="true"></div>
            <div class="ho-hud-tag">${esc(tag)}</div>
            ${buildStageHtml(obj)}
            <div class="ho-scan" aria-hidden="true"></div>
            <div class="ho-hud-stat" id="ho-stat-${esc(obj.id)}">${mode === '3d' ? 'DRAG TO ORBIT · SCROLL TO ZOOM' : 'HOLOGRAM READY'}</div>
          </div>
          <div class="ho-editor">
            <div class="ho-editor-head">
              <span>${mode === 'chart' ? 'Chart Telemetry JSON' : 'Live Hologram Code (HTML / JS / SVG / 3D)'}</span>
              <button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.runCode('${id}')">▶ Apply</button>
            </div>
            <textarea class="ho-code" id="ho-code-${esc(obj.id)}" spellcheck="false"
              onkeydown="if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();AssimilisHoloOutput.runCode('${id}');}"
              onchange="AssimilisHoloOutput.updateCodeDraft('${id}', this.value)">${esc(editorVal)}</textarea>
          </div>
        </div>
        <div class="ho-slots" aria-label="Stored output slots">
          ${slots.map((s, idx) =>
            `<div class="ho-slot ${idx === (obj.activeSlot || 0) ? 'active' : ''}" onclick="AssimilisHoloOutput.loadSlot('${id}',${idx})">
              <span>${esc(s.name || ('Slot ' + (idx + 1)))}</span>
              ${slots.length > 1 ? `<button type="button" class="ho-slot-x" title="Remove slot" onclick="event.stopPropagation();AssimilisHoloOutput.deleteSlot('${id}',${idx})">&times;</button>` : ''}
            </div>`
          ).join('')}
          <button type="button" class="ho-btn act" onclick="AssimilisHoloOutput.saveSlot('${id}')" title="Store current view as a reusable slot">+ Store Slot</button>
        </div>
      </div>
    `;
  }

  function mount(obj) {
    if (!obj || obj.type !== 'output') return;
    stopLoop('3d-' + obj.id);
    stopLoop('aud-' + obj.id);
    const mode = obj.mode || '3d';
    if (mode === '3d' && obj.preset !== 'custom-3d') {
      const c = document.getElementById('ho-3d-' + obj.id);
      const st = document.getElementById('ho-stat-' + obj.id);
      if (c) mountNative3D(c, st, obj);
    } else if (mode === 'audio') {
      const c = document.getElementById('ho-aud-viz-' + obj.id);
      const a = document.getElementById('ho-aud-el-' + obj.id);
      if (c) mountAudioViz(c, a, obj);
    }
  }

  // ---- Interactive Controls ----
  function setMode(id, mode) {
    const obj = getObj(id);
    if (!obj) return;
    obj.mode = mode;
    if (mode === 'code' && obj.view === 'stage') obj.view = 'split';
    persistAndRefresh(obj, true);
  }

  function setView(id, view) {
    const obj = getObj(id);
    if (!obj) return;
    obj.view = view;
    persistAndRefresh(obj, true);
  }

  function setPalette(id, palette) {
    const obj = getObj(id);
    if (!obj) return;
    obj.palette = palette;
    persistAndRefresh(obj, true);
  }

  function setPreset(id, preset) {
    const obj = getObj(id);
    if (!obj) return;
    obj.preset = preset;
    if (preset === 'custom-3d' && obj.view === 'stage') obj.view = 'split';
    persistAndRefresh(obj, true);
  }

  function setExplode(id, val) {
    const obj = getObj(id);
    if (!obj) return;
    obj.explode = Math.max(0, Math.min(100, Number(val) || 0));
    obj.autoExplode = false;
    persistAndRefresh(obj, false);
  }

  function setRenderStyle(id, style) {
    const obj = getObj(id);
    if (!obj) return;
    obj.renderStyle = style;
    persistAndRefresh(obj, false);
  }

  function toggleField(id, field) {
    const obj = getObj(id);
    if (!obj) return;
    obj[field] = !obj[field];
    persistAndRefresh(obj, true);
  }

  function updateCodeDraft(id, value) {
    const obj = getObj(id);
    if (!obj) return;
    if (obj.mode === 'chart') obj.chartJson = value;
    else obj.code = value;
    persistAndRefresh(obj, false);
  }

  function runCode(id) {
    const obj = getObj(id);
    if (!obj) return;
    const ta = document.getElementById('ho-code-' + id);
    if (ta) {
      if (obj.mode === 'chart') obj.chartJson = ta.value;
      else {
        obj.code = ta.value;
        if (obj.mode === '3d') obj.preset = 'custom-3d';
      }
    }
    persistAndRefresh(obj, true);
  }

  function toggleChartKind(id) {
    const obj = getObj(id);
    if (!obj) return;
    try {
      const d = JSON.parse(obj.chartJson || DEFAULT_CHART_JSON);
      d.kind = d.kind === 'bar' ? 'line' : 'bar';
      obj.chartJson = JSON.stringify(d, null, 2);
    } catch (_) {}
    persistAndRefresh(obj, true);
  }

  function setMediaUrl(id, field, val) {
    const obj = getObj(id);
    if (!obj) return;
    obj[field] = String(val || '').trim();
    persistAndRefresh(obj, true);
  }

  function uploadLocal(id, field, input) {
    const obj = getObj(id);
    const file = input && input.files && input.files[0];
    if (!obj || !file) return;
    const url = URL.createObjectURL(file);
    obj[field] = url;
    persistAndRefresh(obj, true);
  }

  function saveSlot(id) {
    const obj = getObj(id);
    if (!obj) return;
    obj.slots = Array.isArray(obj.slots) ? obj.slots : [];
    const label = `${(obj.mode || '3d').toUpperCase()} #${obj.slots.length + 1}`;
    obj.slots.push({
      id: 'slot-' + Date.now().toString(36),
      name: label,
      mode: obj.mode,
      preset: obj.preset,
      explode: obj.explode,
      code: obj.code,
      chartJson: obj.chartJson,
      videoUrl: obj.videoUrl,
      audioUrl: obj.audioUrl,
      imageUrl: obj.imageUrl
    });
    obj.activeSlot = obj.slots.length - 1;
    persistAndRefresh(obj, true);
  }

  function loadSlot(id, idx) {
    const obj = getObj(id);
    if (!obj || !Array.isArray(obj.slots) || !obj.slots[idx]) return;
    const s = obj.slots[idx];
    obj.activeSlot = idx;
    if (s.mode) obj.mode = s.mode;
    if (s.preset) obj.preset = s.preset;
    if (typeof s.explode === 'number') obj.explode = s.explode;
    if (s.code !== undefined) obj.code = s.code;
    if (s.chartJson !== undefined) obj.chartJson = s.chartJson;
    if (s.videoUrl !== undefined) obj.videoUrl = s.videoUrl;
    if (s.audioUrl !== undefined) obj.audioUrl = s.audioUrl;
    if (s.imageUrl !== undefined) obj.imageUrl = s.imageUrl;
    persistAndRefresh(obj, true);
  }

  function deleteSlot(id, idx) {
    const obj = getObj(id);
    if (!obj || !Array.isArray(obj.slots) || obj.slots.length <= 1) return;
    obj.slots.splice(idx, 1);
    obj.activeSlot = Math.max(0, Math.min(obj.activeSlot || 0, obj.slots.length - 1));
    loadSlot(id, obj.activeSlot);
  }

  function receivePayload(obj, raw) {
    if (!obj || !raw) return false;
    const text = String(raw).trim();
    if (!text) return false;
    // Detect fenced code block from AI Brain
    const fence = text.match(/```(?:html|svg|js|javascript|json)?\s*\n([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : text;
    if (/^https?:\/\/\S+$/i.test(body)) {
      if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(body) || /youtube\.com|youtu\.be|vimeo\.com/i.test(body)) {
        obj.mode = 'video'; obj.videoUrl = body;
      } else if (/\.(mp3|wav|ogg|m4a|flac)(\?|$)/i.test(body)) {
        obj.mode = 'audio'; obj.audioUrl = body;
      } else if (/\.(png|jpe?g|webp|gif|svg|avif)(\?|$)/i.test(body)) {
        obj.mode = 'image'; obj.imageUrl = body;
      } else {
        obj.mode = 'code'; obj.code = `<iframe src="${esc(body)}" style="width:100%;height:100%;border:0"></iframe>`;
      }
      persistAndRefresh(obj, true);
      return true;
    }
    try {
      const parsed = JSON.parse(body);
      if (parsed && (Array.isArray(parsed.series) || Array.isArray(parsed.values))) {
        obj.mode = 'chart';
        obj.chartJson = JSON.stringify(parsed, null, 2);
        persistAndRefresh(obj, true);
        return true;
      }
    } catch (_) {}
    obj.mode = 'code';
    obj.code = body;
    persistAndRefresh(obj, true);
    return true;
  }

  function pullWire(id) {
    const obj = getObj(id);
    if (!obj) return;
    try {
      if (window.AssimilisWorld && typeof window.AssimilisWorld.getPortInputData === 'function') {
        const incoming = window.AssimilisWorld.getPortInputData(obj.id, 'in');
        if (incoming) receivePayload(obj, incoming);
      }
    } catch (_) {}
  }

  function popOutHud(id) {
    const obj = getObj(id);
    if (!obj || !window.AssimilisHolo) return;
    const mode = obj.mode || '3d';
    if (mode === '3d') {
      const body = obj.preset === 'custom-3d' ? (obj.code || CUSTOM_CAR_CODE_TEMPLATE) : (obj.preset || 'car-parts');
      window.AssimilisHolo.summon({ media: '3d', title: obj.title || '3D Hologram', body });
    } else if (mode === 'code') {
      window.AssimilisHolo.summon({ media: 'html', title: obj.title || 'Holo Code', body: obj.code || CUSTOM_CAR_CODE_TEMPLATE });
    } else if (mode === 'chart') {
      window.AssimilisHolo.summon({ media: 'chart', title: obj.title || 'Holo Telemetry', body: obj.chartJson || DEFAULT_CHART_JSON });
    } else if (mode === 'video' && obj.videoUrl) {
      window.AssimilisHolo.summon({ media: 'video', title: obj.title || 'Holo Video', src: obj.videoUrl });
    } else if (mode === 'audio' && obj.audioUrl) {
      window.AssimilisHolo.summon({ media: 'audio', title: obj.title || 'Holo Audio', src: obj.audioUrl });
    } else if (mode === 'image' && obj.imageUrl) {
      window.AssimilisHolo.summon({ media: 'image', title: obj.title || 'Holo Image', src: obj.imageUrl });
    }
  }

  function exportHtml(id) {
    const obj = getObj(id);
    if (!obj) return;
    const doc = buildSandboxDoc(obj.mode === 'chart' ? buildChartSvg(obj.chartJson, obj.palette) : (obj.code || CUSTOM_CAR_CODE_TEMPLATE), obj.palette);
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (obj.title || 'assimilis-holo-output').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.html';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function outputText(obj) {
    if (!obj) return '';
    if (obj.mode === 'video') return obj.videoUrl || '';
    if (obj.mode === 'audio') return obj.audioUrl || '';
    if (obj.mode === 'image') return obj.imageUrl || '';
    if (obj.mode === 'chart') return obj.chartJson || '';
    return obj.code || '';
  }

  // Standalone panel helper for AssimilisHolo (Core HUD panels with media='3d'|'html'|'audio')
  function mountHudPanel(panelEl, media, body) {
    if (!panelEl) return;
    if (media === '3d') {
      const key = String(body || '').trim();
      if (key === 'car-parts' || key === 'arc-reactor') {
        const c = panelEl.querySelector('canvas.ho-canvas');
        const st = panelEl.querySelector('.ho-hud-stat');
        if (c) {
          mountNative3D(c, st, {
            id: 'hud-' + Date.now().toString(36),
            preset: key,
            palette: 'cyan',
            explode: 55,
            autoExplode: true,
            playing: true,
            renderStyle: 'fresnel',
            fx: true
          });
        }
      }
    }
  }

  window.AssimilisHoloOutput = {
    PRESETS,
    defaultData,
    buildBodyHtml,
    mount,
    buildSandboxDoc,
    buildChartSvg,
    setMode,
    setView,
    setPalette,
    setPreset,
    setExplode,
    setRenderStyle,
    toggleField,
    updateCodeDraft,
    runCode,
    toggleChartKind,
    setMediaUrl,
    uploadLocal,
    saveSlot,
    loadSlot,
    deleteSlot,
    receivePayload,
    pullWire,
    popOutHud,
    exportHtml,
    outputText,
    mountHudPanel
  };
})();
