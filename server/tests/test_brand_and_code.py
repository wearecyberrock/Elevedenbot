"""The brand animations follow the owner's reference (seven arms that morph round <-> spike, a pixel-art mascot),
and Assimilis Code is set up so it can actually install, show its web app and pass the owner gate."""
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
CODE = REPO / "deployment" / "assimilis-code"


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


def test_assimilis_code_installs_a_real_release():
    install = (CODE / "install.sh").read_text(encoding="utf-8")
    assert "VERSION=1.19.5" in install and "2.3.0" not in install          # 2.x was never published on npm
    assert 'OPENCODE_BIN="$(npm prefix -g)/bin/opencode"' in install       # works when npm's bin is not on PATH
    assert '"$INSTALLED" != "$VERSION"' in install and "nginx" not in install.split("echo")[0]
    service = (CODE / "assimilis-code.service").read_text(encoding="utf-8")
    assert "/usr/local/bin/opencode serve --hostname 127.0.0.1 --port 7459" in service   # headless: the World is the UI


def test_assimilis_code_needs_no_dns_or_subdomain():
    assert not (CODE / "nginx-code.conf").exists()
    for rel in ("deployment/nginx-site.conf", "deployment/assimilis-nginx-site.conf", "deployment/owner-gate.mjs",
                "deployment/login.js", "deployment/assimilis-code/assimilis-code.service", "static/assimilis-notes.js"):
        assert "code.elevedenbot.tech" not in (REPO / rel).read_text(encoding="utf-8"), rel
        assert "code-handoff" not in (REPO / rel).read_text(encoding="utf-8"), rel
    deploy = (REPO.parent / "controlplane" / "deployment_app.py").read_text(encoding="utf-8")
    assert "code-handoff" not in deploy and "code-redeem" not in deploy
    # The World draws it and reaches OpenCode through the Assimilis server.
    assert "if (obj.appId === 'opencode') return buildCodeAgentHtml(obj);" in JS
    assert "assimilisApi('/api/opencode/call', { method, path, body })" in JS
    assert "apiRoot() + 'api/opencode/events'" in JS
    routes = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/opencode/call":' in routes and 'if parsed.path == "/api/opencode/events":' in routes


def test_opencode_bridge_allows_only_safe_requests():
    from api import opencode_proxy as oc
    for method, path in (("GET", "/session"), ("POST", "/session/ses_1/prompt_async"), ("POST", "/session/ses_1/abort"),
                         ("GET", "/session/ses_1/message"), ("GET", "/config/providers")):
        assert oc.allowed(method, path), (method, path)
    for method, path in (("POST", "/pty"), ("GET", "/pty/x/connect"), ("POST", "/session/ses_1/shell"), ("PUT", "/config"),
                         ("POST", "/tui/submit-prompt"), ("POST", "/mcp"), ("POST", "/instance/dispose"), ("DELETE", "/session")):
        assert not oc.allowed(method, path), (method, path)
    with pytest.raises(oc.OpenCodeError):                                # PATCH /config: the default model only
        oc.call("PATCH", "/config", {"permission": {"bash": "allow"}})
    with pytest.raises(oc.OpenCodeError):
        oc.call("GET", "/session/../pty")
    with pytest.raises(oc.OpenCodeError):
        oc.call("POST", "/session/s/permissions/p", {"response": "yes-please"})
    with pytest.raises(oc.OpenCodeError):
        oc.call("PUT", "/auth/anthropic", {"type": "oauth", "key": "x" * 20})


