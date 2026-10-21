// THE SOUND — dark electric (darksynth): a transformer hum, a filtered arp that opens with the percentage,
// a distorted 16th-note bass, four-on-the-floor kick with gated snares, supersaw stabs, electric zaps and
// crackle wherever lightning appears on screen, whooshes + impacts for every flying piece.
//   node song.js            (STEMS=1 also writes out/stem-*.wav, LUFS=-14 sets master loudness)
const path = require('path');
const { SR, Bus, reverb, pingpong, rng, Saw, Sine, SVF, OnePole } = require('./engine/audio/dsp');
const I = require('./engine/audio/instruments');
const MIX = require('./engine/audio/mix');
const U = require('./engine/util');
const { mtof } = require('./engine/music');
const sc = require('./score');
const { T, BEAT, DURATION, m, ev, clock } = sc;

const N = Math.ceil(DURATION * SR);
const bus = () => new Bus(N);
const drums = bus(), bass = bus(), arp = bus(), drone = bus(), lead = bus(), ui = bus(), fx = bus(), elec = bus(), hits = bus();
const verb = bus(), dly = bus();
const SYNC = [ev.done, ev.drop, ev.cap, ev.bottom, ev.agent, ev.shak, ev.land];
const PRE = 0.34; // a piece's flight (film.js uses the same)
const STEP = BEAT / 4;
const HITS_V = [ev.drop, ev.cap, ev.bottom, ev.lock, ev.agent, ev.shak, ev.land]; // where film.js throws lightning

// ---------- custom electric voices ----------
// a buzzy zap: a saw diving in pitch through a resonant band-pass, chopped by a 70 Hz tremolo, saturated
function zap(len, f0, f1, seed = 1) {
  const n = Math.round(len * SR), out = new Float32Array(n), o = new Saw(), f = new SVF(), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = i / n, fr = f0 * Math.pow(f1 / f0, x);
    let v = o.next(fr) * 0.7 + r() * 0.45 * (1 - x);
    v = f.bp(v, Math.min(9000, fr * 2.2), 1.6);
    const trem = 0.55 + 0.45 * (Math.sin((i / SR) * Math.PI * 2 * 70) > 0 ? 1 : 0);
    out[i] = Math.tanh(v * 2.4) * Math.exp(-x * 3.5) * trem * Math.min(1, i / 40);
  }
  return out;
}
// electric crackle: sparse sharp micro-bursts (arcing), high-passed
function crackle(len, density, seed = 3) {
  const n = Math.round(len * SR), out = new Float32Array(n), r = rng(seed), hp = new OnePole();
  for (let i = 0; i < n; i++) {
    if ((r() + 1) / 2 < density / SR) { const amp = 0.3 + 0.7 * ((r() + 1) / 2), dur = Math.round(SR * (0.0008 + 0.004 * ((r() + 1) / 2))); for (let j = 0; j < dur && i + j < n; j++) out[i + j] += r() * amp * Math.exp(-j / (dur * 0.35)); }
    out[i] = hp.hp(out[i], 1800);
  }
  for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / 200, (n - i) / 400);
  return out;
}
// a low transformer hum: 55 Hz saws, filtered, with a slow flicker
function hum(len, seed = 5) {
  const n = Math.round(len * SR), out = new Float32Array(n), a = new Saw(), b = new Saw(), f = new SVF();
  for (let i = 0; i < n; i++) {
    const t = i / SR, fl = 0.75 + 0.25 * U.noise1(t * 6, seed);
    let v = a.next(55) * 0.6 + b.next(110.4) * 0.35;
    v = f.lp(v, 700, 0.9);
    out[i] = Math.tanh(v * 1.8) * fl * Math.min(1, t / 0.8, (len - t) / 0.6);
  }
  return out;
}
// a distorted bass note: two detuned saws + a sine sub, filter envelope, soft attack (so hits stay the sharpest thing)
function dbass(midi, dur, { cut = 520, drive = 2.6 } = {}) {
  const n = Math.round(dur * SR), out = new Float32Array(n), a = new Saw(), b = new Saw(), s = new Sine(), f = new SVF(), hz = mtof(midi);
  for (let i = 0; i < n; i++) {
    const t = i / SR, env = Math.min(1, t / 0.014) * Math.min(1, (dur - t) / 0.03);
    let v = a.next(hz) * 0.5 + b.next(hz * 1.006) * 0.5;
    v = f.lp(v, cut * (1 + 2.5 * Math.exp(-t * 18)), 1.1) + s.next(hz) * 0.5;
    out[i] = Math.tanh(v * drive) * env * 0.6;
  }
  return out;
}

