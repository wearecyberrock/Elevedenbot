"""Two moods and the phone (the UI brief of 2026-11-17, slice 5).

Calm (the token file's light theme) in rooms, command (its dark theme) on the deck and in the brain; the canvas keeps
the owner's own theme; the owner can pin calm or command, or turn moods off. On a phone the room is a bottom sheet:
a swipe up on its handle or on the eye opens the deck, a swipe down on the handle goes back to the canvas.
"""
import re

from tests.test_world_depths import CSS, DOC, HARNESS, HTML, JS, SECTION, _node

ROOT = """
let pref = null, applied = 0;
const localStorage = { getItem: () => pref, setItem: (k, v) => { pref = v; } };
function applyThemeAndSkin() { applied += 1; docEl.dataset.theme = 'owner'; }
const docEl = { dataset: { theme: 'owner' }, cls: new Set(), classList: { toggle(c, on) { if (on) docEl.cls.add(c); else docEl.cls.delete(c); } } };
"""


def test_each_depth_has_its_mood_and_the_owner_can_pin_one_or_turn_them_off():
    out = _node(HARNESS + SECTION + """
const r = {};
for (const p of ['auto', 'calm', 'command', 'theme']) r[p] = ['room', 'deck', 'canvas', 'brain'].map((d) => moodFor(d, p));
console.log(JSON.stringify(r));
""")
    assert out == {"auto": ["light", "dark", None, "dark"], "calm": ["light", "light", None, "light"],
                   "command": ["dark", "dark", None, "dark"], "theme": [None, None, None, None]}


def test_a_mood_sets_the_theme_and_leaving_it_gives_the_owner_their_own_back():
    out = _node(HARNESS + ROOT + SECTION.replace("typeof document !== 'undefined' ? document.documentElement : null", "docEl") + """
const snap = () => [docEl.dataset.depthNow, docEl.dataset.mood || '-', docEl.dataset.theme, docEl.cls.has('dark'), applied];
const r = {};
moodSync('room'); r.room = snap();
moodSync('deck'); r.deck = snap();
moodSync('canvas'); r.canvas = snap();
moodSync('canvas'); r.again = snap();                  // nothing to undo the second time
pref = 'calm'; moodSync('brain'); r.calmBrain = snap();
pref = 'theme'; moodSync('room'); r.off = snap();
pref = 'nonsense'; r.unknown = moodPref();
console.log(JSON.stringify(r));
""")
    assert out["room"] == ["room", "calm", "light", False, 0]
    assert out["deck"] == ["deck", "command", "dark", True, 0]
    assert out["canvas"] == ["canvas", "-", "owner", True, 1]
    assert out["again"] == ["canvas", "-", "owner", True, 1]
    assert out["calmBrain"] == ["brain", "calm", "light", False, 1]
    assert out["off"] == ["room", "-", "owner", False, 2]
    assert out["unknown"] == "auto"
    sync = JS[JS.index("  function depthSync() {"):JS.index("  function depthTarget(name) {")]
    assert "moodSync(now);" in sync and "swipeWire();" in sync
    assert "if (document.documentElement.dataset.depthNow) moodSync(document.documentElement.dataset.depthNow);" in JS


def test_a_swipe_up_opens_the_deck_and_a_swipe_down_on_the_sheet_goes_back_to_the_canvas():
    out = _node(HARNESS + DOC + SECTION + """
const at = (sel) => ({ closest: (q) => (q === sel ? {} : null) });
const swipe = (from, type, dy, ms, dx) => {
  const t0 = Date.now(); const real = Date.now;
  listeners.pointerdown({ pointerType: type, target: at(from), clientX: 100, clientY: 400 });
  Date.now = () => t0 + ms;
  listeners.pointerup({ clientX: 100 + (dx || 0), clientY: 400 + dy });
  Date.now = real;
  return depthNow();
};
swipeWire();
const r = { dir: [swipeDir(0, -56, 100), swipeDir(0, -55, 100), swipeDir(0, -80, 701), swipeDir(60, -80, 100), swipeDir(0, 90, 100)] };
r.mouse = swipe('#awSheetHandle', 'mouse', -120, 100);
r.upSheet = swipe('#awSheetHandle', 'touch', -120, 200);
r.downEye = swipe('#worldDepths', 'touch', 120, 200);          // the eye only goes up
depthGo('room');
r.downSheet = swipe('#awSheetHandle', 'touch', 120, 200);
r.upEye = swipe('#worldDepths', 'pen', -90, 300);
r.slow = (depthGo('canvas'), swipe('#worldDepths', 'touch', -200, 900));
r.elsewhere = swipe('#somewhere', 'touch', -200, 100);
console.log(JSON.stringify(r));
""")
    assert out["dir"] == [1, 0, 0, 0, -1]
    assert out["mouse"] == "canvas" and out["upSheet"] == "deck" and out["downEye"] == "deck"
    assert out["downSheet"] == "canvas" and out["upEye"] == "deck"
    assert out["slow"] == "canvas" and out["elsewhere"] == "canvas"


def test_the_handle_the_moods_row_and_their_controls():
    assert ('<button type="button" id="awSheetHandle" class="aw-sheet-handle" aria-label="Open the deck (on a phone: swipe '
            'up for the deck, down for the canvas)" onclick="AssimilisWorld.sheetHandle()">') in HTML
    menu = JS[JS.index("    openAppearanceMenu(ev) {"):JS.index("    openSettings(section) {")]
    assert '<div class="aw-menu-label">Moods</div>' in menu and "AssimilisWorld.setMood('${jsStr(m)}')" in menu
    assert "if (!MOODS.some(([k]) => k === m)) return false;" in menu
    assert "localStorage.setItem('assimilis-mood', m)" in menu
    assert "if (Date.now() - (swipeWire.last || 0) < 400) return false;   // the swipe already moved" in menu
    assert "const MOODS = [['auto', 'Auto'], ['calm', 'Calm'], ['command', 'Command'], ['theme', 'Off']];" in JS


def test_the_phone_sheet_styles():
    block = CSS[CSS.index("/* Two moods and the phone (the UI brief, slice 5)."):CSS.index("/* The Main Object's command deck (the UI brief of 2026-11-17)")]
    assert "#" not in re.sub(r"#(worldDepths|depthHome|maximizedHost)", "", block)
    assert "@media (max-width: 600px) {" in block and ".aw-sheet-handle { display: none; }" in block
    assert ':root[data-depth-now="room"] .aw-maximized-stage { align-items: flex-end; padding: 10vh 0 0 !important; }' in block
    assert "max-height: 90vh !important; border-radius: 16px 16px 0 0 !important;" in block
    assert "#worldDepths { touch-action: none; }" in block and "touch-action: none; cursor: grab;" in block
    assert ".aw-hud .aw-depths #depthHome { min-width: 44px; min-height: 44px; }" in block     # the eye as home
    assert "animation" not in block.split("*/", 1)[1]           # the sheet has no motion of its own (see the comment)
