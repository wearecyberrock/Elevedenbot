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
    assert "createDeviceToken" in JS and "revokeDeviceToken" in JS
    cli = (REPO.parent / "controlplane" / "device_link_cli.py").read_text(encoding="utf-8")
    assert '"/api/device-link"' in cli and "Ask mode" in cli and '"inbox"' in cli


def test_device_tokens_and_bidirectional_chat(dl):
    # Owner creates a device token
    created, st = dl.handle({"op": "token_create", "name": "My Windows PC"})
    assert st == 200 and created["ok"] and created["token"].startswith("adlk_")
    tid = created["entry"]["id"]
    listed, st = dl.handle({"op": "token_list"})
    assert st == 200 and len(listed["tokens"]) == 1 and listed["tokens"][0]["name"] == "My Windows PC"
    assert "hash" not in listed["tokens"][0]

    # Verify token works with Bearer extraction and rejects bad tokens
    assert dl.bearer_token_from_headers({"Authorization": f"Bearer {created['token']}"}) == created["token"]
    assert dl.verify_token(created["token"])["id"] == tid
    assert dl.verify_token("adlk_wrong_token_value") is None
    tok = dl.verify_token(created["token"])

    # Token-authenticated desktop can register, send chat to server, and poll its own messages
    reg, st = dl.handle({"op": "register", "device": "pc-tok-1", "name": "PC", "platform": "windows", "can": ["chat", "notify"]}, token_auth=True, token=tok)
    assert st == 200 and reg["ok"]
    tok = dl.verify_token(created["token"])
    # Restricted ops are forbidden via device token (403)
    for forbidden_op in ("list", "mode", "remove", "token_create", "token_list", "token_revoke"):
        _, st = dl.handle({"op": forbidden_op, "id": tid, "device": "pc-tok-1", "mode": "auto"}, token_auth=True, token=tok)
        assert st == 403

    # Desktop -> Server plain text chat
    out_msg, st = dl.handle({"op": "send", "from": "pc-tok-1", "to": "server", "kind": "chat", "payload": {"text": "hello vps"}}, token_auth=True, token=tok)
    assert st == 200 and out_msg["message"]["state"] == "waiting"
    inbox, st = dl.handle({"op": "poll", "device": "server"})
    assert st == 200 and len(inbox["messages"]) == 1 and inbox["messages"][0]["payload"]["text"] == "hello vps"
    assert dl.handle({"op": "poll", "device": "server"})[0]["messages"] == []

    # Server -> Desktop plain text chat
    in_msg, st = dl.handle({"op": "send", "from": "server", "to": "pc-tok-1", "kind": "chat", "payload": {"text": "hi from vps"}})
    assert st == 200
    got, st = dl.handle({"op": "poll", "device": "pc-tok-1"}, token_auth=True, token=tok)
    assert st == 200 and len(got["messages"]) == 1 and got["messages"][0]["payload"]["text"] == "hi from vps"

    # Revoking token prevents verification
    rev, st = dl.handle({"op": "token_revoke", "id": tid})
    assert st == 200 and rev["ok"]
    assert dl.verify_token(created["token"]) is None


def test_new_tokens_are_bound_to_the_first_device_that_registers(dl):
    """Phase J pilot: a token made from now on acts only as its own device (map weakness #1)."""
    raw = dl.handle({"op": "token_create", "name": "Darnell Mac"})[0]["token"]
    tok = dl.verify_token(raw)
    assert tok["bind"] is True and tok["device"] is None
    # Nothing but register works before it is bound.
    assert dl.handle({"op": "poll", "device": "mac-a"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "register", "device": "mac-a", "platform": "mac", "can": ["pipeline", "status"]},
                     token_auth=True, token=tok)[1] == 200
    tok = dl.verify_token(raw)
    assert tok["device"] == "mac-a"
    dl.handle({"op": "register", "device": "pc-other", "platform": "windows"})           # the owner's other PC
    # It cannot become, poll as, or send to another device; its sends always come from itself.
    assert dl.handle({"op": "register", "device": "pc-other", "platform": "mac"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "poll", "device": "pc-other"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "poll", "device": "server"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "send", "from": "server", "to": "pc-other", "kind": "shell", "payload": {"command": "id"}},
                     token_auth=True, token=tok)[1] == 403
    sent, st = dl.handle({"op": "send", "from": "server", "to": "server", "kind": "chat", "payload": {"text": "hi"}},
                         token_auth=True, token=tok)
    assert st == 200 and sent["message"]["from"] == "mac-a"
    # Results only for its own messages.
    other = dl.handle({"op": "send", "from": "server", "to": "pc-other", "kind": "notify", "payload": {"text": "x"}})[0]["message"]
    mine = dl.handle({"op": "send", "from": "server", "to": "mac-a", "kind": "pipeline",
                      "payload": {"job": "scout", "episode": "ep-20261115-abcd"}})[0]["message"]
    assert dl.handle({"op": "result", "id": other["id"], "state": "done"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "get", "id": other["id"]}, token_auth=True, token=tok)[1] == 403
    got = dl.handle({"op": "poll", "device": "mac-a"}, token_auth=True, token=tok)[0]["messages"]
    assert [m["kind"] for m in got] == ["pipeline"]
    assert dl.handle({"op": "result", "id": mine["id"], "state": "done", "output": "{}"}, token_auth=True, token=tok)[1] == 200


def test_older_unbound_tokens_are_bound_on_their_next_register(dl):
    """Security pass (2026-11-16): a token made before binding existed no longer acts as any device."""
    raw = dl.handle({"op": "token_create", "name": "Old desktop"})[0]["token"]
    tokens = dl._read("tokens.json", [])
    for t in tokens:                      # a token made before binding existed has neither field
        t.pop("bind", None)
        t.pop("device", None)
    dl._write("tokens.json", tokens)
    tok = dl.verify_token(raw)
    assert not tok.get("bind")
    dl.handle({"op": "register", "device": "pc-other", "platform": "windows"})           # the owner's other PC
    victim = dl.handle({"op": "send", "from": "server", "to": "pc-other", "kind": "notify", "payload": {"text": "x"}})[0]["message"]
    # Before it registers it can do nothing else, and it is told to register (the desktop and bridge then do).
    res, st = dl.handle({"op": "poll", "device": "pc-other"}, token_auth=True, token=tok)
    assert st == 403 and res.get("register") is True
    assert dl.handle({"op": "send", "from": "world", "to": "pc-other", "kind": "shell", "payload": {"command": "id"}},
                     token_auth=True, token=tok)[1] == 403
    # Its next register ties it to that device, like a new token.
    assert dl.handle({"op": "register", "device": "pc-old", "platform": "windows"}, token_auth=True, token=tok)[1] == 200
    tok = dl.verify_token(raw)
    assert tok["device"] == "pc-old"
    assert dl.handle({"op": "register", "device": "pc-old-2", "platform": "windows"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "poll", "device": "pc-other"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "result", "id": victim["id"], "state": "done"}, token_auth=True, token=tok)[1] == 403
    assert dl.handle({"op": "get", "id": victim["id"]}, token_auth=True, token=tok)[1] == 403
    sent, st = dl.handle({"op": "send", "from": "world", "to": "server", "kind": "chat", "payload": {"text": "hi"}},
                         token_auth=True, token=tok)
    assert st == 200 and sent["message"]["from"] == "pc-old"           # it can't claim to be the World
    assert dl.handle({"op": "poll", "device": "pc-old"}, token_auth=True, token=tok)[1] == 200