// ---------- the bed: hum + dark drone ----------
drone.addMono(hum(ev.breath, 5), 0, 0.2);
drone.addMono(hum(DURATION - ev.drop, 9), ev.drop, 0.17);
for (const [t0, t1, cut] of [[0, ev.breath, 420], [ev.drop, DURATION, 700]]) {
  for (const n of [m('E2'), m('B2')]) { const { L, R } = I.padNote(n, t1 - t0, { cutoff: cut, attack: 1.0, release: 0.8, detune: 0.15 }); drone.addStereo(L, R, t0, 0.12); }
}

// ---------- the arp: E-minor 16ths whose filter opens with the percentage (and stays open after) ----------
const ARP = [m('E3'), m('B3'), m('G3'), m('E4'), m('F#4'), m('G4'), m('B3'), m('D4')];
clock.eachStep(0, 7, 16, (t, b, s) => {
  if (t < ev.pctStart || (t >= ev.breath && t < ev.drop) || t >= T(7, 0)) return;
  const pct = t < ev.done ? Math.max(0, sc.pctAt(t)) / 100 : 1;
  const c = sc.chordAt(t), shift = c && c.bass % 12 === m('C2') % 12 ? -4 : c && c.bass % 12 === m('B1') % 12 ? -5 : 0;
  const note = ARP[(b * 16 + s) % ARP.length] + shift + (t >= ev.drop ? 12 : 0);
  const x = I.supersaw(note, STEP * 0.9, { detune: 10, cutoff: 500 + 4200 * pct, attack: 0.004, release: 0.05, seed: s });
  arp.addStereo(x.L, x.R, t, 0.055); if (s % 4 === 2) dly.addStereo(x.L, x.R, t, 0.03);
});

// ---------- drums: four-on-the-floor + gated snares ----------
const KK = I.kick({ punch: 1.4, tail: 0.28, seed: 2 }), SN = I.snare({ tone: 0.7, snap: 1.2, decay: 0.16, seed: 4 }), HC = [I.hat(false, 3), I.hat(false, 4)], HO = I.hat(true, 9), CR = I.crash(18);
const gated = I.noiseSweep(0.24, 4500, 2500, { q: 0.6, shape: (x) => (x < 0.85 ? 1 : (1 - x) / 0.15), pink: true, seed: 8 }); // 80s gated-reverb tail
const kicks = [];
clock.eachStep(1, 7, 16, (t, b, s) => {
  if (t >= ev.breath && t < ev.drop) return;
  const intro = t < ev.done;
  if (s % 4 === 0 && (!intro || s % 8 === 0)) { drums.addMono(KK, t, intro ? 0.6 : 0.8); kicks.push(t); }
  if (!intro && (s === 4 || s === 12)) { drums.addMono(SN, t, 0.42); drums.addMono(gated, t, 0.16); verb.addMono(SN, t, 0.1); }
  if (!intro && s % 2 === 1) drums.addMono(HC[s % 4 === 1 ? 0 : 1], t, 0.06, 0.25);
  if (!intro && s % 8 === 6) drums.addMono(HO, t, 0.05, -0.25);
});

// ---------- the bass: distorted 16ths from 100% on, ducked around every hit ----------
clock.eachStep(2, 7, 16, (t, b, s) => {
  if (t >= ev.breath && t < ev.drop) return;
  if (SYNC.some((h) => Math.abs(h - t) < 0.14 && Math.abs(h - t) > 1e-6)) return; // keep a gap around each hit
  if (t >= T(7, 0)) return;
  const c = sc.chordAt(t); if (!c) return;
  const oct = s % 8 === 7 ? 12 : 0;
  bass.addMono(dbass(c.bass + 12 + oct, STEP * 0.85, { cut: t >= ev.drop ? 700 : 480 }), t, s % 4 === 0 ? 0.42 : 0.3);
});

