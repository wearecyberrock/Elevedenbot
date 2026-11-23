"""The World manager (plan step 3, MPU): what is running on this machine, what it costs, and switches.

* status: the machine (memory, load, disk), every Assimilis service (state, memory, CPU time), the linked devices,
  and warnings when the memory budget is passed, naming what could be put to sleep first.
* start / stop: only for services that are not critical. The WebUI, the sign-in gate, accounts and the WhatsApp hub
  can never be stopped from here.
* Works on the VPS (systemd) and in Docker (no systemd: it reports this machine only).

Settings in <STATE_DIR>/world_manager.json: {"memory_budget_pct": 85, "keep_warm": [...], "critical": [...]}.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

UNIT_RE = re.compile(r"^assimilis-[a-z0-9@._-]{1,60}\.service$")
CRITICAL = {"assimilis-webui.service", "assimilis-webui-gate.service", "assimilis-shared-auth.service",
            "assimilis-accounts.service", "assimilis-wahgwan-link.service"}
DEFAULTS = {"memory_budget_pct": 85, "keep_warm": [], "critical": sorted(CRITICAL)}


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_MANAGER_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def settings() -> dict:
    try:
        saved = json.loads((_state_dir() / "world_manager.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        saved = {}
    out = dict(DEFAULTS)
    if isinstance(saved.get("memory_budget_pct"), (int, float)) and 30 <= saved["memory_budget_pct"] <= 98:
        out["memory_budget_pct"] = int(saved["memory_budget_pct"])
    if isinstance(saved.get("keep_warm"), list):
        out["keep_warm"] = [u for u in saved["keep_warm"] if isinstance(u, str) and UNIT_RE.match(u)][:40]
    out["critical"] = sorted(CRITICAL | {u for u in saved.get("critical") or [] if isinstance(u, str) and UNIT_RE.match(u)})
    return out


def _meminfo() -> dict:
    info = {}
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            key, _, rest = line.partition(":")
            info[key] = int(rest.strip().split()[0]) * 1024
    except (OSError, ValueError, IndexError):
        pass
    total = info.get("MemTotal", 0)
    avail = info.get("MemAvailable", 0)
    if not total:
        # No /proc: a Mac, where Assimilis runs by itself as the desktop app. Ask the system another way.
        try:
            total = int(os.sysconf("SC_PHYS_PAGES")) * int(os.sysconf("SC_PAGE_SIZE"))
        except (ValueError, OSError, AttributeError):
            total = 0
        avail = _vm_stat_available()
        if total and not avail:      # the size is known but not how much is free: say so, don't call it full
            return {"total": total, "available": None, "used_pct": None}
    return {"total": total, "available": avail, "used_pct": round(100 * (total - avail) / total, 1) if total else None}


def _vm_stat_available() -> int:
    """Memory a Mac can hand out now, from vm_stat: free, inactive, speculative and purgeable pages. 0 if unknown."""
    if not shutil.which("vm_stat"):
        return 0
    try:
        out = subprocess.run(["vm_stat"], capture_output=True, text=True, timeout=5, check=False).stdout
    except (OSError, subprocess.SubprocessError):
        return 0
    size = re.search(r"page size of (\d+) bytes", out)
    pages = 0
    for name in ("Pages free", "Pages inactive", "Pages speculative", "Pages purgeable"):
        m = re.search(r"^" + name + r":\s+(\d+)", out, re.M)
        pages += int(m.group(1)) if m else 0
    return pages * int(size.group(1)) if size else 0


def _uptime_seconds() -> int | None:
    try:
        raw = Path("/proc/uptime").read_text(encoding="utf-8").split()[0]
        return max(0, int(float(raw)))
    except (OSError, ValueError, IndexError):
        pass
    if shutil.which("sysctl"):       # a Mac: when it started, from the kernel
        try:
            out = subprocess.run(["sysctl", "-n", "kern.boottime"], capture_output=True, text=True, timeout=5, check=False).stdout
            m = re.search(r"sec = (\d+)", out)
            if m:
                return max(0, int(time.time()) - int(m.group(1)))
        except (OSError, subprocess.SubprocessError):
            pass
    return None


def machine() -> dict:
    load = os.getloadavg() if hasattr(os, "getloadavg") else (0.0, 0.0, 0.0)
    try:
        du = shutil.disk_usage(str(_state_dir()))
        disk = {"total": du.total, "free": du.free, "used_pct": round(100 * du.used / du.total, 1)}
    except OSError:
        disk = {}
    hostname = ""
    try:
        hostname = os.uname().nodename if hasattr(os, "uname") else ""
    except OSError:
        hostname = ""
    return {"memory": _meminfo(), "load": [round(x, 2) for x in load], "cpus": os.cpu_count() or 1, "disk": disk,
            "uptime_s": _uptime_seconds(), "hostname": hostname,
            "systemd": shutil.which("systemctl") is not None and Path("/run/systemd/system").exists()}


def _run(args: list[str], timeout: int = 10) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def services() -> list[dict]:
    if not machine()["systemd"]:
        return []
    names = []
    for line in _run(["systemctl", "list-units", "assimilis-*", "--all", "--type=service", "--no-legend", "--plain"]).splitlines():
        unit = line.split()[0] if line.split() else ""
        if UNIT_RE.match(unit):
            names.append(unit)
    out = []
    crit = set(settings()["critical"])
    for unit in names[:60]:
        props = {}
        for line in _run(["systemctl", "show", unit, "-p", "ActiveState,SubState,Description,MemoryCurrent,CPUUsageNSec,ActiveEnterTimestampMonotonic"]).splitlines():
            k, _, v = line.partition("=")
            props[k] = v
        mem = props.get("MemoryCurrent", "")
        cpu = props.get("CPUUsageNSec", "")
        out.append({
            "unit": unit, "description": props.get("Description", "")[:120],
            "active": props.get("ActiveState", ""), "sub": props.get("SubState", ""),
            "memory": int(mem) if mem.isdigit() else None,
            "cpu_seconds": round(int(cpu) / 1e9, 1) if cpu.isdigit() else None,
            "critical": unit in crit,
        })
    return out


def status() -> tuple[dict, int]:
    m = machine()
    svcs = services()
    cfg = settings()
    alerts = []
    used = m["memory"].get("used_pct")
    if used is not None and used >= cfg["memory_budget_pct"]:
        sleepers = sorted((s for s in svcs if s["active"] == "active" and not s["critical"] and s["unit"] not in cfg["keep_warm"] and s["memory"]),
                          key=lambda s: -s["memory"])[:3]
        alerts.append({"kind": "memory", "text": f"Memory is {used}% used (budget {cfg['memory_budget_pct']}%).",
                       "suggest": [s["unit"] for s in sleepers]})
    if m["disk"].get("used_pct", 0) >= 90:
        alerts.append({"kind": "disk", "text": f"Disk is {m['disk']['used_pct']}% full.", "suggest": []})
    failed = [s["unit"] for s in svcs if s["active"] == "failed"]
    if failed:
        alerts.append({"kind": "failed", "text": "Stopped by an error: " + ", ".join(failed), "suggest": failed})
    try:
        from api import device_link
        devices = device_link.list_devices()[0]["devices"]
    except Exception:
        devices = []
    return {"machine": m, "services": svcs, "devices": devices, "alerts": alerts, "settings": cfg, "at": time.time()}, 200


def control(body: dict) -> tuple[dict, int]:
    unit = str(body.get("unit") or "")
    action = str(body.get("action") or "")
    if action not in {"start", "stop", "restart"}:
        return {"error": "action is start, stop or restart"}, 400
    if not UNIT_RE.match(unit):
        return {"error": "not an Assimilis service"}, 400
    if action == "stop" and unit in set(settings()["critical"]):
        return {"error": f"{unit} keeps Assimilis running and cannot be stopped from here"}, 403
    if not machine()["systemd"]:
        return {"error": "this machine has no systemd (Docker): services are managed by Docker"}, 400
    known = {s["unit"] for s in services()}
    if unit not in known:
        return {"error": "no such service on this machine"}, 404
    try:
        proc = subprocess.run(["systemctl", action, unit], capture_output=True, text=True, timeout=60, check=False)
    except (OSError, subprocess.SubprocessError) as exc:
        return {"error": str(exc)}, 500
    if proc.returncode != 0:
        return {"error": (proc.stderr or proc.stdout or "systemctl failed").strip()[:400]}, 500
    return {"ok": True, "unit": unit, "action": action}, 200


def save_settings(body: dict) -> tuple[dict, int]:
    cfg = settings()
    if "memory_budget_pct" in body:
        v = body["memory_budget_pct"]
        if not isinstance(v, (int, float)) or not 30 <= v <= 98:
            return {"error": "memory budget is 30-98%"}, 400
        cfg["memory_budget_pct"] = int(v)
    if "keep_warm" in body:
        if not isinstance(body["keep_warm"], list) or not all(isinstance(u, str) and UNIT_RE.match(u) for u in body["keep_warm"]):
            return {"error": "keep_warm is a list of Assimilis services"}, 400
        cfg["keep_warm"] = body["keep_warm"][:40]
    path = _state_dir() / "world_manager.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"memory_budget_pct": cfg["memory_budget_pct"], "keep_warm": cfg["keep_warm"]}), encoding="utf-8")
    return {"ok": True, "settings": cfg}, 200


def handle(body) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op == "status":
        return status()
    if op == "control":
        return control(body)
    if op == "settings":
        return save_settings(body)
    return {"error": "Unknown op"}, 400
