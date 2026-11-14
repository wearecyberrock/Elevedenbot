"""The brand animations follow the owner's reference (seven arms that morph round <-> spike, a pixel-art mascot),
and Assimilis Code is set up so it can actually install, show its web app and pass the owner gate."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
BRAND = REPO / "static" / "brand"
CODE = REPO / "deployment" / "assimilis-code"


def test_welcome_logo_has_seven_arms_that_morph_round_to_spike():
    i = JS.index("const ARMS = [", JS.index("function initWelcomeLogo()"))
    arms = JS[i:JS.index("];", i)]
    assert arms.count("{ angle:") == 7                                   # brand reference: seven arms
    assert "const ROUND = { len: 45, w0: 9.4, w1: 6.8, taperPow: 2.2, curlBoost: 1.6, cap: 0.95 };" in JS
    assert "buildTaperedRibbonPath(pts, mix(ROUND.cap, 1.32))" in JS        # round tip <-> the owner's spike tip
    assert "const ripple = 0.22 * Math.sin(simTime * 0.7 - aIdx * (Math.PI * 2 / ARMS.length));" in JS
    assert "0.34 * Math.sin(simTime * 0.48)" in JS                        # a sway, not a whirl
    assert "awLogoEyeGroup" in JS and "voxels.push(" in JS                # the eye and its particles stay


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
    src = JS[i:JS.index("\n  function initWelcomeLogo()", i)]
    script = src + "\nconsole.log(JSON.stringify(buildPixelRibbonPath([{x:-6,y:-4,r:1.6},{x:-1,y:-4,r:1.6},{x:4,y:-4,r:1.6}])));"
    out = subprocess.run([node, "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    d = json.loads(out.stdout)
    starts = [int(m) for m in re.findall(r"M(-?\d+) ", d)]
    assert min(starts) <= -7                                             # runs start left of zero, not cut at 0
    assert all(seg.endswith("z") for seg in d.split("M")[1:])


def test_assimilis_code_installs_a_real_release_with_its_web_app():
    install = (CODE / "install.sh").read_text(encoding="utf-8")
    assert "VERSION=1.19.5" in install and "2.3.0" not in install          # 2.x was never published on npm
    assert 'OPENCODE_BIN="$(npm prefix -g)/bin/opencode"' in install       # works when npm's bin is not on PATH
    assert '"$INSTALLED" != "$VERSION"' in install and "systemctl try-restart assimilis-code.service" in install
    service = (CODE / "assimilis-code.service").read_text(encoding="utf-8")
    assert "/usr/local/bin/opencode web --hostname 127.0.0.1 --port 7459" in service   # "serve" has no interface
    assert " serve " not in service and "BROWSER=/bin/true" in service


def test_assimilis_code_sign_in_hand_off_is_routed():
    # code. sends unsigned visitors to the main site's hand-off; that route must exist in nginx (not the 404 catch-all).
    for conf in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        site = (REPO / "deployment" / conf).read_text(encoding="utf-8")
        assert "location = /assimilis-code-handoff {" in site, conf
        assert "proxy_pass http://127.0.0.1:8793/v1/code-handoff;" in site and "limit_except GET { deny all; }" in site
        assert site.index("location = /assimilis-code-handoff {") < site.index("    location /assimilis-api/ {")
    nginx = (CODE / "nginx-code.conf").read_text(encoding="utf-8")
    assert "return 302 https://elevedenbot.tech/assimilis-code-handoff;" in nginx
    assert "location = /_assimilis_code_auth {" in nginx and 'proxy_set_header Cookie "";' in nginx
    assert "url: 'https://code.elevedenbot.tech/'" in JS