// ---------- UI + electric sounds ----------
const tick = (t, gain = 0.05, pitch = 0) => ui.addMono(I.pulse(m('E7') + pitch, 0.009, { duty: 0.5 }), t, gain);
const key = (t, i, gain = 0.055) => { ui.addMono(HC[i % 2], t, gain, (U.hash(i, 5) - 0.5) * 0.4); ui.addMono(I.pulse(m('B6') - (i % 3), 0.006, { duty: 0.5 }), t, gain * 0.35); };
const whoosh = (t0, len, pan, gain = 0.42) => {
  fx.addMono(I.noiseSweep(len, 300, 4200, { q: 1.4, shape: (x) => Math.sin(Math.PI * x) ** 2, pink: true, seed: Math.round(t0 * 10) }), t0, gain, pan);
  fx.addMono(I.noiseSweep(len, 1600, 180, { q: 1.1, shape: (x) => Math.sin(Math.PI * x) ** 3, pink: true, seed: Math.round(t0 * 10) + 1 }), t0, gain * 0.55, -pan * 0.5);
};
const HIT = I.kick({ punch: 1.8, tail: 0.22, seed: 5 });
const impact = (t, size = 1) => {
  hits.addMono(HIT, t, 0.95);
  hits.addMono(I.noiseSweep(0.3, 1500, 110, { q: 0.7, shape: (x) => (1 - x) ** 3, pink: true, seed: Math.round(t * 7) }), t, 0.45 * size);
  if (size >= 1) hits.addMono(I.subBoom(0.4), t, 0.55 * size);
  verb.addMono(I.noiseSweep(0.22, 2600, 300, { q: 0.8, shape: (x) => (1 - x) ** 2, pink: true }), t, 0.25 * size);
};
const stab = (t, gain = 0.16, len = 0.3) => { const c = sc.chordAt(t + 0.01); for (const n of c.notes) { const x = I.supersaw(n + 12, len, { detune: 18, cutoff: 3800 }); lead.addStereo(x.L, x.R, t, gain); verb.addStereo(x.L, x.R, t, gain * 0.35); } };
const revSwell = (end, gain) => { const r = Float32Array.from(I.crash(31)).reverse(); fx.addMono(r, end - r.length / SR, gain, 0.1); };
const glitchStutter = (t, n = 5) => { for (let i = 0; i < n; i++) { const f0 = 700 + 5000 * U.hash(i, Math.round(t * 10)); fx.addMono(I.noiseSweep(0.03, f0, f0 * 0.5, { q: 3, shape: () => 1, seed: i + 7 }), t + i * 0.04, 0.2, i % 2 ? 0.45 : -0.45); } };
// electric arcs: a zap + crackle starting just AFTER each hit, so the hit itself stays the sharpest onset
for (const [i, h] of HITS_V.entries()) {
  elec.addMono(zap(0.22, 2600 - i * 120, 140, 10 + i), h + 0.03, 0.22, (i % 2 ? 0.35 : -0.35));
  elec.addMono(crackle(0.55, 260, 20 + i), h + 0.16, 0.3, (i % 2 ? -0.3 : 0.3));
}
// a constant low crackle while the logo is alive (the arcs that crawl around it)
elec.addMono(crackle(ev.dock - ev.lock - 0.2, 45, 40), ev.lock + 0.2, 0.14);

// ---------- the update ----------
for (const [i, p] of sc.progress.entries()) if (p.v < 100 && p.t > ev.pctStart) { tick(p.t, 0.045, Math.round((p.v / 99) * 5)); if (i % 4 === 0) elec.addMono(zap(0.05, 5000, 1800, 60 + i), p.t + 0.01, 0.06); }
impact(ev.done, 0.8); stab(ev.done, 0.14, 0.4);
elec.addMono(zap(0.3, 3000, 120, 70), ev.done + 0.04, 0.2);
elec.addMono(crackle(0.4, 220, 71), ev.done + 0.12, 0.22);
drums.addMono(CR, ev.done, 0.2, 0.2);
fx.addMono(I.noiseSweep(0.16, 2000, 6000, { q: 1.2, pink: true }), ev.erase[0], 0.1);
for (const tp of [ev.bio1, ev.bio3]) { let last = -1; for (let i = 0; i < tp.text.length; i++) { const t = tp.at(i); if (tp.text[i] === ' ' || t - last < 0.045) continue; last = t; key(t, i); } }
fx.addMono(I.noiseSweep(0.15, 300, 900, { q: 0.8, shape: (x) => Math.sin(Math.PI * x), pink: true }), ev.bio3.t0 - 0.12, 0.12); // the page slides down
glitchStutter(ev.pfpGlitch, 6);
elec.addMono(zap(0.25, 4000, 200, 80), ev.pfpGlitch, 0.16);
sc.ringSteps.forEach((r, i) => { tick(r.t, 0.03, 7); if (i % 2) elec.addMono(crackle(0.06, 900, 90 + i), r.t, 0.08); });
fx.addMono(I.noiseSweep(ev.breath - ev.pfpGlitch, 150, 8000, { q: 0.9, shape: (x) => x * x, pink: true }), ev.pfpGlitch, 0.4);
{ let i = 0; for (let t = T(3, 2); t < ev.breath - 1e-6; t += BEAT / 8, i++) drums.addMono(SN, t, 0.06 + 0.016 * i, 0.05); }
revSwell(ev.breath - 0.02, 0.25);

