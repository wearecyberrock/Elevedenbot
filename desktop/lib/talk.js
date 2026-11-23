// Hold-to-talk: hold the talk chord to listen (and draw ink), or quick-tap for hands-free listening.
// Default chord is Right Ctrl held alone (changeable in Settings). AltGr (Right Alt, often synthesized on Windows
// as Left Ctrl + Right Alt) is always ignored so typing accented characters or symbols never triggers the mic.
const CTRL_LEFT = 29;
const CTRL_RIGHT = 3613;
const ALT_LEFT = 56;
const ALT_RIGHT = 3640;
const WIN_LEFT = 3675;
const WIN_RIGHT = 3676;
const SHIFT_LEFT = 42;
const SHIFT_RIGHT = 54;

const CTRL = new Set([CTRL_LEFT, CTRL_RIGHT]);
const ALT = new Set([ALT_LEFT, ALT_RIGHT]);
const WIN = new Set([WIN_LEFT, WIN_RIGHT]);
const SHIFT = new Set([SHIFT_LEFT, SHIFT_RIGHT]);

const HOLD_MS = 250;
const MAX_MS = 60000;

const CHORDS = Object.freeze({
  rctrl: {
    label: 'Right Ctrl',
    isKey: (c) => c === CTRL_RIGHT,
    match: (down) => down.size === 1 && down.has(CTRL_RIGHT)
  },
  'ctrl+win': {
    label: 'Ctrl+Win',
    isKey: (c) => CTRL.has(c) || WIN.has(c),
    match: (down) => down.size >= 2 && [...down].every((c) => CTRL.has(c) || WIN.has(c)) && [...down].some((c) => CTRL.has(c)) && [...down].some((c) => WIN.has(c))
  },
  'ctrl+alt': {
    label: 'Ctrl+Alt',
    isKey: (c) => CTRL.has(c) || c === ALT_LEFT,
    match: (down) => !down.has(ALT_RIGHT) && down.size >= 2 && [...down].every((c) => CTRL.has(c) || c === ALT_LEFT) && [...down].some((c) => CTRL.has(c)) && down.has(ALT_LEFT)
  },
  rshift: {
    label: 'Right Shift',
    isKey: (c) => c === SHIFT_RIGHT,
    match: (down) => down.size === 1 && down.has(SHIFT_RIGHT)
  }
});

function createTalk(initialChord) {
  const down = new Set();
  let chordId = CHORDS[initialChord] ? initialChord : 'rctrl';
  let state = 'idle';                  // idle | armed | hold | free
  let armedAt = 0, startedAt = 0, spoiled = false;
  // Voice typing's translate key (Dictation, OpenWhispr · assimilated): when it is on, Left Shift held with the chord
  // marks this one to be translated, and does not spoil the chord. Off, Left Shift is any other key.
  let translateKey = false, translate = false;
  const spec = () => CHORDS[chordId] || CHORDS.rctrl;
  const chordDown = () => {
    if (!translateKey || !down.has(SHIFT_LEFT)) return down;
    const d = new Set(down); d.delete(SHIFT_LEFT); return d;
  };
  const onlyChord = () => !down.has(ALT_RIGHT) && spec().match(chordDown());

  return {
    get state() { return state; },
    get chord() { return chordId; },
    get translate() { return translate; },
    setTranslateKey(on) { translateKey = !!on; if (!translateKey) translate = false; return translateKey; },
    setChord(id) {
      if (CHORDS[id] && id !== chordId) {
        chordId = id;
        state = 'idle'; down.clear(); spoiled = false;
      }
      return chordId;
    },
    isChordKey(code) { return spec().isKey(code); },
    keyDown(code, t) {
      if (down.has(code)) return null;                   // key repeat
      down.add(code);
      if (translateKey && code === SHIFT_LEFT) {
        if (state === 'armed' || state === 'hold') translate = true;
        return null;
      }
      if (code === ALT_RIGHT || !spec().isKey(code)) {
        spoiled = true;                                  // AltGr or any non-chord key: never the microphone
        if (state === 'armed') { state = 'idle'; return null; }
        if (state === 'hold') { state = 'idle'; return 'cancel'; }
        return null;
      }
      if (state === 'idle' && onlyChord() && !spoiled) { state = 'armed'; armedAt = t; translate = translateKey && down.has(SHIFT_LEFT); }
      return null;
    },
    keyUp(code, t) {
      down.delete(code);
      if (!down.size) spoiled = false;
      if (code === ALT_RIGHT || !spec().isKey(code)) return null;
      if (state === 'hold') { state = 'idle'; return 'stop'; }
      if (state === 'armed') {                           // a quick tap: hands-free on
        state = 'free'; startedAt = t;
        return 'start';
      }
      return null;
    },
    tick(t) {
      if (state === 'armed' && t - armedAt >= HOLD_MS && onlyChord()) { state = 'hold'; startedAt = t; return 'start'; }
      if ((state === 'hold' || state === 'free') && t - startedAt >= MAX_MS) { state = 'idle'; return 'stop'; }
      return null;
    },
    // Hands-free ends on a pause (the page reports it) or another tap of the chord.
    tapWhileFree() { if (state === 'free') { state = 'idle'; return 'stop'; } return null; },
    silence() { if (state === 'free') { state = 'idle'; return 'stop'; } return null; },
    // The wake word starts hands-free listening (only when nothing else is going on).
    startFree(t) { if (state !== 'idle') return null; state = 'free'; startedAt = t; translate = false; return 'start'; },
    reset() { state = 'idle'; down.clear(); spoiled = false; }
  };
}

module.exports = {
  createTalk, CHORDS,
  CTRL, ALT, WIN, SHIFT,
  CTRL_LEFT, CTRL_RIGHT, ALT_LEFT, ALT_RIGHT, WIN_LEFT, WIN_RIGHT, SHIFT_LEFT, SHIFT_RIGHT,
  HOLD_MS, MAX_MS
};
