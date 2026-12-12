"""Assimilis T3 Code Proxy — full T3 Code workspace at /t3code/ behind Assimilis's one login.

Works identically on VPS (socket-activated ``assimilis-t3code.socket`` on 127.0.0.1:7460)
and Desktop (auto-spawns ``t3 serve --mode desktop`` on loopback when ``t3`` is installed).

Zero second login: Assimilis owns authentication and CSRF. On the loopback hop, this module
mints a server-side T3 Code bearer token via ``t3 auth session issue`` and attaches it to
upstream HTTP and WebSocket requests so the user lands directly inside T3 Code without a
separate pairing screen. The bearer token never leaves the server.
"""
from __future__ import annotations

import atexit
import html as _html
import http.client
import json
import logging
import os
import re
import select
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

T3CODE_PREFIX = "/t3code"
HOST = os.getenv("ASSIMILIS_T3CODE_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_T3CODE_PORT", "7460"))
TIMEOUT = 120
EVENT_SECONDS = 30 * 60
MAX_BODY = 16 * 1024 * 1024
MAX_RESPONSE = 32 * 1024 * 1024

_HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "trailers", "transfer-encoding", "upgrade",
})
_DROP_IN = _HOP_HEADERS | {
    "host", "cookie", "authorization", "accept-encoding", "content-length",
    "x-hermes-csrf-token", "origin", "referer",
}
_DROP_OUT = _HOP_HEADERS | {
    "set-cookie", "content-length", "content-encoding",
    "content-security-policy", "content-security-policy-report-only",
    "x-frame-options",
}

_HTML_ASSET_RE = re.compile(
    r'((?:src|href|action)=["\'])(/(?!t3code(?:/|$)|assimilis/t3code(?:/|$)|/))',
    re.IGNORECASE,
)
_MANIFEST_LINK_RE = re.compile(r'(<link\b[^>]*rel=["\']manifest["\'][^>]*?)(\s*/?>)', re.IGNORECASE)
_CSS_ASSET_RE = re.compile(r'(url\(\s*["\']?)(/assets/)', re.IGNORECASE)
_JS_ASSET_RE = re.compile(r'(["\'`])(/assets/)')
_JS_REL_ASSET_RE = re.compile(
    r'(["\'`])(assets/[A-Za-z0-9._/@-]+\.(?:js|mjs|css|wasm|svg|png|jpg|jpeg|webp|woff2?|ttf|json))'
)
_JS_ROUTER_RE = re.compile(r'(\{\s*routeTree\s*:\s*[A-Za-z0-9_$]+\s*,)')

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None
_UP_UNTIL = 0.0
_TOKEN_LOCK = threading.Lock()
_CACHED_TOKEN = ""
_CACHED_TOKEN_AT = 0.0
_TOKEN_TTL_REFRESH = 12 * 3600.0


def is_web_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == T3CODE_PREFIX or p.startswith(T3CODE_PREFIX + "/")


def _base_dir() -> Path:
    custom = os.environ.get("ASSIMILIS_T3CODE_HOME", "").strip() or os.environ.get("T3CODE_HOME", "").strip()
    if custom:
        return Path(custom)
    vps_dir = Path("/var/lib/assimilis-t3code")
    if vps_dir.is_dir() or os.access(vps_dir.parent, os.W_OK):
        return vps_dir
    return Path.home() / ".local" / "state" / "assimilis-t3code"


def _t3_entry() -> str:
    explicit = os.environ.get("ASSIMILIS_T3CODE_ENTRY", "").strip()
    if explicit and Path(explicit).is_file():
        return explicit
    repo_root = Path(__file__).resolve().parents[2]
    bundled = repo_root / "components" / "t3code" / "apps" / "server" / "dist" / "bin.mjs"
    if bundled.is_file():
        return str(bundled)
    return ""


def _t3_bin() -> str:
    return os.environ.get("ASSIMILIS_T3CODE_BIN", "").strip() or shutil.which("t3") or ""


def _t3_command() -> list[str]:
    entry = _t3_entry()
    if entry:
        node = os.environ.get("ASSIMILIS_NODE_BIN", "").strip() or shutil.which("node") or ""
        if node:
            return [node, entry]
    bin_path = _t3_bin()
    if bin_path and Path(bin_path).is_file():
        return [bin_path]
    return []


