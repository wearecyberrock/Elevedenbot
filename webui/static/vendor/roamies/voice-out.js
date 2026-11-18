// Copyright (c) 2026 wearecyberrock — MIT License (adapted from wearecyberrock/clean-r-2 showcase/roamies/voice-out.js)
// Plays spoken replies: 16-bit mono PCM chunks (Fish Audio / pre-rendered beats) or decoded AudioBuffers,
// scheduled back to back so a reply plays without gaps or clicks.
// level() returns smoothed RMS loudness; cps() learns speaking speed for synchronized typewriter/annotations.
(() => {
  const R = (window.Roamie ??= {});
  window.AssimilisRoamies ??= R;
  const LEAD = 0.08;
  let ac = null, out = null, meter = null, buf = null, id = null, endAt = 0, live = [], lv = 0;
  let rate = 16, secs = 0;
  const over = new Set();
  const waiters = new Map();
  const isOver = (x) => {
    over.add(x);
    if (over.size > 24) over.delete(over.values().next().value);
    const list = waiters.get(x);
    if (list) {
      waiters.delete(x);
      list.forEach((fn) => { try { fn(); } catch (_) {} });
    }
  };

  const ctx = () => {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch { ac = new AC({ latencyHint: 'interactive' }); }
      out = ac.createGain();
      meter = ac.createAnalyser();
      meter.fftSize = 512;
      buf = new Float32Array(meter.fftSize);
      out.connect(meter);
      meter.connect(ac.destination);
    }
    if (ac.state !== 'running' && typeof ac.resume === 'function') {
      try { ac.resume(); } catch (_) {}
    }
    return ac;
  };

  const pcm = (b64, sampleRate) => {
    const raw = atob(b64), n = raw.length >> 1, f = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
      if (v > 32767) v -= 65536;
      f[i] = v / 32768;
    }
    const b = ac.createBuffer(1, Math.max(1, n), sampleRate || 44100);
    b.getChannelData(0).set(f);
    return b;
  };

  const stop = () => {
    const prevId = id;
    id = null;
    endAt = 0;
    if (ac && live.length) {
      const t = ac.currentTime, old = live;
      live = [];
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + 0.04);
      for (const s of old) { try { s.stop(t + 0.05); } catch {} }
    } else {
      live = [];
    }
    lv = 0;
    if (prevId) isOver(prevId);
  };

  const scheduleBuffer = (a, b, rid) => {
    if (!a || !b) return 0;
    if (rid !== id) { stop(); id = rid; secs = 0; }
    const s = a.createBufferSource();
    s.buffer = b;
    s.connect(out);
    const now = a.currentTime;
    if (!live.length) {
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(1, now);
    }
    const at = Math.max(endAt, now + LEAD);
    s.start(at);
    endAt = at + b.duration;
    secs += b.duration;
    live.push(s);
    s.onended = () => {
      live = live.filter((x) => x !== s);
      if (!live.length && rid && over.has(rid)) {
        const list = waiters.get(rid);
        if (list) {
          waiters.delete(rid);
          list.forEach((fn) => { try { fn(); } catch (_) {} });
        }
      }
    };
    return Math.max(0, (endAt - now) * 1000);
  };

  const play = (m) => {
    const a = ctx();
    if (!a) return 0;
    const b = pcm(m.pcm, m.rate || 44100);
    return scheduleBuffer(a, b, m.id || 'default');
  };

  const playBuffer = (audioBuf, rid) => {
    const a = ctx();
    if (!a) return 0;
    return scheduleBuffer(a, audioBuf, rid || 'default');
  };

  R.voiceOut = {
    ctx,
    handle(m) {
      if (!m) return 0;
      if (m.stop) { stop(); return 0; }
      if (m.end) {
        if (m.id === id && m.chars > 18 && secs > 0.7) {
          rate = Math.min(34, Math.max(9, rate * 0.55 + (m.chars / secs) * 0.45));
        }
        isOver(m.id);
        return 0;
      }
      if (m.pcm) return play(m);
      return 0;
    },
    playBuffer,
    async decodeAudio(bytes) {
      const a = ctx();
      if (!a) return null;
      const ab = bytes instanceof ArrayBuffer ? bytes.slice(0) : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return new Promise((res, rej) => {
        try {
          const p = a.decodeAudioData(ab, res, rej);
          if (p && typeof p.then === 'function') p.then(res, rej);
        } catch (err) { rej(err); }
      });
    },
    playing: () => !!ac && live.length > 0 && ac.currentTime < endAt + 0.05,
    cps: () => rate,
    finished(rid) { return !this.playing() && (!rid || over.has(rid)); },
    waitFinished(rid) {
      if (this.finished(rid)) return Promise.resolve();
      return new Promise((resolve) => {
        const key = rid || id || 'default';
        const check = () => {
          if (this.finished(rid)) resolve();
          else setTimeout(check, 60);
        };
        const arr = waiters.get(key) || [];
        arr.push(check);
        waiters.set(key, arr);
        setTimeout(check, 80);
      });
    },
    level() {
      if (!this.playing() || !meter || !buf) return (lv = 0);
      meter.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const v = Math.min(1, Math.sqrt(sum / buf.length) * 4.2);
      return (lv += (v - lv) * (v > lv ? 0.52 : 0.16));
    },
    stop,
  };
})();
