#!/usr/bin/env python3
"""The agent link from the server's agent (Hermes): see the owner's devices and send them commands.

    python3 device_link_cli.py devices
    python3 device_link_cli.py send <device> open_url https://youtube.com
    python3 device_link_cli.py send <device> notify "Your report is ready"
    python3 device_link_cli.py send <device> shell "dir C:\\Users"      # always waits for the owner's OK on that device
    python3 device_link_cli.py wait <message id>                        # waits up to 2 minutes for the result

Commands wait for the owner's OK on the device (Ask mode, the default). Running a program always asks, even in
Auto. Talks to the local World server like world_canvas_cli.py (same owner header).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("ASSIMILIS_WEBUI", "http://127.0.0.1:8790")
OWNER = os.environ.get("ASSIMILIS_OWNER", "SHAKIRCREATOR")
PAYLOAD_KEY = {"chat": "text", "open_url": "url", "open_path": "path", "shell": "command", "notify": "text", "ask": "text", "status": "text"}


def call(body):
    req = urllib.request.Request(BASE + "/api/device-link", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Assimilis-Owner": OWNER})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode() or "{}") | {"status": e.code}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["devices", "send", "inbox", "wait"])
    ap.add_argument("args", nargs="*")
    a = ap.parse_args(argv)
    if a.cmd == "devices":
        out = call({"op": "list"})
    elif a.cmd == "inbox":
        out = call({"op": "poll", "device": "server"})
    elif a.cmd == "send":
        if len(a.args) < 2:
            ap.error("send <device> <kind> [text]")
        device, kind, text = a.args[0], a.args[1], " ".join(a.args[2:])
        out = call({"op": "send", "from": "server", "to": device, "kind": kind,
                    "payload": {PAYLOAD_KEY.get(kind, "text"): text}})
    else:
        if not a.args:
            ap.error("wait <message id>")
        until = time.time() + 120
        while True:
            out = call({"op": "get", "id": a.args[0]})
            state = (out.get("message") or {}).get("state")
            if state in ("done", "failed", "declined") or out.get("error") or time.time() > until:
                break
            time.sleep(3)
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0 if not out.get("error") else 1


if __name__ == "__main__":
    sys.exit(main())
