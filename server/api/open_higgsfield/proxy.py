"""Open Higgsfield's own Next.js app at /higgsfield, behind Assimilis's one login (VPS & Desktop).

Same code everywhere:
* On VPS, ``assimilis-open-higgsfield.socket`` holds ``127.0.0.1:7466`` and starts the Next.js app on first use.
* On Desktop (or any standalone machine), if ``127.0.0.1:7466`` isn't already listening and a built copy
  (``.next/``) exists in ``ASSIMILIS_OPEN_HIGGSFIELD_HOME``, ``/opt/assimilis-open-higgsfield``, or
  ``components/open-higgsfield``, this module auto-spawns ``next start`` on loopback.
* Login / API-key prompt removed: every upstream request receives this server's own platform key in the
  ``api_key`` cookie (``api/open_higgsfield/platform.py``), Assimilis's own cookies/owner headers are stripped,
  and upstream ``Set-Cookie`` headers are dropped.
* Never redirect ``/higgsfield`` -> ``/higgsfield/``: Next.js itself redirects ``/higgsfield/`` -> ``/higgsfield``.
"""
from __future__ import annotations

import atexit
import html
import http.client
import json
import logging
import os
import re
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

logger = logging.getLogger(__name__)

MAX_BODY = 16 * 1024 * 1024
HOP = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade",
})
# The app never sees Assimilis's sign-in cookies or owner headers, and can't set cookies on Assimilis's origin.
DROP_IN = HOP | {"cookie", "authorization", "x-assimilis-owner", "x-hermes-csrf-token", "accept-encoding", "content-length", "host"}
DROP_OUT = HOP | {"set-cookie", "content-length", "content-encoding", "x-frame-options", "content-security-policy"}

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None


def _host() -> str:
    return os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_HOST", "127.0.0.1") or "127.0.0.1"


