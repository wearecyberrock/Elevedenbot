#!/usr/bin/env python3
"""Serves Astryx's real design-system themes, tokens, and packages directly from components/astryx/packages/."""
from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(os.environ.get(
    "ASSIMILIS_ASTRYX_SRC",
    str(Path(__file__).resolve().parents[4] / "components" / "astryx"),
))
HOST = os.environ.get("ASTRYX_HOST", "127.0.0.1")
PORT = int(os.environ.get("ASTRYX_PORT", "7532"))


def load_themes() -> list[dict]:
    themes_dir = SRC / "packages" / "themes"
    out = []
    if not themes_dir.is_dir():
        return out
    for td in sorted(themes_dir.iterdir()):
        if not td.is_dir():
            continue
        pkg = td / "package.json"
        meta = json.loads(pkg.read_text(encoding="utf-8", errors="ignore")) if pkg.is_file() else {}
        css_files = [str(p.relative_to(td)) for p in td.rglob("*.css")][:8]
        ts_files = [str(p.relative_to(td)) for p in td.rglob("*.ts")][:8]
        sample = ""
        for cand in sorted(td.rglob("*.css")) + sorted(td.rglob("*.ts")):
            sample = cand.read_text(encoding="utf-8", errors="ignore")[:1800]
            if sample.strip():
                break
        out.append({
            "id": td.name,
            "name": meta.get("name") or td.name,
            "description": meta.get("description") or f"Astryx {td.name} theme package",
            "css_files": css_files,
            "ts_files": ts_files,
            "sample": sample,
        })
    return out


def load_packages() -> list[dict]:
    pkgs_dir = SRC / "packages"
    out = []
    if not pkgs_dir.is_dir():
        return out
    for pd in sorted(pkgs_dir.iterdir()):
        pkg = pd / "package.json"
        if pkg.is_file():
            meta = json.loads(pkg.read_text(encoding="utf-8", errors="ignore"))
            out.append({"dir": pd.name, "name": meta.get("name") or pd.name, "version": meta.get("version") or "0.0.0", "description": meta.get("description") or ""})
    return out


INDEX_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Astryx Design System — Assimilis</title>
<style>
  :root { color-scheme: dark; --bg:#0f131b; --card:#171d29; --line:rgba(255,255,255,.11); --txt:#edf2f7; --mut:#94a3b8; --acc:#3d8c6e; }
  * { box-sizing: border-box; } body { margin:0; font:14px/1.5 system-ui,sans-serif; background:var(--bg); color:var(--txt); }
  header { padding:14px 20px; border-bottom:1px solid var(--line); display:flex; align-items:center; gap:12px; }
  main { display:grid; grid-template-columns:260px 1fr; min-height:calc(100vh - 54px); }
  aside { border-right:1px solid var(--line); padding:14px; display:flex; flex-direction:column; gap:6px; }
  button.t { text-align:left; padding:9px 11px; border-radius:8px; border:1px solid transparent; background:transparent; color:var(--txt); cursor:pointer; }
  button.t:hover, button.t.on { background:rgba(61,140,110,.2); border-color:rgba(61,140,110,.45); }
  section { padding:20px; overflow:auto; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:12px; margin-bottom:18px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px; }
  pre { background:#0a0d13; border:1px solid var(--line); border-radius:10px; padding:14px; overflow:auto; font-size:12px; }
  small { color:var(--mut); }
</style>
</head>
<body>
<header><strong>Astryx Design System</strong><small id="meta">Loading components/astryx…</small></header>
<main>
  <aside id="nav"></aside>
  <section id="view"></section>
</main>
<script>
fetch('/api/catalog').then(r=>r.json()).then(d=>{
  document.getElementById('meta').textContent = d.themes.length + ' real themes · ' + d.packages.length + ' packages (components/astryx)';
  const nav = document.getElementById('nav'), view = document.getElementById('view');
  function show(t) {
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.id===t.id));
    view.innerHTML = '<h2>' + t.name + '</h2><p><small>' + t.description + '</small></p>'
      + '<h3>Real packages in components/astryx</h3><div class="grid">'
      + d.packages.map(p=>'<div class="card"><b>'+p.name+'</b><br><small>'+p.dir+' · v'+p.version+'</small></div>').join('')
      + '</div><h3>Theme source (' + (t.css_files[0]||t.ts_files[0]||'package') + ')</h3><pre></pre>';
    view.querySelector('pre').textContent = t.sample || '(No preview file)';
  }
  d.themes.forEach(t=>{ const b=document.createElement('button'); b.className='t'; b.dataset.id=t.id; b.textContent=t.id; b.onclick=()=>show(t); nav.appendChild(b); });
  if (d.themes[0]) show(d.themes[0]);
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
            return self._send(200, json.dumps({"ok": True, "app": "astryx"}).encode("utf-8"), "application/json")
        if path == "/api/catalog":
            return self._send(200, json.dumps({"themes": load_themes(), "packages": load_packages()}).encode("utf-8"), "application/json")
        return self._send(404, b"Not found", "text/plain")


if __name__ == "__main__":
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()
