// The on-screen explanations: cards at the side, a caption at the bottom, a speech bubble by the character, and a
// ring where the agent points. The window is click-through except over the cards and the caption.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const $ = (id) => document.getElementById(id);
  const cardsEl = $('cards'), pointsEl = $('points'), bubble = $('bubble'), capWrap = $('captionWrap');
  let bubbleTimer = 0, interactive = false;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // A small line chart: up to 3 lines, the axis from the lowest to the highest value, labels under it.
  function lineSvg(c) {
    const W = 260, H = 120, P = 22, all = c.series.flatMap((s) => s.values);
    const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1, n = Math.max(...c.series.map((s) => s.values.length));
    const x = (i) => P + (W - 2 * P) * (n === 1 ? 0.5 : i / (n - 1)), y = (v) => H - P - (H - 2 * P) * ((v - lo) / span);
    const colors = ['#52b58f', '#e61478', '#d4b483'];
    const lines = c.series.map((s, k) => `<polyline fill="none" stroke="${colors[k]}" stroke-width="2.2" stroke-linejoin="round" points="${s.values.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}"/>` +
      s.values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.4" fill="${colors[k]}"><title>${esc((c.labels[i] || '') + ': ' + v + (c.unit ? ' ' + c.unit : ''))}</title></circle>`).join('')).join('');
    const step = Math.ceil(n / 6);
    const labels = c.labels.map((l, i) => (i % step ? '' : `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`)).join('');
    const axis = `<text x="2" y="${P}" class="ax">${esc(String(+hi.toFixed(2)))}</text><text x="2" y="${H - P}" class="ax">${esc(String(+lo.toFixed(2)))}</text>`;
    const legend = c.series.length > 1 ? '<div class="legend">' + c.series.map((s, k) => `<span><i style="background:${colors[k]}"></i>${esc(s.name)}</span>`).join('') + '</div>' : '';
    return `<svg class="linechart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}">${axis}${lines}${labels}</svg>${legend}`;
  }

  function cardHtml(c) {
    if (c.type === 'timeline') return `<div class="rail">${c.steps.map((s) => `<div class="step"><i></i><div class="tl-text"><span class="lb">${esc(s.label)}</span>${s.note ? `<span class="nt">${esc(s.note)}</span>` : ''}</div></div>`).join('')}</div>`;
    if (c.type === 'photo') return `<img alt="${esc(c.caption)}" referrerpolicy="no-referrer" src="${esc(c.image)}"><div class="cap">${esc(c.caption)}</div>${c.source ? `<div class="src">${esc(c.source)}</div>` : ''}`;
    if (c.type === 'note') return `${c.icon ? `<div class="icon">${esc(c.icon)}</div>` : ''}<p>${esc(c.text)}</p>`;
    if (c.type === 'table') return `<table><thead><tr>${c.columns.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${c.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    if (c.type === 'bars') {
      const max = Math.max(...c.items.map((i) => i.value)) || 1;
      return c.items.map((i) => `<div class="bar"><span>${esc(i.label)}</span><i style="width:${Math.round(100 * i.value / max)}%"></i><b>${esc(String(i.value))}${esc(c.unit ? ' ' + c.unit : '')}</b></div>`).join('');
    }
    if (c.type === 'line') return lineSvg(c);
    if (c.type === 'flow') return flowSvg(c);
    if (c.type === 'sources') return '<ul class="src">' + c.items.map((i) => { let host = ''; try { host = new URL(i.url).hostname.replace(/^www\./, ''); } catch (_) {} return `<li><a href="#" data-url="${esc(i.url)}">${esc(i.title)}</a><span>${esc(host)}</span></li>`; }).join('') + '</ul>';
    if (c.type === 'buttons') return (c.text ? `<p>${esc(c.text)}</p>` : '') + '<div class="btns">' + c.items.map((b, i) => `<button type="button" data-b="${i}">${esc(b.label)}</button>`).join('') + '</div>';
    if (c.type === 'quiz') return c.questions.map((q, qi) => `<div class="qz" data-q="${qi}"><p>${esc(q.q)}</p>${q.options.map((o, oi) => `<button type="button" data-o="${oi}">${esc(o)}</button>`).join('')}<div class="why" hidden></div></div>`).join('') + '<div class="score" hidden></div>';
    if (c.type === 'maths') return '<ol class="mx">' + c.steps.map((x) => `<li><code>${esc(x.expr)}</code>${x.note ? `<span>${esc(x.note)}</span>` : ''}</li>`).join('') + '</ol>';
    if (c.type === 'reminders') return '<ul class="rm">' + c.items.map((i) => `<li class="${i.done ? 'done' : ''}"><b>${i.done ? '✓' : '○'}</b> ${esc(i.text)}${i.due ? `<span>${esc(i.due)}</span>` : ''}</li>`).join('') + '</ul>';
    if (c.type === 'list') return `<ul>${c.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    return '';
  }

  // A flow diagram, laid out left to right in layers (a node goes one layer after everything that leads into it).
  function flowSvg(c) {
    const layer = {}; c.nodes.forEach((n) => { layer[n.id] = 0; });
    for (let pass = 0; pass < c.nodes.length; pass++) c.edges.forEach((e) => { if (layer[e.to] < layer[e.from] + 1 && layer[e.from] + 1 < c.nodes.length) layer[e.to] = layer[e.from] + 1; });
    const cols = {}; c.nodes.forEach((n) => { (cols[layer[n.id]] = cols[layer[n.id]] || []).push(n); });
    const W = 116, H = 34, GX = 34, GY = 16, pos = {};
    let maxRows = 1;
    Object.keys(cols).forEach((k) => { cols[k].forEach((n, r) => { pos[n.id] = { x: 6 + k * (W + GX), y: 6 + r * (H + GY) }; }); maxRows = Math.max(maxRows, cols[k].length); });
    const width = 12 + (Math.max(...Object.keys(cols).map(Number)) + 1) * (W + GX) - GX, height = 12 + maxRows * (H + GY) - GY;
    const shape = (n) => { const p = pos[n.id];
      if (n.shape === 'diamond') return `<polygon points="${p.x + W / 2},${p.y} ${p.x + W},${p.y + H / 2} ${p.x + W / 2},${p.y + H} ${p.x},${p.y + H / 2}"/>`;
      return `<rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="${n.shape === 'round' ? 17 : 6}"/>`; };
    const edges = c.edges.map((e) => { const a = pos[e.from], b = pos[e.to]; const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
      return `<path class="e" d="M${x1} ${y1} C${x1 + 18} ${y1}, ${x2 - 18} ${y2}, ${x2} ${y2}" marker-end="url(#ah)"/>${e.label ? `<text class="el" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 4}">${esc(e.label)}</text>` : ''}`; }).join('');
    const nodes = c.nodes.map((n) => `<g class="n">${shape(n)}<text x="${pos[n.id].x + W / 2}" y="${pos[n.id].y + H / 2 + 4}">${esc(n.label)}</text></g>`).join('');
    return `<svg class="flowsvg" viewBox="0 0 ${width} ${height}" width="100%"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#52b58f"/></marker></defs>${edges}${nodes}</svg>`;
  }

  // Quiz: click an answer; right or wrong shows at once with why; the score goes back with your next question.
  function wireQuiz(el, c) {
    let right = 0, answered = 0;
    el.querySelectorAll('.qz').forEach((box) => {
      const q = c.questions[Number(box.dataset.q)];
      box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        if (box.classList.contains('answered')) return;
        box.classList.add('answered'); answered++;
        const ok = Number(b.dataset.o) === q.answer; if (ok) right++;
        b.classList.add(ok ? 'right' : 'wrong');
        box.querySelector(`button[data-o="${q.answer}"]`).classList.add('right');
        if (q.why) { const w = box.querySelector('.why'); w.textContent = q.why; w.hidden = false; }
        if (answered === c.questions.length) {
          const sc = el.querySelector('.score'); sc.textContent = `Score: ${right} of ${c.questions.length}`; sc.hidden = false;
          if (desk && desk.quizScore) desk.quizScore(c.title, right, c.questions.length);
        }
      }));
    });
  }

  function addCard(c) {
    const el = document.createElement('section');
    el.className = 'card ' + c.type;
    if (c.k) el.dataset.k = c.k;
    el.innerHTML = `<header><span class="dot"></span><span class="t">${esc(c.title)}</span><button type="button" aria-label="Close">×</button></header><div class="body">${cardHtml(c)}</div>`;
    el.querySelector('header button').addEventListener('click', () => { el.remove(); update(); });
    const img = el.querySelector('img');
    if (img) img.addEventListener('error', () => { el.remove(); update(); });      // a picture that does not load goes
    if (c.type === 'quiz') wireQuiz(el, c);
    if (c.type === 'buttons') el.querySelectorAll('button[data-b]').forEach((btn) => btn.addEventListener('click', () => {
      const b = c.items[Number(btn.dataset.b)];
      if (!b || !desk) return;
      if (b.open) desk.openLink(b.open);
      else if (b.copy) { try { navigator.clipboard.writeText(b.copy); btn.textContent = 'Copied ✓'; } catch (_) {} return; }
      else if (b.ask) desk.ask(b.ask);
      el.remove(); update();
    }));
    el.querySelectorAll('a[data-url]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); if (desk && desk.openLink) desk.openLink(a.dataset.url); }));
    drag(el);
    cardsEl.appendChild(el);
  }

  // Cards can be dragged anywhere by their title bar.
  function drag(el) {
    const head = el.querySelector('header');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      el.style.position = 'fixed'; el.style.width = r.width + 'px'; el.style.left = r.left + 'px'; el.style.top = r.top + 'px';
      document.body.appendChild(el); el.classList.add('dragging'); head.setPointerCapture(e.pointerId);
      const move = (ev) => { el.style.left = (ev.clientX - dx) + 'px'; el.style.top = (ev.clientY - dy) + 'px'; };
      const up = () => { el.classList.remove('dragging'); head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
  }

  function update() {
    const n = document.querySelectorAll('.card').length + pointsEl.children.length + (typeof marksSvg !== 'undefined' ? marksSvg.children.length : 0);
    $('count').textContent = String(n);
    if (!n && !$('caption').textContent) capWrap.hidden = true;
  }
  function clearAll() {
    document.querySelectorAll('.card').forEach((c) => c.remove());
    pointsEl.innerHTML = ''; marksSvg.innerHTML = ''; $('caption').textContent = ''; capWrap.hidden = true; bubble.hidden = true;
    try { speechSynthesis.cancel(); } catch (_) {}
    update();
  }
  $('clear').addEventListener('click', clearAll);

  function showBubble(text, buddy) {
    clearTimeout(bubbleTimer);
    if (!text || !buddy) { bubble.hidden = true; return; }
    bubble.textContent = '';
    bubble.hidden = false;
    const left = buddy.x + buddy.width + 12 + 300 > window.innerWidth;
    bubble.classList.toggle('left', left);
    bubble.style.top = Math.max(8, buddy.y + buddy.height * 0.25) + 'px';
    bubble.style.left = left ? '' : (buddy.x + buddy.width + 10) + 'px';
    bubble.style.right = left ? (window.innerWidth - buddy.x + 10) + 'px' : '';
    const words = String(text).slice(0, 160); let i = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const type = () => { bubble.textContent = words.slice(0, i += 2); if (i < words.length && !reduced) bubbleTimer = setTimeout(type, 28); else { bubble.textContent = words; bubbleTimer = setTimeout(() => { bubble.hidden = true; }, 6000 + words.length * 60); } };
    type();
  }

  // Words streaming in: the bubble shows the latest of them, without the typing effect.
  function partial(d) {
    if (!d || !d.text || !d.buddy) return;
    clearTimeout(bubbleTimer);
    const b = d.buddy, left = b.x + b.width + 12 + 300 > window.innerWidth;
    bubble.hidden = false; bubble.classList.toggle('left', left);
    bubble.style.top = Math.max(8, b.y + b.height * 0.25) + 'px';
    bubble.style.left = left ? '' : (b.x + b.width + 10) + 'px';
    bubble.style.right = left ? (window.innerWidth - b.x + 10) + 'px' : '';
    bubble.textContent = (d.text.length >= 160 ? '…' : '') + d.text;
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, 15000);
  }
  if (desk && desk.onOverlayPartial) desk.onOverlayPartial(partial);

  function speak(text) {
    try {
      if (!text || !('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1; u.pitch = 1;
      speechSynthesis.speak(u);
    } catch (_) {}
  }

  // Ink marks: drawn one after another (a beat each), like a teacher at a whiteboard; they fade after a while.
  const marksSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); marksSvg.id = 'marks'; document.body.appendChild(marksSvg);
  let markBeat = 0;
  // "Make that red", "change the label", "remove the arrow": edits by the id each card and mark carries.
  function editOne(e) {
    const el = document.querySelector('[data-k="' + e.target + '"]');
    if (!el) return;
    if (e.remove) { el.remove(); update(); return; }
    if (e.color) {
      if (el.tagName.toLowerCase() === 'g') el.querySelectorAll('path:not(.spot), circle').forEach((p) => { p.style.stroke = e.color; if (p.tagName === 'circle') p.style.fill = e.color; });
      else { el.style.borderColor = e.color; el.style.boxShadow = '0 0 0 1px ' + e.color + ', 0 8px 28px rgba(0,0,0,.35)'; }
    }
    if (e.text) { const t = el.querySelector('text, header .t'); if (t) t.textContent = e.text; }
    el.animate && el.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 400 });
  }

  function drawMark(m) {
    const W = window.innerWidth, H = window.innerHeight, NS = 'http://www.w3.org/2000/svg';
    const x = m.x * W, y = m.y * H, w = m.w * W, h = m.h * H;
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'mk mk-' + m.kind); if (m.k) g.setAttribute('data-k', m.k);
    const path = (d) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); g.appendChild(p); return p; };
    const wob = (v) => v + (Math.random() - 0.5) * 3;                     // a hand-drawn wobble
    if (m.kind === 'circle') { const rx = w / 2 + 10, ry = h / 2 + 8, cx = x + w / 2, cy = y + h / 2; let d = ''; for (let i = 0; i <= 26; i++) { const a = (i / 24) * Math.PI * 2 - 0.4; d += (i ? 'L' : 'M') + wob(cx + rx * Math.cos(a)) + ' ' + wob(cy + ry * Math.sin(a)); } path(d); }
    else if (m.kind === 'box') path(`M${wob(x - 6)} ${wob(y - 6)} L${wob(x + w + 6)} ${wob(y - 6)} L${wob(x + w + 6)} ${wob(y + h + 6)} L${wob(x - 6)} ${wob(y + h + 6)} Z`);
    else if (m.kind === 'underline') path(`M${x} ${wob(y + h + 4)} Q${x + w / 2} ${wob(y + h + 9)} ${x + w} ${wob(y + h + 3)}`);
    else if (m.kind === 'arrow') { const x2 = m.x2 * W, y2 = m.y2 * H, a = Math.atan2(y2 - y, x2 - x); path(`M${x} ${y} Q${(x + x2) / 2 + 20} ${(y + y2) / 2 - 20} ${x2} ${y2}`); path(`M${x2 - 16 * Math.cos(a - 0.45)} ${y2 - 16 * Math.sin(a - 0.45)} L${x2} ${y2} L${x2 - 16 * Math.cos(a + 0.45)} ${y2 - 16 * Math.sin(a + 0.45)}`); }
    else if (m.kind === 'tick') path(`M${x} ${y + h * 0.55} L${x + w * 0.35} ${y + h} L${x + w} ${y}`);
    else if (m.kind === 'cross') { path(`M${x} ${y} L${x + w} ${y + h}`); path(`M${x + w} ${y} L${x} ${y + h}`); }
    else if (m.kind === 'spotlight') {
      const r = document.createElementNS(NS, 'path');
      r.setAttribute('d', `M0 0H${W}V${H}H0Z M${x - 8} ${y - 8}v${h + 16}h${w + 16}v${-(h + 16)}Z`); r.setAttribute('fill-rule', 'evenodd'); r.setAttribute('class', 'spot'); g.appendChild(r);
    }
    if (m.kind === 'number' || m.kind === 'label') {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', m.kind === 'number' ? x : x + w + 10); t.setAttribute('y', m.kind === 'number' ? y : y + h / 2 + 6);
      t.textContent = m.kind === 'number' ? String(m.n) : m.text;
      if (m.kind === 'number') { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', x); c.setAttribute('cy', y - 6); c.setAttribute('r', 15); g.appendChild(c); t.setAttribute('text-anchor', 'middle'); }
      g.appendChild(t);
    }
    g.querySelectorAll('path:not(.spot)').forEach((p) => { const L = p.getTotalLength ? p.getTotalLength() : 400; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; });
    marksSvg.appendChild(g); update(); if (capWrap.hidden) capWrap.hidden = false;
    requestAnimationFrame(() => g.classList.add('drawn'));
    setTimeout(() => { g.classList.add('fade'); setTimeout(() => { g.remove(); update(); }, 1200); }, 25000);
  }

  function show(data) {
    markBeat = 0;
    // Cards go on the side away from where you are working (the cursor), so they never cover it.
    if (data.side === 'right') { cardsEl.style.left = 'auto'; cardsEl.style.right = '18px'; } else if (data.side === 'left') { cardsEl.style.right = 'auto'; cardsEl.style.left = '18px'; }
    (data.cards || []).forEach((c) => {
      if (c.type === 'edit') { editOne(c); return; }
      if (c.type === 'mark') { const m = c; setTimeout(() => drawMark(m), 650 * markBeat++); return; }
      if (c.type === 'point') {
        const p = document.createElement('div');
        p.className = 'pt'; p.style.left = (c.x * 100) + '%'; p.style.top = (c.y * 100) + '%';
        p.innerHTML = c.label ? `<span>${esc(c.label)}</span>` : '';
        pointsEl.appendChild(p);
        setTimeout(() => { p.remove(); update(); }, 20000);
      } else addCard(c);
    });
    while (document.querySelectorAll('.card').length > 6) document.querySelector('.card').remove();   // never a wall of cards
    if (data.caption) { $('caption').textContent = data.caption; capWrap.hidden = false; }
    showBubble(data.bubble, data.buddy);
    if (data.speak) speak(data.speakText || data.caption);
    update();
  }

  // Click-through except over the cards and the caption.
  document.addEventListener('mousemove', (e) => {
    const over = !!(e.target.closest && e.target.closest('.card, #captionWrap, #agents .agent'));
    if (over !== interactive) { interactive = over; if (desk) desk.overlayInteractive(over); }
  });

  // The live checklist while Assimilis does things: one card, updated in place (todo, doing, done, failed, skipped).
  function steps(data) {
    let el = document.getElementById('runSteps');
    if (!data) { if (el) { el.remove(); update(); } return; }      // a finished task's checklist goes away
    if (!el) {
      el = document.createElement('section'); el.id = 'runSteps'; el.className = 'card steps';
      el.innerHTML = '<header><span class="dot"></span><span class="t"></span><button type="button" aria-label="Close">×</button></header><div class="body"><ol></ol></div>';
      el.querySelector('header button').addEventListener('click', () => { el.remove(); update(); });
      drag(el); cardsEl.prepend(el);
    }
    el.querySelector('.t').textContent = String(data.title || 'steps').slice(0, 40);
    const mark = { todo: '·', doing: '›', done: '✓', failed: '✗', skipped: '–' };
    el.querySelector('ol').innerHTML = (data.items || []).slice(0, 12).map((it) =>
      `<li class="${esc(it.state)}"><b>${mark[it.state] || '·'}</b> ${esc(it.text)}</li>`).join('');
    update();
  }

  // Ask about an area: dim the screen, drag a box, send its corners (Esc or Cancel: nothing).
  function pick() {
    const veil = document.createElement('div'); veil.id = 'pickVeil';
    veil.innerHTML = '<div class="pick-banner">Drag a box around what you want to ask about <button type="button">Cancel</button></div><div class="pick-box" hidden></div>';
    document.body.appendChild(veil);
    const box = veil.querySelector('.pick-box');
    let start = null;
    const done = (rect) => { veil.remove(); if (desk) desk.areaPicked(rect); };
    veil.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); done(null); });
    veil.addEventListener('pointerdown', (e) => { if (e.target.tagName === 'BUTTON') return; start = { x: e.clientX, y: e.clientY }; veil.setPointerCapture(e.pointerId); box.hidden = false; });
    veil.addEventListener('pointermove', (e) => {
      if (!start) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - start.x) + 'px', height: Math.abs(e.clientY - start.y) + 'px' });
    });
    veil.addEventListener('pointerup', (e) => {
      if (!start) return;
      const rect = { x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY), w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y) };
      done(rect.w >= 8 && rect.h >= 8 ? rect : null);
    });
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', esc); if (veil.isConnected) done(null); } });
  }

  // Listening (hold-to-talk): record, show level bars by the character, report a pause in hands-free mode.
  let rec = null, recStream = null, recChunks = [], recSend = true, levelRaf = 0, listenWatch = 0, heardVoiceAt = 0, startedAt = 0, listenCtx = null;
  const listenEl = document.createElement('div'); listenEl.id = 'listening'; listenEl.hidden = true;
  listenEl.innerHTML = '<span class="mic"></span><span class="bars"><i></i><i></i><i></i><i></i><i></i></span><span class="lt">Listening…</span>';
  document.body.appendChild(listenEl);
  function stopListenTimers() {
    cancelAnimationFrame(levelRaf); levelRaf = 0;
    if (listenWatch) { clearInterval(listenWatch); listenWatch = 0; }
    if (listenCtx) { try { listenCtx.close(); } catch (_) {} listenCtx = null; }
  }
  async function startListening(data) {
    if (rec) return;
    try { recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (_) { $('caption').textContent = 'The microphone is blocked. Allow it for Assimilis in your system settings.'; capWrap.hidden = false; return; }
    try { speechSynthesis.cancel(); } catch (_) {}
    recChunks = []; recSend = true; startedAt = performance.now(); heardVoiceAt = 0;
    rec = new MediaRecorder(recStream);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
    rec.onstop = () => {
      stopListenTimers(); listenEl.hidden = true;
      if (recStream) { recStream.getTracks().forEach((t) => t.stop()); recStream = null; }
      const mime = (rec && rec.mimeType) || 'audio/webm';
      const blob = new Blob(recChunks, { type: mime });
      const send = recSend; rec = null;
      if (!send || blob.size < 1200) return;
      const fr = new FileReader();
      fr.onload = () => { if (desk) desk.voiceAudio(String(fr.result).split(',')[1] || '', blob.type); };
      fr.readAsDataURL(blob);
    };
    rec.start();
    const b = data && data.buddy;
    listenEl.style.left = (b ? b.x + b.width + 8 : window.innerWidth / 2 - 80) + 'px';
    listenEl.style.top = (b ? b.y + b.height * 0.35 : window.innerHeight - 120) + 'px';
    listenEl.querySelector('.lt').textContent = data && data.free ? 'Listening… (stops when you pause)' : 'Listening… (let go to send)';
    listenEl.hidden = false;
    // Level bars and pause/silence detection (rAF + interval fallback in case rAF is throttled).
    const ctx = new AudioContext(); listenCtx = ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const src = ctx.createMediaStreamSource(recStream); const an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
    const buf = new Uint8Array(an.fftSize); const bars = listenEl.querySelectorAll('.bars i');
    const free = !!(data && data.free);
    const checkSilence = () => {
      if (!rec) return false;
      const now = performance.now();
      if (free && heardVoiceAt && now - heardVoiceAt > 1500) { if (desk) desk.voiceSilence(); stopListening({ send: true }); return true; }
      if (free && !heardVoiceAt && now - startedAt > 8000) { if (desk) desk.voiceSilence(); stopListening({ send: false }); return true; }
      return false;
    };
    const loop = () => {
      if (!rec) return;
      an.getByteTimeDomainData(buf);
      let peak = 0; for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
      const lvl = Math.min(1, peak / 60);
      bars.forEach((el, i) => { el.style.height = (4 + Math.round(lvl * (10 + i * 3))) + 'px'; });
      if (lvl > 0.12) heardVoiceAt = performance.now();
      if (checkSilence()) return;
      levelRaf = requestAnimationFrame(loop);
    };
    listenWatch = setInterval(checkSilence, 250);
    loop();
  }
  function stopListening(data) {
    stopListenTimers();
    listenEl.hidden = true;
    if (!rec) return;
    recSend = !!(data && data.send);
    if (rec.state !== 'inactive') rec.stop();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (rec || !listenEl.hidden)) {
      stopListening({ send: false });
      if (desk && desk.voiceSilence) desk.voiceSilence();
    }
  });

  // Background agents: one row each in the bottom-right corner (working · done · stopped). Click a finished one to
  // read its report; × stops a working one.
  const agentsEl = document.createElement('div'); agentsEl.id = 'agents'; document.body.appendChild(agentsEl);
  function agentsShow(list) {
    agentsEl.innerHTML = (list || []).map((a) => `<div class="agent ${esc(a.state)}" data-id="${esc(a.id)}"><span class="st">${a.state === 'working' ? '<i></i>' : a.state === 'done' ? '✓' : '✗'}</span><span class="nm">${esc(a.title)}</span><span class="tm">${a.state === 'working' ? esc(String(a.mins)) + ' min' : a.state === 'done' ? 'read report' : 'stopped'}</span>${a.state === 'working' ? '<button type="button" aria-label="Stop">×</button>' : ''}</div>`).join('');
    agentsEl.querySelectorAll('.agent').forEach((row) => row.addEventListener('click', () => { if (desk) desk.openAgent(row.dataset.id); }));
  }

  // Circle while talking: the glowing line follows the mouse; a closed loop snaps shut with a glow, then fades.
  const NS = 'http://www.w3.org/2000/svg';
  const inkSvg = document.createElementNS(NS, 'svg'); inkSvg.id = 'ink'; const inkPath = document.createElementNS(NS, 'polyline');
  inkSvg.appendChild(inkPath); document.body.appendChild(inkSvg);
  let inkFade = 0;
  function inkDraw(pts) {
    clearTimeout(inkFade); inkSvg.classList.remove('done', 'closed');
    inkPath.setAttribute('points', (pts || []).map((p) => p.x + ',' + p.y).join(' '));
  }
  function inkDone(d) {
    inkSvg.classList.add('done'); if (d && d.closed) inkSvg.classList.add('closed');
    inkFade = setTimeout(() => inkPath.setAttribute('points', ''), 2500);
  }

  // Voice: natural clips play in order; the PC's voice is the backup; Esc or a new answer stops it.
  const queue = []; let playing = null, speakingNow = false;
  function setSpeaking(on) { if (on !== speakingNow) { speakingNow = on; if (desk && desk.speaking) desk.speaking(on); } }
  function playNext() {
    if (playing || !queue.length) { if (!playing && !queue.length) setSpeaking(false); return; }
    const item = queue.shift();
    const a = new Audio(item.url); playing = a; setSpeaking(true);
    const done = () => { if (playing === a) { playing = null; playNext(); } };
    // A clip that cannot play is said by the PC's voice instead, never skipped in silence.
    const failed = (why) => { if (playing !== a) return; report('clip', why); playing = null; if (item.text) voiceSay(item.text); playNext(); };
    a.onended = done; a.onerror = () => failed('the audio could not be decoded');
    a.play().then(() => report('clip', 'ok')).catch((e) => failed('the computer blocked playback (' + ((e && e.name) || 'error') + ')'));
  }
  const report = (kind, result) => { try { if (desk && desk.voiceResult) desk.voiceResult(kind, result); } catch (_) {} };
  let voiceCount = 0;
  function voicePlay(v) {
    const item = typeof v === 'string' ? { url: v, text: '' } : (v || {});
    if (typeof item.url === 'string' && item.url.startsWith('data:audio/')) { voiceCount++; queue.push(item); playNext(); }
    else if (item.text) voiceSay(item.text);
  }
  // The PC's own voice: the persona's language, its preferred names first, natural/online voices before old ones.
  let prefer = { lang: 'en-GB', names: null };
  function pickVoice() {
    const vs = speechSynthesis.getVoices();
    const lang = (v) => String(v.lang || '').toLowerCase().replace('_', '-').startsWith(prefer.lang.toLowerCase());
    const nat = (v) => /natural|neural|online|premium|enhanced/i.test(v.name);
    const named = (v) => prefer.names && prefer.names.test(v.name);
    return vs.find((v) => lang(v) && named(v) && nat(v)) || vs.find((v) => lang(v) && nat(v)) || vs.find((v) => lang(v) && named(v))
      || vs.find((v) => lang(v)) || vs.find((v) => /^en/i.test(v.lang) && nat(v)) || vs.find((v) => v.default) || null;
  }
  function voiceSay(v) {
    const item = typeof v === 'string' ? { text: v } : (v || {});
    if (item.lang) { let re = null; try { re = item.names ? new RegExp(item.names, 'i') : null; } catch (_) {} prefer = { lang: String(item.lang).slice(0, 10), names: re }; }
    const text = item.text;
    try {
      if (!('speechSynthesis' in window)) { report('pc', 'this computer has no speech voice'); return; }
      const u = new SpeechSynthesisUtterance(String(text || '').slice(0, 1200));
      const pick = pickVoice();
      if (pick) { u.voice = pick; u.lang = pick.lang; }
      u.rate = 0.97;
      u.onstart = () => { setSpeaking(true); report('pc', 'ok' + (pick ? ' (' + pick.name + ')' : '')); };
      u.onend = () => setSpeaking(false);
      u.onerror = (e) => { setSpeaking(false); report('pc', 'failed (' + ((e && e.error) || 'error') + ')'); };
      speechSynthesis.speak(u);
    } catch (e) { report('pc', 'failed'); }
  }
  function voiceHush() {
    queue.length = 0; if (playing) { try { playing.pause(); } catch (_) {} playing = null; }
    try { speechSynthesis.cancel(); } catch (_) {}
    setSpeaking(false);
  }

  window.__overlay = { voiceCount: () => voiceCount, show, clearAll, steps, pick, voicePlay, voiceSay, voiceHush, startListening, stopListening, agentsShow, inkDraw, inkDone, count: () => document.querySelectorAll('.card').length };
  if (desk) { desk.onOverlayShow(show); desk.onOverlayClear(clearAll); if (desk.onOverlaySteps) desk.onOverlaySteps(steps); if (desk.onOverlayPick) desk.onOverlayPick(pick); if (desk.onVoicePlay) { desk.onVoicePlay(voicePlay); desk.onVoiceSay(voiceSay); desk.onVoiceHush(voiceHush); } if (desk.onAgents) desk.onAgents(agentsShow); if (desk.onInk) { desk.onInk(inkDraw); desk.onInkDone(inkDone); } if (desk.onVoiceStart) { desk.onVoiceStart(startListening); desk.onVoiceStop(stopListening); } }
})();
