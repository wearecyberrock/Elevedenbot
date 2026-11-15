// Hold-to-talk (plan step 4; behaviour from the clean-room spec, our own code). The global key hook reports key
// codes only; nothing typed is kept. Rules:
//   * hold Ctrl+Alt (Ctrl+Option on a Mac) for a moment: listening starts; let go: it stops and is sent;
//   * a quick tap: hands-free listening, which ends on a pause (the page detects it), another tap, or 60 s;
//   * Ctrl+Alt plus any other key is a shortcut, never the microphone.
const CTRL = new Set([29, 3613]);      // left / right Ctrl
const ALT = new Set([56, 3640]);       // left / right Alt (Option)
const HOLD_MS = 250;
const MAX_MS = 60000;

function createTalk() {
  const down = new Set();
  let state = 'idle';                  // idle | armed | hold | free
  let armedAt = 0, startedAt = 0, spoiled = false;
  const onlyChord = () => down.size >= 2 && [...down].every((c) => CTRL.has(c) || ALT.has(c)) && [...down].some((c) => CTRL.has(c)) && [...down].some((c) => ALT.has(c));

  return {
    get state() { return state; },
    keyDown(code, t) {
      if (down.has(code)) return null;                   // key repeat
      down.add(code);
      const mod = CTRL.has(code) || ALT.has(code);
      if (!mod) {
        spoiled = true;                                  // a shortcut, not the mic
        if (state === 'armed') { state = 'idle'; return null; }
        if (state === 'hold') { state = 'idle'; return 'cancel'; }
        return null;
      }
      if (state === 'idle' && onlyChord() && !spoiled) { state = 'armed'; armedAt = t; }
      return null;
    },
    keyUp(code, t) {
      down.delete(code);
      if (!down.size) spoiled = false;
      if (!(CTRL.has(code) || ALT.has(code))) return null;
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
    startFree(t) { if (state !== 'idle') return null; state = 'free'; startedAt = t; return 'start'; },
    reset() { state = 'idle'; down.clear(); spoiled = false; }
  };
}

module.exports = { createTalk, CTRL, ALT, HOLD_MS, MAX_MS };
