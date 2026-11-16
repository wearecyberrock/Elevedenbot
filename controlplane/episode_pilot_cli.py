#!/usr/bin/env python3
"""The Phase J episode pilot, read-only, for the server's agent (Hermes) and the owner.

    python3 episode_pilot_cli.py list               # every pilot episode, newest first
    python3 episode_pilot_cli.py status <episode>   # stage, the decision it waits for, the job running on the Mac
    python3 episode_pilot_cli.py report <episode>   # hands-on minutes, revisions, AI and server cost, comparisons

Decisions (topic, recorded, cut, publish) are Darnell's and are made only on his Mac with the episode bridge; this
tool cannot make them. Talks to the local World server like device_link_cli.py (same owner header).
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("ASSIMILIS_WEBUI", "http://127.0.0.1:8790")
OWNER = os.environ.get("ASSIMILIS_OWNER", "SHAKIRCREATOR")


def call(body):
    req = urllib.request.Request(BASE + "/api/episode-pilot", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Assimilis-Owner": OWNER})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode() or "{}") | {"status": e.code}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["list", "status", "report"])
    ap.add_argument("episode", nargs="?")
    a = ap.parse_args(argv)
    if a.cmd != "list" and not a.episode:
        ap.error(f"{a.cmd} <episode id>")
    out = call({"op": a.cmd} if a.cmd == "list" else {"op": a.cmd, "episode": a.episode})
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0 if not out.get("error") else 1


if __name__ == "__main__":
    sys.exit(main())
