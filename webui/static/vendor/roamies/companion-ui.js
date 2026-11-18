// Copyright (c) 2026 wearecyberrock — MIT License (adapted from wearecyberrock/clean-r-2 showcase/roamies/glass.js & agent-panel.js)
// Streaming Markdown renderer and movable/resizable/morphable stepped briefing panel (.rp) wired to R.glass.
(() => {
  const R = (window.Roamie ??= {});
  window.AssimilisRoamies ??= R;
  if (typeof document === 'undefined') return;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MONO = (R.glass && R.glass.MONO) || '"Martian Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const MORPHS = ['stepped', 'chamfer', 'glass', 'minimal'];

  const css = `
.rp { --bg: #080614; --panel: #0b081b; --ink: #f7f3ff; --ink-2: #d6ccef; --ink-3: #a89bc7; --accent: #e61478;
  --line-hi: #9051e1; --line-hot: #e61478; --s: 2px; --ease: cubic-bezier(.2, .8, .2, 1); --rp-scale: 1;
  --notch: polygon(
    calc(var(--s) * 2) 0, calc(100% - var(--s) * 2) 0, calc(100% - var(--s) * 2) var(--s), calc(100% - var(--s)) var(--s),
    calc(var(--s) * -1 + 100%) calc(var(--s) * 2), 100% calc(var(--s) * 2), 100% calc(100% - var(--s) * 2),
    calc(100% - var(--s)) calc(100% - var(--s) * 2), calc(100% - var(--s)) calc(100% - var(--s)),
    calc(100% - var(--s) * 2) calc(100% - var(--s)), calc(100% - var(--s) * 2) 100%, calc(var(--s) * 2) 100%,
    calc(var(--s) * 2) calc(100% - var(--s)), var(--s) calc(100% - var(--s)), var(--s) calc(100% - var(--s) * 2),
    0 calc(100% - var(--s) * 2), 0 calc(var(--s) * 2), var(--s) calc(var(--s) * 2), var(--s) var(--s), calc(var(--s) * 2) var(--s));
  position: fixed; z-index: 956; width: min(400px, calc(100vw - 24px)); display: flex; flex-direction: column;
  background: var(--line-hot); clip-path: var(--notch); padding: 2px; box-sizing: border-box;
  font: 400 12.5px/1.6 ${MONO}; color: var(--ink);
  filter: drop-shadow(0 0 12px rgba(230, 20, 120, .24)) drop-shadow(0 10px 26px rgba(0, 0, 0, .55));
  opacity: 0; transform: translateX(-8px) scale(.98); transform-origin: top left;
  transition: opacity .16s var(--ease), transform .16s var(--ease); pointer-events: none; cursor: default; }
.rp.on { opacity: 1; transform: scale(var(--rp-scale)); pointer-events: auto; }
.rp.rp-fullscreen { left: 14px !important; top: 54px !important; width: calc(100vw - 28px) !important; height: calc(100vh - 118px) !important; max-height: none !important; z-index: 970; transform: none !important; }
.rp.morph-chamfer { clip-path: polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px); }
.rp.morph-glass { clip-path: none; border-radius: 14px; background: rgba(144, 81, 225, .42); padding: 1px; backdrop-filter: blur(18px); }
.rp.morph-glass .rp-in { border-radius: 13px; background: rgba(9, 7, 20, .82); }
.rp.morph-minimal { clip-path: none; border-radius: 8px; padding: 1px; background: rgba(230, 20, 120, .35); }
.rp-in { background: rgba(9, 7, 20, .96); color: var(--ink); clip-path: var(--notch); display: flex; flex-direction: column; min-height: 0; flex: 1; position: relative; }
.rp.morph-chamfer .rp-in { clip-path: polygon(13px 0, 100% 0, 100% calc(100% - 13px), calc(100% - 13px) 100%, 0 100%, 0 13px); }
.rp-head { display: flex; align-items: center; gap: 6px; padding: 7px 8px 7px 12px; border-bottom: 1px solid rgba(144, 81, 225, .28); cursor: grab; touch-action: none; user-select: none; }
.rp.drag .rp-head { cursor: grabbing; }
.rp.drag { transition: none; }
.rp-dot { width: 6px; height: 6px; background: var(--accent); box-shadow: 0 0 6px var(--accent); flex: none; }
.rp.busy .rp-dot { animation: rp-blink .9s steps(2, jump-none) infinite; }
.rp-status { flex: 1; font-size: 11px; line-height: 1.3; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rp-btn { all: unset; width: 22px; height: 22px; display: grid; place-items: center; color: var(--ink-3); cursor: pointer; flex: none; border-radius: 4px; font-size: 12px; }
.rp-btn:hover { color: var(--ink); background: rgba(230, 20, 120, .2); }
.rp-body { overflow-y: auto; overflow-x: hidden; overflow-wrap: anywhere; min-width: 0; padding: 12px 15px 14px; min-height: 0; flex: 1; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(230,20,120,0.45) transparent; }
.rp-body::-webkit-scrollbar { width: 4px; }
.rp-body::-webkit-scrollbar-thumb { background: rgba(230,20,120,0.45); border-radius: 4px; }
.rp-body > :first-child { margin-top: 0; }
.rp-body p { margin: 0 0 8px; }
.rp-body p.lead { font-weight: 600; font-size: 13px; line-height: 1.5; color: var(--ink); margin-bottom: 10px; }
.rp-body h4 { margin: 11px 0 6px; font: 600 11px/1.3 ${MONO}; letter-spacing: .05em; text-transform: uppercase; color: #5ee7ff; }
.rp-body ul, .rp-body ol { margin: 0 0 8px; padding: 0; list-style: none; }
.rp-body li { position: relative; padding-left: 15px; margin: 0 0 5px; color: var(--ink-2); }
.rp-body ul > li::before { content: ""; position: absolute; left: 2px; top: .6em; width: 5px; height: 5px; background: var(--accent); }
.rp-body ol { counter-reset: n; }
.rp-body ol > li { counter-increment: n; padding-left: 20px; }
.rp-body ol > li::before { content: counter(n) "."; position: absolute; left: 0; color: var(--accent); }
.rp-body b { color: var(--ink); font-weight: 600; }
.rp-body code { font: inherit; color: #5ee7ff; }
.rp-body a { color: #5ee7ff; text-decoration: underline; }
.rp-body pre { margin: 0 0 10px; padding: 8px 10px; background: rgba(0, 0, 0, .4); border: 1px solid rgba(144, 81, 225, .3); overflow-x: auto; font-size: 11.5px; white-space: pre; }
.rp-body table { border-collapse: collapse; font-size: 11.5px; width: 100%; }
.rp-body th, .rp-body td { text-align: left; padding: 5px 8px; border-bottom: 1px solid rgba(255,255,255,.1); }
.rp-caret { display: inline-block; width: 7px; height: 1.05em; vertical-align: -0.15em; background: var(--accent); margin-left: 2px; animation: rp-blink .9s steps(2, jump-none) infinite; }
.rp-res-se { position: absolute; right: 2px; bottom: 2px; width: 14px; height: 14px; cursor: nwse-resize; touch-action: none; }
.rp-res-se::after { content: ""; position: absolute; right: 3px; bottom: 3px; width: 6px; height: 6px; border-right: 1.5px solid var(--accent); border-bottom: 1.5px solid var(--accent); opacity: .75; }
@keyframes rp-blink { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .rp { transform: none; transition: opacity .1s linear; } .rp.busy .rp-dot, .rp-caret { animation: none; } }
`;
  if (!document.getElementById('roamies-panel-css')) {
    const style = document.createElement('style');
    style.id = 'roamies-panel-css';
    style.textContent = css;
    document.head.appendChild(style);
  }

  const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const spans = (parent, list) => {
    for (const sp of list) {
      if (sp.t === 'text') parent.append(sp.s);
      else if (sp.t === 'code') { const e = mk('code'); e.textContent = sp.s; parent.append(e); }
      else if (sp.t === 'a') { const a = mk('a'); a.href = sp.href; a.title = sp.href; a.target = '_blank'; a.rel = 'noopener'; spans(a, sp.c); parent.append(a); }
      else { const e = mk(sp.t === 'b' ? 'b' : sp.t === 'i' ? 'em' : 's'); spans(e, sp.c); parent.append(e); }
    }
  };
  const listNode = (blk) => {
    const e = mk(blk.t);
    if (blk.t === 'ol' && blk.start !== 1) e.start = blk.start;
    if (blk.t === 'ol') e.style.counterReset = `n ${blk.start - 1}`;
    for (const it of blk.items) { const li = mk('li'); spans(li, it.c); if (it.sub) li.append(listNode(it.sub)); e.append(li); }
    return e;
  };
  const blockNode = (blk) => {
    switch (blk.t) {
      case 'p': { const p = mk('p', blk.lead ? 'lead' : ''); spans(p, blk.c); return p; }
      case 'h': { const h = mk('h4'); spans(h, blk.c); return h; }
      case 'ul': case 'ol': return listNode(blk);
      case 'quote': { const q = mk('blockquote'); for (const b of blk.c) q.append(blockNode(b)); return q; }
      case 'code': { const pre = mk('pre'), c = mk('code'); c.textContent = blk.s; pre.append(c); return pre; }
      case 'hr': return mk('hr');
      case 'src': { const p = mk('p', 'rp-src'); p.append('Sources: '); spans(p, blk.c); return p; }
      case 'table': {
        const wrapEl = mk('div', 'rp-table'), t = mk('table'), thead = mk('thead'), tb = mk('tbody'), hr = mk('tr');
        for (const c of blk.head) { const th = mk('th'); th.scope = 'col'; spans(th, c); hr.append(th); }
        thead.append(hr);
        for (const r of blk.rows) { const tr = mk('tr'); for (const c of r) { const td = mk('td'); spans(td, c); tr.append(td); } tb.append(tr); }
        t.append(thead, tb); wrapEl.append(t);
        return wrapEl;
      }
      default: return mk('div');
    }
  };

  function renderMarkdownInto(bodyEl, text, streaming = false) {
    if (!bodyEl) return;
    const md = R.md;
    bodyEl.replaceChildren(...(md ? md.blocks(text).map(blockNode) : [Object.assign(mk('p'), { textContent: text })]));
    if (streaming) {
      const caret = mk('span', 'rp-caret');
      caret.setAttribute('aria-hidden', 'true');
      let host = bodyEl.lastElementChild ?? bodyEl;
      while (host.lastElementChild && /^(UL|OL|LI|BLOCKQUOTE|PRE|DIV|TABLE|TBODY|TR)$/.test(host.tagName)) host = host.lastElementChild;
      host.append(caret);
    }
  }

  let el = null, body = null, statusEl = null, text = '', streaming = false, raf = 0, closeTimer = 0, hovered = false, follow = true;
  let drag = null, resize = null, scale = 1, morphIdx = 0;

  const notify = () => { try { api.onRectChange?.(); } catch (_) {} };
  const moveTo = (x, y) => {
    if (!el) return;
    const w = el.offsetWidth * scale || 360, h = el.offsetHeight * scale || 200;
    el.style.left = `${Math.round(clamp(x, 10, Math.max(10, window.innerWidth - Math.min(w, 180) - 10)))}px`;
    el.style.top = `${Math.round(clamp(y, 50, Math.max(50, window.innerHeight - Math.min(h, 140) - 14)))}px`;
    notify();
  };
  const build = () => {
    el = document.createElement('section');
    el.className = 'rp morph-stepped';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Live Research & Structured Output');
    const inner = document.createElement('div'); inner.className = 'rp-in';
    const head = document.createElement('div'); head.className = 'rp-head'; head.title = 'Drag to move · Double-click to expand';
    const dot = document.createElement('span'); dot.className = 'rp-dot'; dot.setAttribute('aria-hidden', 'true');
    statusEl = document.createElement('span'); statusEl.className = 'rp-status';
    const smBtn = document.createElement('button'); smBtn.className = 'rp-btn'; smBtn.type = 'button'; smBtn.title = 'Scale down'; smBtn.textContent = '−';
    smBtn.addEventListener('click', (e) => { e.stopPropagation(); api.setScale(scale - 0.1); });
    const spBtn = document.createElement('button'); spBtn.className = 'rp-btn'; spBtn.type = 'button'; spBtn.title = 'Scale up'; spBtn.textContent = '+';
    spBtn.addEventListener('click', (e) => { e.stopPropagation(); api.setScale(scale + 0.1); });
    const mBtn = document.createElement('button'); mBtn.className = 'rp-btn'; mBtn.type = 'button'; mBtn.title = 'Morph shape'; mBtn.textContent = '◇';
    mBtn.addEventListener('click', (e) => { e.stopPropagation(); api.cycleMorph(); });
    const fBtn = document.createElement('button'); fBtn.className = 'rp-btn'; fBtn.type = 'button'; fBtn.title = 'Expand fullscreen'; fBtn.textContent = '⤢';
    fBtn.addEventListener('click', (e) => { e.stopPropagation(); api.toggleFullscreen(); });
    const x = document.createElement('button'); x.className = 'rp-btn rp-x'; x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
    x.addEventListener('click', (e) => { e.stopPropagation(); api.close(); });
    body = document.createElement('div'); body.className = 'rp-body';
    body.addEventListener('scroll', () => { follow = body.scrollTop + body.clientHeight >= body.scrollHeight - 8; }, { passive: true });
    const res = document.createElement('span'); res.className = 'rp-res-se'; res.title = 'Resize';
    head.append(dot, statusEl, smBtn, spBtn, mBtn, fBtn, x);
    head.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      api.toggleFullscreen();
    });
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      if (el.classList.contains('rp-fullscreen')) el.classList.remove('rp-fullscreen');
      const r = el.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      el.classList.add('drag');
      try { head.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => { if (drag) moveTo(e.clientX - drag.dx, e.clientY - drag.dy); });
    const drop = () => { if (!drag) return; drag = null; el.classList.remove('drag'); notify(); };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);

    res.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      if (el.classList.contains('rp-fullscreen')) el.classList.remove('rp-fullscreen');
      resize = { sx: e.clientX, sy: e.clientY, w: el.offsetWidth, h: el.offsetHeight };
      el.classList.add('drag');
      try { res.setPointerCapture(e.pointerId); } catch {}
    });
    res.addEventListener('pointermove', (e) => {
      if (!resize) return;
      const nw = clamp(resize.w + (e.clientX - resize.sx) / scale, 240, window.innerWidth - 32);
      const nh = clamp(resize.h + (e.clientY - resize.sy) / scale, 140, window.innerHeight - 96);
      el.style.width = `${Math.round(nw)}px`;
      el.style.height = `${Math.round(nh)}px`;
      el.style.maxHeight = 'none';
      notify();
    });
    const dropRes = () => { if (!resize) return; resize = null; el.classList.remove('drag'); notify(); };
    res.addEventListener('pointerup', dropRes);
    res.addEventListener('pointercancel', dropRes);

    inner.append(head, body, res);
    el.append(inner);
    el.addEventListener('pointerenter', () => { hovered = true; });
    el.addEventListener('pointerleave', () => { hovered = false; });
    document.body.append(el);
  };
  const paint = () => {
    raf = 0;
    if (!el) return;
    renderMarkdownInto(body, text, streaming);
    if (follow) body.scrollTop = body.scrollHeight;
    if (!drag && !resize && api.isOpen && !el.classList.contains('rp-fullscreen')) {
      moveTo(parseFloat(el.style.left) || 24, parseFloat(el.style.top) || 84);
    }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const armClose = () => {
    clearTimeout(closeTimer);
    const tick = () => {
      if (hovered || R.voiceOut?.playing?.() || R.voicePlaying?.()) {
        closeTimer = setTimeout(tick, 4000);
        return;
      }
      api.close();
    };
    closeTimer = setTimeout(tick, 60000);
  };

  const api = {
    onRectChange: null,
    get isOpen() { return !!el && el.classList.contains('on'); },
    get working() { return api.isOpen && streaming; },
    get rect() {
      if (!el || !api.isOpen) return null;
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    },
    get center() {
      if (!el || !api.isOpen) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    setScale(v) {
      scale = clamp(Number(v) || 1, 0.72, 1.4);
      if (el) el.style.setProperty('--rp-scale', String(scale));
      notify();
      return scale;
    },
    cycleMorph(name) {
      if (name && MORPHS.includes(name)) morphIdx = MORPHS.indexOf(name);
      else morphIdx = (morphIdx + 1) % MORPHS.length;
      if (el) {
        MORPHS.forEach((m) => el.classList.remove('morph-' + m));
        el.classList.add('morph-' + MORPHS[morphIdx]);
      }
      R.sfx?.play('pop');
      return MORPHS[morphIdx];
    },
    toggleFullscreen(force) {
      if (!el) return false;
      const on = force == null ? !el.classList.contains('rp-fullscreen') : !!force;
      el.classList.toggle('rp-fullscreen', on);
      R.sfx?.play(on ? 'expand' : 'pop');
      notify();
      return on;
    },
    open({ status = 'Live Briefing', anchorRect, text: initialText } = {}) {
      clearTimeout(closeTimer);
      if (!el) build();
      const wasOpen = api.isOpen;
      text = initialText != null ? String(initialText) : '';
      streaming = true; follow = true;
      el.classList.add('busy', 'on');
      if (!el.style.height) el.style.maxHeight = `${Math.min(window.innerHeight - 100, 440)}px`;
      statusEl.textContent = status;
      paint();
      if (!wasOpen) {
        const w = el.offsetWidth || 400;
        if (anchorRect) {
          const leftSide = anchorRect.left - w - 18;
          const rightSide = (anchorRect.right || (anchorRect.left + 80)) + 18;
          const x = leftSide >= 16 ? leftSide : (rightSide + w <= window.innerWidth - 16 ? rightSide : Math.max(16, window.innerWidth - w - 24));
          const y = clamp(anchorRect.top - 24, 56, Math.max(56, window.innerHeight - 360));
          moveTo(x, y);
        } else {
          moveTo(24, 84);
        }
      }
      notify();
      requestAnimationFrame(() => { if (el) { el.classList.add('on'); notify(); } });
      return api;
    },
    status(s) { if (statusEl) statusEl.textContent = s; return api; },
    setText(s, isStreaming = true) {
      if (!el) build();
      text = String(s || '');
      streaming = !!isStreaming;
      schedule();
      return api;
    },
    append(delta) {
      if (!el) build();
      text += String(delta || '');
      schedule();
      return api;
    },
    end(label = 'Briefing Ready') {
      if (!el) return api;
      streaming = false;
      el.classList.remove('busy');
      if (statusEl) statusEl.textContent = label;
      schedule();
      armClose();
      return api;
    },
    close() {
      clearTimeout(closeTimer);
      if (!el) return;
      el.classList.remove('on', 'rp-fullscreen');
      hovered = false;
      notify();
    },
  };

  R.panel = api;
  R.panelHit = (x, y) => {
    const r = api.rect;
    return !!r && x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
  };
  R.renderMarkdown = renderMarkdownInto;
})();
