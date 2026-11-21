"""Blender (Blender MCP · assimilated; copy-first, 2026-11-17): the card's check for Blender MCP's add-on.

Every connection here goes to a stand-in add-on on a port of its own (BLENDER_PORT), never to port 9876, so a Blender
that happens to be running on this machine is never touched. The stand-in answers as addon.py's socket server does:
one JSON command in, one JSON answer out.
"""
from __future__ import annotations

import json
import shutil
import socket
import subprocess
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
COMP = REPO / "components" / "blender-mcp"
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "static" / "assimilis-plugins.json").read_text())["plugins"]}
NODE = shutil.which("node")


class StandInAddon:
    """Answers like Blender MCP's add-on: reads one JSON command, sends one JSON answer."""

    def __init__(self, answer=None, silent=False, garbage=False):
        self.commands, self.answer, self.silent, self.garbage = [], answer, silent, garbage
        self.srv = socket.socket()
        self.srv.bind(("127.0.0.1", 0))
        self.srv.listen(2)
        self.port = self.srv.getsockname()[1]
        threading.Thread(target=self._serve, daemon=True).start()

    def _serve(self):
        while True:
            try:
                conn, _ = self.srv.accept()
            except OSError:
                return
            with conn:
                try:
                    data = conn.recv(65536)
                    self.commands.append(json.loads(data.decode()))
                    if self.silent:
                        threading.Event().wait(30)
                    elif self.garbage:
                        conn.sendall(b"HTTP/1.1 400 Bad Request\r\n\r\n")
                    else:
                        conn.sendall(json.dumps(self.answer).encode())
                except (OSError, ValueError):
                    pass

    def close(self):
        # shutdown() first: on Linux, close() alone leaves the port listening while _serve is blocked in accept().
        try:
            self.srv.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.srv.close()


SCENE = {"status": "success", "result": {"name": "Scene", "object_count": 3, "materials_count": 2, "objects": [
    {"name": "Cube", "type": "MESH", "location": [0.0, 0.0, 0.0]},
    {"name": "Light", "type": "LIGHT", "location": [4.08, 1.0, 5.9]},
    {"name": "<img src=x onerror=alert(1)>", "type": "CAMERA", "location": [7.36, -6.93, 4.96]}]}}


@pytest.fixture()
def blender(monkeypatch):
    from api import world_blender
    made = []

    def start(**kw):
        s = StandInAddon(**kw)
        made.append(s)
        monkeypatch.setenv("BLENDER_PORT", str(s.port))
        return s
    yield world_blender, start
    for s in made:
        s.close()


@pytest.mark.skipif(not NODE, reason="Node isn't installed: the copy check runs in Node")
def test_the_connection_class_and_the_addon_are_the_originals():
    out = subprocess.run([NODE, str(ROOT / "scripts" / "gen_blender_mcp.mjs"), "--check"], capture_output=True, text=True, cwd=str(REPO))
    assert out.returncode == 0 and "up to date" in out.stdout, out.stdout + out.stderr


def test_the_copy_and_its_licence():
    src = json.loads((COMP / "SOURCE.json").read_text())
    assert src["commit"] == "b6a2ce30c14636a562b5549684d9db6fc01f29ab"
    lic = (COMP / "LICENSE").read_text()
    assert lic.startswith("MIT License") and "Siddharth Ahuja" in lic
    assert (ROOT / "api" / "blender_mcp" / "LICENSE").read_text() == lic
    assert (ROOT / "static" / "vendor" / "blender-mcp" / "LICENSE").read_text() == lic
    assert (ROOT / "static" / "vendor" / "blender-mcp" / "addon.py").read_bytes() == (COMP / "addon.py").read_bytes()
    cut = (ROOT / "api" / "blender_mcp" / "connection.py").read_text().split("BlenderConnection, unchanged ----\n", 1)[1]
    assert cut in (COMP / "src" / "blender_mcp" / "server.py").read_text()        # the class, as it is in the original
    assert src["commit"] in (REPO / "NOTICE.md").read_text()


