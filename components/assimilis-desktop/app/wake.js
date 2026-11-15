// The wake word ("Hey Assimilis"), on this computer only: a small offline speech model listens for the phrase and
// nothing else (a tiny grammar), and never keeps what it hears. Paused while Assimilis is busy or speaking.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const PHRASES = ['hey assimilis', 'assimilis', 'hey assimilate', 'okay assimilis', '[unk]'];
  let paused = false, lastWake = 0, ready = false;
  window.__wake = { ready: () => ready };

  function heard(text) {
    const t = String(text || '').toLowerCase();
    if (!/assimil(is|ate)/.test(t)) return;
    const now = Date.now();
    if (now - lastWake < 4000 || paused) return;                    // one wake at a time
    lastWake = now;
    if (desk) desk.wakeHeard();
  }

  async function start() {
    try {
      const model = await window.Vosk.createModel('assimilis-model://model/model.tar.gz');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).catch(() => null);
      ready = true;
      if (desk) desk.wakeReady(!!stream);
      if (!stream) return;
      const ctx = new AudioContext();
      const rec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(PHRASES));
      rec.on('result', (m) => heard(m && m.result && m.result.text));
      rec.on('partialresult', (m) => heard(m && m.result && m.result.partial));
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => { if (!paused) { try { rec.acceptWaveform(e.inputBuffer); } catch (_) {} } };
      src.connect(node); node.connect(ctx.destination);
    } catch (e) {
      if (desk) desk.wakeReady(false, String((e && e.message) || e));
    }
  }
  if (desk) { desk.onWakePause((p) => { paused = !!p; }); }
  start();
})();
