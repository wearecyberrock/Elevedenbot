"""DAOP 6.3 and 8.3: the helper's voice orb.

The Assimilis eye is one file (brand/assimilis-eye.js) for the desktop's character and the World's voice orb. In the
World it sits in the mic button: listening while the mic is on, speaking while a reply is read aloud, thinking while
an AI Brain works. Idle, it schedules no frames; with reduced motion or a hidden page it doesn't animate.
"""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / 'server' / 'static'
EYE = STATIC / 'brand' / 'assimilis-eye.js'
WORLD_JS = (STATIC / 'assimilis-notes.js').read_text(encoding='utf-8')
DESKTOP = ROOT / 'desktop'

FAKE_DOM = r"""
function mk(tag) {
  const set = new Set();
  return { tag, attrs: {}, children: [], dataset: {}, isConnected: true,
    classList: { add: (c) => set.add(c), contains: (c) => set.has(c), toggle() {} },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { const walk = (e) => { for (const c of e.children) { if (c.tag === sel) return c; const f = walk(c); if (f) return f; } return null; }; return walk(this); } };
}
let frames = [], now = 0, reduce = false;
globalThis.window = globalThis;
globalThis.document = { hidden: false, createElementNS: (ns, t) => mk(t), addEventListener() {} };
globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
globalThis.matchMedia = () => ({ matches: reduce });
require(process.argv[1]);
function run(n) { for (let i = 0; i < n; i++) { const f = frames.shift(); if (!f) return; now += 16; f(now); } }
"""

EYE_SCRIPT = FAKE_DOM + r"""
const out = {};
let orb = AssimilisEye.mount(mk('span'), { look: 'orb', hud: true, idleStill: true });
run(1); out.idleAfterFirstFrame = orb.running;
orb.setThinking(true); run(5); out.thinking = orb.running;
orb.setThinking(false); run(2); out.idleAgain = orb.running;
orb.setMood('listening'); run(3); out.listening = orb.running;
orb.setMood(''); run(2); out.idleAfterListening = orb.running;
frames = [];
const desk = AssimilisEye.mount(mk('div'), { look: 'classic' });                // the desktop character keeps moving
run(4); out.desktopKeepsRunning = desk.running;
frames = []; reduce = true;
const calm = AssimilisEye.mount(mk('span'), { look: 'orb', idleStill: true });
calm.setThinking(true); run(3); out.reducedMotion = calm.running;
frames = []; reduce = false; document.hidden = true;
const hid = AssimilisEye.mount(mk('span'), { look: 'orb', idleStill: true });
hid.setThinking(true); run(3); out.hidden = hid.running;
console.log(JSON.stringify(out));
"""

WORLD_SCRIPT = r"""
const src = require('fs').readFileSync(process.argv[1], 'utf8');
const start = src.indexOf("  // ---- The helper's voice orb (DAOP 6.3 and 8.3) ----");
const end = src.indexOf('  function addSpokenText(', start);
const calls = [];
const btn = { dataset: {}, classList: { added: [], add(c) { this.added.push(c); } } };
const svg = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
const host = { querySelector: () => svg };
globalThis.window = globalThis;
globalThis.document = { getElementById: (id) => (id === 'cmdMic' ? btn : id === 'cmdOrb' ? host : null) };
globalThis.AssimilisEye = { mount(h, opts) { calls.push(['mount', opts]); return {
  setThinking: (b) => calls.push(['thinking', b]), setMood: (m) => calls.push(['mood', m]) }; } };
const voiceInput = { active: false };
const state = { objects: [{ type: 'ai', busy: false }] };
const api = new Function('voiceInput', 'state', src.slice(start, end) + '\nreturn { orbSync, orbSpeak };')(voiceInput, state);
const out = { states: [] };
out.states.push(api.orbSync());
state.objects[0].busy = true; out.states.push(api.orbSync());
api.orbSpeak(true); out.states.push(btn.dataset.orb);
voiceInput.active = true; out.states.push(api.orbSync());
voiceInput.active = false; api.orbSpeak(false); state.objects[0].busy = false; out.states.push(api.orbSync());
out.mounts = calls.filter((c) => c[0] === 'mount');
out.last = calls.slice(-2);
out.added = btn.classList.added;
out.svgHidden = svg.attrs['aria-hidden'];
console.log(JSON.stringify(out));
"""


def node(script, arg):
    run = subprocess.run(['node', '-e', script, str(arg)], capture_output=True, text=True, timeout=60)
    if run.returncode:
        raise AssertionError(run.stderr)
    return json.loads(run.stdout.strip().splitlines()[-1])


