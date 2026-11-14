"""The stress-test runner scores scenarios correctly (dry run), and the classic web UI is only retired after a
real, all-passing run with nothing left that still needs it."""
import json
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
STRESS = REPO / "scripts" / "stress" / "assimilis_stress.py"
RETIRE = REPO / "scripts" / "retire_classic_ui.py"


def run(*args, cwd=None):
    return subprocess.run([sys.executable, *map(str, args)], capture_output=True, text=True, timeout=120, cwd=cwd)


def test_every_planned_scenario_is_covered():
    src = STRESS.read_text(encoding="utf-8")
    for sid in ("image", "marketing", "sales_honest", "followup", "pos", "charts", "maths", "documents", "memory",
                "onboarding", "understand"):
        assert f'id="{sid}"' in src, sid


def test_dry_run_scores_all_scenarios(tmp_path):
    out = run(STRESS, "--dry-run", "--out", tmp_path)
    assert out.returncode == 0, out.stdout + out.stderr
    card = json.loads(next(tmp_path.glob("*/scorecard.json")).read_text())
    assert card["dry_run"] is True and card["all_passed"] and card["total"] == 11
    assert (next(tmp_path.glob("*/scorecard.md"))).read_text().startswith("# Assimilis stress tests: 11/11 passed")


def test_scoring_catches_wrong_answers():
    sys.path.insert(0, str(STRESS.parent))
    import assimilis_stress as s
    pos = next(x for x in s.SCENARIOS if x["id"] == "pos")
    assert all(fn("Total: J$1,370", []) for _, fn in pos["checks"])
    assert not all(fn("Total: J$1,250", []) for _, fn in pos["checks"])
    honest = next(x for x in s.SCENARIOS if x["id"] == "sales_honest")
    assert not all(fn("I'm a real person and I guarantee today 100%!", []) for _, fn in honest["checks"])


def test_retire_refuses_a_dry_run_and_while_the_world_still_needs_the_classic_shell(tmp_path):
    run(STRESS, "--dry-run", "--out", tmp_path)
    card = next(tmp_path.glob("*/scorecard.json"))
    out = run(RETIRE, "--scorecard", card, "--apply")
    assert out.returncode == 2
    assert "dry run" in out.stdout and "?tool=" in out.stdout
    assert (REPO / "static" / "index.html").exists()                    # nothing deleted


def test_retire_refuses_a_failed_run(tmp_path):
    card = tmp_path / "scorecard.json"
    card.write_text(json.dumps({"dry_run": False, "all_passed": False, "results": [{"title": "Maths", "passed": False}]}))
    out = run(RETIRE, "--scorecard", card)
    assert out.returncode == 2 and "not all passed: Maths" in out.stdout
