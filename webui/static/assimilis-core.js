/* The Core: the brain depth, fully zoomed out (the UI reference of 2026-11-17, "the core, fully zoomed out").
 *
 * Every memory and object is a point of light inside one core, with the Assimilis eye at the centre. Each group has its
 * own tilted orbit (promises, AI brains, memory, tools, business records, the canvas, the server), memories are points
 * along spokes, and an outer shell of dashed arcs shows how big each group is. It listens (the rings draw in and ripple
 * toward the centre), thinks (filaments run to the nodes it is reading), speaks (the core pulses with the voice) and
 * points (a beam to a node, and the view flies there).
 *
 * Drawn on one canvas with additive blending, from our own geometry; the reference images set the feel only. Idle, it
 * draws ten frames a second and barely moves; with reduced motion it is a still picture that changes only on state; it
 * stops drawing when hidden. The page (assimilis-notes.js) gives it the nodes, the state and the readouts' anchors.
 *
 * window.AssimilisCore.mount(host, opts) -> view; the pure geometry is AssimilisCore.geom (Node tests run it).
 */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  // Inner to outer. r: radius (core radii); tilt: how far the orbit leans back; node: which way it leans; speed: rad/s.
  const RINGS = [
    { id: 'promises', label: 'Promises', r: 0.30, tilt: 1.12, node: 0.35, speed: 0.022 },
    { id: 'brains', label: 'AI brains', r: 0.42, tilt: 1.02, node: 1.45, speed: -0.017 },
    { id: 'memory', label: 'Memory', r: 0.54, tilt: 1.24, node: 2.55, speed: 0.013 },
    { id: 'tools', label: 'Tools', r: 0.65, tilt: 0.94, node: 3.70, speed: -0.011 },
    { id: 'records', label: 'Business records', r: 0.75, tilt: 1.18, node: 4.60, speed: 0.009 },
    { id: 'canvas', label: 'On this canvas', r: 0.85, tilt: 1.08, node: 5.45, speed: -0.007 },
    { id: 'server', label: 'This server', r: 0.95, tilt: 1.30, node: 0.95, speed: 0.005 }
  ];
  RINGS.forEach((g, i) => { g.i = i; g.ct = Math.cos(g.tilt); g.st = Math.sin(g.tilt); g.cn = Math.cos(g.node); g.sn = Math.sin(g.node); });
  const RING_BY = new Map(RINGS.map((g) => [g.id, g]));
  const MAX_PER_RING = 160;          // more on one orbit than this: the first 160 are drawn, the readouts keep the count
  const MAX_MEMORY_POINTS = 1600;    // one point per memory up to this, shared out between the stores
  const SPOKE_POINTS = 36;
  const SHELL_R = 1.1;
  const CAM_F = 2.6;                 // the camera's distance, in core radii
  const ZOOM_MIN = 1, ZOOM_MAX = 3.2, LABEL_ZOOM = 1.25;
  const IDLE_MS = 100;               // idle: ten frames a second
  const SEGS = 96;

  // ---- geometry (pure) ----------------------------------------------------------------------------------------------
  function ringPoint(g, theta, scale) {
    const r = g.r * (scale || 1), c = Math.cos(theta), s = Math.sin(theta);
    const x = r * c, y = r * s * g.ct, z = r * s * g.st;
    return [x * g.cn - y * g.sn, x * g.sn + y * g.cn, z];
  }
  // The camera turns the core (yaw about the vertical, then pitch), then perspective.
  function camera(p, cam) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy, y1 = p[1];
    return [x1, y1 * cp - z1 * sp, y1 * sp + z1 * cp];
  }
  function perspective(z) { return CAM_F / (CAM_F + z); }
  // The yaw and pitch that bring a point to the front, facing the viewer.
  function facing(p) {
    const rho = Math.hypot(p[0], p[2]);
    return { yaw: Math.atan2(p[0], -p[2]), pitch: Math.atan2(-p[1], rho) };
  }
  // Evenly spread directions on a sphere (the golden spiral): the memory spokes.
  function spokeDirs(n) {
    const out = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(Math.max(0, 1 - y * y)), a = ga * i;
      out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    return out;
  }
  // Points for each store: one per memory while they fit under the cap, otherwise shared out by size (every store
  // with memories keeps at least one point).
  function shareOut(stores, cap) {
    const counts = stores.map((s) => Math.max(0, Math.floor(Number(s.count) || 0)));
    const total = counts.reduce((a, b) => a + b, 0);
    if (total <= cap) return counts;
    const out = counts.map((c) => (c ? Math.max(1, Math.floor((c / total) * cap)) : 0));
    let over = out.reduce((a, b) => a + b, 0) - cap;
    for (let i = 0; over > 0 && i < out.length * 4; i += 1) {
      const k = out.indexOf(Math.max(...out));
      if (out[k] <= 1) break;
      out[k] -= 1; over -= 1;
    }
    return out;
  }
  // The nodes and memory points, placed: each node on its group's orbit, evenly spaced; memories along spokes.
  function layout(graph) {
    const rings = (graph && graph.rings) || {};
    const nodes = [];
    RINGS.forEach((g) => {
      const list = (Array.isArray(rings[g.id]) ? rings[g.id] : []).filter((n) => n && n.id).slice(0, MAX_PER_RING);
      list.forEach((n, i) => nodes.push(Object.assign({}, n, { ring: g.id, theta0: (i / list.length) * TAU + g.i * 0.7 })));
    });
    const stores = Array.isArray(graph && graph.memories) ? graph.memories.filter((s) => s && s.count > 0) : [];
    const share = shareOut(stores, MAX_MEMORY_POINTS);
    const spokes = share.map((k) => Math.ceil(k / SPOKE_POINTS));
    const dirs = spokeDirs(Math.max(1, spokes.reduce((a, b) => a + b, 0)));
    const points = [];
    let d = 0;
    stores.forEach((s, si) => {
      let left = share[si];
      for (let k = 0; k < spokes[si]; k += 1, d += 1) {
        const dir = dirs[d], here = Math.min(SPOKE_POINTS, left);
        left -= here;
        for (let j = 0; j < here; j += 1) {
          const r = 0.16 + (0.88 * (j + 0.5)) / SPOKE_POINTS + ((j * 7919 + d * 104729) % 97) / 97 * 0.015;
          points.push({ store: s.store || s.id || '', x: dir[0] * r, y: dir[1] * r, z: dir[2] * r, si });
        }
      }
    });
    return { nodes, points, stores };
  }
  // A shell of dashed arcs, one per group, each as long as the group is big (at least a sliver).
  function shellArcs(counts) {
    const live = RINGS.filter((g) => (counts[g.id] || 0) > 0);
    const total = live.reduce((a, g) => a + counts[g.id], 0);
    if (!total) return [];
    const gap = 0.05, min = 0.12, free = TAU - gap * live.length;
    const raw = live.map((g) => Math.max(min, (counts[g.id] / total) * free));
    const scale = free / raw.reduce((a, b) => a + b, 0);
    let a = -Math.PI / 2;
    return live.map((g, i) => {
      const len = raw[i] * scale, arc = { id: g.id, label: g.label, count: counts[g.id], from: a, to: a + len };
      a += len + gap;
      return arc;
    });
  }
  function clampZoom(z) { return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  // ---- colours (from the tokens) ---------------------------------------------------------------------------------
  const THEMES = {
    violet: ['--as-core-violet', '--as-core-magenta', '--as-core-hot', ['#9051e1', '#e61478', '#fff3fb']],
    amber: ['--as-core-amber', '--as-core-amber-glow', '--as-core-amber-hot', ['#e8892a', '#ffb347', '#fff4e0']],
    cyan: ['--as-core-cyan', '--as-core-cyan-glow', '--as-core-cyan-hot', ['#1aa7c9', '#5ee7ff', '#effcff']]
  };
  function hexRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixRgb(a, b, t) { return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)); }
  function themeColors(name, read) {
    const t = THEMES[name] || THEMES.violet;
    const get = (v, i) => hexRgb(read ? read(v) : '') || hexRgb(t[3][i]);
    const line = get(t[0], 0), glow = get(t[1], 1), hot = get(t[2], 2);
    const magenta = hexRgb(read ? read('--as-brand-magenta') : '') || [230, 20, 120];
    const warn = hexRgb(read ? read('--as-warn') : '') || [224, 164, 58];
    const danger = hexRgb(read ? read('--as-danger') : '') || [229, 95, 88];
    const bg = hexRgb(read ? read('--as-core-bg') : '') || [5, 4, 10];
    const rings = RINGS.map((g, i) => mixRgb(glow, line, i / (RINGS.length - 1)));
    return { name: THEMES[name] ? name : 'violet', bg, line, glow, hot, magenta, warn, danger, rings };
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  const geom = { RINGS, MAX_PER_RING, MAX_MEMORY_POINTS, SPOKE_POINTS, ZOOM_MIN, ZOOM_MAX, LABEL_ZOOM, ringPoint, camera,
    perspective, facing, spokeDirs, shareOut, layout, shellArcs, clampZoom, themeColors, hexRgb };

  // ---- the view ------------------------------------------------------------------------------------------------------
  function mount(host, opts) {
    opts = opts || {};
    const doc = host.ownerDocument || document;
    const win = doc.defaultView || root;
    const cv = doc.createElement('canvas');
    cv.className = 'core-canvas';
    cv.tabIndex = 0;
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', opts.label || 'The Core: every memory and object around the eye');
    host.appendChild(cv);
    const eyeHost = doc.createElement('div');
    eyeHost.className = 'core-eye';
    eyeHost.setAttribute('aria-hidden', 'true');
    eyeHost.style.visibility = 'hidden';           // shown once the first frame has placed it on the centre
    host.appendChild(eyeHost);
    let eye = null;
    if (win.AssimilisEye && opts.eye !== false) {
      try { eye = win.AssimilisEye.mount(eyeHost, { look: 'orb', hud: true, idleStill: true }); } catch (_) { eye = null; }
      const svg = eyeHost.querySelector && eyeHost.querySelector('svg');
      if (svg) svg.setAttribute('aria-hidden', 'true');
    }
    const reduced = () => { try { return win.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
    const readVar = (v) => { try { return win.getComputedStyle(doc.documentElement).getPropertyValue(v).trim(); } catch (_) { return ''; } };

    const S = {
      graph: { nodes: [], points: [], stores: [] }, byId: new Map(), counts: {}, arcs: [],
      cam: { yaw: 0.35, pitch: -0.28, zoom: 1, panX: 0, panY: 0 }, fly: null,
      state: 'idle', level: 0, beats: [], ripples: [], reading: [], lit: null, beams: [], pulses: [], hover: null,
      anchors: [], theme: themeColors(opts.theme || 'violet', readVar), t0: now(), lastFrame: 0, raf: 0, timer: 0,
      running: false, hidden: false, w: 0, h: 0, dpr: 1, floor: null, floorKey: '', sprites: new Map(),
      stats: { frames: 0, total: 0, max: 0, last: 0, points: 0 }, proj: new Float32Array(0), drawnAt: 0
    };
    function now() { return (win.performance && win.performance.now) ? win.performance.now() : Date.now(); }

    // A soft round glow, drawn once per colour and size and reused (drawImage is far cheaper than a gradient a dot).
    function sprite(c, hot) {
      const key = c.join(',') + (hot ? 'h' : '');
      let sp = S.sprites.get(key);
      if (sp) return sp;
      sp = doc.createElement('canvas');
      sp.width = sp.height = 64;
      const g = sp.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, hot ? 'rgba(255,255,255,1)' : rgba(c, 0.95));
      gr.addColorStop(0.18, rgba(c, 0.75));
      gr.addColorStop(0.5, rgba(c, 0.18));
      gr.addColorStop(1, rgba(c, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      S.sprites.set(key, sp);
      return sp;
    }

    function size() {
      const w = host.clientWidth || 0, h = host.clientHeight || 0;
      const raw = Math.min(2, win.devicePixelRatio || 1);
      const dpr = Math.max(1, Math.min(raw, Math.sqrt(4.2e6 / Math.max(1, w * h))));    // at most ~4 million pixels
      if (w !== S.w || h !== S.h || dpr !== S.dpr) {
        S.w = w; S.h = h; S.dpr = dpr;
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
        S.floor = null;
      }
      return w > 0 && h > 0;
    }
    function view() {
      const base = Math.min(S.w * 0.4, S.h * 0.34);
      return { cx: S.w / 2 + S.cam.panX, cy: S.h * 0.4 + S.cam.panY, R: base * S.cam.zoom, base };
    }
    function project(p, v, out, o) {
      const q = camera(p, S.cam), s = perspective(q[2]);
      out[o] = v.cx + q[0] * s * v.R; out[o + 1] = v.cy + q[1] * s * v.R; out[o + 2] = s; out[o + 3] = q[2];
    }

    // The grid floor: a faint perspective grid under the core, drawn once per size and theme.
    function floor() {
      const key = S.w + 'x' + S.h + ':' + S.theme.name;
      if (S.floor && S.floorKey === key) return S.floor;
      const f = doc.createElement('canvas');
      f.width = cv.width; f.height = cv.height;
      const g = f.getContext('2d');
      g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      const horizon = S.h * 0.66, vx = S.w / 2;
      g.strokeStyle = rgba(S.theme.line, 0.09);
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 1; i <= 9; i += 1) {
        const y = horizon + (S.h - horizon) * Math.pow(i / 9, 1.9);
        g.moveTo(0, y); g.lineTo(S.w, y);
      }
      for (let i = -14; i <= 14; i += 1) { g.moveTo(vx + i * 8, horizon); g.lineTo(vx + i * S.w * 0.16, S.h); }
      g.stroke();
      const fade = g.createLinearGradient(0, horizon, 0, horizon + 60);
      fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = fade;
      g.fillRect(0, horizon - 1, S.w, 62);
      S.floor = f; S.floorKey = key;
      return f;
    }

    function ringScale(t) {
      let k = 1;
      if (S.state === 'listening') k *= 0.92;                       // the rings draw in
      if (S.level > 0.01) k *= 1 + 0.05 * S.level;                  // and pulse out with the voice
      return k;
    }

    function nodePos(n, t, k) {
      const g = RING_BY.get(n.ring);
      return ringPoint(g, n.theta0 + g.speed * t, k);
    }

    function draw() {
      const t0 = now();
      if (!size()) return false;
      const ctx = cv.getContext('2d');
      const t = (Date.now() - S.startWall) / 1000;
      const v = view(), C = S.theme, still = reduced();
      const k = ringScale(t);
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgba(C.bg, 1);
      ctx.fillRect(0, 0, S.w, S.h);
      ctx.drawImage(floor(), 0, 0, S.w, S.h);

      // Traces: hairlines from each readout to the shell.
      if (S.anchors.length) {
        ctx.strokeStyle = rgba(C.line, 0.22);
        ctx.lineWidth = 1;
        ctx.beginPath();
        S.anchors.forEach((a) => {
          const ang = Math.atan2(a.y - v.cy, a.x - v.cx), rr = v.R * SHELL_R * 1.02;
          const ex = v.cx + Math.cos(ang) * rr, ey = v.cy + Math.sin(ang) * rr;
          const mx = a.x + (ex - a.x) * 0.45;
          ctx.moveTo(a.x, a.y); ctx.lineTo(mx, a.y); ctx.lineTo(ex, ey);
        });
        ctx.stroke();
        ctx.fillStyle = rgba(C.glow, 0.5);
        S.anchors.forEach((a) => {
          const ang = Math.atan2(a.y - v.cy, a.x - v.cx), rr = v.R * SHELL_R * 1.02;
          ctx.fillRect(v.cx + Math.cos(ang) * rr - 1.5, v.cy + Math.sin(ang) * rr - 1.5, 3, 3);
        });
      }

      ctx.globalCompositeOperation = 'lighter';
      // The shell: one dashed arc per group, as long as the group is big.
      const spin = still ? 0 : t * 0.01;
      ctx.lineWidth = Math.max(2, v.R * 0.018);
      ctx.setLineDash([2, 3]);
      S.arcs.forEach((a) => {
        ctx.strokeStyle = rgba(C.rings[RING_BY.get(a.id).i], 0.55);
        ctx.beginPath();
        ctx.arc(v.cx, v.cy, v.R * SHELL_R, a.from + spin, a.to + spin);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Memories: points along spokes.
      const pts = S.graph.points;
      if (S.proj.length < pts.length * 4) S.proj = new Float32Array(pts.length * 4);
      const memSpin = still ? 0 : t * 0.006, cs = Math.cos(memSpin), sn = Math.sin(memSpin);
      const P = S.proj;
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        project([(p.x * cs + p.z * sn) * k, p.y * k, (-p.x * sn + p.z * cs) * k], v, P, i * 4);
      }
      // Five steps of brightness by depth, one fill colour each (not one per point).
      if (!S.bucket || S.bucket.length < pts.length) S.bucket = new Uint8Array(pts.length);
      for (let i = 0; i < pts.length; i += 1) S.bucket[i] = Math.round(4 * Math.max(0, Math.min(1, 0.5 - P[i * 4 + 3] * 0.6)));
      for (let b = 0; b <= 4; b += 1) {
        ctx.fillStyle = rgba(C.rings[2], (0.18 + 0.12 * b).toFixed(2));
        for (let i = 0; i < pts.length; i += 1) {
          if (S.bucket[i] !== b) continue;
          const s = P[i * 4 + 2] * 1.3;
          ctx.fillRect(P[i * 4] - s / 2, P[i * 4 + 1] - s / 2, s, s);
        }
      }

      // The orbits: a hairline each, brighter on the near side.
      const live = new Set(S.graph.nodes.map((n) => n.ring));
      const tmp = new Float32Array(4);
      S.ringPaths = {};
      RINGS.forEach((g) => {
        if (!live.has(g.id)) return;
        const path = [];
        for (let i = 0; i <= SEGS; i += 1) {
          project(ringPoint(g, (i / SEGS) * TAU, k), v, tmp, 0);
          path.push([tmp[0], tmp[1], tmp[3]]);
        }
        S.ringPaths[g.id] = path;
        const col = C.rings[g.i];
        for (const near of [false, true]) {
          ctx.strokeStyle = rgba(col, near ? 0.5 : 0.16);
          ctx.lineWidth = near ? 1.1 : 0.8;
          ctx.beginPath();
          for (let i = 0; i < SEGS; i += 1) {
            const a = path[i], b = path[i + 1];
            if ((a[2] + b[2] < 0) !== near) continue;
            ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
          }
          ctx.stroke();
        }
      });

      // Listening: ripples moving in toward the centre.
      if (S.state === 'listening') {
        const phases = still ? [0.45] : [0, 1 / 3, 2 / 3].map((o) => ((t * 0.55 + o) % 1));
        phases.forEach((ph) => {
          ctx.strokeStyle = rgba(C.glow, (0.35 * (1 - ph) + 0.05).toFixed(3));
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(v.cx, v.cy, v.R * (1.02 - ph * 0.86), 0, TAU);
          ctx.stroke();
        });
      }
      // Speaking: a ripple outward on each word.
      S.beats = S.beats.filter((b) => t - b.at < 1.4);
      S.beats.forEach((b) => {
        const ph = (t - b.at) / 1.4;
        ctx.strokeStyle = rgba(C.hot, (0.3 * (1 - ph) * b.level).toFixed(3));
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(v.cx, v.cy, v.R * (0.12 + ph * 0.95), 0, TAU);
        ctx.stroke();
      });

      // The nodes, projected.
      const N = S.graph.nodes;
      const where = new Map();
      for (const n of N) {
        project(nodePos(n, still ? 0 : t, k), v, tmp, 0);
        where.set(n.id, [tmp[0], tmp[1], tmp[2], tmp[3]]);
      }
      S.where = where;

      // Thinking: filaments from the centre to the nodes it is reading.
      if (S.state === 'thinking') {
        const targets = S.reading.map((id) => where.get(id)).filter(Boolean).slice(0, 24);
        targets.forEach((p, ti) => filament(ctx, v.cx, v.cy, p[0], p[1], t, ti, C));
        if (!targets.length) {                                    // nothing named yet: a shimmer in the core
          ctx.strokeStyle = rgba(C.glow, 0.25);
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let i = 0; i < 9; i += 1) {
            const a = (i / 9) * TAU + t * 0.6, r1 = v.R * 0.13, r2 = v.R * (0.2 + 0.05 * Math.sin(t * 3 + i));
            ctx.moveTo(v.cx + Math.cos(a) * r1, v.cy + Math.sin(a) * r1); ctx.lineTo(v.cx + Math.cos(a) * r2, v.cy + Math.sin(a) * r2);
          }
          ctx.stroke();
        }
      }
      // Beams: the core pointing at a node.
      const wall = Date.now();
      S.beams = S.beams.filter((b) => b.until > wall);
      S.beams.forEach((b) => {
        const p = where.get(b.id);
        if (!p) return;
        const fade = Math.min(1, (b.until - wall) / 1200);
        [[6, 0.08], [2.5, 0.22], [1, 0.75]].forEach(([lw, a]) => {
          ctx.strokeStyle = rgba(C.magenta, (a * fade).toFixed(3));
          ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(v.cx, v.cy); ctx.lineTo(p[0], p[1]); ctx.stroke();
        });
        if (!still) {
          const f = ((wall - b.from) / 900) % 1;
          ctx.drawImage(sprite(C.hot, true), v.cx + (p[0] - v.cx) * f - 6, v.cy + (p[1] - v.cy) * f - 6, 12, 12);
        }
      });

      // Each node: a point of light, bigger and brighter on the near side; lit ones in the eye's magenta.
      const lit = S.lit && S.lit.until > wall ? S.lit.ids : null;
      if (S.lit && S.lit.until <= wall) S.lit = null;
      for (const n of N) {
        const p = where.get(n.id), g = RING_BY.get(n.ring);
        const near = Math.max(0, Math.min(1, 0.55 - p[3] * 0.7));
        let col = C.rings[g.i], sz = (5 + 7 * near) * p[2];
        if (n.state === 'down') col = C.danger;
        else if (n.state === 'warning') col = C.warn;
        if (n.state === 'active' || n.busy) sz *= 1.35;
        if (n.done) sz *= 0.6;
        const isLit = lit && lit.has(n.id);
        if (isLit) { col = C.magenta; sz = Math.max(sz, 13) * (1 + 0.12 * Math.sin(t * 4)); }
        if (n.id === S.hover || (S.fly && S.fly.id === n.id)) sz *= 1.6;
        ctx.globalAlpha = isLit ? 1 : 0.45 + 0.55 * near;
        ctx.drawImage(sprite(col, isLit), p[0] - sz / 2, p[1] - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
      // Reminders: a node pulses once.
      S.pulses = S.pulses.filter((q) => wall - q.at < 1600);
      S.pulses.forEach((q) => {
        const p = where.get(q.id);
        if (!p) return;
        const ph = (wall - q.at) / 1600;
        ctx.strokeStyle = rgba(C.magenta, (0.9 * (1 - ph)).toFixed(3));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 + ph * 34, 0, TAU); ctx.stroke();
      });

      // The centre: white-hot, inside segmented rings that turn slowly.
      const pulse = 1 + 0.25 * S.level + (S.state === 'thinking' && !still ? 0.06 * Math.sin(t * 5) : 0);
      const hotR = v.R * 0.2 * pulse;
      const core = ctx.createRadialGradient(v.cx, v.cy, 0, v.cx, v.cy, hotR);
      core.addColorStop(0, rgba(C.hot, 1)); core.addColorStop(0.12, rgba(C.hot, 0.9)); core.addColorStop(0.3, rgba(C.glow, 0.55));
      core.addColorStop(0.6, rgba(C.line, 0.16)); core.addColorStop(1, rgba(C.line, 0));
      ctx.fillStyle = core;
      ctx.fillRect(v.cx - hotR, v.cy - hotR, hotR * 2, hotR * 2);
      [[0.13, 18, 1], [0.165, 36, -1], [0.2, 9, 1]].forEach(([rr, n, dir], i) => {
        const a0 = still ? 0 : t * 0.15 * dir;
        ctx.strokeStyle = rgba(i === 1 ? C.hot : C.glow, i === 1 ? 0.35 : 0.5);
        ctx.lineWidth = i === 2 ? 2.2 : 1.2;
        for (let s = 0; s < n; s += 1) {
          const a = a0 + (s / n) * TAU;
          ctx.beginPath();
          ctx.arc(v.cx, v.cy, v.R * rr * pulse, a, a + (TAU / n) * 0.55);
          ctx.stroke();
        }
      });

      // Words: the group labels along their arcs and the near nodes' names, when you come closer (and the one under
      // the pointer at any zoom).
      ctx.globalCompositeOperation = 'source-over';
      ctx.textBaseline = 'middle';
      const close = S.cam.zoom >= LABEL_ZOOM;
      if (close) {
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
        S.arcs.forEach((a) => {
          const mid = (a.from + a.to) / 2 + spin, r = v.R * SHELL_R + 14;
          arcText(ctx, `${a.label.toUpperCase()} · ${a.count}`, v.cx, v.cy, r, mid, rgba(C.hot, 0.75));
        });
        ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
        const near = N.map((n) => [n, where.get(n.id)]).filter(([, p]) => p[3] < 0.05).sort((a, b) => a[1][3] - b[1][3]).slice(0, 40);
        near.forEach(([n, p]) => label(ctx, n.label, p[0] + 8, p[1], rgba(C.hot, 0.8)));
      }
      const hov = S.hover && where.get(S.hover);
      const hn = S.hover && S.byId.get(S.hover);
      if (hov && hn) {
        ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
        label(ctx, hn.label, hov[0] + 10, hov[1] - 7, '#fff');
        if (hn.info) { ctx.font = '11px ui-sans-serif, system-ui, sans-serif'; label(ctx, String(hn.info).slice(0, 80), hov[0] + 10, hov[1] + 8, rgba(C.hot, 0.7)); }
      }

      // The eye sits on the centre.
      placeEye(v);
      const ms = now() - t0;
      S.stats.frames += 1; S.stats.total += ms; S.stats.last = ms; S.stats.max = Math.max(S.stats.max, ms);
      S.stats.points = pts.length + N.length;
      S.drawnAt = Date.now();
      return true;
    }

    function filament(ctx, x0, y0, x1, y1, t, i, C) {
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      const segs = 7;
      ctx.strokeStyle = rgba(C.glow, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      for (let s = 1; s < segs; s += 1) {
        const f = s / segs, j = Math.sin(t * 3.1 + i * 1.7 + s * 2.3) * Math.min(14, len * 0.06) * Math.sin(Math.PI * f);
        ctx.lineTo(x0 + dx * f + nx * j, y0 + dy * f + ny * j);
      }
      ctx.lineTo(x1, y1);
      ctx.stroke();
      const f = (t * 0.8 + i * 0.13) % 1;
      ctx.drawImage(sprite(C.hot, true), x0 + dx * f - 4, y0 + dy * f - 4, 8, 8);
    }
    function label(ctx, text, x, y, colour) {
      const s = String(text || '').slice(0, 48);
      if (!s) return;
      const w = ctx.measureText(s).width;
      ctx.fillStyle = 'rgba(5,4,10,0.72)';
      ctx.fillRect(x - 3, y - 8, w + 6, 16);
      ctx.fillStyle = colour;
      ctx.fillText(s, x, y);
    }
    // Text along a circle, centred on an angle.
    function arcText(ctx, text, cx, cy, r, mid, colour) {
      const widths = Array.from(text).map((ch) => ctx.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0);
      let a = mid - total / r / 2;
      const flip = Math.sin(mid) > 0.2;                          // on the lower half, read left to right the other way
      const chars = Array.from(text);
      if (flip) { chars.reverse(); widths.reverse(); a = mid - total / r / 2; }
      ctx.fillStyle = colour;
      chars.forEach((ch, i) => {
        const ca = a + widths[i] / 2 / r;
        ctx.save();
        ctx.translate(cx + Math.cos(ca) * r, cy + Math.sin(ca) * r);
        ctx.rotate(ca + (flip ? -Math.PI / 2 : Math.PI / 2));
        ctx.fillText(ch, -widths[i] / 2, 0);
        ctx.restore();
        a += widths[i] / r;
      });
    }
    let eyeBox = '';
    function placeEye(v) {
      const sz = Math.round(Math.max(48, Math.min(150, v.R * 0.3)));
      const box = Math.round(v.cx - sz / 2) + ',' + Math.round(v.cy - sz / 2) + ',' + sz;
      if (box === eyeBox) return;
      eyeBox = box;
      eyeHost.style.width = eyeHost.style.height = sz + 'px';
      eyeHost.style.transform = `translate(${Math.round(v.cx - sz / 2)}px,${Math.round(v.cy - sz / 2)}px)`;
      eyeHost.style.visibility = '';
    }

    // ---- motion -----------------------------------------------------------------------------------------------------
    function busy() {
      const wall = Date.now();
      return S.state !== 'idle' || S.level > 0.01 || S.fly || S.drag || S.beams.length || S.pulses.length || S.beats.length ||
        (S.lit && S.lit.until > wall);
    }
    function step() {
      S.raf = 0; S.timer = 0;
      if (!S.running || S.hidden) return;
      if (S.fly) {
        const f = Math.min(1, (Date.now() - S.fly.at) / S.fly.ms), e = ease(f);
        ['yaw', 'pitch', 'zoom', 'panX', 'panY'].forEach((key) => { S.cam[key] = S.fly.from[key] + (S.fly.to[key] - S.fly.from[key]) * e; });
        if (f >= 1) { const done = S.fly.then; S.fly = null; emitView(); if (done) done(); }
      }
      S.level *= 0.9;
      draw();
      schedule();
    }
    function schedule() {
      if (!S.running || S.hidden || S.raf || S.timer) return;
      if (reduced()) return;                                     // a still picture; state changes redraw it
      if (busy()) S.raf = win.requestAnimationFrame(step);
      else S.timer = win.setTimeout(step, IDLE_MS);
    }
    function kick() {
      if (reduced() || !S.running) { if (S.running && !S.hidden) draw(); return; }
      if (S.timer) { win.clearTimeout(S.timer); S.timer = 0; }
      if (!S.raf) S.raf = win.requestAnimationFrame(step);
    }
    function stop() {
      if (S.raf) win.cancelAnimationFrame(S.raf);
      if (S.timer) win.clearTimeout(S.timer);
      S.raf = 0; S.timer = 0;
    }
    S.startWall = Date.now();
    const onVis = () => { S.hidden = !!doc.hidden; if (S.hidden) stop(); else kick(); };
    doc.addEventListener('visibilitychange', onVis);
    let ro = null;
    if (win.ResizeObserver) { ro = new win.ResizeObserver(() => { S.floor = null; kick(); }); ro.observe(host); }

    function emitView() { if (opts.onView) { try { opts.onView({ zoom: S.cam.zoom }); } catch (_) {} } }
    function flyTo(id, zoom, then) {
      const n = S.byId.get(id);
      if (!n) return false;
      const t = reduced() ? 0 : (Date.now() - S.startWall) / 1000;
      const p = nodePos(n, t, 1);
      const face = facing(p);
      const to = { yaw: face.yaw, pitch: Math.max(-1.1, Math.min(1.1, face.pitch * 0.5)), zoom: clampZoom(zoom || 1.7), panX: 0, panY: 0 };
      // Centre the node: where it lands after the turn, at the new zoom.
      const keep = S.cam;
      S.cam = Object.assign({}, keep, to, { panX: 0, panY: 0 });
      const v = view(), out = new Float32Array(4);
      project(p, v, out, 0);
      S.cam = keep;
      to.panX = Math.max(-S.w * 0.35, Math.min(S.w * 0.35, v.cx - out[0]));
      to.panY = Math.max(-S.h * 0.3, Math.min(S.h * 0.3, v.cy - out[1]));
      const from = { yaw: S.cam.yaw, pitch: S.cam.pitch, zoom: S.cam.zoom, panX: S.cam.panX, panY: S.cam.panY };
      // The shorter way round.
      while (to.yaw - from.yaw > Math.PI) to.yaw -= TAU;
      while (from.yaw - to.yaw > Math.PI) to.yaw += TAU;
      if (reduced()) { Object.assign(S.cam, to); emitView(); draw(); if (then) then(); return true; }
      S.fly = { id, from, to, at: Date.now(), ms: 900, then };
      kick();
      return true;
    }

    // ---- pointer, wheel, keys ---------------------------------------------------------------------------------------
    function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function hit(x, y) {
      if (!S.where) return null;
      let best = null, bestScore = Infinity;
      S.where.forEach((p, id) => {
        const d2 = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
        if (d2 > 18 * 18) return;
        const score = d2 + p[3] * 60;                            // the nearer of two close nodes wins
        if (score < bestScore) { best = id; bestScore = score; }
      });
      return best;
    }
    const pointers = new Map();
    let down = null, pinch = null;
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      pointers.set(e.pointerId, local(e));
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, zoom: S.cam.zoom };
        down = null;
        return;
      }
      const [x, y] = local(e);
      down = { x, y, yaw: S.cam.yaw, pitch: S.cam.pitch, id: hit(x, y), moved: false };
      S.fly = null;
    });
    cv.addEventListener('pointermove', (e) => {
      const [x, y] = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [x, y]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        zoomTo(pinch.zoom * (Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d));
        return;
      }
      if (!down) {
        const id = hit(x, y);
        if (id !== S.hover) { S.hover = id; cv.style.cursor = id ? 'pointer' : 'grab'; kick(); }
        return;
      }
      if (Math.hypot(x - down.x, y - down.y) > 4) down.moved = true;
      if (down.moved) {
        S.drag = true;
        S.cam.yaw = down.yaw + (x - down.x) * 0.006;
        S.cam.pitch = Math.max(-1.2, Math.min(1.2, down.pitch + (y - down.y) * 0.006));
        kick();
      }
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!down) return;
      const d = down; down = null; S.drag = false;
      if (!d.moved && opts.onPick) opts.onPick(d.id ? S.byId.get(d.id) || null : null);
      kick();
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => { if (S.hover && !down) { S.hover = null; kick(); } });
    cv.addEventListener('dblclick', (e) => { e.preventDefault(); reset(); });
    function zoomTo(z) {
      const next = clampZoom(z);
      if (next === S.cam.zoom) return;
      S.cam.zoom = next;
      if (next === ZOOM_MIN) { S.cam.panX *= 0.5; S.cam.panY *= 0.5; }
      emitView();
      kick();
    }
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      S.fly = null;
      if (e.deltaY < 0 && S.cam.zoom >= ZOOM_MAX - 1e-6) { if (opts.onZoomPast) opts.onZoomPast(); return; }
      zoomTo(S.cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (turn && !e.altKey) { e.preventDefault(); S.cam.yaw += turn[0]; S.cam.pitch = Math.max(-1.2, Math.min(1.2, S.cam.pitch + turn[1])); kick(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(S.cam.zoom * 1.15); }
      else if (e.key === '-') { e.preventDefault(); zoomTo(S.cam.zoom / 1.15); }
      else if (e.key === '0') { e.preventDefault(); reset(); }
    });
    function reset() {
      S.fly = null;
      const from = Object.assign({}, S.cam), to = { yaw: 0.35, pitch: -0.28, zoom: 1, panX: 0, panY: 0 };
      if (reduced()) { Object.assign(S.cam, to); emitView(); draw(); return; }
      while (to.yaw - from.yaw > Math.PI) to.yaw -= TAU;
      while (from.yaw - to.yaw > Math.PI) to.yaw += TAU;
      S.fly = { id: '', from, to, at: Date.now(), ms: 700 };
      kick();
    }

    // ---- what the page tells it -------------------------------------------------------------------------------------
    const api = {
      setGraph(graph) {
        S.graph = layout(graph);
        S.byId = new Map(S.graph.nodes.map((n) => [n.id, n]));
        const counts = {};
        RINGS.forEach((g) => { counts[g.id] = (graph && graph.rings && Array.isArray(graph.rings[g.id])) ? graph.rings[g.id].length : 0; });
        S.counts = counts;
        S.arcs = shellArcs(counts);
        if (S.hover && !S.byId.has(S.hover)) S.hover = null;
        kick();
      },
      setState(name) {
        const st = ['listening', 'thinking', 'speaking'].includes(name) ? name : 'idle';
        if (st === S.state) return;
        S.state = st;
        if (eye) { try { eye.setThinking(st === 'thinking'); eye.setMood(st === 'listening' || st === 'speaking' ? st : ''); } catch (_) {} }
        kick();
      },
      // A word was spoken: the core pulses out with it (browser speech gives no audio level, so each word is a beat).
      beat(level) {
        const l = Math.max(0.2, Math.min(1, Number(level) || 0.7));
        S.level = Math.max(S.level, l);
        S.beats.push({ at: (Date.now() - S.startWall) / 1000, level: l });
        if (S.beats.length > 8) S.beats.shift();
        kick();
      },
      reading(ids) { S.reading = (ids || []).filter((id) => S.byId.has(id)); kick(); },
      light(ids, ms) {
        const set = new Set((ids || []).filter((id) => S.byId.has(id)));
        S.lit = set.size ? { ids: set, until: Date.now() + (ms || 12000) } : null;
        kick();
        return set.size;
      },
      point(id, ms) {
        if (!S.byId.has(id)) return false;
        S.beams = S.beams.filter((b) => b.id !== id).concat({ id, from: Date.now(), until: Date.now() + (ms || 6000) });
        kick();
        return true;
      },
      pulse(id) { if (!S.byId.has(id)) return false; S.pulses.push({ id, at: Date.now() }); kick(); return true; },
      flyTo,
      // Pull a node forward, then open it.
      pull(id, then) { api.point(id, 2500); return flyTo(id, 2, then); },
      reset,
      zoom() { return S.cam.zoom; },
      setZoom(z) { zoomTo(z); },
      node(id) { return S.byId.get(id) || null; },
      nodes() { return S.graph.nodes.slice(); },
      setAnchors(list) { S.anchors = (list || []).filter((a) => a && isFinite(a.x) && isFinite(a.y)); kick(); },
      setTheme(name) { S.theme = themeColors(name, readVar); S.sprites.clear(); S.floor = null; kick(); return S.theme.name; },
      theme() { return S.theme.name; },
      start() { if (S.running) return; S.running = true; S.hidden = !!doc.hidden; kick(); },
      pause() { S.running = false; stop(); },
      redraw() { return draw(); },
      stats() {
        const f = S.stats.frames || 1;
        return { frames: S.stats.frames, avgMs: +(S.stats.total / f).toFixed(2), maxMs: +S.stats.max.toFixed(2), lastMs: +S.stats.last.toFixed(2),
          points: S.stats.points, memoryPoints: S.graph.points.length, nodes: S.graph.nodes.length, width: S.w, height: S.h,
          dpr: +S.dpr.toFixed(2), running: S.running && !!(S.raf || S.timer), mode: S.raf ? 'frames' : S.timer ? 'idle' : 'still' };
      },
      resetStats() { S.stats = { frames: 0, total: 0, max: 0, last: 0, points: S.stats.points }; },
      canvas: cv,
      destroy() {
        api.pause();
        doc.removeEventListener('visibilitychange', onVis);
        if (ro) ro.disconnect();
        host.removeChild(cv);
        host.removeChild(eyeHost);
      }
    };
    return api;
  }

  const AssimilisCore = { mount, geom };
  if (typeof module !== 'undefined' && module.exports) module.exports = AssimilisCore;
  if (root) root.AssimilisCore = AssimilisCore;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
