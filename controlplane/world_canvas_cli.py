#!/usr/bin/env python3
"""The agent's canvas tool: read, tune and propose changes to Assimilis World canvases from anywhere on the server
(WhatsApp, Gmail, scheduled tasks). It talks to the local Assimilis web server as the owner (loopback only).

  world_canvas_cli.py list
  world_canvas_cli.py show [canvas-id]
  world_canvas_cli.py propose [canvas-id] --title "..." --reason "..." --file mutations.json
  world_canvas_cli.py patch [canvas-id] --file changes.json        # [{"id": "obj-…", "set": {"title": "…"}}]
"""
import argparse
import json
import os
import sys
import urllib.request

BASE = os.environ.get("ASSIMILIS_WEBUI", "http://127.0.0.1:8790")
OWNER = os.environ.get("ASSIMILIS_OWNER", "SHAKIRCREATOR")


def call(body):
    req = urllib.request.Request(BASE + "/api/world/canvas", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Assimilis-Owner": OWNER})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode() or "{}") | {"status": e.code}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["list", "show", "propose", "patch"])
    ap.add_argument("canvas", nargs="?", default="default")
    ap.add_argument("--title", default="Improvements")
    ap.add_argument("--reason", default="")
    ap.add_argument("--file")
    a = ap.parse_args(argv)
    load = lambda: json.load(open(a.file)) if a.file else json.load(sys.stdin)
    if a.cmd == "list":
        out = call({"op": "list"})
    elif a.cmd == "show":
        out = call({"op": "summary", "id": a.canvas})
    elif a.cmd == "propose":
        out = call({"op": "propose", "id": a.canvas, "title": a.title, "reason": a.reason, "mutations": load(), "by": "agent"})
    else:
        out = call({"op": "patch", "id": a.canvas, "changes": load()})
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0 if not out.get("error") else 1


if __name__ == "__main__":
    sys.exit(main())
