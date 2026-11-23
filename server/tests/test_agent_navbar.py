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
    # "carmic" (2026-11-21): the owner's own studio gets a tab, drawn by the World itself like the Core and Memory.
    assert ids == ["assimilis", "canvas", "memory", "bothq", "opencode", "opendesign", "higgsfield", "carmic",
                   "chatwoot", "superset", "erp", "hrms", "appflowy", "projects", "openseo", "quantgent", "booktoskill"]
    assert "hermes" not in ids                     # Hermes is the engine under every tab, not a tab


def test_every_tab_opens_the_full_app_and_the_built_in_version_only_on_request():
    # Owner, 2026-11-20: "each nav should open all of them to full gui. i dont really like the partial gui".
    for tab, first in (("opencode", "OPENCODE_FULL ? [OPENCODE_FULL] : []"), ("opendesign", "['/design/']"),
                       ("higgsfield", "['/higgsfield']"), ("quantgent", "['/assimilis/quantgent/']"),
                       # Owner, 2026-11-21: "use the actual GUI": the real apps (deployment/assimilis-real-apps).
                       ("erp", "real('frappe', '/app')"), ("hrms", "real('frappe', '/app/hr')"), ("projects", "['/openproject/']"),
                       ("chatwoot", "real('chatwoot', '/')"), ("superset", "real('superset', '/')"),
                       ("openseo", "real('openseo', '/')"), ("booktoskill", "real('book_to_skill', '/')"),
                       ("bothq", "[ROOT + 'bothq']")):
        assert re.search(r"\{ id: '%s',.*full: %s" % (tab, re.escape(first)), SHELL_JS), tab
    for tab in ("opencode", "higgsfield", "quantgent"):
        assert re.search(r"\{ id: '%s',.*builtIn: '%s'" % (tab, tab), SHELL_JS), tab
        assert re.search(r"^    %s:\s+\{ (app|plugin): '" % tab, JS, re.M), tab              # the World can draw it
    # The built-in version is never opened by itself: only from the tab's own button.
    assert "data-act=\"builtin\">Use the built-in version</button>" in SHELL_JS
    assert "if (tab.realApp ? await realAppUp(tab.realApp) : await answers(url)) { opened.set(tab.id, url); frameInto(pane, tab); return; }" in SHELL_JS
    # A real app's tab: the server says whether it is installed (the browser may not fetch other ports on the real site).
    for tab, app in (("opencode", "opencode"), ("chatwoot", "chatwoot"), ("superset", "superset"), ("erp", "frappe"),
                     ("hrms", "frappe"), ("projects", "openproject"), ("openseo", "openseo"), ("booktoskill", "book_to_skill")):
        assert re.search(r"\{ id: '%s',.*realApp: '%s' \}" % (tab, app), SHELL_JS), tab
    for tab, page in (("chatwoot", "chatwoot"), ("superset", "superset"), ("erp", "erp"), ("hrms", "hrms"),
                      ("projects", "projects"), ("openseo", "openseo"), ("booktoskill", "book-to-skill")):
        assert re.search(r"\{ id: '%s',.*builtInPage: '%s'" % (tab, page), SHELL_JS), tab
    assert re.search(r"\{ id: 'assimilis',.*solo: 'core' \}", SHELL_JS)          # the Core is Assimilis's full app


def test_the_shell_may_frame_the_real_apps_and_nothing_wider():
    from api import routes
    assert routes.REAL_APP_PORTS == {
        "opencode": 8443,
        "frappe": 8444,
        "chatwoot": 8445,
        "superset": 8446,
        "appflowy": 8447,
        "openseo": 8448,
        "open_notebook": 8449,
        "omniroute": 8450,
        "nod": 8451,
        "parallax": 8452,
        "open_generative_ai": 8453,
        "calcom": 8454,
        "voicestudio": 8455,
        "blender_mcp": 8456,
        "astryx": 8457,
        "book_to_skill": 8458,
    }
    assert 'return "https://" + host + ":" + str(REAL_APP_PORTS[app]) + "/"' in ROUTES
    assert "origins = [u.rstrip(\"/\") for u in apps.values() if u]" in ROUTES and "handler._csp_extra_frame_src_preset = origins" in ROUTES
    helpers = (REPO / "api" / "helpers.py").read_text(encoding="utf-8")
    assert "if isinstance(origin, str) and _valid_csp_extra_frame_source(origin):" in helpers
    conf = (REPO / "deployment" / "assimilis-code" / "nginx-opencode-8443.conf").read_text(encoding="utf-8")
    assert "proxy_hide_header X-Frame-Options;" in conf
    assert "add_header Content-Security-Policy \"frame-ancestors 'self' https://elevedenbot.tech\" always;" in conf


