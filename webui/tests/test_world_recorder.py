"""The recorder (Cap · assimilated): recordings, watch pages, edits, captions and exports (2026-11-17).

The recordings here are made by ffmpeg's test source, so the ffmpeg tests need ffmpeg on the machine (they are
skipped, not passed, without it).
"""
import io
import json
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlencode

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
needs_ffmpeg = pytest.mark.skipif(not FFMPEG, reason="ffmpeg is not installed here")


@pytest.fixture()
def wr(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_RECORDER_DIR", str(tmp_path / "rec"))
    from api import world_recorder
    return world_recorder


class FakeHandler:
    def __init__(self, rng=""):
        self.headers = {"Range": rng} if rng else {}
        self.command = "GET"
        self.status, self.sent, self.wfile = None, {}, io.BytesIO()

    def send_response(self, code):
        self.status = code

    def send_header(self, k, v):
        self.sent[k] = v

    def end_headers(self):
        pass


def sample(tmp_path, seconds=6, audio=True) -> bytes:
    out = tmp_path / "sample.webm"
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
            f"testsrc=size=320x240:rate=30:duration={seconds}"]
    if audio:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:a", "libopus"]
    args += ["-c:v", "libvpx", "-b:v", "300k", "-shortest", str(out)]
    subprocess.run(args, check=True, timeout=120)
    return out.read_bytes()


