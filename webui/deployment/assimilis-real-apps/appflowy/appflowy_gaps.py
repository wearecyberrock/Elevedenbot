#!/usr/bin/env python3
"""Assimilis's answers for the AppFlowy API calls its public backend doesn't have.

AppFlowy's own GUI (components/appflowy-web, 2026-11) is two months newer than the public AppFlowy-Cloud backend
(components/appflowy-cloud, 2026-09). Most of what the GUI asks, the backend answers; nginx sends the few calls it
can't answer here (owner, 2026-11-21: "keep their backend, but fit Assimilis's backend where it can").

Every answer is worked out from AppFlowy's own backend, with the caller's own sign-in token, so nothing here grants
more than AppFlowy itself would:

  GET /api/workspace/{ws}/collab/{object}/permission   what this user may do with a page, from their workspace role
  GET /api/workspace/{ws}/spaces/{space}/permission    the same for a space

Standard library only. Listens on loopback; nginx puts the owner gate in front.
    ASSIMILIS_APPFLOWY_CLOUD=http://127.0.0.1:7492 ASSIMILIS_APPFLOWY_GAPS_PORT=7493 python3 appflowy_gaps.py
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CLOUD = os.environ.get("ASSIMILIS_APPFLOWY_CLOUD", "http://127.0.0.1:7492").rstrip("/")
PORT = int(os.environ.get("ASSIMILIS_APPFLOWY_GAPS_PORT", "7493"))
HOST = os.environ.get("ASSIMILIS_APPFLOWY_GAPS_HOST", "127.0.0.1")
UUID = r"[0-9a-fA-F-]{36}"
ROUTES = [
    (re.compile(rf"^/api/workspace/({UUID})/collab/({UUID})/permission$"), "object"),
    (re.compile(rf"^/api/workspace/({UUID})/spaces/({UUID})/permission$"), "space"),
]
# AppFlowy's access levels (components/appflowy-web/src/application/types.ts, AccessLevel).
LEVELS = {"Owner": 50, "Member": 30, "Guest": 10}
_CACHE: dict[str, tuple[float, dict]] = {}
_LOCK = threading.Lock()
CACHE_SECONDS = 20


def roles_for(token: str) -> dict:
    """{workspace_id: role} for the signed-in user, from AppFlowy's own backend (cached briefly per token)."""
    now = time.time()
    with _LOCK:
        hit = _CACHE.get(token)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    req = urllib.request.Request(CLOUD + "/api/user/workspace", headers={"Authorization": token})
    with urllib.request.urlopen(req, timeout=10) as r:
        data = json.loads(r.read() or b"{}")
    roles = {str(w.get("workspace_id")): str(w.get("role") or "") for w in ((data.get("data") or {}).get("workspaces") or [])}
    with _LOCK:
        if len(_CACHE) > 500:
            _CACHE.clear()
        _CACHE[token] = (now, roles)
    return roles


def permission(role: str, object_id: str, collab_type) -> dict:
    level = LEVELS.get(role)
    return {
        "object_id": object_id,
        "collab_type": collab_type,
        "governing_view_id": object_id,
        "access_level": level,
        "can_read": level is not None,
        "can_write": (level or 0) >= 30,
        "can_comment": (level or 0) >= 20,
        "can_share": (level or 0) >= 50,
    }


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "AssimilisAppFlowyGaps/1"

    def log_message(self, *args):
        pass

    def _reply(self, status: int, data=None, message: str = "", code: int = 0):
        body = json.dumps({"code": code, "data": data, "message": message}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        for rx, kind in ROUTES:
            m = rx.match(path)
            if m:
                break
        else:
            return self._reply(404, None, "Not found", 404)
        token = self.headers.get("Authorization") or ""
        if not token.lower().startswith("bearer "):
            return self._reply(401, None, "Sign in first", 1001)
        try:
            roles = roles_for(token)
        except urllib.error.HTTPError as e:
            return self._reply(401 if e.code in (401, 403) else 502, None, "AppFlowy could not confirm who you are", 1001)
        except (urllib.error.URLError, OSError, ValueError):
            return self._reply(502, None, "AppFlowy's backend is not answering", 1001)
        ws, obj = m.group(1), m.group(2)
        role = roles.get(ws) or roles.get(ws.lower())
        if not role:
            return self._reply(403, None, "You are not in this workspace", 1012)
        params = dict(p.split("=", 1) for p in query.split("&") if "=" in p)
        try:
            ctype = int(params.get("collab_type", "0"))
        except ValueError:
            ctype = 0
        data = permission(role, obj, ctype)
        if kind == "space":
            data = {"space_id": obj, **data}
        return self._reply(200, data)


def main():
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()


if __name__ == "__main__":
    main()