def test_opencode_full_url_is_this_host_on_8443_and_validated(monkeypatch):
    from api import routes

    class H:
        def __init__(self, host):
            self.headers = {"Host": host}
    monkeypatch.delenv("ASSIMILIS_OPENCODE_FULL_URL", raising=False)
    assert routes._opencode_full_url(H("elevedenbot.tech")) == "https://elevedenbot.tech:8443/"
    assert routes._opencode_full_url(H("elevedenbot.tech:443")) == "https://elevedenbot.tech:8443/"
    assert routes._opencode_full_url(H("127.0.0.1:8790")) == ""                 # nothing there on a local install
    assert routes._opencode_full_url(H("evil.com/x?y")) == ""                   # a forged Host never shapes the URL
    monkeypatch.setenv("ASSIMILIS_OPENCODE_FULL_URL", "https://code.example.org")
    assert routes._opencode_full_url(H("elevedenbot.tech")) == "https://code.example.org"
    monkeypatch.setenv("ASSIMILIS_OPENCODE_FULL_URL", "javascript:alert(1)")
    assert routes._opencode_full_url(H("elevedenbot.tech")) == ""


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
    assert 'handler.send_header("Location", "world?depth=brain")' in ROUTES   # Assimilis V2: home is the Core
    assert "/\\/world$/.test(url.pathname)" in SW  # /world is cached as the World, never over the shell
    for name in ("assimilis-shell.html", "assimilis-shell.css?v=", "assimilis-shell.js?v="):
        assert name in SW and name in SW2, name


def test_shell_follows_the_brand_and_mobile_rules():
    assert 'brand/assimilis-tokens.css' in SHELL_HTML and "hermes-theme" in SHELL_HTML
    assert "overflow-x: auto;" in SHELL_CSS and "scrollbar-width: none;" in SHELL_CSS
    assert "prefers-reduced-motion" in SHELL_CSS
    assert 'role="tablist"' in SHELL_HTML and "role', 'tabpanel'" in SHELL_JS


def test_shortcuts_status_dots_notices_and_the_desktops_world():
    # Alt+1..9 open the first nine tabs, from the bar and from inside any same-origin tab.
    assert "if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-9]$/.test(e.code || '')) return;" in SHELL_JS
    assert "f.contentWindow.addEventListener('keydown', shortcut, true);" in SHELL_JS
    # Dots: the bar asks each open tab's own page, every few seconds, only while it is visible.
    assert "const api = w && (w.AssimilisWorld || w.BotHQApp);" in SHELL_JS and "if (document.hidden) return;" in SHELL_JS
    assert "status() {" in JS and "API.status = () => ({ working: Boolean(rt.busy), attention: 0 });" in (STATIC / "bothq-app.js").read_text(encoding="utf-8")
    assert ".as-tab.needs-you::after { background: #e61478;" in SHELL_CSS and "prefers-reduced-motion" in SHELL_CSS
    # An Auto send tells the bar; the tab is marked until opened.
    assert "window.parent.postMessage({ assimilisShell: 'notice', text: `${who} sent a reply to ${to} in Auto mode` }" in JS
    assert "if (d && d.assimilisShell === 'notice' && typeof d.text === 'string') notice(tabOfWindow(e.source), d.text);" in SHELL_JS
    assert "needs.delete(id);" in SHELL_JS
    # The desktop app calls window.AssimilisWorld on the page it opens (the home page, the bar): the Canvas tab's World.
    assert "Object.defineProperty(window, 'AssimilisWorld', {" in SHELL_JS and "if (!panes.has('canvas')) load(byId.canvas);" in SHELL_JS


