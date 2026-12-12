"""Hermes WebUI reverse proxy behind Assimilis's one login (VPS & Desktop).

Proxies ``/hermes-ui/*`` to Hermes Agent's built-in FastAPI web dashboard
(``hermes-agent/hermes_cli/web_server.py``) running on loopback so the full
Hermes WebUI — including its native Plugins view (Remote CUA, Slack Check,
Slack Connect, and any other Hermes dashboard plugins) — opens as a clickable
object on the Assimilis Core and Canvas with no second sign-in.
"""
from __future__ import annotations

import atexit
import html
import http.client
import json
import logging
import os
import re
import secrets
import select
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

HERMES_UI_PREFIX = "/hermes-ui"
HOST = os.getenv("ASSIMILIS_HERMES_UI_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_HERMES_UI_PORT", "8796"))
TIMEOUT = 60
EVENT_SECONDS = 30 * 60
MAX_BODY = 16 * 1024 * 1024
MAX_RESPONSE = 32 * 1024 * 1024

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None
_SESSION_TOKEN = os.getenv("ASSIMILIS_HERMES_UI_TOKEN") or ("ah-" + secrets.token_urlsafe(24))

_DROP_IN = frozenset({
    "host", "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "accept-encoding", "cookie",
    "x-hermes-csrf-token",
})
_DROP_OUT = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailers", "transfer-encoding", "upgrade", "content-length",
    "content-encoding", "x-frame-options", "content-security-policy",
    "content-security-policy-report-only",
})

_HTML_ASSET_RE = re.compile(
    r'((?:src|href|action)\s*=\s*["\'])(/(?!hermes-ui(?:/|$)|/))',
    re.IGNORECASE,
)
_CSS_ASSET_RE = re.compile(
    r'(url\(\s*["\']?)(/(?!hermes-ui(?:/|$)|/))',
    re.IGNORECASE,
)


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


def _agent_dir() -> Path:
    override = os.getenv("HERMES_WEBUI_AGENT_DIR", "").strip()
    if override:
        return Path(override)
    return _repo_root() / "hermes-agent"


def _web_dist_dir() -> Path:
    override = os.getenv("HERMES_WEB_DIST", "").strip()
    if override:
        return Path(override)
    return _agent_dir() / "hermes_cli" / "web_dist"


def _python_bin() -> str:
    override = os.getenv("HERMES_WEBUI_PYTHON", "").strip()
    if override and Path(override).exists():
        return override
    return sys.executable


def _port_open(host: str | None = None, port: int | None = None, timeout: float = 0.4) -> bool:
    h = HOST if host is None else host
    p = PORT if port is None else port
    try:
        with socket.create_connection((h, p), timeout=timeout):
            return True
    except OSError:
        return False


def _child_env(agent: Path) -> dict[str, str]:
    """Build subprocess env inheriting the active managed Hermes site-packages."""
    env = os.environ.copy()
    parts: list[str] = [str(agent)]
    for p in sys.path:
        if isinstance(p, str) and ("site-packages" in p or "dist-packages" in p) and p not in parts:
            parts.append(p)
    existing = env.get("PYTHONPATH", "")
    if existing:
        for p in existing.split(os.pathsep):
            if p and p not in parts:
                parts.append(p)
    env["PYTHONPATH"] = os.pathsep.join(parts)
    return env


def _has_fastapi(py: str, env: dict[str, str] | None = None) -> bool:
    try:
        r = subprocess.run(
            [py, "-c", "import fastapi, uvicorn"],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=20,
            check=False,
        )
        return r.returncode == 0
    except Exception:
        return False


def _cleanup_proc() -> None:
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


atexit.register(_cleanup_proc)


def status() -> dict[str, Any]:
    """Return readiness diagnostics for Hermes WebUI (never leaks tokens)."""
    agent = _agent_dir()
    dist = _web_dist_dir()
    dist_ready = (dist / "index.html").is_file()
    running = _port_open()
    return {
        "available": running,
        "dist_built": dist_ready,
        "agent_dir": str(agent),
        "web_dist": str(dist),
        "host": HOST,
        "port": PORT,
        "prefix": HERMES_UI_PREFIX,
        "build_command": "bash deploy/vps/build-hermes-web.sh",
    }


