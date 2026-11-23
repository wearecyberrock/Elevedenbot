"""Errands (nod · assimilated; copy-first, 2026-11-17): Nod's own errand skills, and a plan drafted from one.

The server's model is a stand-in here. The card and the server module have no way to act: they only write text.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
COMP = REPO / "components" / "nod"
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "static" / "assimilis-plugins.json").read_text())["plugins"]}
NODE = shutil.which("node")


@pytest.fixture()
def nod():
    from api import world_nod
    return world_nod


@pytest.mark.skipif(not NODE, reason="Node isn't installed: the copy check runs in Node")
def test_the_skills_are_nods_own_files_unchanged():
    out = subprocess.run([NODE, str(ROOT / "scripts" / "gen_nod.mjs"), "--check"], capture_output=True, text=True, cwd=str(REPO))
    assert out.returncode == 0 and "up to date (39 skill files)" in out.stdout, out.stdout + out.stderr


def test_the_copy_keeps_its_licence_and_notice_and_leaves_the_gpl_file_out():
    src = json.loads((COMP / "SOURCE.json").read_text())
    assert src["commit"] == "3aa448e72f64528a48c28d6cc3d69d04e9343a4c"
    assert "Apache License" in (COMP / "LICENSE").read_text()[:200]
    notice = (COMP / "NOTICE").read_text()
    assert "Copyright 2026 n8n GmbH" in notice
    for name in ("LICENSE", "NOTICE"):                    # Apache-2.0: both travel with the files that are used
        assert (ROOT / "api" / "nod" / "skills" / name).read_bytes() == (COMP / name).read_bytes()
    # Nod's NOTICE names one GPL-3.0-or-later file. Copyleft code is not copied into Assimilis.
    assert "src/providers/local-speech/phonemizer-worker.ts" in notice
    assert not (COMP / "src" / "providers" / "local-speech" / "phonemizer-worker.ts").exists()
    assert (COMP / "src" / "providers" / "local-speech" / "phonemizer.ts").exists()
    ours = (REPO / "NOTICE.md").read_text()
    assert src["commit"] in ours and "phonemizer-worker.ts" in ours and "Copyright 2026 n8n GmbH" in ours
    assert not (COMP / ".env.example").exists()


def test_the_skills_list(nod):
    payload, code = nod.handle({"op": "skills"})
    assert code == 200
    by = {s["id"]: s for s in payload["skills"]}
    errands = [s for s in payload["skills"] if s["kind"] == "errand"]
    assert len(payload["skills"]) == 31 and len(errands) == 25
    assert by["subscriptions-and-bills"]["title"] == "Subscriptions and bills"
    assert by["subscriptions-and-bills"]["description"].startswith("Find recurring charges, compare service plans")
    # How Nod's own machine works, and what needs Nod's own surroundings, isn't offered as an errand.
    for sid in ("artifacts", "connected-apps", "schedules-and-watches", "video-links", "n8n", "visual-replies"):
        assert by[sid]["kind"] == "core", sid
    one, code = nod.handle({"op": "skill", "id": "calendar"})
    assert code == 200 and one["text"].startswith("# Calendar") and one["reference_texts"][0]["file"] == "references/recurrence.md"
    assert one["text"] in (COMP / "src/runtime/skills/calendar/SKILL.md").read_text()


def test_a_plan_is_drafted_from_the_skill_with_the_servers_model(nod):
    seen = {}

    def model(system, user):
        seen.update(system=system, user=user)
        return "1. Check the renewal date.\n2. Cancel the trial. Needs your yes"

    payload, code = nod.handle({"op": "draft", "id": "subscriptions-and-bills", "task": "Cancel the sample trial  before the 30th"}, llm=model)
    assert code == 200 and payload["plan"].startswith("1. Check the renewal date.") and payload["title"] == "Subscriptions and bills"
    assert seen["user"] == "Cancel the sample trial before the 30th"
    guide = (COMP / "src/runtime/skills/subscriptions-and-bills/SKILL.md").read_text().split("---\n", 2)[2].strip()
    assert guide in seen["system"]                        # Nod's own text is the guide, whole
    assert "You cannot act" in seen["system"] and "Needs your yes" in seen["system"] and "Never say that something was done" in seen["system"]


def test_what_it_refuses(nod):
    model = lambda s, u: "x"                              # noqa: E731
    for body, why in (({"op": "draft", "id": "artifacts", "task": "x"}, "isn't an errand"),
                      ({"op": "draft", "id": "n8n", "task": "x"}, "isn't an errand"),
                      ({"op": "draft", "id": "travel", "task": "  "}, "Say what the errand is"),
                      ({"op": "draft", "id": "travel", "task": "x" * 4001}, "under 4000"),
                      ({"op": "draft", "id": "../../etc", "task": "x"}, "Choose a skill"),
                      ({"op": "skill", "id": "no-such"}, "no skill by that name")):
        payload, code = nod.handle(body, llm=model)
        assert code == 400 and why in payload["error"], body
    payload, code = nod.handle({"op": "draft", "id": "travel", "task": "x"}, llm=None)
    assert code == 400 and "isn't available" in payload["error"]

    def broken(system, user):
        raise RuntimeError("secret internals")
    payload, code = nod.handle({"op": "draft", "id": "travel", "task": "x"}, llm=broken)
    assert code == 400 and "secret internals" not in payload["error"] and "RuntimeError" in payload["error"]


def test_it_can_only_write(nod):
    src = (ROOT / "api" / "world_nod.py").read_text()
    for banned in ("import subprocess", "import requests", "urllib", "import socket", "os.system", "open(", ".write_text("):
        assert banned not in src, banned


def test_the_route_the_catalog_and_the_card():
    routes = (ROOT / "api" / "routes.py").read_text()
    assert 'parsed.path == "/api/world/nod"' in routes and "world_nod.handle(body, llm=_llm_update_summary)" in routes
    spec = CATALOG["nod"]
    assert spec["native"] == "nod" and "components/nod/" in spec["licence_note"] and "GPL" in spec["licence_note"]
    for needle in ("PLUG_NATIVE.nod = {", "nod(objId, act, a) { return nodAct(objId, act, a); }", "op: 'draft', id: s.id, task",
                   "Nothing is sent, booked, paid or cancelled from here."):
        assert needle in JS, needle
