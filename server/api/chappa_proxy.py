"""Assimilis Chappa V2 Proxy & Communication Layer — standalone Cybersecurity Agent at /chappa-v2/.

Auto-spawns local ``wearecyberrock/chappa-v2`` (127.0.0.1:7480) on demand,
proxies HTTP + live SSE events behind Assimilis's one login, and exposes
Python bridge functions for Delegation Hub & the native ``chappa_agent``
Hermes plugin.
"""
from __future__ import annotations

import atexit
import http.client
import json
import logging
import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

CHAPPA_PREFIX = "/chappa-v2"
HOST = os.getenv("ASSIMILIS_CHAPPA_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_CHAPPA_PORT", "7480"))
TIMEOUT = 60
MAX_BODY = 16 * 1024 * 1024
MAX_RESPONSE = 32 * 1024 * 1024

_HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "trailers", "transfer-encoding", "upgrade",
})
_DROP_IN = _HOP_HEADERS | {"host", "cookie", "authorization", "accept-encoding", "content-length", "x-hermes-csrf-token"}
_DROP_OUT = _HOP_HEADERS | {
    "set-cookie", "content-length", "content-encoding",
    "content-security-policy", "content-security-policy-report-only", "x-frame-options",
}

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None


def _chappa_dir() -> Path | None:
    custom = os.environ.get("ASSIMILIS_CHAPPA_DIR", "").strip()
    candidates = [
        Path(custom) if custom else None,
        Path(__file__).resolve().parents[3] / "chappa-v2",
        Path(__file__).resolve().parents[2] / "components" / "chappa-v2",
        Path.home() / "wearecyberrock" / "chappa-v2",
    ]
    for p in candidates:
        if p and (p / "chappa_server.py").is_file():
            return p
    return None


def _tcp_listening(host: str | None = None, port: int | None = None, timeout: float = 0.25) -> bool:
    h = HOST if host is None else host
    p = PORT if port is None else port
    try:
        with socket.create_connection((h, p), timeout=timeout):
            return True
    except OSError:
        return False


def _stop_spawned() -> None:
    global _SPAWNED_PROC
    proc = _SPAWNED_PROC
    _SPAWNED_PROC = None
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()


atexit.register(_stop_spawned)


