/* Assimilis hologram panels: the AI shows a video, web page, image, chart, text or code on the owner's screen.
 * Ported from wearecyberrock/jarvis_ai (server/hud/index.html, MIT): summonPanel / dismissPanel / the whoosh and the
 * boot ticker. Added for Assimilis: chart, text and code panels; panels can be dragged, resized, re-shaped
 * (chamfer / glass / pill / minimal) and expanded (double-click the bar), like the Core's own HUD windows.
 *
 * Panels arrive from the engine (GET api/hud/poll, filled by the Hermes hud_display plugin) or locally:
 * window.AssimilisHolo.summon({media, src, body, title, position}) / .dismissAll() / .send(opts) (to every screen).
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHolo) return;
  const SHAPES = ['chamfer', 'glass', 'pill', 'minimal'];
  const POLL_MS = 1200;
  let audioCtx = null;
  let noiseBuf = null;
  let lastSoundAt = 0;
  let seq = -1;
  let topZ = 20;
  let lastSummon = { key: '', t: 0 };

  const ICON_FS_ENTER = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>';
  const ICON_FS_EXIT = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5V6H2.5M10 6V2.5M10 6h3.5M10 13.5V10h3.5M6 10H2.5M6 10v3.5"/></svg>';
  const ICON_NEW_TAB = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function stage() {
    let el = document.getElementById('holoStage');
    if (!el) { el = document.createElement('div'); el.id = 'holoStage'; document.body.appendChild(el); }
    return el;
  }
  function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  function ensureAudio() {
    if (!audioCtx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      audioCtx = new C();
    }
    if (audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (_) {} }
    if (audioCtx.state !== 'running') return null;
    if (!noiseBuf) {
      const len = Math.max(1, Math.floor(audioCtx.sampleRate * 0.025));
      noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    return audioCtx;
  }

  // Luxury tactile mechanical keyboard "du-dumm" two-note thock + warm resonant chime.
  function playSound(up, soft) {
    try {
      const nowMs = Date.now();
      if (nowMs - lastSoundAt < 110) return;
      const ctx = ensureAudio();
      if (!ctx) return;
      lastSoundAt = nowMs;
      const scale = soft ? 0.62 : 1.0;
      const t0 = ctx.currentTime + 0.005;

      const master = ctx.createBiquadFilter();
      master.type = 'lowpass';
      master.frequency.setValueAtTime(2400, t0);
      master.Q.setValueAtTime(0.7, t0);
      master.connect(ctx.destination);

      const tap = (at, freq, peak) => {
        if (!noiseBuf) return;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(freq, at);
        bp.Q.setValueAtTime(1.4, at);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(peak * scale, at + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.018);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(at); src.stop(at + 0.024);
      };

      const tone = (at, fStart, fEnd, dur, peak, type) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(fStart, at);
        if (fEnd && fEnd !== fStart) o.frequency.exponentialRampToValueAtTime(fEnd, at + Math.min(dur * 0.45, 0.06));
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(peak * scale, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(g); g.connect(master);
        o.start(at); o.stop(at + dur + 0.02);
      };

      if (up !== false) {
        // Beat 1: "du" — damped luxury key thock (B3 -> subtle downward wood/metal settle)
        tap(t0, 1350, 0.05);
        tone(t0, 246.94, 236.0, 0.115, 0.11, 'sine');
        tone(t0, 493.88, 480.0, 0.065, 0.028, 'triangle');
        // Beat 2: "dumm" — crisp tactile release + warm fifth/octave velvet resonance (F#4 + C#5)
        const t1 = t0 + 0.072;
        tap(t1, 1950, 0.036);
        tone(t1, 369.99, 368.0, 0.29, 0.13, 'sine');
        tone(t1, 554.37, 554.37, 0.22, 0.042, 'sine');
        tone(t1, 739.99, 739.99, 0.16, 0.018, 'triangle');
      } else {
        // Dismiss: gentle descending "dumm-du" tactile settle
        tap(t0, 1500, 0.03);
        tone(t0, 329.63, 322.0, 0.095, 0.075, 'sine');
        const t1 = t0 + 0.058;
        tap(t1, 1100, 0.035);
        tone(t1, 220.0, 210.0, 0.16, 0.085, 'sine');
      }
    } catch (_) { /* no sound is fine */ }
  }
  const whoosh = (up) => playSound(up, false);
  function bootTicker(el) {
    if (!el || reduced()) { if (el) el.remove(); return; }
    const lines = () => Array.from({ length: 3 }, () => '0x' + Math.random().toString(16).slice(2, 8).toUpperCase() + '  '
      + (Math.random() * 90).toFixed(4) + 'N ' + (Math.random() * 180).toFixed(4) + 'W');
    el.innerHTML = lines().join('<br>');
    const iv = setInterval(() => { el.innerHTML = lines().join('<br>'); }, 65);
    setTimeout(() => { clearInterval(iv); el.style.opacity = '0'; setTimeout(() => el.remove(), 700); }, 1000);
  }
  function parseYoutubeStart(src) {
    const m = String(src || '').match(/[?&#](?:t|start)=([0-9hms]+)/i);
    if (!m) return 0;
    const raw = m[1].toLowerCase();
    if (/^\d+$/.test(raw)) return parseInt(raw, 10);
    const h = raw.match(/(\d+)h/), mn = raw.match(/(\d+)m/), s = raw.match(/(\d+)s/);
    return (h ? parseInt(h[1], 10) * 3600 : 0) + (mn ? parseInt(mn[1], 10) * 60 : 0) + (s ? parseInt(s[1], 10) : 0);
  }
  function embedURL(src) {
    const yt = src.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/);
    if (yt) {
      const startSec = parseYoutubeStart(src);
      const startParam = startSec > 0 ? `&start=${startSec}` : '';
      return 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?autoplay=1&rel=0' + startParam;
    }
    const vm = src.match(/vimeo\.com\/(?:video\/)?(\d{5,})/);
    if (vm) return 'https://player.vimeo.com/video/' + vm[1] + '?autoplay=1';
    return src;
  }
  function safeSrc(src) {
    src = String(src || '').trim();
    return /^https?:\/\//i.test(src) || (src.startsWith('/') && !src.startsWith('//')) ? src : '';
  }

  // ---- content ----
  function markdown(md) {
    const lines = String(md || '').split('\n');
    const out = [];
    let list = false, code = false, buf = [];
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    lines.forEach((ln) => {
      if (ln.startsWith('```')) { if (code) { out.push('<pre class="holoCode">' + esc(buf.join('\n')) + '</pre>'); buf = []; } code = !code; return; }
      if (code) { buf.push(ln); return; }
      const li = ln.match(/^\s*[-*] (.*)/);
      if (li) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + inline(li[1]) + '</li>'); return; }
      if (list) { out.push('</ul>'); list = false; }
      const h = ln.match(/^(#{1,3}) (.*)/);
      if (h) out.push('<h' + h[1].length + '>' + inline(h[2]) + '</h' + h[1].length + '>');
      else if (ln.trim()) out.push('<p>' + inline(ln) + '</p>');
    });
    if (list) out.push('</ul>');
    if (code) out.push('<pre class="holoCode">' + esc(buf.join('\n')) + '</pre>');
    return out.join('');
  }
  function chartSvg(raw) {
    let d = raw;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { return '<div class="holoText">Chart data is not JSON.</div>'; } }
    d = d || {};
    const labels = Array.isArray(d.labels) ? d.labels.map(String) : [];
    let series = Array.isArray(d.series) ? d.series : (Array.isArray(d.values) ? [{ name: d.name || '', values: d.values }] : []);
    series = series.filter((s) => s && Array.isArray(s.values)).map((s) => ({ name: String(s.name || ''), values: s.values.map(Number) }));
    if (!series.length) return '<div class="holoText">No chart values.</div>';
    const n = Math.max(labels.length, ...series.map((s) => s.values.length));
    const all = series.flatMap((s) => s.values.filter(Number.isFinite));
    const lo = Math.min(0, ...all), hi = Math.max(...all, lo + 1);
    const W = 800, H = 420, L = 56, R = 16, T = 18, B = 46;
    const x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const colours = ['var(--holo)', 'var(--holo-2)', '#7cf3ff', '#ffd166'];
    const parts = [];
    for (let k = 0; k <= 4; k++) {
      const v = lo + ((hi - lo) * k) / 4, yy = y(v);
      parts.push(`<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--holo-dim)" stroke-width="1"/>`
        + `<text x="${L - 8}" y="${yy + 4}" text-anchor="end">${esc(+v.toFixed(2))}</text>`);
    }
    labels.slice(0, n).forEach((lb, i) => { if (n <= 16 || i % Math.ceil(n / 16) === 0) parts.push(`<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle">${esc(lb.slice(0, 12))}</text>`); });
    const bar = d.kind === 'bar';
    series.forEach((s, si) => {
      const c = colours[si % colours.length];
      if (bar) {
        const bw = Math.max(4, ((W - L - R) / Math.max(n, 1)) / (series.length + 1));
        s.values.forEach((v, i) => { if (!Number.isFinite(v)) return; const cx = x(i) - (bw * series.length) / 2 + bw * si;
          parts.push(`<rect x="${cx}" y="${Math.min(y(v), y(0))}" width="${bw - 2}" height="${Math.abs(y(0) - y(v))}" fill="${c}" opacity=".85"/>`); });
      } else {
        const pts = s.values.map((v, i) => (Number.isFinite(v) ? `${x(i)},${y(v)}` : '')).filter(Boolean).join(' ');
        parts.push(`<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.5" style="filter:drop-shadow(0 0 4px ${c})"/>`);
      }
      if (s.name) parts.push(`<text x="${L + 8 + si * 140}" y="${T + 4}" fill="${c}" style="fill:${c}">● ${esc(s.name)}</text>`);
    });
    return `<svg class="holoChart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Chart">${parts.join('')}</svg>`;
  }
  function contentHtml(media, src, body) {
    const s = safeSrc(src);
    if (media === 'image') return s ? `<img class="holoContent" src="${esc(s)}" alt="">` : '';
    if (media === 'audio') return s ? `<div class="holoText" style="display:grid;place-items:center;height:100%"><audio src="${esc(s)}" controls autoplay style="width:min(480px,92%)"></audio></div>` : '';
    if (media === 'video' && s && !/youtube(?:-nocookie)?\.com|youtu\.be|vimeo\.com/i.test(s)) return `<video class="holoContent" src="${esc(s)}" controls autoplay playsinline></video>`;
    if (media === 'video' || media === 'iframe') return s ? `<iframe class="holoContent" src="${esc(embedURL(s))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>` : '';
    if (media === '3d') {
      const key = String(body || '').trim();
      if (key === 'car-parts' || key === 'arc-reactor') {
        return `<div class="ho-shell" data-palette="cyan" data-fx="on" style="height:100%;min-height:0"><div class="ho-stage" style="height:100%"><div class="ho-grid-bg"></div><div class="ho-reticle tl"></div><div class="ho-reticle tr"></div><div class="ho-reticle bl"></div><div class="ho-reticle br"></div><canvas class="ho-canvas"></canvas><div class="ho-scan"></div><div class="ho-hud-stat">DRAG TO ORBIT · SCROLL TO ZOOM</div></div></div>`;
      }
      const doc = (window.AssimilisHoloOutput && window.AssimilisHoloOutput.buildSandboxDoc)
        ? window.AssimilisHoloOutput.buildSandboxDoc(body, 'cyan')
        : String(body || '');
      return `<iframe class="holoContent" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(doc)}"></iframe>`;
    }
    if (media === 'html') {
      const doc = (window.AssimilisHoloOutput && window.AssimilisHoloOutput.buildSandboxDoc)
        ? window.AssimilisHoloOutput.buildSandboxDoc(body, 'cyan')
        : String(body || '');
      return `<iframe class="holoContent" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(doc)}"></iframe>`;
    }
    if (media === 'chart') {
      if (window.AssimilisCAD && typeof window.AssimilisCAD.build2DChartSvg === 'function') {
        const theme = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
        return `<div class="hs-chart-wrap">${window.AssimilisCAD.build2DChartSvg(body, theme)}</div>`;
      }
      return chartSvg(body);
    }
    if (media === 'code') return `<pre class="holoCode">${esc(body)}</pre>`;
    return `<div class="holoText">${markdown(body)}</div>`;
  }

  function syncStageFullscreen() {
    const st = document.getElementById('holoStage');
    if (st) st.classList.toggle('has-fullscreen', !!st.querySelector('.holo.fullscreen'));
  }
  function syncFsBtn(p) {
    const btn = p && p.querySelector('[data-h="fullscreen"]');
    if (!btn) return;
    const on = p.classList.contains('fullscreen') || document.fullscreenElement === p;
    btn.innerHTML = on ? ICON_FS_EXIT : ICON_FS_ENTER;
    btn.title = on ? 'Exit full screen (Esc)' : 'Full screen';
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    btn.setAttribute('aria-pressed', String(on));
  }
  function setFullscreen(p, on) {
    if (!p) return;
    p.classList.toggle('fullscreen', !!on);
    if (on) {
      p.classList.remove('idle');
      if (typeof p.requestFullscreen === 'function' && document.fullscreenElement !== p) {
        try { const pr = p.requestFullscreen(); if (pr && typeof pr.catch === 'function') pr.catch(() => {}); } catch (_) {}
      }
    } else if (document.fullscreenElement === p && typeof document.exitFullscreen === 'function') {
      try { const pr = document.exitFullscreen(); if (pr && typeof pr.catch === 'function') pr.catch(() => {}); } catch (_) {}
    }
    syncFsBtn(p);
    syncStageFullscreen();
  }

  // ---- move, resize, shape, expand, full screen ----
  function makeMovable(p, rawSrc) {
    const bar = p.querySelector('.holoBar');
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || p.classList.contains('fullscreen')) return;
      const r = p.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      p.classList.add('moved'); p.classList.remove('full');
      p.style.left = r.left + 'px'; p.style.top = r.top + 'px';
      bar.setPointerCapture(e.pointerId);
      const move = (ev) => {
        p.style.left = Math.max(-r.width + 80, Math.min(window.innerWidth - 80, ev.clientX - ox)) + 'px';
        p.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - oy)) + 'px';
      };
      const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); };
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
    });
    bar.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      if (p.classList.contains('fullscreen')) setFullscreen(p, false);
      else p.classList.toggle('full');
    });
    const grip = p.querySelector('.holoResize');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (p.classList.contains('fullscreen')) return;
      const r = p.getBoundingClientRect();
      p.classList.add('moved'); p.style.left = r.left + 'px'; p.style.top = r.top + 'px';
      grip.setPointerCapture(e.pointerId);
      const move = (ev) => { p.style.width = Math.max(220, ev.clientX - r.left) + 'px'; p.style.height = Math.max(140, ev.clientY - r.top) + 'px'; };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    p.querySelector('[data-h="shape"]').onclick = () => {
      const now = SHAPES.find((s) => p.classList.contains('shape-' + s)) || 'chamfer';
      const next = SHAPES[(SHAPES.indexOf(now) + 1) % SHAPES.length];
      SHAPES.forEach((s) => p.classList.remove('shape-' + s));
      if (next !== 'chamfer') p.classList.add('shape-' + next);
    };
    p.querySelector('[data-h="full"]').onclick = () => {
      if (p.classList.contains('fullscreen')) setFullscreen(p, false);
      else p.classList.toggle('full');
    };
    const fsBtn = p.querySelector('[data-h="fullscreen"]');
    if (fsBtn) fsBtn.onclick = () => { playSound(true, true); setFullscreen(p, !p.classList.contains('fullscreen')); };
    const tabBtn = p.querySelector('[data-h="tab"]');
    if (tabBtn && rawSrc) tabBtn.onclick = () => { playSound(true, true); window.open(rawSrc, '_blank', 'noopener'); };
    p.querySelector('.hx').onclick = () => {
      if (p.classList.contains('fullscreen')) setFullscreen(p, false);
      dismiss(p);
    };
  }

  function summon(opts) {
    const o = opts || {};
    const media = o.media || o.type || 'iframe';
    const title = String(o.title || 'Incoming feed');      // shown in capitals by the hologram's CSS, as written in Graphite
    const key = media + '|' + (o.src || '') + '|' + title + '|' + String(o.body || '').slice(0, 200);
    if (key === lastSummon.key && Date.now() - lastSummon.t < 8000) return null;   // repeated delivery
    lastSummon = { key, t: Date.now() };
    // A realistic hologram (holo_model) opens as a Holo 3D object on the canvas.
    if (media === 'hologram' && window.AssimilisHoloObjects && typeof window.AssimilisHoloObjects.showHologram === 'function') {
      let spec = o.body;
      if (typeof spec === 'string') { try { spec = JSON.parse(spec); } catch (_) { spec = null; } }
      return spec && typeof spec === 'object' ? window.AssimilisHoloObjects.showHologram(spec, { title }) : null;
    }
    // Parametric CAD summon spawns a live interactive Holo Studio CAD object onto the 3D Spatial Canvas
    if (media === 'cad' && window.AssimilisWorld && typeof window.AssimilisWorld.spawnObject === 'function') {
      let extra = { studioTab: 'cad', title: title || 'Parametric CAD' };
      const rawBody = typeof o.body === 'string' ? o.body.trim() : o.body;
      if (rawBody && typeof rawBody === 'object' && Array.isArray(rawBody.parts)) {
        extra.cadPreset = 'custom-cad'; extra.cadRecipe = rawBody;
      } else if (typeof rawBody === 'string' && rawBody.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawBody);
          if (parsed && Array.isArray(parsed.parts)) { extra.cadPreset = 'custom-cad'; extra.cadRecipe = parsed; }
          else if (parsed && parsed.cadPreset) Object.assign(extra, parsed);
        } catch (_) {}
      } else if (typeof rawBody === 'string' && rawBody) {
        extra.cadPreset = rawBody;
      }
      return window.AssimilisWorld.spawnObject('holo_morph', undefined, undefined, extra);
    }
    const inner = contentHtml(media, o.src, o.body);
    if (!inner) return null;
    const rawSrc = safeSrc(o.src);
    const position = ['left', 'right', 'center'].includes(o.position) ? o.position : 'center';
    const p = document.createElement('div');
    p.className = 'holo pos-' + position;
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', title);
    p.dataset.media = media;
    const tabHtml = (media === 'iframe' && rawSrc)
      ? `<button type="button" data-h="tab" title="Open in new tab" aria-label="Open in new tab">${ICON_NEW_TAB}</button>`
      : '';
    p.innerHTML = `
      <svg class="holoFrame" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
        <rect x="0.5" y="0.5" width="99" height="99" pathLength="100" vector-effect="non-scaling-stroke"/>
        <path d="M0.5 8 V0.5 H8" vector-effect="non-scaling-stroke"/><path d="M92 0.5 H99.5 V8" vector-effect="non-scaling-stroke"/>
        <path d="M99.5 92 V99.5 H92" vector-effect="non-scaling-stroke"/><path d="M8 99.5 H0.5 V92" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="holoBar" title="Drag to move · double-click to expand"><span class="htitle"><i class="hmark" aria-hidden="true">◈ </i>${esc(title)}</span>
        <span class="hctl">${tabHtml}<button type="button" data-h="fullscreen" title="Full screen" aria-label="Full screen" aria-pressed="false">${ICON_FS_ENTER}</button>
        <button type="button" data-h="shape" title="Change shape" aria-label="Change shape">◇</button>
        <button type="button" data-h="full" title="Expand" aria-label="Expand">⤢</button>
        <button type="button" class="hx" title="Dismiss" aria-label="Dismiss">✕</button></span></div>
      <div class="holoContentWrap">${inner}</div>
      <div class="holoHex"></div><div class="holoScan"></div>
      <div class="holoChroma c1"></div><div class="holoChroma c2"></div>
      <div class="holoBoot"></div><span class="holoResize" title="Resize"></span>`;
    stage().appendChild(p);
    if (media === '3d' && window.AssimilisHoloOutput && window.AssimilisHoloOutput.mountHudPanel) {
      window.AssimilisHoloOutput.mountHudPanel(p, media, o.body);
    }
    whoosh(true);
    bootTicker(p.querySelector('.holoBoot'));
    p.addEventListener('animationend', (e) => {
      if (e.animationName === 'holoApproach' && !reduced() && !p.classList.contains('fullscreen')) p.classList.add('idle');
      if (e.animationName === 'holoDismiss') { p.remove(); syncStageFullscreen(); }
    });
    makeMovable(p, rawSrc);
    if (window.AssimilisCommand && window.AssimilisCommand.activity) window.AssimilisCommand.activity('hologram: ' + title.toLowerCase());
    return p;
  }
  function dismiss(p) {
    if (!p || p.classList.contains('dismiss')) return;
    if (p.classList.contains('fullscreen')) setFullscreen(p, false);
    p.classList.remove('idle');
    whoosh(false);
    p.classList.add('dismiss');
    setTimeout(() => { p.remove(); syncStageFullscreen(); }, 700);       // in case animationend never comes
  }
  function dismissAll() { document.querySelectorAll('.holo').forEach(dismiss); }
  function listPanels() {
    return Array.from(document.querySelectorAll('.holo:not(.dismiss)')).map((p, idx) => {
      const r = p.getBoundingClientRect();
      const title = (p.querySelector('.ht')?.textContent || p.getAttribute('aria-label') || '').trim();
      return { index: idx, title, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), fullscreen: p.classList.contains('fullscreen'), el: p };
    });
  }
  function findPanel(ref) {
    const panels = listPanels();
    if (!panels.length) return null;
    if (ref == null || ref === '' || ref === 'latest' || ref === 'last' || ref === 'holo' || ref === 'panel') return panels[panels.length - 1].el;
    if (typeof ref === 'number' && Number.isFinite(ref)) return (panels[ref] || panels[panels.length - 1]).el;
    const q = String(ref).trim().toLowerCase();
    const hit = panels.find((x) => x.title.toLowerCase() === q) || panels.find((x) => x.title.toLowerCase().includes(q));
    return hit ? hit.el : panels[panels.length - 1].el;
  }
  function movePanel(ref, opts) {
    const p = findPanel(ref);
    if (!p) return null;
    const o = opts || {};
    const r = p.getBoundingClientRect();
    if (o.fullscreen != null) setFullscreen(p, Boolean(o.fullscreen));
    if (!p.classList.contains('fullscreen')) {
      p.classList.add('moved');
      const curL = Number.isFinite(parseFloat(p.style.left)) ? parseFloat(p.style.left) : r.left;
      const curT = Number.isFinite(parseFloat(p.style.top)) ? parseFloat(p.style.top) : r.top;
      const nextL = o.left != null ? Number(o.left) : (o.x != null ? Number(o.x) : curL + (Number(o.dx) || 0));
      const nextT = o.top != null ? Number(o.top) : (o.y != null ? Number(o.y) : curT + (Number(o.dy) || 0));
      const w = o.width != null ? Math.max(220, Number(o.width)) : (o.w != null ? Math.max(220, Number(o.w)) : r.width);
      const h = o.height != null ? Math.max(140, Number(o.height)) : (o.h != null ? Math.max(140, Number(o.h)) : r.height);
      p.style.left = Math.round(Math.max(-w + 80, Math.min(window.innerWidth - 80, nextL))) + 'px';
      p.style.top = Math.round(Math.max(0, Math.min(window.innerHeight - 40, nextT))) + 'px';
      if (o.width != null || o.w != null) p.style.width = Math.round(w) + 'px';
      if (o.height != null || o.h != null) p.style.height = Math.round(h) + 'px';
    }
    p.style.zIndex = String(++topZ);
    return p;
  }
  function closePanel(ref) {
    if (ref === 'all') { dismissAll(); return true; }
    const p = findPanel(ref);
    if (!p) return false;
    dismiss(p);
    return true;
  }

  // ---- the engine: panels the AI summoned (Hermes hud_display plugin) ----
  function apiBase() {
    const b = document.querySelector('base');
    if (b && /static\/?$/.test(b.getAttribute('href') || '')) return new URL('..', b.href).href;
    return new URL('.', window.location.href).href.replace(/static\/$/, '');
  }
  function csrf() { const c = window.__HERMES_CONFIG__ || {}; return c.csrfToken || ''; }
  async function poll() {
    if (document.hidden) return;
    try {
      const r = await fetch(apiBase() + 'api/hud/poll?since=' + seq, { credentials: 'same-origin' });
      if (!r.ok) return;
      const d = await r.json();
      (d.events || []).forEach((e) => {
        if (e.type === 'dismiss_panels') dismissAll();
        else if (e.type === 'core_react') { if (window.AssimilisWorld && typeof window.AssimilisWorld.coreReact === 'function') window.AssimilisWorld.coreReact(e); }
        else if (e.type === 'ui_control') {
          if (e.command && window.AssimilisWorld) {
            try {
              if (typeof window.AssimilisWorld.control === 'function') window.AssimilisWorld.control(e.command);
              else if (typeof window.AssimilisWorld.applyCanvasMutation === 'function') window.AssimilisWorld.applyCanvasMutation(e.command);
            } catch (_) {}
          }
        }
        else if (e.type === 'summon_panel') summon(e);
      });
      if (typeof d.seq === 'number') seq = d.seq;
    } catch (_) { /* offline for a moment */ }
  }
  async function send(opts) {
    const r = await fetch(apiBase() + 'api/hud/summon', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrf() },
      body: JSON.stringify(opts || {}) });
    return r.json();
  }
  function watchPopups() {
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    const isPopupEl = (n) => n && n.nodeType === 1 && n.matches && n.matches('.cmd-menu, .aw-modal-back, .aw-modal, .aw-menu');
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) {
            if (isPopupEl(n) && !n.classList.contains('hidden')) { playSound(true, true); return; }
          }
        } else if (r.type === 'attributes' && r.attributeName === 'class') {
          const el = r.target;
          if (el && el.nodeType === 1 && el.matches && el.matches('.core-card, .aw-menu, .aw-modal-back')) {
            const wasHidden = String(r.oldValue || '').split(/\s+/).includes('hidden');
            if (wasHidden && !el.classList.contains('hidden')) { playSound(true, true); return; }
          }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
  }

  function start() {
    poll();
    setInterval(poll, POLL_MS);
    watchPopups();
    document.addEventListener('fullscreenchange', () => {
      document.querySelectorAll('.holo').forEach((p) => {
        if (document.fullscreenElement !== p && p.classList.contains('fullscreen') && p._hadNativeFs) {
          p.classList.remove('fullscreen');
          p._hadNativeFs = false;
        }
        if (document.fullscreenElement === p) p._hadNativeFs = true;
        syncFsBtn(p);
      });
      syncStageFullscreen();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const fs = document.querySelector('.holo.fullscreen');
      if (fs) { setFullscreen(fs, false); return; }
      const full = document.querySelector('.holo.full');
      if (full) full.classList.remove('full');
    });
    ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
      try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (_) {}
    }, { passive: true }));
  }
  window.AssimilisHolo = { summon, dismiss, dismissAll, list: listPanels, move: movePanel, close: closePanel, send, chartSvg, markdown, playSound, setFullscreen };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
