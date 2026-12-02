"""The Assimilation Engine's always-on half: Hermes's scheduler, the evolution jobs, and REA.

Why this exists: Hermes runs its cron jobs and its weekly skill curator from the Hermes *gateway*. Assimilis V2 runs
Hermes inside this server and starts no gateway, so in V2 no scheduled job ever fired and the curator never ran.
The in-chat learning (memory, skill_manage, the background review) still worked; the scheduled half did not.

On start, this module:
* runs Hermes's own in-process cron ticker (it takes Hermes's tick lock, so a separately run gateway never doubles it);
* runs the skill curator when it is due (Hermes's own gates: weekly by default);
* adds the three evolution jobs if they are missing (daily research scan, daily corrections review, weekly report);
* registers REA (reverse engineering MCP) in the Hermes config if Node.js is present and it is not there yet.

Settings (environment): ASSIMILIS_CRON=0 turns the ticker and curator off; ASSIMILIS_EVOLUTION_JOBS=0 skips the jobs;
ASSIMILIS_REA=0 skips REA. The jobs are ordinary Hermes cron jobs: the owner can pause, edit or delete them on the
Scheduled page, and a deleted job is not added again (a marker file remembers it was seeded).
"""
from __future__ import annotations

import json
import logging
import os
import shutil
import threading
from pathlib import Path

logger = logging.getLogger(__name__)

REA_VERSION = "7.0.0"
JOBS = (
    {
        "key": "research-scan",
        "name": "Assimilis: AI research scan",
        "schedule": "17 9 * * *",
        "prompt": "Run the daily research scan from the assimilis-evolution skill: find what is new in AI models, agent "
                  "harnesses, MCP servers, coding agents, memory and self-improvement since yesterday, keep only what "
                  "Assimilis could use, and log each with evolution_log (kind research, with the link). Reply with a "
                  "three-line summary.",
    },
    {
        "key": "corrections-review",
        "name": "Assimilis: learn from corrections",
        "schedule": "41 22 * * *",
        "prompt": "Run the daily corrections review from the assimilis-evolution skill: read today's journal with "
                  "evolution_recent (days 1), and turn each correction or lesson that will matter again into memory "
                  "or a skill fix with skill_manage. Reply with what you changed, or 'nothing new'.",
    },
    {
        "key": "weekly-report",
        "name": "Assimilis: weekly evolution report",
        "schedule": "23 18 * * 0",
        "prompt": "Write this week's Assimilis evolution report from the assimilis-evolution skill: read the last 7 "
                  "days with evolution_recent, write every section, rank what Assimilis could assimilate, list the "
                  "owner's decisions, and save it with evolution_report. Reply with the summary and where it was saved.",
    },
)

_STARTED = False
_STOP = threading.Event()


def _on(name: str) -> bool:
    return os.environ.get(name, "1").strip().lower() not in ("0", "false", "no", "off")


def _hermes_home() -> Path:
    from hermes_constants import get_hermes_home  # type: ignore
    return Path(get_hermes_home())


# ── evolution jobs ──────────────────────────────────────────────────────────

def seed_jobs() -> list[str]:
    """Create each evolution job once. Returns the names created now."""
    from cron.jobs import create_job, list_jobs  # type: ignore
    marker = _hermes_home() / "cron" / "assimilis-evolution-seeded.json"
    try:
        seeded = set(json.loads(marker.read_text()))
    except (OSError, ValueError):
        seeded = set()
    have = {j.get("name") for j in list_jobs(include_disabled=True)}
    created = []
    for job in JOBS:
        if job["key"] in seeded:
            continue  # seeded before: if the owner deleted it, it stays deleted
        if job["name"] not in have:
            create_job(job["prompt"], job["schedule"], name=job["name"], deliver="local",
                       skills=["assimilis-evolution"], origin={"source": "assimilis-evolution"})
            created.append(job["name"])
        seeded.add(job["key"])
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.write_text(json.dumps(sorted(seeded)))
    return created


# ── REA ─────────────────────────────────────────────────────────────────────

def ensure_rea() -> bool:
    """Add the REA MCP server to the Hermes config once. True when it was added now."""
    if not shutil.which("npx"):
        return False
    from hermes_cli.config import load_config, save_config  # type: ignore
    cfg = load_config()
    servers = cfg.get("mcp_servers") or {}
    if "rea" in servers:
        return False
    servers["rea"] = {"command": "npx", "args": ["-y", f"rea-agents@{REA_VERSION}", "mcp"], "connect_timeout": 120}
    cfg["mcp_servers"] = servers
    save_config(cfg)
    return True


# ── scheduler and curator ───────────────────────────────────────────────────

def _ticker() -> None:
    try:
        from cron.scheduler_provider import InProcessCronScheduler  # type: ignore
        InProcessCronScheduler().start(_STOP, interval=60)
    except Exception:
        logger.exception("Assimilis cron ticker stopped")


def _curator() -> None:
    while not _STOP.wait(3600):
        try:
            from agent.curator import maybe_run_curator  # type: ignore
            maybe_run_curator()
        except Exception:
            logger.debug("curator pass failed", exc_info=True)


def start() -> dict:
    """Start everything once; never raises (a failure here must not stop the server)."""
    global _STARTED
    if _STARTED:
        return {"started": False}
    _STARTED = True
    result = {"cron": False, "jobs": [], "rea": False}
    if _on("ASSIMILIS_EVOLUTION_JOBS"):
        try:
            result["jobs"] = seed_jobs()
        except Exception as exc:
            logger.warning("Assimilis evolution jobs not added: %s", exc)
    if _on("ASSIMILIS_REA"):
        try:
            result["rea"] = ensure_rea()
        except Exception as exc:
            logger.warning("REA not registered: %s", exc)
    if _on("ASSIMILIS_CRON"):
        threading.Thread(target=_ticker, name="assimilis-cron-ticker", daemon=True).start()
        threading.Thread(target=_curator, name="assimilis-curator", daemon=True).start()
        result["cron"] = True
    return result


def stop() -> None:
    _STOP.set()