def _t3_env(base_dir: Path) -> dict[str, str]:
    env = dict(os.environ)
    env["T3CODE_HOME"] = str(base_dir)
    if os.environ.get("ASSIMILIS_NODE_IS_ELECTRON", "").strip() == "1":
        env["ELECTRON_RUN_AS_NODE"] = "1"
        env.pop("NODE_OPTIONS", None)
    return env


def _tcp_listening(host: str = HOST, port: int = PORT, timeout: float = 0.25) -> bool:
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except OSError:
        return False


def _stop_spawned() -> None:
    global _SPAWNED_PROC
    proc = _SPAWNED_PROC
    _SPAWNED_PROC = None
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


atexit.register(_stop_spawned)


def ensure_local_server() -> tuple[bool, str]:
    """Ensure T3 Code is listening on loopback (socket-activated on VPS or auto-spawned on Desktop)."""
    global _SPAWNED_PROC, _UP_UNTIL
    now = time.monotonic()
    if now < _UP_UNTIL:
        return True, "running"
    if _tcp_listening(HOST, PORT):
        _UP_UNTIL = now + 15.0
        return True, "running"
    if os.environ.get("ASSIMILIS_T3CODE_NO_AUTOSPAWN") == "1":
        return False, "T3 Code is not running on this machine yet."
    base_cmd = _t3_command()
    if not base_cmd:
        return False, "T3 Code is not built or installed yet."
    with _SPAWN_LOCK:
        if _tcp_listening(HOST, PORT):
            return True, "running"
        if _SPAWNED_PROC is None or _SPAWNED_PROC.poll() is not None:
            bdir = _base_dir()
            bdir.mkdir(parents=True, exist_ok=True)
            cwd = os.environ.get("ASSIMILIS_T3CODE_CWD", "").strip() or str(Path(__file__).resolve().parents[2])
            env = _t3_env(bdir)
            popen_kwargs: dict[str, Any] = {
                "cwd": cwd,
                "env": env,
                "stdout": subprocess.DEVNULL,
                "stderr": subprocess.DEVNULL,
            }
            if os.name == "nt":
                popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            else:
                popen_kwargs["start_new_session"] = True
            try:
                _SPAWNED_PROC = subprocess.Popen(
                    [*base_cmd, "serve", "--mode", "desktop", "--host", HOST, "--port", str(PORT),
                     "--base-dir", str(bdir), cwd],
                    **popen_kwargs,
                )
            except OSError as exc:
                return False, f"Could not launch T3 Code: {exc}"
    deadline = time.monotonic() + 15.0
    while time.monotonic() < deadline:
        if _tcp_listening(HOST, PORT):
            return True, "started"
        time.sleep(0.25)
    return False, "T3 Code did not answer on loopback within 15 seconds."


def _bearer_token(force_refresh: bool = False) -> str:
    """Mint and cache a loopback-only T3 Code owner bearer token so Assimilis's login covers T3 Code."""
    global _CACHED_TOKEN, _CACHED_TOKEN_AT
    now = time.monotonic()
    with _TOKEN_LOCK:
        if not force_refresh and _CACHED_TOKEN and (now - _CACHED_TOKEN_AT) < _TOKEN_TTL_REFRESH:
            return _CACHED_TOKEN
        base_cmd = _t3_command()
        if not base_cmd:
            return _CACHED_TOKEN
        bdir = _base_dir()
        bdir.mkdir(parents=True, exist_ok=True)
        try:
            res = subprocess.run(
                [*base_cmd, "auth", "session", "issue", "--base-dir", str(bdir),
                 "--ttl", "30d", "--label", "assimilis-proxy", "--token-only"],
                capture_output=True, text=True, timeout=10, check=False, env=_t3_env(bdir),
            )
            tok = (res.stdout or "").strip().splitlines()[-1].strip() if (res.stdout or "").strip() else ""
            if res.returncode == 0 and len(tok) >= 24:
                _CACHED_TOKEN = tok
                _CACHED_TOKEN_AT = now
        except Exception as exc:
            logger.debug("Could not mint T3 Code session token: %s", exc)
        return _CACHED_TOKEN


def status() -> dict[str, Any]:
    up = _tcp_listening(HOST, PORT, timeout=0.2)
    return {
        "ok": True,
        "installed": bool(_t3_command()),
        "up": up,
        "host": HOST,
        "port": PORT,
        "url": T3CODE_PREFIX + "/",
    }