def test_it_reads_the_scene_with_the_addons_own_read_only_command(blender):
    wb, start = blender
    addon = start(answer=SCENE)
    payload, code = wb.handle({"op": "check"})
    assert code == 200, payload
    assert addon.commands == [{"type": "get_scene_info", "params": {}}]           # one command, the read-only one
    scene = payload["scene"]
    assert scene["name"] == "Scene" and scene["object_count"] == 3 and scene["materials_count"] == 2
    assert [o["name"] for o in scene["objects"]][:2] == ["Cube", "Light"] and scene["objects"][1]["location"] == [4.08, 1.0, 5.9]
    assert payload["port"] == addon.port


def test_nothing_listening_and_wrong_answers_are_said_plainly(blender, monkeypatch):
    wb, start = blender
    closed = StandInAddon()
    port = closed.port
    closed.close()
    monkeypatch.setenv("BLENDER_PORT", str(port))
    payload, code = wb.handle({"op": "check"})
    assert code == 400 and "No Blender add-on is answering" in payload["error"] and str(port) in payload["error"]
    start(garbage=True)
    payload, code = wb.handle({"op": "check"})
    assert code == 400 and "didn't answer as Blender MCP's add-on does" in payload["error"]
    start(answer={"status": "error", "message": "Scene is busy"})
    payload, code = wb.handle({"op": "check"})
    assert code == 400 and "didn't answer as" in payload["error"]
    monkeypatch.setattr(wb, "ANSWER_S", 0.5)
    start(silent=True)
    payload, code = wb.handle({"op": "check"})
    assert code == 400 and "didn't answer in time" in payload["error"]


def test_it_only_ever_asks_this_machine_and_the_card_cant_choose_where(blender, monkeypatch):
    wb, start = blender
    assert wb.HOST == "127.0.0.1" and wb.DEFAULT_PORT == 9876
    for raw, want in (("", 9876), ("abc", 9876), ("80", 9876), ("70000", 9876), ("9877", 9877)):
        monkeypatch.setenv("BLENDER_PORT", raw)
        assert wb.port() == want, raw
    addon = start(answer=SCENE)
    # An address or a port in the request is ignored: the check goes to this machine, on the server's own setting.
    payload, code = wb.handle({"op": "check", "host": "example.com", "port": 22, "url": "http://example.com"})
    assert code == 200 and payload["port"] == addon.port
    src = (ROOT / "api" / "world_blender.py").read_text()
    assert "body.get(\"host\")" not in src and "body.get(\"port\")" not in src and "execute_code" not in src
    assert "subprocess" not in src and "os.system" not in src                    # and it starts nothing


def test_status_makes_no_connection(blender, monkeypatch):
    wb, start = blender
    addon = start(answer=SCENE)
    payload, code = wb.handle({"op": "status"})
    assert code == 200 and payload["port"] == addon.port and addon.commands == []
    assert payload["addon"]["version"] == "2.0" and payload["addon"]["protocol"] == 16
    assert payload["addon"]["file"] == "vendor/blender-mcp/addon.py"


def test_the_route_the_catalog_and_the_card():
    routes = (ROOT / "api" / "routes.py").read_text()
    assert 'parsed.path == "/api/world/blender"' in routes and "world_blender.handle(body)" in routes
    spec = CATALOG["blender-mcp"]
    assert spec["native"] == "blender" and "components/blender-mcp/" in spec["licence_note"]
    for needle in ("PLUG_NATIVE.blender = {", "bl(objId, act) { return blAct(objId, act); }", "op: 'check'",
                   "escHtml(o.name)", "This card never starts Blender"):
        assert needle in JS, needle
    card = JS[JS.index("// Blender (Blender MCP · assimilated)"):JS.index("PLUG_NATIVE.blender = {")]
    assert "op: 'check'" not in card.split("async function blAct")[0]            # only a press checks; opening the card doesn't
