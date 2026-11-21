#!/usr/bin/env python3
"""Native web interface backed directly by components/book-to-skill (book_to_skill Python package)."""
from __future__ import annotations

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(os.environ.get(
    "ASSIMILIS_BOOK_TO_SKILL_SRC",
    str(Path(__file__).resolve().parents[4] / "components" / "book-to-skill"),
))
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

HOST = os.environ.get("BOOK_TO_SKILL_HOST", "127.0.0.1")
PORT = int(os.environ.get("BOOK_TO_SKILL_PORT", "7533"))


def engine_info() -> dict:
    parsers = sorted(p.stem for p in (SRC / "book_to_skill" / "parsers").glob("*.py") if not p.name.startswith("_")) if (SRC / "book_to_skill" / "parsers").is_dir() else []
    skill_md = (SRC / "SKILL.md").read_text(encoding="utf-8", errors="ignore")[:3000] if (SRC / "SKILL.md").is_file() else ""
    return {"name": "book-to-skill", "version": "1.4.0", "source": str(SRC), "parsers": parsers, "skill_md": skill_md}


INDEX_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>book-to-skill — Assimilis</title>
<style>
  :root { color-scheme: dark; --bg:#0f131b; --card:#171d29; --line:rgba(255,255,255,.11); --txt:#edf2f7; --mut:#94a3b8; --acc:#3d8c6e; }
  * { box-sizing: border-box; } body { margin:0; font:14px/1.55 system-ui,sans-serif; background:var(--bg); color:var(--txt); padding:20px; max-width:980px; margin:0 auto; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; margin-bottom:16px; }
  .pill { display:inline-block; padding:3px 9px; border-radius:999px; background:rgba(61,140,110,.22); border:1px solid rgba(61,140,110,.45); margin:3px 4px 3px 0; font-size:12px; }
  pre { background:#0a0d13; border:1px solid var(--line); border-radius:10px; padding:14px; overflow:auto; white-space:pre-wrap; font-size:12.5px; }
</style>
</head>
<body>
  <h1>book-to-skill (native engine)</h1>
  <div class="card"><div id="parsers">Loading…</div></div>
  <div class="card"><h3>SKILL.md (from components/book-to-skill)</h3><pre id="skill"></pre></div>
  <script>
    fetch('/api/info').then(r=>r.json()).then(d=>{
      document.getElementById('parsers').innerHTML = '<strong>Version ' + d.version + '</strong> · Parsers: ' + d.parsers.map(p=>'<span class="pill">'+p+'</span>').join('');
      document.getElementById('skill').textContent = d.skill_md;
    });
  </script>
</body></html>
"""


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass

    def _send(self, status: int, body: bytes, ctype: str):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            return self._send(200, INDEX_HTML.encode("utf-8"), "text/html; charset=utf-8")
        if path == "/api/health":
            return self._send(200, json.dumps({"ok": True, "app": "book-to-skill"}).encode("utf-8"), "application/json")
        if path == "/api/info":
            return self._send(200, json.dumps(engine_info()).encode("utf-8"), "application/json")
        return self._send(404, b"Not found", "text/plain")


if __name__ == "__main__":
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()
