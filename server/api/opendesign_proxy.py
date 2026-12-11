"""Assimilis Open Design Proxy — full OpenDesign workspace at /design/ behind Assimilis's one login.

Works identically on VPS (socket-activated ``assimilis-opendesign.socket`` on 127.0.0.1:7456)
and Desktop (auto-spawns ``apps/daemon/dist/cli.js --serve-web --no-open`` on loopback when installed).

Key design points:
* Zero second login: Assimilis owns authentication & CSRF; OpenDesign's cloud sign-in tip is hidden
  and Assimilis's own cookies/owner headers are stripped before every upstream request.
* Zero ``/api/*`` collision: OpenDesign is a Next.js static export whose client requests ``/api/*``,
  ``/_next/*``, ``/artifacts/*``, ``/frames/*``, ``/reference-assets/*``, and ``/projects/*`` at the
  origin root. The HTML bridge routes OpenDesign's ``/api/*`` and WebSocket calls through
  ``{prefix}/api/*`` (e.g. ``/design/api/*`` or ``/assimilis/design/api/*``) with Assimilis's CSRF token,
  so Assimilis's own ``/api/*`` endpoints are never shadowed.
* Origin-root static/project fallbacks (``/_next/*``, ``/artifacts/*``, ``/frames/*``,
  ``/reference-assets/*``, ``/projects/*``, ``/app-icon.png``) are also served behind Assimilis's login
  so deep links, dynamic chunks, and embedded preview frames always resolve cleanly.
"""
from __future__ import annotations

import atexit
import html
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

DESIGN_PREFIX = "/design"
HOST = os.getenv("ASSIMILIS_OPENDESIGN_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_OPENDESIGN_PORT", "7456"))
DAEMON_PORT = int(os.getenv("ASSIMILIS_OPENDESIGN_DAEMON_PORT", "7457"))
TIMEOUT = 120
STREAM_TIMEOUT = 1800
MAX_UPLOAD_BODY = 100 * 1024 * 1024  # Design work moves images & exports around

_HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade",
})
_DROP_REQ_HEADERS = _HOP_HEADERS | {
    "host", "origin", "referer", "accept-encoding", "content-length",
    "cookie", "authorization", "x-assimilis-owner", "x-hermes-csrf-token",
}
_DROP_RESP_HEADERS = _HOP_HEADERS | {
    "content-length", "content-encoding", "set-cookie", "x-frame-options",
    "content-security-policy",
}

_ROOT_PREFIXES = (
    "/_next/",
    "/artifacts/",
    "/frames/",
    "/reference-assets/",
    "/projects/",
    "/fonts/",
    "/agent-icons/",
    "/editor-icons/",
    "/model-icons/",
    "/community-templates/",
    "/mock-covers/",
    "/team-avatars/",
    "/desktop-pet/",
    "/onboarding/",
    "/go-plan/",
    "/upgrade/",
)
_ROOT_EXACT = frozenset({
    "/projects",
    "/app-icon.png",
    "/app-icon.svg",
    "/auth-symbol.svg",
    "/avatar.png",
    "/brand-icon.svg",
    "/community-empty-mark.svg",
    "/composer-send.mp4",
    "/drafts-empty-mark.png",
    "/logo-03.svg",
    "/logo-mark.svg",
    "/logo-scan.svg",
    "/logo-tiles.svg",
    "/logo.png",
    "/logo.svg",
    "/od-notifications-sw.js",
    "/official_badge.svg",
    "/remixicon.ttf",
    "/remixicon.woff2",
    "/startup-animation.webm",
})

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None
_SPAWNED_PORT: int | None = None


def is_root_asset_path(path: str) -> bool:
    """Return True for OpenDesign's non-colliding origin-root paths (never ``/api/*``)."""
    p = str(path or "").split("?", 1)[0]
    if p in _ROOT_EXACT:
        return True
    return any(p.startswith(pref) for pref in _ROOT_PREFIXES)


