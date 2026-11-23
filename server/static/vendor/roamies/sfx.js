// Copyright (c) 2026 wearecyberrock — MIT License (adapted from wearecyberrock/clean-r-2 showcase/roamies/sfx.js)
// Tiny chiptune/HUD sound kit, synthesised live with Web Audio. Silent until the first click or key press.
(() => {
  const R = (window.Roamie ??= {});
  window.AssimilisRoamies ??= R;
  const KEY = 'assimilis-roamie-sound';
  const NOTE = { C5: 523.25, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568 };
  const GAP = { hop: 0.12, stomp: 0.2, bonk: 0.14, pip: 0.08, snore: 1, blip: 0.05, tick: 0.2, key: 0.03, scribble: 0.06, ping: 0.08 };
  let live = null, enabled = true, unlocked = false;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch {}
  const last = {};

  const rig = (ac, dest) => {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 4800; lp.Q.value = 0.4;
    const out = ac.createGain();
    out.gain.value = 0.22;
    out.connect(lp); lp.connect(dest);
    const pulse = (duty) => {
      const n = 32, re = new Float32Array(n + 1), im = new Float32Array(n + 1);
      for (let k = 1; k <= n; k++) re[k] = (2 * Math.sin(Math.PI * k * duty)) / (Math.PI * k);
      return ac.createPeriodicWave(re, im);
    };
    const nb = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const ch = nb.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    return { ac, out, p25: pulse(0.25), p12: pulse(0.125), noise: nb };
  };

  const tone = (X, t, { wave = 'triangle', f0, f1, dur, vol = 0.4, attack = 0.004, steps = 0, vib = 0, vibRate = 12 }) => {
    const { ac, out } = X;
    const o = ac.createOscillator();
    if (wave === 'p25') o.setPeriodicWave(X.p25); else if (wave === 'p12') o.setPeriodicWave(X.p12); else o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    if (f1) {
      if (steps) for (let i = 1; i <= steps; i++) o.frequency.setValueAtTime(f0 + ((f1 - f0) * i) / steps, t + (dur * 0.8 * i) / steps);
      else o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    }
    if (vib) {
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = vibRate; lg.gain.value = vib;
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  };
  const hiss = (X, t, { dur, vol = 0.3, type = 'bandpass', f0 = 1200, f1, q = 1 }) => {
    const { ac, out } = X;
    const s = ac.createBufferSource(); s.buffer = X.noise;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t); s.stop(t + dur + 0.05);
  };

  const SOUNDS = {
    boop: (X, t) => { tone(X, t, { wave: 'p25', f0: 760, f1: 1140, dur: 0.07, vol: 0.45 }); tone(X, t + 0.06, { wave: 'p25', f0: 1520, dur: 0.05, vol: 0.25 }); },
    grab: (X, t) => tone(X, t, { f0: 480, f1: 880, dur: 0.09, vol: 0.5 }),
    pip: (X, t) => tone(X, t, { f0: 1400, dur: 0.035, vol: 0.18 }),
    whoosh: (X, t) => hiss(X, t, { dur: 0.22, vol: 0.32, f0: 2400, f1: 500, q: 1.2 }),
    wave: (X, t) => { tone(X, t, { wave: 'p12', f0: NOTE.C6, dur: 0.07, vol: 0.32 }); tone(X, t + 0.085, { wave: 'p12', f0: NOTE.E6, dur: 0.11, vol: 0.32 }); },
    hype: (X, t) => { [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => tone(X, t + i * 0.06, { wave: 'p25', f0: f, dur: 0.055, vol: 0.28 })); tone(X, t + 0.26, { f0: NOTE.G6, dur: 0.06, vol: 0.18 }); },
    pop: (X, t) => { tone(X, t, { wave: 'sine', f0: 380, f1: 900, dur: 0.07, vol: 0.32 }); tone(X, t + 0.03, { f0: 1300, dur: 0.03, vol: 0.1 }); },
    poof: (X, t) => { hiss(X, t, { dur: 0.16, vol: 0.12, f0: 3200, f1: 900, q: 0.8 }); tone(X, t, { wave: 'sine', f0: 700, f1: 300, dur: 0.1, vol: 0.12 }); },
    tick: (X, t) => tone(X, t, { wave: 'sine', f0: 1800, dur: 0.02, vol: 0.06 }),
    toolstart: (X, t) => { tone(X, t, { wave: 'p12', f0: 990, dur: 0.035, vol: 0.14 }); tone(X, t + 0.04, { wave: 'p12', f0: 1320, dur: 0.04, vol: 0.12 }); },
    done: (X, t) => { tone(X, t, { wave: 'p25', f0: NOTE.E6, dur: 0.06, vol: 0.18 }); tone(X, t + 0.07, { wave: 'p25', f0: NOTE.A5 * 2, dur: 0.12, vol: 0.18 }); },
    error: (X, t) => { tone(X, t, { wave: 'p25', f0: 392, dur: 0.09, vol: 0.18 }); tone(X, t + 0.1, { wave: 'p25', f0: 311, dur: 0.16, vol: 0.18 }); },
    page: (X, t) => hiss(X, t, { dur: 0.12, vol: 0.18, f0: 4200, f1: 1800, q: 0.7 }),
    scribble: (X, t) => hiss(X, t, { dur: 0.05, vol: 0.07, f0: 5000, q: 2 }),
    ping: (X, t) => tone(X, t, { wave: 'sine', f0: 1760, f1: 1900, dur: 0.06, vol: 0.1 }),
    listen: (X, t) => { tone(X, t, { wave: 'sine', f0: 660, dur: 0.07, vol: 0.16 }); tone(X, t + 0.07, { wave: 'sine', f0: 990, dur: 0.1, vol: 0.16 }); },
    heard: (X, t) => { tone(X, t, { wave: 'p12', f0: 1320, dur: 0.04, vol: 0.12 }); tone(X, t + 0.05, { wave: 'p12', f0: 1760, dur: 0.06, vol: 0.12 }); },
    materialize: (X, t) => {
      hiss(X, t, { dur: 0.42, vol: 0.06, f0: 1800, f1: 7000, q: 1.4 });
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(X, t + 0.06 + i * 0.075, { wave: 'sine', f0: f, dur: 0.09, vol: 0.09 }));
    },
    dematerialize: (X, t) => {
      [2093, 1568, 1318.5, 1046.5].forEach((f, i) => tone(X, t + i * 0.07, { wave: 'sine', f0: f, dur: 0.08, vol: 0.08 }));
      hiss(X, t + 0.05, { dur: 0.5, vol: 0.05, f0: 6000, f1: 1500, q: 1.4 });
    },
    expand: (X, t) => { [0, 1, 2].forEach((i) => tone(X, t + i * 0.035, { wave: 'p12', f0: 700 + i * 260, dur: 0.04, vol: 0.14 })); },
  };

  const start = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!live) { const ac = new AC(); live = rig(ac, ac.destination); }
    if (live.ac.state === 'suspended') live.ac.resume().catch(() => {});
    unlocked = true;
  };
  addEventListener('pointerdown', start, { capture: true });
  addEventListener('keydown', start, { capture: true });

  R.sfx = {
    names: Object.keys(SOUNDS),
    play(name, arg) {
      const fn = SOUNDS[name];
      if (!fn || !enabled) return;
      if (!live || !unlocked) return;
      if (live.ac.state !== 'running') { live.ac.resume().catch(() => {}); return; }
      const now = live.ac.currentTime;
      if (now - (last[name] ?? -1) < (GAP[name] ?? 0.09)) return;
      last[name] = now;
      fn(live, now + 0.005, arg);
    },
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {} },
  };
})();
