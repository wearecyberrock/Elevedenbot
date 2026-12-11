"""Pre-warm and cleanly stop bundled Desktop agent servers on Assimilis startup.

Keeps VPS deployments unaffected (systemd sockets handle activation when no desktop
auto-spawn is needed), while ensuring on Desktop / source-folder runs that
OpenCode, OpenMausBot, T3 Code, Open Design, and Hermes WebUI are already warm
and listening out of the box when Assimilis World opens.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any

logger = logging.getLogger(__name__)

_STARTED_LOCK = threading.Lock()
_WARM_STARTED = False
_LAST_REPORT: dict[str, str] = {}


def _is_enabled() -> bool:
    raw = os.environ.get("ASSIMILIS_PREWARM_AGENTS", "").strip().lower()
    if raw in ("0", "false", "no", "off"):
        return False
    if raw in ("1", "true", "yes", "on"):
        return True
    # Default on Desktop / Windows; skip on headless Linux systemd hosts where units exist.
    if os.name == "nt":
        return True
    if os.environ.get("ASSIMILIS_DESKTOP", "").strip().lower() in ("1", "true", "yes"):
        return True
    systemd_sock = Path("/run/systemd/system")
    if not systemd_sock.is_dir():
        return True
    return not Path("/etc/systemd/system/assimilis-code.socket").exists()


def prewarm_all_agents() -> dict[str, str]:
    """Warm every built bundled agent server concurrently and return status summary."""
    results: dict[str, str] = {}

    def _warm_opencode() -> tuple[str, str]:
        from api import opencode_proxy
        ok = opencode_proxy.ensure_local_server()
        return "opencode", ("ready" if ok else "unavailable")

    def _warm_openmausbot() -> tuple[str, str]:
        from api import openmausbot_proxy
        ok, reason = openmausbot_proxy.ensure_local_server()
        return "openmausbot", ("ready" if ok else reason)

    def _warm_t3code() -> tuple[str, str]:
        from api import t3code_proxy
        ok, reason = t3code_proxy.ensure_local_server()
        return "t3code", ("ready" if ok else reason)

    def _warm_opendesign() -> tuple[str, str]:
        from api import opendesign_proxy
        ok = opendesign_proxy.ensure_running(60.0)
        return "opendesign", ("ready" if ok else "unavailable")

    def _warm_hermes_ui() -> tuple[str, str]:
        from api import hermes_webui_proxy
        ok, reason = hermes_webui_proxy.ensure_local_server()
        return "hermes-ui", ("ready" if ok else reason)

    tasks = (
        ("opencode", _warm_opencode),
        ("openmausbot", _warm_openmausbot),
        ("t3code", _warm_t3code),
        ("opendesign", _warm_opendesign),
        ("hermes-ui", _warm_hermes_ui),
    )

    with ThreadPoolExecutor(max_workers=len(tasks), thread_name_prefix="assimilis-warm") as pool:
        futures = [pool.submit(fn) for _name, fn in tasks]
        for name, fut in zip((t[0] for t in tasks), futures):
            try:
                k, st = fut.result(timeout=60)
                results[k] = st
            except Exception as exc:
                results[name] = f"error: {exc}"

    with _STARTED_LOCK:
        _LAST_REPORT.clear()
        _LAST_REPORT.update(results)
    return results


def start_prewarm_thread() -> bool:
    """Launch background agent pre-warming once when enabled. Returns True if started."""
    global _WARM_STARTED
    if not _is_enabled():
        return False
    with _STARTED_LOCK:
        if _WARM_STARTED:
            return False
        _WARM_STARTED = True

    def _runner() -> None:
        t0 = time.monotonic()
        try:
            rep = prewarm_all_agents()
            ready = [k for k, v in rep.items() if v == "ready"]
            not_ready = {k: v for k, v in rep.items() if v != "ready"}
            dur = round(time.monotonic() - t0, 1)
            if ready:
                print(f"[ok] Bundled agents warm ({dur}s): {', '.join(ready)}", flush=True)
            if not_ready:
                print(f"[!!] Agents not warmed: {not_ready}", flush=True)
        except Exception as exc:
            logger.debug("Agent prewarm failed: %s", exc, exc_info=True)

    threading.Thread(target=_runner, name="assimilis-agent-prewarm", daemon=True).start()
    return True


def stop_all_spawned() -> None:
    """Stop any auto-spawned bundled agent child processes cleanly on server shutdown."""
    for mod_name, fn_name in (
        ("api.opencode_proxy", "_cleanup_local_proc"),
        ("api.openmausbot_proxy", "_cleanup_proc"),
        ("api.opendesign_proxy", "_stop_spawned"),
        ("api.t3code_proxy", "_stop_spawned"),
        ("api.hermes_webui_proxy", "_cleanup_proc"),
    ):
        try:
            mod = __import__(mod_name, fromlist=[fn_name])
            fn = getattr(mod, fn_name, None)
            if callable(fn):
                fn()
        except Exception:
            pass