def is_design_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == DESIGN_PREFIX or p.startswith(DESIGN_PREFIX + "/") or is_root_asset_path(p)


def _port() -> int:
    try:
        return int(os.environ.get("ASSIMILIS_OPENDESIGN_PORT", str(PORT)))
    except ValueError:
        return PORT


def _host() -> str:
    return os.environ.get("ASSIMILIS_OPENDESIGN_HOST", HOST) or "127.0.0.1"


def _upstream_origin_port() -> int:
    """Port OpenDesign's own HTTP server listens on (used for loopback Host/Origin check)."""
    if _SPAWNED_PORT is not None:
        return _SPAWNED_PORT
    p = _port()
    env_dp = os.environ.get("ASSIMILIS_OPENDESIGN_DAEMON_PORT")
    if env_dp:
        try:
            return int(env_dp)
        except ValueError:
            pass
    # VPS runs socket-proxy on 7456 -> daemon on 7457; custom ports connect straight to the daemon.
    return DAEMON_PORT if p == 7456 else p


def _upstream_host_origin() -> tuple[str, str]:
    h = _host()
    dp = _upstream_origin_port()
    host_hdr = f"{h}:{dp}"
    return host_hdr, f"http://{host_hdr}"


def _install_dir() -> Path | None:
    candidates = []
    env_home = os.environ.get("ASSIMILIS_OPENDESIGN_HOME", "").strip()
    if env_home:
        candidates.append(Path(env_home))
    repo_root = Path(__file__).resolve().parents[2]
    candidates.extend([
        repo_root / "components" / "opendesign",
        Path("/opt/assimilis-opendesign"),
    ])
    for cand in candidates:
        if (cand / "apps" / "daemon" / "dist" / "cli.js").is_file():
            return cand
    return None


def _is_port_open(host: str, port: int, timeout: float = 0.35) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _stop_spawned() -> None:
    global _SPAWNED_PROC, _SPAWNED_PORT
    proc = _SPAWNED_PROC
    _SPAWNED_PROC = None
    _SPAWNED_PORT = None
    if proc and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


atexit.register(_stop_spawned)


