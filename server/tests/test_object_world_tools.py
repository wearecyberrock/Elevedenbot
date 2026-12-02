"""B4: the tools of Assimilis as objects, and Assimilis Memory's System view.

The behaviour was checked in a real browser (desktop and phone); these tests keep
the contracts: every tool has an object, tool pages load only in full view and
only where the page allows framing, the deep link can open only known tools, and
the System view follows the graph physics rules in AGENTS.md.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
TOOLS = json.loads((REPO / "static" / "assimilis-tools.json").read_text(encoding="utf-8"))


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def _extract(name):
    i = JS.index("  function " + name + "(")
    depth = 0
    for k in range(JS.index("{", i), len(JS)):
        if JS[k] == "{":
            depth += 1
        elif JS[k] == "}":
            depth -= 1
            if depth == 0:
                return JS[i:k + 1]
    raise AssertionError(name)


def test_every_tool_in_the_registry_is_an_object():
    tools = TOOLS["tools"] if isinstance(TOOLS, dict) else TOOLS
    specs = block("const APP_SPECS = {", "\n  };")
    for t in tools:
        if t["id"] == "memory":
            continue                       # Assimilis Memory is its own object (type "memory")
        assert re.search(r"(^|\s)'?%s'?:\s+\{ name:" % re.escape(t["id"]), specs, re.M), t["id"]
    assert "sysmap:" in block("const TYPE_META = {", "\n  };")


def test_tool_pages_load_only_in_full_view_and_never_reload_while_open():
    body = block("function buildAppBodyHtml(obj)")
    assert "obj.id === maximizedObjId && spec.embed" in body and "<iframe" in body
    assert "if (obj.id === maximizedObjId) return;" in block("function updateAppDom(obj)")


def test_only_pages_that_allow_framing_are_embedded():
    specs = block("const APP_SPECS = {", "\n  };")
    # These pages send frame-ancestors 'none', so they open in their own tab.
    for tool in ("wahgwan", "hes", "opendesign"):
        line = specs[specs.index(tool + ":"):]
        line = line[:line.index("}")]
        assert "embed: null" in line, tool
    # The embedded pages are served with the same-origin framing preset.
    for path in ('"/uwi", "/uwi/"',):  # /chappa went with Chappa (owner, 2026-11-29: moving to a separate product)
        route = ROUTES[ROUTES.index(path):][:400]
        assert "_frame_same_origin_preset = True" in route


def test_four_moved_tools_work_natively_in_the_world():
    specs = block("const APP_SPECS = {", "\n  };")
    assert "?tool=" not in JS
    for tool in ("carmic", "quantgent", "agent-reach", "opencode"):
        key = f"'{tool}':" if f"'{tool}':" in specs else f"{tool}:"
        line = specs[specs.index(key):]
        line = line[:line.index("}")]
        assert "native: true" in line, tool
    for marker in (
        "function buildQuantgentHtml(obj)",
        "/api/assimilis/quantgent/status",
        "/api/assimilis/quantgent/control/",
        "function buildAgentReachHtml(obj)",
        "/api/assimilis/agent-reach/overview",
        "/api/assimilis/agent-reach/query",
        "/api/assimilis/agent-reach/check",
        "function buildCarmicHtml(obj)",
        "window.AssimilisCarmic = Object.freeze({ claimEditor: carmicClaimEditor",
        "function openVaultModal(tab)",
    ):
        assert marker in JS, marker


def test_prompt_bar_opens_tools_without_a_model_call():
    words = block("const APP_WORDS = [", "\n  ];")
    for w in ("quantgent", "chappa", "uwi", "system view", "all tools"):
        assert w in words
    local = block("function runLocalCommand(text)", "\n  async function submitCommand")
    assert "APP_WORDS.find" in local and "spawnAllTools()" in local


def test_system_view_follows_the_graph_rules():
    m = re.search(r"const SM_K = (\d+);", JS)
    assert m and 22000 <= int(m.group(1)) <= 60000            # Coulomb strength
    step = block("function sysmapStep(rt)")
    assert "smRepel(N, SM_K * a);" in step
    repel = block("  // Repulsion between the dots: Coulomb", "\n  function sysmapStep")
    assert "const f = k / (d2 + 100);" in repel                 # F = k / (d^2 + 100), every pair
    assert "f = (k * m) / (d2 + 100)" in repel                  # the same law for a far group (Phase 7)
    graph = block("function sysmapBuildGraph(obj)", "\n  function sysmapStep")
    assert "Math.cos(ang)" in graph and "rt.pos.get(n.id)" in graph   # polar seeding, stable layout
    draw = block("function sysmapDraw(obj, rt)", "\n  // Frame the whole galaxy")
    assert "ctx.roundRect" in draw and "placed.some(" in draw    # capsule labels that never overlap
    mount = block("function sysmapMount(obj)", "\n  async function sysmapRefresh")
    assert "Math.min(3, Math.max(0.3" in mount                    # wheel zoom 0.3x to 3x
    assert "setPointerCapture" in mount and "e.preventDefault(); e.stopPropagation();" in mount
    assert "sysmapReset(id)" in JS
    assert ".sm-canvas {" in CSS and "touch-action: none" in CSS[CSS.index(".sm-canvas {"):][:300]


def test_system_view_only_animates_when_visible_and_reports_as_text():
    kick = block("function sysmapKick(obj)")
    assert "isObjectDetailVisible(live)" in kick
    assert "case 'sysmap': {\n        return sysmapReport(obj);" in JS
    assert "smTimer.unref" in JS                                  # never keeps a test process alive


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_physics_spreads_a_clump_apart():
    repel = block("  // Repulsion between the dots: Coulomb", "\n  function sysmapStep")
    code = "const SM_K = 30000;\n" + repel + _extract("sysmapStep")
    for count in (40, 1200):                                    # every pair, then the quadtree (Phase 7)
        _spread(code, count)


def _spread(code, count):
    script = code + r"""
const nodes = [{ id: 'core', x: 0, y: 0, vx: 0, vy: 0, kind: 'core' }];
for (let i = 0; i < COUNT; i += 1) nodes.push({ id: 'n' + i, x: Math.cos(i) * 5, y: Math.sin(i) * 5, vx: 0, vy: 0, kind: 'leaf' });
const links = nodes.slice(1).map((n) => ({ a: 'core', b: n.id, kind: 'contains' }));
const rt = { nodes, links, byId: new Map(nodes.map((n) => [n.id, n])), pos: new Map(), alpha: 1 };
for (let k = 0; k < 400; k += 1) sysmapStep(rt);
let min = Infinity;
for (let i = 0; i < nodes.length; i += 1) for (let j = i + 1; j < nodes.length; j += 1)
  min = Math.min(min, Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y));
console.log(JSON.stringify({ min, core: [nodes[0].x, nodes[0].y], finite: nodes.every((n) => isFinite(n.x) && isFinite(n.y)) }));
"""
    res = subprocess.run(["node", "-e", script.replace("COUNT", str(count))], capture_output=True, text=True,
                         timeout=60)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["finite"] and out["core"] == [0, 0]
    assert out["min"] > 15, out                                   # no clumping