def test_opencode_bridge_forwards_to_the_local_service(monkeypatch):
    import http.server
    import threading
    from api import opencode_proxy as oc
    seen = []

    class Fake(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _reply(self, payload):
            data = json.dumps(payload).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            seen.append(("GET", self.path))
            self._reply([{"id": "ses_1", "title": "Fix the login page"}])

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            seen.append(("POST", self.path, json.loads(body or b"null")))
            self._reply(True)

    server = http.server.HTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        monkeypatch.setattr(oc, "PORT", server.server_address[1])
        assert oc.call("GET", "/session") == (200, [{"id": "ses_1", "title": "Fix the login page"}])
        body = {"parts": [{"type": "text", "text": "hello"}]}
        assert oc.call("POST", "/session/ses_1/prompt_async", body) == (200, True)
        assert seen == [("GET", "/session"), ("POST", "/session/ses_1/prompt_async", body)]
        monkeypatch.setattr(oc, "PORT", 1)               # nothing listens: a clear "not running" answer
        status, data = oc.call("GET", "/session")
        assert status == 503 and "install.sh" in data["error"]
    finally:
        server.shutdown()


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


# ── Assimilated, not renamed: OpenCode and Open Design (owner, 2026-11-14) ────────────────────────────────────

DEPLOY = REPO / "deployment"


def test_apps_are_assimilated_not_renamed():
    assert "name: 'OpenCode · assimilated'" in JS and "name: 'Open Design · assimilated'" in JS
    assert "name: 'Assimilis Code'" not in JS and "name: 'Assimilis Design'" not in JS
    assert "obj.title === 'Assimilis Code') obj.title = 'OpenCode · assimilated'" in JS        # saved objects follow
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


def test_full_opencode_on_8443_is_owner_gated_and_cookie_free():
    conf = (CODE / "nginx-opencode-8443.conf").read_text(encoding="utf-8")
    assert "listen 8443 ssl" in conf and "auth_request /_assimilis_owner_check;" in conf
    assert '"https://elevedenbot.tech:8443" "https://elevedenbot.tech";' in conf    # only its own origin is mapped
    assert "proxy_set_header Origin $assimilis_code_gate_origin;" in conf
    assert "proxy_pass http://127.0.0.1:7458;" in conf and 'proxy_set_header Cookie "";' in conf
    assert 'data-app="OpenCode"' in conf
    # Stage 2.1: the World's "open full OpenCode" button opens the same-origin /opencode/ app (behind the login).
    assert "openShellTabOrWindow('opencode', '/opencode/');" in JS


def test_opencode_models_share_keys_default_and_follow_assimilis():
    from api import opencode_proxy as ocp
    assert ocp.allowed("PATCH", "/config")
    with pytest.raises(ocp.OpenCodeError):
        ocp._check("PATCH", "/config", {"permission": {"edit": "allow"}})          # never a general config write
    with pytest.raises(ocp.OpenCodeError):
        ocp._check("PATCH", "/config", {"model": "anthropic/x", "share": "auto"})
    ocp._check("PATCH", "/config", {"model": "anthropic/claude-sonnet-5-5"})
    assert ocp.ASSIMILIS_TO_OPENCODE["gemini"] == "google"
    for route in ('"/api/opencode/share-keys"', '"/api/opencode/assimilis-model"'):
        assert route in (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert "{ id: '@assimilis', label: 'Same as Assimilis chat'" in JS
    assert "oc('PATCH', '/config', { model: o.ocModel })" in JS


def test_share_keys_sends_keys_server_side_only(monkeypatch, tmp_path):
    from api import opencode_proxy as ocp, providers
    (tmp_path / ".env").write_text("ANTHROPIC_API_KEY=sk-ant-test-123456\nOPENROUTER_API_KEY=or-test-abcdef12\n")
    monkeypatch.setattr(providers, "_get_hermes_home", lambda: tmp_path)
    sent = []
    monkeypatch.setattr(ocp, "call", lambda m, p, body=None, query=None: sent.append((m, p, body)) or (200, True))
    status, data = ocp.share_keys()
    assert status == 200 and sorted(data["shared"]) == ["anthropic", "openrouter"]
    assert "sk-ant" not in str(data)                                             # the reply never carries a key
    assert ("PUT", "/auth/anthropic", {"type": "api", "key": "sk-ant-test-123456"}) in sent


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
