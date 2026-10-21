// THE FILM — agentshak.exe rebrand, v5 "all out". Draws frame t as a pure function of t.
// Real TikTok profile (from the screenshot) → the bio counts "updating.... 0%" to 100% → the new 3-line bio types
// (the page slides down for line 3) → the picture loads on an electric ring → the profile falls out of focus by
// colour doubling into a dark, vibrant Spider-Verse world → the logo forms with lightning, glitch frames,
// halftone reveals and flares → it docks into the profile picture while the name decodes.
(function () {
  const U = globalThis.U, G = globalThis.G, S = globalThis.SCORE, Studio = globalThis.Studio, UI = globalThis.UI;
  const { ev, BEAT, T } = S;
  const { clamp, lerp, ease } = U;
  const W = G.W, H = G.H;
  const K = W / 717; // screenshot pixels → frame pixels
  const C = { cyan: '#18C7F2', pink: '#FE7AB3', ink: '#121212', red: '#FF070B', ocyan: '#0CC8ED', gray: '#8A8B91', text: '#161823', caret: '#FE2C55' };
  const A = {}; // assets built in init

  // ---------- layout (measured on the screenshots, 717-px space × K) ----------
  const L = {
    nameX: 30 * K, nameY: 222 * K, nameW: 213 * K,
    handleY: 258 * K, handleW: 180 * K,
    bio1Y: 424 * K, bio2Y: 452 * K, bio3Y: 482 * K, bioW: 306 * K,
    split: 466 * K, shift: 30 * K, // everything below the bio slides down one line when line 3 appears
    pfp: { x: 597 * K, y: 267 * K, r: 90 * K },
    plus: { x: 663 * K, y: 334 * K, r: 21 * K },
    bubbleOld: { x: 527 * K, y: 155 * K, w: 139 * K, h: 50 * K },
    bubbleNew: { x: 513 * K, y: 155 * K, w: 169 * K, h: 52 * K },
  };
  const EC = { x: W / 2, y: 820 }; // where the logo forms
  const ES = 660; // emblem drawn size
  const DISC = (ES * 1.035) / 2; // white disc behind it = the profile picture's look
  const WM_Y = 545; // wordmark baseline below the emblem centre
  const PRE = 0.34; // how long a piece takes to gather before it lands
  const HITS = [ev.drop, ev.cap, ev.bottom, ev.lock, ev.agent, ev.shak];

  const tq = (t) => Math.floor(t * 15 + 1e-6) / 15; // "on twos": 15 drawings a second
  const mk = (w, h) => G.makeCanvas(w, h);
  const sil = (src, color) => { const c = mk(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); return c; };
  const blurred = (src, color, blur, pad) => { const c = mk(src.width + pad * 2, src.height + pad * 2), g = c.getContext('2d'); g.filter = `blur(${blur}px)`; g.drawImage(sil(src, color), pad, pad); return c; };
  const font = (size, fam = 'Inter', weight = 400) => `${weight} ${size}px "${fam}"`;
  const kf = (t, ks) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) { const [t1, v1, e] = ks[i], [t0, v0] = ks[i - 1]; if (t <= t1) return lerp(v0, v1, (e || ease.inOutCubic)(clamp((t - t0) / (t1 - t0)))); } return ks[ks.length - 1][1]; };
  const SCR = 'agentshak01#$%_x/\\<>';
  const scramble = (target, from, t, t0, t1, seed) => {
    const n = Math.round(lerp(from.length, target.length, clamp((t - t0) / ((t1 - t0) * 0.4))));
    let s = '';
    for (let i = 0; i < n; i++) {
      const lock = t0 + (t1 - t0) * (0.35 + 0.65 * (i / Math.max(1, target.length - 1)));
      s += t >= lock && i < target.length ? target[i] : SCR[Math.floor(U.hash(i, Math.floor(t * 15), seed) * SCR.length)];
    }
    return s;
  };
  // how hard the last hit still rings (1 right on it, decaying)
  const hitK = (t, rate = 5, list = HITS) => { let k = 0; for (const h of list) if (t >= h) k = Math.max(k, Math.exp(-(t - h) * rate)); return k; };

  // =====================================================================
  // init
  // =====================================================================
  async function init() {
    await Studio.loadFont('Bangers', 'assets/Bangers-Regular.ttf', 400);
    await Studio.loadFont('Space Mono', 'assets/SpaceMono-Bold.ttf', 700);
    const old = await Studio.loadImage('assets/old.jpg');
    const src = await Studio.loadImage('assets/emblem_src.png');

    // profile base from the real screenshot, the animated parts painted out, cut into a top and a lower part
    const b = mk(W, H), bg = b.getContext('2d');
    bg.imageSmoothingQuality = 'high';
    bg.fillStyle = '#fff'; bg.fillRect(0, 0, W, H);
    bg.drawImage(old, 0, 0, 717, 940, 0, 0, 717 * K, 940 * K);
    bg.fillStyle = '#fff';
    bg.fillRect(22 * K, 160 * K, 300 * K, 112 * K); // name + handle
    bg.fillRect(22 * K, 396 * K, 500 * K, 66 * K); // bio
    bg.fillRect(495 * K, 140 * K, 222 * K, 232 * K); // picture, bubble, plus
    const sp = Math.round(L.split), lowH = Math.ceil(940 * K - sp);
    A.top = mk(W, sp); A.top.getContext('2d').drawImage(b, 0, 0, W, sp, 0, 0, W, sp);
    A.low = mk(W, lowH); A.low.getContext('2d').drawImage(b, 0, sp, W, lowH, 0, 0, W, lowH);
    A.nav = mk(W, Math.ceil(188 * K)); A.nav.getContext('2d').drawImage(old, 0, 1412, 717, 188, 0, 0, W, 188 * K);
    const r0 = 92, op = mk(2 * r0 * K, 2 * r0 * K);
    op.getContext('2d').drawImage(old, 597 - r0, 267 - r0, 2 * r0, 2 * r0, 0, 0, op.width, op.height);
    A.oldPfp = op;

    // the emblem: white background flood-filled away from the edges (same as the logo pack)
    const sw = src.width, sh = src.height, c0 = mk(sw, sh), g0 = c0.getContext('2d'); g0.drawImage(src, 0, 0);
    const sd = g0.getImageData(0, 0, sw, sh).data;
    let x0 = sw, y0 = sh, x1 = 0, y1 = 0;
    for (let y = 0; y < 840; y++) for (let x = 0; x < sw; x++) { const i = (y * sw + x) * 4; if (Math.min(sd[i], sd[i + 1], sd[i + 2]) < 230) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    x0 -= 6; y0 -= 6; x1 += 6; y1 += 6;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, e = mk(w, h), eg = e.getContext('2d');
    eg.drawImage(src, x0, y0, w, h, 0, 0, w, h);
    const id = eg.getImageData(0, 0, w, h), d = id.data;
    const minc = (p) => Math.min(d[p], d[p + 1], d[p + 2]);
    const gone = new Uint8Array(w * h), stack = [];
    const push = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const k = y * w + x; if (gone[k] || minc(k * 4) < 226) return; gone[k] = 1; stack.push(k); };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); } for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (stack.length) { const k = stack.pop(), x = k % w, y = (k / w) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
    for (let k = 0; k < w * h; k++) if (gone[k]) d[k * 4 + 3] = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (gone[k]) continue; if (gone[k - 1] || gone[k + 1] || gone[k - w] || gone[k + w]) { const mn = minc(k * 4); if (mn > 170) d[k * 4 + 3] = Math.round(Math.min(255, ((255 - mn) * 255) / 85)); } }
    eg.putImageData(id, 0, 0);
    A.emblem = e;

    // split along the two transparent gaps: cap / band / bottom
    const g1 = [], g2 = [];
    for (let x = Math.round(w * 0.22); x < w * 0.78; x += 3) {
      let first = -1, last = -1;
      for (let y = 0; y < h; y++) if (d[(y * w + x) * 4 + 3] > 60) { if (first < 0) first = y; last = y; }
      const runs = []; let rs = -1;
      for (let y = first; y <= last; y++) { const o = d[(y * w + x) * 4 + 3] > 60; if (!o && rs < 0) rs = y; if (o && rs >= 0) { runs.push([rs, y - rs]); rs = -1; } }
      const big = runs.filter((r) => r[1] >= 8).sort((a, c) => c[1] - a[1]).slice(0, 2).sort((a, c) => a[0] - c[0]);
      if (big.length === 2) { g1.push([x, big[0][0] + big[0][1] / 2]); g2.push([x, big[1][0] + big[1][1] / 2]); }
    }
    const fit = (pts) => { const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n; let num = 0, den = 0; for (const [x, y] of pts) { num += (x - mx) * (y - my); den += (x - mx) ** 2; } const k = num / den; return (x) => my + k * (x - mx); };
    const line1 = fit(g1), line2 = fit(g2);
    const parts = [0, 1, 2].map(() => { const c = mk(w, h); return { c, g: c.getContext('2d') }; });
    for (const p of parts) p.id = p.g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; if (d[i + 3] === 0) continue;
      const which = y < line1(x) ? 0 : y < line2(x) ? 1 : 2;
      const o = parts[which].id.data; o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = d[i + 3];
    }
    const GP = 60; // glow padding (source px)
    A.pieces = parts.map((p) => { p.g.putImageData(p.id, 0, 0); return { img: p.c, red: sil(p.c, C.red), cyan: sil(p.c, C.ocyan), glow: blurred(p.c, '#7FE9FF', 22, GP) }; });
    A.emblemRed = sil(e, C.red); A.emblemCyan = sil(e, C.ocyan);
    A.GP = GP; A.ew = w;

    // final profile picture (emblem on white, as uploaded)
    const P = 540, pf = mk(P, P), pg = pf.getContext('2d'), side = Math.max(w, h) * 1.035, sc = P / side;
    pg.fillStyle = '#fff'; pg.fillRect(0, 0, P, P); pg.drawImage(e, (P - w * sc) / 2, (P - h * sc) / 2, w * sc, h * sc);
    A.newPfp = pf;

    // Ben-Day dot fields in neon: magenta heavy toward the top-left, electric blue toward the bottom-right
    const field = (color, cx, cy, reach, size) => {
      const c = mk(W, H), g = c.getContext('2d'); g.fillStyle = color;
      for (let yy = 0, row = 0; yy < H + 30; yy += 12, row++) for (let xx = (row % 2) * 12; xx < W + 30; xx += 24) {
        const k = clamp(1 - Math.hypot(xx - cx, yy - cy) / reach), r = size * k * k; if (r < 0.6) continue; g.beginPath(); g.arc(xx, yy, r, 0, 7); g.fill();
      }
      return c;
    };
    A.dotsM = field('rgba(255,46,136,0.55)', 0, 200, 1100, 9);
    A.dotsC = field('rgba(0,190,255,0.5)', W, H - 250, 1150, 9);
    A.shards = [];
    for (let i = 0; A.shards.length < 18 && i < 200; i++) {
      const x = U.hash(i, 51) * W, y = U.hash(i, 52) * H;
      if (Math.hypot(x - EC.x, y - EC.y) < 520) continue;
      A.shards.push({ x, y, s: 30 + 120 * U.hash(i, 53) ** 2, rot: U.hash(i, 54) * 6.28, spin: (U.hash(i, 55) - 0.5) * 0.8, depth: U.hash(i, 56),
        col: ['#FF2E88', '#00C2FF', '#FF7A1A', '#FFFFFF', '#8A3BFF'][A.shards.length % 5],
        pts: [0, 1, 2].map((j) => [Math.cos(j * 2.1 + U.hash(i, 57 + j)), Math.sin(j * 2.1 + U.hash(i, 60 + j))]) });
    }
    // scanlines for the glitch frames
    const scn = mk(W, H), sg = scn.getContext('2d'); sg.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < H; y += 3) sg.fillRect(0, y, W, 1); A.scan = scn;

    // working buffers
    A.prof = mk(W, H); A.g0 = mk(W, H); A.g1 = mk(W, H); A.g2 = mk(W, H);
    A.mask = mk(w, h); A.tmp = mk(w, h); A.sweep = mk(w, h);

    // wordmark sizes: "AGENT SHAK" + a ".exe" tag fit 900 px
    const t = mk(10, 10).getContext('2d');
    let fs = 200; t.font = font(fs, 'Bangers'); t.letterSpacing = fs * 0.04 + 'px';
    const wA = t.measureText('AGENT').width, wS = t.measureText('SHAK').width, wSp = t.measureText(' ').width;
    t.letterSpacing = '0px'; t.font = font(fs * 0.5, 'Space Mono', 700); const wE = t.measureText('.exe').width;
    const total = wA + wSp + wS + fs * 0.08 + wE + fs * 0.5 * 0.9 + fs * 0.12;
    const k = 900 / total; fs *= k;
    A.wm = { fs, wA: wA * k, wS: wS * k, wSp: wSp * k, wE: wE * k, total: 900 };
    t.font = font(100, 'Inter', 800); A.nameFs = (100 * L.nameW) / t.measureText('yuhzimi').width;
    t.font = font(100, 'Inter', 400); A.handleFs = (100 * L.handleW) / t.measureText('@itsshakyuhzimi').width;
    A.bioFs = (100 * L.bioW) / t.measureText('@elevedenmediamarketing').width;
  }

  // =====================================================================
  // lightning: midpoint-displaced bolts, re-struck on twos
  // =====================================================================
  function boltPts(x0, y0, x1, y1, seed, rough = 0.24, depth = 6) {
    let pts = [[x0, y0], [x1, y1]];
    for (let dd = 0; dd < depth; dd++) {
      const np = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1], len = Math.hypot(bx - ax, by - ay) || 1;
        const off = (U.hash(seed, dd, i) - 0.5) * len * rough * 2;
        np.push([(ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off], pts[i + 1]);
      }
      pts = np;
    }
    return pts;
  }
  function bolt(ctx, x0, y0, x1, y1, seed, { color = '0,229,255', alpha = 1, width = 1, branch = true } = {}) {
    if (alpha <= 0.02) return;
    const pts = boltPts(x0, y0, x1, y1, seed);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const stroke = (p, k) => { for (const [lw, a, col] of [[11 * width * k, 0.16, color], [4.5 * width * k, 0.5, color], [1.7 * width * k, 1, '255,255,255']]) { ctx.strokeStyle = `rgba(${col},${a * alpha})`; ctx.lineWidth = lw; ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); } };
    stroke(pts, 1);
    if (branch) { const i = 16 + Math.floor(U.hash(seed, 7) * 30), [bx, by] = pts[i], a = Math.atan2(y1 - y0, x1 - x0) + (U.hash(seed, 8) - 0.5) * 1.6, l = Math.hypot(x1 - x0, y1 - y0) * 0.35; stroke(boltPts(bx, by, bx + Math.cos(a) * l, by + Math.sin(a) * l, seed + 99, 0.3, 4), 0.6); }
    ctx.restore();
  }
  function jaggedRing(ctx, x, y, r, a0, a1, seed, { color = '0,229,255', alpha = 1, amp = 6, width = 1 } = {}) {
    if (alpha <= 0.02) return;
    const n = Math.max(8, Math.round(((a1 - a0) * r) / 9)), pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, rr = r + (U.hash(seed, i) - 0.5) * 2 * amp; pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    for (const [lw, a, col] of [[9 * width, 0.18, color], [3.5 * width, 0.55, color], [1.4 * width, 1, '255,255,255']]) { ctx.strokeStyle = `rgba(${col},${a * alpha})`; ctx.lineWidth = lw; ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke(); }
    ctx.restore();
  }

  // =====================================================================
  // glitch: RGB split + displaced slices + blocks + pixel-sort streaks + scanlines (+ inversion on the big one)
  // =====================================================================
  const GLITCH = [
    { t: ev.done, amp: 1.1, n: 3 }, { t: ev.pfpGlitch, amp: 0.8, n: 4 },
    { t: ev.drop, amp: 1.6, n: 4, invert: true }, { t: ev.cap, amp: 1.2, n: 3 }, { t: ev.bottom, amp: 1.2, n: 3 }, { t: ev.lock, amp: 1.0, n: 3 },
    { t: ev.agent, amp: 1.2, n: 3 }, { t: ev.shak, amp: 1.2, n: 3 }, { t: ev.land, amp: 1.0, n: 3 },
  ];
  // micro-glitches: on the off-beats while the logo is alive, on every 4th percent jump, now and then while typing
  for (let b = 4; b < 6; b++) for (let bt = 0; bt < 4; bt++) GLITCH.push({ t: T(b, bt + 0.5), amp: 0.35, n: 1 });
  S.progress.forEach((p, i) => { if (i % 4 === 2) GLITCH.push({ t: p.t, amp: 0.3, n: 1 }); });
  for (let i = 9; i < ev.bio1.text.length; i += 13) GLITCH.push({ t: ev.bio1.at(i), amp: 0.22, n: 1 });
  GLITCH.push({ t: ev.mood[0] + 0.2, amp: 0.6, n: 2 }, { t: ev.dock + 0.5, amp: 0.5, n: 2 });
  function glitchAt(t) { let best = null; for (const g of GLITCH) if (t >= g.t - 1e-6 && t < g.t + g.n / 30 - 1e-6) { const f = Math.round((t - g.t) * 30), v = g.amp * (1 - (f / g.n) * 0.5); if (!best || v > best.amp) best = { amp: v, seed: Math.round(g.t * 100) + f, invert: g.invert && f === 0 }; } return best; }

  function channels(ctx) {
    const cv = ctx.canvas, w = cv.width, h = cv.height;
    for (const c of [A.g0, A.g1, A.g2]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const b0 = A.g0.getContext('2d'); b0.globalCompositeOperation = 'copy'; b0.drawImage(cv, 0, 0);
    for (const [c, col] of [[A.g1, '#FF0000'], [A.g2, '#00FFFF']]) { const g = c.getContext('2d'); g.globalCompositeOperation = 'copy'; g.drawImage(A.g0, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, w, h); }
  }
  function splitRGB(ctx, d) { // red plate one way, green+blue the other
    const cv = ctx.canvas, w = cv.width, h = cv.height, s = w / W;
    channels(ctx);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(A.g1, -d * s, 0); ctx.drawImage(A.g2, d * s, 0); ctx.restore();
  }
  function svGlitch(ctx, g) {
    const cv = ctx.canvas, w = cv.width, h = cv.height, s = w / W, amp = g.amp, seed = g.seed;
    if (g.invert) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    splitRGB(ctx, 6 + 18 * amp);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
    const nS = 4 + Math.round(9 * amp);
    for (let i = 0; i < nS; i++) { // displaced slices
      const y = U.hash(i, seed, 1) * h, hh = (8 + 80 * U.hash(i, seed, 2)) * s, off = (U.hash(i, seed, 3) - 0.5) * 170 * amp * s;
      ctx.drawImage(cv, 0, y, w, hh, off, y, w, hh);
      if (i % 3 === 0) { ctx.fillStyle = i % 2 ? 'rgba(0,229,255,0.25)' : 'rgba(255,46,136,0.25)'; ctx.fillRect(0, y, w, hh); }
    }
    for (let i = 0; i < Math.round(7 * amp); i++) { // blocks lifted from elsewhere
      const bw = (60 + 260 * U.hash(i, seed, 4)) * s, bh = (16 + 110 * U.hash(i, seed, 5)) * s, x = U.hash(i, seed, 6) * (w - bw), y = U.hash(i, seed, 7) * (h - bh);
      const sx = U.hash(i, seed, 8) * (w - bw), sy = U.hash(i, seed, 9) * (h - bh);
      ctx.drawImage(cv, sx, sy, bw, bh, x, y, bw, bh);
      if (i % 4 === 1) { ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff'; ctx.fillRect(x, y, bw, bh); ctx.globalCompositeOperation = 'source-over'; }
    }
    for (let i = 0; i < Math.round(2 * amp); i++) { // pixel-sort streaks: one column dragged sideways
      const x = U.hash(i, seed, 10) * w, y = U.hash(i, seed, 11) * h, hh = (10 + 50 * U.hash(i, seed, 12)) * s;
      ctx.drawImage(cv, x, y, 2 * s, hh, x, y, w * (0.25 + 0.4 * U.hash(i, seed, 13)), hh);
    }
    if (amp > 0.6) { ctx.globalAlpha = Math.min(1, amp); ctx.drawImage(A.scan, 0, 0, w, h); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  // =====================================================================
  // the profile
  // =====================================================================
  const nameText = (t) => (t < ev.dock ? 'yuhzimi' : t < ev.land ? scramble('agentshak', 'yuhzimi', t, ev.dock, ev.land, 3) : 'agentshak');
  function handleText(t) { const h = ev.handle; if (t < h.t0) return h.from; if (t >= h.t1) return h.to; return scramble(h.to, h.from, t, h.t0, h.t1, 5); }
  const slide = (t) => L.shift * ease.outCubic(clamp((t - (ev.bio3.t0 - 0.12)) / 0.22)); // the page makes room for line 3

  function drawBase(ctx, t) {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(A.top, 0, 0);
    ctx.drawImage(A.low, 0, Math.round(L.split + slide(t)));
    ctx.drawImage(A.nav, 0, H - A.nav.height);
  }

  function bioState(t) {
    const L2 = '@elevedenmediamarketing';
    if (t < ev.pctStart) return { l1: 'updating' + '.'.repeat(1 + (Math.floor(t / (BEAT / 2)) % 4)), l2: L2, l3: '' };
    if (t < ev.erase[0]) {
      const pct = S.pctAt(t); let last = ev.pctStart; for (const p of S.progress) if (p.t <= t) last = p.t;
      return { l1: 'updating.... ', pct: pct + '%', pctT: last, l2: L2, l3: '' };
    }
    const [e0, e1] = ev.erase;
    if (t < e1) { const a = 'updating.... 100%', k = Math.max(0, a.length - Math.floor((a.length * (t - e0)) / (e1 - e0))); return { l1: a.slice(0, k), l2: L2, l3: '', caret: 1 }; }
    const type = (tp) => { const n = clamp(Math.floor(((t - tp.t0) / (tp.t1 - tp.t0)) * tp.text.length + 1e-6), 0, tp.text.length); return { s: tp.text.slice(0, n), tNew: tp.at(Math.max(0, n - 1)) }; };
    const a = t < ev.bio1.t0 ? { s: '' } : type(ev.bio1), c = t < ev.bio3.t0 ? { s: '' } : type(ev.bio3);
    const on3 = t >= ev.bio3.t0;
    return { l1: a.s, l2: L2, l3: c.s, caret: !on3 ? 1 : t < ev.pfpGlitch ? 3 : 0, newLine: on3 ? 3 : 1, tNew: on3 ? c.tNew : a.tNew };
  }
  const lineY = (n) => (n === 1 ? L.bio1Y : n === 2 ? L.bio2Y : L.bio3Y);

  function drawBio(ctx, t) {
    const st = bioState(t);
    ctx.font = font(A.bioFs, 'Inter', 400); ctx.fillStyle = C.text;
    ctx.fillText(st.l1, L.nameX, L.bio1Y); ctx.fillText(st.l2, L.nameX, L.bio2Y); if (st.l3) ctx.fillText(st.l3, L.nameX, L.bio3Y);
    if (st.pct) { // the percentage, with a colour-plate flicker on every jump
      const x = L.nameX + ctx.measureText(st.l1).width, k = Math.exp(-(t - st.pctT) * 18);
      ctx.font = font(A.bioFs, 'Inter', 700);
      if (k > 0.05) { ctx.globalAlpha = 0.85 * k; ctx.fillStyle = C.red; ctx.fillText(st.pct, x - 6 * k, L.bio1Y); ctx.fillStyle = C.ocyan; ctx.fillText(st.pct, x + 6 * k, L.bio1Y); ctx.globalAlpha = 1; }
      ctx.fillStyle = S.pctAt(t) >= 100 ? '#11A85A' : C.text; ctx.fillText(st.pct, x, L.bio1Y);
      if (t >= ev.done) { // 100%: the line crackles with electricity
        const w2 = ctx.measureText(st.pct).width, e = Math.exp(-(t - ev.done) * 5), f = Math.floor(t * 15);
        bolt(ctx, L.nameX - 10, L.bio1Y - 12, x + w2 + 18, L.bio1Y - 14, f * 3 + 1, { alpha: e, width: 0.7, branch: false });
        bolt(ctx, L.nameX, L.bio1Y + 6, x + w2 + 10, L.bio1Y - 26, f * 3 + 2, { color: '255,46,136', alpha: e * 0.8, width: 0.6 });
      }
    }
    if (st.tNew != null && t - st.tNew < 0.1) { // newest typed character: red / cyan plates that snap together
      const line = st.newLine === 1 ? st.l1 : st.l3, y = lineY(st.newLine), ch = line.slice(-1), k = 1 - (t - st.tNew) / 0.1;
      ctx.font = font(A.bioFs, 'Inter', 400);
      const x = L.nameX + ctx.measureText(line.slice(0, -1)).width;
      ctx.globalAlpha = 0.85 * k; ctx.fillStyle = C.red; ctx.fillText(ch, x - 5 * k, y); ctx.fillStyle = C.ocyan; ctx.fillText(ch, x + 5 * k, y); ctx.globalAlpha = 1;
    }
    if (st.caret && (Math.floor(t * 4) % 2 === 0 || (t > ev.bio1.t0 && t < ev.bio3.t1))) {
      const ln = st.caret === 1 ? st.l1 : st.l3, y = lineY(st.caret);
      ctx.font = font(A.bioFs, 'Inter', 400); ctx.fillStyle = C.caret; ctx.fillRect(L.nameX + ctx.measureText(ln).width + 3, y - A.bioFs * 0.82, 3.5, A.bioFs * 1.02);
    }
  }

  function drawPfp(ctx, t) {
    const { x, y, r } = L.pfp;
    ctx.save();
    if (t < ev.pfpGlitch) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
      ctx.drawImage(A.oldPfp, x - (r * 92) / 90, y - (r * 92) / 90, (r * 2 * 92) / 90, (r * 2 * 92) / 90);
    } else if (t < ev.pfpGlitch + 0.27) { // the old picture tears apart, on twos
      const f = Math.floor((t - ev.pfpGlitch) * 15), D = (r * 2 * 92) / 90;
      ctx.beginPath(); ctx.arc(x, y, r * 1.08, 0, 7); ctx.clip();
      for (let s = 0; s < 9; s++) {
        const sy = (s / 9) * A.oldPfp.height, shh = A.oldPfp.height / 9, off = (U.hash(s, f, 1) - 0.5) * 70 * (f + 1);
        ctx.drawImage(A.oldPfp, 0, sy, A.oldPfp.width, shh, x - D / 2 + off, y - D / 2 + (s / 9) * D, D, D / 9 + 1);
      }
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = f % 2 ? 'rgba(255,7,11,0.35)' : 'rgba(12,200,237,0.35)'; ctx.fillRect(x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
      ctx.globalCompositeOperation = 'source-over';
      if (f >= 2) { ctx.fillStyle = `rgba(20,16,36,${clamp((f - 1) / 3)})`; ctx.fillRect(x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2); }
    } else { // loading: a dark disc with an electric ring
      ctx.fillStyle = '#141024'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      let u = 0; for (const s of S.ringSteps) if (s.t <= t) u = s.u;
      const rr = r * 0.74, f = Math.floor(t * 15);
      ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.stroke();
      if (u > 0) {
        const cg = ctx.createConicGradient(-Math.PI / 2, x, y); cg.addColorStop(0, C.ocyan); cg.addColorStop(0.6, '#7B6CFF'); cg.addColorStop(1, C.pink);
        ctx.strokeStyle = cg; ctx.lineCap = 'round'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(x, y, rr, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); ctx.stroke();
        jaggedRing(ctx, x, y, rr, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2, f, { alpha: 0.9, amp: 5, width: 0.7 });
        const ha = -Math.PI / 2 + u * Math.PI * 2; // a spark at the head of the ring, arcing outward
        bolt(ctx, x + Math.cos(ha) * rr, y + Math.sin(ha) * rr, x + Math.cos(ha + 0.5) * (r * 1.35), y + Math.sin(ha + 0.5) * (r * 1.35), f + 5, { alpha: 0.8, width: 0.5, branch: false });
      }
      ctx.font = font(r * 0.3, 'Space Mono', 700); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#E8F7FF';
      ctx.fillText(Math.round(u * 100) + '%', x, y + 2);
    }
    ctx.restore();
  }

  function drawPlus(ctx, sc = 1) {
    const { x, y, r } = L.plus;
    if (sc <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#20C3EE'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.48, 0); ctx.lineTo(r * 0.48, 0); ctx.moveTo(0, -r * 0.48); ctx.lineTo(0, r * 0.48); ctx.stroke();
    ctx.restore();
  }

  function drawBubble(ctx, text, b, sc) {
    if (sc <= 0.01) return;
    const cx = b.x + b.w / 2, cy = b.y + b.h;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    ctx.shadowColor = 'rgba(0,0,0,0.12)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, b.h / 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 18 * K, b.y + b.h + 16 * K, 4.5 * K, 0, 7); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.font = font(19 * K, 'Inter', 700); ctx.fillStyle = '#8A8B91'; ctx.textAlign = 'center';
    ctx.fillText(text, cx, b.y + b.h * 0.66);
    ctx.restore();
  }

  function profile(ctx, t, { pfp = true } = {}) {
    drawBase(ctx, t);
    const name = nameText(t), pop = t >= ev.land ? 1 + 0.1 * Math.exp(-(t - ev.land) * 10) * Math.cos((t - ev.land) * 30) : 1;
    ctx.save(); ctx.translate(L.nameX, L.nameY); ctx.scale(pop, pop);
    ctx.font = font(A.nameFs, 'Inter', 800);
    if (t >= ev.dock && t < ev.land + 0.2) { const j = t < ev.land ? 6 : 6 * (1 - (t - ev.land) / 0.2); ctx.globalAlpha = 0.75; ctx.fillStyle = C.red; ctx.fillText(name, -j, 0); ctx.fillStyle = C.ocyan; ctx.fillText(name, j, 0); ctx.globalAlpha = 1; }
    ctx.fillStyle = '#000'; ctx.fillText(name, 0, 0);
    const nw = ctx.measureText(name).width;
    ctx.fillStyle = '#FE2C55'; ctx.beginPath(); ctx.arc(nw + 24 * K, -22 * K, 17 * K, 0, 7); ctx.fill();
    ctx.font = font(19 * K, 'Inter', 700); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('5', nw + 24 * K, -15.5 * K);
    ctx.restore();
    ctx.font = font(A.handleFs, 'Inter', 400); ctx.fillStyle = C.gray; ctx.fillText(handleText(t), L.nameX, L.handleY);
    drawBio(ctx, t);
    if (pfp) {
      drawPfp(ctx, t);
      drawPlus(ctx, 1);
      drawBubble(ctx, 'Spill the tea', L.bubbleOld, t < ev.pfpGlitch ? 1 : 1 - ease.inBack(clamp((t - ev.pfpGlitch) / 0.18)));
    }
  }

  // camera over the profile: ease toward the bio while it updates, then toward the picture
  const BIO_F = [L.nameX + 260, (L.bio1Y + L.bio3Y) / 2];
  function profileCam(t) {
    const z = kf(t, [[0, 1], [ev.pctStart, 1], [ev.done, 1.07], [ev.bio3.t1, 1.07], [ev.ring[1], 1.06], [ev.drop, 1.12, ease.inQuad]]);
    const mm = ease.inOutCubic(clamp((t - ev.bio3.t1) / (ev.ring[1] - ev.bio3.t1)));
    const sh = 7 * hitK(t, 12, [ev.done, ev.pfpGlitch]);
    return { z, fx: lerp(BIO_F[0], W / 2, mm) + U.noise1(t * 30, 3) * sh, fy: lerp(BIO_F[1], L.pfp.y + 100, mm) + U.noise1(t * 30, 4) * sh };
  }
  function drawProfileCam(ctx, t) {
    const c = profileCam(t);
    ctx.save(); ctx.translate(c.fx, c.fy); ctx.scale(c.z, c.z); ctx.translate(-c.fx, -c.fy);
    profile(ctx, t);
    ctx.restore();
  }
  // Spider-Verse depth of field: an out-of-focus layer is drawn as red / cyan doubles, not blurred
  function doubled(ctx, d) {
    const cv = ctx.canvas, w = cv.width, h = cv.height, sc = w / W;
    for (const c of [A.g1, A.g2]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    for (const [c, col] of [[A.g1, '#FF0000'], [A.g2, '#00FFFF']]) { const g = c.getContext('2d'); g.globalCompositeOperation = 'copy'; g.drawImage(A.prof, 0, 0, w, h); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, w, h); }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(A.g1, -d * sc, 0); ctx.drawImage(A.g2, d * sc, 0); ctx.restore();
  }

  // =====================================================================
  // the world: dark base, neon light, Ben-Day dots, burst, hex portal, doubled shards
  // =====================================================================
  function mood(ctx, t, k) {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = k;
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, '#0B0420'); g.addColorStop(0.5, '#07031A'); g.addColorStop(1, '#02030A');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const hk = hitK(t, 4), f = Math.floor(t * 15);
    const pulse = t >= ev.drop ? Math.exp(-((t - ev.drop) % BEAT) * 5) : 0; // the kick
    const flick = 0.85 + 0.15 * U.hash(f, 77); // neon flicker
    const wash = (x, y, r, rgb, a) => { const rg = ctx.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(${rgb},${a * k})`); rg.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter';
    wash(110, 320, 980, '255,40,130', (0.45 + 0.12 * pulse) * flick);
    wash(990, 1560, 1080, '0,140,255', (0.45 + 0.12 * pulse) * flick);
    wash(950, 250, 520, '255,110,20', 0.24);
    wash(EC.x, EC.y, 720, '120,50,255', 0.3 + 0.2 * hk);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k;
    ctx.drawImage(A.dotsM, (U.hash(f, 4) - 0.5) * 3, (U.hash(f, 5) - 0.5) * 3);
    ctx.drawImage(A.dotsC, (U.hash(f, 6) - 0.5) * 3, (U.hash(f, 7) - 0.5) * 3);
    // a radial burst behind the logo, flaring on every hit
    ctx.save(); ctx.translate(EC.x, EC.y); ctx.rotate(t * 0.05); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2, wd = 0.004 + 0.01 * U.hash(i, 9), r0 = 400 + 90 * U.hash(i, 10);
      ctx.fillStyle = ['rgba(255,46,136,', 'rgba(0,194,255,', 'rgba(255,255,255,'][i % 3] + ((0.07 + 0.45 * hk + 0.06 * pulse) * (0.4 + 0.6 * U.hash(i, 11)) * k) + ')';
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a - wd) * 1700, Math.sin(a - wd) * 1700); ctx.lineTo(Math.cos(a + wd) * 1700, Math.sin(a + wd) * 1700); ctx.fill();
    }
    ctx.restore();
    // hexagon portal rings: out of focus = doubled in red / cyan, never blurred
    ctx.save(); ctx.translate(EC.x, EC.y);
    for (let i = 0; i < 5; i++) {
      const R = (440 + i * 125) * (1 + 0.06 * hk + 0.015 * pulse), rot = t * (i % 2 ? -0.12 : 0.09) + i * 0.3, dbl = 3 + i * 3.5, a = (0.6 - i * 0.09) * flick;
      const hex = (ox, col, lw, al) => { ctx.strokeStyle = col; ctx.globalAlpha = k * al; ctx.lineWidth = lw; ctx.beginPath(); for (let j = 0; j <= 6; j++) { const an = rot + (j * Math.PI) / 3, px = ox + Math.cos(an) * R, py = Math.sin(an) * R; j ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); };
      hex(-dbl, '#FF1744', 3, a * 0.55); hex(dbl, '#00E5FF', 3, a * 0.55);
      const og = ctx.createLinearGradient(-R, -R, R, R); og.addColorStop(0, '#FF8A00'); og.addColorStop(1, '#FF2E88');
      hex(0, og, Math.max(1.5, 4.5 - i * 0.6), a);
    }
    ctx.restore();
    // floating shards: the further away, the wider the colour doubling
    for (const sh of A.shards) {
      const x = sh.x + Math.sin(t * 0.4 + sh.rot) * 20, y = ((sh.y - t * (12 + 30 * sh.depth)) % (H + 240) + H + 240) % (H + 240) - 120;
      const rr = sh.rot + tq(t) * sh.spin, sz = sh.s * (0.6 + 0.6 * sh.depth) * (1 + 0.15 * hk), dbl = 3 + 14 * (1 - sh.depth) + 10 * hk;
      const tri = (ox, col, al) => { ctx.globalAlpha = k * al; ctx.fillStyle = col; ctx.beginPath(); sh.pts.forEach(([px, py], j) => { const X = x + ox + (px * Math.cos(rr) - py * Math.sin(rr)) * sz, Y = y + (px * Math.sin(rr) + py * Math.cos(rr)) * sz; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill(); };
      tri(-dbl, '#FF1744', 0.32); tri(dbl, '#00E5FF', 0.32); tri(0, sh.col, 0.5 + 0.35 * sh.depth);
    }
    for (let i = 0; i < 40; i++) { // sharp specks, doubled
      const sp = 18 + 46 * U.hash(i, 3), x = U.hash(i, 1) * W, y = ((U.hash(i, 2) * (H + 60) - sp * t) % (H + 60) + H + 60) % (H + 60) - 30, r = 1.5 + 3 * U.hash(i, 4) ** 2;
      const tw = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.7));
      ctx.globalAlpha = k * tw * 0.6; ctx.fillStyle = '#FF1744'; ctx.fillRect(x - r - 3, y - r, r * 2, r * 2); ctx.fillStyle = '#00E5FF'; ctx.fillRect(x - r + 3, y - r, r * 2, r * 2);
      ctx.globalAlpha = k * tw; ctx.fillStyle = '#fff'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = k;
    const vg = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.28, W / 2, H * 0.45, H * 0.78); vg.addColorStop(0, 'rgba(2,1,8,0)'); vg.addColorStop(1, 'rgba(2,1,8,0.8)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // =====================================================================
  // the logo forming
  // =====================================================================
  const PIECES = [ // index into A.pieces, when it lands, where it comes from
    { i: 1, hit: ev.drop, dir: [-1, 0] }, // black band from the left
    { i: 0, hit: ev.cap, dir: [0.25, -1] }, // cyan cap from above
    { i: 2, hit: ev.bottom, dir: [-0.25, 1] }, // pink bottom from below
  ];
  const FLY = 400;

  function dotMask(k, dir) { // halftone dots grow from the leading edge until they cover the piece
    const m = A.mask, g = m.getContext('2d'), w = m.width, sp = 14, R = sp * 0.55;
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, w);
    if (k <= 0) return m;
    g.fillStyle = '#fff'; g.beginPath();
    for (let y = 0, row = 0; y < w + sp; y += sp / 2, row++) for (let x = (row % 2) * (sp / 2); x < w + sp; x += sp) {
      const lead = dir[0] < -0.5 ? x / w : dir[1] < 0 ? y / w : 1 - y / w;
      const r = R * clamp(k * 1.6 - 0.6 * (1 - lead));
      if (r < 0.4) continue; g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
    }
    g.fill();
    return m;
  }
  function masked(src, mask) { const g = A.tmp.getContext('2d'); g.globalCompositeOperation = 'copy'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.drawImage(src, 0, 0); return A.tmp; }

  function drawPiece(ctx, p, t, { idle = 0 } = {}) {
    const P = A.pieces[p.i], tt = tq(t);
    if (tt < p.hit - PRE) return;
    const a = clamp((tt - (p.hit - PRE)) / PRE), far = 1 - ease.inCubic(a);
    const dx = p.dir[0] * FLY * far, dy = p.dir[1] * FLY * far;
    const after = t - p.hit, settle = after >= 0 ? 1 + 0.05 * Math.exp(-after * 10) * Math.cos(after * 40) : 1;
    const split = after < 0 ? 10 + 30 * far : 22 * Math.exp(-after * 7) + 3 * idle;
    const k = ease.outCubic(a);
    const draw = (img, ox, oy, al = 1) => { ctx.globalAlpha = al; ctx.save(); ctx.translate(ox, oy); ctx.scale(settle, settle); ctx.drawImage(img, -ES / 2, -ES / 2, ES, ES); ctx.restore(); ctx.globalAlpha = 1; };
    const gl = after >= 0 ? 0.75 * Math.exp(-after * 5) + 0.1 * idle : 0.2 * k;
    const gp = (A.GP * ES) / A.ew;
    if (gl > 0.01) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gl; ctx.drawImage(P.glow, dx - ES / 2 - gp, dy - ES / 2 - gp, ES + gp * 2, ES + gp * 2); ctx.restore(); }
    if (after < 0 && far > 0.02) { // light trails behind the flight
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let j = 1; j <= 6; j++) { const f2 = Math.min(1.2, far + j * 0.08); ctx.globalAlpha = 0.32 * (1 - j / 7) * (0.4 + 0.6 * k); ctx.drawImage(P.glow, p.dir[0] * FLY * f2 - ES / 2 - gp, p.dir[1] * FLY * f2 - ES / 2 - gp, ES + gp * 2, ES + gp * 2); }
      ctx.restore();
      // the piece is pulled in on a bolt of lightning
      bolt(ctx, dx, dy, 0, 0, Math.floor(t * 15) * 7 + p.i, { alpha: 0.5 + 0.5 * k, width: 0.9 });
    }
    if (k < 1) {
      const mask = dotMask(k, p.dir);
      draw(masked(P.red, mask), dx - split, dy + split * 0.25, 0.85);
      draw(masked(P.cyan, mask), dx + split, dy - split * 0.25, 0.85);
      draw(masked(P.img, mask), dx, dy);
    } else {
      if (split > 0.5) { draw(P.red, dx - split, dy + split * 0.25, 0.85); draw(P.cyan, dx + split, dy - split * 0.25, 0.85); }
      draw(P.img, dx, dy);
    }
  }

  function shock(ctx, t, t0, r0, grow, lw = 4) {
    const u = (t - t0) / 0.5; if (u < 0 || u > 1) return;
    const r = r0 + grow * ease.outCubic(u), al = 1 - u;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = lw * (1 - u) + 1;
    ctx.strokeStyle = `rgba(12,200,237,${al})`; ctx.beginPath(); ctx.arc(5, 0, r, 0, 7); ctx.stroke();
    ctx.strokeStyle = `rgba(254,122,179,${al})`; ctx.beginPath(); ctx.arc(-5, 0, r, 0, 7); ctx.stroke();
    ctx.restore();
  }
  function sparks(ctx, t, t0) {
    const u = (t - t0) / 0.8; if (u < 0 || u > 1) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 36; i++) {
      const a = U.hash(i, 21) * Math.PI * 2, sp = 300 + 460 * U.hash(i, 22), d0 = DISC * 0.95 + sp * ease.outCubic(u), len = 30 + 60 * (1 - u);
      ctx.strokeStyle = ['rgba(12,200,237,', 'rgba(254,122,179,', 'rgba(255,255,255,'][i % 3] + (1 - u) + ')';
      ctx.lineWidth = 2 + 3 * U.hash(i, 23) * (1 - u);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0); ctx.lineTo(Math.cos(a) * (d0 + len), Math.sin(a) * (d0 + len)); ctx.stroke();
    }
    ctx.restore();
  }
  // lightning crawling off the logo: a few arcs always, many right after a hit
  function arcs(ctx, t) {
    if (t < ev.drop) return;
    const f = Math.floor(t * 15), e = 0.3 + 1.2 * hitK(t, 6), n = Math.round(2 + 6 * hitK(t, 6));
    const r0 = t >= ev.lock ? DISC * 0.99 : ES * 0.44;
    for (let i = 0; i < n; i++) {
      const a = U.hash(i, f, 31) * Math.PI * 2, a2 = a + (U.hash(i, f, 32) - 0.5) * 0.7, r1 = r0 * (1.35 + 0.7 * U.hash(i, f, 33));
      bolt(ctx, Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a2) * r1, Math.sin(a2) * r1, f * 13 + i, { color: i % 2 ? '255,46,136' : '0,229,255', alpha: Math.min(1, e) * (0.6 + 0.4 * U.hash(i, f, 34)), width: 0.8 + 0.4 * hitK(t, 6) });
    }
    if (t >= ev.lock) { // an electric ring hugging the disc
      const fl = 0.55 + 0.45 * U.hash(f, 35);
      jaggedRing(ctx, 0, 0, DISC * 1.05, 0, Math.PI * 2, f, { alpha: fl * (0.5 + 0.5 * hitK(t, 4)), amp: 7, width: 0.8 });
      jaggedRing(ctx, 0, 0, DISC * 1.12, 0, Math.PI * 2, f + 500, { color: '255,46,136', alpha: fl * 0.35, amp: 10, width: 0.6 });
    }
  }

  function logo(ctx, t, { showDisc = true, electric = true } = {}) {
    const idle = clamp((t - ev.lock) / 0.4);
    if (showDisc && t >= ev.lock) {
      const u = ease.outExpo(clamp((t - ev.lock) / 0.3)), r = DISC * (0.72 + 0.28 * u);
      const halo = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.55); halo.addColorStop(0, `rgba(255,255,255,${0.35 * (0.4 + 0.6 * Math.exp(-(t - ev.lock) * 3))})`); halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, 7); ctx.fill();
      ctx.globalAlpha = clamp((t - ev.lock) / 0.08); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
    const jolt = t >= ev.lock ? 26 * Math.exp(-(t - ev.lock) * 6) * Math.cos((t - ev.lock) * 38) : 0;
    if (Math.abs(jolt) > 0.6) { ctx.globalAlpha = 0.8; ctx.drawImage(A.emblemRed, -ES / 2 - jolt, -ES / 2, ES, ES); ctx.drawImage(A.emblemCyan, -ES / 2 + jolt, -ES / 2, ES, ES); ctx.globalAlpha = 1; }
    for (const p of PIECES) drawPiece(ctx, p, t, { idle });
    const su = (t - ev.lock - 0.08) / 0.55; // a light sweep across the finished emblem
    if (su > 0 && su < 1) {
      const g = A.sweep.getContext('2d'), w = A.sweep.width;
      g.globalCompositeOperation = 'copy'; g.drawImage(A.emblem, 0, 0);
      g.globalCompositeOperation = 'source-in';
      const x = lerp(-w * 0.6, w * 1.6, ease.inOutQuad(su)), lg = g.createLinearGradient(x - 120, 0, x + 120, w * 0.4);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.7)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.fillRect(0, 0, w, w);
      ctx.drawImage(A.sweep, -ES / 2, -ES / 2, ES, ES);
    }
    for (const p of PIECES) shock(ctx, t, p.hit, DISC * 0.92, 300);
    shock(ctx, t, ev.lock, DISC, 420, 6);
    sparks(ctx, t, ev.lock);
    if (electric) arcs(ctx, t);
  }

  function wordmark(ctx, t) {
    const wm = A.wm, fs = wm.fs, by = WM_Y, x0 = -wm.total / 2;
    const skew = Math.tan((6 * Math.PI) / 180), base = 3;
    const word = (txt, x, t0) => {
      if (t < t0) return;
      const u = clamp((t - t0) / 0.16), s = 1 + 0.1 * (1 - ease.outExpo(u)), off = base + 22 * Math.exp(-(t - t0) * 9);
      const jx = t - t0 < 0.2 ? (U.hash(Math.floor(t * 30), 3) - 0.5) * 16 : 0; // the letters judder as they land
      ctx.save(); ctx.translate(x + jx, by); ctx.transform(1, 0, -skew, 1, 0, 0); ctx.scale(s, s);
      ctx.font = font(fs, 'Bangers'); ctx.letterSpacing = fs * 0.04 + 'px';
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(txt, 4, 8);
      ctx.fillStyle = C.red; ctx.fillText(txt, -off, 0);
      ctx.fillStyle = C.ocyan; ctx.fillText(txt, off, 0);
      ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0);
      ctx.restore();
      const e = Math.exp(-(t - t0) * 5); // lightning across the word as it stamps
      if (e > 0.05) { const f = Math.floor(t * 15), tw = (txt === 'AGENT' ? wm.wA : wm.wS); for (let i = 0; i < 2; i++) bolt(ctx, x - 20, by - fs * (0.2 + 0.5 * U.hash(i, f, 5)), x + tw + 20, by - fs * (0.2 + 0.5 * U.hash(i, f, 6)), f * 5 + i + (txt === 'AGENT' ? 0 : 50), { color: i ? '255,46,136' : '0,229,255', alpha: e, width: 0.8 }); }
    };
    word('AGENT', x0, ev.agent);
    word('SHAK', x0 + wm.wA + wm.wSp, ev.shak);
    const gu = (t - ev.exe.t1 - 0.1) / 0.6; // a glint across the name once ".exe" has typed
    if (gu > 0 && gu < 1) {
      const gx = x0 - 160 + (wm.total + 320) * ease.inOutQuad(gu);
      ctx.save(); ctx.beginPath(); ctx.moveTo(gx - 30, by + 30); ctx.lineTo(gx + 25, by + 30); ctx.lineTo(gx + 25 + fs * 0.9, by - fs * 1.1); ctx.lineTo(gx - 30 + fs * 0.9, by - fs * 1.1); ctx.closePath(); ctx.clip();
      for (const [txt, x] of [['AGENT', x0], ['SHAK', x0 + wm.wA + wm.wSp]]) {
        ctx.save(); ctx.translate(x, by); ctx.transform(1, 0, -skew, 1, 0, 0);
        ctx.font = font(fs, 'Bangers'); ctx.letterSpacing = fs * 0.04 + 'px'; ctx.shadowColor = 'rgba(12,200,237,0.95)'; ctx.shadowBlur = 22; ctx.fillStyle = '#E9FDFF'; ctx.fillText(txt, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.letterSpacing = '0px';
    const tx = x0 + wm.wA + wm.wSp + wm.wS + fs * 0.08, ef = fs * 0.5;
    if (t >= ev.exe.t0) { // ".exe" in a glass terminal tag, typed
      const pop = UI.pop(t, ev.exe.t0, 0.16, 2.0), tw = wm.wE + ef * 0.9 + fs * 0.12, th = ef * 1.25;
      ctx.save(); ctx.translate(tx, by - th * 0.62); ctx.scale(pop, pop);
      ctx.fillStyle = 'rgba(10,12,38,0.88)'; ctx.beginPath(); ctx.roundRect(0, -th / 2, tw, th, 12); ctx.fill();
      ctx.shadowColor = 'rgba(12,200,237,0.8)'; ctx.shadowBlur = 16; ctx.strokeStyle = C.ocyan; ctx.lineWidth = 3; ctx.stroke(); ctx.shadowBlur = 0;
      const n = clamp(Math.floor(((t - ev.exe.t0) / (ev.exe.t1 - ev.exe.t0)) * 4 + 1), 0, 4);
      ctx.font = font(ef, 'Space Mono', 700); ctx.fillStyle = C.ocyan; ctx.textBaseline = 'middle';
      const s = '.exe'.slice(0, n); ctx.fillText(s, fs * 0.06, 3);
      if (Math.floor(t * 4) % 2 === 0 || t < ev.exe.t1) { ctx.fillStyle = C.pink; ctx.fillRect(fs * 0.06 + ctx.measureText(s).width + 6, -ef * 0.38, ef * 0.5, ef * 0.76); }
      ctx.restore();
    }
  }

  function flare(ctx, t, t0, str, y) {
    const u = (t - t0) / 0.75; if (u < 0 || u > 1) return;
    const a = str * (1 - u) * (1 - u);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(40,90,255,0)'); g.addColorStop(0.5, `rgba(190,235,255,${Math.min(1, a)})`); g.addColorStop(1, 'rgba(40,90,255,0)');
    const hh = 4 + 10 * str * (1 - u); ctx.fillStyle = g; ctx.fillRect(0, y - hh / 2, W, hh);
    const g2 = ctx.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, 'rgba(255,40,140,0)'); g2.addColorStop(0.5, `rgba(255,60,160,${0.28 * a})`); g2.addColorStop(1, 'rgba(255,40,140,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, y - 60, W, 120);
    const c = ctx.createRadialGradient(W / 2, y, 0, W / 2, y, 260); c.addColorStop(0, `rgba(220,240,255,${0.5 * a})`); c.addColorStop(1, 'rgba(120,160,255,0)');
    ctx.fillStyle = c; ctx.fillRect(W / 2 - 260, y - 260, 520, 520);
    if (str > 1) for (let i = 1; i <= 4; i++) { const gx = W / 2 - i * 150, gy = y - i * 210, gr = 26 + 30 * (i % 2); ctx.fillStyle = `rgba(${i % 2 ? '120,200,255' : '190,140,255'},${0.12 * a})`; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  const FLARES = [[ev.drop, 1.2], [ev.cap, 0.7], [ev.bottom, 0.7], [ev.lock, 1.6], [ev.agent, 0.55], [ev.shak, 0.55]];
  const shakeAt = (t) => { let a = 0; for (const h of HITS) if (t >= h) a += 14 * Math.exp(-(t - h) * 12); return a; };

  // =====================================================================
  // the film
  // =====================================================================
  Studio.film({
    init,
    fadeOut: 0,
    post: { paper: 0, vignette: 0, grain: 0 },
    draw(ctx, t) {
      let aberr = 0; // a constant print-like colour fringe while in the comic world
      if (t < ev.mood[0]) {
        drawProfileCam(ctx, t);
      } else if (t < ev.dock) {
        const k = ease.inOutQuad(clamp((t - ev.mood[0]) / (ev.mood[1] - ev.mood[0])));
        if (k < 1) { // the profile falls out of focus, Spider-Verse style: colour doubling, not blur
          const pc = A.prof.getContext('2d'); pc.setTransform(1, 0, 0, 1, 0, 0); drawProfileCam(pc, Math.min(t, ev.breath));
          doubled(ctx, 4 + 40 * k);
          ctx.fillStyle = `rgba(4,2,12,${0.75 * k})`; ctx.fillRect(0, 0, W, H);
          // a VHS tracking band rolling down as we drop out of the real world
          const vy = ((t - ev.mood[0]) / (ev.mood[1] - ev.mood[0])) * H * 1.3 - 100;
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, vy, W, 70); ctx.fillStyle = 'rgba(0,229,255,0.12)'; ctx.fillRect(0, vy + 70, W, 6); ctx.restore();
        }
        mood(ctx, t, k);
        const sh = shakeAt(t); let z = lerp(0.92, 1.04, ease.inOutCubic(clamp((t - ev.mood[0]) / (ev.dock - ev.mood[0])))); for (const h of HITS) if (t >= h) z += 0.03 * Math.exp(-(t - h) * 9);
        const roll = ((-0.8 + 0.8 * clamp((t - ev.mood[0]) / (ev.dock - ev.mood[0]))) * Math.PI) / 180 + U.noise1(t * 20, 9) * 0.004 * sh;
        ctx.save();
        ctx.translate(EC.x + U.noise1(t * 30, 1) * sh, EC.y + U.noise1(t * 30, 2) * sh + Math.sin(t * 2) * 4 * clamp((t - ev.lock) / 0.5)); ctx.rotate(roll); ctx.scale(z, z);
        logo(ctx, t);
        wordmark(ctx, t);
        ctx.restore();
        for (const [h, str] of FLARES) flare(ctx, t, h, str, EC.y);
        if (t >= ev.drop && t < ev.drop + 0.1) { ctx.fillStyle = `rgba(200,190,255,${0.55 * (1 - (t - ev.drop) / 0.1)})`; ctx.fillRect(0, 0, W, H); }
        for (const h of [ev.agent, ev.shak]) if (t >= h && t < h + 1 / 30) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(0, 0, W, H); }
        // neon flicker after each hit (on twos)
        const fk = hitK(t, 8); if (fk > 0.1 && Math.floor(t * 15) % 2) { ctx.fillStyle = `rgba(0,0,0,${0.18 * fk})`; ctx.fillRect(0, 0, W, H); }
        aberr = k * 3;
      } else {
        // dock: the world lifts back to the profile (coming into focus by doubling), the logo travels into the picture
        const u = ease.inOutCubic(clamp((t - ev.dock) / (ev.land - ev.dock)));
        if (u < 0.92) { const pc = A.prof.getContext('2d'); pc.setTransform(1, 0, 0, 1, 0, 0); profile(pc, t, { pfp: false }); doubled(ctx, 34 * (1 - u / 0.92)); }
        else profile(ctx, t, { pfp: false });
        const P = L.pfp;
        if (t < ev.land) {
          mood(ctx, t, 1 - ease.inOutQuad(clamp(u / 0.85)));
          const z0 = 1.04, s = lerp(z0, P.r / DISC, u), cx = lerp(EC.x, P.x, u), cy = lerp(EC.y, P.y, u);
          const up = ease.inOutCubic(clamp((t - 0.05 - ev.dock) / (ev.land - ev.dock))), px = lerp(EC.x, P.x, up), py = lerp(EC.y, P.y, up), ps = lerp(z0, P.r / DISC, up);
          if (u > 0.02 && u < 0.98) {
            ctx.save(); ctx.globalAlpha = 0.45; ctx.translate(px, py); ctx.scale(ps, ps); ctx.drawImage(A.emblemRed, -ES / 2 - 10, -ES / 2, ES, ES); ctx.drawImage(A.emblemCyan, -ES / 2 + 10, -ES / 2, ES, ES); ctx.restore();
            const f = Math.floor(t * 15); // an electric trail along the path
            for (let i = 0; i < 2; i++) { const ub = ease.inOutCubic(clamp((t - 0.18 - i * 0.08 - ev.dock) / (ev.land - ev.dock))); bolt(ctx, lerp(EC.x, P.x, ub), lerp(EC.y, P.y, ub), cx, cy, f * 4 + i, { color: i ? '255,46,136' : '0,229,255', alpha: 0.8 * (1 - u), width: 0.9 }); }
          }
          ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); logo(ctx, t, { electric: u < 0.6 }); ctx.restore();
          const ns = (L.nameW * 1.25) / A.wm.total, ws = lerp(z0, ns, u);
          const wx = lerp(EC.x, L.nameX + (A.wm.total * ns) / 2, u), wy = lerp(EC.y, L.nameY - WM_Y * ns + 4, u);
          ctx.save(); ctx.globalAlpha = 1 - clamp((u - 0.7) / 0.3); ctx.translate(wx, wy); ctx.scale(ws, ws); wordmark(ctx, t); ctx.restore();
          ctx.globalAlpha = 1;
          aberr = 3 * (1 - u);
        } else {
          const k = t - ev.land, sq = 1 + 0.08 * Math.exp(-k * 8) * Math.cos(k * 26);
          for (const [col, o] of [[C.red, -1], [C.ocyan, 1]]) {
            const rr = P.r + 80 * ease.outCubic(clamp(k / 0.5)), a = 1 - clamp(k / 0.5);
            if (a > 0) { ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(P.x + o * 6, P.y, rr, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
          }
          ctx.save(); ctx.translate(P.x, P.y); ctx.scale(sq, sq);
          ctx.beginPath(); ctx.arc(0, 0, P.r, 0, 7); ctx.clip();
          ctx.drawImage(A.newPfp, -P.r, -P.r, P.r * 2, P.r * 2);
          ctx.restore();
          const e = Math.exp(-k * 4), f = Math.floor(t * 15); // the landing throws off arcs
          for (let i = 0; i < 6; i++) { const a = U.hash(i, f, 41) * Math.PI * 2, rr = P.r * (1.6 + 0.5 * U.hash(i, f, 42)); bolt(ctx, P.x + Math.cos(a) * P.r, P.y + Math.sin(a) * P.r, P.x + Math.cos(a) * rr, P.y + Math.sin(a) * rr, f * 9 + i, { color: i % 2 ? '255,46,136' : '0,229,255', alpha: e, width: 0.6, branch: false }); }
          drawPlus(ctx, UI.pop(t, ev.land + 0.12, 0.25, 2.4));
          drawBubble(ctx, 'On your mind...', L.bubbleNew, UI.pop(t, ev.bubble, 0.28, 2.2));
          if (k < 0.07) { ctx.fillStyle = `rgba(255,255,255,${0.45 * (1 - k / 0.07)})`; ctx.fillRect(0, 0, W, H); }
        }
      }
      const g = glitchAt(t);
      if (g) svGlitch(ctx, g);
      else if (aberr > 0.5) splitRGB(ctx, aberr);
    },
  });
})();
