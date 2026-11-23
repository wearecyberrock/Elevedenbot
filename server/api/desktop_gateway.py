"""Assimilis V2 desktop gateway: on a desktop there is no nginx, so the engine does nginx's two jobs itself.

1. Serves the account pages, HES and Wha Gwan (``server/deployment/``) at the same addresses the VPS nginx site uses
   (``deployment/assimilis-nginx-site.conf``): /assimilis-login, /assimilis-account, /hes, /wahgwan and their files.
2. Forwards ``/assimilis-api/...`` to the accounts service (``controlplane/deployment_app.py``, default
   http://127.0.0.1:8793), which owns the one Assimilis login, HES and the Wha Gwan hub.

On only when ``ASSIMILIS_GATEWAY=1`` (start.sh and the desktop app set it). On the VPS nginx does this and the
gateway stays off, so nothing changes there.
"""
from __future__ import annotations

import http.client
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse

DEPLOY = Path(__file__).resolve().parents[1] / "deployment"
ACCOUNTS_URL = os.environ.get("ASSIMILIS_ACCOUNTS_URL", "http://127.0.0.1:8793")
API_PREFIX = "/assimilis-api/"
MAX_BODY = 65536

# Same addresses as the VPS nginx site (deployment/assimilis-nginx-site.conf).
PAGES = {
    "/assimilis-login": "login.html", "/assimilis-login.css": "login.css", "/assimilis-login.js": "login.js",
    "/assimilis-account": "account.html", "/assimilis-account.css": "account.css", "/assimilis-account.js": "account.js",
    "/assimilis-app": "app.html", "/assimilis-app.css": "app.css", "/assimilis-app.js": "app.js",
    "/assimilis-assimilated.js": "assimilated/assimilated.js", "/assimilis-assimilated.css": "assimilated/assimilated.css",
    "/assimilis-privacy": "privacy.html",
    "/wahgwan": "wahgwan.html", "/wahgwan.css": "wahgwan.css", "/wahgwan.js": "wahgwan.js",
    "/hes": "hes.html", "/hes.css": "hes.css", "/hes.js": "hes.js", "/hes-sw.js": "hes-sw.js",
    "/hes.webmanifest": "hes.webmanifest", "/hes-192.png": "hes-192.png", "/hes-512.png": "hes-512.png",
    "/hes-icon.svg": "hes-icon.svg",
}
# The account pages' own strict policy from the nginx site (no inline script, nothing from elsewhere). frame-ancestors
# is 'self' here (nginx has 'none') so the Core can open HES and Wha Gwan as a hologram panel.
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; "
       "frame-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'")


STATIC = Path(__file__).resolve().parents[1] / "static"
BRAND_RE = __import__("re").compile(r"^/assimilis-brand/([a-z0-9-]+\.(?:svg|png|js))$")
STATIC_PAGES = {"/assimilis-shared-models.js": "assimilis-shared-models.js"}


def rewrite(parsed):
    """On the VPS the engine lives under /assimilis/ (nginx strips it). On a desktop it is at /, so strip it here."""
    if enabled() and (parsed.path == "/assimilis" or parsed.path.startswith("/assimilis/")):
        return parsed._replace(path=parsed.path[len("/assimilis"):] or "/")
    return parsed


def enabled() -> bool:
    return os.environ.get("ASSIMILIS_GATEWAY") == "1"


def is_gateway_path(path: str) -> bool:
    return enabled() and (path in PAGES or path.rstrip("/") in PAGES or path.startswith(API_PREFIX))


def serve_page(handler, path: str) -> bool:
    name = PAGES.get(path) or PAGES.get(path.rstrip("/"))
    base = DEPLOY
    brand = BRAND_RE.match(path)
    if brand:
        name, base = "brand/" + brand.group(1), STATIC
    elif path in STATIC_PAGES:
        name, base = STATIC_PAGES[path], STATIC
    if not name:
        return False
    full = (base / name).resolve()
    if base.resolve() not in full.parents or not full.is_file():
        handler.send_response(404)
        handler.end_headers()
        return True
    data = full.read_bytes()
    ctype = "text/html; charset=utf-8" if full.suffix == ".html" else (
        "application/manifest+json" if full.suffix == ".webmanifest" else (mimetypes.guess_type(full.name)[0] or "application/octet-stream"))
    handler.send_response(200)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    if full.suffix == ".html":
        handler.send_header("Content-Security-Policy", CSP)
        handler.send_header("Referrer-Policy", "no-referrer")
    handler.end_headers()
    handler.wfile.write(data)
    return True


def forward(handler, method: str, path_and_query: str) -> bool:
    """Forward one request under /assimilis-api/ to the accounts service, the way nginx does."""
    target = urlparse(ACCOUNTS_URL)
    sub = "/" + path_and_query[len(API_PREFIX):]
    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        handler.send_response(413)
        handler.end_headers()
        return True
    body = handler.rfile.read(n) if n > 0 else None
    headers = {"Host": handler.headers.get("Host", "127.0.0.1"), "X-Real-IP": handler.client_address[0]}
    for name in ("Content-Type", "Cookie", "Origin", "Referer", "Accept", "User-Agent", "X-Requested-With"):
        if handler.headers.get(name):
            headers[name] = handler.headers[name]
    try:
        conn = http.client.HTTPConnection(target.hostname, target.port or 80, timeout=15)
        conn.request(method, sub, body=body, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
    except OSError:
        data = b'{"error":"accounts_service_unavailable"}'
        handler.send_response(502)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
        return True
    handler.send_response(resp.status)
    for name, value in resp.getheaders():
        if name.lower() in ("content-type", "set-cookie", "location", "cache-control"):
            handler.send_header(name, value)
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
    return True


def handle(handler, method: str, parsed) -> bool:
    """True when the gateway answered this request."""
    if not enabled():
        return False
    if parsed.path.startswith(API_PREFIX):
        return forward(handler, method, parsed.path + (("?" + parsed.query) if parsed.query else ""))
    if method == "GET":
        return serve_page(handler, parsed.path)
    return False
