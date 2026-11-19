#!/usr/bin/env python3
"""The agent's canvas & enterprise World CLI: read, tune, propose changes, and execute
enterprise domain operations across Assimilis World from anywhere on the server
(WhatsApp, Gmail, scheduled tasks, shell agents).

Canvas commands:
  world_canvas_cli.py list
  world_canvas_cli.py show [canvas-id]
  world_canvas_cli.py propose [canvas-id] --title "..." --reason "..." --file mutations.json
  world_canvas_cli.py patch [canvas-id] --file changes.json

Enterprise domain commands:
  world_canvas_cli.py erp --json '{"op": "state"}'
  world_canvas_cli.py hrms --json '{"op": "state"}'
  world_canvas_cli.py records --json '{"op": "list"}'
  world_canvas_cli.py superset --json '{"op": "sql_run", "sql": "SELECT * FROM erp_invoices"}'
  world_canvas_cli.py chatwoot --json '{"op": "report"}'
  world_canvas_cli.py messaging --json '{"op": "state"}'
  world_canvas_cli.py projects --json '{"op": "state"}'
  world_canvas_cli.py booking --json '{"op": "state"}'
  world_canvas_cli.py office --json '{"op": "xlsx", "sheet": "Sales", "rows": [["A", 1]]}'
  world_canvas_cli.py poster --json '{"op": "templates"}'
  world_canvas_cli.py report --json '{"op": "render", "title": "Monthly Board Pack"}'
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("ASSIMILIS_WEBUI", "http://127.0.0.1:8790")
OWNER = os.environ.get("ASSIMILIS_OWNER", "SHAKIRCREATOR")

DOMAIN_ENDPOINTS = {
    "canvas": "/api/world/canvas",
    "erp": "/api/world/erp",
    "hrms": "/api/world/hrms",
    "records": "/api/world/records",
    "superset": "/api/world/superset",
    "chatwoot": "/api/world/chatwoot",
    "messaging": "/api/world/messaging",
    "projects": "/api/world/projects",
    "booking": "/api/world/booking",
    "office": "/api/world/office",
    "poster": "/api/world/poster",
    "report": "/api/world/report",
    "seo": "/api/world/seo",
    "studio": "/api/world/studio",
    "workspace": "/api/world/workspace",
    "notebook": "/api/world/notebook",
    "promises": "/api/world/promises",
    "memory": "/api/world/memory",
    "main": "/api/world/main",
}


def call(body: dict, endpoint: str = "/api/world/canvas", base_url: str | None = None) -> dict:
    target_base = (base_url or os.environ.get("ASSIMILIS_WEBUI") or BASE).rstrip("/")
    owner_hdr = os.environ.get("ASSIMILIS_OWNER", OWNER)
    req = urllib.request.Request(
        target_base + endpoint,
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json", "X-Assimilis-Owner": owner_hdr},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            err_payload = json.loads(e.read().decode("utf-8") or "{}")
        except Exception:
            err_payload = {"error": str(e)}
        return err_payload | {"status": e.code}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument(
        "cmd",
        choices=["list", "show", "propose", "patch", "call", *DOMAIN_ENDPOINTS.keys()],
    )
    ap.add_argument("canvas", nargs="?", default="default")
    ap.add_argument("--title", default="Improvements")
    ap.add_argument("--reason", default="")
    ap.add_argument("--file")
    ap.add_argument("--json", dest="json_payload", default="")
    ap.add_argument("--op", default="")
    ap.add_argument("--base-url", default="")
    a = ap.parse_args(argv)

    def _load_payload() -> dict:
        if a.json_payload:
            return json.loads(a.json_payload)
        if a.file:
            with open(a.file, "r", encoding="utf-8") as fh:
                return json.load(fh)
        if a.op:
            return {"op": a.op}
        return json.load(sys.stdin)

    b_url = a.base_url or None
    if a.cmd == "list":
        out = call({"op": "list"}, base_url=b_url)
    elif a.cmd == "show":
        out = call({"op": "summary", "id": a.canvas}, base_url=b_url)
    elif a.cmd == "propose":
        out = call(
            {"op": "propose", "id": a.canvas, "title": a.title, "reason": a.reason, "mutations": _load_payload(), "by": "agent"},
            base_url=b_url,
        )
    elif a.cmd == "patch":
        out = call({"op": "patch", "id": a.canvas, "changes": _load_payload()}, base_url=b_url)
    elif a.cmd == "call":
        domain = a.canvas if a.canvas in DOMAIN_ENDPOINTS else "erp"
        payload = _load_payload()
        if a.op and "op" not in payload:
            payload["op"] = a.op
        out = call(payload, endpoint=DOMAIN_ENDPOINTS[domain], base_url=b_url)
    else:
        endpoint = DOMAIN_ENDPOINTS[a.cmd]
        if a.json_payload or a.file or a.op:
            payload = _load_payload()
            if a.op and "op" not in payload:
                payload["op"] = a.op
        elif a.canvas and a.canvas != "default" and a.canvas.strip().startswith("{"):
            payload = json.loads(a.canvas)
        elif a.canvas and a.canvas != "default":
            payload = {"op": a.canvas}
        else:
            payload = {"op": "state"}
        out = call(payload, endpoint=endpoint, base_url=b_url)

    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0 if not out.get("error") else 1


if __name__ == "__main__":
    sys.exit(main())
