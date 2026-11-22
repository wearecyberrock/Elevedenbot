"""Carmic's editor: a long export sent in ordered pieces (webui/api/world_carmic_export.py, plan section 6.1).

The module is tested directly with a workspace in a temp folder, and through its two routes with a stand-in
request. What a real browser does with it is in tests/browser_carmic_editor_e2e.mjs.
"""
import hashlib
import io
import json
import os
import time
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
PIECE = 8 * 1024 * 1024


@pytest.fixture()
def ce(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_CARMIC_EXPORT_DIR", str(tmp_path / "exports"))
    monkeypatch.delenv("ASSIMILIS_CARMIC_EXPORT_MAX_MB", raising=False)
    from api import world_carmic_export
    return world_carmic_export


@pytest.fixture()
def ws(tmp_path):
    w = (tmp_path / "workspace").resolve()
    (w / "carmic-projects" / "demo").mkdir(parents=True)
    return w


def mp4(n: int) -> bytes:
    """Bytes that start like an MP4 and are different all the way through."""
    head = b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41"
    out, i = bytearray(head), 0
    while len(out) < n:
        out += hashlib.sha256(str(i).encode()).digest()
        i += 1
    return bytes(out[:n])


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def send(ce, ws, data: bytes, sid="s1", project="demo"):
    job = ce.new(sid, {"project": project, "name": "export.mp4", "size": len(data)})
    hashes = []
    for seq, at in enumerate(range(0, len(data), job["chunk"])):
        piece = data[at:at + job["chunk"]]
        r = ce.put_chunk(sid, job["id"], seq, sha(piece), piece)
        assert r["sha256"] == sha(piece) and r["next"] == seq + 1
        hashes.append(sha(piece))
    return job, hashes


def test_an_export_in_pieces_lands_in_the_project_with_its_checksum(ce, ws):
    data = mp4(2 * PIECE + 12345)
    job, hashes = send(ce, ws, data)
    assert job["chunk"] == PIECE and len(hashes) == 3
    done = ce.finish(ws, "s1", {"id": job["id"], "pieces": 3, "digest": ce.chain(hashes)})
    assert done["path"] == "carmic-projects/demo/export.mp4" and done["filename"] == "export.mp4"
    assert done["bytes"] == len(data) and done["sha256"] == sha(data) and done["digest"] == ce.chain(hashes)
    assert (ws / done["path"]).read_bytes() == data
    assert not (Path(os.environ["ASSIMILIS_CARMIC_EXPORT_DIR"]) / job["id"]).exists(), "the pieces are removed"
    with pytest.raises(ce.ExportError):
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 3, "digest": ce.chain(hashes)})


def test_a_second_export_never_overwrites_the_first(ce, ws):
    first, second = mp4(70000), mp4(70001)
    for n, data in enumerate((first, second, first)):
        job, hashes = send(ce, ws, data)
        done = ce.finish(ws, "s1", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)})
        assert done["filename"] == ("export.mp4" if n == 0 else f"export-{n}.mp4")
    assert (ws / "carmic-projects/demo/export.mp4").read_bytes() == first
    assert (ws / "carmic-projects/demo/export-1.mp4").read_bytes() == second


