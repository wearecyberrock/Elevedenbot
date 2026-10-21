// THE SCORE — agentshak.exe profile rebrand (TikTok 9:16), v2 "polished".
// Story: old "yuhzimi" profile → the bio counts "updating.... 0%" to 100% → the new bio types itself →
// the picture loads → the screen dims into a purple / deep-blue mood → the logo forms itself with
// Spider-Verse effects → it docks into the profile picture and the name decodes to agentshak.
// Every hit below is read by song.js (sound) and film.js (picture), so they cannot drift apart.
(function () {
  const node = typeof require !== 'undefined';
  const U = node ? require('./engine/util') : globalThis.U;
  const MU = node ? require('./engine/music') : globalThis.MUSIC;
  const { m, makeClock, makeChords } = MU;

  const FPS = 30;
  const FORMAT = U.pickFormat('9:16');
  const [W, H] = U.formatSize(FORMAT);
  const SAFE = U.safeArea(W, H);
  const WIDE = W / H > 1.2;
  const clock = makeClock({ bpm: 120, offset: 0 }); // 1 beat = 0.5s, 1 bar = 2s
  const { T, BEAT } = clock;
  const DURATION = T(7, 3); // 15.5s

  const S = {
    old: [0, T(0, 2)],
    update: [T(0, 2), T(2, 1)],
    bio: [T(2, 1), T(3, 1)],
    load: [T(3, 1), T(3, 3)],
    breath: [T(3, 3), T(4, 0)],
    form: [T(4, 0), T(6, 0)],
    dock: [T(6, 0), T(7, 0)],
    outro: [T(7, 0), DURATION],
  };

  // ---------- harmony: E minor, dark while it updates, bright when the logo forms ----------
  const { chords, chordAt } = makeChords(clock, {
    Em: { notes: ['E3', 'G3', 'B3'], bass: 'E2' },
    Cmaj7: { notes: ['E3', 'G3', 'B3', 'C4'], bass: 'C2' },
    Am: { notes: ['E3', 'A3', 'C4'], bass: 'A1' },
    B: { notes: ['D#3', 'F#3', 'B3'], bass: 'B1' },
    C: { notes: ['E3', 'G3', 'C4'], bass: 'C2' },
    G: { notes: ['D3', 'G3', 'B3'], bass: 'G1' },
    D: { notes: ['D3', 'F#3', 'A3'], bass: 'D2' },
  }, [
    [0, 0, 4, 'Em'], [1, 0, 4, 'Cmaj7'], [2, 0, 4, 'Am'], [3, 0, 4, 'B'],
    [4, 0, 4, 'Em'], [5, 0, 4, 'C'], [6, 0, 2, 'G'], [6, 2, 2, 'D'], [7, 0, 4, 'Em'],
  ]);

  // ---------- typing: every character gets a time ----------
  const typed = (text, t0, t1) => ({ text, t0, t1, at: (i) => t0 + ((t1 - t0) * i) / Math.max(1, text.length) });
  const BIO1 = 'I create & break: animation/hacking/AI editor/SWE'; // line 2 (@elevedenmediamarketing) stays
  const BIO3 = 'CS@uwi'; // a third line: the page below slides down to make room

  const ev = {
    pctStart: T(0, 2), // "updating...." starts counting
    done: T(2, 0), // 100%
    erase: [T(2, 1), T(2, 1.4)], // only line 1 ("updating.... 100%") is erased
    bio1: typed(BIO1, T(2, 1.4), T(3, 0)),
    bio3: typed(BIO3, T(3, 0), T(3, 0.4)),
    pfpGlitch: T(3, 1), // the old picture glitches out
    ring: [T(3, 1.5), T(3, 3)], // the new picture loads
    mood: [T(3, 2.5), T(4, 0)], // the screen dims into the purple / deep-blue mood
    breath: T(3, 3), // half a beat of silence
    drop: T(4, 0), // the black band lands (it gathered during the breath)
    cap: T(4, 1), // the cyan top lands
    bottom: T(4, 2), // the pink halftone bottom lands
    lock: T(4, 3), // the plates lock, the white disc blooms, light sweeps across
    agent: T(5, 0), // "AGENT"
    shak: T(5, 1), // "SHAK"
    exe: typed('.exe', T(5, 2), T(5, 2.5)),
    dock: T(6, 0), // the logo travels into the profile picture
    land: T(6, 2), // it lands, the name is "agentshak"
    handle: { from: '@itsshakyuhzimi', to: '@agentshak.exe', t0: T(6, 2), t1: T(6, 3) },
    bubble: T(6, 3), // "On your mind..." pops
    end: T(7, 0),
  };

  // the percentage: 0 → 99 on 16th notes (seeded, so picture and blips agree), a stall, then 100 on the downbeat
  const rng = U.mulberry32(7);
  const progress = [{ t: ev.pctStart, v: 0 }];
  { const n = 20; let v = 0; const w = Array.from({ length: n }, () => 0.3 + rng() * rng() * 2); const tot = w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) { v += (99 * w[i]) / tot; progress.push({ t: ev.pctStart + (i + 1) * (BEAT / 4), v: Math.min(99, Math.round(v)) }); }
    progress[progress.length - 1].v = 99; progress.push({ t: ev.done, v: 100 }); }
  const pctAt = (t) => { let v = -1; for (const p of progress) if (p.t <= t) v = p.v; return v; };

  // the loading ring ticks up on 8th notes
  const ringSteps = [];
  { const [a, b] = ev.ring; const n = Math.round((b - a) / (BEAT / 4)); for (let i = 0; i < n; i++) ringSteps.push({ t: a + i * (BEAT / 4), u: (i + 1) / n }); }

  const markers = {
    done: { t: ev.done, sync: 'av' },
    breath: ev.breath,
    drop: { t: ev.drop, sync: 'av' },
    cap: { t: ev.cap, sync: 'av' },
    bottom: { t: ev.bottom, sync: 'av' },
    lock: ev.lock,
    agent: { t: ev.agent, sync: 'av' },
    shak: { t: ev.shak, sync: 'av' },
    dock: ev.dock,
    land: { t: ev.land, sync: 'av' },
    end: ev.end,
  };

  const SCORE = { FPS, FORMAT, W, H, SAFE, WIDE, DURATION, clock, T, BEAT, S, m, chords, chordAt, ev, progress, pctAt, ringSteps, markers, STYLE: 'flat' };
  if (node) module.exports = SCORE; else globalThis.SCORE = SCORE;
})();
