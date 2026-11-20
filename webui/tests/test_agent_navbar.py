"""DAOP2 step 1 (owner, 2026-11-20): the agent navbar.

The home page is a thin shell with one bar of tabs (Assimilis, Canvas, Bot HQ, OpenCode, Open Design, Higgsfield and
the business apps). Each tab is its own page in its own frame, loaded on first open and kept alive. Agents the World
draws itself open as a "solo" World: their own instance on their own canvas, never the main one.
The browser check is tests/browser_agent_navbar_e2e.mjs.
"""
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
SHELL_HTML = (STATIC / "assimilis-shell.html").read_text(encoding="utf-8")
SHELL_JS = (STATIC / "assimilis-shell.js").read_text(encoding="utf-8")
SHELL_CSS = (STATIC / "assimilis-shell.css").read_text(encoding="utf-8")
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
SW = (STATIC / "sw.js").read_text(encoding="utf-8")
SW2 = (STATIC / "service_worker.js").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")


def test_the_bar_has_the_agreed_tabs_in_order_and_hermes_is_not_one():
    ids = re.findall(r"\{ id: '([a-z]+)',", SHELL_JS)
    assert ids == ["assimilis", "canvas", "bothq", "opencode", "opendesign", "higgsfield",
                   "chatwoot", "superset", "erp", "hrms", "projects", "openseo", "quantgent", "booktoskill"]
    assert "hermes" not in ids                     # Hermes is the engine under every tab, not a tab


def test_world_agents_open_solo_and_pages_open_as_themselves():
    for tab, solo in (("assimilis", "core"), ("opencode", "opencode"), ("higgsfield", "higgsfield"), ("quantgent", "quantgent")):
        assert re.search(r"\{ id: '%s',.*solo: '%s' \}" % (tab, solo), SHELL_JS), tab
        assert re.search(r"^    %s:\s+\{ (app|plugin): '" % solo, JS, re.M), solo          # the World knows it
    assert "if (tab.solo) return WORLD + '?solo=' + encodeURIComponent(tab.solo);" in SHELL_JS
    for tab, path in (("bothq", "bothq"), ("chatwoot", "chatwoot"), ("booktoskill", "book-to-skill")):
        assert re.search(r"\{ id: '%s',.*path: '%s' \}" % (tab, path), SHELL_JS), tab


def test_tabs_load_once_and_stay_alive():
    assert "if (!panes.has(id)) load(tab);" in SHELL_JS
    assert "panes.forEach((pane, pid) => { pane.hidden = pid !== id; });" in SHELL_JS
    assert ".as-pane[hidden] { display: none; }" in SHELL_CSS
    assert "localStorage.getItem(TAB_KEY)" in SHELL_JS and "try {" in SHELL_JS     # remembered, safely


def test_a_missing_or_unframeable_tab_says_so():
    assert "is not running here" in SHELL_JS and "opens in its own window" in SHELL_JS
    assert "Open in its own window" in SHELL_JS


def test_the_shell_never_nests_and_tabs_can_switch_it():
    assert "if (window.self !== window.top) {\n    window.location.replace(WORLD" in SHELL_JS
    assert "if (e.origin !== window.location.origin) return;" in SHELL_JS
    assert "d.assimilisShell === 'open'" in SHELL_JS
    assert "window.parent.postMessage({ assimilisShell: 'open', tab: 'canvas' }, window.location.origin)" in JS


def test_a_solo_world_never_touches_the_main_canvas():
    assert "const SOLO_CANVAS_ID = SOLO ? 'solo-' + SOLO : '';" in JS
    assert "const ACTIVE_CANVAS_ID_KEY = SOLO ? 'assimilis_solo_active_canvas_' + SOLO : 'assimilis_active_canvas_id';" in JS
    assert "const CANVASES_INDEX_KEY = SOLO ? 'assimilis_solo_canvases_index_' + SOLO : 'assimilis_world_canvases_index_v1';" in JS
    assert "if (SOLO) return SOLO_CANVAS_ID;" in JS
    assert "if (SOLO) return;                       // a solo World has one canvas, its own" in JS
    assert "!isSoloCanvasId(c.id)" in JS            # the main switcher never lists a tab's canvas
    assert "if (SOLO && soloObjId && objId === soloObjId && maximizedObjId === soloObjId) return;" in JS
    assert ':root[data-solo] .aw-topbar' in CSS


def test_routes_and_offline_cache():
    assert 'if parsed.path in ("/world", "/classic"):' in ROUTES
    assert '_serve_world_home(handler, "shell")' in ROUTES
    assert "/\\/world$/.test(url.pathname)" in SW  # /world is cached as the World, never over the shell
    for name in ("assimilis-shell.html", "assimilis-shell.css?v=", "assimilis-shell.js?v="):
        assert name in SW and name in SW2, name


def test_shell_follows_the_brand_and_mobile_rules():
    assert 'brand/assimilis-tokens.css' in SHELL_HTML and "hermes-theme" in SHELL_HTML
    assert "overflow-x: auto;" in SHELL_CSS and "scrollbar-width: none;" in SHELL_CSS
    assert "prefers-reduced-motion" in SHELL_CSS
    assert 'role="tablist"' in SHELL_HTML and "role', 'tabpanel'" in SHELL_JS
