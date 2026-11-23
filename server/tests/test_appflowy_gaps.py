"""Assimilis's answers for AppFlowy API calls its public backend lacks (deployment/assimilis-real-apps/appflowy).

What a user may do with a page comes from their own workspace role in AppFlowy's backend, asked with their own token:
nothing here grants more than AppFlowy would."""
import importlib.util
import json
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent.parent / "deployment" / "assimilis-real-apps" / "appflowy"
WS = "4d0e34b3-918e-4b77-b864-6770c0e872a4"
OTHER = "11111111-2222-3333-4444-555555555555"
PAGE = "b01f85a1-778d-42e7-8f7d-c4507a4da563"


class FakeCloud(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        token = self.headers.get("Authorization")
        if token not in ("Bearer owner", "Bearer member"):
            self.send_response(401); self.send_header("Content-Length", "0"); self.end_headers(); return
        role = "Owner" if token == "Bearer owner" else "Member"
        body = json.dumps({"code": 0, "data": {"workspaces": [{"workspace_id": WS, "role": role}],
                                                "user_profile": {"uid": 7, "uuid": "u-7", "name": "Shakir", "email": "s@x"}}}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)


@pytest.fixture
def gaps():
    cloud = ThreadingHTTPServer(("127.0.0.1", 0), FakeCloud)
    threading.Thread(target=cloud.serve_forever, daemon=True).start()
    spec = importlib.util.spec_from_file_location("appflowy_gaps", HERE / "appflowy_gaps.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.CLOUD = f"http://127.0.0.1:{cloud.server_address[1]}"
    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"

    def get(path, token=None):
        req = urllib.request.Request(base + path, headers={"Authorization": token} if token else {})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())
    yield get
    srv.shutdown(); cloud.shutdown()


def test_the_owner_may_do_everything_with_a_page(gaps):
    status, body = gaps(f"/api/workspace/{WS}/collab/{PAGE}/permission?collab_type=0", "Bearer owner")
    assert status == 200 and body["code"] == 0
    d = body["data"]
    assert d["object_id"] == PAGE and d["access_level"] == 50 and d["can_write"] and d["can_share"]


def test_a_member_writes_but_does_not_share(gaps):
    d = gaps(f"/api/workspace/{WS}/collab/{PAGE}/permission", "Bearer member")[1]["data"]
    assert d["access_level"] == 30 and d["can_write"] and d["can_comment"] and not d["can_share"]


def test_no_more_than_appflowy_would_grant(gaps):
    assert gaps(f"/api/workspace/{OTHER}/collab/{PAGE}/permission", "Bearer owner")[0] == 403   # not their workspace
    assert gaps(f"/api/workspace/{WS}/collab/{PAGE}/permission", "Bearer someone-else")[0] == 401
    assert gaps(f"/api/workspace/{WS}/collab/{PAGE}/permission")[0] == 401                       # no token
    assert gaps(f"/api/workspace/{WS}/collab/{PAGE}/anything", "Bearer owner")[0] == 404


def test_nginx_sends_only_these_calls_to_assimilis():
    conf = (HERE / "nginx-appflowy-8447.conf").read_text(encoding="utf-8")
    assert 'workspace-profile|document/[0-9a-fA-F-]{36}/inline-comment(/reaction)?)$"' in conf
    assert "proxy_pass http://127.0.0.1:7493;" in conf
    assert "/api/workspace/$2/folder?root_view_id=$3 break;" in conf          # the page tree's new path
    assert "auth_request /_assimilis_owner_check;" in conf
    assert "location /minio-api/ {" in conf and "proxy_pass http://127.0.0.1:7491;" in conf


def test_profile_comments_and_reactions(gaps):
    d = gaps(f"/api/workspace/{WS}/workspace-profile", "Bearer owner")[1]["data"]
    assert d["name"] == "Shakir" and d["email"] == "s@x" and d["uid"] == 7 and d["role"] == 1
    assert gaps(f"/api/workspace/{WS}/document/{PAGE}/inline-comment", "Bearer owner")[1]["data"] == {
        "comments": [], "has_more": False, "next_offset": None}
    assert gaps(f"/api/workspace/{WS}/document/{PAGE}/inline-comment/reaction", "Bearer owner")[1]["data"] == {"reactions": []}
    assert gaps(f"/api/workspace/{OTHER}/workspace-profile", "Bearer owner")[0] == 403


def test_writes_are_not_answered_here():
    spec = importlib.util.spec_from_file_location("appflowy_gaps2", HERE / "appflowy_gaps.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    req = urllib.request.Request(f"http://127.0.0.1:{srv.server_address[1]}/api/workspace/{WS}/document/{PAGE}/inline-comment",
                                 data=b"{}", method="POST")
    with pytest.raises(urllib.error.HTTPError) as e:
        urllib.request.urlopen(req)
    assert e.value.code == 405
    srv.shutdown()


def test_appflowy_ai_and_chat_route_through_assimilis(tmp_path):
    provider_calls = []

    class FakeProvider(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            assert self.headers.get("Authorization") == "Bearer asim_testkey"
            body = json.dumps({"object": "list", "data": [
                {"id": "@antigravity:claude-sonnet-4-6", "owned_by": "Google Antigravity (OAuth)",
                 "assimilis_type": "text", "assimilis_label": "Claude Sonnet 4.6",
                 "assimilis_provider": "Google Antigravity (OAuth)"},
            ]}).encode()
            self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            req_body = json.loads(self.rfile.read(n) or b"{}")
            provider_calls.append(req_body)
            reply = f"Assimilis answered with {req_body['model']}: {req_body['messages'][-1]['content']}"
            body = json.dumps({"choices": [{"message": {"role": "assistant", "content": reply}}]}).encode()
            self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    cloud = ThreadingHTTPServer(("127.0.0.1", 0), FakeCloud)
    prov = ThreadingHTTPServer(("127.0.0.1", 0), FakeProvider)
    threading.Thread(target=cloud.serve_forever, daemon=True).start()
    threading.Thread(target=prov.serve_forever, daemon=True).start()

    spec = importlib.util.spec_from_file_location("appflowy_gaps_ai", HERE / "appflowy_gaps.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.CLOUD = f"http://127.0.0.1:{cloud.server_address[1]}"
    mod.ASSIMILIS_PROVIDER_URL = f"http://127.0.0.1:{prov.server_address[1]}"
    mod.ASSIMILIS_PROVIDER_KEY = "asim_testkey"
    mod.STATE_DIR = tmp_path
    (tmp_path / "jwt-secret").write_text("super-secret-jwt-key-1234567890", encoding="utf-8")
    (tmp_path / "owner-email").write_text("owner@elevedenbot.tech\n", encoding="utf-8")

    srv = ThreadingHTTPServer(("127.0.0.1", 0), mod.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        # 1. Model list exposes Assimilis models
        r1 = urllib.request.urlopen(urllib.request.Request(
            f"{base}/api/ai/{WS}/model/list", headers={"Authorization": "Bearer owner"}))
        models = json.loads(r1.read())["data"]["models"]
        assert any(m["name"] == "@antigravity:claude-sonnet-4-6" for m in models)

        # 2. Writer completion stream uses AppFlowy's {"text": ...} chunk format
        r2 = urllib.request.urlopen(urllib.request.Request(
            f"{base}/api/ai/{WS}/v2/complete/stream",
            data=json.dumps({"text": "Summarize Q4 plan", "completion_type": "improve_writing"}).encode(),
            headers={"Authorization": "Bearer owner", "Content-Type": "application/json",
                     "ai-model": "@antigravity:claude-sonnet-4-6"},
            method="POST",
        ))
        chunk = json.loads(r2.read())
        assert "Assimilis answered with @antigravity:claude-sonnet-4-6" in chunk["text"]

        # 3. Chat settings + question + answer stream
        urllib.request.urlopen(urllib.request.Request(
            f"{base}/api/chat/{WS}/chat-1/settings",
            data=json.dumps({"model": "@antigravity:claude-sonnet-4-6"}).encode(),
            headers={"Authorization": "Bearer owner", "Content-Type": "application/json"},
            method="POST",
        ))
        r3 = urllib.request.urlopen(urllib.request.Request(
            f"{base}/api/chat/{WS}/chat-1/answer/stream",
            data=json.dumps({"message": "What is on my roadmap?"}).encode(),
            headers={"Authorization": "Bearer owner", "Content-Type": "application/json"},
            method="POST",
        ))
        chat_chunk = json.loads(r3.read())
        assert "What is on my roadmap?" in chat_chunk["text"]

        # 4. Single sign-on mints a valid HS256 JWT when GoTrue isn't running locally
        r4 = urllib.request.urlopen(urllib.request.Request(f"{base}/api/assimilis/sso"))
        sso = json.loads(r4.read())
        assert sso["access_token"].count(".") == 2
        assert sso["user"]["email"] == "owner@elevedenbot.tech"

        # 5. Nginx routes AI, Chat, and SSO to appflowy_gaps.py
        conf = (HERE / "nginx-appflowy-8447.conf").read_text(encoding="utf-8")
        assert 'location ~ "^/api/(ai|chat)/"' in conf
        assert "location = /api/assimilis/sso" in conf
    finally:
        srv.shutdown(); cloud.shutdown(); prov.shutdown()


def test_appflowy_pages_sync_into_vault_as_markdown(monkeypatch, tmp_path):
    from api import appflowy_vault_sync, world_vault

    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))

    class FakeAppFlowyCloud(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path == "/api/user/workspace":
                data = {"workspaces": [{"workspace_id": WS, "workspace_name": "Shakir HQ", "role": "Owner"}]}
            elif self.path.startswith(f"/api/workspace/{WS}/folder"):
                data = {
                    "view_id": "root-1", "name": "Workspace", "is_root": True,
                    "children": [
                        {"view_id": PAGE, "name": "Project Roadmap", "layout": 0, "children": []},
                    ],
                }
            elif self.path.startswith(f"/api/workspace/{WS}/collab/{PAGE}"):
                data = {
                    "document": {
                        "page_id": "p1",
                        "blocks": {
                            "p1": {"type": "page", "children": "c1"},
                            "b1": {"type": "heading", "data": {"level": 2, "delta": [{"insert": "Milestones"}]}},
                            "b2": {"type": "todo_list", "data": {"checked": True, "delta": [{"insert": "Ship AppFlowy"}]}},
                            "b3": {"type": "paragraph", "data": {"delta": [{"insert": "Synced to Assimilis vault."}]}},
                        },
                        "meta": {"children_map": {"c1": ["b1", "b2", "b3"]}},
                    }
                }
            else:
                self.send_response(404); self.end_headers(); return
            body = json.dumps({"code": 0, "data": data}).encode()
            self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    cloud = ThreadingHTTPServer(("127.0.0.1", 0), FakeAppFlowyCloud)
    threading.Thread(target=cloud.serve_forever, daemon=True).start()
    monkeypatch.setattr(appflowy_vault_sync, "CLOUD", f"http://127.0.0.1:{cloud.server_address[1]}")
    try:
        res1, st1 = world_vault.handle({"op": "sync_appflowy", "token": "owner-tok"})
        assert st1 == 200 and res1["ok"] is True
        assert res1["synced"] == ["AppFlowy/Shakir HQ/Project Roadmap.md"]

        note = world_vault.read("AppFlowy/Shakir HQ/Project Roadmap.md")
        assert "source: appflowy" in note["content"]
        assert "## Milestones" in note["content"]
        assert "- [x] Ship AppFlowy" in note["content"]
        assert "Synced to Assimilis vault." in note["content"]

        # Second sync with identical content skips rewriting unchanged pages
        res2, st2 = world_vault.handle({"op": "sync_appflowy", "token": "owner-tok"})
        assert st2 == 200 and res2["synced"] == []
        assert res2["unchanged"] == ["AppFlowy/Shakir HQ/Project Roadmap.md"]
    finally:
        cloud.shutdown()
