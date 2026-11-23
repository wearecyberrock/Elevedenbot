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
  let seq = -1;
  let lastSummon = { key: '', t: 0 };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function stage() {
    let el = document.getElementById('holoStage');
    if (!el) { el = document.createElement('div'); el.id = 'holoStage'; document.body.appendChild(el); }
    return el;
  }
  function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  function whoosh(up) {
    try {
      if (!audioCtx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; audioCtx = new C(); }
      if (audioCtx.state !== 'running') return;            // needs an earlier click or key
      const t = audioCtx.currentTime;
      const o1 = audioCtx.createOscillator(), o2 = audioCtx.createOscillator(), g = audioCtx.createGain();
      const f0 = up ? 150 : 850, f1 = up ? 850 : 120;
      o1.type = 'sawtooth'; o2.type = 'sine';
      o1.frequency.setValueAtTime(f0, t); o1.frequency.exponentialRampToValueAtTime(f1, t + 0.42);
      o2.frequency.setValueAtTime(f0 * 2.02, t); o2.frequency.exponentialRampToValueAtTime(f1 * 2.02, t + 0.42);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o1.connect(g); o2.connect(g); g.connect(audioCtx.destination);
      o1.start(t); o2.start(t); o1.stop(t + 0.6); o2.stop(t + 0.6);
    } catch (_) { /* no sound is fine */ }
  }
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
    if (media === 'video' && s && !/youtube(?:-nocookie)?\.com|youtu\.be|vimeo\.com/i.test(s)) return `<video class="holoContent" src="${esc(s)}" controls autoplay playsinline></video>`;
    if (media === 'video' || media === 'iframe') return s ? `<iframe class="holoContent" src="${esc(embedURL(s))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>` : '';
    if (media === 'chart') return chartSvg(body);
    if (media === 'code') return `<pre class="holoCode">${esc(body)}</pre>`;
    return `<div class="holoText">${markdown(body)}</div>`;
  }

  // ---- move, resize, shape, expand ----
  function makeMovable(p) {
    const bar = p.querySelector('.holoBar');
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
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
    bar.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) p.classList.toggle('full'); });
    const grip = p.querySelector('.holoResize');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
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
    p.querySelector('[data-h="full"]').onclick = () => p.classList.toggle('full');
    p.querySelector('.hx').onclick = () => dismiss(p);
  }

  function summon(opts) {
    const o = opts || {};
    const media = o.media || o.type || 'iframe';
    const title = String(o.title || 'Incoming feed');      // shown in capitals by the hologram's CSS, as written in Graphite
    const key = media + '|' + (o.src || '') + '|' + title + '|' + String(o.body || '').slice(0, 200);
    if (key === lastSummon.key && Date.now() - lastSummon.t < 8000) return null;   // repeated delivery
    lastSummon = { key, t: Date.now() };
    const inner = contentHtml(media, o.src, o.body);
    if (!inner) return null;
    const position = ['left', 'right', 'center'].includes(o.position) ? o.position : 'center';
    const p = document.createElement('div');
    p.className = 'holo pos-' + position;
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', title);
    p.dataset.media = media;
    p.innerHTML = `
      <svg class="holoFrame" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
        <rect x="0.5" y="0.5" width="99" height="99" pathLength="100" vector-effect="non-scaling-stroke"/>
        <path d="M0.5 8 V0.5 H8" vector-effect="non-scaling-stroke"/><path d="M92 0.5 H99.5 V8" vector-effect="non-scaling-stroke"/>
        <path d="M99.5 92 V99.5 H92" vector-effect="non-scaling-stroke"/><path d="M8 99.5 H0.5 V92" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="holoBar" title="Drag to move · double-click to expand"><span class="htitle"><i class="hmark" aria-hidden="true">◈ </i>${esc(title)}</span>
        <span class="hctl"><button type="button" data-h="shape" title="Change shape" aria-label="Change shape">◇</button>
        <button type="button" data-h="full" title="Expand" aria-label="Expand">⤢</button>
        <button type="button" class="hx" title="Dismiss" aria-label="Dismiss">✕</button></span></div>
      <div class="holoContentWrap">${inner}</div>
      <div class="holoHex"></div><div class="holoScan"></div>
      <div class="holoChroma c1"></div><div class="holoChroma c2"></div>
      <div class="holoBoot"></div><span class="holoResize" title="Resize"></span>`;
    stage().appendChild(p);
    whoosh(true);
    bootTicker(p.querySelector('.holoBoot'));
    p.addEventListener('animationend', (e) => {
      if (e.animationName === 'holoApproach' && !reduced()) p.classList.add('idle');
      if (e.animationName === 'holoDismiss') p.remove();
    });
    makeMovable(p);
    if (window.AssimilisCommand && window.AssimilisCommand.activity) window.AssimilisCommand.activity('hologram: ' + title.toLowerCase());
    return p;
  }
  function dismiss(p) {
    if (!p || p.classList.contains('dismiss')) return;
    p.classList.remove('idle');
    whoosh(false);
    p.classList.add('dismiss');
    setTimeout(() => p.remove(), 700);       // in case animationend never comes
  }
  function dismissAll() { document.querySelectorAll('.holo').forEach(dismiss); }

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
      (d.events || []).forEach((e) => { if (e.type === 'dismiss_panels') dismissAll(); else if (e.type === 'summon_panel') summon(e); });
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
  function start() {
    poll();
    setInterval(poll, POLL_MS);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.querySelector('.holo.full')) document.querySelector('.holo.full').classList.remove('full');
    });
    ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
      try { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (_) {}
    }, { passive: true }));
  }
  window.AssimilisHolo = { summon, dismiss, dismissAll, send, chartSvg, markdown };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
