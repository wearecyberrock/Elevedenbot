"""Read live background component-build status written by scripts/build_components.py.

Used by agent proxies (OpenMausBot, Hermes WebUI, Open Design, T3 Code, OpenCode)
to show an auto-refreshing "Building <Agent>…" page instead of a dead "not built"
error while first-run background builds are in progress.
"""
from __future__ import annotations

import html
import json
import os
from pathlib import Path
from typing import Any

_REPO_ROOT = Path(__file__).resolve().parents[2]


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        try:
            import ctypes
            handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
            if not handle:
                return False
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


def _status_file() -> Path:
    raw = os.environ.get("ASSIMILIS_DATA_DIR") or os.environ.get("ASSIMILIS_HOME")
    base = Path(raw) if raw else (_REPO_ROOT / "data")
    return base / "logs" / "component_builds.json"


def get_component_build_state(component: str) -> dict[str, Any] | None:
    """Return active build state dict for `component` if a build is currently running/queued."""
    fp = _status_file()
    if not fp.is_file():
        return None
    try:
        data = json.loads(fp.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(data, dict) or not data.get("running"):
        return None
    pid = int(data.get("pid") or 0)
    if pid and not _pid_alive(pid):
        return None
    comp = (data.get("components") or {}).get(component)
    if not isinstance(comp, dict):
        return None
    st = str(comp.get("status") or "").lower()
    if st in ("building", "pending"):
        return comp
    return None


def building_page_if_active(component: str, title: str) -> bytes | None:
    """Return an auto-refreshing 'Building ...' HTML page if `component` is currently being built."""
    state = get_component_build_state(component)
    if state is None:
        return None
    st = str(state.get("status") or "building").lower()
    msg = str(state.get("message") or f"Building {title}…")
    safe_title = html.escape(title)
    safe_msg = html.escape(msg)
    badge = "Building now" if st == "building" else "Queued for build"
    page = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="4">
  <title>{safe_title} · Building — Assimilis</title>
  <style>
    body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1018;color:#eef2ff;
      font:14px/1.55 Inter,system-ui,-apple-system,sans-serif}}
    .card{{max-width:520px;padding:24px 26px;border:1px solid #263147;border-radius:14px;
      background:#141a26;box-shadow:0 18px 48px rgba(0,0,0,.45)}}
    .pill{{display:inline-flex;align-items:center;gap:8px;font:600 11px/1 ui-monospace,monospace;
      letter-spacing:.1em;text-transform:uppercase;color:#7dd3fc;border:1px solid rgba(125,211,252,.35);
      padding:5px 10px;border-radius:999px;margin-bottom:12px}}
    .dot{{width:8px;height:8px;border-radius:50%;background:#38bdf8;animation:pulse 1.2s ease-in-out infinite}}
    @keyframes pulse{{0%,100%{{opacity:.35;transform:scale(.9)}}50%{{opacity:1;transform:scale(1.15)}}}}
    h1{{margin:0 0 8px;font-size:19px}}
    p{{margin:0 0 12px;color:#9aa7bd}}
    .msg{{background:rgba(56,189,248,.08);border-left:3px solid #38bdf8;padding:10px 12px;border-radius:6px;
      color:#dbeafe;margin-bottom:14px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}}
    button{{padding:8px 14px;border-radius:8px;border:1px solid #38bdf8;background:rgba(56,189,248,.16);
      color:#e0f2fe;cursor:pointer;font:inherit}}
  </style>
</head>
<body>
  <div class="card">
    <span class="pill"><span class="dot"></span>{badge}</span>
    <h1>{safe_title} is building…</h1>
    <p>Assimilis is compiling this bundled agent in the background. This page refreshes automatically when ready.</p>
    <div class="msg">{safe_msg}</div>
    <button onclick="location.reload()">Check now</button>
  </div>
</body>
</html>"""
    return page.encode("utf-8")
