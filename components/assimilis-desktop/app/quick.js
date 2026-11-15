// The quick box: type (or hold the mic and talk), Enter asks the World, the answer shows underneath.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const $ = (id) => document.getElementById(id);
  const q = $('q'), form = $('form'), mic = $('mic'), status = $('status'), answer = $('answer'), card = $('card');
  let busy = false, rec = null, chunks = [], stream = null, holding = false, areaMode = false;

  const fit = () => {
    q.style.height = 'auto';
    q.style.height = Math.min(140, q.scrollHeight) + 'px';
    if (desk) desk.setQuickHeight(card.getBoundingClientRect().height + 18);
  };
  const say = (text) => { status.textContent = text || ''; fit(); };

  if (desk && desk.onPartial) desk.onPartial((t) => { if (busy && t) { say(''); answer.textContent = t; answer.hidden = false; fit(); } });
  async function send(byVoice) {
    const text = q.value.trim();
    if ((!text && !areaMode) || busy || !desk) return;
    areaMode = false;
    busy = true;
    say('Thinking…');
    answer.hidden = true; answer.textContent = '';
    const res = await desk.ask(text, { voice: byVoice === true }).catch((e) => ({ ok: false, error: String(e) }));
    busy = false;
    if (res && res.ok) { q.value = ''; say(res.cards ? 'More on your screen: ' + res.cards + ' card' + (res.cards === 1 ? '' : 's') + '.' : ''); answer.textContent = res.answer; answer.hidden = false; }
    else say((res && res.error) || 'Something went wrong.');
    fit();
  }

  // ---- Voice: record here, transcribe on the Assimilis server, then ask. ----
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
      send(true);                                   // asked by voice: the answer is spoken too
    };
    rec.start();
    mic.setAttribute('aria-pressed', 'true');
    if (byHold && !holding) { setTimeout(stopTalking, 250); return; }   // let go while the mic was starting
    say('Listening… let go (or press the talk shortcut again) to ask');
  }
  function stopTalking() { if (rec && rec.state !== 'inactive') rec.stop(); }

  mic.addEventListener('pointerdown', (e) => { e.preventDefault(); holding = true; mic.setPointerCapture(e.pointerId); startTalking(true); });
  mic.addEventListener('pointerup', () => { holding = false; stopTalking(); });
  mic.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); rec ? stopTalking() : startTalking(); } });

  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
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
      q.focus(); q.select(); fit();
      areaMode = !!(opts && opts.area);
      if (areaMode) say('The area is attached. Ask about it, or press Enter to have it explained.');
      if (opts && opts.listen) { if (rec) stopTalking(); else startTalking(); }
    });
    desk.settings().then((s) => {
      if (s && s.shortcuts) $('hint').textContent = `Enter to ask · Esc closes or stops · ${s.shortcuts.talk.replace('CommandOrControl', 'Ctrl')} to talk · drag the top bar to move`;
    });
  }
  fit();
})();
