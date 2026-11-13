"""B3: dashboard sections as objects, built on the existing endpoints."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
PANELS = (REPO / "static" / "panels.js").read_text(encoding="utf-8")


def specs():
    i = JS.index("const DASH_SPECS = {")
    return JS[i:JS.index("async function dashRefresh(obj)", i)]


def test_each_section_uses_its_existing_endpoint():
    s = specs()
    for endpoint in ("'/api/crons'", "'/api/crons/' + a", "'/api/crons/create'", "'/api/skills'", "'/api/skills/toggle'",
                     "'/api/profiles'", "'/api/profile/switch'", "'/api/logs?file='", "'/api/kanban/tasks'", "'/api/kanban/tasks/bulk'"):
        assert endpoint in s, endpoint


def test_destructive_or_global_actions_confirm_first():
    s = specs()
    assert "window.confirm(`Delete the scheduled task" in s
    assert "window.confirm(`Switch Assimilis to the" in s


def test_open_command_creates_missing_section_objects():
    local = JS[JS.index("function runLocalCommand(text)"):]
    local = local[:local.index("\n  }\n")]
    assert "DASH_SPECS[kind[1]]" in local and "AssimilisWorld.spawnObject(kind[1])" in local


def test_classic_dashboard_opens_a_section_from_a_link():
    assert "new URLSearchParams(location.search).get('panel')" in PANELS
    assert "allowed.includes(want)" in PANELS          # only known sections
    assert 'href="../?panel=${spec.panel}"' in JS