def record(wr, data: bytes, mime="video/webm", duration=6.0, pieces=4, **fields) -> dict:
    out, code = wr.handle({"op": "new", "mime": mime, "title": fields.pop("title", "Demo")})
    assert code == 200, out
    vid = out["video"]["id"]
    size = -(-len(data) // pieces)
    for i in range(pieces):
        wr.put_chunk(vid, i, data[i * size:(i + 1) * size])
    out, code = wr.handle({"op": "finish", "id": vid, "duration": duration}, sync=True)
    assert code == 200, out
    if fields:
        out, code = wr.handle({"op": "update", "id": vid, "fields": fields})
        assert code == 200, out
    return out["video"]


def page(result):
    assert result[0] == "page", result
    return result


def test_edits_are_checked_and_the_cuts_add_up(wr):
    e = wr.clean_edits({"trim": [1, 9], "cuts": [[3, 4], [6, 7.5], [8, 8.02]], "crop": [0.1, 0.1, 2, 0.5],
                        "bg": {"colour": "navy", "pad": 0.9}, "zooms": [{"at": [2, 5], "z": 9, "x": 2, "y": -1}],
                        "evil": "<x>"}, 10)
    assert e["trim"] == [1, 9] and e["cuts"] == [[3, 4], [6, 7.5]]            # a 0.02 s cut is dropped
    assert e["crop"] == [0.1, 0.1, 0.9, 0.5] and e["bg"] == {"colour": "navy", "pad": 0.3}
    assert e["zooms"] == [{"at": [2, 5], "z": 4, "x": 1, "y": 0}] and "evil" not in e
    assert wr.keep_segments(e, 10) == [[1, 3], [4, 6], [7.5, 9]]
    assert wr.out_time(5, [[1, 3], [4, 6]]) == 3 and wr.out_time(3.5, [[1, 3], [4, 6]]) is None
    assert wr.clean_edits({"trim": [0, 10], "crop": [0, 0, 1, 1], "bg": {"colour": "red"}}, 10) == {}
    assert wr.keep_segments({}, 10) == [[0, 10]]


def test_pieces_come_in_order_and_the_limits_hold(wr, monkeypatch):
    out, code = wr.handle({"op": "new", "mime": "video/x-matroska"})
    assert code == 400 and "format" in out["error"]
    vid = wr.handle({"op": "new", "mime": "video/webm;codecs=vp9,opus"})[0]["video"]["id"]
    assert wr.put_chunk(vid, 0, b"a" * 10)["next"] == 1
    assert wr.put_chunk(vid, 0, b"a" * 10)["bytes"] == 10                      # a resent piece is ignored
    with pytest.raises(wr.RecorderError, match="out of order"):
        wr.put_chunk(vid, 5, b"b")
    with pytest.raises(wr.RecorderError):
        wr.put_chunk("rec-../../etc", 1, b"b")
    monkeypatch.setenv("ASSIMILIS_RECORDER_MAX_MB", "1")
    with pytest.raises(wr.RecorderError, match="size limit"):
        wr.put_chunk(vid, 1, b"c" * (1024 * 1024))
    assert wr.handle({"op": "finish", "id": "rec-000000000000"})[1] == 400
    out, _ = wr.handle({"op": "finish", "id": vid, "duration": 3}, sync=True)
    assert out["video"]["state"] in ("ready", "processing")
    with pytest.raises(wr.RecorderError, match="finished"):
        wr.put_chunk(vid, 1, b"d")


@needs_ffmpeg
def test_a_recording_is_fixed_up_and_plays_with_seeking(wr, tmp_path):
    v = record(wr, sample(tmp_path))
    assert v["state"] == "ready" and 5.5 < v["duration"] < 6.5 and v["width"] == 320 and v["audio"]
    assert v["has_poster"] and v["jobs"]["finish"] == "done"
    path, mime, _ = wr.owner_file("file", v["id"])
    h = FakeHandler("bytes=100-199")
    wr.send_file(h, path, mime)
    assert h.status == 206 and h.sent["Content-Range"].startswith("bytes 100-199/") and len(h.wfile.getvalue()) == 100
    h = FakeHandler("bytes=999999999-")
    wr.send_file(h, path, mime)
    assert h.status == 416
    assert wr.owner_file("file", "rec-../../x") is None and wr.owner_file("passwd", v["id"]) is None


def test_the_watch_page_counts_views_comments_and_reactions(wr):
    v = record(wr, b"\x1aE\xdf\xa3" + b"x" * 5000, duration=40, title="Demo <script>alert(1)</script>")
    tok = v["token"]
    _, status, body, headers = page(wr.public_get(tok, {}, "1.2.3.4|UA"))
    assert status == 200 and "<script>alert(1)" not in body and "Demo &lt;script&gt;" in body
    nonce = re.search(r"script-src 'nonce-([^']+)'", headers["Content-Security-Policy"]).group(1)
    assert f'<script nonce="{nonce}">' in body and "frame-ancestors 'self'" in headers["Content-Security-Policy"]
    assert 'src="?file=1"' in body and "media-src 'self'" in headers["Content-Security-Policy"]
    wr.public_get(tok, {}, "1.2.3.4|UA")
    wr.public_get(tok, {}, "5.6.7.8|UA")
    assert wr.state()["videos"][0]["stats"] == {"views": 3, "viewers": 2, "watched_pct": None, "watchers": 0}
    assert "1.2.3.4" not in (Path(wr._dir()) / "index.json").read_text()          # only a salted hash is kept
    r = wr.public_post(tok, urlencode({"op": "progress", "w": "abcdefgh12", "s": "30"}).encode())
    assert r[1] == 204
    wr.public_post(tok, urlencode({"op": "progress", "w": "abcdefgh12", "s": "10"}).encode())
    assert wr.state()["videos"][0]["stats"]["watched_pct"] == 75                   # the most they saw: 30 of 40 s
    r = wr.public_post(tok, urlencode({"op": "comment", "name": "Sam", "text": "Nice <b>bit</b>", "at": "12.5"}).encode())
    assert r[1] == 303 and r[3]["Location"].endswith("#comments")
    wr.public_post(tok, urlencode({"op": "comment", "name": "Bot", "text": "spam", "website": "x"}).encode())
    r = page(wr.public_post(tok, urlencode({"op": "comment", "name": "", "text": "hi"}).encode()))
    assert "Write your name" in r[2]
    assert wr.public_post(tok, urlencode({"op": "react", "r": "🎉"}).encode())[1] == 303
    assert "Pick one" in page(wr.public_post(tok, urlencode({"op": "react", "r": "💩"}).encode()))[2]
    st = wr.state()["videos"][0]
    assert [c["name"] for c in st["comments"]] == ["Sam"] and st["comments"][0]["at"] == 12.5
    assert st["reactions"] == {"🎉": 1}
    body = page(wr.public_get(tok, {}))[2]
    assert "Nice &lt;b&gt;bit&lt;/b&gt;" in body and 'data-at="12.5"' in body and "🎉 1" in body
    wr.handle({"op": "update", "id": v["id"], "fields": {"comments_on": False}})
    assert "Comments are off" in page(wr.public_post(tok, urlencode({"op": "comment", "name": "A", "text": "b"}).encode()))[2]
    out, _ = wr.handle({"op": "delete_comment", "id": v["id"], "comment": st["comments"][0]["id"]})
    assert out["video"]["comments"] == []
    emb = page(wr.public_get(tok, {"embed": ["1"]}))
    assert "frame-ancestors *" in emb[3]["Content-Security-Policy"] and "<h1>" not in emb[2]


def test_private_replaced_and_deleted_links_show_nothing(wr):
    v = record(wr, b"x" * 100, duration=5)
    tok = v["token"]
    wr.handle({"op": "update", "id": v["id"], "fields": {"public": False}})
    assert page(wr.public_get(tok, {}))[1] == 404
    wr.handle({"op": "update", "id": v["id"], "fields": {"public": True}})
    new = wr.handle({"op": "new_link", "id": v["id"]})[0]["video"]["token"]
    assert new != tok and page(wr.public_get(tok, {}))[1] == 404 and page(wr.public_get(new, {}))[1] == 200
    assert page(wr.public_get("short", {}))[1] == 404
    wr.handle({"op": "delete", "id": v["id"]})
    assert page(wr.public_get(new, {}))[1] == 404 and not list(Path(wr._dir()).glob(v["id"] + ".*"))


def test_a_password_comes_first_and_gives_a_key(wr):
    v = record(wr, b"x" * 100, duration=5, password="open sesame")
    tok = v["token"]
    assert v["has_password"] and "password" not in v
    body = page(wr.public_get(tok, {}))[2]
    assert 'name="pw"' in body and "?file=1" not in body
    assert page(wr.public_get(tok, {"file": ["1"]}))[1] == 403
    assert page(wr.public_post(tok, urlencode({"op": "password", "pw": "nope"}).encode()))[1] == 403
    r = wr.public_post(tok, urlencode({"op": "password", "pw": "open sesame"}).encode())
    assert r[1] == 303
    k = re.search(r"k=([^&]+)", r[3]["Location"]).group(1).replace("%2E", ".")
    assert wr.public_get(tok, {"file": ["1"], "k": [k]})[0] == "file"
    assert "k=" in page(wr.public_get(tok, {"k": [k]}))[2]
    assert page(wr.public_get(tok, {"file": ["1"], "k": ["123456789.0123456789abcdef0123456789abcdef"]}))[1] == 403
    assert wr.public_post(tok, urlencode({"op": "react", "r": "👍"}).encode())[1] == 403   # no key, no reaction
    wr.handle({"op": "update", "id": v["id"], "fields": {"password": ""}})
    assert "?file=1" in page(wr.public_get(tok, {}))[2]
    assert wr.handle({"op": "update", "id": v["id"], "fields": {"password": "abc"}})[1] == 400


@needs_ffmpeg
def test_exports_apply_the_edits_and_the_watch_page_plays_them(wr, tmp_path):
    v = record(wr, sample(tmp_path, seconds=8))
    edits = {"trim": [1, 7], "cuts": [[3, 4]], "crop": [0, 0, 0.5, 0.5], "bg": {"colour": "green", "pad": 0.1},
             "zooms": [{"at": [1.5, 2.5], "z": 2, "x": 0.5, "y": 0.5}]}
    v = wr.handle({"op": "update", "id": v["id"], "fields": {"edits": edits, "downloads": True}})[0]["video"]
    body = page(wr.public_get(v["token"], {}))[2]
    assert "&quot;keep&quot;: [[1.0, 3.0], [4.0, 7.0]]" in body                    # trim and cuts apply while playing
    out, code = wr.handle({"op": "export", "id": v["id"], "format": "mp4"}, sync=True)
    assert code == 200 and out["video"]["jobs"]["export_mp4"] == "done", out
    assert out["video"]["exports"]["mp4"]["current"]
    info = wr.probe(wr.owner_file("mp4", v["id"])[0])
    assert 4.7 < info["duration"] < 5.4                                           # 6 s of trim less a 1 s cut
    assert (info["width"], info["height"]) == (192, 144) and info["audio"]       # half of 320x240, padded 10%
    r = wr.public_get(v["token"], {"file": ["1"]})
    assert r[0] == "file" and r[1].name.endswith("export.mp4")
    assert '"keep"' not in page(wr.public_get(v["token"], {}))[2] and "Download" in page(wr.public_get(v["token"], {}))[2]
    out, code = wr.handle({"op": "export", "id": v["id"], "format": "gif"}, sync=True)
    assert out["video"]["jobs"]["export_gif"] == "done" and wr.owner_file("gif", v["id"])[0].read_bytes()[:3] == b"GIF"
    v = wr.handle({"op": "update", "id": v["id"], "fields": {"edits": {"trim": [0, 5]}}})[0]["video"]
    assert not v["exports"]["mp4"]["current"]
    assert wr.public_get(v["token"], {"file": ["1"]})[1].name.endswith(".webm")  # a stale export isn't shown
    out, _ = wr.handle({"op": "forget_export", "id": v["id"], "format": "mp4"})
    assert "mp4" not in out["video"]["exports"] and wr.owner_file("mp4", v["id"]) is None


@needs_ffmpeg
def test_captions_and_the_ai_title_summary_and_chapters(wr, tmp_path):
    v = record(wr, sample(tmp_path, seconds=20))
    heard = []

    def stt(path):
        heard.append(path)
        return {"success": True, "transcript": f"part {len(heard)} " + "word " * 15}

    out, code = wr.handle({"op": "transcribe", "id": v["id"]}, stt=stt, sync=True)
    assert code == 200 and out["video"]["jobs"]["transcribe"] == "done", out
    cues = out["video"]["transcript"]
    assert len(heard) == 2 and cues[0]["start"] == 0 and cues[0]["text"].startswith("part 1")
    assert any(c["start"] >= 15 and c["text"].startswith("part 2") for c in cues)
    text = page(wr.public_get(v["token"], {"vtt": ["1"]}))[2]
    assert text.startswith("WEBVTT") and "00:00:00.000 -->" in text
    assert '<track kind="captions"' in page(wr.public_get(v["token"], {}))[2]
    assert wr.handle({"op": "ai", "id": v["id"]})[1] == 400                     # no model set up
    answer = 'Sure! {"title": "Test card tour", "summary": "A tour.", "chapters": [{"at": 0, "title": "Start"}, {"at": 15, "title": "Tone"}, {"at": 99, "title": "Beyond"}]}'
    out, code = wr.handle({"op": "ai", "id": v["id"]}, llm=lambda system, user: answer, sync=True)
    ai = out["video"]["ai"]
    assert ai["title"] == "Test card tour" and [c["at"] for c in ai["chapters"]] == [0, 15, 20]
    body = page(wr.public_get(v["token"], {}))[2]
    assert "A tour." in body and 'data-at="15.0"' in body
    out, _ = wr.handle({"op": "transcribe", "id": v["id"]}, stt=lambda p: {"success": False, "error": "No STT"}, sync=True)
    assert out["video"]["jobs"]["transcribe"] == "error: No STT"
    with pytest.raises(wr.RecorderError):
        wr.parse_ai("no json here", 10)


def test_folders_screenshots_and_the_space_limit(wr, monkeypatch):
    out, _ = wr.handle({"op": "folders", "folders": ["Demos", "Demos", "Bugs", ""]})
    assert out["folders"] == ["Demos", "Bugs"]
    png = b"\x89PNG\r\n\x1a\n" + b"x" * 50
    shot = record(wr, png, mime="image/png", pieces=1, folder="Bugs", title="Bug")
    assert shot["kind"] == "shot" and shot["folder"] == "Bugs" and shot["state"] == "ready"
    assert '<img src="?file=1"' in page(wr.public_get(shot["token"], {}))[2]
    out, _ = wr.handle({"op": "folders", "folders": ["Demos"]})
    assert out["videos"][0]["folder"] == ""
    assert wr.handle({"op": "export", "id": shot["id"], "format": "mp4"})[1] == 400
    monkeypatch.setenv("ASSIMILIS_RECORDER_TOTAL_MB", "1")
    vid = wr.handle({"op": "new", "mime": "video/webm"})[0]["video"]["id"]
    with pytest.raises(wr.RecorderError, match="space"):
        wr.put_chunk(vid, 0, b"z" * (1024 * 1024))
    good = "data:image/jpeg;base64," + __import__("base64").b64encode(b"\xff\xd8\xff" + b"j" * 20).decode()
    assert wr._poster_bytes(good) and not wr._poster_bytes("data:image/svg+xml;base64,PHN2Zz4=")


def test_the_route_auth_nginx_catalog_and_notice():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/recorder":' in routes and "world_recorder.public_get(" in routes
    assert "world_recorder.public_post(" in routes and 'if parsed.path == "/api/world/recorder/chunk":' in routes
    csrf = routes.index("        not _csrf_exempt_path(parsed.path)\n        and not _is_trusted_owner_quantgent_post(handler, parsed.path)\n        and not _check_csrf(handler)\n")
    assert routes.index('if parsed.path == "/api/world/recorder/chunk":') > csrf  # the upload is behind the CSRF gate
    auth = (ROOT / "api" / "auth.py").read_text(encoding="utf-8")
    assert "parsed.path.startswith('/api/public/watch/')" in auth
    assert "parsed.path.startswith('/api/world/recorder" not in auth                # the owner's files stay signed in
    for name in ("assimilis-nginx-site.conf", "nginx-site.conf"):
        conf = (ROOT / "deployment" / name).read_text(encoding="utf-8")
        assert "limit_req_zone $binary_remote_addr zone=assimilis_watch:10m rate=120r/m;" in conf
        loc = conf[conf.index("location ~ ^/v/"):]
        loc = loc[:loc.index("\n    }") + 6]
        assert "limit_req zone=assimilis_watch" in loc and 'proxy_set_header Cookie "";' in loc and "$is_args$args" in loc
        assert 'proxy_set_header X-Assimilis-Owner "";' in loc and "limit_except GET POST" in loc
        assert "proxy_buffering off;" in loc and "proxy_set_header Range $http_range;" in loc
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "cap")
    assert spec["native"] == "recorder" and spec["licence"].startswith("AGPL-3.0")
    notice = (ROOT.parent / "NOTICE.md").read_text(encoding="utf-8")
    assert "Cap (the idea of the World's recorder" in notice


def test_the_card():
    assert "PLUG_NATIVE.recorder = {" in JS and "const recBusy = new Set();" in JS
    card = JS[JS.index("  function recOptsHtml(obj) {"):JS.index("  async function recCall(obj, body, okMsg) {")]
    assert "escHtml(" in card and "location.origin + '/v/'" in JS
    put = JS[JS.index("  async function recPut(vid, seq, blob) {"):JS.index("  async function recUpload(")]
    assert "'X-Hermes-CSRF-Token'" in put and "credentials: 'include'" in put
    assert "rec.start(2000)" in JS and "getDisplayMedia" in JS and "requestPictureInPicture" in JS
    block = CSS[CSS.index("/* The recorder (Cap"):CSS.index("/* end of the recorder */")]
    assert "#" not in block and "animation" not in block and "transition" not in block
