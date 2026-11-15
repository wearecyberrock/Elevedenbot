"""Full Auto: one switch for the whole of Assimilis (owner, 2026-11-15).

On: the agent's tool approvals are off (``approvals.mode: off`` in the active profile's config.yaml), every linked
device runs commands without asking (the device link reports ``full_auto``), and Jarvis on the desktop does
everything without asking. Off: the approval mode the owner had before comes back.

Never bypassed: the stop controls, and the agent's hard blocks for destructive commands.
"""
from __future__ import annotations

import json
import threading
from pathlib import Path

from api import config as cfg

_LOCK = threading.Lock()


def _file() -> Path:
    return Path(cfg.STATE_DIR) / "full_auto.json"


def _read() -> dict:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def is_on() -> bool:
    return bool(_read().get("enabled"))


def state() -> dict:
    return {"enabled": is_on(), "approval_mode": _approval_mode()}


def _approval_mode() -> str:
    data = cfg._load_yaml_config_file(cfg._get_config_path())
    a = data.get("approvals") if isinstance(data, dict) else None
    return str((a or {}).get("mode") or "manual") if isinstance(a, dict) else "manual"


def set_enabled(enabled: bool) -> dict:
    enabled = bool(enabled)
    with _LOCK:
        saved = _read()
        path = cfg._get_config_path()
        with cfg._cfg_lock:
            data = cfg._load_yaml_config_file(path)
            if not isinstance(data, dict):
                data = {}
            approvals = dict(data.get("approvals")) if isinstance(data.get("approvals"), dict) else {}
            if enabled:
                if not saved.get("enabled"):
                    saved["prev_mode"] = str(approvals.get("mode") or "manual")
                approvals["mode"] = "off"
            else:
                prev = str(saved.get("prev_mode") or "manual")
                approvals["mode"] = prev if prev in {"manual", "smart"} else "manual"
            data["approvals"] = approvals
            cfg._save_yaml_config_file(path, data)
        cfg.reload_config()
        saved["enabled"] = enabled
        _file().parent.mkdir(parents=True, exist_ok=True)
        tmp = _file().with_suffix(".tmp")
        tmp.write_text(json.dumps(saved), encoding="utf-8")
        tmp.replace(_file())
    return state()


def handle(method: str, body: dict | None) -> tuple[dict, int]:
    if method == "GET":
        return state(), 200
    if not isinstance(body, dict) or not isinstance(body.get("enabled"), bool):
        return {"error": "send {\"enabled\": true|false}"}, 400
    return set_enabled(body["enabled"]), 200
