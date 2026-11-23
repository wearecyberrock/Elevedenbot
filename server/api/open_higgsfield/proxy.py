"""Open Higgsfield's own app, served by the World's server at /higgsfield (the desktop app, and any single machine).

On the VPS nginx puts the app behind the owner gate and sets its key (webui/deployment/assimilis-open-higgsfield/).
On a computer that runs Assimilis by itself there is no nginx, so the World's server does the same two jobs: it
passes /higgsfield to the app on loopback, and it gives the app its one cookie, this server's own platform key.

It is on only when ASSIMILIS_OPEN_HIGGSFIELD_PROXY=1 (the desktop app sets it when its runtime carries the app).
Requests reach it only through the World's own sign-in, like every other World page.
"""
from __future__ import annotations

import http.client
import json
import os
from urllib.parse import quote

MAX_BODY = 8 * 1024 * 1024
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding",
       "upgrade"}
# The app never sees the World's sign-in, and can't set cookies on the World's address.
DROP_IN = HOP | {"cookie", "authorization", "accept-encoding", "content-length", "host"}
DROP_OUT = HOP | {"set-cookie", "content-length", "x-frame-options"}


def enabled() -> bool:
    return os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_PROXY") == "1"


def is_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == "/higgsfield" or p.startswith("/higgsfield/")


def _port() -> int:
    try:
        return int(os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_PORT", "7466"))
    except ValueError:
        return 7466


def _cookie() -> str:
    from api.open_higgsfield import platform
    return "api_key=" + quote(json.dumps({"apiKey": platform.key()}, separators=(",", ":")), safe="")


def _reply(handler, status: int, headers, body: bytes) -> bool:
    handler.send_response(status)
    for k, v in headers:
        handler.send_header(k, v)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("X-Frame-Options", "SAMEORIGIN")          # the World's own card may frame it; nothing else
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(body)
    return True


def handle(handler, method: str) -> bool:
    """Pass one request to the app and send its answer back."""
    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        handler.close_connection = True
        return _reply(handler, 413, [("Content-Type", "text/plain; charset=utf-8")], b"Too large")
    body = handler.rfile.read(n) if n > 0 else None
    headers = {k: v for k, v in handler.headers.items() if k.lower() not in DROP_IN}
    headers["Host"] = handler.headers.get("Host") or "127.0.0.1"      # the app checks a form's origin against it
    headers["Cookie"] = _cookie()
    conn = http.client.HTTPConnection("127.0.0.1", _port(), timeout=120)
    try:
        conn.request(method, handler.path, body=body, headers=headers)
        res = conn.getresponse()
        data = res.read()
        out = [(k, v) for k, v in res.getheaders() if k.lower() not in DROP_OUT]
        return _reply(handler, res.status, out, data)
    except (OSError, http.client.HTTPException):
        return _reply(handler, 502, [("Content-Type", "text/plain; charset=utf-8")],
                      b"Open Higgsfield's app isn't answering on this computer yet. Try again in a few seconds.")
    finally:
        conn.close()