def _csrf_token_for_handler(handler) -> str:
    try:
        from api.auth import csrf_token_for_session, is_auth_enabled, parse_cookie, verify_session
        if not is_auth_enabled():
            return ""
        cookie_val = parse_cookie(handler) or getattr(handler, "_trusted_auth_session_cookie_value", None)
        if cookie_val and verify_session(cookie_val):
            return csrf_token_for_session(cookie_val) or ""
    except Exception:
        pass
    return ""


def _rewrite_css(raw: bytes) -> bytes:
    text = raw.decode("utf-8", errors="replace")
    return _CSS_ASSET_RE.sub(rf"\1{T3CODE_PREFIX}\2", text).encode("utf-8")


def _rewrite_js(raw: bytes) -> bytes:
    has_assets = b"assets/" in raw
    has_router = b"routeTree:" in raw
    if not has_assets and not has_router:
        return raw
    text = raw.decode("utf-8", errors="replace")
    if has_assets:
        text = _JS_ASSET_RE.sub(rf"\1{T3CODE_PREFIX}\2", text)
        rel_prefix = T3CODE_PREFIX.lstrip("/") + "/"
        text = _JS_REL_ASSET_RE.sub(rf"\1{rel_prefix}\2", text)
    if has_router:
        base_expr = (
            f'(typeof location!=="undefined"&&location.pathname.startsWith("/assimilis{T3CODE_PREFIX}")'
            f'?"/assimilis{T3CODE_PREFIX}":"{T3CODE_PREFIX}")'
        )
        text = _JS_ROUTER_RE.sub(rf'\1basepath:{base_expr},', text)
    return text.encode("utf-8")


def _rewrite_manifest(raw: bytes) -> bytes:
    try:
        doc = json.loads(raw.decode("utf-8"))
    except Exception:
        return raw
    if not isinstance(doc, dict):
        return raw
    for key in ("id", "start_url", "scope"):
        val = doc.get(key)
        if isinstance(val, str) and val.startswith("/") and not val.startswith(T3CODE_PREFIX + "/"):
            doc[key] = T3CODE_PREFIX + (val if val != "/" else "/")
    icons = doc.get("icons")
    if isinstance(icons, list):
        for ic in icons:
            if isinstance(ic, dict) and isinstance(ic.get("src"), str):
                src = ic["src"]
                if src.startswith("/") and not src.startswith(T3CODE_PREFIX + "/"):
                    ic["src"] = T3CODE_PREFIX + src
    return json.dumps(doc).encode("utf-8")


