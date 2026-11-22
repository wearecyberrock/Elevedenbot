"""The studio card's ComfyUI settings: the length a run is made again with (webui/static/assimilis-notes.js).

A run records the length the model's frame grid gave it, not the one that was picked: 3 s on an owner's 25 fps
workflow with a frame step of 4 comes back as 3.04 s. Recreate saves that number, so the card has to find the offered
length nearest to it, or the next run silently falls back to the workflow's own length.

This runs the page's own function (cut out of the script, nothing rewritten) in Node.
"""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "static" / "assimilis-notes.js"


def _function(name: str) -> str:
    src = SCRIPT.read_text(encoding="utf-8")
    start = src.index(f"function {name}(")
    depth, i = 0, src.index("{", start)
    while True:
        depth += {"{": 1, "}": -1}.get(src[i], 0)
        i += 1
        if depth == 0:
            return src[start:i]


def _values(saved, seconds) -> dict:
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is not on this machine")
    model = {"id": "comfyui:own", "kind": "video", "aspects": ["16:9", "9:16"], "seconds": seconds, "options": {}}
    obj = {"studioSettings": {"comfyui:own": saved} if saved is not None else {}}
    js = _function("studioComfyValues") + f"\nconsole.log(JSON.stringify(studioComfyValues({json.dumps(obj)}, {json.dumps(model)})));"
    out = subprocess.run([node, "-e", js], capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


OWN = {"choices": [1, 2, 3, 4, 5, 6, 7, 8], "default": 4, "max": 8}


def test_a_length_the_frame_grid_rounded_is_the_one_that_was_picked():
    assert _values({"aspect": "9:16", "duration": 3.04}, OWN) == {"aspect": "9:16", "duration": 3, "options": {}}
    assert _values({"duration": 2.88}, OWN)["duration"] == 3
    assert _values({"duration": 3}, OWN)["duration"] == 3


def test_a_length_the_model_does_not_offer_falls_back_to_its_own():
    assert _values({"duration": 40}, OWN)["duration"] == 4
    assert _values({"duration": "soon"}, OWN)["duration"] == 4
    assert _values(None, OWN)["duration"] == 4
    assert _values({"duration": 3.04}, {"choices": [], "default": 5.04, "max": 5.04})["duration"] == 5.04
