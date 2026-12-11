/* ==========================================================================
   Assimilis Holo Objects — the canvas as a JARVIS hologram workspace
     browser   Live Browser: a real Chromium tab streamed in (server/api/holo_browser.py); click, type, scroll, read
     datafeed  Live Data Feed: any API or URL as gauges, sparklines, bars, tables, a 3D globe or a network graph
     holo3d    Holo 3D Viewer: realistic holograms (assimilis-holo-models.js specs: human, armour, bat signal, car, or
               anything an agent describes) with bloom, scan light and callouts; or load .glb/.gltf/.stl/.obj
     soundlab  Sound Lab: speech in any Assimilis voice, built-in effects, described effects (ElevenLabs), ambient music
     stream    Live Stream: screen share, camera, video URL or HLS (.m3u8), YouTube; picture-in-picture and recording
     mission   Mission Control: running jobs, every object, tile / cascade / overview, and "arrange" commands
   Shared: spatial sound (sound sits where its object is on the canvas) and level of detail (far or off-screen
   objects stop drawing). Respects prefers-reduced-motion, the Graphite look, and hidden pages.
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHoloObjects) return;

  const VER = (() => {
    try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch (_) { return ''; }
  })();
  const REDUCED = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const GRAPHITE = () => document.documentElement.dataset.coreTheme === 'graphite';
  const W = () => window.AssimilisWorld;
  const RT = new Map(); // objId -> runtime
  const TYPES = {};

  // ── helpers ─────────────────────────────────────────────────────────────────
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const js = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  function apiRoot() {
    const p = window.location.pathname || '';
    if (p.startsWith('/assimilis/')) return window.location.origin + '/assimilis/';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/') + 1);
    return window.location.origin + '/';
  }
  const apiUrl = (path) => apiRoot() + String(path).replace(/^\//, '');
  const staticUrl = (path) => new URL(path + (VER ? (path.includes('?') ? '&' : '?') + 'v=' + VER : ''), document.baseURI).href;
  function csrf() {
    try {
      return (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken)
        || (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
    } catch (_) { return ''; }
  }
  async function post(path, body) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const t = csrf();
    if (t) headers['X-CSRF-Token'] = t;
    const res = await fetch(apiUrl(path), { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }
  async function getJson(path) {
    const res = await fetch(apiUrl(path), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  const getObj = (id) => (W() && W().getObject ? W().getObject(id) : null);
  const save = () => { try { W() && W().saveWorld && W().saveWorld(); } catch (_) {} };
  const toast = (m) => { try { W() && W().toast ? W().toast(m) : console.info(m); } catch (_) {} };
  const objEl = (id) => document.getElementById('dom-' + id);
  const q = (id, sel) => { const el = objEl(id); return el ? el.querySelector(sel) : null; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** True when the object should not draw: off-screen, far zoomed out, page hidden, or deleted. */
  function idle(id) {
    const el = objEl(id);
    return !el || document.hidden || el.classList.contains('is-culled') || document.body.classList.contains('holo-lod-far');
  }
  function b64ToBlob(b64, mime) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }
  function palette() {
    if (GRAPHITE()) return { c1: '#4f8cff', c2: '#9aa4b2', hot: '#e6e9ef', bg: '#16181d', warn: '#e0a400' };
    const theme = (getComputedStyle(document.documentElement).getPropertyValue('--core-accent') || '').trim();
    return { c1: theme || '#00e5ff', c2: '#38bdf8', hot: '#e0fbff', bg: '#030914', warn: '#ff8a3d' };
  }
  function getPath(data, path) {
    if (!path) return data;
    return String(path).split('.').reduce((v, k) => (v == null ? v : (Array.isArray(v) && /^\d+$/.test(k) ? v[Number(k)] : v[k])), data);
  }
  function fitCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(10, canvas.clientWidth), h = Math.max(10, canvas.clientHeight);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function observeSize(id, el, fn) {
    if (!el || typeof ResizeObserver === 'undefined') return null;
    let t = 0;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(fn, 160); });
    ro.observe(el);
    return ro;
  }

  // ── spatial sound: audio sits where its object is ──────────────────────────
  const Spatial = {
    ctx: null, nodes: new Map(), timer: 0,
    enabled() { try { return localStorage.getItem('assimilis-holo-spatial') !== 'off'; } catch (_) { return true; } },
    setEnabled(on) { try { localStorage.setItem('assimilis-holo-spatial', on ? 'on' : 'off'); } catch (_) {} this.update(); },
    ensure() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      return this.ctx;
    },
    /** Route a same-origin or blob media element through a panner tied to object [id]. */
    attach(id, media) {
      if (!media || media.__holoSpatial) return;
      const src = media.currentSrc || media.src || '';
      if (src && !src.startsWith('blob:') && !src.startsWith(window.location.origin) && !media.srcObject) return; // cross-origin would go silent
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const node = media.srcObject ? ctx.createMediaStreamSource(media.srcObject) : ctx.createMediaElementSource(media);
        const panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 1; panner.maxDistance = 40; panner.rolloffFactor = 1.2;
        const gain = ctx.createGain();
        node.connect(panner).connect(gain).connect(ctx.destination);
        media.__holoSpatial = true;
        if (media.srcObject) media.muted = true; // the element would play it a second time
        this.nodes.set(id + ':' + (media.dataset.holoKey || 'm'), { id, panner, gain });
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (!this.timer) this.timer = setInterval(() => this.update(), 120);
        this.update();
      } catch (_) {}
    },
    detach(id) { for (const k of [...this.nodes.keys()]) if (k.startsWith(id + ':')) this.nodes.delete(k); },
    update() {
      if (!this.ctx) return;
      const vp = document.getElementById('worldViewport');
      const r = vp ? vp.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const on = this.enabled();
      for (const n of this.nodes.values()) {
        const el = objEl(n.id);
        if (!el) continue;
        const b = el.getBoundingClientRect();
        const dx = on ? ((b.left + b.width / 2) - cx) / (r.width / 2) : 0;
        const dy = on ? ((b.top + b.height / 2) - cy) / (r.height / 2) : 0;
        const far = el.classList.contains('is-culled') ? 1 : 0;
        const t = this.ctx.currentTime + 0.05;
        n.panner.positionX.setTargetAtTime(dx * 4, this.ctx.currentTime, 0.08);
        n.panner.positionY.setTargetAtTime(-dy * 2, this.ctx.currentTime, 0.08);
        n.panner.positionZ.setTargetAtTime(on ? -1 - Math.hypot(dx, dy) * 2 - far * 8 : -1, this.ctx.currentTime, 0.08);
        n.gain.gain.setTargetAtTime(on && far ? 0.35 : 1, t, 0.1);
      }
    },
  };

  // ── level of detail: far zoom hides heavy bodies, everything off-screen pauses ─
  const LOD = {
    timer: 0,
    enabled() { try { return localStorage.getItem('assimilis-holo-lod') !== 'off'; } catch (_) { return true; } },
    setEnabled(on) { try { localStorage.setItem('assimilis-holo-lod', on ? 'on' : 'off'); } catch (_) {} this.tick(); },
    start() { if (!this.timer) this.timer = setInterval(() => this.tick(), 400); },
    tick() {
      const st = W() && W().getState ? W().getState() : null;
      const far = this.enabled() && !!st && Number(st.zoom) > 0 && Number(st.zoom) < 0.34;
      document.body.classList.toggle('holo-lod-far', far);
    },
  };

  // ── registry ────────────────────────────────────────────────────────────────
  function reg(type, impl) { TYPES[type] = impl; }
  const API = {
    has: (type) => Object.prototype.hasOwnProperty.call(TYPES, type),
    defaultData: (type, extra) => (TYPES[type].defaults ? TYPES[type].defaults(extra || {}) : {}),
    buildBodyHtml: (obj) => `<div class="holo-obj holo-${esc(obj.type)}" data-holo="${esc(obj.id)}">${TYPES[obj.type].body(obj)}</div>`,
    mount(obj) {
      LOD.start();
      const old = RT.get(obj.id);
      if (old) { old.alive = false; if (old.dispose) { try { old.dispose(); } catch (_) {} } } // stop the old loops
      const rt = { alive: true, dispose: null };
      RT.set(obj.id, rt);
      try { TYPES[obj.type].mount && TYPES[obj.type].mount(obj, rt); } catch (e) { console.error('[holo]', obj.type, e); }
    },
    unmount(obj) {
      const rt = RT.get(obj.id);
      if (rt) { rt.alive = false; try { rt.dispose && rt.dispose(); } catch (_) {} RT.delete(obj.id); }
      Spatial.detach(obj.id);
      try { TYPES[obj.type].unmount && TYPES[obj.type].unmount(obj); } catch (_) {}
    },
    outputText: (obj) => { try { return TYPES[obj.type].text ? TYPES[obj.type].text(obj, RT.get(obj.id)) : ''; } catch (_) { return ''; } },
    menu: () => Object.entries(TYPES).filter(([, t]) => t.menu).map(([type, t]) => ({ type, label: t.menu.label, sub: t.menu.sub })),
    /**
     * Open (or, with spec.replace, update) an agent's hologram as a Holo 3D object in the middle of the view.
     * spec: { model?: built-in name, title, parts, labels, reference, ... } (assimilis-holo-models.js).
     */
    showHologram(spec, opts) {
      const world = W();
      if (!world || typeof world.spawnObject !== 'function' || !spec || typeof spec !== 'object') return null;
      const s = Object.assign({}, spec), replace = !!s.replace;
      delete s.replace;
      const title = String((opts && opts.title) || s.title || s.model || 'Hologram').slice(0, 80);
      const isBuiltin = s.model && !s.parts && !s.labels && Object.keys(s).every((k) => k === 'model' || k === 'title');
      const fields = isBuiltin ? { model: s.model, spec: null } : { spec: s };
      const st = world.getState ? world.getState() : { objects: [] };
      const last = replace ? (st.objects || []).filter((o) => o.type === 'holo3d' && o.agentHolo).pop() : null;
      if (last) {
        Object.assign(last, fields, { title, modelName: '', modelUrl: '' });
        save();
        world.refreshObjectBody && world.refreshObjectBody(last.id);
        return last;
      }
      const vr = viewRect(), w = Math.min(900, Math.max(480, vr.w * 0.6)), h = Math.min(640, Math.max(360, vr.h * 0.7));
      const made = world.spawnObject('holo3d', vr.x + (vr.w - w) / 2, vr.y + (vr.h - h) / 2, Object.assign({ title, agentHolo: true }, fields));
      if (made) { place(made, made.x, made.y, w, h); save(); }
      return made;
    },
    /** Inline-handler entry: AssimilisHoloObjects.act(id, 'type.action', value). */
    act(id, action, value) {
      const obj = getObj(id);
      if (!obj) return;
      const fn = TYPES[obj.type] && TYPES[obj.type].actions && TYPES[obj.type].actions[action];
      if (fn) return fn(obj, RT.get(id) || {}, value);
    },
    Spatial, LOD,
  };

  // ═════════════════════════════════════════════════════════════════════════════
  // Live Browser
  // ═════════════════════════════════════════════════════════════════════════════
  reg('browser', {
    menu: { label: 'Live Browser', sub: 'A real web browser on the canvas: click, type, scroll; agents can use it too' },
    defaults: (x) => ({ title: 'Live Browser', url: x.url || 'https://duckduckgo.com/', pageTitle: '', tabId: x.tabId || '' }),
    body: (obj) => `
      <div class="hb-bar">
        <button class="hb-btn" title="Back" onclick="AssimilisHoloObjects.act('${js(obj.id)}','back')">‹</button>
        <button class="hb-btn" title="Forward" onclick="AssimilisHoloObjects.act('${js(obj.id)}','forward')">›</button>
        <button class="hb-btn" title="Reload" onclick="AssimilisHoloObjects.act('${js(obj.id)}','reload')">⟳</button>
        <input class="hb-url" value="${esc(obj.url)}" spellcheck="false" aria-label="Address"
          onkeydown="if(event.key==='Enter'){event.preventDefault();AssimilisHoloObjects.act('${js(obj.id)}','go',this.value)}">
        <button class="hb-btn" title="Copy the page text into this object's output (agents and wires read it)" onclick="AssimilisHoloObjects.act('${js(obj.id)}','read')">Read</button>
        <button class="hb-btn ${obj.tabId === 'agent' ? 'on' : ''}" title="Show the tab your agents browse with (the canvas_browser tool); you can take over" onclick="AssimilisHoloObjects.act('${js(obj.id)}','agentTab')">Agent tab</button>
        <button class="hb-btn" title="Open this page in a new tab" onclick="AssimilisHoloObjects.act('${js(obj.id)}','popout')">↗</button>
      </div>
      <div class="hb-screen-wrap" tabindex="0" aria-label="Live page. Click to use it; type while it is focused.">
        <img class="hb-screen" alt="" draggable="false">
        <div class="hb-msg">Starting the browser…</div>
      </div>`,
    mount(obj, rt) {
      const wrap = q(obj.id, '.hb-screen-wrap'), img = q(obj.id, '.hb-screen'), msg = q(obj.id, '.hb-msg');
      if (!wrap || !img) return;
      rt.sid = obj.tabId || obj.id; rt.seq = 0; rt.w = 1280; rt.h = 800; rt.typed = ''; rt.typeTimer = 0;
      const say = (t) => { if (msg) { msg.textContent = t || ''; msg.hidden = !t; } };
      // The frame's own size once laid out; before that (or in a summary card) the object's size.
      const size = () => ({
        width: Math.max(320, Math.round(wrap.clientWidth > 50 ? wrap.clientWidth : (Number(obj.w) || 860) - 18)),
        height: Math.max(240, Math.round(wrap.clientHeight > 50 ? wrap.clientHeight : (Number(obj.h) || 600) - 96)),
      });
      const open = async () => {
        const s = size();
        const st = await post('/api/holo/browser', { op: 'open', id: rt.sid, url: obj.url, width: s.width, height: s.height });
        rt.w = st.width; rt.h = st.height;
        rt.opened = true;
        say('');
      };
      rt.op = (body) => post('/api/holo/browser', Object.assign({ id: rt.sid }, body)).then((st) => { rt.state(st); return st; });
      rt.state = (st) => {
        if (!st || !st.url) return;
        const changed = st.url !== obj.url || (st.title || '') !== obj.pageTitle;
        obj.url = st.url; obj.pageTitle = st.title || '';
        const u = q(obj.id, '.hb-url');
        if (u && document.activeElement !== u) u.value = st.url;
        if (changed) save();
      };
      const loop = async () => {
        let url = null;
        while (rt.alive) {
          if (idle(obj.id)) { await sleep(800); continue; }
          try {
            const res = await fetch(apiUrl(`/api/holo/browser/frame?id=${encodeURIComponent(rt.sid)}&since=${rt.seq}`), { credentials: 'same-origin', cache: 'no-store' });
            if (res.status === 200) {
              rt.seq = Number(res.headers.get('X-Frame-Seq')) || rt.seq + 1;
              const blob = await res.blob();
              const next = URL.createObjectURL(blob);
              img.src = next;
              if (url) URL.revokeObjectURL(url);
              url = next;
            } else if (res.status === 404) {
              say('Reconnecting…');
              await open();
            }
          } catch (e) {
            say(String(e.message || e));
            await sleep(2000);
          }
        }
        if (url) URL.revokeObjectURL(url);
      };
      open().then(loop).catch((e) => say(e.message || String(e)));
      const poll = setInterval(() => { if (!idle(obj.id)) rt.op({ op: 'state' }).catch(() => {}); }, 4000);
      // input: pointer, wheel, keys
      const pt = (e) => {
        const b = img.getBoundingClientRect();
        return { x: Math.round((e.clientX - b.left) / b.width * rt.w), y: Math.round((e.clientY - b.top) / b.height * rt.h) };
      };
      let down = null;
      img.addEventListener('pointerdown', (e) => { e.stopPropagation(); down = { x: e.clientX, y: e.clientY }; wrap.focus({ preventScroll: true }); });
      img.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
        down = null;
        rt.op(Object.assign({ op: 'click', button: e.button === 2 ? 'right' : 'left' }, pt(e))).catch((er) => say(er.message));
      });
      img.addEventListener('dblclick', (e) => { e.stopPropagation(); rt.op(Object.assign({ op: 'click', double: true }, pt(e))).catch(() => {}); });
      img.addEventListener('contextmenu', (e) => e.preventDefault());
      let wheelAcc = 0, wheelTimer = 0, wheelAt = null;
      wrap.addEventListener('wheel', (e) => {
        e.preventDefault(); e.stopPropagation();
        wheelAcc += e.deltaY; wheelAt = pt(e);
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => { const dy = wheelAcc; wheelAcc = 0; rt.op(Object.assign({ op: 'scroll', dy }, wheelAt)).catch(() => {}); }, 60);
      }, { passive: false });
      const flushTyped = () => { const t = rt.typed; rt.typed = ''; if (t) rt.op({ op: 'type', text: t }).catch(() => {}); };
      wrap.addEventListener('keydown', (e) => {
        if (e.target !== wrap) return;
        e.stopPropagation();
        const special = ['Enter', 'Backspace', 'Tab', 'Escape', 'Delete', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
        if (special.includes(e.key)) { e.preventDefault(); flushTyped(); rt.op({ op: 'key', key: e.key }).catch(() => {}); return; }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault(); rt.typed += e.key; clearTimeout(rt.typeTimer); rt.typeTimer = setTimeout(flushTyped, 90);
        }
      });
      wrap.addEventListener('paste', (e) => { const t = (e.clipboardData || window.clipboardData).getData('text'); if (t) { e.preventDefault(); rt.op({ op: 'type', text: t }).catch(() => {}); } });
      const ro = observeSize(obj.id, wrap, () => { if (!rt.opened) return; const s = size(); if (s.width === rt.w && s.height === rt.h) return; rt.op(Object.assign({ op: 'resize' }, s)).then((st) => { rt.w = st.width; rt.h = st.height; }).catch(() => {}); });
      rt.dispose = () => { clearInterval(poll); ro && ro.disconnect(); };
    },
    unmount(obj) { if (!obj.tabId) post('/api/holo/browser', { op: 'close', id: obj.id }).catch(() => {}); }, // the agent tab stays for the agents
    text: (obj, rt) => [obj.pageTitle, obj.url, rt && rt.pageText ? '\n' + rt.pageText : ''].filter(Boolean).join('\n'),
    actions: {
      go: (obj, rt, v) => { obj.url = v; save(); rt.op && rt.op({ op: 'navigate', url: v }).catch((e) => toast(e.message)); },
      back: (obj, rt) => rt.op && rt.op({ op: 'back' }).catch(() => {}),
      forward: (obj, rt) => rt.op && rt.op({ op: 'forward' }).catch(() => {}),
      reload: (obj, rt) => rt.op && rt.op({ op: 'reload' }).catch(() => {}),
      popout: (obj) => window.open(obj.url, '_blank', 'noopener'),
      agentTab: (obj) => {
        obj.tabId = obj.tabId === 'agent' ? '' : 'agent';
        save();
        toast(obj.tabId ? 'Showing the agents\' tab: what they browse appears here, and you can take over.' : 'Back to this object\'s own tab.');
        W() && W().refreshObjectBody && W().refreshObjectBody(obj.id);
      },
      read: async (obj, rt) => {
        try {
          const r = await post('/api/holo/browser', { op: 'read', id: obj.tabId || obj.id });
          rt.pageText = r.text || '';
          toast(`Read ${rt.pageText.length.toLocaleString()} characters from the page into this object's output.`);
        } catch (e) { toast(e.message); }
      },
    },
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // Live Data Feed
  // ═════════════════════════════════════════════════════════════════════════════
  const FEEDS = {
    system: { label: 'This server: CPU, memory, disk', path: '/api/system/health', pick: 'cpu.percent' },
    runs: { label: 'Recent object runs', path: '/api/world/runs?limit=20', pick: 'runs' },
    agents: { label: 'Agents registry', path: '/api/agents/registry', pick: '' },
    url: { label: 'Any URL or /api path', path: '', pick: '' },
    wire: { label: 'Whatever is wired into this object', path: '', pick: '' },
  };
  const WIDGETS = ['auto', 'gauge', 'spark', 'bars', 'table', 'globe', 'graph', 'text'];
  function detectWidget(v) {
    if (typeof v === 'number') return 'gauge';
    if (Array.isArray(v)) {
      if (v.length && v.every((x) => typeof x === 'number')) return 'bars';
      if (v.length && v.every((x) => x && typeof x === 'object' && ('lat' in x || 'latitude' in x))) return 'globe';
      if (v.length && v.every((x) => x && typeof x === 'object' && typeof (x.value ?? x.count) === 'number')) return 'bars';
      return 'table';
    }
    if (v && typeof v === 'object' && Array.isArray(v.nodes)) return 'graph';
    if (v && typeof v === 'object') return 'table';
    return 'text';
  }
  reg('datafeed', {
    menu: { label: 'Live Data Feed', sub: 'Any API, URL or wire as live gauges, charts, tables, a 3D globe or a graph' },
    defaults: () => ({ title: 'Live Data Feed', source: 'system', url: '', pick: 'cpu.percent', widget: 'auto', interval: 5 }),
    body: (obj) => `
      <div class="hdf-bar">
        <select class="hdf-src" onchange="AssimilisHoloObjects.act('${js(obj.id)}','source',this.value)">
          ${Object.entries(FEEDS).map(([k, f]) => `<option value="${k}" ${obj.source === k ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}
        </select>
        <select class="hdf-widget" onchange="AssimilisHoloObjects.act('${js(obj.id)}','widget',this.value)">
          ${WIDGETS.map((w) => `<option ${obj.widget === w ? 'selected' : ''}>${w}</option>`).join('')}
        </select>
        <select class="hdf-int" title="Refresh" onchange="AssimilisHoloObjects.act('${js(obj.id)}','interval',this.value)">
          ${[2, 5, 15, 60, 300].map((n) => `<option value="${n}" ${Number(obj.interval) === n ? 'selected' : ''}>${n < 60 ? n + ' s' : n / 60 + ' min'}</option>`).join('')}
        </select>
      </div>
      <div class="hdf-bar ${obj.source === 'url' ? '' : 'hdf-hide-url'}">
        <input class="hdf-url" placeholder="https://… or /api/…" value="${esc(obj.url)}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','url',this.value)">
      </div>
      <div class="hdf-bar"><input class="hdf-pick" placeholder="Value path, e.g. cpu.percent or items.0.price" value="${esc(obj.pick)}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','pick',this.value)"></div>
      <div class="hdf-stage"><canvas class="hdf-canvas"></canvas><div class="hdf-table" hidden></div><div class="hdf-status"></div></div>`,
    mount(obj, rt) {
      rt.hist = []; rt.value = null; rt.spin = 0;
      const canvas = q(obj.id, '.hdf-canvas'), table = q(obj.id, '.hdf-table'), status = q(obj.id, '.hdf-status');
      const load = async () => {
        const f = FEEDS[obj.source] || FEEDS.system;
        let data;
        if (obj.source === 'wire') {
          data = W() && W().getPortInputData ? W().getPortInputData(obj.id) : null;
          if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) {} }
        } else if (obj.source === 'url') {
          const u = String(obj.url || '').trim();
          if (!u) throw new Error('Give a URL or an /api path');
          data = u.startsWith('/api/') ? await getJson(u) : (await post('/api/holo/data', { op: 'fetch', url: u })).data;
        } else {
          data = await getJson(f.path);
        }
        return getPath(data, obj.pick);
      };
      const draw = () => {
        if (!canvas) return;
        const v = rt.value;
        const widget = obj.widget === 'auto' ? detectWidget(v) : obj.widget;
        table.hidden = widget !== 'table' && widget !== 'text';
        canvas.hidden = !table.hidden;
        if (!table.hidden) { table.innerHTML = renderTable(v); return; }
        const { ctx, w, h } = fitCanvas(canvas);
        drawWidget(ctx, w, h, widget, v, rt);
      };
      rt.refresh = async () => {
        try {
          const v = await load();
          rt.value = v;
          if (typeof v === 'number') { rt.hist.push(v); if (rt.hist.length > 90) rt.hist.shift(); }
          status.textContent = `Updated ${new Date().toLocaleTimeString()}`;
          status.classList.remove('err');
        } catch (e) {
          status.textContent = e.message || String(e);
          status.classList.add('err');
        }
        draw();
      };
      let last = 0, raf = 0;
      const frame = (t) => {
        if (!rt.alive) return;
        raf = requestAnimationFrame(frame);
        if (idle(obj.id)) return;
        if (t - last > Math.max(2, Number(obj.interval) || 5) * 1000) { last = t; rt.refresh(); }
        const widget = obj.widget === 'auto' ? detectWidget(rt.value) : obj.widget;
        if ((widget === 'globe' || widget === 'graph') && !REDUCED()) { rt.spin += 0.004; draw(); }
      };
      rt.refresh();
      raf = requestAnimationFrame(frame);
      const ro = observeSize(obj.id, canvas, draw);
      rt.dispose = () => { cancelAnimationFrame(raf); ro && ro.disconnect(); };
    },
    text: (obj, rt) => { try { return JSON.stringify(rt ? rt.value : null).slice(0, 4000); } catch (_) { return ''; } },
    actions: {
      source: (obj, rt, v) => { obj.source = v; if (FEEDS[v] && FEEDS[v].pick !== undefined) obj.pick = FEEDS[v].pick; save(); W() && W().refreshObjectBody && W().refreshObjectBody(obj.id); },
      widget: (obj, rt, v) => { obj.widget = v; save(); rt.refresh && rt.refresh(); },
      interval: (obj, rt, v) => { obj.interval = Number(v) || 5; save(); },
      url: (obj, rt, v) => { obj.url = String(v || '').trim(); save(); rt.refresh && rt.refresh(); },
      pick: (obj, rt, v) => { obj.pick = String(v || '').trim(); rt.hist = []; save(); rt.refresh && rt.refresh(); },
    },
  });

  function renderTable(v) {
    if (v == null) return '<div class="hdf-empty">No data yet.</div>';
    if (typeof v !== 'object') return `<div class="hdf-bigtext">${esc(String(v)).slice(0, 4000)}</div>`;
    const rows = Array.isArray(v) ? v.slice(0, 200) : Object.entries(v).map(([k, x]) => ({ key: k, value: x }));
    if (!rows.length) return '<div class="hdf-empty">Empty.</div>';
    const cols = [...new Set(rows.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : ['value'])))].slice(0, 8);
    const cell = (x) => (x && typeof x === 'object' ? esc(JSON.stringify(x)).slice(0, 120) : esc(String(x ?? '')).slice(0, 120));
    return `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${cell(r && typeof r === 'object' ? r[c] : r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function drawWidget(ctx, w, h, widget, v, rt) {
    const P = palette();
    ctx.clearRect(0, 0, w, h);
    const glow = !GRAPHITE();
    ctx.lineWidth = 2;
    ctx.font = '12px "JetBrains Mono", monospace';
    if (glow) { ctx.shadowColor = P.c1; ctx.shadowBlur = 10; }
    if (widget === 'gauge' || widget === 'spark') {
      const n = typeof v === 'number' ? v : Number(v);
      if (widget === 'gauge') {
        const r = Math.min(w, h * 1.6) * 0.32, cx = w / 2, cy = h * 0.5;
        const pct = Math.max(0, Math.min(1, n / (n > 100 ? n * 1.25 : 100)));
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
        ctx.strokeStyle = pct > 0.85 ? P.warn : P.c1;
        ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * pct)); ctx.stroke();
        ctx.fillStyle = P.hot; ctx.textAlign = 'center'; ctx.font = `600 ${Math.round(r * 0.42)}px "Orbitron", "Inter", sans-serif`;
        ctx.fillText(Number.isFinite(n) ? (Math.round(n * 10) / 10).toString() : '–', cx, cy + r * 0.15);
      }
      const hist = rt.hist || [];
      if (hist.length > 1) {
        const top = widget === 'gauge' ? h * 0.78 : h * 0.12, bh = widget === 'gauge' ? h * 0.18 : h * 0.8;
        const lo = Math.min(...hist), hi = Math.max(...hist), span = hi - lo || 1;
        ctx.lineWidth = 2; ctx.strokeStyle = P.c2; ctx.beginPath();
        hist.forEach((x, i) => { const px = 12 + (i / (hist.length - 1)) * (w - 24), py = top + bh - ((x - lo) / span) * bh; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
        ctx.stroke();
      }
    } else if (widget === 'bars') {
      const arr = (Array.isArray(v) ? v : []).slice(0, 40).map((x) => (typeof x === 'number' ? { label: '', value: x } : { label: String(x.label ?? x.name ?? ''), value: Number(x.value ?? x.count) || 0 }));
      const max = Math.max(1, ...arr.map((x) => x.value));
      const bw = (w - 24) / Math.max(1, arr.length);
      arr.forEach((x, i) => {
        const bh = (x.value / max) * (h - 44);
        const g = ctx.createLinearGradient(0, h - 24 - bh, 0, h - 24);
        g.addColorStop(0, P.c1); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(12 + i * bw + 2, h - 24 - bh, Math.max(2, bw - 4), bh);
        if (x.label && bw > 30) { ctx.fillStyle = P.hot; ctx.textAlign = 'center'; ctx.fillText(x.label.slice(0, 10), 12 + i * bw + bw / 2, h - 8); }
      });
    } else if (widget === 'globe') {
      const pts = (Array.isArray(v) ? v : []).slice(0, 500);
      const r = Math.min(w, h) * 0.4, cx = w / 2, cy = h / 2, rot = rt.spin || 0;
      ctx.strokeStyle = 'rgba(120,220,255,0.18)'; ctx.lineWidth = 1;
      for (let lat = -60; lat <= 60; lat += 30) { const yy = cy - Math.sin(lat * Math.PI / 180) * r; const rr = Math.cos(lat * Math.PI / 180) * r; ctx.beginPath(); ctx.ellipse(cx, yy, rr, rr * 0.12, 0, 0, Math.PI * 2); ctx.stroke(); }
      for (let lon = 0; lon < 180; lon += 30) { ctx.beginPath(); ctx.ellipse(cx, cy, Math.abs(Math.cos(lon * Math.PI / 180 + rot)) * r, r, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.strokeStyle = P.c1; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      pts.forEach((p) => {
        const la = Number(p.lat ?? p.latitude) * Math.PI / 180, lo = Number(p.lon ?? p.lng ?? p.longitude) * Math.PI / 180 + rot;
        const z = Math.cos(la) * Math.cos(lo);
        if (z < 0) return;
        const px = cx + Math.cos(la) * Math.sin(lo) * r, py = cy - Math.sin(la) * r;
        ctx.fillStyle = P.hot; ctx.beginPath(); ctx.arc(px, py, 2.5 + z * 1.5, 0, Math.PI * 2); ctx.fill();
        if (p.label && z > 0.6) { ctx.fillStyle = P.c2; ctx.textAlign = 'left'; ctx.fillText(String(p.label).slice(0, 18), px + 5, py - 4); }
      });
    } else if (widget === 'graph') {
      const nodes = (v && v.nodes) || [], links = (v && (v.links || v.edges)) || [];
      const n = Math.min(nodes.length, 80), cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.38, rot = rt.spin || 0;
      const pos = new Map();
      nodes.slice(0, n).forEach((nd, i) => { const a = (i / Math.max(1, n)) * Math.PI * 2 + rot; pos.set(String(nd.id ?? i), [cx + Math.cos(a) * r * (0.6 + 0.4 * ((i % 3) / 2)), cy + Math.sin(a) * r * (0.6 + 0.4 * ((i % 3) / 2))]); });
      ctx.strokeStyle = 'rgba(120,220,255,0.35)'; ctx.lineWidth = 1;
      links.slice(0, 300).forEach((l) => { const a = pos.get(String(l.source ?? l.from)), b = pos.get(String(l.target ?? l.to)); if (a && b) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } });
      nodes.slice(0, n).forEach((nd, i) => { const p = pos.get(String(nd.id ?? i)); ctx.fillStyle = P.c1; ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI * 2); ctx.fill(); if (n < 30) { ctx.fillStyle = P.hot; ctx.textAlign = 'center'; ctx.fillText(String(nd.label ?? nd.name ?? nd.id ?? '').slice(0, 14), p[0], p[1] - 8); } });
    }
    ctx.shadowBlur = 0;
  }

  // ═════════════════════════════════════════════════════════════════════════════
  // Holo 3D Viewer (three.js)
  // ═════════════════════════════════════════════════════════════════════════════
  let threePromise = null;
  const loadThree = () => threePromise || (threePromise = import(staticUrl('vendor/three-0.187.0/holo3d.bundle.min.js')));
  const ASSET_DB = 'AssimilisHoloAssets';
  function assetDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(ASSET_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function assetPut(key, val) { const db = await assetDb(); return new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  async function assetGet(key) { const db = await assetDb(); return new Promise((res, rej) => { const t = db.transaction('files'); const g = t.objectStore('files').get(key); g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error); }); }
  // Built-in holograms and the AI's own specs come from assimilis-holo-models.js (loaded on first use; the surface
  // is meshed in a web worker so the canvas never freezes).
  const MODELS = { human: 'Human body', book: 'Open Book', armor: 'Iron-style armour', batsignal: 'Bat signal', sportscar: 'Sports coupé' };
  const ADDON_SPECS = new Map();
  function registerAddonHologram(id, label, spec) {
    const key = String(id || '').trim().toLowerCase();
    if (!key) return;
    MODELS[key] = String(label || key);
    if (spec && typeof spec === 'object') {
      ADDON_SPECS.set(key, spec);
      if (window.AssimilisHoloModels && typeof window.AssimilisHoloModels.registerModel === 'function') {
        window.AssimilisHoloModels.registerModel(key, spec);
      }
    }
    try { renderLeftPanel(); } catch (_) {}
  }
  const HOLO_COLORS = { cyan: 0x00e5ff, gold: 0xffc14d, amber: 0xffa31a, magenta: 0xff2d95, violet: 0xb388ff, emerald: 0x2ee59d, red: 0xff4040, ice: 0xbfefff };
  let modelsPromise = null;
  const HOLO_MODELS_VER = '3.0.3';
  const loadModels = () => modelsPromise || (modelsPromise = window.AssimilisHoloModels ? Promise.resolve(window.AssimilisHoloModels)
    : new Promise((res, rej) => { const s = document.createElement('script'); s.src = staticUrl('assimilis-holo-models.js?v=' + HOLO_MODELS_VER); s.onload = () => res(window.AssimilisHoloModels); s.onerror = () => rej(new Error('models did not load')); document.head.appendChild(s); }));
  const MESH_CACHE = new Map();
  let meshWorker = null, meshSeq = 0;
  const meshWaiters = new Map();
  function meshInWorker(M, s) {
    if (!s || !Array.isArray(s.parts) || !s.parts.length) return Promise.resolve(null);
    const key = JSON.stringify([s.parts, s.detail]);
    if (MESH_CACHE.has(key)) return MESH_CACHE.get(key);
    const job = new Promise((res) => {
      let settled = false;
      const done = (val) => { if (settled) return; settled = true; clearTimeout(timer); res(val); };
      const fallback = () => { try { done(M.meshOf(s)); } catch (_) { done(null); } };
      const timer = setTimeout(() => { meshWaiters.delete(id); fallback(); }, 6000);
      const id = ++meshSeq;
      try {
        if (!meshWorker) {
          meshWorker = new Worker(staticUrl('assimilis-holo-models.js?v=' + HOLO_MODELS_VER));
          meshWorker.onmessage = (e) => {
            const w = meshWaiters.get(e.data && e.data.id);
            if (w) { meshWaiters.delete(e.data.id); w(e.data.error ? null : e.data.mesh, !!e.data.error); }
          };
          const failAll = () => {
            try { meshWorker && meshWorker.terminate(); } catch (_) {}
            meshWorker = null;
            const pending = [...meshWaiters.values()];
            meshWaiters.clear();
            pending.forEach((fn) => fn(null, true));
          };
          meshWorker.onerror = failAll;
          meshWorker.onmessageerror = failAll;
        }
        meshWaiters.set(id, (mesh, isErr) => { if (isErr) fallback(); else done(mesh); });
        meshWorker.postMessage({ id, spec: { parts: s.parts, detail: s.detail, _resolved: true } });
      } catch (_) { fallback(); }
    });
    MESH_CACHE.set(key, job);
    if (MESH_CACHE.size > 12) MESH_CACHE.delete(MESH_CACHE.keys().next().value);
    return job;
  }
  function modelKey(obj) { return obj.spec ? 'spec' : (MODELS[obj.model] ? obj.model : 'human'); }
  function holoColor(obj, s) { return HOLO_COLORS[obj.color] || HOLO_COLORS[s && s.palette] || HOLO_COLORS.cyan; }

  // Hologram surface: shaded light, fresnel rim, fine scan lines, a sweeping scan band and a faint flicker.
  function holoSurfaceMaterial(T, color) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uColor: { value: new T.Color(color) }, uTime: { value: 0 }, uScan: { value: -9 }, uOpacity: { value: 1 } },
      vertexShader: `attribute float aDim; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vWN; varying float vShade;
        void main(){ vShade = 1.0 - aDim; // aDim: 0 (or absent) = full, glass and trim set it higher
          vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vWN = normalize(mat3(modelMatrix)*normal); vec4 mv = viewMatrix*w; vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uScan; uniform float uOpacity; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vWN; varying float vShade;
        void main(){ vec3 N = normalize(vN); vec3 V = normalize(vV); if (dot(N,V) < 0.0) N = -N;
          float ndv = clamp(dot(N,V),0.0,1.0); float rim = pow(1.0-ndv, 3.2);
          float key = max(dot(N, normalize(vec3(0.45,0.75,0.55))),0.0); float fill = max(dot(N, normalize(vec3(-0.6,0.2,0.4))),0.0);
          float lines = 0.62 + 0.38*smoothstep(0.0, 0.2, abs(fract(vW.y*110.0)-0.5));
          float band = exp(-pow((vW.y-uScan)*18.0,2.0));
          float flick = 0.96 + 0.04*sin(uTime*31.0 + vW.y*7.0);
          vec3 c = (uColor*(0.025 + 0.2*key + 0.05*fill) + uColor*band*0.45)*vShade + (uColor*rim*0.7 + vec3(rim*rim*rim*0.22))*vShade*vShade;
          float up = 0.15 + 0.85*smoothstep(-0.55, 0.3, normalize(vWN).y); // light from above: undersides stay dim
          gl_FragColor = vec4(c*lines*flick*up*uOpacity, 1.0); }`,
    });
  }
  function beamMaterial(T, color) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      uniforms: { uColor: { value: new T.Color(color) }, uTime: { value: 0 }, uLen: { value: 1 } },
      vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; uniform float uLen;
        void main(){ vT = position.y/uLen + 0.5; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying float vT; varying vec3 vN; varying vec3 vV;
        void main(){ float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
          float dust = 0.85 + 0.15*sin(vT*60.0 - uTime*2.0)*sin(vT*23.0 + uTime*1.3);
          float a = pow(1.0 - vT, 0.9)*0.075*core*dust + 0.012*(1.0-vT);
          gl_FragColor = vec4(uColor*a*1.6, 1.0); }`,
    });
  }
  function floorMaterial(T, color) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uColor: { value: new T.Color(color) }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
        float ring(float r, float at, float w){ return smoothstep(w, 0.0, abs(r-at)); }
        void main(){ vec2 p = vUv*2.0-1.0; float r = length(p); if (r > 1.0) discard; float a = atan(p.y,p.x);
          float g = ring(r,0.98,0.012) + ring(r,0.78,0.006)*0.7 + ring(r,0.5,0.005)*0.5 + ring(r,0.3,0.004)*0.4;
          float ticks = step(0.9, r)*step(r,0.94)*step(0.9, fract((a+uTime*0.15)*48.0/6.2832))*0.5;
          float arc = ring(r,0.88,0.01)*step(0.5, fract((a-uTime*0.3)/6.2832*3.0));
          float grid = (smoothstep(0.03,0.0,abs(fract(p.x*8.0)-0.5)-0.47) + smoothstep(0.03,0.0,abs(fract(p.y*8.0)-0.5)-0.47))*0.12*(1.0-r);
          float pool = exp(-r*r*7.0)*0.06;
          gl_FragColor = vec4(uColor*(g + ticks + arc + grid + pool)*0.32, 1.0); }`,
    });
  }
  function sparkleMaterial(T, color) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uColor: { value: new T.Color(color) }, uTime: { value: 0 }, uSize: { value: 1.6 } },
      vertexShader: `attribute float aPhase; uniform float uTime; uniform float uSize; varying float vA;
        void main(){ vA = 0.35 + 0.65*pow(0.5+0.5*sin(uTime*2.2 + aPhase*6.2832), 6.0); vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = uSize*(1.0+vA*1.6); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ vec2 d = gl_PointCoord-0.5; float a = smoothstep(0.5,0.0,length(d)); gl_FragColor = vec4((uColor*0.7+vec3(0.3))*a*vA*0.55, 1.0); }',
    });
  }
  function envMap(T, renderer) { // a soft studio for true-colour metal and paint
    if (renderer.__holoEnv) return renderer.__holoEnv;
    const env = new T.Scene();
    env.add(new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: 0x1a1f28, side: T.BackSide })));
    [[0, 9, 0, 6, 0.2, 14, 1.6], [9, 2.5, 3, 0.2, 2.5, 9, 1.2], [-9, 3, -3, 0.2, 2, 10, 0.8], [0, 1, -9, 14, 1.5, 0.2, 0.5]].forEach(([x, y, z, sx, sy, sz, k]) => {
      const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshBasicMaterial({ color: new T.Color(k, k, k) })); m.position.set(x, y, z); env.add(m);
    });
    const pm = new T.PMREMGenerator(renderer);
    renderer.__holoEnv = pm.fromScene(env, 0.04).texture;
    pm.dispose();
    return renderer.__holoEnv;
  }

  reg('holo3d', {
    menu: { label: 'Holo 3D Viewer', sub: 'Realistic holograms: a human body, armour, a bat signal, a sports car, anything an agent describes, or your .glb / .gltf / .stl / .obj' },
    defaults: (x) => Object.assign({ title: 'Holo 3D', model: 'human', spec: null, color: 'auto', spin: true, labels: true, trueColor: false, explode: 0, openAir: true, modelName: '', modelUrl: '' }, x || {}),
    body: (obj) => {
      const key = obj.modelName ? '__model' : modelKey(obj);
      const idJs = js(obj.id);
      const openAir = obj.openAir !== false;
      const pill = `
      <div class="h3-float-grip" data-drag="${esc(obj.id)}" title="Drag to move · Inspect in Left Holo Panel">
        <span class="h3-fg-dot"></span>
        <span class="h3-fg-name">${esc((obj.title || MODELS[key] || 'HOLO 3D').slice(0, 26))}</span>
        <button type="button" class="h3-fg-btn" onclick="event.stopPropagation();AssimilisHoloObjects.inspectObject('${idJs}',true)">Inspect</button>
        <button type="button" class="h3-fg-btn" title="Toggle toolbar &amp; card frame" onclick="event.stopPropagation();AssimilisHoloObjects.act('${idJs}','openAir',${openAir ? 'false' : 'true'})">${openAir ? 'Frame' : 'Open-Air'}</button>
        <button type="button" class="h3-fg-btn h3-fg-del" title="Remove hologram from canvas" aria-label="Remove hologram" onclick="event.stopPropagation();AssimilisWorld.deleteObject('${idJs}')">×</button>
      </div>`;
      return `
      ${pill}
      <div class="h3-bar">
        <select class="h3-model" title="Hologram" onchange="AssimilisHoloObjects.act('${idJs}','model',this.value)">
          ${Object.entries(MODELS).map(([k, l]) => `<option value="${k}" ${key === k ? 'selected' : ''}>${l}</option>`).join('')}
          ${obj.spec ? `<option value="spec" selected>${esc((obj.spec && obj.spec.title) || 'Agent hologram')}</option>` : ''}
          ${obj.modelName ? `<option value="__model" selected>${esc(obj.modelName)}</option>` : ''}
        </select>
        <select title="Colour" onchange="AssimilisHoloObjects.act('${idJs}','color',this.value)"><option value="auto">auto colour</option>${Object.keys(HOLO_COLORS).map((c) => `<option ${obj.color === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <label class="h3-chk"><input type="checkbox" ${obj.spin ? 'checked' : ''} onchange="AssimilisHoloObjects.act('${idJs}','spin',this.checked)">spin</label>
        <label class="h3-chk"><input type="checkbox" ${obj.labels !== false ? 'checked' : ''} onchange="AssimilisHoloObjects.act('${idJs}','labels',this.checked)">labels</label>
        <label class="h3-chk"><input type="checkbox" ${obj.trueColor ? 'checked' : ''} onchange="AssimilisHoloObjects.act('${idJs}','trueColor',this.checked)">true colours</label>
        <label class="h3-file">Load model<input type="file" accept=".glb,.gltf,.stl,.obj" hidden onchange="AssimilisHoloObjects.act('${idJs}','file',this.files[0])"></label>
      </div>
      <div class="h3-stage"><svg class="h3-labels"></svg><div class="h3-hud"><span class="h3-title"></span><span class="h3-ref"></span><span class="h3-read"></span></div><div class="h3-msg">Building hologram…</div></div>
      <div class="h3-bar"><input class="h3-url" placeholder="…or a model URL (.glb .gltf .stl .obj)" value="${esc(obj.modelUrl)}" onkeydown="if(event.key==='Enter')AssimilisHoloObjects.act('${idJs}','url',this.value)">
        <span class="h3-views">${['front', 'side', 'rear', 'top', '3/4'].map((v) => `<button onclick="AssimilisHoloObjects.act('${idJs}','view','${v}')">${v}</button>`).join('')}</span>
        <label class="h3-rng">explode <input type="range" min="0" max="1" step="0.02" value="${Number(obj.explode) || 0}" oninput="AssimilisHoloObjects.act('${idJs}','explode',this.value)"></label></div>`;
    },
    mount(obj, rt) {
      const hostEl = objEl(obj.id);
      if (hostEl) hostEl.classList.toggle('holo-open-air', obj.openAir !== false);
      const stage = q(obj.id, '.h3-stage'), msg = q(obj.id, '.h3-msg');
      if (!stage) return;
      Promise.all([loadThree(), loadModels()]).then(([T, M]) => {
        if (!rt.alive) return;
        rt.T = T; rt.M = M;
        const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.domElement.classList.add('h3-gl');
        stage.insertBefore(renderer.domElement, stage.firstChild);
        const scene = new T.Scene();
        scene.background = new T.Color(GRAPHITE() ? 0x16181d : 0x01050b);
        const camera = new T.PerspectiveCamera(38, 1, 0.01, 200);
        const controls = new T.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true; controls.minDistance = 0.4; controls.maxDistance = 30;
        renderer.domElement.addEventListener('pointerdown', (e) => e.stopPropagation());
        renderer.domElement.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
        const composer = new T.EffectComposer(renderer);
        composer.addPass(new T.RenderPass(scene, camera));
        const bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.6, 0.45, 0.22);
        composer.addPass(bloom);
        composer.addPass(new T.OutputPass());
        Object.assign(rt, { renderer, scene, camera, controls, composer, bloom, root: null, parts: [] });
        rt.rebuild = () => rebuild3d(obj, rt);
        rt.rebuild();
        // Click a part to name it (the body is interactive, not a picture).
        let down = null;
        renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
        renderer.domElement.addEventListener('pointerup', (e) => {
          if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || !rt.surface) return;
          const r = renderer.domElement.getBoundingClientRect();
          const ray = new T.Raycaster();
          ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
          const hit = ray.intersectObject(rt.surface, false)[0];
          if (!hit || !hit.face) { rt.picked = null; return; }
          const u = rt.surface.userData, part = u.solid ? u.solid[u.owner[hit.face.a]] : null;
          rt.picked = { text: ((part && (part.label || part.group)) || 'surface').toUpperCase(), at: rt.surface.worldToLocal(hit.point.clone()).toArray() };
        });
        const resize = () => {
          const w = stage.clientWidth || 300, h = stage.clientHeight || 200;
          renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
        };
        resize();
        const ro = observeSize(obj.id, stage, resize);
        let raf = 0, frames = 0, fpsT = performance.now(), fps = 60;
        const t0 = performance.now();
        const tick = (t) => {
          if (!rt.alive) return;
          raf = requestAnimationFrame(tick);
          if (idle(obj.id)) return;
          const time = (t - t0) / 1000, still = REDUCED();
          if (rt.root) {
            if (obj.spin && !still) rt.root.rotation.y += 0.0035;
            if (rt.sway && !still) rt.root.rotation.y = Math.sin(time * 0.35) * 0.35;
          }
          (rt.glow || []).forEach((g) => { if (g.userData.billboard) { g.quaternion.copy(camera.quaternion); if (g.parent) g.quaternion.premultiply(g.parent.getWorldQuaternion(new T.Quaternion()).invert()); } });
          if (rt.u) {
            const span = rt.u.maxY - rt.u.minY;
            const scan = rt.spec && rt.spec.animate && rt.spec.animate.scan === false ? -99 : rt.u.minY - 0.1 + ((time * 0.22) % 1) * (span + 0.2);
            rt.u.mats.forEach((m) => { if (m.uniforms) { if (m.uniforms.uTime) m.uniforms.uTime.value = time; if (m.uniforms.uScan) m.uniforms.uScan.value = still ? -99 : scan; } });
            const beat = still ? 1 : 0.75 + 0.25 * Math.pow(Math.max(0, Math.sin(time * 7.5)), 8) + 0.15 * Math.sin(time * 2);
            rt.glow.forEach((g) => { if (g.userData.pulse) g.scale.setScalar(beat); });
          }
          controls.update();
          if (rt.useBloom) composer.render(); else renderer.render(scene, camera);
          drawLabels(obj, rt, stage);
          frames++;
          if (t - fpsT > 1000) { fps = Math.round((frames * 1000) / (t - fpsT)); frames = 0; fpsT = t; const rd = q(obj.id, '.h3-read'); if (rd) rd.textContent = `${rt.polys || 0} POLYS · ${fps} FPS`; }
        };
        raf = requestAnimationFrame(tick);
        rt.dispose = () => { cancelAnimationFrame(raf); ro && ro.disconnect(); controls.dispose(); composer.dispose && composer.dispose(); renderer.dispose(); renderer.domElement.remove(); };
      }).catch((e) => { if (msg) msg.textContent = '3D could not start: ' + (e.message || e); });
    },
    text: (obj) => `Holo 3D: ${obj.modelName || (obj.spec && obj.spec.title) || MODELS[modelKey(obj)]}${obj.explode ? `, exploded ${Math.round(obj.explode * 100)}%` : ''}`,
    actions: {
      model: (obj, rt, v) => {
        if (v === '__model' || v === 'spec') return;
        obj.model = MODELS[v] ? v : 'human'; obj.spec = null; obj.modelName = ''; obj.modelUrl = ''; save();
        W() && W().refreshObjectBody ? W().refreshObjectBody(obj.id) : rt.rebuild && rt.rebuild();
      },
      spec: (obj, rt, v) => { // an agent's hologram: { title, palette, model?, parts, labels, animate }
        const s = typeof v === 'string' ? JSON.parse(v) : v;
        if (!s || typeof s !== 'object') throw new Error('A hologram spec is an object');
        obj.spec = s; obj.modelName = ''; obj.modelUrl = ''; if (s.title) obj.title = String(s.title).slice(0, 80); save();
        W() && W().refreshObjectBody ? W().refreshObjectBody(obj.id) : rt.rebuild && rt.rebuild();
      },
      color: (obj, rt, v) => { obj.color = v; save(); rt.rebuild && rt.rebuild(); },
      view: (obj, rt, v) => { // line the model up with a reference photo
        if (!rt.camera || !rt.root) return;
        const T = rt.T, box = new T.Box3().setFromObject(rt.root), c = box.getCenter(new T.Vector3()), r = box.getSize(new T.Vector3()).length() * 0.5 / Math.tan((rt.camera.fov * Math.PI) / 360);
        const dir = { front: [0, 0.05, 1], side: [1, 0.05, 0], rear: [0, 0.12, -1], top: [0.001, 1, 0.001], '3/4': [0.62, 0.25, 0.75] }[v] || [0.62, 0.25, 0.75];
        obj.spin = false; rt.root.rotation.y = 0; save();
        rt.camera.position.copy(c).add(new T.Vector3(...dir).normalize().multiplyScalar(r)); rt.controls.target.copy(c); rt.controls.update();
      },
      spin: (obj, rt, v) => { obj.spin = !!v; save(); renderLeftPanel(); },
      labels: (obj, rt, v) => { obj.labels = !!v; save(); renderLeftPanel(); },
      trueColor: (obj, rt, v) => { obj.trueColor = !!v; save(); rt.rebuild && rt.rebuild(); renderLeftPanel(); },
      explode: (obj, rt, v) => { obj.explode = Number(v) || 0; applyExplode(obj, rt); },
      openAir: (obj, rt, v) => {
        obj.openAir = !!v;
        const el = objEl(obj.id);
        if (el) el.classList.toggle('holo-open-air', obj.openAir);
        save();
        renderLeftPanel();
      },
      url: async (obj, rt, v) => { obj.modelUrl = String(v || '').trim(); obj.modelName = obj.modelUrl.split('/').pop().split('?')[0]; obj.spec = null; save(); rt.rebuild && rt.rebuild(); renderLeftPanel(); },
      file: async (obj, rt, file) => {
        if (!file) return;
        if (file.size > 80 * 1024 * 1024) { toast('That model is over 80 MB.'); return; }
        await assetPut('model:' + obj.id, { name: file.name, buf: await file.arrayBuffer() });
        obj.modelName = file.name; obj.modelUrl = ''; obj.spec = null; save();
        W() && W().refreshObjectBody && W().refreshObjectBody(obj.id);
        renderLeftPanel();
      },
    },
  });
  async function modelSource(obj) {
    if (obj.modelUrl) {
      const res = await fetch(obj.modelUrl);
      if (!res.ok) throw new Error('Model URL answered ' + res.status);
      return { name: obj.modelUrl.split('?')[0], buf: await res.arrayBuffer() };
    }
    if (obj.modelName) return assetGet('model:' + obj.id);
    return null;
  }
  function holoMats(T, renderer, color, trueColor, graphite, finish) {
    const glowColor = new T.Color(color).lerp(new T.Color(0xffffff), 0.35);
    const glowMat = new T.MeshBasicMaterial({ color: glowColor.clone().multiplyScalar(1.6), toneMapped: false, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const glowHot = glowMat.clone(); glowHot.color = glowColor.clone().multiplyScalar(3);
    let surface;
    if (graphite) surface = new T.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.3, roughness: 0.55, vertexColors: false });
    else if (trueColor) {
      surface = new T.MeshPhysicalMaterial({ vertexColors: true, metalness: finish === 'skin' ? 0 : 0.75, roughness: finish === 'skin' ? 0.55 : 0.28, clearcoat: finish === 'skin' ? 0 : 0.8, clearcoatRoughness: 0.15, envMap: envMap(T, renderer), envMapIntensity: 0.8 });
    } else surface = holoSurfaceMaterial(T, color);
    const line = new T.LineBasicMaterial({ color: graphite ? 0x4f8cff : glowColor, transparent: true, opacity: trueColor || graphite ? 0.22 : 0.38, blending: trueColor ? T.NormalBlending : T.AdditiveBlending, depthWrite: false });
    const red = new T.MeshBasicMaterial({ color: new T.Color(0xff2a2a).multiplyScalar(2.2), toneMapped: false, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    const seam = new T.LineBasicMaterial({ color: graphite ? 0x4f8cff : (trueColor ? 0x111111 : glowColor.clone().multiplyScalar(1.3)), transparent: true, opacity: trueColor ? 0.7 : 0.85, blending: trueColor ? T.NormalBlending : T.AdditiveBlending, depthWrite: false, toneMapped: trueColor });
    return { surface, line, seam, glow: glowMat, glowHot, red, beam: beamMaterial(T, glowColor) };
  }
  async function rebuild3d(obj, rt) {
    const T = rt.T, M = rt.M;
    if (!T || !rt.scene) return;
    const seq = (rt.buildSeq = (rt.buildSeq || 0) + 1);
    const msg = q(obj.id, '.h3-msg');
    if (msg) { msg.hidden = false; msg.textContent = 'Building hologram…'; }
    const graphite = GRAPHITE();
    let root = null, s = null, mesh;
    try {
      const src = await modelSource(obj);
      if (src && src.buf) {
        const name = String(src.name || '').toLowerCase();
        if (name.endsWith('.stl')) root = new T.Mesh(new T.STLLoader().parse(src.buf));
        else if (name.endsWith('.obj')) root = new T.OBJLoader().parse(new TextDecoder().decode(src.buf));
        else root = await new Promise((res, rej) => new T.GLTFLoader().parse(src.buf, '', (g) => res(g.scene), rej));
      }
    } catch (e) { toast('Model: ' + (e.message || e)); }
    if (!root) {
      try { s = M.resolve(obj.spec || modelKey(obj)); } catch (e) { toast('Hologram spec: ' + (e.message || e)); s = M.resolve('human'); }
      if (!s || !Array.isArray(s.parts) || !s.parts.length) s = M.resolve('human');
      mesh = await meshInWorker(M, s);
    }
    if (seq !== rt.buildSeq || !rt.alive) return;
    const color = holoColor(obj, s);
    const mats = holoMats(T, rt.renderer, color, !!obj.trueColor, graphite, s && s.finish);
    // tear down the old hologram
    if (rt.root) { rt.scene.remove(rt.root); rt.root.traverse((m) => { m.geometry && m.geometry.dispose(); }); }
    (rt.extras || []).forEach((m) => { rt.scene.remove(m); m.geometry && m.geometry.dispose(); });
    rt.extras = [];
    const holo = !obj.trueColor && !graphite;
    let built = null;
    const wrapper = new T.Group();
    if (root) {
      root.traverse((m) => { if (m.isMesh && (!obj.trueColor || !m.material)) m.material = mats.surface; });
      const box = new T.Box3().setFromObject(root), size = box.getSize(new T.Vector3()).length() || 1;
      root.position.sub(box.getCenter(new T.Vector3())); root.position.y += (box.max.y - box.min.y) / 2 * (2.2 / size);
      wrapper.scale.setScalar(2.2 / size);
      wrapper.add(root);
      root.traverse((m) => { if (m.isMesh) { if (holo) addDepthPrepass(T, m); if (m.geometry) m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry, 30), mats.line)); } });
    } else {
      try {
        built = M.build(T, s, mats, mesh);
      } catch (e) {
        console.error('[holo3d] build failed', e);
        if (msg) { msg.hidden = false; msg.textContent = 'Hologram build error: ' + (e && e.message || e); }
        return;
      }
      wrapper.add(built.group);
      if (built.surface && holo) addDepthPrepass(T, built.surface);
      built.group.traverse((m) => { if (m.isMesh && m !== built.surface && m.material === mats.surface && holo) addDepthPrepass(T, m); });
      if (built.surface) {
        built.surface.add(new T.LineSegments(new T.EdgesGeometry(built.surface.geometry, 42), mats.line));
        if (holo) wrapper.add(sparkles(T, built.surface, color));
      }
    }
    rt.scene.add(wrapper);
    rt.root = wrapper;
    rt.spec = s;
    rt.surface = built ? built.surface : null;
    rt.glow = built ? built.glow : [];
    rt.labelsList = built ? built.labels : [];
    rt.picked = null;
    rt.sway = !!(s && s.animate && s.animate.sway);
    rt.useBloom = !graphite;
    rt.bloom.strength = obj.trueColor ? 0.22 : 0.6;
    rt.bloom.threshold = obj.trueColor ? 0.85 : 0.22;
    // scene dressing: holo projector floor and lighting for true colour
    const box = new T.Box3().setFromObject(wrapper), size = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3());
    const footR = Math.max(0.6, Math.hypot(size.x, size.z) * 0.55);
    const floorC = new T.Color(color).lerp(new T.Color(0xffffff), 0.1);
    const floor = new T.Mesh(new T.PlaneGeometry(footR * 2, footR * 2), graphite ? new T.MeshBasicMaterial({ color: 0x22262e }) : floorMaterial(T, floorC));
    floor.rotation.x = -Math.PI / 2; floor.position.y = box.min.y - 0.005;
    if (!(s && s.floor === false)) { rt.scene.add(floor); rt.extras.push(floor); }
    if (obj.trueColor || graphite) {
      const hemi = new T.HemisphereLight(0xdfe8ff, 0x1a1410, 0.6), keyL = new T.DirectionalLight(0xffffff, 1.6), rimL = new T.DirectionalLight(new T.Color(color), 1.2);
      keyL.position.set(3, 5, 4); rimL.position.set(-4, 2, -3);
      [hemi, keyL, rimL].forEach((l) => { rt.scene.add(l); rt.extras.push(l); });
    }
    rt.u = { minY: box.min.y, maxY: box.max.y, mats: [mats.surface, ...(built ? built.beams.map((b) => b.material) : []), floor.material, ...wrapper.children.filter((c) => c.isPoints).map((c) => c.material)], glowMat: mats.glow, glowHot: mats.glowHot };
    rt.polys = built && built.surface ? Math.round(built.surface.geometry.index.count / 3).toLocaleString() : '';
    // Reference check: the built size against the reference dimensions the spec declares (the skill's step 5).
    const refEl = q(obj.id, '.h3-ref'), dims = s && s.reference && s.reference.dimensions;
    rt.measured = null;
    if (built && built.surface) {
      const bb = new T.Box3().setFromObject(built.surface), sz = bb.getSize(new T.Vector3());
      rt.measured = { length: +sz.z.toFixed(3), width: +sz.x.toFixed(3), height: +Math.max(bb.max.y, sz.y).toFixed(3) };
    }
    if (refEl) {
      if (dims && rt.measured) {
        const rows = ['length', 'width', 'height'].filter((k) => Number(dims[k]) > 0).map((k) => {
          const want = Number(dims[k]), got = rt.measured[k], ok = Math.abs(got - want) / want <= 0.03;
          return { k, ok, text: `${k[0].toUpperCase()} ${got.toFixed(2)}${ok ? '' : ` ≠ ${want.toFixed(2)}`}` };
        });
        refEl.textContent = 'REF ' + (rows.every((r) => r.ok) ? '✓ ' : '✗ ') + rows.map((r) => r.text).join(' · ');
        refEl.classList.toggle('bad', !rows.every((r) => r.ok));
      } else refEl.textContent = '';
    }
    // camera framing
    const target = s && s.target ? new T.Vector3(...s.target) : center;
    const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;
    const camPos = s && s.camera ? new T.Vector3(...s.camera) : target.clone().add(new T.Vector3(0.62, 0.22, 1).normalize().multiplyScalar(radius * 3.3));
    if (!rt.framed || rt.framedFor !== JSON.stringify([obj.model, obj.modelName, s && s.title])) {
      rt.camera.position.copy(camPos); rt.controls.target.copy(target); rt.controls.update();
      rt.framed = true; rt.framedFor = JSON.stringify([obj.model, obj.modelName, s && s.title]);
    }
    rt.parts = [];
    wrapper.traverse((m) => { if (m.isMesh && m !== rt.surface && m !== floor && !m.userData.prepass) rt.parts.push({ m, base: m.position.clone(), dir: m.position.clone().sub(center).setY(0).normalize() }); });
    applyExplode(obj, rt);
    const title = q(obj.id, '.h3-title');
    if (title) title.textContent = ('HOLO · ' + ((s && s.title) || obj.modelName || 'model')).toUpperCase();
    if (msg) msg.hidden = true;
    renderLeftPanel();
  }
  function addDepthPrepass(T, mesh) { // the surface hides what is behind it, so a hologram reads as one solid shape
    const pre = new T.Mesh(mesh.geometry, new T.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    pre.renderOrder = -1; pre.userData.prepass = true;
    mesh.add(pre);
    mesh.renderOrder = 1;
  }
  function sparkles(T, surface, color) {
    const sampler = new T.MeshSurfaceSampler(surface).build();
    const n = 1500, pos = new Float32Array(n * 3), phase = new Float32Array(n), p = new T.Vector3();
    for (let i = 0; i < n; i++) { sampler.sample(p); pos.set([p.x, p.y, p.z], i * 3); phase[i] = Math.random(); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new T.BufferAttribute(phase, 1));
    const pts = new T.Points(g, sparkleMaterial(T, color));
    pts.renderOrder = 2;
    return pts;
  }
  // Callouts: a dot on the part, a leader line with an elbow, and the label in a column at the side.
  function drawLabels(obj, rt, stage) {
    const svg = stage.querySelector('.h3-labels');
    if (!svg) return;
    const list = obj.labels === false ? [] : (rt.labelsList || []).concat(rt.picked ? [rt.picked] : []);
    if (!list.length || !rt.surface) { if (svg.childNodes.length) svg.innerHTML = ''; return; }
    const T = rt.T, w = stage.clientWidth, h = stage.clientHeight, v = new T.Vector3();
    const pts = list.map((l, i) => {
      v.set(...l.at); rt.surface.parent.localToWorld(v); v.project(rt.camera);
      return { i, text: String(l.text || '').slice(0, 40), x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, ok: v.z < 1, picked: l === rt.picked };
    }).filter((p) => p.ok);
    const sides = { L: pts.filter((p) => p.x < w / 2).sort((a, b) => a.y - b.y), R: pts.filter((p) => p.x >= w / 2).sort((a, b) => a.y - b.y) };
    let out = '';
    for (const [side, arr] of Object.entries(sides)) {
      let last = -99;
      arr.forEach((p) => {
        const ty = Math.max(p.y, last + 22, 16); last = ty;
        const tx = side === 'L' ? 14 : w - 14, ex = side === 'L' ? Math.max(tx + 90, p.x - 40) : Math.min(tx - 90, p.x + 40);
        out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" class="h3-dot${p.picked ? ' pk' : ''}"/>`
          + `<polyline points="${p.x.toFixed(1)},${p.y.toFixed(1)} ${ex.toFixed(1)},${ty.toFixed(1)} ${(side === 'L' ? tx + 4 : tx - 4).toFixed(1)},${ty.toFixed(1)}" class="h3-lead"/>`
          + `<text x="${tx}" y="${(ty - 5).toFixed(1)}" text-anchor="${side === 'L' ? 'start' : 'end'}" class="h3-lbl${p.picked ? ' pk' : ''}">${esc(p.text)}</text>`;
      });
    }
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = out;
  }
  function applyExplode(obj, rt) {
    if (!rt.parts) return;
    const k = Number(obj.explode) || 0;
    for (const p of rt.parts) p.m.position.copy(p.base).addScaledVector(p.dir, k * 0.8);
  }

  // ═════════════════════════════════════════════════════════════════════════════
  // Sound Lab
  // ═════════════════════════════════════════════════════════════════════════════
  const FX = {
    whoosh: 'Whoosh', ping: 'Holo ping', powerup: 'Power-up', alarm: 'Alarm', glitch: 'Glitch', heartbeat: 'Heartbeat', hum: 'Reactor hum',
  };
  const MOODS = { calm: [0, 4, 7, 11], tense: [0, 3, 6, 10], epic: [0, 7, 12, 16], dream: [0, 5, 9, 14] };
  async function renderFx(kind, seconds) {
    const sr = 44100, dur = Math.max(0.3, Math.min(Number(seconds) || 1.5, 20));
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
    const out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination);
    const noise = () => { const b = ctx.createBuffer(1, sr * dur, sr); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(); s.buffer = b; return s; };
    const env = (g, a, peak, r) => { g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(peak, a); g.gain.exponentialRampToValueAtTime(0.0008, Math.max(a + 0.01, r)); };
    if (kind === 'whoosh') {
      const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(200, 0); f.frequency.exponentialRampToValueAtTime(3500, dur * 0.6); f.frequency.exponentialRampToValueAtTime(400, dur);
      env(g, dur * 0.45, 1, dur); n.connect(f).connect(g).connect(out); n.start();
    } else if (kind === 'ping' || kind === 'powerup' || kind === 'alarm') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = kind === 'alarm' ? 'square' : 'sine';
      if (kind === 'ping') { o.frequency.setValueAtTime(1320, 0); o.frequency.exponentialRampToValueAtTime(880, dur); env(g, 0.01, 0.6, dur); }
      if (kind === 'powerup') { o.frequency.setValueAtTime(110, 0); o.frequency.exponentialRampToValueAtTime(1760, dur * 0.9); env(g, dur * 0.8, 0.5, dur); }
      if (kind === 'alarm') { for (let t = 0; t < dur; t += 0.5) { o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(660, t + 0.25); } g.gain.value = 0.25; }
      o.connect(g).connect(out); o.start();
    } else if (kind === 'glitch') {
      for (let t = 0; t < dur; t += 0.06) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 80 + Math.random() * 2000;
        g.gain.setValueAtTime(Math.random() < 0.6 ? 0.25 : 0, t); g.gain.setValueAtTime(0, t + 0.05); o.connect(g).connect(out); o.start(t); o.stop(t + 0.06);
      }
    } else if (kind === 'heartbeat') {
      for (let t = 0.05; t < dur; t += 0.85) for (const off of [0, 0.22]) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(70, t + off); o.frequency.exponentialRampToValueAtTime(40, t + off + 0.18);
        g.gain.setValueAtTime(0.9, t + off); g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.2); o.connect(g).connect(out); o.start(t + off); o.stop(t + off + 0.22);
      }
    } else {
      [55, 110, 165].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; o.type = i ? 'sine' : 'triangle'; g.gain.value = 0.18 / (i + 1); o.connect(g).connect(out); o.start(); });
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 0.5; lg.gain.value = 0.15; l.connect(lg).connect(out.gain); l.start();
    }
    return wavBlob(await ctx.startRendering());
  }
  async function renderMusic(mood, seconds, bpm) {
    const sr = 44100, dur = Math.max(4, Math.min(Number(seconds) || 20, 90)), beat = 60 / (Number(bpm) || 72);
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
    const master = ctx.createGain(); master.gain.value = 0.5;
    const verb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, sr * 2.5, sr);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    verb.buffer = ir; master.connect(ctx.destination); master.connect(verb).connect(ctx.destination);
    const chord = MOODS[mood] || MOODS.calm, roots = [0, 5, 7, 3];
    const hz = (n) => 220 * Math.pow(2, n / 12);
    for (let bar = 0, t = 0; t < dur; bar++, t += beat * 4) {
      const root = roots[bar % roots.length];
      chord.forEach((iv, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = k ? 'sine' : 'triangle'; o.frequency.value = hz(root + iv - (k ? 0 : 12));
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + beat); g.gain.linearRampToValueAtTime(0, t + beat * 4.2);
        o.connect(g).connect(master); o.start(t); o.stop(Math.min(dur, t + beat * 4.3));
      });
      for (let s = 0; s < 8; s++) {
        const tt = t + s * beat / 2; if (tt >= dur) break;
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz(root + chord[(s * 3) % chord.length] + 12);
        g.gain.setValueAtTime(0.05, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + beat * 0.45); o.connect(g).connect(master); o.start(tt); o.stop(tt + beat * 0.5);
      }
    }
    return wavBlob(await ctx.startRendering());
  }
  function wavBlob(buf) {
    const ch = buf.numberOfChannels, len = buf.length * ch * 2 + 44, ab = new ArrayBuffer(len), v = new DataView(ab);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, len - 8, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, len - 44, true);
    let o = 44; const chans = [...Array(ch)].map((_, i) => buf.getChannelData(i));
    for (let i = 0; i < buf.length; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, chans[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Blob([ab], { type: 'audio/wav' });
  }
  reg('soundlab', {
    menu: { label: 'Sound Lab', sub: 'Speech in JARVIS / Ultron / Roamie, sound effects, ambient music; plays where it sits' },
    defaults: () => ({ title: 'Sound Lab', mode: 'speak', text: 'All systems online.', voice: 'jarvis', fx: 'whoosh', seconds: 2, mood: 'calm', bpm: 72, lastLabel: '' }),
    body: (obj) => `
      <div class="sl-tabs">${['speak', 'effects', 'describe', 'music'].map((m) => `<button class="${obj.mode === m ? 'on' : ''}" onclick="AssimilisHoloObjects.act('${js(obj.id)}','mode','${m}')">${m}</button>`).join('')}</div>
      <div class="sl-form">
        ${obj.mode === 'speak' ? `<textarea class="sl-text" rows="3" onchange="AssimilisHoloObjects.act('${js(obj.id)}','text',this.value)">${esc(obj.text)}</textarea>
          <select onchange="AssimilisHoloObjects.act('${js(obj.id)}','voice',this.value)">${[['jarvis', 'JARVIS'], ['ultron', 'Ultron'], ['roamie', 'Roamie']].map(([k, l]) => `<option value="${k}" ${obj.voice === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
        ${obj.mode === 'effects' ? `<select onchange="AssimilisHoloObjects.act('${js(obj.id)}','fx',this.value)">${Object.entries(FX).map(([k, l]) => `<option value="${k}" ${obj.fx === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <label>seconds <input type="number" min="0.3" max="20" step="0.1" value="${Number(obj.seconds) || 2}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','seconds',this.value)"></label>` : ''}
        ${obj.mode === 'describe' ? `<textarea class="sl-text" rows="3" placeholder="e.g. heavy metal door slams shut in a hangar" onchange="AssimilisHoloObjects.act('${js(obj.id)}','text',this.value)">${esc(obj.text)}</textarea>
          <label>seconds <input type="number" min="0.5" max="22" step="0.5" value="${Number(obj.seconds) || 2}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','seconds',this.value)"></label>
          <div class="sl-note">Uses ElevenLabs sound effects (your key in Voice Studio).</div>` : ''}
        ${obj.mode === 'music' ? `<select onchange="AssimilisHoloObjects.act('${js(obj.id)}','mood',this.value)">${Object.keys(MOODS).map((k) => `<option ${obj.mood === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
          <label>bpm <input type="number" min="40" max="160" value="${Number(obj.bpm) || 72}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','bpm',this.value)"></label>
          <label>seconds <input type="number" min="4" max="90" value="${Number(obj.seconds) || 20}" onchange="AssimilisHoloObjects.act('${js(obj.id)}','seconds',this.value)"></label>
          <div class="sl-note">Built-in ambient generator (made on this device, not an AI model).</div>` : ''}
        <button class="sl-go" onclick="AssimilisHoloObjects.act('${js(obj.id)}','make')">Generate</button>
      </div>
      <canvas class="sl-viz"></canvas>
      <div class="sl-player"><audio class="sl-audio" controls data-holo-key="sl"></audio><a class="sl-dl" hidden download>Download</a></div>
      <div class="sl-status">${esc(obj.lastLabel || '')}</div>`,
    mount(obj, rt) {
      const audio = q(obj.id, '.sl-audio'), viz = q(obj.id, '.sl-viz');
      if (!audio) return;
      audio.addEventListener('play', () => {
        Spatial.attach(obj.id, audio);
        if (Spatial.ctx && !rt.analyser && audio.__holoSpatial) {
          // tap the spatial chain for the visualiser
          const an = Spatial.ctx.createAnalyser(); an.fftSize = 128; rt.analyser = an;
          for (const n of Spatial.nodes.values()) if (n.id === obj.id) n.gain.connect(an);
        }
        const loop = () => {
          if (!rt.alive || audio.paused) return;
          requestAnimationFrame(loop);
          if (idle(obj.id) || !viz) return;
          const { ctx, w, h } = fitCanvas(viz), P = palette();
          ctx.clearRect(0, 0, w, h);
          const bins = new Uint8Array(64);
          if (rt.analyser) rt.analyser.getByteFrequencyData(bins); else for (let i = 0; i < 64; i++) bins[i] = 120 + Math.sin(performance.now() / 120 + i) * 80;
          const bw = w / 64;
          ctx.fillStyle = P.c1;
          for (let i = 0; i < 64; i++) { const bh = (bins[i] / 255) * h; ctx.fillRect(i * bw + 1, h - bh, bw - 2, bh); }
        };
        loop();
      });
      rt.setAudio = (blob, label) => {
        if (rt.url) URL.revokeObjectURL(rt.url);
        rt.url = URL.createObjectURL(blob);
        audio.src = rt.url;
        const dl = q(obj.id, '.sl-dl');
        if (dl) { dl.href = rt.url; dl.hidden = false; dl.download = (label || 'sound').replace(/[^\w.-]+/g, '-') + (blob.type.includes('wav') ? '.wav' : '.mp3'); }
        obj.lastLabel = label; save();
        const st = q(obj.id, '.sl-status'); if (st) st.textContent = label;
        audio.play().catch(() => {});
      };
      rt.dispose = () => { if (rt.url) URL.revokeObjectURL(rt.url); };
    },
    text: (obj) => `Sound Lab (${obj.mode}): ${obj.lastLabel || obj.text || ''}`,
    actions: {
      mode: (obj, rt, v) => { obj.mode = v; save(); W() && W().refreshObjectBody && W().refreshObjectBody(obj.id); },
      text: (obj, rt, v) => { obj.text = String(v || ''); save(); },
      voice: (obj, rt, v) => { obj.voice = v; save(); },
      fx: (obj, rt, v) => { obj.fx = v; save(); },
      seconds: (obj, rt, v) => { obj.seconds = Number(v) || 2; save(); },
      mood: (obj, rt, v) => { obj.mood = v; save(); },
      bpm: (obj, rt, v) => { obj.bpm = Number(v) || 72; save(); },
      make: async (obj, rt) => {
        const st = q(obj.id, '.sl-status');
        if (st) st.textContent = 'Generating…';
        try {
          if (obj.mode === 'speak') {
            const r = await post('/api/world/voice', { op: 'speak', text: String(obj.text || '').slice(0, 1200), persona: obj.voice });
            rt.setAudio(b64ToBlob(r.audio_b64, r.mime || 'audio/mpeg'), `${obj.voice.toUpperCase()}: ${String(obj.text).slice(0, 60)}`);
          } else if (obj.mode === 'effects') {
            rt.setAudio(await renderFx(obj.fx, obj.seconds), FX[obj.fx] || obj.fx);
          } else if (obj.mode === 'describe') {
            const r = await post('/api/holo/data', { op: 'sfx', text: obj.text, seconds: obj.seconds });
            rt.setAudio(b64ToBlob(r.audio_b64, r.mime || 'audio/mpeg'), String(obj.text).slice(0, 60));
          } else {
            rt.setAudio(await renderMusic(obj.mood, obj.seconds, obj.bpm), `Ambient ${obj.mood} ${obj.bpm} bpm`);
          }
        } catch (e) {
          if (st) st.textContent = e.message || String(e);
        }
      },
    },
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // Live Stream
  // ═════════════════════════════════════════════════════════════════════════════
  let hlsPromise = null;
  const loadHls = () => hlsPromise || (hlsPromise = new Promise((res, rej) => {
    if (window.Hls) return res(window.Hls);
    const s = document.createElement('script'); s.src = staticUrl('vendor/hls-1.7.4/hls.light.min.js');
    s.onload = () => res(window.Hls); s.onerror = () => rej(new Error('hls.js did not load')); document.head.appendChild(s);
  }));
  function youtubeId(u) {
    const m = String(u || '').match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
    return m ? m[1] : '';
  }
  reg('stream', {
    menu: { label: 'Live Stream', sub: 'Screen share, camera, a video or HLS (.m3u8) stream, or YouTube; picture-in-picture and record' },
    defaults: () => ({ title: 'Live Stream', source: 'url', url: '' }),
    body: (obj) => `
      <div class="ls-bar">
        <button onclick="AssimilisHoloObjects.act('${js(obj.id)}','screen')">Share screen</button>
        <button onclick="AssimilisHoloObjects.act('${js(obj.id)}','camera')">Camera</button>
        <input class="ls-url" placeholder="Video, .m3u8 or YouTube URL" value="${esc(obj.url)}" onkeydown="if(event.key==='Enter')AssimilisHoloObjects.act('${js(obj.id)}','url',this.value)">
        <button title="Picture-in-picture" onclick="AssimilisHoloObjects.act('${js(obj.id)}','pip')">⧉</button>
        <button class="ls-rec" title="Record" onclick="AssimilisHoloObjects.act('${js(obj.id)}','record')">● Rec</button>
      </div>
      <div class="ls-stage"><video class="ls-video" playsinline controls data-holo-key="ls"></video><iframe class="ls-yt" hidden allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
        <div class="ls-msg">${obj.source === 'screen' || obj.source === 'camera' ? 'Click Share screen or Camera to start again.' : (obj.url ? '' : 'Pick a source above.')}</div></div>`,
    mount(obj, rt) {
      rt.video = q(obj.id, '.ls-video'); rt.yt = q(obj.id, '.ls-yt'); rt.msg = q(obj.id, '.ls-msg');
      if (obj.source === 'url' && obj.url) playUrl(obj, rt, obj.url);
      rt.dispose = () => stopStream(rt);
    },
    text: (obj) => `Live Stream: ${obj.source === 'url' ? obj.url : obj.source}`,
    actions: {
      screen: async (obj, rt) => {
        try {
          stopStream(rt);
          const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
          setStream(obj, rt, s, 'screen');
        } catch (e) { toast('Screen share: ' + (e.message || e)); }
      },
      camera: async (obj, rt) => {
        try {
          stopStream(rt);
          const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          setStream(obj, rt, s, 'camera');
        } catch (e) { toast('Camera: ' + (e.message || e)); }
      },
      url: (obj, rt, v) => { obj.url = String(v || '').trim(); obj.source = 'url'; save(); playUrl(obj, rt, obj.url); },
      pip: async (obj, rt) => {
        try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await rt.video.requestPictureInPicture(); } catch (e) { toast('Picture-in-picture: ' + (e.message || e)); }
      },
      record: (obj, rt) => {
        const btn = q(obj.id, '.ls-rec');
        if (rt.rec && rt.rec.state === 'recording') { rt.rec.stop(); return; }
        const stream = rt.stream || (rt.video && rt.video.captureStream ? rt.video.captureStream() : null);
        if (!stream || typeof MediaRecorder === 'undefined') { toast('Nothing to record (YouTube cannot be recorded).'); return; }
        const chunks = [];
        rt.rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
        rt.rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rt.rec.onstop = () => {
          if (btn) btn.classList.remove('on');
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
          a.download = `assimilis-stream-${Date.now()}.webm`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        };
        rt.rec.start(1000);
        if (btn) btn.classList.add('on');
      },
    },
  });
  function stopStream(rt) {
    if (rt.rec && rt.rec.state === 'recording') rt.rec.stop();
    if (rt.stream) rt.stream.getTracks().forEach((t) => t.stop());
    rt.stream = null;
    if (rt.hls) { rt.hls.destroy(); rt.hls = null; }
    if (rt.video) { rt.video.srcObject = null; rt.video.removeAttribute('src'); }
    if (rt.yt) { rt.yt.hidden = true; rt.yt.src = 'about:blank'; }
  }
  function setStream(obj, rt, stream, kind) {
    rt.stream = stream; obj.source = kind; save();
    rt.video.hidden = false; rt.video.srcObject = stream; rt.video.play().catch(() => {});
    if (rt.msg) rt.msg.textContent = '';
    stream.getVideoTracks().forEach((t) => t.addEventListener('ended', () => { if (rt.msg) rt.msg.textContent = 'The share ended.'; }));
    if (stream.getAudioTracks().length) Spatial.attach(obj.id, rt.video);
  }
  async function playUrl(obj, rt, url) {
    stopStream(rt);
    if (!url) return;
    const yt = youtubeId(url);
    if (yt) { rt.video.hidden = true; rt.yt.hidden = false; rt.yt.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?autoplay=1`; if (rt.msg) rt.msg.textContent = ''; return; }
    rt.video.hidden = false; rt.yt.hidden = true;
    try {
      if (/\.m3u8(\?|$)/i.test(url) && !rt.video.canPlayType('application/vnd.apple.mpegurl')) {
        const Hls = await loadHls();
        if (!Hls || !Hls.isSupported()) throw new Error('HLS is not supported in this browser');
        rt.hls = new Hls({ lowLatencyMode: true });
        rt.hls.loadSource(url); rt.hls.attachMedia(rt.video);
      } else {
        rt.video.src = url;
      }
      rt.video.addEventListener('play', () => Spatial.attach(obj.id, rt.video), { once: true });
      await rt.video.play().catch(() => {});
      if (rt.msg) rt.msg.textContent = '';
    } catch (e) { if (rt.msg) rt.msg.textContent = e.message || String(e); }
  }

  // ═════════════════════════════════════════════════════════════════════════════
  // Mission Control (multitasking)
  // ═════════════════════════════════════════════════════════════════════════════
  const SLOTS = {
    left: [0, 0, 0.5, 1], right: [0.5, 0, 0.5, 1], top: [0, 0, 1, 0.5], bottom: [0, 0.5, 1, 0.5],
    'top-left': [0, 0, 0.5, 0.5], 'top-right': [0.5, 0, 0.5, 0.5], 'bottom-left': [0, 0.5, 0.5, 0.5], 'bottom-right': [0.5, 0.5, 0.5, 0.5],
    center: [0.2, 0.1, 0.6, 0.8], full: [0, 0, 1, 1],
  };
  function viewRect() {
    const vp = document.getElementById('worldViewport');
    const st = W() && W().getState ? W().getState() : { panX: 0, panY: 0, zoom: 1 };
    const r = vp ? vp.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
    const pad = 24;
    return { x: (-st.panX) / st.zoom + pad, y: (-st.panY) / st.zoom + pad + 40, w: r.width / st.zoom - pad * 2, h: r.height / st.zoom - pad * 2 - 40 };
  }
  function place(obj, x, y, w, h) {
    obj.x = Math.round(x); obj.y = Math.round(y); obj.w = Math.max(240, Math.round(w)); obj.h = Math.max(160, Math.round(h));
    const el = objEl(obj.id);
    if (el) { el.style.left = obj.x + 'px'; el.style.top = obj.y + 'px'; el.style.width = obj.w + 'px'; el.style.height = obj.h + 'px'; }
  }
  function visibleObjects(except) {
    const st = W() && W().getState ? W().getState() : null;
    return ((st && st.objects) || []).filter((o) => o && o.id !== except && o.type !== 'frame' && o.type !== 'sysmap' && objEl(o.id) && !objEl(o.id).classList.contains('is-culled'));
  }
  function findObject(term, except) {
    const t = String(term || '').toLowerCase().trim();
    const st = W() && W().getState ? W().getState() : null;
    const all = ((st && st.objects) || []).filter((o) => o && o.id !== except);
    return all.find((o) => String(o.title || '').toLowerCase() === t)
      || all.find((o) => String(o.title || '').toLowerCase().includes(t))
      || all.find((o) => String(o.type).toLowerCase() === t || String(o.type).toLowerCase().startsWith(t));
  }
  /** "browser left, data feed right, sound lab bottom-right" -> places objects in the current view. */
  function arrange(command, except) {
    const done = [], missed = [];
    const vr = viewRect();
    String(command || '').split(/[,;]|\band\b/i).map((s) => s.trim()).filter(Boolean).forEach((part) => {
      const m = part.match(/^(?:put\s+|move\s+)?(?:the\s+)?(.+?)\s+(?:to\s+|on\s+|at\s+|in\s+)?(?:the\s+)?(top[- ]left|top[- ]right|bottom[- ]left|bottom[- ]right|left|right|top|bottom|cent(?:er|re)|full(?:\s*screen)?)$/i);
      if (!m) { missed.push(part); return; }
      const slot = m[2].toLowerCase().replace(' ', '-').replace('centre', 'center').replace(/^full.*/, 'full');
      const o = findObject(m[1], except);
      if (!o || !SLOTS[slot]) { missed.push(part); return; }
      const [sx, sy, sw, sh] = SLOTS[slot];
      place(o, vr.x + sx * vr.w + 6, vr.y + sy * vr.h + 6, sw * vr.w - 12, sh * vr.h - 12);
      done.push(`${o.title || o.type} → ${slot}`);
    });
    if (done.length) save();
    return { done, missed };
  }
  function tile(except) {
    const objs = visibleObjects(except);
    if (!objs.length) return 0;
    const vr = viewRect(), cols = Math.ceil(Math.sqrt(objs.length)), rows = Math.ceil(objs.length / cols);
    const cw = vr.w / cols, ch = vr.h / rows;
    objs.forEach((o, i) => place(o, vr.x + (i % cols) * cw + 6, vr.y + Math.floor(i / cols) * ch + 6, cw - 12, ch - 12));
    save();
    return objs.length;
  }
  function cascade(except) {
    const objs = visibleObjects(except), vr = viewRect();
    objs.forEach((o, i) => place(o, vr.x + i * 36, vr.y + i * 32, Math.min(vr.w * 0.6, o.w), Math.min(vr.h * 0.6, o.h)));
    save();
    return objs.length;
  }
  reg('mission', {
    menu: { label: 'Mission Control', sub: 'Every running job and object at a glance; tile, cascade, overview, "arrange" by voice or text' },
    defaults: () => ({ title: 'Mission Control' }),
    body: (obj) => `
      <div class="mc-bar">
        <button onclick="AssimilisHoloObjects.act('${js(obj.id)}','tile')">Tile</button>
        <button onclick="AssimilisHoloObjects.act('${js(obj.id)}','cascade')">Cascade</button>
        <button onclick="AssimilisHoloObjects.act('${js(obj.id)}','overview')">Overview</button>
        <label class="mc-chk"><input type="checkbox" ${Spatial.enabled() ? 'checked' : ''} onchange="AssimilisHoloObjects.Spatial.setEnabled(this.checked)">spatial sound</label>
        <label class="mc-chk"><input type="checkbox" ${LOD.enabled() ? 'checked' : ''} onchange="AssimilisHoloObjects.LOD.setEnabled(this.checked)">save power when zoomed out</label>
      </div>
      <div class="mc-bar"><input class="mc-cmd" placeholder='Arrange: "browser left, data feed right"' onkeydown="if(event.key==='Enter'){AssimilisHoloObjects.act('${js(obj.id)}','arrange',this.value)}"></div>
      <div class="mc-sec">Running</div><div class="mc-runs"><div class="mc-empty">Nothing running.</div></div>
      <div class="mc-sec">On the canvas</div><div class="mc-objs"></div>
      <div class="mc-status"></div>`,
    mount(obj, rt) {
      const runs = q(obj.id, '.mc-runs'), list = q(obj.id, '.mc-objs');
      const refresh = async () => {
        const me = objEl(obj.id);
        if (!me || document.hidden || me.classList.contains('is-culled')) return; // light: keeps listing when zoomed out
        const st = W() && W().getState ? W().getState() : { objects: [] };
        const objs = (st.objects || []).filter((o) => o && o.id !== obj.id && o.type !== 'frame');
        const busy = objs.filter((o) => { const el = objEl(o.id); return el && (el.querySelector('.live, .streaming, .is-running, .core-caret, .ai-thinking') || el.classList.contains('is-running')); });
        if (list) list.innerHTML = objs.slice(0, 80).map((o) => `<button class="mc-obj ${busy.includes(o) ? 'busy' : ''}" onclick="AssimilisWorld.focusObject('${js(o.id)}')"><b>${esc(o.title || o.type)}</b><span>${esc(o.type)}${busy.includes(o) ? ' · working' : ''}</span></button>`).join('') || '<div class="mc-empty">The canvas is empty.</div>';
        try {
          const r = await getJson('/api/world/runs?limit=12');
          const items = (r.runs || []).slice(0, 12);
          if (runs) runs.innerHTML = (busy.length ? busy.map((o) => `<div class="mc-run live"><b>${esc(o.title || o.type)}</b><span>working now</span></div>`).join('') : '')
            + (items.length ? items.map((x) => `<div class="mc-run ${x.ok === false || x.error ? 'err' : ''}"><b>${esc(x.kind || 'run')} · ${esc(x.cause || '')}</b><span>${esc(x.title || x.target || x.tool || x.url_host || x.status || '')} ${x.ms ? Math.round(x.ms) + ' ms' : ''}</span></div>`).join('') : (busy.length ? '' : '<div class="mc-empty">Nothing running.</div>'));
        } catch (_) {
          if (runs) runs.innerHTML = busy.length ? '' : '<div class="mc-empty">Nothing running.</div>';
        }
      };
      refresh();
      const t = setInterval(refresh, 4000);
      rt.dispose = () => clearInterval(t);
    },
    text: (obj) => 'Mission Control',
    actions: {
      tile: (obj) => { const n = tile(obj.id); toast(n ? `Tiled ${n} objects in view.` : 'Nothing in view to tile.'); },
      cascade: (obj) => { const n = cascade(obj.id); toast(n ? `Cascaded ${n} objects.` : 'Nothing in view.'); },
      overview: () => { try { W().fitWorld(); } catch (_) {} },
      arrange: (obj, rt, v) => {
        const r = arrange(v, obj.id);
        const st = q(obj.id, '.mc-status');
        if (st) st.textContent = (r.done.length ? 'Arranged: ' + r.done.join('; ') : '') + (r.missed.length ? `  Not understood: ${r.missed.join('; ')}` : '');
      },
    },
  });

  // ═════════════════════════════════════════════════════════════════════════════
  // Unified Left Sidebar Holo Panel (Inspector + Summon Gallery + Saved Creations)
  // ═════════════════════════════════════════════════════════════════════════════
  const CREATIONS_KEY = 'assimilis_holo3d_creations_v1';
  let inspectedHoloId = null;

  function loadCreations() {
    try {
      const arr = JSON.parse(localStorage.getItem(CREATIONS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveCreations(arr) {
    try { localStorage.setItem(CREATIONS_KEY, JSON.stringify(arr.slice(0, 60))); } catch (_) {}
    renderLeftPanel();
  }
  function saveToLibrary(objId) {
    const obj = getObj(objId || inspectedHoloId);
    if (!obj || obj.type !== 'holo3d') return;
    const list = loadCreations();
    list.unshift({
      id: 'h3cr_' + Date.now().toString(36),
      title: obj.title || (obj.spec && obj.spec.title) || MODELS[modelKey(obj)] || 'Holo 3D',
      model: obj.model || 'human',
      spec: obj.spec || null,
      color: obj.color || 'auto',
      trueColor: !!obj.trueColor,
      labels: obj.labels !== false,
      spin: obj.spin !== false,
      openAir: obj.openAir !== false,
      modelUrl: obj.modelUrl || '',
    });
    saveCreations(list);
    toast(`Saved "${list[0].title}" to Holo Creations`);
  }
  function spawnFromLibrary(crId) {
    const rec = loadCreations().find((c) => c.id === crId);
    if (!rec || !W() || typeof W().spawnObject !== 'function') return;
    const made = W().spawnObject('holo3d', undefined, undefined, {
      title: rec.title,
      model: rec.model || 'human',
      spec: rec.spec || null,
      color: rec.color || 'auto',
      trueColor: !!rec.trueColor,
      labels: rec.labels !== false,
      spin: rec.spin !== false,
      openAir: rec.openAir !== false,
      modelUrl: rec.modelUrl || '',
    });
    if (made) inspectObject(made.id, false);
  }
  function deleteFromLibrary(crId) {
    saveCreations(loadCreations().filter((c) => c.id !== crId));
  }
  function spawnModel(modelId, title) {
    if (!W() || typeof W().spawnObject !== 'function') return null;
    const label = title || MODELS[modelId] || 'Holo 3D';
    const made = W().spawnObject('holo3d', undefined, undefined, { title: label, model: modelId, spec: null, openAir: true });
    if (made) inspectObject(made.id, false);
    return made;
  }
  function exportPng(objId) {
    const obj = getObj(objId || inspectedHoloId);
    const rt = obj && RT.get(obj.id);
    if (!rt || !rt.renderer) { toast('Open the 3D hologram first'); return; }
    try {
      if (rt.useBloom && rt.composer) rt.composer.render();
      else rt.renderer.render(rt.scene, rt.camera);
      const a = document.createElement('a');
      a.href = rt.renderer.domElement.toDataURL('image/png');
      a.download = String(obj.title || 'assimilis-holo').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('Saved .PNG snapshot');
    } catch (_) { toast('Could not capture WebGL snapshot'); }
  }
  function forgeFromPrompt() {
    const inp = document.getElementById('hsLeftForgeInput');
    const txt = inp ? inp.value.trim() : '';
    if (!txt) return;
    if (inp) inp.value = '';
    const prompt = `Build a realistic 3D hologram of ${txt} using the holo_model tool with real-world reference dimensions.`;
    if (W() && typeof W().submitCommand === 'function') {
      W().submitCommand(prompt);
      toast(`Forging realistic 3D hologram: "${txt}"`);
    } else {
      const cmd = document.getElementById('cmdInput');
      if (cmd) { cmd.value = prompt; cmd.focus(); }
      toast('Prompt loaded in command bar — press Enter');
    }
  }
  function inspectObject(objId, openSidebar) {
    const obj = getObj(objId);
    if (!obj || obj.type !== 'holo3d') return;
    inspectedHoloId = obj.id;
    if (openSidebar && W() && typeof W().setSidebarTab === 'function') {
      W().setSidebarTab('holo', true);
    }
    renderLeftPanel();
  }
  function renderLeftPanel() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const host = document.getElementById('sidebarHoloPanel');
    const badge = document.getElementById('sidebarHoloCount');
    const list = loadCreations();
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('has-items', list.length > 0);
    }
    if (!host) return;
    let active = inspectedHoloId ? getObj(inspectedHoloId) : null;
    if (!active || active.type !== 'holo3d') {
      const st = W() && W().getState ? W().getState() : { objects: [] };
      const all3d = (st.objects || []).filter((o) => o && o.type === 'holo3d');
      active = all3d.length ? all3d[all3d.length - 1] : null;
      inspectedHoloId = active ? active.id : null;
    }

    let inspectorHtml = '';
    if (active) {
      const idJs = js(active.id);
      const rt = RT.get(active.id) || {};
      const key = active.modelName ? '__model' : modelKey(active);
      const openAir = active.openAir !== false;
      const exPct = Math.round((Number(active.explode) || 0) * 100);
      const refText = (q(active.id, '.h3-ref') || {}).textContent || '';
      inspectorHtml = `
        <div class="aw-holo-card">
          <div class="aw-holo-title">${esc(active.title || MODELS[key] || 'Holo 3D')}</div>
          <div class="aw-holo-sub">${esc(refText || (rt.polys ? `${rt.polys} POLYS · THREE.JS SDF` : 'THREE.JS · REALISTIC HOLOGRAM'))}</div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip${active.spin ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','spin',${!active.spin})">${active.spin ? '⏸ Spin' : '▶ Spin'}</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.toggleMaximize('${idJs}')">⛶ Full</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloObjects.saveToLibrary('${idJs}')">★ Save</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloObjects.act('${idJs}','openAir',${!openAir})">${openAir ? 'Frame' : 'Open-Air'}</button>
            <button type="button" class="aw-holo-chip h3-fg-del" title="Remove from canvas" onclick="AssimilisWorld.deleteObject('${idJs}')">× Remove</button>
          </div>
          <div class="aw-holo-k">BUILT-IN HOLOGRAM</div>
          <div class="aw-holo-grid">
            ${Object.entries(MODELS).map(([k, l]) => `<button type="button" class="aw-holo-chip${key === k ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','model','${k}')">${esc(l)}</button>`).join('')}
          </div>
          <div class="aw-holo-k">VIEW ANGLE</div>
          <div class="aw-holo-row-btns">
            ${['3/4', 'front', 'side', 'rear', 'top'].map((v) => `<button type="button" class="aw-holo-chip" onclick="AssimilisHoloObjects.act('${idJs}','view','${v}')">${v}</button>`).join('')}
          </div>
          <div class="aw-holo-k">FINISH &amp; CALLOUTS</div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip${!active.trueColor ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','trueColor',false)">Hologram</button>
            <button type="button" class="aw-holo-chip${active.trueColor ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','trueColor',true)">True Colour</button>
            <button type="button" class="aw-holo-chip${active.labels !== false ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','labels',${active.labels === false})">Labels</button>
            <button type="button" class="aw-holo-chip" onclick="AssimilisHoloObjects.exportPng('${idJs}')">📸 .PNG</button>
          </div>
          <div class="aw-holo-k">COLOUR</div>
          <div class="aw-holo-row-btns">
            ${['auto', ...Object.keys(HOLO_COLORS)].map((c) => `<button type="button" class="aw-holo-chip${(active.color || 'auto') === c ? ' on' : ''}" onclick="AssimilisHoloObjects.act('${idJs}','color','${c}')">${c}</button>`).join('')}
          </div>
          <label class="aw-holo-slider"><span>Explode</span><input type="range" min="0" max="100" value="${exPct}" oninput="AssimilisHoloObjects.act('${idJs}','explode',this.value/100);this.nextElementSibling.textContent=this.value+'%'"><b>${exPct}%</b></label>
          <label class="aw-holo-chip" style="cursor:pointer;text-align:center">Load .GLB / .GLTF / .STL / .OBJ<input type="file" accept=".glb,.gltf,.stl,.obj" hidden onchange="AssimilisHoloObjects.act('${idJs}','file',this.files[0])"></label>
        </div>`;
    } else {
      inspectorHtml = `<div class="aw-holo-empty">Click any <b>Holo 3D</b> hologram on the canvas to inspect it here, or summon one below.</div>`;
    }

    const creationsHtml = list.length
      ? `<div class="aw-holo-list">${list.map((c) => `
          <div class="aw-holo-row" onclick="AssimilisHoloObjects.spawnFromLibrary('${js(c.id)}')">
            <span class="aw-holo-dot"></span>
            <span class="aw-holo-name">${esc(c.title)}</span>
            <span class="aw-holo-tag">${esc(c.spec ? 'SPEC' : String(c.model || '3D').toUpperCase())}</span>
            <button type="button" class="aw-holo-mini" onclick="event.stopPropagation();AssimilisHoloObjects.deleteFromLibrary('${js(c.id)}')">×</button>
          </div>`).join('')}</div>`
      : `<div class="aw-holo-empty">Click <b>★ Save</b> on any Holo 3D hologram to pin it here permanently.</div>`;

    host.innerHTML = `
      ${inspectorHtml}
      <div class="aw-holo-sec">
        <div class="aw-holo-k">FORGE FROM REAL REFERENCE (AI)</div>
        <form class="aw-holo-remix" onsubmit="event.preventDefault();AssimilisHoloObjects.forgeFromPrompt()">
          <input id="hsLeftForgeInput" class="aw-holo-input" placeholder="e.g. Porsche 911, Falcon 9, jet engine…">
          <button type="submit" class="aw-holo-chip on" style="flex:0 0 auto">Forge</button>
        </form>
      </div>
      <div class="aw-holo-sec">
        <div class="aw-holo-k">SUMMON HOLO 3D</div>
        <div class="aw-holo-grid">
          ${Object.entries(MODELS).map(([k, l], idx) => `<button type="button" class="aw-holo-chip${idx === 0 ? ' on' : ''}" onclick="AssimilisHoloObjects.spawnModel('${js(k)}','${js(l)}')">${esc(l)}</button>`).join('')}
        </div>
      </div>
      <div class="aw-holo-sec">
        <div class="aw-holo-k">HOLO CANVAS OBJECTS</div>
        <div class="aw-holo-grid">
          <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.spawnObject('browser')">Live Browser</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.spawnObject('datafeed')">Live Data Feed</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.spawnObject('soundlab')">Sound Lab</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.spawnObject('stream')">Live Stream</button>
          <button type="button" class="aw-holo-chip" onclick="AssimilisWorld.spawnObject('mission')">Mission Control</button>
        </div>
      </div>
      <div class="aw-holo-sec">
        <div class="aw-holo-k">SAVED CREATIONS (${list.length})</div>
        ${creationsHtml}
      </div>`;
  }

  // Agents and the command bar can arrange too.
  API.arrange = (cmd) => arrange(cmd, null);
  API.tile = () => tile(null);
  API.inspectObject = inspectObject;
  API.renderLeftPanel = renderLeftPanel;
  API.spawnModel = (modelId, title) => {
    const key = String(modelId || 'human');
    if (ADDON_SPECS.has(key)) {
      return API.showHologram(Object.assign({ title: title || MODELS[key] || key }, ADDON_SPECS.get(key)), { title: title || MODELS[key] || key });
    }
    return spawnModel(key, title);
  };
  API.registerAddonHologram = registerAddonHologram;
  API.saveToLibrary = saveToLibrary;
  API.spawnFromLibrary = spawnFromLibrary;
  API.deleteFromLibrary = deleteFromLibrary;
  API.exportPng = exportPng;
  API.forgeFromPrompt = forgeFromPrompt;
  window.AssimilisHoloObjects = API;
  API._test = { detectWidget, getPath, SLOTS, wavBlob, rt: (id) => RT.get(id) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderLeftPanel);
  else renderLeftPanel();
})();
