"""Quantgent Owner Workstation bridge for Assimilis telemetry and control."""
from __future__ import annotations

import http.client
import json
import logging
import socket
from typing import Any

logger = logging.getLogger(__name__)

SOCKET = "/run/assimilis-quantgent/http.sock"
ORIGIN = "https://elevedenbot.tech"
ACTIONS = frozenset(("start", "stop", "kill"))


class QuantgentUnixConnection(http.client.HTTPConnection):
    def connect(self) -> None:
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCKET)


def get_status() -> dict[str, Any]:
    """Fetch live status, active trading stats, and telemetry from Quantgent service."""
    connection = QuantgentUnixConnection("localhost", timeout=5)
    try:
        connection.request("GET", "/api/status", headers={"X-Assimilis-Owner": "1"})
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status != 200:
            return {"ok": False, "available": False, "error": f"Service returned HTTP {resp.status}"}
        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        data["available"] = True
        return data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.debug("Quantgent unix connection unavailable: %s", exc)
        return {"ok": False, "available": False, "error": "Quantgent service is not running or socket is unavailable."}
    finally:
        connection.close()


def post_control(action: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    """Execute control commands (start, stop, kill) on Quantgent."""
    if action not in ACTIONS:
        return {"ok": False, "error": f"Invalid Quantgent action: {action}"}

    connection = QuantgentUnixConnection("localhost", timeout=8)
    try:
        payload = json.dumps(body or {}).encode("utf-8")
        headers = {
            "X-Assimilis-Owner": "1",
            "Origin": ORIGIN,
            "Content-Type": "application/json",
        }
        connection.request("POST", f"/api/{action}", body=payload, headers=headers)
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status >= 400:
            try:
                err_data = json.loads(raw.decode("utf-8"))
                return {"ok": False, "error": err_data.get("error", f"HTTP {resp.status}")}
            except Exception:
                return {"ok": False, "error": f"HTTP {resp.status}"}

        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        data["available"] = True
        return data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.warning("Quantgent action %s failed: %s", action, exc)
        return {"ok": False, "error": f"Failed to execute {action}: {exc}"}
    finally:
        connection.close()
