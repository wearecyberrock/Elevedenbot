"""Tests for the 1,200-particle murmuration Core center, Hermes core_react tool, and assimilis-holo-lab skill."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SERVER_DIR = REPO_ROOT / "server"
STATIC_DIR = SERVER_DIR / "static"
PLUGIN_DIR = SERVER_DIR / "hermes-plugins" / "hud_display"
SKILL_PATH = REPO_ROOT / "hermes-agent" / "skills" / "creative" / "assimilis-holo-lab" / "SKILL.md"

if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))


def test_particle_core_geom_and_reaction_normalization():
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    script = f"""
const C = require({json.dumps(str(STATIC_DIR / 'assimilis-core.js'))});
const G = C.geom;
console.log(JSON.stringify({{
  count: G.PARTICLE_COUNT,
  kinds: G.REACTION_KINDS,
  q: G.normalizeReaction('?'),
  ex: G.normalizeReaction('!'),
  chk: G.normalizeReaction('done'),
  arr: G.normalizeReaction('arrow', {{ angle: 1.25 }}),
  txt: G.normalizeReaction('hello world from core'),
  obj: G.normalizeReaction({{ reaction: 'text', text: 'ready', duration_ms: 4500 }}),
  orb: G.normalizeReaction('orb')
}}));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=20)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["count"] >= 1200
    assert {"sphere", "question", "exclaim", "arrow-track", "check", "thinking", "wave", "spark", "text"} <= set(out["kinds"])
    assert out["q"]["mode"] == "question" and out["q"]["ms"] == 7000
    assert out["ex"]["mode"] == "exclaim"
    assert out["chk"]["mode"] == "check"
    assert out["arr"]["mode"] == "arrow" and abs(out["arr"]["angle"] - 1.25) < 1e-9
    assert out["txt"]["mode"] == "text" and out["txt"]["text"] == "HELLO WORLD FROM"
    assert out["obj"]["mode"] == "text" and out["obj"]["text"] == "READY" and out["obj"]["ms"] == 4500
    assert out["orb"]["mode"] == "sphere" and out["orb"]["ms"] == 0


def test_hud_panels_queues_core_react_events():
    from api import hud_panels

    before = hud_panels.poll(-1)["seq"]
    ans, status = hud_panels.summon({
        "action": "core_react",
        "reaction": "text",
        "text": "READY",
        "duration_ms": 5000,
    })
    assert status == 200 and ans["ok"] is True
    polled = hud_panels.poll(before)
    events = [e for e in polled["events"] if e.get("type") == "core_react"]
    assert events, "expected core_react event in HUD poll queue"
    ev = events[-1]
    assert ev["reaction"] == "text"
    assert ev["text"] == "READY"
    assert ev["ms"] == 5000


def test_hud_display_plugin_registers_core_react_and_posts():
    if str(PLUGIN_DIR.parent) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR.parent))
    import hud_display
    from hud_display import tools

    registered = {}

    class FakeCtx:
        def register_tool(self, *, name, toolset, schema, handler):
            registered[name] = (toolset, schema, handler)

    hud_display.register(FakeCtx())
    assert {"hud_display", "hud_dismiss", "core_react"} <= set(registered)
    assert registered["core_react"][0] == "hud"
    assert "reaction" in registered["core_react"][1]["parameters"]["properties"]

    posted = []
    with patch.object(tools, "_post", side_effect=lambda p: (posted.append(p), json.dumps({"ok": True, **p}))[1]):
        raw = tools.core_react({"reaction": "question", "duration_ms": 6000})
    assert json.loads(raw)["ok"] is True
    assert posted[-1] == {"action": "core_react", "reaction": "question", "duration_ms": 6000}


def test_frontend_wires_core_react_and_murmuration_core():
    core_js = (STATIC_DIR / "assimilis-core.js").read_text(encoding="utf-8")
    holo_js = (STATIC_DIR / "assimilis-holo.js").read_text(encoding="utf-8")
    notes_js = (STATIC_DIR / "assimilis-notes.js").read_text(encoding="utf-8")
    assert "core-eye core-particles" in core_js
    assert "e.type === 'core_react'" in holo_js
    assert "AssimilisWorld.coreReact" in holo_js
    assert "coreReact(kindOrOpts, opts)" in notes_js
    assert "case 'core_react':" in notes_js


def test_assimilis_holo_lab_skill_meets_hermes_authoring_standards():
    assert SKILL_PATH.is_file(), f"Missing skill file at {SKILL_PATH}"
    text = SKILL_PATH.read_text(encoding="utf-8")
    fm_match = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    assert fm_match, "SKILL.md must start with YAML frontmatter"
    fm = fm_match.group(1)
    desc_match = re.search(r'^description:\s*"([^"]+)"', fm, re.M)
    assert desc_match, "SKILL.md must declare a quoted description"
    desc = desc_match.group(1)
    assert len(desc) <= 60, f"description too long ({len(desc)} > 60): {desc!r}"
    assert desc.endswith("."), f"description must end with a period: {desc!r}"
    for heading in ("## When to Use", "## Prerequisites", "## How to Run", "## Quick Reference", "## Procedure", "## Pitfalls", "## Verification"):
        assert heading in text, f"Missing required Hermes skill heading: {heading}"
    assert "`hud_display`" in text and "`core_react`" in text