def ensure_running(wait_seconds: float = 25.0) -> bool:
    """Ensure OpenDesign is reachable on loopback (VPS socket or Desktop auto-spawn)."""
    global _SPAWNED_PROC, _SPAWNED_PORT
    h, p = _host(), _port()
    if _is_port_open(h, p):
        return True
    if os.environ.get("ASSIMILIS_OPENDESIGN_AUTO_SPAWN", "1") in ("0", "false", "no"):
        return False

    with _SPAWN_LOCK:
        if _is_port_open(h, p):
            return True
        if _SPAWNED_PROC is not None and _SPAWNED_PROC.poll() is None:
            deadline = time.monotonic() + min(wait_seconds, 8.0)
            while time.monotonic() < deadline:
                if _is_port_open(h, p):
                    return True
                time.sleep(0.2)
            return False

        inst = _install_dir()
        node = os.environ.get("ASSIMILIS_NODE_BIN", "").strip() or shutil.which("node") or ""
        if not inst or not node:
            return False

        env = os.environ.copy()
        env.setdefault("OD_BIND_HOST", h)
        env["OD_PORT"] = str(p)
        env["OD_WEB_PORT"] = str(p)
        if os.environ.get("ASSIMILIS_NODE_IS_ELECTRON", "").strip() == "1":
            env["ELECTRON_RUN_AS_NODE"] = "1"
            env.pop("NODE_OPTIONS", None)
        # Default to Assimilis's owner wrappers for Hermes & OpenCode on Desktop too
        dep_dir = Path(__file__).resolve().parents[1] / "deployment" / "assimilis-opendesign"
        oc_wrap = dep_dir / "opencode-owner.py"
        if oc_wrap.is_file():
            env.setdefault("OPENCODE_BIN", str(oc_wrap))
        try:
            from api import assimilis_provider
            env.setdefault("ASSIMILIS_PROVIDER_BASE_URL", assimilis_provider.base_url())
            env.setdefault("ASSIMILIS_PROVIDER_KEY", assimilis_provider.key())
        except Exception:
            env.setdefault("ASSIMILIS_PROVIDER_BASE_URL", "http://127.0.0.1:8790/api/public/assimilis/v1")
        cmd = [
            node,
            str(inst / "apps" / "daemon" / "dist" / "cli.js"),
            "daemon", "start", "--serve-web", "--no-open",
            "--host", h, "--port", str(p),
        ]
        popen_kwargs: dict[str, Any] = {
            "cwd": str(inst),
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
            _SPAWNED_PORT = p
        except OSError as exc:
            logger.warning("Could not spawn Open Design daemon: %s", exc)
            return False

        deadline = time.monotonic() + max(2.0, wait_seconds)
        while time.monotonic() < deadline:
            if _SPAWNED_PROC.poll() is not None:
                return False
            if _is_port_open(h, p):
                return True
            time.sleep(0.25)
        return _is_port_open(h, p)


def call(method: str, path: str, body: Any = None, timeout: float = 15.0) -> tuple[int, Any]:
    """Send an authenticated loopback API call to OpenDesign's daemon."""
    method = str(method or "GET").upper()
    target = path if path.startswith("/") else "/" + path
    payload = b""
    if body is not None and method in ("POST", "PUT", "PATCH"):
        payload = json.dumps(body).encode("utf-8")
    host_hdr, origin_hdr = _upstream_host_origin()
    headers = {
        "Host": host_hdr,
        "Origin": origin_hdr,
        "Accept": "application/json",
    }
    if payload:
        headers["Content-Type"] = "application/json"
    conn = http.client.HTTPConnection(_host(), _port(), timeout=timeout)
    try:
        conn.request(method, target, body=payload or None, headers=headers)
        resp = conn.getresponse()
        raw = resp.read(8 * 1024 * 1024)
        text = raw.decode("utf-8", "replace")
        try:
            data = json.loads(text) if text.strip() else None
        except ValueError:
            data = {"text": text[:4000]}
        return resp.status, data
    except (OSError, http.client.HTTPException) as exc:
        return 503, {"error": str(exc)}
    finally:
        conn.close()


_LOCAL_SEED_LOCK = threading.Lock()
_LOCAL_SEED_DONE = False


def ensure_local_default_config(force: bool = False) -> None:
    """Ensure OpenDesign defaults to Assimilis's local Hermes workspace (never the cloud Sign up / Log in gate)."""
    global _LOCAL_SEED_DONE
    if _LOCAL_SEED_DONE and not force:
        return
    with _LOCAL_SEED_LOCK:
        if _LOCAL_SEED_DONE and not force:
            return
        try:
            st, data = call("GET", "/api/app-config", timeout=3.0)
            if st != 200 or not isinstance(data, dict):
                return
            cfg = data.get("config") if isinstance(data.get("config"), dict) else data
            if not isinstance(cfg, dict):
                return
            patch: dict[str, Any] = {}
            if cfg.get("onboardingCompleted") is not True:
                patch["onboardingCompleted"] = True
            if not cfg.get("agentId"):
                patch["agentId"] = "hermes"
            if patch:
                pst, _ = call("PUT", "/api/app-config", patch, timeout=4.0)
                if 200 <= pst < 300:
                    _LOCAL_SEED_DONE = True
            else:
                _LOCAL_SEED_DONE = True
        except Exception as exc:
            logger.debug("OpenDesign local config seed skipped: %s", exc)


def apply_core_model(model: str = "", provider: str = "") -> dict[str, Any]:
    """Best-effort sync of a Core model pick into OpenDesign's app-config."""
    m = str(model or "").strip()
    if not m or m in ("auto", "default"):
        return {"live_patched": False, "reason": "auto"}
    if not _is_port_open(_host(), _port(), timeout=0.25):
        return {"live_patched": False, "reason": "not_running"}

    is_ag = m.startswith("@antigravity:") or "antigravity" in str(provider or "").lower()
    if not is_ag:
        try:
            from api.antigravity_stream import ANTIGRAVITY_MODEL_MAP
            is_ag = m.lower() in ANTIGRAVITY_MODEL_MAP
        except Exception:
            pass
    agent_id = "antigravity" if is_ag else "hermes"
    clean_model = m.split(":", 1)[1] if m.startswith("@antigravity:") else m
    st, data = call("PUT", "/api/app-config", {
        "onboardingCompleted": True,
        "agentId": agent_id,
        "agentModels": {agent_id: {"model": clean_model}},
    }, timeout=4.0)
    return {"live_patched": 200 <= st < 300, "status": st, "agentId": agent_id, "model": clean_model, "response": data if st < 300 else None}


def status() -> dict[str, Any]:
    """Return live status for /api/opendesign/status and the Agent Registry."""
    h, p = _host(), _port()
    inst = _install_dir()
    running = _is_port_open(h, p, timeout=0.35)
    cfg = None
    if running:
        st, data = call("GET", "/api/app-config", timeout=3.0)
        if st == 200 and isinstance(data, dict):
            cfg = data.get("config") or data
    return {
        "available": running or bool(inst),
        "running": running,
        "installed": bool(inst),
        "install_dir": str(inst) if inst else "",
        "host": h,
        "port": p,
        "url": "/design/",
        "config": cfg,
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


def _public_prefix(handler) -> str:
    """Return the browser-visible mount prefix: /assimilis/design under /assimilis/, else /design."""
    orig = str(getattr(handler, "path", "") or "")
    if orig == "/assimilis" + DESIGN_PREFIX or orig.startswith("/assimilis" + DESIGN_PREFIX + "/"):
        return "/assimilis" + DESIGN_PREFIX
    return DESIGN_PREFIX


def _rewrite_css(raw: bytes, prefix: str = DESIGN_PREFIX) -> bytes:
    text = raw.decode("utf-8", errors="replace")
    pat = re.compile(
        r'(url\(\s*["\']?)(/(?:_next|artifacts|frames|reference-assets)/)',
        re.IGNORECASE,
    )
    return pat.sub(rf"\1{prefix}\2", text).encode("utf-8")


def _rewrite_html(raw: bytes, csrf_token: str, prefix: str = DESIGN_PREFIX) -> bytes:
    """Hide OpenDesign's cloud sign-in tip and route its /api/* & WebSockets through {prefix}.

    NOTE: Do NOT rewrite ``/_next/`` script/link tags — Next.js Turbopack matches chunks by their
    exact ``/_next/static/chunks/...`` path, which Assimilis serves at the origin root behind login.
    """
    text = raw.decode("utf-8", errors="replace")

    style_tag = (
        '<style id="assimilis-design-tool">'
        '[data-testid=entry-cloud-signin-tip]{display:none!important}'
        '</style>'
    )
    shim = (
        style_tag
        + '<script id="assimilis-opendesign-bridge">(function(){'
        f'var P={json.dumps(prefix)},T={json.dumps(csrf_token)};'
        'function needsPrefix(path){'
        'if(!path||path===P||path.startsWith(P+"/"))return false;'
        'return path.startsWith("/api/")||path==="/api"||path.startsWith("/ws");'
        '}'
        'function px(u){'
        'if(typeof u!=="string"||!u)return u;'
        'if(u.startsWith(P+"/")||u===P)return u;'
        'if(u.startsWith("/")&&!u.startsWith("//")){return needsPrefix(u)?P+u:u;}'
        'try{var x=new URL(u,location.href);'
        'if(x.origin===location.origin&&needsPrefix(x.pathname)){'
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
        'if(_ES){window.EventSource=function(u,c){return new _ES(px(String(u)),c);};window.EventSource.prototype=_ES.prototype;}'
        'var _xo=XMLHttpRequest.prototype.open,_xs=XMLHttpRequest.prototype.send;'
        'XMLHttpRequest.prototype.open=function(m,u){this._am=String(m||"GET").toUpperCase();var a=Array.prototype.slice.call(arguments);a[1]=px(String(u));return _xo.apply(this,a);};'
        'XMLHttpRequest.prototype.send=function(){if(T&&this._am&&this._am!=="GET"&&this._am!=="HEAD"){try{this.setRequestHeader("X-Hermes-CSRF-Token",T);}catch(_){}}return _xs.apply(this,arguments);};'
        'var _WS=window.WebSocket;'
        'if(_WS){window.WebSocket=function(u,p){var nu=String(u);try{var x=new URL(nu,location.href);if(x.host===location.host&&!x.pathname.startsWith(P+"/")){nu=x.protocol+"//"+x.host+P+x.pathname+x.search;}}catch(_){}return p!==undefined?new _WS(nu,p):new _WS(nu);};window.WebSocket.prototype=_WS.prototype;}'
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
    try:
        from api.component_build_status import building_page_if_active
        building = building_page_if_active("opendesign", "Open Design")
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
<title>Open Design · Assimilis</title>
<style>
  :root{{--bg:#090b12;--card:#111624;--line:#23314d;--fg:#e8f0ff;--mut:#8ea4c8;--acc:#c084fc;}}
  *{{box-sizing:border-box}}
  body{{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
    background:radial-gradient(ellipse at 50% 0%,rgba(192,132,252,.14),transparent 60%),var(--bg);
    color:var(--fg);font:14px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}}
  .card{{max-width:640px;width:100%;background:var(--card);border:1px solid var(--line);
    border-radius:14px;padding:24px 26px;box-shadow:0 16px 48px rgba(0,0,0,.45)}}
  .tag{{display:inline-block;font:600 11px/1 ui-monospace,monospace;letter-spacing:.12em;
    text-transform:uppercase;color:var(--acc);border:1px solid rgba(192,132,252,.35);
    padding:4px 8px;border-radius:999px;margin-bottom:10px}}
  h1{{margin:0 0 8px;font-size:20px;font-weight:650}}
  p{{margin:0 0 14px;color:var(--mut)}}
  .reason{{background:rgba(192,132,252,.08);border-left:3px solid var(--acc);padding:10px 12px;
    border-radius:6px;color:var(--fg);margin-bottom:16px}}
  pre{{margin:0 0 16px;padding:12px 14px;background:#05080f;border:1px solid var(--line);
    border-radius:8px;overflow:auto;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;color:#d8b4fe}}
  .row{{display:flex;gap:10px;flex-wrap:wrap}}
  button,a{{appearance:none;border:1px solid var(--line);background:#172033;color:var(--fg);
    padding:8px 14px;border-radius:8px;font:500 13px/1 inherit;text-decoration:none;cursor:pointer}}
  button.go{{background:rgba(192,132,252,.16);border-color:rgba(192,132,252,.5);color:#f3e8ff}}
</style>
</head>
<body>
  <section class="card">
    <span class="tag">Open Design · Agent Design Workspace</span>
    <h1>Open Design is not running yet</h1>
    <p>Open Design runs on loopback behind Assimilis's one login (no second sign-in) and drives your local agent CLIs (Antigravity, Hermes, OpenCode, Claude Code).</p>
    <div class="reason">{safe_reason}</div>
    <pre>sudo ASSIMILIS_OPENDESIGN_SRC=&lt;checkout&gt; server/deployment/assimilis-opendesign/install.sh</pre>
    <div class="row">
      <button class="go" type="button" onclick="location.reload()">Retry connection</button>
      <a href="/sessions">Open Assimilis Sessions</a>
    </div>
  </section>
</body>
</html>"""
    return page.encode("utf-8")


def _upstream_target(parsed) -> str:
    raw_path = parsed.path or "/"
    if raw_path == DESIGN_PREFIX or raw_path == DESIGN_PREFIX + "/":
        sub = "/"
    elif raw_path.startswith(DESIGN_PREFIX + "/"):
        sub = raw_path[len(DESIGN_PREFIX):]
        if not sub.startswith("/"):
            sub = "/" + sub
    else:
        # Origin-root fallback paths (/_next/*, /artifacts/*, /frames/*, /reference-assets/*, /projects/*, /app-icon.png)
        sub = raw_path
    return f"{sub}?{parsed.query}" if parsed.query else sub


def _proxy_websocket(handler, target: str) -> bool:
    """Bidirectional TCP tunnel for OpenDesign WebSocket connections."""
    client_sock = getattr(handler, "connection", None)
    if client_sock is None:
        return False
    handler.close_connection = True
    try:
        upstream = socket.create_connection((_host(), _port()), timeout=TIMEOUT)
    except OSError as exc:
        logger.debug("Open Design WebSocket connect failed: %s", exc)
        handler.send_response(502)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    try:
        host_hdr, origin_hdr = _upstream_host_origin()
        req_lines = [
            f"GET {target} HTTP/1.1",
            f"Host: {host_hdr}",
            f"Origin: {origin_hdr}",
        ]
        for k, v in handler.headers.items():
            kl = k.lower()
            if kl in ("host", "origin", "cookie", "authorization", "x-assimilis-owner", "x-hermes-csrf-token"):
                continue
            req_lines.append(f"{k}: {v}")
        req_lines.append("\r\n")
        upstream.sendall("\r\n".join(req_lines).encode("latin-1", "replace"))

        buf = b""
        while b"\r\n\r\n" not in buf and len(buf) < 65536:
            chunk = upstream.recv(4096)
            if not chunk:
                break
            buf += chunk
        if not buf:
            return True
        client_sock.sendall(buf)

        upstream.setblocking(False)
        client_sock.setblocking(False)
        sockets = [client_sock, upstream]
        while True:
            readable, _, errored = select.select(sockets, [], sockets, 60.0)
            if errored or not readable:
                if errored:
                    break
                continue
            for sock in readable:
                other = upstream if sock is client_sock else client_sock
                try:
                    data = sock.recv(16384)
                except BlockingIOError:
                    continue
                except OSError:
                    return True
                if not data:
                    return True
                try:
                    other.setblocking(True)
                    other.sendall(data)
                    other.setblocking(False)
                except OSError:
                    return True
    except OSError:
        pass
    finally:
        try:
            client_sock.setblocking(True)
        except OSError:
            pass
        try:
            upstream.close()
        except OSError:
            pass
    return True


def proxy_http(handler, method: str, parsed) -> bool:
    """Reverse-proxy /design/* and OpenDesign's origin-root asset paths behind Assimilis's one login."""
    method = str(method or "GET").upper()
    prefix = _public_prefix(handler)

    if parsed.path == DESIGN_PREFIX and method in ("GET", "HEAD"):
        loc = prefix + "/"
        if parsed.query:
            loc += "?" + parsed.query
        handler.send_response(302)
        handler.send_header("Location", loc)
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    if not ensure_running(wait_seconds=12.0):
        body = _setup_page_html(
            f"Could not reach Open Design at http://{_host()}:{_port()}. "
            "On VPS, check `systemctl status assimilis-opendesign.socket`. "
            "On Desktop, install Open Design and set ASSIMILIS_OPENDESIGN_HOME."
        )
        handler.send_response(503)
        handler.send_header("Content-Type", "text/html; charset=utf-8")
        handler.send_header("Content-Length", str(len(body)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(body)
        return True

    target = _upstream_target(parsed)
    if method == "GET" and target in ("/", "/index.html"):
        ensure_local_default_config()

    # WebSocket upgrade tunneling
    if method == "GET" and str(handler.headers.get("Upgrade") or "").lower() == "websocket":
        return _proxy_websocket(handler, target)

    # Read request body for mutating methods
    req_body: bytes | None = None
    if method in ("POST", "PUT", "PATCH", "DELETE"):
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > MAX_UPLOAD_BODY:
            msg = b"Request body too large for Open Design proxy"
            handler.close_connection = True
            handler.send_response(413)
            handler.send_header("Content-Type", "text/plain; charset=utf-8")
            handler.send_header("Content-Length", str(len(msg)))
            handler.end_headers()
            handler.wfile.write(msg)
            return True
        req_body = handler.rfile.read(length) if length > 0 else b""

    host_hdr, origin_hdr = _upstream_host_origin()
    fwd_headers: dict[str, str] = {
        "Host": host_hdr,
        "Origin": origin_hdr,
        "Accept-Encoding": "identity",
    }
    for k, v in handler.headers.items():
        if k.lower() in _DROP_REQ_HEADERS:
            continue
        fwd_headers[k] = v

    wants_stream = "text/event-stream" in str(handler.headers.get("Accept") or "").lower()
    conn = http.client.HTTPConnection(_host(), _port(), timeout=STREAM_TIMEOUT if wants_stream else TIMEOUT)
    try:
        conn.request(method, target, body=req_body, headers=fwd_headers)
        resp = conn.getresponse()
        ctype = str(resp.getheader("Content-Type") or "")
        ctype_low = ctype.lower()

        # Stream SSE responses directly without buffering.
        if "text/event-stream" in ctype_low:
            handler.send_response(resp.status)
            for k, v in resp.getheaders():
                if k.lower() in _DROP_RESP_HEADERS:
                    continue
                handler.send_header(k, v)
            handler.send_header("Cache-Control", "no-cache")
            handler.send_header("X-Accel-Buffering", "no")
            handler.send_header("X-Frame-Options", "SAMEORIGIN")
            handler.end_headers()
            try:
                while True:
                    chunk = resp.read(4096)
                    if not chunk:
                        break
                    handler.wfile.write(chunk)
                    handler.wfile.flush()
            except (OSError, http.client.HTTPException):
                pass
            return True

        data = resp.read()
        # Vela/AMR is an optional OpenDesign cloud runtime. When it is not installed locally,
        # the daemon returns 503 on /api/integrations/vela/status on every page load; return a
        # clean 200 signed-out payload so the browser has zero 503 console noise.
        if (
            method == "GET"
            and resp.status == 503
            and target.split("?", 1)[0] == "/api/integrations/vela/status"
        ):
            data = json.dumps({
                "available": False,
                "loggedIn": False,
                "loginInFlight": False,
                "reason": "amr-runtime-unavailable",
            }).encode("utf-8")
            out_headers = [("Content-Type", "application/json; charset=utf-8")]
            handler.send_response(200)
            for k, v in out_headers:
                handler.send_header(k, v)
            handler.send_header("Content-Length", str(len(data)))
            handler.send_header("X-Frame-Options", "SAMEORIGIN")
            handler.end_headers()
            handler.wfile.write(data)
            return True

        out_headers: list[tuple[str, str]] = []
        for k, v in resp.getheaders():
            kl = k.lower()
            if kl in _DROP_RESP_HEADERS:
                continue
            if kl == "location" and v.startswith("/") and not v.startswith(prefix + "/") and v != prefix:
                v = prefix + v
            out_headers.append((k, v))

        if "text/html" in ctype_low and data:
            data = _rewrite_html(data, _csrf_token_for_handler(handler), prefix=prefix)
        elif "text/css" in ctype_low and data:
            data = _rewrite_css(data, prefix=prefix)

        handler.send_response(resp.status)
        for k, v in out_headers:
            handler.send_header(k, v)
        try:
            from api.helpers import flush_pending_auth_cookies
            flush_pending_auth_cookies(handler)
        except Exception:
            pass
        handler.send_header("Content-Length", str(len(data)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(data)
        return True
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Open Design proxy request failed (%s %s): %s", method, target, exc)
        body = _setup_page_html(f"Open Design upstream error: {exc}")
        handler.send_response(502)
        handler.send_header("Content-Type", "text/html; charset=utf-8")
        handler.send_header("Content-Length", str(len(body)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(body)
        return True
    finally:
        conn.close()
