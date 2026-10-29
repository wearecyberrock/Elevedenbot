import { fetch } from './native';
import { FX_SOUND } from './core/skills';
import { computeTriggers } from './motion';

// Sound = environment (project `sounds`), layer sounds (layer `sounds` + key `sfx`) and effect sounds
// (automatic for hit and move effects). Everything is mixed offline, so preview and export match.
export const SR = 48000;
type Ctx = BaseAudioContext;
let seed = 1;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function noise(c: Ctx, dur: number) {
  const b = c.createBuffer(1, Math.max(1, Math.ceil(dur * SR)), SR), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b; return n;
}
function osc(c: Ctx, type: OscillatorType, f0: number, f1: number, t0: number, t1: number) {
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t1); return o;
}
// Gain envelope: silent at t0, peak at `at`, silent `rel` later.
function amp(c: Ctx, out: AudioNode, t0: number, at: number, peak: number, rel: number) {
  const g = c.createGain(); at = Math.max(at, t0 + 0.005);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, at); g.gain.exponentialRampToValueAtTime(0.0001, at + rel);
  g.connect(out); return g;
}
// `t` is the moment of the hit; whoosh and riser build up into it.
export const SYNTHS: Record<string, (c: Ctx, out: AudioNode, t: number, dur: number) => void> = {
  whoosh: (c, out, t) => {
    const s = Math.max(0, t - 0.45), n = noise(c, t + 0.3 - s), f = c.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(250, s); f.frequency.exponentialRampToValueAtTime(3800, Math.max(t, s + 0.01));
    n.connect(f).connect(amp(c, out, s, t, 0.8, 0.22)); n.start(s);
  },
  hit: (c, out, t) => {
    const o = osc(c, 'sine', 140, 38, t, t + 0.45); o.connect(amp(c, out, t, t, 1, 0.5)); o.start(t); o.stop(t + 0.6);
    const n = noise(c, 0.2), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500;
    n.connect(f).connect(amp(c, out, t, t, 0.6, 0.15)); n.start(t);
  },
  zap: (c, out, t) => {
    const o = osc(c, 'sawtooth', 2200, 90, t, t + 0.28), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 5000;
    o.connect(f).connect(amp(c, out, t, t, 0.35, 0.3)); o.start(t); o.stop(t + 0.35);
  },
  tick: (c, out, t) => { const o = osc(c, 'square', 2600, 1800, t, t + 0.03); o.connect(amp(c, out, t, t, 0.25, 0.04)); o.start(t); o.stop(t + 0.06); },
  glitch: (c, out, t) => {
    for (let i = 0; i < 7; i++) {
      const s = t + i * 0.035, f = 200 + rand() * 3000, o = osc(c, 'square', f, f * (0.5 + rand()), s, s + 0.03);
      o.connect(amp(c, out, s, s, 0.18, 0.03)); o.start(s); o.stop(s + 0.04);
    }
  },
  riser: (c, out, t, dur) => {
    const s = Math.max(0, t - (dur || 1.5)), n = noise(c, t - s + 0.05), f = c.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(200, s); f.frequency.exponentialRampToValueAtTime(6000, Math.max(t, s + 0.01));
    n.connect(f).connect(amp(c, out, s, t, 0.6, 0.05)); n.start(s);
  },
  rumble: (c, out, t) => { const n = noise(c, 1), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140; n.connect(f).connect(amp(c, out, t, t + 0.02, 1.2, 0.8)); n.start(t); },
  drone: (c, out, t, dur) => {
    const d = dur || 4, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 600;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + Math.min(1, d / 3)); g.gain.setValueAtTime(0.25, t + d * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    f.connect(g).connect(out);
    for (const fr of [41.2, 41.6, 82.4, 123.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + d + 0.1); }
  },
};

