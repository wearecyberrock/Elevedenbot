// Floating chat window: keeps conversation history, streams replies with a typing animation, and talks to your VPS.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const $ = (id) => document.getElementById(id);
  const q = $('q'), form = $('form'), mic = $('mic'), status = $('status'), answer = $('answer'), card = $('card');
  let busy = false, rec = null, chunks = [], stream = null, holding = false, areaMode = false;
  let typingEl = null, typingBody = null;

  const fit = () => {
    q.style.height = 'auto';
    q.style.height = Math.min(140, q.scrollHeight) + 'px';
    if (desk) desk.setQuickHeight(card.getBoundingClientRect().height + 18);
  };
  const say = (text) => { status.textContent = text || ''; fit(); };
  const scrollBottom = () => { answer.scrollTop = answer.scrollHeight; };

  function labelFor(item) {
    if (item && item.label) return item.label;
    const r = (item && item.role) || 'assistant';
    if (r === 'user') return 'You';
    if (r === 'vps-in') return 'from VPS';
    if (r === 'vps-out') return 'to VPS';
    if (r === 'error') return 'Error';
    return 'Assimilis';
  }

  function makeBubble(item) {
    const wrap = document.createElement('div');
    wrap.className = 'msg ' + String(item.role || 'assistant').replace(/[^a-z0-9-]/gi, '');
    if (item.id) wrap.dataset.id = item.id;
    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    meta.textContent = labelFor(item);
    const body = document.createElement('div');
    body.className = 'msg-body';
    body.textContent = String(item.text || '');
    wrap.append(meta, body);
    return wrap;
  }

  function appendBubble(item) {
    if (!item || !item.text) return;
    if (item.id && answer.querySelector(`[data-id="${CSS.escape(item.id)}"]`)) return;
    if (typingEl && item.role !== 'user' && item.role !== 'vps-in' && item.role !== 'vps-out') hideTyping();
    const node = makeBubble(item);
    if (typingEl && typingEl.parentNode === answer) answer.insertBefore(node, typingEl);
    else answer.append(node);
    answer.hidden = false;
    scrollBottom();
    fit();
  }

  function showTyping() {
    if (!typingEl) {
      typingEl = document.createElement('div');
      typingEl.className = 'msg typing';
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      meta.textContent = 'Assimilis';
      typingBody = document.createElement('div');
      typingBody.className = 'msg-body';
      typingBody.innerHTML = '<span class="typing-dots" aria-label="Thinking"><span></span><span></span><span></span></span>';
      typingEl.append(meta, typingBody);
      answer.append(typingEl);
    }
    answer.hidden = false;
    scrollBottom();
    fit();
  }

  function hideTyping() {
    if (typingEl && typingEl.parentNode) typingEl.remove();
    typingEl = null;
    typingBody = null;
    if (!answer.children.length) answer.hidden = true;
  }

  async function loadHistory() {
    if (!desk || !desk.chatHistory) return;
    const items = await desk.chatHistory().catch(() => []);
    answer.innerHTML = '';
    typingEl = null; typingBody = null;
    for (const item of items || []) {
      if (item && item.text) answer.append(makeBubble(item));
    }
    answer.hidden = !answer.children.length;
    scrollBottom();
    fit();
  }

  // The usage meter and the FULL AUTO chip (refreshed when the box opens and after each answer).
  async function meter() {
    const el = document.getElementById('meter');
    if (!el || !desk || !desk.usage) return;
    const u = await desk.usage().catch(() => null);
    if (!u) { el.textContent = ''; return; }
    const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n || 0));
    el.innerHTML = '';
    if (u.fullAuto) { const b = document.createElement('b'); b.className = 'fa'; b.textContent = 'FULL AUTO'; el.append(b); }
    const t = document.createElement('span');
    t.className = u.level || 'ok';
    t.textContent = 'Today ' + k(u.today.tokens) + ' tokens' + (u.today.cost ? ' · $' + u.today.cost.toFixed(2) : '') + (u.model ? ' · ' + u.model : '');
    t.title = (u.notes || []).join('. ') || ('This month: ' + k(u.month.tokens) + ' tokens');
    el.append(t);
  }

  if (desk && desk.onPartial) {
    desk.onPartial((t) => {
      if (!busy || !t) return;
      say('');
      showTyping();
      if (typingBody) typingBody.textContent = t;
      scrollBottom();
      fit();
    });
  }
  if (desk && desk.onChatAppend) desk.onChatAppend((item) => appendBubble(item));
  if (desk && desk.onChatCleared) desk.onChatCleared(() => { answer.innerHTML = ''; typingEl = null; typingBody = null; answer.hidden = true; say(''); fit(); });

  async function send(byVoice) {
    const text = q.value.trim();
    if ((!text && !areaMode) || busy || !desk) return;
    areaMode = false;
    busy = true;
    q.value = '';
    say('');
    showTyping();
    const res = await desk.ask(text, { voice: byVoice === true }).catch((e) => ({ ok: false, error: String(e) }));
    busy = false;
    hideTyping();
    meter();
    if (res && res.ok) {
      say(res.cards ? 'More on your screen: ' + res.cards + ' card' + (res.cards === 1 ? '' : 's') + '.' : '');
    } else {
      if (res && res.error && !answer.children.length) say(res.error);
      else if (res && res.error) say(res.error);
    }
    fit();
    q.focus();
  }

  async function sendVps() {
    const text = q.value.trim();
    if (!text || busy || !desk || !desk.sendToVps) return;
    busy = true;
    say('Sending to VPS…');
    const res = await desk.sendToVps(text).catch((e) => ({ ok: false, error: String(e) }));
    busy = false;
    if (res && res.ok) { q.value = ''; say('Sent to VPS.'); }
    else say((res && res.error) || 'Could not send to VPS.');
    fit();
    q.focus();
  }

  // ---- Voice: optional mic button ----
  async function startTalking(byHold) {
    if (rec || busy) return;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (_) { say('The microphone is blocked. Allow it for Assimilis in your system settings.'); return; }
    chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      rec = null; mic.setAttribute('aria-pressed', 'false');
      if (blob.size < 800) { say('I did not catch that. Hold the mic while you talk.'); return; }
      say('Listening back…');
      const b64 = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
        fr.readAsDataURL(blob);
      });
      const res = await desk.transcribe(b64, blob.type).catch((e) => ({ ok: false, error: String(e) }));
      if (!res || !res.ok) { say((res && res.error) || 'Could not hear that.'); return; }
      if (!res.text.trim()) { say('I did not catch any words.'); return; }
      q.value = (q.value.trim() ? q.value.trim() + ' ' : '') + res.text.trim();
      fit();
      send(true);
    };
    rec.start();
    mic.setAttribute('aria-pressed', 'true');
    if (byHold && !holding) { setTimeout(stopTalking, 250); return; }
    say('Listening… let go (or press the talk shortcut again) to ask');
  }
  function stopTalking() { if (rec && rec.state !== 'inactive') rec.stop(); }

  mic.addEventListener('pointerdown', (e) => { e.preventDefault(); holding = true; mic.setPointerCapture(e.pointerId); startTalking(true); });
  mic.addEventListener('pointerup', () => { holding = false; stopTalking(); });
  mic.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); rec ? stopTalking() : startTalking(); } });

  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  $('sendVps').addEventListener('click', () => sendVps());
  $('clear').addEventListener('click', async () => { if (desk && desk.clearChat) await desk.clearChat(); q.focus(); });
  q.addEventListener('input', fit);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (rec) { rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); rec = null; mic.setAttribute('aria-pressed', 'false'); say(''); }; rec.stop(); return; }
    if (busy) { desk.stop(); say('Stopped.'); return; }
    desk.hideQuick();
  });
  $('world').addEventListener('click', () => desk.openWorld());
  $('close').addEventListener('click', () => { if (busy) desk.stop(); desk.hideQuick(); });

  if (desk) {
    desk.onQuickOpen((opts) => {
      meter();
      q.focus(); q.select(); fit(); scrollBottom();
      areaMode = !!(opts && opts.area);
      if (areaMode) say('The area is attached. Ask about it, or press Enter to have it explained.');
      if (opts && opts.listen) { if (rec) stopTalking(); else startTalking(); }
    });
    desk.settings().then((s) => {
      if (s && s.shortcuts) $('hint').textContent = `Enter to send · ${s.shortcuts.ask.replace('CommandOrControl', 'Ctrl')} toggles · Esc closes`;
    });
  }
  loadHistory();
  setTimeout(meter, 300);
  fit();
})();
