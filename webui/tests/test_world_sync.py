"""Every device shows the same canvas (owner, 2026-11-14: an object made in the browser did not show in Assimilis
Desktop). The World merges by object against the last copy both sides agreed on, and the server refuses a save
that missed another device's change, so nothing is overwritten."""
import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def canvas(*titles):
    return json.dumps({"objects": [{"id": "obj-" + t, "title": t} for t in titles], "wires": []})


def test_server_refuses_a_save_made_on_an_old_copy(tmp_path, monkeypatch):
    from api import world_canvas as wc
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    put = lambda data, at, base=None: wc.handle(dict({"op": "put", "id": "default", "data": data, "saved_at": at}, **({} if base is None else {"base_saved_at": base})))
    assert put(canvas("a"), 1000)[1] == 200                         # browser
    assert put(canvas("a", "desk"), 2000, base=1000)[1] == 200      # desktop, made on the copy it had
    res, status = put(canvas("a", "browser2"), 2100, base=1000)     # browser, never saw the desktop's change
    assert status == 409 and res["saved_at"] == 2000
    assert "desk" in wc.handle({"op": "get", "id": "default"})[0]["data"]
    assert put(canvas("a", "desk", "browser2"), 2200, base=2000)[1] == 200   # merged, then saved
    assert put(canvas("a"), 1500)[1] == 409                         # an older copy never wins
    assert put(canvas("a", "desk", "browser2", "x"), 2300)[1] == 200          # old clients without a base still work


def test_world_merges_by_object_and_keeps_up_with_other_devices():
    assert "function mergeCanvas(local, remote, base, remoteSavedAt)" in JS
    assert "const SYNC_KEYS = ['objects', 'wires', 'groups', 'ink'];" in JS
    assert "function stableJson(v)" in JS                             # field order is not a change
    assert "base_saved_at: base ? base.savedAt : 0" in JS
    assert "if (e && e.status === 409) await pullServerCanvas(job.id, rerenderAfterSync);" in JS
    assert "syncPollTimer = setInterval(tick, 20000);" in JS          # every 20 s while in view, and on focus
    assert "if (navStack.length) return false;" in JS and "await syncNow().catch(() => false);" in JS
    assert "syncNow() { return syncNow(); }," in JS
    assert "await pushCanvasNow();" in JS                             # the server run saves the merged canvas


def test_deleted_canvas_stays_deleted_across_sync_and_devices(tmp_path, monkeypatch):
    from api import world_canvas as wc
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    put = lambda cid, data, at, recreate=False: wc.handle(dict({"op": "put", "id": cid, "data": data, "saved_at": at}, **({"recreate": True} if recreate else {})))
    assert put("c1", canvas("alpha"), 1000)[1] == 200
    assert wc.handle({"op": "propose", "id": "c1", "title": "P", "mutations": [{"action": "build"}]})[1] == 200
    res, status = wc.handle({"op": "delete", "id": "c1"})
    assert status == 200 and res["deleted"] is True and res["deleted_at"] > 0
    got, status = wc.handle({"op": "get", "id": "c1"})
    assert status == 200 and got["data"] is None and got["deleted"] is True
    listed, status = wc.handle({"op": "list"})
    assert status == 200 and listed["canvases"] == [] and "c1" in listed["deleted"]
    # Another device with a stale copy cannot resurrect the deleted canvas without recreate.
    assert put("c1", canvas("ghost"), 2000)[1] == 410
    assert put("c1", canvas("ghost"), res["deleted_at"] + 5000)[1] == 410
    assert put("c1", canvas("fresh"), res["deleted_at"] + 5000, recreate=True)[1] == 200
    # Frontend deleteCanvas deletes on the server and pull/list honor server tombstones.
    assert "op: 'delete', id: cid" in JS
    assert "removeLocalCanvasData(cid)" in JS
    assert "applyRemoteDeletion(" in JS
    assert "if (res && res.deleted)" in JS
