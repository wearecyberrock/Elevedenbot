"""The floating character (tentacles > eye > mascot) and the hooks Assimilis Desktop uses in the World.
The desktop app's own suite is components/assimilis-desktop (node --test; the Electron run is test/electron.e2e.js)."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BRAND = REPO / "static" / "brand"
BUDDY = (BRAND / "assimilis-buddy.js").read_text(encoding="utf-8")
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
DEPLOY = REPO / "deployment"
DESKTOP = REPO.parent / "components" / "assimilis-desktop"


def test_buddy_is_the_icon_and_the_eye_only():
    # Owner, 2026-11-14: the mascot did not fit; the floating character is the tentacles and the eye.
    assert "const ORDER = ['tentacles', 'eye'];" in BUDDY
    assert "window.AssimilisLogo.mount(host, {" in BUDDY                    # the same live seven-armed logo
    assert "logo.triggerDispersion()" in BUDDY                              # arms burst into the eye
    assert "mascot" not in BUDDY.split("*/", 1)[1] and "<img" not in BUDDY


def test_buddy_rests_under_reduced_motion_and_while_hidden():
    assert "prefers-reduced-motion: reduce" in BUDDY
    assert "if (opts.cycle === false || reduced()) return;" in BUDDY
    assert "timer = setTimeout(() => { if (!visible()) { schedule(); return; } next(); }, wait);" in BUDDY
    assert "isVisible: visible" in BUDDY                                    # the logo draws no frames while hidden


def test_assimilated_overlay_floats_the_buddy():
    js = (DEPLOY / "assimilated" / "assimilated.js").read_text(encoding="utf-8")
    assert "window.AssimilisBuddy.mount(el.firstChild" in js
    for conf in ("assimilis-code/nginx-opencode-8443.conf", "assimilis-opendesign/nginx-opendesign.conf"):
        text = (DEPLOY / conf).read_text(encoding="utf-8")
        assert text.count('assimilis-logo-live.js"></script><script defer src="/assimilis-brand/assimilis-buddy.js"></script>') == text.count("<script defer src=\"/assimilis-assimilated.js\"") >= 1


def test_world_offers_ask_transcribe_and_stop_for_the_desktop():
    assert "async ask(text, opts) {" in JS and "await submitCommand(said);" in JS
    assert "if (!sawBusy && Date.now() - start > 4000) break;" in JS          # a canvas command needs no answer
    assert "async transcribeAudio(base64, mime) {" in JS and "return transcribeBlob(new Blob([bytes]" in JS
    assert "addSpokenText(await transcribeBlob(blob));" in JS                 # one transcriber for both
    assert "stopAsking() {" in JS


def test_desktop_app_is_clean_room_and_uses_the_shared_brand():
    pkg = (DESKTOP / "package.json").read_text(encoding="utf-8")
    assert '"electron": "45.3.2"' in pkg and '"uiohook-napi": "1.5.5"' in pkg
    sync = (DESKTOP / "scripts" / "sync-brand.js").read_text(encoding="utf-8")
    assert "'webui', 'static', 'brand'" in sync and "'assimilis-buddy.js'" in sync
    code = "\n".join(p.read_text(encoding="utf-8") for p in [DESKTOP / "main.js", DESKTOP / "preload.js", *sorted((DESKTOP / "app").glob("*.js"))])
    assert "roamies" not in code.lower() and "gg-agent" not in code


def test_app_icon_is_the_owners_reference_icon():
    # Owner, 2026-11-14: the app icon is the reference's left icon (seven smooth curling arms, no eye), not a frame
    # of the animated logo.
    from PIL import Image
    gen = (REPO / "scripts" / "gen_app_icon.py").read_text(encoding="utf-8")
    assert "assimilis-brand-reference.jpg" in gen
    for size in (512, 256, 64):
        im = Image.open(BRAND / f"assimilis-app-icon-{size}.png")
        assert im.size == (size, size) and im.mode == "RGBA"
        assert im.getpixel((0, 0))[3] == 0                                       # rounded, transparent corners
        r, g, b, _ = im.getpixel((size // 8, size // 2 + size // 4))
        assert (r, g, b) != (255, 255, 255)
    big = Image.open(BRAND / "assimilis-app-icon-512.png").convert("RGB")
    greens = sum(1 for x in range(0, 512, 4) for y in range(0, 512, 4) if big.getpixel((x, y))[1] > 110 and big.getpixel((x, y))[0] < 110)
    magentas = sum(1 for x in range(0, 512, 4) for y in range(0, 512, 4) if big.getpixel((x, y))[0] > 180 and big.getpixel((x, y))[1] < 80)
    assert greens > 2000 and magentas == 0                                        # green arms, no eye
    sync = (DESKTOP / "scripts" / "sync-brand.js").read_text(encoding="utf-8")
    assert "const APP_ICON = 'assimilis-app-icon-512.png';" in sync


def test_world_takes_a_screenshot_from_the_desktop_and_hides_its_blocks():
    assert "async ask(text, opts) {" in JS
    assert "/^data:image\\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(opts.image)" in JS      # only an image data URL
    assert "stagedFiles.push(new File([bytes], 'screen.'" in JS
    for block in ("desktop_actions", "desktop_hint", "desktop_cards"):
        assert f"replace(/<{block}>" in JS


def test_world_runs_background_agents_without_taking_over_your_conversation():
    assert "async startAgent(task, name) {" in JS and "agentStatus(id) {" in JS and "stopAgent(id) {" in JS
    assert "rootState().activeConversationId = keep;" in JS                    # your conversation stays active
    assert "if (running >= 3) return" in JS                                    # at most three at once