def ensure_running() -> bool:
    global _SPAWNED_PROC
    if _tcp_listening():
        return True
    cdir = _chappa_dir()
    if not cdir:
        return False
    with _SPAWN_LOCK:
        if _tcp_listening():
            return True
        if _SPAWNED_PROC and _SPAWNED_PROC.poll() is None:
            for _ in range(25):
                if _tcp_listening():
                    return True
                time.sleep(0.15)
            return _tcp_listening()
        env = os.environ.copy()
        env["CHAPPA_HOST"] = HOST
        env["CHAPPA_PORT"] = str(PORT)
        webui_port = os.environ.get("HERMES_WEBUI_PORT", "8642")
        env.setdefault("ASSIMILIS_URL", f"http://127.0.0.1:{webui_port}")
        _SPAWNED_PROC = subprocess.Popen(
            [sys.executable, str(cdir / "chappa_server.py")],
            cwd=str(cdir),
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        for _ in range(35):
            if _tcp_listening():
                return True
            if _SPAWNED_PROC.poll() is not None:
                return False
            time.sleep(0.15)
        return _tcp_listening()


def _rpc(method: str, path: str, payload: dict[str, Any] | None = None, timeout: float = 15.0) -> dict[str, Any]:
    if not ensure_running():
        return {"ok": False, "error": "Chappa V2 runtime not found"}
    try:
        conn = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
        body = json.dumps(payload) if payload is not None else None
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        conn.request(method, path, body=body, headers=headers)
        resp = conn.getresponse()
        raw = resp.read().decode("utf-8", errors="replace")
        conn.close()
        data = json.loads(raw)
        return data if isinstance(data, dict) else {"ok": False, "error": "Invalid JSON response"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def status() -> dict[str, Any]:
    cdir = _chappa_dir()
    running = _tcp_listening()
    remote = _rpc("GET", "/api/chappa/status", timeout=2.0) if running else {}
    return {
        "available": bool(running or cdir),
        "running": running,
        "installed": bool(cdir),
        "dir": str(cdir) if cdir else "",
        "url": f"{CHAPPA_PREFIX}/",
        "embed_url": f"{CHAPPA_PREFIX}/embed",
        "mask_state": remote.get("mask_state", "IDLE"),
        "active_target": remote.get("active_target", ""),
        "open_alerts": remote.get("open_alerts", 0),
        "findings_count": remote.get("findings_count", 0),
        "workflows_count": remote.get("workflows_count", 0),
        "pins_count": remote.get("pins_count", 0),
        "services": remote.get("services", {}),
        "bridges": remote.get("bridges", {}),
    }


def delegate_task(task: str, *, target: str = "", model: str = "") -> dict[str, Any]:
    return _rpc("POST", "/api/chappa/chat", {"message": task, "target": target, "model": model, "source": "assimilis"})


def triage_alert(title: str, *, target: str = "", severity: str = "medium", lat: float | None = None, lon: float | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {"title": title, "target": target, "severity": severity, "source": "assimilis"}
    if lat is not None and lon is not None:
        body["lat"] = lat
        body["lon"] = lon
    return _rpc("POST", "/api/chappa/vigil/triage", body)


def focus_globe(lat: float, lon: float, label: str = "TARGET") -> dict[str, Any]:
    return _rpc("POST", "/api/chappa/globe/focus", {"lat": lat, "lon": lon, "label": label})


def defensive_check(host: str) -> dict[str, Any]:
    return _rpc("POST", "/api/chappa/telemetry/check", {"host": host})


def list_vigil_workflows() -> dict[str, Any]:
    return _rpc("GET", "/api/chappa/vigil/workflows")


def list_vigil_findings() -> dict[str, Any]:
    return _rpc("GET", "/api/chappa/vigil/findings")


def proxy_http(handler: Any, method: str, parsed: Any) -> None:
    if parsed.path == CHAPPA_PREFIX:
        handler.send_response(302)
        handler.send_header("Location", CHAPPA_PREFIX + "/")
        handler.end_headers()
        return

    if not ensure_running():
        raw = json.dumps({"ok": False, "error": "Chappa V2 is not running or not installed"}).encode("utf-8")
        handler.send_response(503)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(raw)))
        handler.end_headers()
        handler.wfile.write(raw)
        return

    rel = parsed.path[len(CHAPPA_PREFIX):] or "/"
    if not rel.startswith("/"):
        rel = "/" + rel
    target_path = rel + (f"?{parsed.query}" if parsed.query else "")

    # Pass-through streaming for live SSE /api/chappa/events
    if rel == "/api/chappa/events" and method == "GET":
        try:
            conn = http.client.HTTPConnection(HOST, PORT, timeout=60)
            conn.request("GET", target_path, headers={"Accept": "text/event-stream", "X-Forwarded-Prefix": CHAPPA_PREFIX})
            resp = conn.getresponse()
            handler.send_response(resp.status)
            handler.send_header("Content-Type", "text/event-stream")
            handler.send_header("Cache-Control", "no-cache")
            handler.send_header("Connection", "close")
            handler.end_headers()
            while True:
                line = resp.readline()
                if not line:
                    break
                handler.wfile.write(line)
                handler.wfile.flush()
            conn.close()
        except Exception:
            pass
        return

    body_bytes: bytes | None = None
    if method in ("POST", "PUT", "PATCH", "DELETE"):
        clen = int(handler.headers.get("Content-Length") or "0")
        if clen > MAX_BODY:
            handler.send_error(413, "Request too large")
            return
        if clen > 0:
            body_bytes = handler.rfile.read(clen)
        elif method in ("POST", "PUT", "PATCH"):
            body_bytes = b""

    headers_in = {k: v for k, v in handler.headers.items() if k.lower() not in _DROP_IN}
    headers_in["X-Forwarded-Prefix"] = CHAPPA_PREFIX
    try:
        conn = http.client.HTTPConnection(HOST, PORT, timeout=TIMEOUT)
        conn.request(method, target_path, body=body_bytes, headers=headers_in)
        resp = conn.getresponse()
        data = resp.read(MAX_RESPONSE)
        handler.send_response(resp.status)
        for k, v in resp.getheaders():
            if k.lower() not in _DROP_OUT:
                handler.send_header(k, v)
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(data)
        conn.close()
    except Exception as exc:
        logger.warning("chappa_proxy error: %s", exc)
        err = json.dumps({"ok": False, "error": str(exc)}).encode("utf-8")
        handler.send_response(502)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(err)))
        handler.end_headers()
        handler.wfile.write(err)