def _rewrite_html(raw: bytes, csrf_token: str) -> bytes:
    """Rewrite T3 Code HTML so assets, API calls, WebSockets, Workers, and history routes stay under /t3code/."""
    text = raw.decode("utf-8", errors="replace")
    text = _HTML_ASSET_RE.sub(rf"\1{T3CODE_PREFIX}\2", text)
    text = _MANIFEST_LINK_RE.sub(
        lambda m: m.group(0) if "crossorigin" in m.group(1).lower() else f'{m.group(1)} crossorigin="use-credentials"{m.group(2)}',
        text,
    )
    shim = (
        '<script id="assimilis-t3code-bridge">(function(){'
        f'var P={json.dumps(T3CODE_PREFIX)},PA="/assimilis"+P,T={json.dumps(csrf_token)};'
        'function px(u){'
        'if(typeof u!=="string")return u;'
        'if(u.startsWith(P+"/")||u===P)return u;'
        'if(u.startsWith(PA+"/")||u===PA)return u.slice(10);'
        'if(u.startsWith("/")&&!u.startsWith("//"))return P+u;'
        'try{var x=new URL(u,location.href);if(x.origin===location.origin){'
        'if(x.pathname.startsWith(PA+"/")||x.pathname===PA)return x.origin+x.pathname.slice(10)+x.search+x.hash;'
        'if(!x.pathname.startsWith(P+"/")&&x.pathname!==P)return x.origin+P+x.pathname+x.search+x.hash;}}catch(_){}'
        'return u;}'
        'function pxHist(u){'
        'if(u==null||u==="")return u;'
        'var s=String(u);'
        'if(s.startsWith(P+"/")||s===P||s.startsWith(PA+"/")||s===PA)return s;'
        'if(s.startsWith("/")&&!s.startsWith("//"))return P+(s==="/"?"/":s);'
        'return px(s);}'
        'if(window.history){'
        '["pushState","replaceState"].forEach(function(k){'
        'var fn=history[k];if(typeof fn!=="function")return;'
        'history[k]=function(st,ti,url){return arguments.length>=3&&url!==undefined&&url!==null?fn.call(this,st,ti,pxHist(url)):fn.apply(this,arguments);};'
        '});}'
        'try{'
        'var ld=Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype,"href");'
        'if(ld&&ld.set){Object.defineProperty(HTMLLinkElement.prototype,"href",{configurable:true,enumerable:ld.enumerable,get:ld.get,set:function(v){return ld.set.call(this,typeof v==="string"?px(v):v);}});}'
        'var lsa=HTMLLinkElement.prototype.setAttribute;'
        'HTMLLinkElement.prototype.setAttribute=function(n,v){if(String(n).toLowerCase()==="href"&&typeof v==="string")v=px(v);return lsa.call(this,n,v);};'
        'var sd=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src");'
        'if(sd&&sd.set){Object.defineProperty(HTMLScriptElement.prototype,"src",{configurable:true,enumerable:sd.enumerable,get:sd.get,set:function(v){return sd.set.call(this,typeof v==="string"?px(v):v);}});}'
        '}catch(_){}'
        'var _f=window.fetch;'
        'window.fetch=function(i,n){'
        'var opts=n?Object.assign({},n):{};'
        'var m=(opts.method||(i&&typeof i==="object"&&i.method)||"GET").toUpperCase();'
        'if(typeof i==="string"){i=px(i);}'
        'else if(i&&typeof URL!=="undefined"&&i instanceof URL){i=new URL(px(i.href));}'
        'else if(i&&typeof Request!=="undefined"&&i instanceof Request){var nu=px(i.url);if(nu!==i.url)i=new Request(nu,i);}'
        'if(T&&m!=="GET"&&m!=="HEAD"&&m!=="OPTIONS"){var h=new Headers(opts.headers||(i&&i.headers)||undefined);if(!h.has("X-Hermes-CSRF-Token"))h.set("X-Hermes-CSRF-Token",T);opts.headers=h;}'
        'if(!opts.credentials)opts.credentials="same-origin";'
        'return _f.call(this,i,opts);};'
        'var _ES=window.EventSource;'
        'if(_ES){window.EventSource=function(u,c){return new _ES(px(String(u)),c);};window.EventSource.prototype=_ES.prototype;}'
        'var _xo=XMLHttpRequest.prototype.open,_xs=XMLHttpRequest.prototype.send;'
        'XMLHttpRequest.prototype.open=function(m,u){this._am=String(m||"GET").toUpperCase();var a=Array.prototype.slice.call(arguments);a[1]=px(String(u));return _xo.apply(this,a);};'
        'XMLHttpRequest.prototype.send=function(){if(T&&this._am&&this._am!=="GET"&&this._am!=="HEAD"){try{this.setRequestHeader("X-Hermes-CSRF-Token",T);}catch(_){}}return _xs.apply(this,arguments);};'
        'var _WS=window.WebSocket;'
        'if(_WS){window.WebSocket=function(u,p){var nu=String(u);try{var x=new URL(nu,location.href);if(x.host===location.host){if(x.pathname.startsWith(PA+"/"))nu=x.protocol+"//"+x.host+x.pathname.slice(10)+x.search;else if(!x.pathname.startsWith(P+"/"))nu=x.protocol+"//"+x.host+P+x.pathname+x.search;}}catch(_){}return p!==undefined?new _WS(nu,p):new _WS(nu);};window.WebSocket.prototype=_WS.prototype;}'
        'var _WK=window.Worker;'
        'if(_WK){window.Worker=function(u,o){var nu=typeof u==="string"?px(u):(u&&typeof URL!=="undefined"&&u instanceof URL?new URL(px(u.href)):u);return o!==undefined?new _WK(nu,o):new _WK(nu);};window.Worker.prototype=_WK.prototype;}'
        '})();</script>'
    )
    if "<head>" in text:
        text = text.replace("<head>", "<head>" + shim, 1)
    elif "<head " in text:
        text = re.sub(r"(<head\b[^>]*>)", r"\1" + shim, text, count=1)
    else:
        text = shim + text
    return text.encode("utf-8")


