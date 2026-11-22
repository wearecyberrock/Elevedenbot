"""Carmic's limits and export sizes live in one block (components/carmic/adapter.mjs) and the Python side reads it.

Plan section 6.1, first slice (2026-11-21): scenes up to ten minutes, 60 fps, 1,000 layers and several MB; exports at
1080p, 1440p and 4K in 9:16, 1:1 and 16:9. This checks that carmic.py, tool_backend.py and render_job.cjs agree with
the editor, and runs Carmic's own node tests, which need only node (they are skipped, not passed, without it).
"""
import importlib.util
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
CARMIC = REPO / "components" / "carmic"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="node is not installed here")
NODE_TESTS = ["boundaries.cjs", "native.cjs", "adapter-regressions.cjs", "lifecycle.cjs", "limits.cjs",
              "test_render_job.cjs"]


def load(name):
    spec = importlib.util.spec_from_file_location("carmic_" + name, CARMIC / (name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def scene(**more):
    return {"carmic": 1, "duration": 2, "fps": 12, "format": "proof", "camera": {"keys": []}, "layers": [], **more}


def test_python_reads_the_same_block_the_editor_is_built_from():
    cli, text = load("carmic"), (CARMIC / "adapter.mjs").read_text(encoding="utf-8")
    block = json.loads(re.search(r"/\*CARMIC-LIMITS\*/(.*?)/\*END-CARMIC-LIMITS\*/", text, re.S).group(1))
    assert cli.LIMITS == block
    assert (CARMIC / "build" / "src" / "adapter.mjs").read_text(encoding="utf-8") == text
    assert block["duration"] >= 600 and block["fps"] >= 60 and block["layers"] >= 1000
    assert block["sceneChars"] >= 2_000_000 and block["sceneFileBytes"] > block["sceneChars"]
    assert block["formats"] == {"proof": [640, 360], "vertical": [720, 1280], "square": [720, 720],
                                "horizontal": [1280, 720]}
    assert block["qualities"] == {"720p": 1, "1080p": 1.5, "1440p": 2, "4k": 3}
    assert block["exportFps"] == [24, 30, 60]
    # No number is written a second time where the block is read.
    backend = (CARMIC / "tool_backend.py").read_text(encoding="utf-8")
    assert "1024*1024\n" not in backend.split("def render(")[0].split("LIMITS=paths.LIMITS")[1].split("def parse_scene")[0]
    assert "(640,360)" not in backend and "LIMITS['assetsBytes']" in backend and "LIMITS['uploadBytes']" in backend


def test_python_and_the_editor_agree_on_every_export_size():
    cli = load("carmic")
    assert cli.output_size(scene(format="vertical", quality="1080p")) == (1080, 1920)
    assert cli.output_size(scene(format="horizontal", quality="1080p")) == (1920, 1080)
    assert cli.output_size(scene(format="square", quality="1080p")) == (1080, 1080)
    assert cli.output_size(scene(format="horizontal", quality="1440p")) == (2560, 1440)
    assert cli.output_size(scene(format="vertical", quality="4k")) == (2160, 3840)
    assert cli.output_size(scene(format="vertical")) == (720, 1280), "a scene from before export sizes keeps its size"
    assert cli.output_size(scene(quality="4k")) == (640, 360), "the proof is always 640x360"
    for bad in [scene(format="cinema"), scene(format="vertical", quality="8k"), scene(format=["vertical"]),
                scene(format="vertical", quality=2)]:
        with pytest.raises(ValueError):
            cli.output_size(bad)


@needs_node
def test_python_and_node_give_the_same_size_for_every_format_and_quality():
    cli = load("carmic")
    code = ("import {outputSize,LIMITS} from './adapter.mjs';const o={};"
            "for(const f of Object.keys(LIMITS.formats))for(const q of [undefined,...Object.keys(LIMITS.qualities)])"
            "o[f+'/'+q]=outputSize({format:f,quality:q}).slice(0,2);console.log(JSON.stringify(o));")
    r = subprocess.run([NODE, "--input-type=module", "-e", code], cwd=CARMIC, capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    sizes = json.loads(r.stdout)
    assert len(sizes) == 4 * 5
    for key, size in sizes.items():
        fmt, q = key.split("/")
        s = scene(format=fmt) if q == "undefined" else scene(format=fmt, quality=q)
        assert list(cli.output_size(s)) == size, key


@needs_node
def test_the_backend_takes_a_long_scene_and_refuses_one_past_the_limits():
    backend = load("tool_backend")
    layers = [{"id": f"l{i}", "type": "group", "keys": [{"t": k * 10, "x": k * 3.25, "y": -k} for k in range(60)]}
              for i in range(1000)]
    long = scene(duration=600, fps=60, format="vertical", quality="1080p", layers=layers)
    assert len(json.dumps(long)) > 2_000_000
    assert backend.validate(long) is long
    for bad in [scene(duration=601), scene(fps=61), scene(format="cinema"), scene(quality="8k"),
                scene(layers=[{"id": "x"}] * 1001)]:
        with pytest.raises(ValueError):
            backend.validate(bad)
    assert backend.parse_scene(json.dumps(long).encode())["duration"] == 600
    with pytest.raises(ValueError, match="exceeds"):
        backend.parse_scene(b" " * (backend.MAX + 1))


def test_the_sandboxed_render_says_plainly_what_it_does_not_take_yet():
    backend = load("tool_backend")
    assert backend.sandbox_refusal(scene()) == ""
    assert backend.sandbox_refusal(scene(duration=10, fps=30, format="horizontal")) == ""
    for big in [scene(duration=11), scene(fps=60), scene(format="vertical", quality="1080p"),
                scene(duration=600, fps=60, format="horizontal", quality="4k")]:
        why = backend.sandbox_refusal(big)
        assert "render queue" in why and "not built yet" in why and "Export it in the editor" in why
    with pytest.raises(ValueError, match="render queue"):
        backend.render("/nonexistent", "demo", scene(duration=60), b"", "render", False)


@needs_node
def test_carmics_own_node_tests_pass_from_the_repo(tmp_path):
    r = subprocess.run([NODE, "--test", *[str(CARMIC / "tests" / n) for n in NODE_TESTS]], capture_output=True,
                       text=True, timeout=300, env={"PATH": str(Path(NODE).parent) + ":/usr/bin:/bin",
                                                    "TMPDIR": str(tmp_path.resolve()), "HOME": str(tmp_path)})
    assert r.returncode == 0, (r.stdout + r.stderr)[-4000:]
    assert re.search(r"^. fail 0$", r.stdout, re.M), r.stdout[-2000:]


def test_carmics_python_tests_find_the_component_beside_them():
    for name in ["test_cli.py", "test_tool_backend.py"]:
        text = (CARMIC / "tests" / name).read_text(encoding="utf-8")
        assert "Path(__file__).resolve().parents[1]" in text or "pathlib.Path(__file__).resolve().parents[1]" in text
        assert "'/opt/assimilis/components/carmic/carmic.py'" not in text
