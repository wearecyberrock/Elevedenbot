"""The price desk (parallax · assimilated; copy-first, 2026-11-17): Parallax's own registry, request builders and
price quoting, running in the card. Nothing is sent to a provider from here.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
COMP = REPO / "components" / "parallax"
BUILD = ROOT / "static" / "vendor" / "parallax" / "parallax.js"
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "static" / "assimilis-plugins.json").read_text())["plugins"]}
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed: the generator and the build's check run in Node")
GEN = str(ROOT / "scripts" / "gen_parallax.mjs")


def _node(script: str) -> dict:
    out = subprocess.run([NODE, "-e", script], capture_output=True, text=True, cwd=str(REPO), timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


@needs_node
def test_the_build_is_what_the_original_gives():
    out = subprocess.run([NODE, GEN, "--check"], capture_output=True, text=True, cwd=str(REPO))
    assert out.returncode == 0 and "up to date" in out.stdout, out.stdout + out.stderr
    src = json.loads((COMP / "SOURCE.json").read_text())
    assert src["commit"] == "f1bad631c83ba528216466c551a0a42e816cb9a2"
    text = BUILD.read_text()
    assert src["commit"] in text and "Copyright (c) 2026 Nick Vasilescu" in text
    assert src["commit"][:12] in JS                      # the card asks for this copy's build by its commit
    lic = (COMP / "LICENSE").read_text()
    assert lic.startswith("MIT License") and (BUILD.parent / "LICENSE").read_text() == lic
    assert src["commit"] in (REPO / "NOTICE.md").read_text()


@needs_node
def test_parallaxs_own_registry_check_passes_against_the_build():
    out = subprocess.run([NODE, GEN, "--verify"], capture_output=True, text=True, cwd=str(REPO), timeout=240)
    assert out.returncode == 0, out.stdout[-800:] + out.stderr[-400:]
    assert "39 models, 10029 combinations checked." in out.stdout
    assert "Every combination has an exact price." in out.stdout


@needs_node
def test_a_price_follows_the_controls():
    r = _node("""
      const P = require('./webui/static/vendor/parallax/parallax.js');
      const m = P.getModel('veo-3.1-lite');
      const price = (raw) => { const values = P.resolveValues(m, raw, {}); const q = P.quoteJob(m, { prompt: 'x', values, filled: {}, count: 1 }); return [q.usdPerJob, q.millicredits, q.exact, q.request.endpoint]; };
      const s = P.getModel(P.modelsFor('speech')[0].id);
      const say = (text) => P.quoteJob(s, { prompt: text, values: P.resolveValues(s, {}, {}), filled: {}, count: 1 }).usdPerJob;
      console.log(JSON.stringify({ silent: price({ duration: '4', resolution: '720p', audio: false }), sound: price({ duration: '4', resolution: '720p', audio: true }),
        surfaces: ['image', 'video', 'speech', 'music', 'avatar'].map((k) => P.modelsFor(k).length), short: say('Hello'), long: say('Hello'.repeat(40)),
        credits: P.formatCredits(3400) }));
    """)
    assert r["silent"][:3] == [0.12, 3400, True] and r["sound"][0] > r["silent"][0]
    assert r["surfaces"] == [8, 24, 5, 2, 1] and r["long"] > r["short"] > 0 and r["credits"] == "3.4"


def test_the_card_sends_nothing():
    card = JS[JS.index("// The price desk (parallax · assimilated)"):JS.index("PLUG_NATIVE.parallax = {")]
    assert "fetch(" not in card and "assimilisApi(" not in card       # only the registry file is loaded, as a script
    assert "vendor/parallax/parallax.js?v=" in card and "Nothing is sent or charged from here" in card
    assert not (ROOT / "api" / "world_parallax.py").exists()            # and there is no server side to call


def test_the_card_and_the_catalog():
    spec = CATALOG["parallax"]
    assert spec["native"] == "parallax" and "components/parallax/" in spec["licence_note"]
    for needle in ("PLUG_NATIVE.parallax = {", "function pxQuote(obj, m)", "P.quoteJob(m,", "P.visibleControls(m, d.values, d.filled)",
                   "px(objId, act, a, b) { return pxAct(objId, act, a, b); }", "its own code is copied in, with its notice kept"):
        assert needle in JS, needle
    assert not (COMP / ".env.example").exists()