// ---------- music from cue points ----------
// Each cue sets the section from its time on (calm, build, drop, breath, end); hit adds one impact.
const NOTE: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(c: Ctx, out: AudioNode, type: OscillatorType, f: number, t: number, dur: number, vol: number, cut: number) {
  const o = c.createOscillator(), lp = c.createBiquadFilter(); o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = cut;
  o.connect(lp).connect(amp(c, out, t, t + 0.006, vol, dur)); o.start(t); o.stop(t + dur + 0.05);
}
function music(c: Ctx, out: AudioNode, S: any) {
  const m = S.music, beat = 60 / (m.bpm || 120), step = beat / 4, root = 36 + (NOTE[m.root || 'E'] ?? 4); // root in octave 2
  const prog = [[0, 3, 7], [-4, 0, 3], [5, 8, 12], [7, 11, 14]]; // i, VI, iv, V (minor key, like the rebrand: Em C Am B)
  const cues = [...(S.cues || [])].sort((a: any, b: any) => a.t - b.t);
  const section = (t: number) => { let s = 'calm'; for (const q of cues) if (q.t <= t + 1e-6 && q.kind !== 'hit') s = q.kind || s; return s; };
  for (let i = 0; i * step < S.duration; i++) {
    const t = i * step, st = section(t), ch = prog[Math.floor(i / 16) % 4], b16 = i % 16;
    if (st === 'breath' || st === 'end') continue;
    const loud = st === 'drop' ? 1 : st === 'build' ? 0.7 : 0.45;
    if (i % 4 === 0 && st !== 'calm') { const o = osc(c, 'sine', 150, 45, t, t + 0.25); o.connect(amp(c, out, t, t, 0.9 * loud, 0.28)); o.start(t); o.stop(t + 0.35); }
    if (st === 'drop' && (b16 === 4 || b16 === 12)) { const n = noise(c, 0.2), f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; n.connect(f).connect(amp(c, out, t, t, 0.5, 0.14)); n.start(t); }
    if (st !== 'calm' && i % 2 === 0) { const n = noise(c, 0.06), f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; n.connect(f).connect(amp(c, out, t, t, st === 'drop' ? 0.12 : 0.06, 0.04)); n.start(t); }
    if ((st === 'drop' && i % 2 === 0) || (st === 'build' && i % 4 === 0)) tone(c, out, 'sawtooth', hz(root + ch[0]), t, step * 1.6, 0.22 * loud, 400 + 900 * loud);
    if (st !== 'build' || i % 2 === 0) tone(c, out, 'square', hz(root + 24 + ch[i % 3] + (Math.floor(i / 3) % 2 ? 12 : 0)), t, step * 0.9, 0.05 * loud, 2500);
    if (b16 === 0) for (const o of ch) tone(c, out, 'sawtooth', hz(root + 12 + o), t, beat * 4, 0.035, 900);
  }
  for (const q of cues) {
    if (q.kind === 'hit' || q.kind === 'drop') SYNTHS.hit(c, out, q.t, 0);
    const next = cues.find((x: any) => x.t > q.t + 1e-6);
    if (q.kind === 'build' && next) SYNTHS.riser(c, out, next.t, next.t - q.t);
  }
}

const files = new Map<string, AudioBuffer | null>();
async function fileBuf(c: Ctx, proj: string, src: string) {
  const key = proj + '/' + src;
  if (!files.has(key)) {
    try { files.set(key, await c.decodeAudioData(await (await fetch(`/projects/${proj}/${src}`)).arrayBuffer())); } catch { files.set(key, null); }
  }
  return files.get(key);
}

