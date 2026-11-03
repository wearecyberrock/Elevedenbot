"""Assimilis Notes sync API: devices list the vault, fetch files and upload offline edits without overwriting."""
import hashlib
import json
import os
import pathlib
import shutil
import urllib.error
import urllib.parse
import urllib.request

from tests._pytest_port import BASE

VAULT = pathlib.Path(os.environ["HERMES_WEBUI_DEFAULT_WORKSPACE"]) / "assimilis-memory"


def call(path, body=None, raw=None, ctype="application/json"):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": ctype} if data is not None else {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.read(), r.status, dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.read(), e.code, dict(e.headers)


def jcall(path, body=None, **kw):
    data, status, _ = call(path, body, **kw)
    return json.loads(data), status


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def setup_function():
    shutil.rmtree(VAULT, ignore_errors=True)
    (VAULT / "school" / "COMP2190").mkdir(parents=True)
    (VAULT / "school" / "COMP2190" / "Week 3.md").write_text("# Week 3\nTCP handshake\n", encoding="utf-8")
    (VAULT / ".obsidian").mkdir()
    (VAULT / ".obsidian" / "app.json").write_text("{}", encoding="utf-8")


def teardown_function():
    shutil.rmtree(VAULT, ignore_errors=True)


def test_index_lists_notes_with_hashes_and_skips_obsidian_settings():
    out, status = jcall("/api/assimilis/notes/index")
    assert status == 200 and out["root"] == "assimilis-memory" and len(out["account"]) == 20
    assert [(f["path"], f["kind"], f["sha256"]) for f in out["files"]] == [("school/COMP2190/Week 3.md", "note", sha("# Week 3\nTCP handshake\n"))]
    again, _ = jcall("/api/assimilis/notes/index")
    assert again["account"] == out["account"], "the same account always gets the same device store"


def test_file_returns_the_note_and_its_hash():
    data, status, headers = call("/api/assimilis/notes/file?path=" + urllib.parse.quote("school/COMP2190/Week 3.md"))
    assert status == 200 and data.decode() == "# Week 3\nTCP handshake\n"
    assert headers["X-Content-SHA256"] == sha("# Week 3\nTCP handshake\n") and headers["Content-Type"].startswith("text/markdown")
    for bad in (".obsidian/app.json", "../etc/passwd", "school/../../x.md"):
        _, status, _ = call("/api/assimilis/notes/file?path=" + urllib.parse.quote(bad))
        assert status in (400, 404), bad


def test_saving_against_the_current_version_updates_the_note():
    out, status = jcall("/api/assimilis/notes/save", {"path": "school/COMP2190/Week 3.md", "content": "# Week 3\nTCP + UDP\n",
                                                     "base_sha256": sha("# Week 3\nTCP handshake\n"), "device": "phone"})
    assert status == 200 and out == {"ok": True, "path": "school/COMP2190/Week 3.md", "sha256": sha("# Week 3\nTCP + UDP\n"), "conflict": False}
    assert (VAULT / "school/COMP2190/Week 3.md").read_text() == "# Week 3\nTCP + UDP\n"


def test_a_note_changed_elsewhere_is_never_overwritten_the_upload_becomes_a_copy():
    (VAULT / "school/COMP2190/Week 3.md").write_text("# Week 3\nedited on the laptop\n", encoding="utf-8")
    out, status = jcall("/api/assimilis/notes/save", {"path": "school/COMP2190/Week 3.md", "content": "# Week 3\nwritten on the bus\n",
                                                     "base_sha256": sha("# Week 3\nTCP handshake\n"), "device": "phone"})
    assert status == 200 and out["conflict"] is True and out["path"] == "school/COMP2190/Week 3 (phone copy).md"
    assert (VAULT / "school/COMP2190/Week 3.md").read_text() == "# Week 3\nedited on the laptop\n"
    assert (VAULT / "school/COMP2190/Week 3 (phone copy).md").read_text() == "# Week 3\nwritten on the bus\n"
    again, _ = jcall("/api/assimilis/notes/save", {"path": "school/COMP2190/Week 3.md", "content": "third", "base_sha256": sha("old"), "device": "phone"})
    assert again["path"] == "school/COMP2190/Week 3 (phone copy 2).md"
    listed = {f["path"]: f["conflict"] for f in jcall("/api/assimilis/notes/index")[0]["files"]}
    assert listed["school/COMP2190/Week 3 (phone copy).md"] is True and listed["school/COMP2190/Week 3.md"] is False


def test_new_notes_and_refusals():
    out, _ = jcall("/api/assimilis/notes/save", {"path": "school/MATH1141/Limits.md", "content": "# Limits\n", "base_sha256": None, "device": "laptop"})
    assert out["conflict"] is False and (VAULT / "school/MATH1141/Limits.md").exists()
    for body in ({"path": ".obsidian/x.md", "content": "x"}, {"path": "notes.txt", "content": "x"}, {"path": "../x.md", "content": "x"},
                 {"path": "a.md", "content": 5}, {"path": "a.md", "content": "x", "base_sha256": "nope"}):
        _, status = jcall("/api/assimilis/notes/save", body)
        assert status == 400, body
    assert not (VAULT / ".obsidian" / "x.md").exists()


def test_attachments_are_saved_without_replacing_anything():
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    out, status = jcall("/api/assimilis/notes/attach?name=" + urllib.parse.quote("../Lecture 1.png"), raw=png, ctype="application/octet-stream")
    assert status == 200 and out["path"] == "attachments/Lecture 1.png" and out["size"] == len(png)
    out2, _ = jcall("/api/assimilis/notes/attach?name=Lecture%201.png", raw=b"other", ctype="application/octet-stream")
    assert out2["path"] == "attachments/Lecture 1 2.png"
    assert (VAULT / "attachments/Lecture 1.png").read_bytes() == png
    data, status, headers = call("/api/assimilis/notes/file?path=" + urllib.parse.quote("attachments/Lecture 1.png"))
    assert data == png and headers["Content-Type"] == "image/png"
    out3, _ = jcall("/api/assimilis/notes/attach?name=page.svg", raw=b"<svg onload=alert(1)>", ctype="application/octet-stream")
    _, _, headers = call("/api/assimilis/notes/file?path=" + urllib.parse.quote(out3["path"]))
    assert headers["Content-Disposition"] == "attachment" and headers["Content-Security-Policy"] == "sandbox"


def test_the_notes_page_is_served_for_offline_use():
    data, status, headers = call("/notes")
    html = data.decode()
    assert status == 200 and headers["X-Assimilis-Notes"] == "1" and headers["Content-Type"].startswith("text/html")
    assert "<title>Assimilis Notes</title>" in html and "__WEBUI_VERSION__" not in html
    assert 'src="static/assimilis-notes-sync.js?v=' in html
    manifest = json.loads(call("/manifest.json")[0])
    assert manifest["shortcuts"][0]["url"] == "./notes?source=pwa"
    sw = call("/sw.js")[0].decode()
    assert "importScripts('./static/assimilis-notes-sync.js?v=" in sw and "__WEBUI_VERSION__" not in sw
