"""Tool handlers bridging Hermes/Assimilis to Chappa V2 via chappa_proxy."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

_SERVER_DIR = Path(__file__).resolve().parents[2]
if str(_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVER_DIR))

from api import chappa_proxy  # noqa: E402


def chappa_status(args: dict[str, Any], **_kw: Any) -> str:
    return json.dumps(chappa_proxy.status(), indent=2)


def chappa_triage(args: dict[str, Any], **_kw: Any) -> str:
    res = chappa_proxy.triage_alert(
        str(args.get("title") or "Defensive Alert"),
        target=str(args.get("target") or ""),
        severity=str(args.get("severity") or "medium"),
        lat=args.get("lat"),
        lon=args.get("lon"),
    )
    return json.dumps(res, indent=2)


def chappa_globe_focus(args: dict[str, Any], **_kw: Any) -> str:
    res = chappa_proxy.focus_globe(
        float(args.get("lat", 18.0179)),
        float(args.get("lon", -76.8099)),
        str(args.get("label") or "TARGET"),
    )
    return json.dumps(res, indent=2)


def chappa_defensive_check(args: dict[str, Any], **_kw: Any) -> str:
    res = chappa_proxy.defensive_check(str(args.get("host") or ""))
    return json.dumps(res, indent=2)


def chappa_vigil_workflows(args: dict[str, Any], **_kw: Any) -> str:
    return json.dumps(chappa_proxy.list_vigil_workflows(), indent=2)


def chappa_vigil_findings(args: dict[str, Any], **_kw: Any) -> str:
    return json.dumps(chappa_proxy.list_vigil_findings(), indent=2)