export async function renderMix(S: any, proj: string) {
  seed = 1;
  const c = new OfflineAudioContext(2, Math.max(1, Math.ceil(S.duration * SR)), SR), master = c.createDynamicsCompressor();
  master.connect(c.destination);
  const bus = (v: number) => { const g = c.createGain(); g.gain.value = v; g.connect(master); return g; };
  const mix = S.mix || {}, env = bus(mix.env ?? 1), lay = bus(mix.layer ?? 1), fxb = bus(mix.fx ?? 1);
  const play = async (s: any, out: AudioNode) => {
    const g = c.createGain(), t = s.t || 0; g.gain.value = s.vol ?? 1; g.connect(out);
    if (s.src) {
      const buf = await fileBuf(c, proj, s.src); if (!buf) return;
      const n = c.createBufferSource(); n.buffer = buf; n.loop = !!s.loop; n.connect(g); n.start(t, s.from || 0, s.dur);
    } else (SYNTHS[s.sfx] || SYNTHS.tick)(c, g, t, s.dur);
  };
  if (S.music) { const g = bus((mix.music ?? 1) * (S.music.vol ?? 0.8)); music(c, g, S); }
  for (const s of S.sounds || []) await play(s, env);
  for (const l of S.layers) {
    if (l.mute) continue;
    for (const s of l.sounds || []) await play(s, lay);
    for (const k of l.keys) if (k.sfx) await play({ t: k.t, sfx: k.sfx, vol: k.vol }, lay);
  }
  for (const k of S.camera.keys) if (k.sfx) await play({ t: k.t, sfx: k.sfx, vol: k.vol }, lay);
  if (S.autoSfx !== false) { // ping-pong reactions sound where they fire
    const tr = computeTriggers(S);
    for (const [id, T] of tr.at) { const d = tr.of.get(id)!.do, sfx = FX_SOUND[d] || ({ fall: 'whoosh', wind: 'whoosh', show: 'tick', play: 'tick' } as any)[d]; if (sfx) await play({ t: T, sfx, vol: 0.5 }, fxb); }
  }
  if (S.autoSfx !== false)
    for (const o of [S.camera, ...S.layers])
      for (const k of o.keys || []) {
        if (k.fx && FX_SOUND[k.fx]) await play({ t: k.t, sfx: FX_SOUND[k.fx], vol: 0.6 }, fxb);
        if (k.move) await play({ t: k.t, sfx: 'whoosh', vol: 0.5 }, fxb);
        for (const u of k.use || []) { const kind = S.effects?.find((e: any) => e.id === u.node)?.kind; if (FX_SOUND[kind]) await play({ t: k.t, sfx: FX_SOUND[kind], vol: 0.6 }, fxb); }
      }
  return c.startRendering();
}

let cached: { key: string; buf: AudioBuffer } | null = null, actx: AudioContext | null = null, src: AudioBufferSourceNode | null = null;
export async function mixFor(S: any, proj: string) {
  const key = proj + JSON.stringify([S.duration, S.sounds, S.mix, S.autoSfx, S.music, S.cues, S.camera.keys.map((k: any) => [k.t, k.fx, k.move, k.sfx, k.vol]),
    S.layers.map((l: any) => [l.mute, l.sounds, l.keys.map((k: any) => [k.t, k.fx, k.move, k.sfx, k.vol])])]);
  if (cached?.key !== key) cached = { key, buf: await renderMix(S, proj) };
  return cached.buf;
}
export async function startAudio(S: any, proj: string, t: number) {
  stopAudio();
  const buf = await mixFor(S, proj);
  actx ||= new AudioContext({ sampleRate: SR });
  src = actx.createBufferSource(); src.buffer = buf; src.connect(actx.destination); src.start(0, Math.min(t, buf.duration));
}
export function stopAudio() { try { src?.stop(); } catch {} src = null; }

// ---------- saving sounds as files ----------
// One synth sound on its own (whoosh and riser get a lead-in so their build-up is kept).
export function renderSfx(name: string) {
  seed = 1;
  const lead = name === 'whoosh' || name === 'riser' ? 1.6 : 0.05, dur = name === 'drone' ? 4 : 0, c = new OfflineAudioContext(2, Math.ceil((lead + (dur || 1.4)) * SR), SR);
  SYNTHS[name](c, c.destination, lead, dur || 1.5);
  return c.startRendering();
}
// The generated music alone, without layer or effect sounds.
export const renderMusic = (S: any, proj: string) => renderMix({ ...S, sounds: [], layers: [], camera: { keys: [] }, autoSfx: false }, proj);
// 16-bit PCM WAV.
export function toWav(buf: AudioBuffer) {
  const ch = buf.numberOfChannels, n = buf.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2)), str = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: 'audio/wav' });
}

export async function audioOk() {
  return 'AudioEncoder' in window && !!(await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 192000 })).supported;
}
export async function encodeAudio(buf: AudioBuffer, muxer: any) {
  const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => console.error(e) });
  enc.configure({ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 192000 });
  const N = 4800, L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0);
  for (let i = 0; i < buf.length; i += N) {
    const n = Math.min(N, buf.length - i), data = new Float32Array(n * 2);
    data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
    enc.encode(ad); ad.close();
  }
  await enc.flush();
}
