// The wake word ("Hey Assimilis"), on this computer only: a small offline speech model listens for the phrase and
// nothing else (a tiny grammar), and never keeps what it hears. Paused while Assimilis is busy or speaking.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const PHRASES = ['hey assimilis', 'assimilis', 'hey assimilate', 'okay assimilis', '[unk]'];
  let paused = false, lastWake = 0, ready = false, dictation = null, dictText = [], hits = [];
  const wakeOn = new URLSearchParams(location.search).get('wake') === '1';

  function heard(text, now) {
    const t = String(text || '').toLowerCase();
    const matches = t.match(/assimil(is|ate)/g);
    if (!matches || !matches.length) return false;
    const at = typeof now === 'number' ? now : Date.now();
    if (!wakeOn || paused || at - lastWake < 4000) return false;
    hits = hits.filter((ts) => at - ts <= 1500);
    for (let i = 0; i < matches.length; i++) hits.push(at);
    if (hits.length < 2) return false;
    hits = [];
    lastWake = at;
    if (desk) desk.wakeHeard();
    return true;
  }
  window.__wake = { ready: () => ready, testHeard: heard };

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
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => {
        if (dictation) { try { dictation.acceptWaveform(e.inputBuffer); } catch (_) {} }   // offline speech-to-text
        if (!paused && wakeOn) { try { rec.acceptWaveform(e.inputBuffer); } catch (_) {} }
      };
      // Offline speech-to-text while you hold the talk keys (used when the server cannot transcribe).
      if (desk && desk.onDictate) desk.onDictate((cmd) => {
        if (cmd === 'start') {
          if (dictation) { try { dictation.remove(); } catch (_) {} }
          dictText = [];
          dictation = new model.KaldiRecognizer(ctx.sampleRate);
          dictation.on('result', (m) => { const t = m && m.result && m.result.text; if (t) dictText.push(t); });
        } else if (cmd === 'stop' && dictation) {
          const d = dictation; dictation = null;
          d.on('result', (m) => { const t = m && m.result && m.result.text; if (t) dictText.push(t); });
          try { d.retrieveFinalResult(); } catch (_) {}
          setTimeout(() => { if (desk.dictated) desk.dictated(dictText.join(' ').trim()); try { d.remove(); } catch (_) {} }, 600);
        }
      });
      src.connect(node); node.connect(ctx.destination);
    } catch (e) {
      if (desk) desk.wakeReady(false, String((e && e.message) || e));
    }
  }
  if (desk) { desk.onWakePause((p) => { paused = !!p; }); }
  start();
})();
