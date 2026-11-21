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
        body = json.dumps({"code": 0, "data": {"workspaces": [{"workspace_id": WS, "role": role}]}}).encode()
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
    assert 'location ~ "^/api/workspace/[0-9a-fA-F-]{36}/(collab|spaces)/[0-9a-fA-F-]{36}/permission$"' in conf
    assert "proxy_pass http://127.0.0.1:7493;" in conf
    assert "/api/workspace/$2/folder?root_view_id=$3 break;" in conf          # the page tree's new path
    assert "auth_request /_assimilis_owner_check;" in conf
    assert "location /minio-api/ {" in conf and "proxy_pass http://127.0.0.1:7491;" in conf