def _port() -> int:
    try:
        return int(os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_PORT", "7466"))
    except ValueError:
        return 7466


def _is_port_open(host: str, port: int, timeout: float = 0.3) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _install_dir() -> Path | None:
    candidates: list[Path] = []
    env_home = os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_HOME", "").strip()
    if env_home:
        candidates.append(Path(env_home))
    repo_root = Path(__file__).resolve().parents[3]
    candidates.extend([
        Path("/opt/assimilis-open-higgsfield"),
        repo_root / "components" / "open-higgsfield",
    ])
    for cand in candidates:
        if (cand / ".next").is_dir() and (cand / "node_modules" / "next" / "dist" / "bin" / "next").is_file():
            return cand
    return None


def _stop_spawned() -> None:
    global _SPAWNED_PROC
    proc = _SPAWNED_PROC
    _SPAWNED_PROC = None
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


def enabled() -> bool:
    """Enabled automatically whenever Open Higgsfield is configured, listening on loopback, or built locally."""
    flag = os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_PROXY", "").strip().lower()
    if flag in ("0", "false", "no", "off"):
        return False
    if flag in ("1", "true", "yes", "on"):
        return True
    return _is_port_open(_host(), _port(), timeout=0.25) or _install_dir() is not None


def is_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == "/higgsfield" or p.startswith("/higgsfield/")


def ensure_running(wait_seconds: float = 12.0) -> bool:
    """Ensure Open Higgsfield's Next.js app is reachable on loopback (VPS socket or Desktop auto-spawn)."""
    global _SPAWNED_PROC
    h, p = _host(), _port()
    if _is_port_open(h, p):
        return True
    if os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_AUTO_SPAWN", "1") in ("0", "false", "no"):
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
        node = shutil.which("node")
        if not inst or not node:
            return False

        env = os.environ.copy()
        env["NODE_ENV"] = "production"
        env["HOSTNAME"] = h
        env["PORT"] = str(p)
        env["NEXT_TELEMETRY_DISABLED"] = "1"
        webui_port = os.environ.get("HERMES_WEBUI_PORT", "8790")
        env.setdefault("HF_API_BASE_URL", f"http://127.0.0.1:{webui_port}/api/public/higgsfield")
        cmd = [
            node,
            str(inst / "node_modules" / "next" / "dist" / "bin" / "next"),
            "start", "--hostname", h, "--port", str(p),
        ]
        try:
            _SPAWNED_PROC = subprocess.Popen(
                cmd,
                cwd=str(inst),
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError as exc:
            logger.warning("Could not spawn Open Higgsfield Next.js server: %s", exc)
            return False

        deadline = time.monotonic() + max(2.0, wait_seconds)
        while time.monotonic() < deadline:
            if _SPAWNED_PROC.poll() is not None:
                return False
            if _is_port_open(h, p):
                return True
            time.sleep(0.25)
        return _is_port_open(h, p)


def status() -> dict[str, Any]:
    """Live status for GET /api/higgsfield/status."""
    h, p = _host(), _port()
    inst = _install_dir()
    running = _is_port_open(h, p, timeout=0.3)
    return {
        "available": running or inst is not None,
        "running": running,
        "built": inst is not None,
        "install_dir": str(inst) if inst else "",
        "host": h,
        "port": p,
        "url": "/higgsfield",
    }


def _cookie() -> str:
    from api.open_higgsfield import platform
    return "api_key=" + quote(json.dumps({"apiKey": platform.key()}, separators=(",", ":")), safe="")


def _csrf_token_for_handler(handler) -> str:
    try:
        from api import auth
        tok = auth.csrf_token_for_request(handler)
        if tok:
            return str(tok)
    except Exception:
        pass
    return ""


def _inject_csrf_bridge(raw: bytes, csrf_token: str) -> bytes:
    """Attach Assimilis's CSRF header & same-origin credentials on mutating client calls."""
    text = raw.decode("utf-8", errors="replace")
    shim = (
        '<script id="assimilis-higgsfield-bridge">(function(){'
        f'var T={json.dumps(csrf_token)};'
        'var _f=window.fetch;'
        'window.fetch=function(i,n){'
        'var opts=n?Object.assign({},n):{};'
        'var m=(opts.method||(i&&typeof i==="object"&&i.method)||"GET").toUpperCase();'
        'if(T&&m!=="GET"&&m!=="HEAD"&&m!=="OPTIONS"){var h=new Headers(opts.headers||(i&&i.headers)||undefined);if(!h.has("X-Hermes-CSRF-Token"))h.set("X-Hermes-CSRF-Token",T);opts.headers=h;}'
        'if(!opts.credentials)opts.credentials="same-origin";'
        'return _f.call(this,i,opts);};'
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
    safe_reason = html.escape(reason)
    page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open Higgsfield · Assimilis</title>
<style>
  :root{{--bg:#090b10;--card:#12151f;--line:#262d42;--fg:#eef2ff;--mut:#94a3b8;--acc:#f472b6;}}
  *{{box-sizing:border-box}}
  body{{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;
    background:radial-gradient(ellipse at 50% 0%,rgba(244,114,182,.14),transparent 60%),var(--bg);
    color:var(--fg);font:14px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}}
  .card{{max-width:620px;width:100%;background:var(--card);border:1px solid var(--line);
    border-radius:14px;padding:24px 26px;box-shadow:0 16px 48px rgba(0,0,0,.45)}}
  .tag{{display:inline-block;font:600 11px/1 ui-monospace,monospace;letter-spacing:.12em;
    text-transform:uppercase;color:var(--acc);border:1px solid rgba(244,114,182,.35);
    padding:4px 8px;border-radius:999px;margin-bottom:10px}}
  h1{{margin:0 0 8px;font-size:20px;font-weight:650}}
  p{{margin:0 0 14px;color:var(--mut)}}
  .reason{{background:rgba(244,114,182,.08);border-left:3px solid var(--acc);padding:10px 12px;
    border-radius:6px;color:var(--fg);margin-bottom:16px}}
  pre{{margin:0 0 16px;padding:12px 14px;background:#05070d;border:1px solid var(--line);
    border-radius:8px;overflow:auto;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;color:#f9a8d4}}
  button,a{{appearance:none;border:1px solid var(--line);background:#1a2030;color:var(--fg);
    padding:8px 14px;border-radius:8px;font:500 13px/1 inherit;text-decoration:none;cursor:pointer;margin-right:8px}}
  button.go{{background:rgba(244,114,182,.16);border-color:rgba(244,114,182,.5);color:#fce7f3}}
</style>
</head>
<body>
  <section class="card">
    <span class="tag">Open Higgsfield · AI Image &amp; Video Studio</span>
    <h1>Open Higgsfield is starting up or not built yet</h1>
    <p>Open Higgsfield runs on loopback behind Assimilis's one login with this server's platform key injected automatically (no Higgsfield account or key needed).</p>
    <div class="reason">{safe_reason}</div>
    <pre>sudo server/deployment/assimilis-open-higgsfield/install.sh</pre>
    <div>
      <button class="go" type="button" onclick="location.reload()">Retry</button>
      <a href="/sessions">Back to Assimilis</a>
    </div>
  </section>
</body>
</html>"""
    return page.encode("utf-8")


def _reply(handler, status_code: int, headers, body: bytes) -> bool:
    handler.send_response(status_code)
    for k, v in headers:
        handler.send_header(k, v)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("X-Frame-Options", "SAMEORIGIN")  # Assimilis Core/Canvas may frame it; nothing else
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(body)
    return True


def _target_path(handler, parsed=None) -> str:
    if parsed is not None:
        p = parsed.path or "/higgsfield"
        return f"{p}?{parsed.query}" if parsed.query else p
    raw = str(getattr(handler, "path", "/higgsfield") or "/higgsfield")
    if raw.startswith("/assimilis/higgsfield"):
        return raw[len("/assimilis"):]
    return raw


def handle(handler, method: str, parsed=None) -> bool:
    """Pass one authenticated request to Open Higgsfield's Next.js app and send its answer back."""
    method = str(method or "GET").upper()
    if not ensure_running(wait_seconds=12.0):
        return _reply(
            handler,
            503,
            [("Content-Type", "text/html; charset=utf-8")],
            _setup_page_html(
                f"Could not reach Open Higgsfield at http://{_host()}:{_port()}. "
                "Check `systemctl status assimilis-open-higgsfield.socket` or build components/open-higgsfield."
            ),
        )

    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        handler.close_connection = True
        return _reply(handler, 413, [("Content-Type", "text/plain; charset=utf-8")], b"Too large")
    body = handler.rfile.read(n) if n > 0 else None

    headers = {k: v for k, v in handler.headers.items() if k.lower() not in DROP_IN}
    headers["Host"] = handler.headers.get("Host") or f"{_host()}:{_port()}"  # Next.js Server Actions check Origin vs Host
    headers["Accept-Encoding"] = "identity"
    headers["Cookie"] = _cookie()

    target = _target_path(handler, parsed)
    conn = http.client.HTTPConnection(_host(), _port(), timeout=120)
    try:
        conn.request(method, target, body=body, headers=headers)
        res = conn.getresponse()
        data = res.read()
        out = [(k, v) for k, v in res.getheaders() if k.lower() not in DROP_OUT]
        ctype = str(res.getheader("Content-Type") or "").lower()
        if "text/html" in ctype and data:
            data = _inject_csrf_bridge(data, _csrf_token_for_handler(handler))
        return _reply(handler, res.status, out, data)
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Open Higgsfield proxy failed (%s %s): %s", method, target, exc)
        return _reply(
            handler,
            502,
            [("Content-Type", "text/html; charset=utf-8")],
            _setup_page_html(f"Open Higgsfield upstream error: {exc}"),
        )
    finally:
        conn.close()
