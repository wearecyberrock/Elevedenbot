"""DAOP phase 5, slice 1: plugin objects, with their licences, health checks and protocol runs.

The catalog (static/assimilis-plugins.json) follows Shakir's licence rules: AGPL and GPL software only as a plugin,
every name "<software> · assimilated", Roamies first, Strix for the owner only. A health check asks the plugin's own
address and reports up or down; it never passes on what the plugin sent. A small HTTP server on this machine stands
in for a plugin.
"""
import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from api import plugin_objects as po

CATALOG = json.loads((Path(__file__).resolve().parent.parent / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
BY_ID = {p["id"]: p for p in CATALOG["plugins"]}
LICENCES = {"MIT", "Apache-2.0", "AGPL-3.0", "GPL-3.0", "none"}
SECRET = "plugin-page-text-that-must-not-leak"


def test_the_catalog_keeps_the_licence_rules():
    ids = [p["id"] for p in CATALOG["plugins"]]
    assert ids[0] == "roamies" and len(ids) == len(set(ids))                       # Roamies first (DAOP correction)
    swaps = {"open-higgsfield", "voicestudio", "open-seo", "appflowy", "openwhispr", "openproject", "calcom", "chatwoot", "cap"}
    assert swaps <= set(ids[1:10])                                                  # then the 9 free swaps
    for p in CATALOG["plugins"]:
        assert po.ID_RE.match(p["id"]) and p["name"] == p["software"] + " · assimilated", p["id"]
        assert p["licence"] in LICENCES and p["repo"].startswith("https://github.com/"), p["id"]
        if p["licence"] in ("AGPL-3.0", "GPL-3.0"):
            assert p["comes_in"] == "plugin", p["id"]                              # never code in base Assimilis
        else:
            assert p["comes_in"] == "code", p["id"]
        c = p["connect"]
        assert c["protocol"] in ("assimilis", "page", "none", "mcp") and c["hint"], p["id"]
        assert (c["health"] == "") == (c["protocol"] in ("none", "mcp")), p["id"]
        assert c["url"] == "" or c["url"].startswith("http://127.0.0.1:"), p["id"]  # defaults only on this machine
    assert BY_ID["cap"]["licence"] == "AGPL-3.0" and "scap-" in BY_ID["cap"]["licence_note"]   # the LICENSE file, not the table
    assert BY_ID["roamies"]["licence"] == "AGPL-3.0" and BY_ID["roamies"]["connect"]["protocol"] == "assimilis"
    assert BY_ID["strix"]["owner_only"] is True and sum(1 for p in CATALOG["plugins"] if p.get("owner_only")) == 1
    assert "licence" in BY_ID["open-higgsfield"]["licence_note"] and BY_ID["open-higgsfield"]["licence"] == "none"
    assert "enterprise/" in BY_ID["chatwoot"]["licence_note"]


@pytest.mark.parametrize("url, ok", [
    ("http://localhost:8080", "http://localhost:8080"), ("https://cal.example.com/", "https://cal.example.com"),
    ("", ""), (None, ""), ("ftp://x", None), ("localhost:8080", None), ("http://user:pw@host", None),
    ("http://host/?a=1", None), ("http://host:99999", None), ("http://ho st", None), ("http://" + "a" * 300, None),
])
def test_addresses_are_checked(url, ok):
    if ok is None:
        with pytest.raises(po.PluginError):
            po.clean_url(url)
    else:
        assert po.clean_url(url) == ok


class _Plugin(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        code = {"/assimilis/health": 200, "/broken/assimilis/health": 500}.get(self.path)
        if self.path == "/moved/assimilis/health":
            self.send_response(302)
            self.send_header("Location", "http://169.254.169.254/latest")
            self.end_headers()
            return
        self.send_response(code or 404)
        self.end_headers()
        self.wfile.write(SECRET.encode())

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"output": f"got {body['input']} on {body['port']}"}).encode())


@pytest.fixture
def plugin(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_PLUGINS_DIR", str(tmp_path))
    po._health_cache.clear()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Plugin)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()
    srv.server_close()


def test_health_says_up_or_down_and_never_passes_on_the_page(plugin):
    assert po.handle({"op": "set", "id": "roamies", "url": plugin})[0]["set_by_owner"] is True
    up = po.health("roamies", force=True)
    assert (up["state"], up["code"], up["why"]) == ("ok", 200, "Answering") and up["ms"] >= 0
    assert SECRET not in json.dumps(up)
    po.set_url("roamies", plugin + "/broken")
    assert po.health("roamies", force=True)["state"] == "down"
    po.set_url("roamies", plugin + "/moved")
    moved = po.health("roamies", force=True)                     # a redirect is an answer, and it is not followed
    assert (moved["state"], moved["code"]) == ("ok", 302)
    with socket.socket() as s:                                   # a port nothing listens on
        s.bind(("127.0.0.1", 0))
        free = s.getsockname()[1]
    po.set_url("roamies", f"http://127.0.0.1:{free}")
    down = po.health("roamies", force=True)
    assert down["state"] == "down" and "127.0.0.1" in down["why"]
    assert po.health("roamies")["at"] == down["at"]              # cached for a few seconds
    saved = json.loads((Path(po._state_dir()) / po.SETTINGS_FILE).read_text(encoding="utf-8"))
    assert saved == {"roamies": {"url": f"http://127.0.0.1:{free}"}}


def test_plugins_with_nothing_to_check_are_off(plugin):
    assert po.health("appflowy")["state"] == "off" and "say where it runs" in po.health("appflowy")["why"]
    assert po.health("strix")["why"] == BY_ID["strix"]["connect"]["hint"]
    po.set_url("openwhispr", plugin)                             # a desktop app with no address: still nothing to ask
    assert po.health("openwhispr", force=True)["state"] == "off"
    reset = po.set_url("roamies", "")
    assert reset == {"id": "roamies", "url": BY_ID["roamies"]["connect"]["url"], "set_by_owner": False}


def test_protocol_plugins_run_from_the_canvas_and_others_refuse(plugin):
    po.set_url("roamies", plugin)
    out, status = po.handle({"op": "run", "id": "roamies", "port": "in", "input": "remind me at 5"})
    assert status == 200 and out == {"id": "roamies", "output": "got remind me at 5 on in"}
    assert po.handle({"op": "run", "id": "roamies", "port": "BAD PORT", "input": "x"})[0]["output"].endswith("on in")
    err, status = po.handle({"op": "run", "id": "appflowy", "input": "x"})
    assert status == 400 and "does not take input" in err["error"]
    assert po.handle({"op": "run", "id": "roamies", "input": "x" * 20_001})[1] == 400


def test_unknown_plugins_and_ops_are_refused(plugin):
    for body in ({"op": "health", "id": "../etc"}, {"op": "health", "id": "nope"}, {"op": "set", "id": "roamies", "url": "javascript:x"},
                 {"op": "explode"}, "not json"):
        assert po.handle(body)[1] == 400, body
    listed = po.handle({"op": "list"})[0]
    assert [p["id"] for p in listed["plugins"]] == [p["id"] for p in CATALOG["plugins"]] and listed["checked"] == "2026-11-16"


def test_the_route_is_wired():
    routes = (Path(__file__).resolve().parent.parent / "api" / "routes.py").read_text(encoding="utf-8")
    block = routes[routes.index('if parsed.path == "/api/world/plugins":'):]
    assert "plugin_objects.handle(body)" in block[:400]