def test_pieces_come_in_order_whole_and_the_right_size(ce, ws):
    data = mp4(PIECE + 100)
    job = ce.new("s1", {"project": "demo", "name": "export.mp4", "size": len(data)})
    a, b = data[:PIECE], data[PIECE:]
    with pytest.raises(ce.ExportError, match="out of order"):
        ce.put_chunk("s1", job["id"], 1, sha(b), b)
    with pytest.raises(ce.ExportError, match="checksum"):
        ce.put_chunk("s1", job["id"], 0, sha(b), a)                  # the bytes are not what the hash says
    with pytest.raises(ce.ExportError, match="SHA-256"):
        ce.put_chunk("s1", job["id"], 0, "", a)
    with pytest.raises(ce.ExportError, match="size"):
        ce.put_chunk("s1", job["id"], 0, sha(a[:1000]), a[:1000])    # a short piece in the middle
    with pytest.raises(ce.ExportError, match="too big"):
        ce.put_chunk("s1", job["id"], 0, sha(a + b"x"), a + b"x")
    assert ce.put_chunk("s1", job["id"], 0, sha(a), a)["next"] == 1
    assert ce.put_chunk("s1", job["id"], 0, sha(a), a) == {"ok": True, "next": 1, "bytes": PIECE, "sha256": sha(a)}, \
        "a repeat of the last piece (a retry) is answered, not added twice"
    with pytest.raises(ce.ExportError, match="size"):
        ce.put_chunk("s1", job["id"], 1, sha(b + b"x"), b + b"x")    # more than the size given at the start
    with pytest.raises(ce.ExportError, match="not all here"):
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 1, "digest": ce.chain([sha(a)])})
    ce.put_chunk("s1", job["id"], 1, sha(b), b)
    with pytest.raises(ce.ExportError, match="number of pieces"):
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 3, "digest": ce.chain([sha(a), sha(b)])})
    with pytest.raises(ce.ExportError, match="checksum differs"):
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 2, "digest": ce.chain([sha(b), sha(a)])})
    assert not (ws / "carmic-projects/demo/export.mp4").exists(), "nothing was saved by the refused calls"
    assert ce.finish(ws, "s1", {"id": job["id"], "pieces": 2, "digest": ce.chain([sha(a), sha(b)])})["bytes"] == len(data)


def test_names_are_refused_not_cleaned_up(ce, ws):
    for bad in ["../escape", "a/b", "/etc", "x%2fy", ".hidden", "", "a" * 65, None, 7, ["demo"]]:
        with pytest.raises(ce.ExportError, match="Unsafe project"):
            ce.new("s1", {"project": bad, "name": "export.mp4", "size": 10})
    for bad in ["export.exe", "../export.mp4", "scene.yaml", "export-1.mp4", None]:
        with pytest.raises(ce.ExportError, match="Only export.mp4"):
            ce.new("s1", {"project": "demo", "name": bad, "size": 10})
    for bad in [0, -5, "12", None, True, 1.5]:
        with pytest.raises(ce.ExportError, match="size"):
            ce.new("s1", {"project": "demo", "name": "export.mp4", "size": bad})
    for bad in ["../x", "cexp-zz", "", "cexp-" + "0" * 16]:
        with pytest.raises(ce.ExportError, match="No such export"):
            ce.put_chunk("s1", bad, 0, sha(b"x"), b"x")


def test_another_session_cannot_add_to_finish_or_cancel_an_export(ce, ws):
    data = mp4(5000)
    job, hashes = send(ce, ws, data, sid="owner")
    for call in (lambda: ce.put_chunk("other", job["id"], 1, sha(b"x"), b"x"),
                 lambda: ce.finish(ws, "other", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)}),
                 lambda: ce.cancel("other", job["id"]),
                 lambda: ce.cancel("", job["id"])):
        with pytest.raises(ce.ExportError, match="No such export") as e:
            call()
        assert e.value.status == 404
    assert ce.cancel("owner", job["id"]) == {"ok": True}
    with pytest.raises(ce.ExportError):
        ce.finish(ws, "owner", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)})


def test_a_project_folder_that_is_a_link_out_of_the_workspace_is_refused(ce, ws, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (ws / "carmic-projects" / "linked").symlink_to(outside, target_is_directory=True)
    data = mp4(4000)
    job, hashes = send(ce, ws, data, project="linked")
    with pytest.raises(ce.ExportError) as e:
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)})
    assert e.value.status == 403 and list(outside.iterdir()) == []


