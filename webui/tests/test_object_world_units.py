"""Processing units: PPU routing and safety, ARCI real execution, and the
expression guard that keeps AI-written math from running as page code."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_no_condition_is_ever_run_as_code():
    # BRANCH_IF used to run its condition through new Function; the AI can set it.
    assert "new Function('val'" not in JS
    assert "safeCompare(r0, cond)" in JS
    # The only remaining dynamic evaluation is the math evaluator, behind the guard.
    assert JS.count("new Function(") == 2
    assert JS.count("unsafeExpression(s, new Set(Object.keys(scope)))") == 2


def test_ai_branch_answers_fail_closed():
    assert "reply.includes('[BRANCH_TRUE]') && !reply.includes('[BRANCH_FALSE]')" in JS


def test_route_fires_only_the_branch_taken():
    runner = block("    ppu: {\n      run: (o, ctx) => executePpu(o.id, ctx),", "\n    }")
    assert "firesFrom" in runner and "o.activeRoute === port" in runner
    engine = block("async function runObject(objId, ctx)", "async function openRunHistory")
    assert "runner.firesFrom(obj, fromPort)" in engine


def test_arci_runs_for_real_and_asks_in_flows():
    runner = block("    arci: {", "\n    },")
    assert "effect: () => 'code'" in runner          # canvas-started runs need approval
    run = block("async function runArci(objId, ctx)")
    assert "'/api/asci/run'" in run and "worldRunFields(obj, ctx)" in run
    assert "JSON.stringify(arciParamValues(obj))" in run   # parameters as JSON on stdin
    assert "res.status === 'ok'" in run                    # server reports ok for success


def test_asci_stays_the_learning_simulator():
    assert "ASCI (Learn: AI explains & simulates code)" in JS
    assert "ARCI (Real compiler & interpreter)" in JS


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


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_expression_guard_blocks_page_access_and_keeps_math():
    code = "\n".join(_extract(n) for n in ("unsafeExpression", "evalMathExpr", "safeCompare"))
    script = code + r"""
globalThis.__pwned = false;
const out = {
  quad: evalMathExpr('2x^2 + 3x + 2', 2),
  cos: evalMathExpr('cos(x) * 2.5', 0),
  attacks: ['globalThis.__pwned=true', 'fetch("//x")', 'x.constructor.constructor("globalThis.__pwned=1")()',
            '[]["constructor"]', 'document', '`${1}`', 'eval("1")'].map((a) => evalMathExpr(a, 1)),
  cmp: [safeCompare('150', '> 100'), safeCompare('50', '> 100'), safeCompare('Paid', '== paid'), safeCompare('x', 'refund')],
};
out.pwned = globalThis.__pwned;
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["quad"] == 16 and out["cos"] == 2.5
    assert all(v is None for v in out["attacks"])   # NaN serialises as null
    assert out["pwned"] is False
    assert out["cmp"] == [True, False, True, None]
