"""The Main Object (DAOP phase 2): one snapshot for the dashboard every canvas starts from.

`snapshot(crons)` gathers what the Main Object shows, from sources the World already has:
  - money: AI spend and tokens today and this month, against the owner's limits, and this month per agent (usage_ledger);
  - agents: Full Auto, the scheduled jobs and the latest object runs (full_auto, the agent's cron jobs, world_runs);
  - plan: today's scheduled runs, in order;
  - alerts: limits passed, services stopped by an error, memory or disk running out, security findings, failed jobs
    and runs;
  - health: services, linked devices, and this machine's memory and disk (world_manager);
  - security: the security agent Sekki's last server check and the next one (chappa; a file read, no commands run);
  - deck: the command deck's jobs (the UI brief of 2026-11-17): every scheduled job, with its usual time and cost as
    the median of its own recent runs (when they recorded them), and whether it is running now.
The business figures (takings, costs, stock) come from the canvas's own records in the browser, as Business HQ does.

Each section is built on its own: one source that fails shows as unavailable and never breaks the rest. Nothing
here changes anything. Job prompts, run arguments and device tokens are never included.
"""
from __future__ import annotations

import time
from datetime import datetime

MAX_JOBS = 50
MAX_RUNS = 8
MAX_PLAN = 10
MAX_FINDINGS = 5
MAX_AGENTS_SPEND = 60
MAX_DECK = 12
MAX_DECK_RUNS = 8
DAY = 86400


def _when(value) -> float | None:
    """A job time as epoch seconds: the agent stores ISO strings, older jobs epoch numbers."""
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _safe(build):
    try:
        return build()
    except Exception as e:                       # a missing or broken source must not break the Main Object
        return {"unavailable": True, "error": type(e).__name__}


def _money(now):
    from api import usage_ledger
    s = usage_ledger.summary(now)
    pick = ("cost", "tokens", "calls")
    return {"today": {k: s["today"].get(k, 0) for k in pick}, "month": {k: s["month"].get(k, 0) for k in pick},
            "month_name": s.get("month_name", ""), "level": s.get("level", "ok"), "notes": s.get("notes", [])[:4],
            "limits": s.get("limits", {}), "last_model": s.get("last_model", ""),
            "top_models": [{"model": m["model"], "cost": m.get("cost", 0), "tokens": m.get("tokens", 0)}
                           for m in s.get("models", [])[:3]],
            # Multi-agent tracking: this month per chat session (the World matches its AI brains) or reported agent.
            "agents": [{k: a.get(k) for k in ("kind", "id", "source", "model", "last", "tokens", "cost", "calls", "today_tokens", "today_cost")}
                       for a in s.get("agents", [])[:MAX_AGENTS_SPEND]]}


def _jobs(crons):
    out = []
    for job in (crons or [])[:MAX_JOBS]:
        if not isinstance(job, dict):
            continue
        out.append({"id": str(job.get("id") or "")[:80], "name": str(job.get("name") or job.get("schedule_display") or "Unnamed job")[:80],
                    "enabled": job.get("enabled", True) is not False and job.get("state") != "paused",
                    "schedule": str(job.get("schedule_display") or "")[:80],
                    "next_run": _when(job.get("next_run_at")), "last_run": _when(job.get("last_run_at")),
                    "last_status": str(job.get("last_status") or "")[:20]})
    return out


def _agents(jobs):
    from api import full_auto, world_runs
    runs = [{"at": r.get("ts") or r.get("at"), "kind": str(r.get("kind") or "")[:30], "target": str(r.get("target") or "")[:80],
             "result": str(r.get("result") or r.get("outcome") or "")[:20]} for r in world_runs.recent(MAX_RUNS)]
    return {"full_auto": bool(full_auto.is_on()), "jobs": len(jobs), "jobs_on": sum(1 for j in jobs if j["enabled"]),
            "runs": runs}


def _median(values):
    nums = sorted(float(v) for v in values if isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0)
    if not nums:
        return None
    mid = len(nums) // 2
    return nums[mid] if len(nums) % 2 else (nums[mid - 1] + nums[mid]) / 2


