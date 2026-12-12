"""The brand animations follow the owner's reference (seven arms that morph round <-> spike, a pixel-art mascot),
and the World's coding agent needs no subdomain of its own."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
BRAND = REPO / "static" / "brand"


LOGO = (BRAND / "assimilis-logo-live.js").read_text(encoding="utf-8")


def test_welcome_logo_has_seven_arms_that_morph_round_to_spike():
    i = LOGO.index("const ARMS = [")
    arms = LOGO[i:LOGO.index("];", i)]
    assert arms.count("{ angle:") == 7                                   # brand reference: seven arms
    assert "const ROUND = { len: 45, w0: 9.4, w1: 6.8, taperPow: 2.2, curlBoost: 1.6, cap: 0.95 };" in LOGO
    assert "buildTaperedRibbonPath(pts, mix(ROUND.cap, 1.32))" in LOGO      # round tip <-> the owner's spike tip
    assert "const ripple = 0.22 * Math.sin(simTime * 0.7 - aIdx * (Math.PI * 2 / ARMS.length));" in LOGO
    assert "0.34 * Math.sin(simTime * 0.48)" in LOGO                      # a sway, not a whirl
    assert "EyeGroup" in LOGO and "voxels.push(" in LOGO                  # the eye and its particles stay


def test_one_live_logo_for_the_world_and_the_sign_in_page():
    # The owner's favourite: the arms turning into the eye's pixel cloud. One copy, used everywhere.
    assert "window.AssimilisLogo.mount(host, {" in JS and "idPrefix: 'awLogo'" in JS and "const ARMS = [" not in JS
    html = (STATIC / "notes.html").read_text(encoding="utf-8")
    assert html.index("brand/assimilis-logo-live.js") < html.index("assimilis-notes.js?v=")
    login_html = (REPO / "deployment" / "login.html").read_text(encoding="utf-8")
    login_js = (REPO / "deployment" / "login.js").read_text(encoding="utf-8")
    assert login_html.index("/assimilis-brand/assimilis-logo-live.js") < login_html.index("/assimilis-login.js")
    assert "AssimilisLogo.mount(byId('logo'), {idPrefix: 'signinLogo', firstDispersionAt: 1.2, dispersionEvery: 4.5})" in login_js
    for conf in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        assert "(?:svg|png|js))$" in (REPO / "deployment" / conf).read_text(encoding="utf-8")
    assert "if (visible && (!reduced() || !drawnOnce))" in LOGO            # a still frame under reduced motion


@pytest.mark.parametrize("name", ["assimilis-logo-animated.svg", "assimilis-logo-thinking.svg"])
def test_static_logo_animations_match_the_live_logo(name):
    svg = (BRAND / name).read_text(encoding="utf-8")
    assert svg.count('<animate attributeName="d"') == 7
    assert "rotate(230deg)" not in svg and "rotate(22deg)" in svg          # sway instead of spin
    assert 'class="eye-core"' in svg and 'class="vx vx1"' in svg           # eye and pixel bits untouched
    assert len(svg.encode()) < 90_000
    gen = (REPO / "scripts" / "gen_brand_logo_svg.mjs").read_text(encoding="utf-8")
    assert "const ROUND = { len: 45, w0: 9.4, w1: 6.8, taperPow: 2.2, curlBoost: 1.6, cap: 0.95 };" in gen


def test_mascot_tentacles_are_pixel_art():
    i = JS.index("function initPromptMascot()")
    mascot = JS[i:JS.index("mascotCtrl = {", i)]
    assert "buildTaperedRibbonPath(" not in mascot                        # nothing smooth on the mascot
    assert mascot.count("buildPixelRibbonPath(pts)") == 3                 # head, feelers, sprouts
    assert '<circle id="petHeadTipBud"' not in mascot
    assert "const reach = 24 * Math.max(0.08, unfoldFrac);" in mascot      # long enough to hook over


def test_pixel_rasteriser_handles_negative_coordinates():
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    i = JS.index("  function buildPixelRibbonPath(pts) {")
    src = JS[i:JS.index("\n  }\n", i) + 4]
    script = src + "\nconsole.log(JSON.stringify(buildPixelRibbonPath([{x:-6,y:-4,r:1.6},{x:-1,y:-4,r:1.6},{x:4,y:-4,r:1.6}])));"
    out = subprocess.run([node, "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    d = json.loads(out.stdout)
    starts = [int(m) for m in re.findall(r"M(-?\d+) ", d)]
    assert min(starts) <= -7                                             # runs start left of zero, not cut at 0
    assert all(seg.endswith("z") for seg in d.split("M")[1:])


def test_assimilis_code_needs_no_dns_or_subdomain():
    for rel in ("deployment/nginx-site.conf", "deployment/assimilis-nginx-site.conf", "deployment/owner-gate.mjs",
                "deployment/login.js", "static/assimilis-notes.js"):
        assert "code.elevedenbot.tech" not in (REPO / rel).read_text(encoding="utf-8"), rel
        assert "code-handoff" not in (REPO / rel).read_text(encoding="utf-8"), rel
    deploy = (REPO.parent / "controlplane" / "deployment_app.py").read_text(encoding="utf-8")
    assert "code-handoff" not in deploy and "code-redeem" not in deploy
    # OpenCode and T3 Code were removed (owner decision 2026-12-12): the World's Coder card hands the task to the
    # coding route (Claude Code, Codex or the Antigravity CLI) through the generic delegate door.
    assert "if (obj.appId === 'coder') return buildCoderHtml(obj);" in JS
    assert "/api/opencode/" not in JS
    routes = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert "/api/opencode/" not in routes and '"/t3code' not in routes

def test_mascot_has_no_tip_lights_and_eats_with_a_kirby_inhale():
    i = JS.index("function initPromptMascot()")
    mascot = JS[i:JS.index("mascotCtrl = {", i)]
    assert "headTipBud.setAttribute('opacity', '0');" in mascot and "vis.bud.setAttribute('opacity', '0');" in mascot
    assert "const INHALE_RANGE = 240;" in mascot                          # plants and inhales from a distance
    assert "stepWinds(dt, mouthScreenX, mouthScreenY, st.inhale);" in mascot  # suction streaks
    assert "st.puffVel += 16;" in mascot                                  # each gulp kicks the spring
    assert "st.puffVel += (-150 * st.puff - 9 * st.puffVel) * dt;" in mascot   # damped squash & stretch
    assert "squashX *= 1 + p + st.inhale * 0.24" in mascot                # swells while inhaling


# ── The eye indicators: thinking, loading, assimilating (owner, 2026-11-14) ──────────────────────────────────

def test_eye_indicators_are_generated_pixel_svgs_that_rest_under_reduced_motion():
    import subprocess
    gen = REPO / "scripts" / "gen_brand_eye_svg.mjs"
    kinds = ("thinking", "loading", "assimilating", "lite-thinking", "lite-loading", "lite-assimilating")
    before = {k: (STATIC / "brand" / f"assimilis-eye-{k}.svg").read_text() for k in kinds}
    subprocess.run(["node", str(gen)], check=True, capture_output=True, timeout=60)
    for kind, text in before.items():
        assert (STATIC / "brand" / f"assimilis-eye-{kind}.svg").read_text() == text, f"{kind} is out of date: run {gen.name}"
        # Assimilis V2: the arc reactor, not the eye (AGENTS.md); it still rests under reduced motion.
        assert 'class="ring"' in text and 'class="core"' in text and "prefers-reduced-motion" in text
        assert "<script" not in text


def test_the_world_uses_the_eye_for_thinking_loading_and_assimilating():
    js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
    html = (STATIC / "notes.html").read_text(encoding="utf-8")
    assert "function chatWaitingHtml(m)" in js and "eyeIcon('loading', 22)" in js and "eyeIcon('assimilating', 22)" in js
    assert "if (isAssimilationTurn(userText)) assistantMsg.assimilate = true;" in js
    assert "Assimilating…" in js and "mascotCtrl.setAssimilating(assimilating)" in js
    assert js.count("loadingHtml(") >= 10 and "busyLabel('Checking…')" in js
    assert 'id="awBoot"' in html and "assimilis-eye-loading.svg" in html and "finishBoot" in js
    assert "<span class=\"spin\">" not in js                                          # the old spinning spark
    sw = (STATIC / "service_worker.js").read_text(encoding="utf-8")
    assert all(f"brand/assimilis-eye-{k}.svg" in sw for k in ("loading", "lite-thinking", "lite-loading", "lite-assimilating"))
    assert "assimilis-eye-lite-${kind}.svg" in js                                     # low detail in the World


def test_low_detail_reactor_has_no_glow():
    # Assimilis V2: the lite indicators are the reactor without its blurred glow (cheap to draw many of).
    for kind in ("thinking", "loading", "assimilating"):
        svg = (STATIC / "brand" / f"assimilis-eye-lite-{kind}.svg").read_text()
        assert 'class="core"' in svg and "feGaussianBlur" not in svg, kind
    assert not (STATIC / "brand-review.html").exists()


# ── Assimilated, not renamed: Open Design (owner, 2026-11-14) ─────────── ────────────────────────────────────

DEPLOY = REPO / "deployment"


def test_apps_are_assimilated_not_renamed():
    assert "name: 'Open Design · assimilated'" in JS
    assert "name: 'Assimilis Code'" not in JS and "name: 'Assimilis Design'" not in JS
    design = (DEPLOY / "assimilis-opendesign" / "nginx-opendesign.conf").read_text(encoding="utf-8")
    assert 'content:"Assimilis Design"' not in design and ".home-hero__title" not in design   # upstream title kept
    assert design.count('/assimilis-assimilated.js" data-app="Open Design"') == 2              # /design/ and /projects/


def test_assimilated_layer_overlay_is_click_through_hideable_and_calm():
    js = (DEPLOY / "assimilated" / "assimilated.js").read_text(encoding="utf-8")
    css = (DEPLOY / "assimilated" / "assimilated.css").read_text(encoding="utf-8")
    assert "pointer-events: none" in css                                        # never blocks a click
    assert "store.set('assimilis-overlay', hidden ? 'off' : 'on')" in js         # the hide toggle is remembered
    assert "reduced()" in js and "document.hidden" in js                         # still under reduced motion, rests hidden
    assert "window.AssimilisLogo.mount(" in js                                   # the same live logo
    assert "store.get('hermes-theme')" in js and "assimilis-force-dark" in css   # follows the Assimilis theme
    for conf in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        text = (DEPLOY / conf).read_text(encoding="utf-8")
        assert "location = /assimilis-assimilated.js" in text and "location = /assimilis-assimilated.css" in text


def test_conversation_model_picker_is_themed_grouped_and_searchable():
    html = (STATIC / "notes.html").read_text(encoding="utf-8")
    assert 'id="mp-conv"' in html and 'id="cmdModelSel"' not in html            # no native white list
    assert "function openModelMenu(key, anchor)" in JS and 'placeholder="Search ${(picker.list || []).length} models…"' in JS
    assert "aw-mm-group" in JS and "ArrowDown" in JS
    css = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
    assert ".aw-model-menu .aw-mm-item" in css and "color: var(--text)" in css


def test_world_shows_the_name_beside_the_icon():
    html = (STATIC / "notes.html").read_text(encoding="utf-8")
    assert '<span class="aw-wordmark">Assimilis</span></a>' in html