def test_only_an_mp4_is_saved(ce, ws):
    data = b"#!/bin/sh\necho not a video\n" * 400
    job, hashes = send(ce, ws, data)
    with pytest.raises(ce.ExportError, match="not an MP4"):
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)})
    assert list((ws / "carmic-projects/demo").iterdir()) == []


def test_a_saved_file_that_reads_back_differently_is_removed(ce, ws, monkeypatch):
    import api.workspace as workspace
    real = workspace.open_anchored_create_fd

    def torn(root, dest):
        fd = real(root, dest)
        os.write(fd, b"junk the disk added")         # the saved file will not be what was sent
        return fd
    monkeypatch.setattr(workspace, "open_anchored_create_fd", torn)
    data = mp4(9000)
    job, hashes = send(ce, ws, data)
    with pytest.raises(ce.ExportError, match="read back differently") as e:
        ce.finish(ws, "s1", {"id": job["id"], "pieces": 1, "digest": ce.chain(hashes)})
    assert e.value.status == 500 and list((ws / "carmic-projects/demo").iterdir()) == []


def test_limits_size_how_many_at_once_and_ones_that_stopped(ce, ws, monkeypatch):
    assert ce.limits() == {"chunk": PIECE, "max_bytes": 4096 * 1024 * 1024, "open": 4}
    monkeypatch.setenv("ASSIMILIS_CARMIC_EXPORT_MAX_MB", "1")
    with pytest.raises(ce.ExportError, match="bigger than the limit here \\(1 MB\\)") as e:
        ce.new("s1", {"project": "demo", "name": "export.mp4", "size": 1024 * 1024 + 1})
    assert e.value.status == 413
    jobs = [ce.new("s1", {"project": "demo", "name": "export.mp4", "size": 100}) for _ in range(4)]
    with pytest.raises(ce.ExportError, match="already on their way") as e:
        ce.new("s1", {"project": "demo", "name": "export.mp4", "size": 100})
    assert e.value.status == 429
    # One that stopped arriving six hours ago is removed, and makes room.
    folder = Path(os.environ["ASSIMILIS_CARMIC_EXPORT_DIR"]) / jobs[0]["id"]
    job = json.loads((folder / "job.json").read_text())
    job["touched"] = time.time() - 6 * 3600 - 5
    (folder / "job.json").write_text(json.dumps(job))
    assert ce.new("s1", {"project": "demo", "name": "export.mp4", "size": 100})["id"]
    assert not folder.exists()


def test_no_room_on_the_disk_is_said_before_anything_is_taken(ce, ws, monkeypatch):
    monkeypatch.setattr(ce, "_room", lambda path: 1024)
    with pytest.raises(ce.ExportError, match="no room") as e:
        ce.new("s1", {"project": "demo", "name": "export.mp4", "size": 5000})
    assert e.value.status == 507


# --- Through the routes' glue, with a stand-in request -------------------------------------------------------------

class Handler:
    def __init__(self, body=b"", headers=None):
        self.status, self.wfile, self.rfile = None, io.BytesIO(), io.BytesIO(body)
        self.headers = {"Content-Length": str(len(body)), **(headers or {})}
        self.close_connection = False

    def send_response(self, n):
        self.status = n

    def send_header(self, *a):
        pass

    def end_headers(self):
        pass

    def json(self):
        return json.loads(self.wfile.getvalue())


@pytest.fixture()
def routes(ce, ws, monkeypatch):
    """A signed-in profile with one session, `mine`, whose workspace is the temp one."""
    import api.models as models
    import api.upload as upload
    import api.workspace as workspace
    sessions = {"mine": types.SimpleNamespace(workspace=str(ws), profile="default"),
                "foreign": types.SimpleNamespace(workspace=str(ws), profile="someone-else")}

    def get_session(sid, metadata_only=False):
        return sessions[sid]
    monkeypatch.setattr(models, "get_session", get_session)
    monkeypatch.setattr(upload, "_session_visible_to_active_profile", lambda s: s.profile == "default")
    monkeypatch.setattr(workspace, "resolve_trusted_workspace", lambda path, profile=None: Path(path))
    return ce