// ---------- the logo forms ----------
for (const [t, pan] of [[ev.drop, -0.7], [ev.cap, 0.3], [ev.bottom, -0.2]]) { whoosh(t - PRE, PRE - 0.04, pan); impact(t, t === ev.drop ? 1.35 : 1); stab(t); }
drums.addMono(CR, ev.drop, 0.32, -0.2); drums.addMono(I.crash(21), ev.bottom, 0.25, 0.25);
revSwell(ev.lock - 0.02, 0.24);
hits.addMono(I.noiseSweep(0.3, 900, 120, { q: 0.7, shape: (x) => (1 - x) ** 3, pink: true }), ev.lock, 0.3);
fx.addMono(I.noiseSweep(0.9, 7000, 11500, { q: 2.2, shape: (x) => (1 - x) ** 2, seed: 77 }), ev.lock, 0.12, 0.2);
stab(ev.lock, 0.13, 0.6);
for (const t of [ev.agent, ev.shak]) { impact(t, 1); stab(t, 0.18, 0.35); fx.addMono(I.noiseSweep(0.08, 4500, 900, { q: 1.5, shape: (x) => 1 - x, seed: 3 }), t, 0.22); }
for (let i = 0; i < ev.exe.text.length; i++) key(ev.exe.at(i), i, 0.08);
// a short dark lead line over the name (supersaw, an octave doubled)
for (const [b, beat, n, d] of [[5, 2.5, 'B4', 0.4], [5, 3, 'G4', 0.4], [5, 3.5, 'F#4', 0.45]]) { const x = I.supersaw(m(n), d, { detune: 16, cutoff: 3200 }); lead.addStereo(x.L, x.R, T(b, beat), 0.09); dly.addStereo(x.L, x.R, T(b, beat), 0.04); }

// ---------- dock + land ----------
whoosh(ev.dock + 0.05, ev.land - ev.dock - 0.12, 0.5, 0.45);
fx.addMono(I.noiseSweep(ev.land - ev.dock - 0.1, 200, 5000, { q: 0.8, shape: (x) => x * x * (1 - x) * 6, pink: true }), ev.dock, 0.2);
elec.addMono(crackle(ev.land - ev.dock - 0.15, 160, 99), ev.dock, 0.16); // the electric trail
impact(ev.land, 1.15); stab(ev.land, 0.15, 0.6);
{ const h = ev.handle; const n = h.to.length; for (let i = 0; i < n; i += 2) tick(h.t0 + ((h.t1 - h.t0) * i) / n, 0.03, i % 4); }
tick(ev.bubble, 0.06, -5);

// ---------- outro ----------
{ const c = sc.chordAt(T(7, 0)); for (const n of c.notes) { const x = I.supersaw(n + 12, 1.4, { detune: 14, cutoff: 2400, release: 1.0 }); lead.addStereo(x.L, x.R, T(7, 0), 0.1); verb.addStereo(x.L, x.R, T(7, 0), 0.07); } }
hits.addMono(KK, T(7, 0), 0.8); hits.addMono(I.subBoom(1.0), T(7, 0), 0.35);
elec.addMono(zap(0.4, 1800, 80, 123), T(7, 0) + 0.05, 0.14);

// ---------- mix ----------
MIX.sidechain([bass, arp, drone, lead], kicks, { depth: 0.55 });
const stems = {
  drums, bass, arp, drone, lead, ui, fx, elec, hits,
  verb: reverb(verb, { room: 0.88, damp: 0.4 }),
  dly: pingpong(dly, BEAT * 0.75, 0.35, 3500),
};
const GAIN = { drums: 0.75, bass: 0.9, arp: 1.0, drone: 1.1, lead: 1.0, ui: 1.0, fx: 1.0, elec: 1.0, hits: 0.9, verb: 0.9, dly: 0.8 };
const out = path.join(__dirname, 'out');
const mix = MIX.mixdown(stems, GAIN, { stemDir: process.env.STEMS ? out : null });
MIX.highpass(mix, 24);
MIX.gate(mix, ev.breath, ev.drop - PRE); // held breath, then the first whoosh
MIX.gate(mix, ev.agent - BEAT / 4, ev.agent); // a 16th of silence before AGENT
MIX.fadeOut(mix, T(7, 1), DURATION);
const M = MIX.master(mix, 0.8, undefined, { lufs: process.env.LUFS ? parseFloat(process.env.LUFS) : -14 });
MIX.writeWav(path.join(out, 'music.wav'), mix);
console.log(`wrote out/music.wav (${DURATION.toFixed(2)}s${M.lufs !== undefined ? `, ${M.lufs.toFixed(1)} LUFS at drive ${M.drive.toFixed(2)}` : ''})`);
