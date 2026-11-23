"""DAOP2 step 2 (owner, 2026-11-20): every object is its own instance.

"Each object is an instance of itself, so if I make another Wahgwan it's a new Wahgwan, same with all the other
objects. That's what was missing: full separation between the objects."
"""
import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
BOTHQ = (REPO / "static" / "bothq-app.js").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")


@pytest.fixture
def bothq(tmp_path, monkeypatch):
    from api import config, world_bothq
    monkeypatch.setattr(config, "STATE_DIR", tmp_path)
    return world_bothq


def test_each_bot_hq_instance_has_its_own_team_on_the_server(bothq, tmp_path):
    assert bothq.handle({"op": "get", "id": "tab"}) == ({"id": "tab", "team": None, "rev": 0}, 200)
    out, st = bothq.handle({"op": "put", "id": "tab", "team": {"roomName": "Mine"}, "rev": 0})
    assert st == 200 and out["rev"] == 1
    bothq.handle({"op": "put", "id": "obj-app-1", "team": {"roomName": "Canvas one"}})
    assert bothq.handle({"op": "get", "id": "tab"})[0]["team"] == {"roomName": "Mine"}
    assert bothq.handle({"op": "get", "id": "obj-app-1"})[0]["team"] == {"roomName": "Canvas one"}
    assert sorted(p.name for p in (tmp_path / "world_bothq").iterdir()) == ["obj-app-1.json", "tab.json"]


def test_a_stale_view_never_overwrites_a_newer_save(bothq):
    bothq.handle({"op": "put", "id": "tab", "team": {"v": 1}, "rev": 0})
    bothq.handle({"op": "put", "id": "tab", "team": {"v": 2}, "rev": 1})
    out, st = bothq.handle({"op": "put", "id": "tab", "team": {"v": "old"}, "rev": 1})
    assert st == 409 and out["team"] == {"v": 2} and out["rev"] == 2
    assert bothq.handle({"op": "get", "id": "tab"})[0]["team"] == {"v": 2}


def test_ids_sizes_and_forget(bothq, monkeypatch):
    for bad in ("", "../x", "a/b", "x" * 81, "tab.json"):
        assert bothq.handle({"op": "get", "id": bad})[1] == 400, bad
    assert bothq.handle({"op": "put", "id": "tab", "team": []})[1] == 400
    monkeypatch.setattr(bothq, "MAX_BYTES", 10)
    assert bothq.handle({"op": "put", "id": "tab", "team": {"long": "x" * 50}})[1] == 413
    monkeypatch.setattr(bothq, "MAX_BYTES", 4 * 1024 * 1024)
    bothq.handle({"op": "put", "id": "tab", "team": {}})
    assert bothq.handle({"op": "forget", "id": "tab"}) == ({"id": "tab", "forgotten": True}, 200)
    assert bothq.handle({"op": "get", "id": "tab"})[0]["team"] is None
    assert bothq.handle({"op": "nope", "id": "tab"})[1] == 400
    assert 'if parsed.path == "/api/world/bothq":' in ROUTES


def test_bot_hq_views_never_write_the_canvas_or_each_other():
    assert "const INSTANCE_ID = requestedObjId || 'tab';" in BOTHQ
    assert "const obj = requestedObjId ? parsed.objects.find((o) => o && o.id === requestedObjId) : null;" in BOTHQ
    # The old two-way sync is gone: no whole-team broadcasts, no writes into the World's storage.
    for gone in ("aaio-state-sync", "aaio-request-state", "localStorage.setItem(found.storageKey", "host.aaioApplyTeamState"):
        assert gone not in BOTHQ, gone
        assert gone not in JS or gone == "host.aaioApplyTeamState", gone
    assert "if (!team || !loaded) return;" in BOTHQ           # nothing saved before the server copy was read
    assert "msg.id !== INSTANCE_ID || msg.view === VIEW_ID || !(msg.rev > teamRev)" in BOTHQ
    assert "if (obj.type === 'app' && obj.appId === 'all-agents-in-one') aaioEnsureLoaded(obj);" in JS
    assert "assimilisApi('/api/world/bothq', { op: 'put', id: objId, team: JSON.parse(json), rev: st.rev })" in JS


def test_the_add_menu_always_makes_a_new_instance():
    assert "addApp(appId) { closeMenus(); return spawnApp(appId, { duplicate: true }); }," in JS
    assert "addPlugin(id) { closeMenus(); return spawnPlugin(id, { duplicate: true }); }," in JS
    assert "<button onclick=\"AssimilisWorld.addPlugin('${jsStr(p.id)}')\">" in JS
    assert len(re.findall(r"AssimilisWorld\.addApp\('\$\{jsStr\(id\)\}'\)", JS)) == 2      # agents and tools
    # "open wahgwan" and agent delegation still go to the one that is there.
    assert "spawnApp(appId) { closeMenus(); return spawnApp(appId); }," in JS


def test_copies_start_fresh():
    keys = re.search(r"const INSTANCE_STATE_KEYS = \[([^\]]+)\]", JS).group(1)
    for k in ("sessionId", "messages", "ocSession", "ocSessions", "aaioTeam", "commConv", "commDraft"):
        assert "'%s'" % k in keys, k
    assert "      freshInstance(copy);" in JS                                   # duplicate (Ctrl+D)
    assert "(clonedData.objects || []).forEach((o) => { if (o) freshInstance(o); });" in JS   # duplicate canvas
    assert "json = json.split(JSON.stringify(o.id)).join(JSON.stringify(nid));" in JS      # new ids, wires follow


def test_each_opencode_lists_only_its_own_sessions():
    assert "const sessions = (rt.sessions || []).filter((x) => own.has(x.id));" in JS
    assert "o.ocSession = sess && sess.id; ocAdopt(o, o.ocSession); saveWorld();" in JS


def test_a_deleted_bot_hq_leaves_the_server_and_undo_brings_it_back():
    delete = JS[JS.index("    deleteObject(objId) {"):JS.index("    deleteWire(wireId) {")]
    assert "if (obj && obj.type === 'app' && obj.appId === 'all-agents-in-one') {" in delete
    assert "aaioSync.delete(objId);" in delete                         # undo: the restored one reads the server afresh
    assert "assimilisApi('/api/world/bothq', { op: 'forget', id: objId })" in delete