def _proxy_websocket(handler, target: str) -> bool:
    """Tunnel a browser WebSocket upgrade under /t3code/* to T3 Code on loopback with owner Bearer auth."""
    client_sock = getattr(handler, "connection", None)
    if client_sock is None:
        handler.send_response(501)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True
    handler.close_connection = True
    try:
        upstream = socket.create_connection((HOST, PORT), timeout=10.0)
    except OSError as exc:
        logger.debug("T3 Code WebSocket connect failed: %s", exc)
        handler.send_response(502)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    try:
        token = _bearer_token()
        req_lines = [f"GET {target} HTTP/1.1"]
        for k, v in handler.headers.items():
            kl = k.lower()
            if kl in ("host", "origin", "cookie", "authorization", "x-hermes-csrf-token", "accept-encoding"):
                continue
            req_lines.append(f"{k}: {v}")
        req_lines.append(f"Host: {HOST}:{PORT}")
        req_lines.append(f"Origin: http://{HOST}:{PORT}")
        if token:
            req_lines.append(f"Authorization: Bearer {token}")
        upstream.sendall(("\r\n".join(req_lines) + "\r\n\r\n").encode("latin-1", errors="ignore"))

        client_sock.setblocking(False)
        upstream.setblocking(False)
        sockets = [client_sock, upstream]
        while True:
            readable, _, errored = select.select(sockets, [], sockets, 60.0)
            if errored:
                break
            if not readable:
                continue
            for src in readable:
                dst = upstream if src is client_sock else client_sock
                try:
                    chunk = src.recv(32768)
                except BlockingIOError:
                    continue
                except OSError:
                    chunk = b""
                if not chunk:
                    return True
                view = memoryview(chunk)
                sent = 0
                while sent < len(chunk):
                    try:
                        n = dst.send(view[sent:])
                        if n <= 0:
                            return True
                        sent += n
                    except BlockingIOError:
                        select.select([], [dst], [], 5.0)
                    except OSError:
                        return True
    except OSError:
        return True
    finally:
        try:
            upstream.close()
        except OSError:
            pass
    return True


def _unavailable_page(reason: str) -> bytes:
    try:
        from api.component_build_status import building_page_if_active
        building = building_page_if_active("t3code", "T3 Code")
        if building is not None:
            return building
    except Exception:
        pass
    safe = _html.escape(reason or "T3 Code is not running yet.")
    return (
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
        "<title>T3 Code · Assimilis</title>"
        "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121318;color:#eef0f4;"
        "font:14px/1.5 Inter,system-ui,sans-serif}.card{max-width:520px;padding:24px;border:1px solid #2b2f3a;"
        "border-radius:12px;background:#181b22}h1{margin:0 0 8px;font-size:18px}code{background:#232733;"
        "padding:2px 6px;border-radius:5px;font-size:12.5px}button{margin-top:14px;padding:8px 14px;border-radius:8px;"
        "border:1px solid #4c82d8;background:#4c82d8;color:#fff;cursor:pointer;font:inherit}</style></head>"
        f"<body><div class='card'><h1>T3 Code</h1><p>{safe}</p>"
        "<button onclick='location.reload()'>Retry</button></div></body></html>"
    ).encode("utf-8")