def _deck(jobs, job_runs):
    """The command deck: each job's usual time and cost come from its own runs. A job whose runs recorded neither
    shows neither: the deck never guesses a number. `job_runs(id)` gives {"runs": [usage], "running", "elapsed"}."""
    out = []
    for job in jobs[:MAX_DECK]:
        info = (job_runs(job["id"]) if job_runs and job["id"] else None) or {}
        runs = [r for r in (info.get("runs") or []) if isinstance(r, dict)][:MAX_DECK_RUNS]
        secs = [r.get("duration_seconds") for r in runs]
        costs = [r.get("estimated_cost_usd") for r in runs]
        running = bool(info.get("running"))
        out.append({"id": job["id"], "name": job["name"], "schedule": job["schedule"], "enabled": job["enabled"],
                    "last_status": job["last_status"], "last_run": job["last_run"], "next_run": job["next_run"],
                    "usual_s": _median(secs), "usual_cost": _median(costs),
                    "timed_runs": sum(1 for v in secs if isinstance(v, (int, float)) and not isinstance(v, bool)),
                    "running": running, "elapsed": round(float(info.get("elapsed") or 0), 1) if running else None})
    return out


def _plan(jobs, now):
    end = datetime.fromtimestamp(now).replace(hour=23, minute=59, second=59).timestamp()
    today = [j for j in jobs if j["enabled"] and j["next_run"] and now - 60 <= j["next_run"] <= end]
    today.sort(key=lambda j: j["next_run"])
    return [{"at": j["next_run"], "name": j["name"], "id": j["id"]} for j in today[:MAX_PLAN]]


def _gb(val):
    if not isinstance(val, (int, float)) or isinstance(val, bool) or val < 0:
        return None
    return round(float(val) / (1024 ** 3), 2)


def _health():
    from api import world_manager
    status, _ = world_manager.status()
    svcs = status.get("services", [])
    devices = status.get("devices", [])
    m = status.get("machine", {})
    mem = m.get("memory") or {}
    dsk = m.get("disk") or {}
    mem_total = mem.get("total")
    mem_avail = mem.get("available")
    mem_used = (mem_total - mem_avail) if isinstance(mem_total, (int, float)) and isinstance(mem_avail, (int, float)) else None
    dsk_total = dsk.get("total")
    dsk_free = dsk.get("free")
    dsk_used = (dsk_total - dsk_free) if isinstance(dsk_total, (int, float)) and isinstance(dsk_free, (int, float)) else None
    return {"services": len(svcs), "services_up": sum(1 for s in svcs if s.get("active") == "active"),
            "services_failed": [s.get("unit") for s in svcs if s.get("active") == "failed"][:6],
            "service_list": [{"unit": str(s.get("unit") or "")[:64], "active": str(s.get("active") or "")[:20],
                              "sub": str(s.get("sub") or "")[:20],
                              "memory_mb": round(s["memory"] / (1024 * 1024), 1) if isinstance(s.get("memory"), (int, float)) else None,
                              "cpu_seconds": s.get("cpu_seconds"), "critical": bool(s.get("critical"))} for s in svcs[:20]],
            "devices": [{"name": str(d.get("name") or d.get("id") or "")[:60], "platform": str(d.get("platform") or "")[:20],
                         "online": bool(d.get("online"))} for d in devices[:12]],
            "devices_detail": [{"id": str(d.get("id") or "")[:48], "name": str(d.get("name") or d.get("id") or "")[:60],
                                "platform": str(d.get("platform") or "")[:20], "online": bool(d.get("online")),
                                "can": [str(c)[:20] for c in (d.get("can") or [])[:8]]} for d in devices[:12]],
            "memory_pct": mem.get("used_pct"), "disk_pct": dsk.get("used_pct"),
            "memory_total_gb": _gb(mem_total), "memory_used_gb": _gb(mem_used), "memory_available_gb": _gb(mem_avail),
            "disk_total_gb": _gb(dsk_total), "disk_used_gb": _gb(dsk_used), "disk_free_gb": _gb(dsk_free),
            "uptime_s": m.get("uptime_s"), "hostname": str(m.get("hostname") or "")[:64],
            "load": (m.get("load") or [None])[0], "cpus": m.get("cpus"),
            "manager_alerts": [a.get("text", "")[:160] for a in status.get("alerts", [])][:4]}