def test_each_real_apps_nginx_site_is_gated_and_frameable_only_by_the_main_site():
    root = REPO / "deployment" / "assimilis-real-apps"
    for app, port in (("superset", 8446), ("chatwoot", 8445), ("frappe", 8444)):
        conf = (root / app / f"nginx-{app}-{port}.conf").read_text(encoding="utf-8")
        assert f"listen {port} ssl http2;" in conf and "auth_request /_assimilis_owner_check;" in conf
        assert "proxy_hide_header X-Frame-Options;" in conf
        assert "add_header Content-Security-Policy \"frame-ancestors 'self' https://elevedenbot.tech\" always;" in conf
        assert f"map $http_origin $assimilis_{app}_gate_origin" in conf      # one map name per site: they coexist
    op = (root / "openproject" / "nginx-openproject.conf").read_text(encoding="utf-8")
    assert "location ^~ /openproject/ {" in op and "auth_request /_assimilis_owner_check;" in op
    for app in ("superset", "chatwoot", "frappe", "openproject"):
        assert (root / app / "install.sh").is_file(), app
    assert not (REPO / "deployment" / "assimilis-business-suite" / "docker-compose.yml").exists()   # no Docker


def test_real_apps_status_comes_from_the_server(monkeypatch):
    from api import routes

    class H:
        headers = {"Host": "elevedenbot.tech"}
    monkeypatch.setattr(routes, "_real_app_up", lambda app: app == "superset")
    st = routes._real_apps_status(H())
    assert st["superset"] == {"url": "https://elevedenbot.tech:8446/", "up": True}
    assert st["frappe"] == {"url": "https://elevedenbot.tech:8444/", "up": False}
    assert st["openproject"] == {"url": "/openproject/", "up": False}
    assert 'if parsed.path == "/api/world/real-apps":' in ROUTES


def test_expand_means_expand_and_the_bar_becomes_a_drop_down_menu():
    # Owner, 2026-11-21: "expand mean expand"; "the navbar should be a dropdown menu. It's not smart to have the
    # navbar, or the navbar and a toolbar, stacked." The choice is a pin on the drop-down.
    world = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    css = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
    shell_css = (REPO / "static" / "assimilis-shell.css").read_text(encoding="utf-8")
    assert "tellShellExpanded(!!maximizedObjId && !maximizedSide);" in world
    assert "window.parent.postMessage({ assimilisShell: 'expand', on, canLeave:" in world
    assert "e.data.assimilisShell !== 'collapse'" in world
    assert "body.aw-full .aw-maximized-stage:not(.side) .obj.maximized { max-width: 100vw !important;" in css
    assert "html.as-expanded .as-bar { display: none; }" in shell_css and "html.as-expanded .as-stage { inset: 0; }" in shell_css
    assert "html.as-canvas-drop .as-bar { display: none; }" in shell_css and "html.as-canvas-drop .as-stage { inset: 0; }" in shell_css
    assert "html.as-drop-always .as-bar { display: none; }" in shell_css and "html.as-drop-always .as-stage { inset: 0; }" in shell_css
    assert 'class="as-drop-always"' in SHELL_HTML
    assert "const canvasDrop = current === 'canvas';" in SHELL_JS
    assert "document.documentElement.classList.toggle('as-canvas-drop', canvasDrop);" in SHELL_JS
    assert "document.documentElement.classList.add('as-drop-always');" in SHELL_JS
    assert "const PIN_KEY = 'assimilis_expand_menu_pinned';" in SHELL_JS
    assert "setDrop(on && readPin());" in SHELL_JS                       # pinned: the menu opens by itself on expand
    assert "if (d && d.assimilisShell === 'expand') {" in SHELL_JS


def test_opencode_is_given_assimilis_keys_while_it_runs(monkeypatch):
    # Every agent sees every model, in OpenCode's own picker too (owner, 2026-11-21).
    from api import routes, opencode_proxy
    calls = []
    monkeypatch.setattr(opencode_proxy, "share_keys", lambda: calls.append(1) or (200, {}))
    monkeypatch.setattr(routes, "_real_app_up", lambda app: app == "opencode")
    routes._OC_KEYS_SHARED_AT[0] = 0.0

    class H:
        headers = {"Host": "elevedenbot.tech"}
    routes._real_apps_status(H())
    routes._real_apps_status(H())                     # within 10 minutes: not again
    import time
    time.sleep(0.2)
    assert calls == [1]