def body(name):
    start = WORLD_JS.index(name)
    return WORLD_JS[start:WORLD_JS.index('\n  }\n', start)]


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class VoiceOrbRuntimeTests(unittest.TestCase):
    def test_an_idle_orb_schedules_no_frames_and_wakes_on_every_state(self):
        out = node(EYE_SCRIPT, EYE)
        self.assertEqual(out, {'idleAfterFirstFrame': False, 'thinking': True, 'idleAgain': False, 'listening': True,
                               'idleAfterListening': False, 'desktopKeepsRunning': True, 'reducedMotion': False,
                               'hidden': False})

    def test_the_world_orb_follows_the_mic_the_voice_and_the_brains(self):
        out = node(WORLD_SCRIPT, STATIC / 'assimilis-notes.js')
        self.assertEqual(out['states'], ['idle', 'thinking', 'speaking', 'listening', 'idle'])
        self.assertEqual(len(out['mounts']), 1)                                      # mounted once
        self.assertEqual(out['mounts'][0][1], {'look': 'orb', 'hud': True, 'idleStill': True})
        self.assertEqual(out['last'], [['thinking', False], ['mood', '']])
        self.assertEqual(out['added'], ['aw-orb-on'])
        self.assertEqual(out['svgHidden'], 'true')                                    # the button carries the label


class VoiceOrbWiringTests(unittest.TestCase):
    def test_the_mic_the_brains_and_the_spoken_reply_update_the_orb(self):
        self.assertIn('orbSync();', body('  function setMicActive(on) {'))
        self.assertIn('try { orbSync(); } catch (_) {}', body('  function updateMascotMood() {'))
        speak = body('  async function speakReply(msg) {')
        self.assertIn('await jarvisSpeak(msg.content);', speak)
        jarvis_speak = body('  async function jarvisSpeak(rawText, opts) {')
        self.assertIn('say.onstart = () => orbSpeak(true);', jarvis_speak)
        self.assertIn('say.onend = say.onerror =', jarvis_speak)
        self.assertIn('orbSpeak(false);', jarvis_speak)
        speech_eng = body('  function jarvisSpeechEngine() {')
        self.assertIn('orbSpeak(true);', speech_eng)
        self.assertIn('orbSpeak(false);', speech_eng)

    def test_the_page_loads_the_eye_before_the_world_and_keeps_the_plain_mic(self):
        notes = (STATIC / 'notes.html').read_text(encoding='utf-8')
        v = re.search(r'assimilis-notes\.js\?v=([\d.]+)', notes).group(1)
        self.assertLess(notes.index(f'brand/assimilis-eye.js?v={v}'), notes.index(f'assimilis-notes.js?v={v}'))
        mic = notes[notes.index('id="cmdMic"'):notes.index('</button>', notes.index('id="cmdMic"'))]
        self.assertIn('<span class="aw-orb" id="cmdOrb" aria-hidden="true"></span>', mic)
        self.assertIn('<span data-ic="mic"></span>', mic)                            # shown if the eye can't load
        self.assertIn('aria-label="Voice input"', mic)
        self.assertIn(f"'brand/assimilis-eye.js?v={v}'", (STATIC / 'service_worker.js').read_text(encoding='utf-8'))
        self.assertIn(f"'./static/brand/assimilis-eye.js?v={v}'", (STATIC / 'sw.js').read_text(encoding='utf-8'))
        css = (STATIC / 'assimilis-notes.css').read_text(encoding='utf-8')
        self.assertIn('.aw-orb-on [data-ic="mic"] { display: none; }', css)
        self.assertIn('var(--as-dur-fast) var(--as-ease-standard)', css)               # motion from the tokens

    def test_one_eye_file_for_the_world_and_the_desktop(self):
        self.assertFalse((DESKTOP / 'app' / 'eye.js').exists())
        for page in ('setup.html', 'welcome.html'):
            text = (DESKTOP / 'app' / page).read_text(encoding='utf-8')
            self.assertIn('<script src="brand/assimilis-eye.js"></script>', text, page)
        buddy = (DESKTOP / 'app' / 'buddy.html').read_text(encoding='utf-8')
        self.assertTrue(
            '<script src="brand/assimilis-eye.js"></script>' in buddy
            or '<script src="roamies/12-sidekick.js"></script>' in buddy,
            'buddy.html must load either the shared eye or the Roamies sidekick runtime',
        )
        self.assertIn("'assimilis-eye.js'", (DESKTOP / 'scripts' / 'sync-brand.js').read_text(encoding='utf-8'))
        eye = EYE.read_text(encoding='utf-8')
        self.assertIn("matchMedia('(prefers-reduced-motion: reduce)')", eye)
        self.assertNotRegex(eye, r'(?i)roamies|AGPL')


if __name__ == '__main__':
    unittest.main()