def _account():
    """Safe, secret-free account, profile, voice, and memory store summary for the Core HUD."""
    profile_name = "default"
    auth_enabled = False
    bot_name = "Assimilis"
    model = ""
    provider = ""
    tts_engine = "edge"
    tts_voice = "en-GB-RyanNeural"
    tts_enabled = False
    tts_auto_read = False
    stores = []
    try:
        from api.profiles import get_active_profile_name
        profile_name = str(get_active_profile_name() or "default")[:64]
    except Exception:
        pass
    try:
        from api.auth import is_auth_enabled
        auth_enabled = bool(is_auth_enabled())
    except Exception:
        pass
    try:
        from api.config import get_config, load_settings
        s = load_settings() or {}
        bot_name = str(s.get("bot_name") or "Assimilis")[:60]
        tts_engine = str(s.get("tts_engine") or "edge")[:40]
        tts_voice = str(s.get("tts_voice") or "en-GB-RyanNeural")[:80]
        tts_enabled = bool(s.get("tts_enabled"))
        tts_auto_read = bool(s.get("tts_auto_read"))
        cfg = get_config() or {}
        m_cfg = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
        model = str(m_cfg.get("default") or cfg.get("default_model") or "")[:80]
        provider = str(m_cfg.get("provider") or "")[:60]
    except Exception:
        pass
    try:
        from api import world_memory
        root = world_memory._root()
        if root.exists():
            for p in sorted(root.glob("*.json"))[:30]:
                if p.name.endswith(".meta.json"):
                    continue
                sid = p.stem
                try:
                    entries = world_memory._load(sid)
                    stores.append({"store": sid, "count": len(entries)})
                except Exception:
                    pass
    except Exception:
        pass
    fish_configured = False
    fish_voice = ""
    fish_model = ""
    persona = "jarvis"
    try:
        from api import world_voice
        fish_configured = bool(world_voice.fish_key())
        vfish = world_voice._load().get("fish") or {}
        persona = world_voice.persona_key(vfish.get("persona"))
        fish_voice = str(vfish.get("voice") or world_voice.PERSONAS[persona]["fish_voice"])
        fish_model = str(vfish.get("model") or world_voice.FISH_DEFAULT_MODEL)
    except Exception:
        pass
    return {"profile": profile_name, "auth_enabled": auth_enabled, "bot_name": bot_name,
            "model": model, "provider": provider,
            "voice": {"engine": tts_engine, "voice": tts_voice, "enabled": tts_enabled, "auto_read": tts_auto_read,
                      "fish_configured": fish_configured, "fish_voice": fish_voice, "fish_model": fish_model,
                      "persona": persona},
            "memory_stores": len(stores), "memory_total": sum(s["count"] for s in stores)}


def _security():
    try:
        from api import chappa          # Chappa (Sekki) comes back to V2 later; until then the card says so
    except ImportError:
        return {"available": False, "at": None, "next": None, "found": [], "found_count": 0}
    s = chappa.sekki_status()
    found = [str(x)[:200] for x in (s.get("found") or [])]
    return {"available": bool(s.get("available")), "at": s.get("at"), "next": s.get("next"),
            "found": found[:MAX_FINDINGS], "found_count": len(found)}


def _alerts(money, agents, jobs, health, now, security=None):
    out = []
    if isinstance(money, dict) and money.get("level") in ("warn", "over"):
        out += [{"level": money["level"], "source": "spend", "text": n} for n in money.get("notes", [])]
    if isinstance(health, dict) and not health.get("unavailable"):
        out += [{"level": "over", "source": "machine", "text": t} for t in health.get("manager_alerts", [])]
    if isinstance(security, dict) and security.get("found_count"):
        n = security["found_count"]
        out.append({"level": "over", "source": "security",
                    "text": (f"Security check found {n} issue{'s' if n > 1 else ''}: " + security["found"][0])[:160]})
    failed_jobs = [j["name"] for j in jobs if j["last_status"] in ("error", "failed")]
    if failed_jobs:
        out.append({"level": "warn", "source": "jobs", "text": "Last run failed: " + ", ".join(failed_jobs[:4])})
    if isinstance(agents, dict) and not agents.get("unavailable"):
        bad = [r for r in agents.get("runs", []) if r["result"] in ("error", "refused", "failed")
               and isinstance(r["at"], (int, float)) and now - r["at"] <= DAY]
        if bad:
            out.append({"level": "warn", "source": "runs", "text": f"{len(bad)} object run{'s' if len(bad) > 1 else ''} failed today"})
    return out[:8]


def snapshot(crons=None, now: float | None = None, job_runs=None) -> dict:
    now = float(now or time.time())
    jobs = _safe(lambda: _jobs(crons))
    jobs = jobs if isinstance(jobs, list) else []
    money = _safe(lambda: _money(now))
    agents = _safe(lambda: _agents(jobs))
    health = _safe(_health)
    security = _safe(_security)
    account = _safe(_account)
    return {"at": now, "money": money, "agents": agents, "plan": _safe(lambda: _plan(jobs, now)),
            "alerts": _alerts(money, agents, jobs, health, now, security), "health": health, "security": security,
            "account": account, "deck": _safe(lambda: _deck(jobs, job_runs))}