def proxy_http(handler, method: str, parsed) -> bool:
    """Reverse-proxy T3 Code's full web app at /t3code/* behind Assimilis's one login (VPS & Desktop)."""
    raw_path = parsed.path or T3CODE_PREFIX
    if raw_path == T3CODE_PREFIX:
        handler.send_response(302)
        handler.send_header("Location", T3CODE_PREFIX + "/" + (("?" + parsed.query) if parsed.query else ""))
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    subpath = raw_path[len(T3CODE_PREFIX):] or "/"
    target = subpath + (("?" + parsed.query) if parsed.query else "")

    ok, reason = ensure_local_server()
    if not ok:
        is_html = "text/html" in str(handler.headers.get("Accept") or "")
        body_out = _unavailable_page(reason) if is_html else json.dumps({"error": reason, "available": False}).encode("utf-8")
        handler.send_response(503)
        handler.send_header("Content-Type", "text/html; charset=utf-8" if is_html else "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(body_out)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(body_out)
        return True

    if method == "GET" and "websocket" in str(handler.headers.get("Upgrade") or "").lower():
        return _proxy_websocket(handler, target)

    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        handler.close_connection = True
        msg = b"Request body too large"
        handler.send_response(413)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        handler.wfile.write(msg)
        return True

    body = handler.rfile.read(n) if n > 0 else None
    in_headers = {k: v for k, v in handler.headers.items() if k.lower() not in _DROP_IN}
    in_headers["Host"] = f"{HOST}:{PORT}"
    in_headers["Accept-Encoding"] = "identity"

    token = _bearer_token()
    if token:
        in_headers["Authorization"] = f"Bearer {token}"

    is_sse = "text/event-stream" in str(handler.headers.get("Accept") or "").lower()
    for attempt in range(2):
        conn = http.client.HTTPConnection(HOST, PORT, timeout=EVENT_SECONDS if is_sse else TIMEOUT)
        try:
            conn.request(method, target, body=body, headers=in_headers)
            res = conn.getresponse()
            if res.status == 401 and attempt == 0:
                res.read()
                conn.close()
                new_tok = _bearer_token(force_refresh=True)
                if new_tok:
                    in_headers["Authorization"] = f"Bearer {new_tok}"
                    continue

            ctype = str(res.getheader("Content-Type") or "")
            out_headers = [(k, v) for k, v in res.getheaders() if k.lower() not in _DROP_OUT]

            if "text/event-stream" in ctype.lower():
                handler.close_connection = True
                handler.send_response(res.status)
                for k, v in out_headers:
                    handler.send_header(k, v)
                handler.send_header("Cache-Control", "no-cache")
                handler.send_header("X-Accel-Buffering", "no")
                handler.send_header("Connection", "close")
                handler.send_header("X-Frame-Options", "SAMEORIGIN")
                handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
                handler.end_headers()
                try:
                    while True:
                        chunk = res.read1(16384) if hasattr(res, "read1") else res.read(4096)
                        if not chunk:
                            break
                        handler.wfile.write(chunk)
                        handler.wfile.flush()
                except (OSError, http.client.HTTPException):
                    pass
                return True

            data = res.read(MAX_RESPONSE + 1)
            if len(data) > MAX_RESPONSE:
                msg = b"T3 Code response too large"
                handler.send_response(502)
                handler.send_header("Content-Type", "text/plain; charset=utf-8")
                handler.send_header("Content-Length", str(len(msg)))
                handler.end_headers()
                if method != "HEAD":
                    handler.wfile.write(msg)
                return True

            ctype_l = ctype.lower()
            if method != "HEAD":
                if "text/html" in ctype_l:
                    data = _rewrite_html(data, _csrf_token_for_handler(handler))
                elif "text/css" in ctype_l:
                    data = _rewrite_css(data)
                elif "javascript" in ctype_l or "ecmascript" in ctype_l:
                    data = _rewrite_js(data)
                elif "manifest" in ctype_l or subpath.endswith(".webmanifest"):
                    data = _rewrite_manifest(data)

            try:
                handler.send_response(res.status)
                for k, v in out_headers:
                    if k.lower() == "location" and v.startswith("/") and not v.startswith(T3CODE_PREFIX + "/"):
                        v = T3CODE_PREFIX + v
                    handler.send_header(k, v)
                try:
                    from api.helpers import flush_pending_auth_cookies
                    flush_pending_auth_cookies(handler)
                except Exception:
                    pass
                handler.send_header("Content-Length", str(len(data)))
                handler.send_header("X-Frame-Options", "SAMEORIGIN")
                handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
                handler.end_headers()
                if method != "HEAD":
                    handler.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, OSError):
                handler.close_connection = True
            return True
        except (OSError, http.client.HTTPException) as exc:
            global _UP_UNTIL
            _UP_UNTIL = 0.0
            logger.debug("T3 Code web proxy failed: %s", exc)
            msg = b"T3 Code did not answer on loopback. Try again in a moment."
            try:
                handler.send_response(502)
                handler.send_header("Content-Type", "text/plain; charset=utf-8")
                handler.send_header("Content-Length", str(len(msg)))
                handler.end_headers()
                if method != "HEAD":
                    handler.wfile.write(msg)
            except OSError:
                handler.close_connection = True
            return True
        finally:
            try:
                conn.close()
            except Exception:
                pass
    return True
