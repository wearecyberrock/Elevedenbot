"""The Assimilis engine as a World object (owner, 2026-11-14): assimilate a repository, package, website or app.

It runs `components/assimilis-engine/engine.mjs` for a remote target only (never a server path):
* code (git, npm, pypi) is downloaded into quarantine and goes through triage, which checks the licence and scans
  for risks; then deconstruction, an adapter plan and a quarantine plan;
* websites go through the copy tool (brand, structure, an owned rebuild).

Nothing foreign is executed, and nothing goes live without the owner. The licence gate blocks strong copyleft code
(AGPL, GPL…) from being copied into Assimilis and recommends a clean-room build instead.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ENGINE = REPO / "components" / "assimilis-engine" / "engine.mjs"
TARGET = re.compile(r"^(https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~%/@+-]*)?|npm:[@A-Za-z0-9._/-]{1,120}|pypi:[A-Za-z0-9._-]{1,120})$")


def _reports() -> Path:
    from api.config import STATE_DIR
    return Path(os.environ.get("ASSIMILIS_REPORTS") or Path(STATE_DIR) / "engine_reports")


def _slug(v: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(v).lower()).strip("-")[:60] or "item"


def handle(body: dict, run=subprocess.run) -> tuple[dict, int]:
    target = str((body or {}).get("target") or "").strip()
    name = _slug((body or {}).get("name") or re.sub(r"^(npm|pypi):", "", target).rstrip("/").split("/")[-1])
    if not TARGET.fullmatch(target):
        return {"error": "Give a public https link (a GitHub repository or a website), npm:package or pypi:package"}, 400
    if not ENGINE.is_file():
        return {"error": "The Assimilis engine is not on this server"}, 503
    reports = _reports()
    reports.mkdir(parents=True, exist_ok=True)
    website = target.startswith("https://") and "github.com/" not in target and "gitlab.com/" not in target
    args = ["node", str(ENGINE), "copy-site" if website else "assimilate", target] + ([] if website else ["--name", name])
    env = dict(os.environ, ASSIMILIS_REPORTS=str(reports))
    done = run(args, capture_output=True, text=True, timeout=900, env=env, cwd=str(ENGINE.parent))
    if done.returncode != 0:
        return {"error": (done.stderr or done.stdout or "The engine failed")[-800:]}, 502
    if website:
        return {"kind": "website", "log": done.stdout[-4000:], "next": "Open the rebuild and DESIGN.md in the engine's report folder."}, 200
    md = reports / f"assimilation-{name}.md"
    js = reports / f"assimilation-{name}.json"
    data = json.loads(js.read_text()) if js.is_file() else {}
    lic = data.get("licence") or {}
    return {"kind": "code", "name": name, "stage": data.get("stage"), "licence": lic.get("spdx"), "verdict": lic.get("verdict"),
            "why": lic.get("why"), "risk": (data.get("scan") or {}).get("risk"), "blockers": data.get("blockers") or [],
            "report": md.read_text()[:40000] if md.is_file() else done.stdout[-4000:]}, 200