def ensure_local_server() -> tuple[bool, str]:
    """Ensure Hermes WebUI is listening on loopback. Returns (ok, reason)."""
    global _SPAWNED_PROC
    if _port_open():
        return True, "running"

    with _SPAWN_LOCK:
        if _port_open():
            return True, "running"

        agent = _agent_dir()
        if not (agent / "hermes_cli" / "web_server.py").is_file():
            return False, "hermes-agent/hermes_cli/web_server.py was not found."

        dist = _web_dist_dir()
        if not (dist / "index.html").is_file():
            return False, (
                "Hermes WebUI frontend is not built yet. Run "
                "`bash deploy/vps/build-hermes-web.sh` (or `cd hermes-agent/web && npm ci && npm run build`) "
                "and reload this panel."
            )

        py = _python_bin()
        env = _child_env(agent)
        if not _has_fastapi(py, env):
            return False, (
                "Hermes WebUI needs `fastapi` and `uvicorn` in Hermes's Python environment. "
                "Install them (`pip install fastapi uvicorn`) and reload."
            )

        if _SPAWNED_PROC is not None and _SPAWNED_PROC.poll() is None:
            # Already booting; wait briefly for port.
            deadline = time.monotonic() + 8.0
            while time.monotonic() < deadline:
                if _port_open():
                    return True, "running"
                if _SPAWNED_PROC.poll() is not None:
                    break
                time.sleep(0.2)
            if _port_open():
                return True, "running"

        env["HERMES_WEB_DIST"] = str(dist)
        env["HERMES_DASHBOARD_SESSION_TOKEN"] = _SESSION_TOKEN
        env["PYTHONUNBUFFERED"] = "1"

        cmd = [
            py,
            "-c",
            (
                "import sys; "
                "sys.argv=['hermes','pm','repair']; "
                "import hermes_bootstrap; "
                "sys.argv=['hermes-webui']; "
                "from hermes_cli.web_server import start_server; "
                f"start_server(host={HOST!r}, port={PORT!r}, open_browser=False)"
            ),
        ]
        popen_kwargs: dict[str, Any] = {
            "cwd": str(agent),
            "env": env,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if os.name == "nt":
            popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        else:
            popen_kwargs["start_new_session"] = True
        try:
            _SPAWNED_PROC = subprocess.Popen(cmd, **popen_kwargs)
        except OSError as exc:
            logger.warning("Failed to launch Hermes WebUI: %s", exc)
            return False, f"Could not start Hermes WebUI process: {exc}"

        deadline = time.monotonic() + 30.0
        while time.monotonic() < deadline:
            if _port_open():
                return True, "started"
            if _SPAWNED_PROC.poll() is not None:
                return False, f"Hermes WebUI exited early (code {_SPAWNED_PROC.returncode})."
            time.sleep(0.25)

        return False, "Hermes WebUI did not answer on loopback within 30 seconds."


def _csrf_token_for_handler(handler) -> str:
    try:
        from api import auth
        tok = auth.csrf_token_for_request(handler)
        if tok:
            return str(tok)
    except Exception:
        pass
    return ""


def _public_prefix(handler) -> str:
    """Return the browser-visible mount prefix: /assimilis/hermes-ui on VPS under /assimilis/, else /hermes-ui."""
    orig = str(getattr(handler, "path", "") or "")
    if orig == "/assimilis" + HERMES_UI_PREFIX or orig.startswith("/assimilis" + HERMES_UI_PREFIX + "/"):
        return "/assimilis" + HERMES_UI_PREFIX
    return HERMES_UI_PREFIX


def _rewrite_css(raw: bytes, prefix: str = HERMES_UI_PREFIX) -> bytes:
    text = raw.decode("utf-8", errors="replace")
    pat = re.compile(
        r'(url\(\s*["\']?)(/(?!' + re.escape(prefix.lstrip("/")) + r'(?:/|$)|hermes-ui(?:/|$)|/))',
        re.IGNORECASE,
    )
    return pat.sub(rf"\1{prefix}\2", text).encode("utf-8")


def _rewrite_html(raw: bytes, csrf_token: str, prefix: str = HERMES_UI_PREFIX) -> bytes:
    """Rewrite Hermes WebUI SPA HTML so React Router basename (__HERMES_BASE_PATH__),
    assets, API calls, EventSource, and WebSockets stay under the mounted prefix behind Assimilis's one login."""
    text = raw.decode("utf-8", errors="replace")
    pat = re.compile(
        r'((?:src|href|action)\s*=\s*["\'])(/(?!' + re.escape(prefix.lstrip("/")) + r'(?:/|$)|hermes-ui(?:/|$)|/))',
        re.IGNORECASE,
    )
    text = pat.sub(rf"\1{prefix}\2", text)
    # Ensure Hermes WebUI's React Router & api.ts always see __HERMES_BASE_PATH__ = prefix
    text = re.sub(
        r'window\.__HERMES_BASE_PATH__\s*=\s*["\'][^"\']*["\']\s*;?',
        f'window.__HERMES_BASE_PATH__={json.dumps(prefix)};',
        text,
    )
    shim = (
        '<script id="assimilis-hermes-ui-bridge">(function(){'
        f'var P={json.dumps(prefix)},T={json.dumps(csrf_token)};'
        'if(!window.__HERMES_BASE_PATH__)window.__HERMES_BASE_PATH__=P;'
        'function pxAsset(v){'
        'if(typeof v!=="string"||!v)return v;'
        'if(v.startsWith("assets/"))return P+"/"+v;'
        'if(v.startsWith("/assets/"))return P+v;'
        'try{var u=new URL(v,location.href);'
        'if(u.origin===location.origin&&u.pathname.startsWith("/assets/"))return u.origin+P+u.pathname+u.search+u.hash;}catch(_){}'
        'return v;}'
        'try{'
        'var ld=Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype,"href");'
        'if(ld&&ld.set){Object.defineProperty(HTMLLinkElement.prototype,"href",{configurable:true,enumerable:ld.enumerable,get:ld.get,set:function(v){return ld.set.call(this,pxAsset(v));}});}'
        'var lsa=HTMLLinkElement.prototype.setAttribute;'
        'HTMLLinkElement.prototype.setAttribute=function(n,v){if(String(n).toLowerCase()==="href")v=pxAsset(v);return lsa.call(this,n,v);};'
        'var sd=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src");'
        'if(sd&&sd.set){Object.defineProperty(HTMLScriptElement.prototype,"src",{configurable:true,enumerable:sd.enumerable,get:sd.get,set:function(v){return sd.set.call(this,pxAsset(v));}});}'
        'var ssa=HTMLScriptElement.prototype.setAttribute;'
        'HTMLScriptElement.prototype.setAttribute=function(n,v){if(String(n).toLowerCase()==="src")v=pxAsset(v);return ssa.call(this,n,v);};'
        '}catch(_){}'
        'function px(u){'
        'if(typeof u!=="string")return u;'
        'if(u.startsWith(P+"/")||u===P)return u;'
        'if(u.startsWith("/")&&!u.startsWith("//"))return P+u;'
        'try{var x=new URL(u,location.href);'
        'if(x.origin===location.origin&&!x.pathname.startsWith(P+"/")&&x.pathname!==P){'
        'return x.origin+P+x.pathname+x.search+x.hash;}}catch(_){}'
        'return u;}'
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
        'if(_ES){window.EventSource=function(u,c){return new _ES(px(String(u)),c);};window.EventSource.prototype=_ES.prototype;["CONNECTING","OPEN","CLOSED"].forEach(function(k){window.EventSource[k]=_ES[k];});}'
        'var _xo=XMLHttpRequest.prototype.open,_xs=XMLHttpRequest.prototype.send;'
        'XMLHttpRequest.prototype.open=function(m,u){this._am=String(m||"GET").toUpperCase();var a=Array.prototype.slice.call(arguments);a[1]=px(String(u));return _xo.apply(this,a);};'
        'XMLHttpRequest.prototype.send=function(){if(T&&this._am&&this._am!=="GET"&&this._am!=="HEAD"){try{this.setRequestHeader("X-Hermes-CSRF-Token",T);}catch(_){}}return _xs.apply(this,arguments);};'
        # The wrappers keep the static readyState constants: Hermes checks ws.readyState === WebSocket.OPEN, and
        # without them that compares against undefined, so its chat side panel never saw an open socket.
        'var _WS=window.WebSocket;'
        'if(_WS){window.WebSocket=function(u,p){var nu=String(u);try{var x=new URL(nu,location.href);if(x.host===location.host&&!x.pathname.startsWith(P+"/")){nu=x.protocol+"//"+x.host+P+x.pathname+x.search;}}catch(_){}return p!==undefined?new _WS(nu,p):new _WS(nu);};window.WebSocket.prototype=_WS.prototype;["CONNECTING","OPEN","CLOSING","CLOSED"].forEach(function(k){window.WebSocket[k]=_WS[k];});}'
        '})();</script>'
    )
    if "<head>" in text:
        text = text.replace("<head>", "<head>" + shim, 1)
    elif "<head " in text:
        text = re.sub(r"(<head\b[^>]*>)", r"\1" + shim, text, count=1)
    else:
        text = shim + text
    return text.encode("utf-8")


def _setup_page_html(reason: str) -> bytes:
    """Friendly Assimilis-styled status card shown inside the Core/Canvas panel if Hermes WebUI isn't built yet."""
    try:
        from api.component_build_status import building_page_if_active
        building = building_page_if_active("hermes-web", "Hermes WebUI")
        if building is not None:
            return building
    except Exception:
        pass
    safe_reason = html.escape(reason)
    page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hermes WebUI · Assimilis</title>
<style>
  :root{{--bg:#080c14;--card:#101726;--line:#1f324d;--fg:#e6f1ff;--mut:#8aa4c2;--acc:#00e5ff;--ok:#22c55e;}}
  *{{box-sizing:border-box}}
  body{{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
    background:radial-gradient(ellipse at 50% 0%,rgba(0,229,255,.12),transparent 60%),var(--bg);
    color:var(--fg);font:14px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}}
  .card{{max-width:640px;width:100%;background:var(--card);border:1px solid var(--line);
    border-radius:14px;padding:24px 26px;box-shadow:0 16px 48px rgba(0,0,0,.45)}}
  .tag{{display:inline-block;font:600 11px/1 ui-monospace,monospace;letter-spacing:.12em;
    text-transform:uppercase;color:var(--acc);border:1px solid rgba(0,229,255,.35);
    padding:4px 8px;border-radius:999px;margin-bottom:10px}}
  h1{{margin:0 0 8px;font-size:20px;font-weight:650}}
  p{{margin:0 0 14px;color:var(--mut)}}
  .reason{{background:rgba(0,229,255,.07);border-left:3px solid var(--acc);padding:10px 12px;
    border-radius:6px;color:var(--fg);margin-bottom:16px}}
  pre{{margin:0 0 16px;padding:12px 14px;background:#05080f;border:1px solid var(--line);
    border-radius:8px;overflow:auto;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;color:#93e5ff}}
  .row{{display:flex;gap:10px;flex-wrap:wrap}}
  a,button{{appearance:none;border:1px solid var(--line);background:#152236;color:var(--fg);
    padding:8px 14px;border-radius:8px;font:500 13px/1 inherit;text-decoration:none;cursor:pointer}}
  button.go{{background:rgba(0,229,255,.14);border-color:rgba(0,229,255,.5);color:#bdf6ff}}
  button:hover,a:hover{{filter:brightness(1.15)}}
</style>
</head>
<body>
  <section class="card">
    <span class="tag">Hermes v0.23.3 · Native Dashboard &amp; Plugins</span>
    <h1>Hermes WebUI is ready to build</h1>
    <p>Hermes WebUI runs on loopback behind Assimilis's one login, with the bundled Hermes dashboard plugins
       (<code>remote-cua</code>, <code>slack-check</code>, <code>slack-connect</code>) wired into its native Plugins view.</p>
    <div class="reason">{safe_reason}</div>
    <pre>bash deploy/vps/build-hermes-web.sh
# or locally:
cd hermes-agent/web &amp;&amp; npm ci &amp;&amp; npm run build</pre>
    <div class="row">
      <button class="go" type="button" onclick="location.reload()">Retry connection</button>
      <a href="/world">Open Assimilis World</a>
      <a href="/sessions">Open Assimilis Sessions</a>
    </div>
  </section>
</body>
</html>"""
    return page.encode("utf-8")


def _proxy_websocket(handler, target: str, prefix: str) -> bool:
    """Bidirectional TCP tunnel for Hermes WebUI WebSockets (/api/pty, /api/ws, /api/console)."""
    client_sock = getattr(handler, "connection", None)
    if client_sock is None:
        return False
    handler.close_connection = True
    try:
        upstream = socket.create_connection((HOST, PORT), timeout=TIMEOUT)
    except OSError as exc:
        logger.debug("Hermes WebUI WebSocket connect failed: %s", exc)
        handler.send_response(502)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    try:
        req_lines = [f"GET {target} HTTP/1.1"]
        has_token = False
        for k, v in handler.headers.items():
            kl = k.lower()
            if kl in ("host", "origin", "cookie", "x-hermes-csrf-token", "accept-encoding"):
                continue
            if kl == "x-hermes-session-token":
                has_token = True
            req_lines.append(f"{k}: {v}")
        req_lines.append(f"Host: {HOST}:{PORT}")
        req_lines.append(f"Origin: http://{HOST}:{PORT}")
        req_lines.append(f"X-Forwarded-Prefix: {prefix}")
        if not has_token:
            req_lines.append(f"X-Hermes-Session-Token: {_SESSION_TOKEN}")
        req_bytes = ("\r\n".join(req_lines) + "\r\n\r\n").encode("latin-1", errors="ignore")
        upstream.sendall(req_bytes)

        # Flush any bytes handler.rfile already buffered past the request headers before the raw relay. The client
        # socket goes non-blocking FIRST: on an empty buffer peek() reads the socket, and a blocking read waits for
        # the browser, which is itself waiting for our 101 reply, so every WebSocket through /hermes-ui hung.
        client_sock.setblocking(False)
        upstream.setblocking(False)
        rfile = getattr(handler, "rfile", None)
        if rfile is not None and hasattr(rfile, "peek"):
            try:
                buffered = rfile.peek(0) or b""
                if buffered:
                    upstream.setblocking(True)
                    upstream.sendall(rfile.read(len(buffered)))
                    upstream.setblocking(False)
            except Exception:
                pass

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


def serve_asset_fallback(handler, parsed) -> bool:
    """Serve built Hermes WebUI /assets/<file> chunks directly if Vite preloader requests /assets/..."""
    rel = (parsed.path or "").lstrip("/")
    if not rel.startswith("assets/"):
        return False
    name = rel[len("assets/"):]
    if not name or "/" in name or "\\" in name or ".." in name:
        return False
    assets_dir = (_web_dist_dir() / "assets").resolve()
    target = (assets_dir / name).resolve()
    if assets_dir not in target.parents or not target.is_file():
        return False
    import mimetypes
    ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    if target.suffix == ".js":
        ctype = "application/javascript; charset=utf-8"
    elif target.suffix == ".css":
        ctype = "text/css; charset=utf-8"
    data = target.read_bytes()
    handler.send_response(200)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "public, max-age=31536000, immutable")
    handler.end_headers()
    if getattr(handler, "command", "GET") != "HEAD":
        handler.wfile.write(data)
    return True


def proxy_http(handler, method: str, parsed) -> bool:
    """Reverse-proxy Hermes WebUI at /hermes-ui/* (or /assimilis/hermes-ui/*) behind Assimilis's one login."""
    prefix = _public_prefix(handler)
    raw_path = parsed.path or HERMES_UI_PREFIX
    if raw_path in (HERMES_UI_PREFIX, HERMES_UI_PREFIX + "/"):
        if method in ("GET", "HEAD") and raw_path == HERMES_UI_PREFIX:
            handler.send_response(302)
            handler.send_header("Location", prefix + "/sessions" + (("?" + parsed.query) if parsed.query else ""))
            handler.send_header("Content-Length", "0")
            handler.end_headers()
            return True

    subpath = raw_path[len(HERMES_UI_PREFIX):] or "/"
    target = subpath + (("?" + parsed.query) if parsed.query else "")

    ok, reason = ensure_local_server()
    if not ok:
        if method in ("GET", "HEAD") and subpath in ("/", "/index.html", "/sessions", "/plugins"):
            page = _setup_page_html(reason)
            handler.send_response(200)
            handler.send_header("Content-Type", "text/html; charset=utf-8")
            handler.send_header("Content-Length", str(len(page)))
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("X-Frame-Options", "SAMEORIGIN")
            handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
            handler.end_headers()
            if method != "HEAD":
                handler.wfile.write(page)
            return True
        msg = json.dumps({"ok": False, "available": False, "error": reason}).encode("utf-8")
        handler.send_response(503)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(msg)
        return True

    if method == "GET" and "websocket" in str(handler.headers.get("Upgrade") or "").lower():
        return _proxy_websocket(handler, target, prefix)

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
    in_headers["X-Forwarded-Prefix"] = prefix
    if not any(k.lower() == "x-hermes-session-token" for k in in_headers):
        in_headers["X-Hermes-Session-Token"] = _SESSION_TOKEN

    is_sse = "text/event-stream" in str(handler.headers.get("Accept") or "").lower() or "/stream" in subpath
    conn = http.client.HTTPConnection(HOST, PORT, timeout=EVENT_SECONDS if is_sse else TIMEOUT)
    try:
        conn.request(method, target, body=body, headers=in_headers)
        res = conn.getresponse()
        ctype = str(res.getheader("Content-Type") or "")
        out_headers = [(k, v) for k, v in res.getheaders() if k.lower() not in _DROP_OUT]

        if "text/event-stream" in ctype.lower():
            handler.close_connection = True
            handler.send_response(res.status)
            for k, v in out_headers:
                handler.send_header(k, v)
            handler.send_header("Cache-Control", "no-cache")
            handler.send_header("Connection", "close")
            handler.send_header("X-Frame-Options", "SAMEORIGIN")
            handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
            handler.end_headers()
            while True:
                chunk = res.read1(16384) if hasattr(res, "read1") else res.read(4096)
                if not chunk:
                    break
                handler.wfile.write(chunk)
                try:
                    handler.wfile.flush()
                except OSError:
                    break
            return True

        data = res.read(MAX_RESPONSE + 1)
        if len(data) > MAX_RESPONSE:
            msg = b"Hermes WebUI response too large"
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
                data = _rewrite_html(data, _csrf_token_for_handler(handler), prefix)
            elif "text/css" in ctype_l:
                data = _rewrite_css(data, prefix)

        handler.send_response(res.status)
        for k, v in out_headers:
            if k.lower() == "location" and v.startswith("/") and not v.startswith(prefix):
                v = prefix + v
            handler.send_header(k, v)
        handler.send_header("Content-Length", str(len(data)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(data)
        return True
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Hermes WebUI proxy failed: %s", exc)
        msg = b"Hermes WebUI did not answer on loopback. Try again in a moment."
        handler.send_response(502)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(msg)
        return True
    finally:
        conn.close()
