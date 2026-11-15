"""The agent link (plan step 2): the owner's devices send each other commands through the server; Ask mode by
default (the device enforces it), results come back on the message."""
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


@pytest.fixture
def dl(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_DEVICE_LINK_DIR", str(tmp_path))
    from api import device_link
    return device_link


def test_register_send_poll_result_round_trip(dl):
    res, st = dl.handle({"op": "register", "device": "pc-home-ab12", "name": "Home PC", "platform": "windows", "can": ["shell", "open_url", "hack"]})
    assert st == 200 and res["device"]["can"] == ["shell", "open_url"] and res["device"]["mode"] == "auto"
    sent, st = dl.handle({"op": "send", "from": "world", "to": "pc-home-ab12", "kind": "open_url", "payload": {"url": "https://youtube.com"}})
    assert st == 200 and sent["message"]["state"] == "waiting"
    got, _ = dl.handle({"op": "poll", "device": "pc-home-ab12"})
    assert [m["id"] for m in got["messages"]] == [sent["message"]["id"]] and got["mode"] == "auto"
    assert dl.handle({"op": "poll", "device": "pc-home-ab12"})[0]["messages"] == []      # delivered once
    done, st = dl.handle({"op": "result", "id": sent["message"]["id"], "state": "done", "output": "Opened"})
    assert st == 200 and done["message"]["output"] == "Opened"
    assert dl.handle({"op": "result", "id": sent["message"]["id"], "state": "done"})[1] == 409   # one result only
    listing, _ = dl.handle({"op": "list"})
    assert [d["id"] for d in listing["devices"]] == ["server", "pc-home-ab12"] and listing["devices"][1]["online"]


def test_server_answers_status_itself_and_refuses_other_kinds(dl):
    res, st = dl.handle({"op": "send", "to": "server", "kind": "status"})
    assert st == 200 and res["message"]["state"] == "done" and "device(s) linked" in res["message"]["output"]
    assert dl.handle({"op": "send", "to": "server", "kind": "shell", "payload": {"command": "id"}})[1] == 400


@pytest.mark.parametrize("body", [
    {"op": "register", "device": "Bad Id!", "platform": "windows"},
    {"op": "register", "device": "server", "platform": "windows"},
    {"op": "register", "device": "pc-a", "platform": "toaster"},
    {"op": "send", "to": "pc-nobody", "kind": "notify", "payload": {"text": "hi"}},
    {"op": "send", "to": "pc-a", "kind": "format_disk"},
    {"op": "result", "id": "msg-x", "state": "maybe"},
    {"op": "mode", "device": "pc-a", "mode": "yolo"},
    {"op": "nope"},
])
def test_bad_requests_are_refused(dl, body):
    assert dl.handle(body)[1] >= 400


def test_mode_limits_and_removal(dl):
    for i in range(dl.MAX_DEVICES):
        assert dl.handle({"op": "register", "device": f"pc-{i:02d}", "platform": "linux"})[1] == 200
    assert dl.handle({"op": "register", "device": "pc-one-more", "platform": "linux"})[1] == 400
    assert dl.handle({"op": "mode", "device": "pc-00", "mode": "ask"})[0]["device"]["mode"] == "ask"
    dl.handle({"op": "register", "device": "pc-00", "platform": "linux"})                     # re-register keeps the owner's choice
    assert dl.handle({"op": "poll", "device": "pc-00"})[0]["mode"] == "ask"
    assert dl.handle({"op": "remove", "device": "pc-00"})[1] == 200
    assert dl.handle({"op": "poll", "device": "pc-00"})[1] == 404
    big = {"op": "send", "to": "pc-01", "kind": "notify", "payload": {"text": "x" * 30000}}
    assert dl.handle(big)[1] == 400


def test_world_and_agent_can_use_the_link():
    assert 'if parsed.path == "/api/device-link":' in (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert "async deviceLink(op, body)" in JS and "function devicesHtml()" in JS and "async sendDeviceCommand(form)" in JS
    cli = (REPO.parent / "controlplane" / "device_link_cli.py").read_text(encoding="utf-8")
    assert '"/api/device-link"' in cli and "Ask mode" in cli