def test_the_routes_take_an_export_for_a_session_the_profile_may_use(routes, ws):
    ce, data = routes, mp4(PIECE + 7)
    h = Handler()
    ce.handle(h, {"op": "new", "session_id": "mine", "project": "demo", "name": "export.mp4", "size": len(data)})
    assert h.status == 200, h.json()
    job, hashes = h.json(), []
    for seq, at in enumerate(range(0, len(data), PIECE)):
        piece = data[at:at + PIECE]
        h = Handler(piece)
        ce.handle_chunk(h, {"session_id": ["mine"], "id": [job["id"]], "seq": [str(seq)], "sha256": [sha(piece)]})
        assert h.status == 200 and h.json()["sha256"] == sha(piece), h.json()
        hashes.append(sha(piece))
    h = Handler()
    ce.handle(h, {"op": "finish", "session_id": "mine", "id": job["id"], "pieces": 2, "digest": ce.chain(hashes)})
    assert h.status == 200 and h.json()["sha256"] == sha(data), h.json()
    assert (ws / "carmic-projects/demo/export.mp4").read_bytes() == data


def test_the_routes_refuse_a_missing_unknown_or_foreign_session(routes, ws):
    ce = routes
    for body, status in [({"op": "new", "project": "demo", "name": "export.mp4", "size": 10}, 400),
                         ({"op": "new", "session_id": "nobody", "project": "demo", "name": "export.mp4", "size": 10}, 404),
                         ({"op": "new", "session_id": "foreign", "project": "demo", "name": "export.mp4", "size": 10}, 404),
                         ({"op": "render", "session_id": "mine"}, 400), ("not an object", 400)]:
        h = Handler()
        ce.handle(h, body)
        assert h.status == status, (body, h.json())
    assert not Path(os.environ["ASSIMILIS_CARMIC_EXPORT_DIR"]).exists(), "nothing was started for any of them"
    h = Handler()
    ce.handle(h, {"op": "new", "session_id": "mine", "project": "demo", "name": "export.mp4", "size": 10})
    jid = h.json()["id"]
    for query, status in [({"id": [jid], "seq": ["0"], "sha256": [sha(b"0123456789")]}, 400),
                          ({"session_id": ["foreign"], "id": [jid], "seq": ["0"], "sha256": [sha(b"0123456789")]}, 404),
                          ({"session_id": ["nobody"], "id": [jid], "seq": ["0"], "sha256": [sha(b"0123456789")]}, 404)]:
        h = Handler(b"0123456789")
        ce.handle_chunk(h, query)
        assert h.status == status, (query, h.json())


def test_a_piece_over_the_size_is_refused_before_it_is_read(routes):
    h = Handler(b"", {"Content-Length": str(PIECE + 1)})
    routes.handle_chunk(h, {"session_id": ["mine"], "id": ["cexp-" + "0" * 16], "seq": ["0"], "sha256": ["0" * 64]})
    assert h.status == 413 and h.close_connection is True
    h = Handler()
    routes.handle(h, {"op": "limits"})
    assert h.status == 200 and h.json()["chunk"] == PIECE


def test_both_routes_are_wired_and_sit_behind_the_signed_in_post_handler():
    assert 'parsed.path == "/api/world/carmic/export/chunk"' in ROUTES
    assert 'parsed.path == "/api/world/carmic/export"' in ROUTES
    assert "world_carmic_export.handle_chunk(handler, parse_qs(parsed.query))" in ROUTES
    assert "world_carmic_export.handle(handler, body)" in ROUTES
    assert "/api/world/carmic/export" not in "".join(
        line for line in ROUTES.splitlines() if "PUBLIC" in line or "_csrf_exempt" in line), "neither is public"
