"""The floating character (tentacles > eye > mascot) and the hooks Assimilis Desktop uses in the World.
The desktop app's own suite is components/assimilis-desktop (node --test; the Electron run is test/electron.e2e.js)."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BRAND = REPO / "static" / "brand"
BUDDY = (BRAND / "assimilis-buddy.js").read_text(encoding="utf-8")
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
DEPLOY = REPO / "deployment"
DESKTOP = REPO.parent / "components" / "assimilis-desktop"


def test_buddy_cycles_tentacles_eye_mascot_with_the_brand_pieces():
    assert "const ORDER = ['tentacles', 'eye', 'mascot', 'eye'];" in BUDDY
    assert "window.AssimilisLogo.mount(logoEl" in BUDDY                       # the same live seven-armed logo
    assert "logo.triggerDispersion()" in BUDDY                                # arms burst into the eye
    assert "assimilis-mascot-animated.svg" in BUDDY and "image-rendering:pixelated" in BUDDY
    assert "'#3d8c6e'" in BUDDY and "'#e61478'" in BUDDY                      # Assimilis green and the eye's magenta
    assert "burst('gather')" in BUDDY and "burst('scatter')" in BUDDY         # pixels gather into the mascot and back


def test_buddy_rests_under_reduced_motion_and_while_hidden():
    assert "prefers-reduced-motion: reduce" in BUDDY
    assert "if (opts.cycle === false || reduced() || thinking) return;" in BUDDY
    assert "if (alive && visible()) raf = requestAnimationFrame(frame);" in BUDDY
    assert "isVisible: () => visible() && mode !== 'mascot'" in BUDDY        # the logo sleeps behind the mascot
    assert "mascotEl.style.visibility = 'hidden'" in BUDDY


def test_assimilated_overlay_floats_the_buddy():
    js = (DEPLOY / "assimilated" / "assimilated.js").read_text(encoding="utf-8")
    assert "window.AssimilisBuddy.mount(el.firstChild" in js and "assetBase: '/assimilis-brand/'" in js
    for conf in ("assimilis-code/nginx-opencode-8443.conf", "assimilis-opendesign/nginx-opendesign.conf"):
        text = (DEPLOY / conf).read_text(encoding="utf-8")
        assert text.count('assimilis-logo-live.js"></script><script defer src="/assimilis-brand/assimilis-buddy.js"></script>') == text.count("<script defer src=\"/assimilis-assimilated.js\"") >= 1


def test_world_offers_ask_transcribe_and_stop_for_the_desktop():
    assert "async ask(text) {" in JS and "await submitCommand(said);" in JS
    assert "if (!sawBusy && Date.now() - start > 4000) break;" in JS          # a canvas command needs no answer
    assert "async transcribeAudio(base64, mime) {" in JS and "return transcribeBlob(new Blob([bytes]" in JS
    assert "addSpokenText(await transcribeBlob(blob));" in JS                 # one transcriber for both
    assert "stopAsking() {" in JS


def test_desktop_app_is_clean_room_and_uses_the_shared_brand():
    pkg = (DESKTOP / "package.json").read_text(encoding="utf-8")
    assert '"electron": "45.3.2"' in pkg and '"dependencies"' not in pkg
    sync = (DESKTOP / "scripts" / "sync-brand.js").read_text(encoding="utf-8")
    assert "'webui', 'static', 'brand'" in sync and "'assimilis-buddy.js'" in sync
    code = "\n".join(p.read_text(encoding="utf-8") for p in [DESKTOP / "main.js", DESKTOP / "preload.js", *sorted((DESKTOP / "app").glob("*.js"))])
    assert "roamies" not in code.lower() and "gg-agent" not in code
