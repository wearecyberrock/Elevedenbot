"""Phase J pilot: one Daily Critic episode through Assimilis, with Darnell making four decisions
(topic, "I've recorded", approve the cut, publish). Design: docs/PILOT-ONE-EPISODE.md.

The server keeps the episode record, opens the four decision gates in order, sends the Mac the next job over the
device link (kind ``pipeline``) and measures the run. Every job runs on Darnell's Mac through the episode bridge
(components/episode-bridge); footage, drafts and topic text never come here. A job result is a fixed set of numbers.

Who may do what:
* the episode's own device (a bound device token: Darnell's Mac) starts episodes, makes every decision, posts the
  meters and the blind quality scores;
* the owner's session reads the status and the report and can stop an episode, but never decides for him.

State: <STATE_DIR>/episode_pilot/<episode id>.json (small; one file per episode).
"""
from __future__ import annotations

import json
import math
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

JOBS = ("scout", "prep", "post", "edit", "revise", "final", "publish", "clips")
STAGE_OF_JOB = {"scout": "TOPIC", "prep": "PREP", "post": "POST", "edit": "REVIEW", "revise": "REVIEW",
                "final": "PUBLISH", "publish": "PUBLISH", "clips": "CLIPS"}
STAGE_OF_GATE = {"topic": "TOPIC", "recorded": "RECORD", "cut": "REVIEW", "publish": "PUBLISH"}
FOUR_DECISIONS = ("topic", "recorded", "cut", "publish")
ACTIVE = {"running", "waiting", "blocked"}
MAX_REVISIONS = 5
MAX_PICKS = 10
MAX_TITLES = 10
EDITOR_USD = 75.0
# The only result fields that come back from the Mac, each with a ceiling. Anything else is dropped.
RESULT_NUMBERS = {"seconds": 7 * 24 * 3600, "cost_usd": 10_000, "turns": 100_000, "picks": MAX_PICKS,
                  "version": 100, "titles": MAX_TITLES, "shorts": 50, "posts": 100, "qa_issues": 10_000,
                  "in_tokens": 1e12, "out_tokens": 1e12, "cache_read_tokens": 1e12, "cache_write_tokens": 1e12}
RESULT_ENUMS = {"qa": {"pass", "fail"}, "upload": {"private", "scheduled"}}
EP_RE = re.compile(r"^ep-\d{8}-[0-9a-f]{4,8}$")
WHEN_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
_LOCK = threading.RLock()


# ---------- storage ----------
def _dir() -> Path:
    override = os.environ.get("ASSIMILIS_EPISODE_PILOT_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "episode_pilot"


def _now() -> float:
    return time.time()


def _load(eid: str) -> dict | None:
    if not EP_RE.match(str(eid or "")):
        return None
    try:
        data = json.loads((_dir() / f"{eid}.json").read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def _save(ep: dict) -> None:
    ep["updated"] = _now()
    root = _dir()
    root.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=root, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(ep, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, root / f"{ep['id']}.json")
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _all() -> list[dict]:
    root = _dir()
    out = []
    if root.is_dir():
        for p in sorted(root.glob("ep-*.json")):
            ep = _load(p.stem)
            if ep:
                out.append(ep)
    return out


# ---------- small validators ----------
def _num(value, lo: float, hi: float) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if math.isfinite(n) and lo <= n <= hi else None


def _int(value, lo: int, hi: int) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, float) and not value.is_integer():
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if lo <= n <= hi else None


def clean_result(output) -> dict:
    """The job's result from the Mac: JSON with numbers and a few words from fixed lists, nothing else."""
    try:
        data = json.loads(output) if isinstance(output, str) else output
    except ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    out = {}
    for key, ceiling in RESULT_NUMBERS.items():
        n = _num(data.get(key), 0, ceiling)
        if n is not None:
            out[key] = round(n, 6) if key == "cost_usd" else (int(n) if float(n).is_integer() else round(n, 3))
    for key, allowed in RESULT_ENUMS.items():
        if data.get(key) in allowed:
            out[key] = data[key]
    return out


# ---------- the stage machine ----------
def _view(ep: dict) -> dict:
    gate = ep.get("gate")
    job = ep.get("job")
    return {"id": ep["id"], "status": ep["status"], "stage": ep["stage"], "dry_run": bool(ep.get("dry_run")),
            "gate": gate.get("name") if gate else None, "job": job.get("name") if job else None,
            "reason": ep.get("reason"), "version": ep.get("version", 0), "revisions": ep.get("revisions", 0),
            "decisions": len(ep.get("decisions", [])), "created": ep.get("created"), "finished": ep.get("finished")}


def _dispatch(ep: dict, job: str, args: dict | None = None) -> None:
    from api import device_link
    args = {k: v for k, v in (args or {}).items() if v is not None}
    payload = {"job": job, "episode": ep["id"], **args}
    if ep.get("dry_run"):
        payload["dry_run"] = True
    res, status = device_link.send({"from": "server", "to": ep["device"], "kind": "pipeline", "payload": payload})
    ep["stage"] = STAGE_OF_JOB[job]
    ep["gate"] = None
    if status != 200:
        ep["job"] = None
        ep["status"] = "blocked"
        ep["gate"] = {"name": "retry", "opened": _now(), "job": job, "args": args}
        ep["reason"] = f"could not send {job} to the Mac: {res.get('error', status)}"
        return
    ep["job"] = {"name": job, "msg": res["message"]["id"], "sent": _now(), "args": args}
    ep["status"] = "running"
    ep["reason"] = None


def _open_gate(ep: dict, name: str, **extra) -> None:
    ep["gate"] = {"name": name, "opened": _now(), **extra}
    ep["status"] = "waiting"
    ep["stage"] = STAGE_OF_GATE.get(name, ep["stage"])


def _block(ep: dict, job: str, args: dict, reason: str) -> None:
    ep["status"] = "blocked"
    ep["reason"] = reason[:300]
    ep["gate"] = {"name": "retry", "opened": _now(), "job": job, "args": args}


def _after(ep: dict, job: str, args: dict, res: dict) -> None:
    if job == "scout":
        picks = res.get("picks", 0)
        if not picks:
            return _block(ep, job, args, "the scout found no picks")
        ep["picks"] = int(picks)
        return _open_gate(ep, "topic")
    if job == "prep":
        return _open_gate(ep, "recorded")
    if job == "post":
        ep["version"] = 1
        return _dispatch(ep, "edit", {"version": 1})
    if job in ("edit", "revise"):
        ep["version"] = int(args.get("version") or ep.get("version") or 1)
        return _open_gate(ep, "cut")
    if job == "final":
        ep["titles"] = int(res.get("titles") or 5)
        ep["final_qa"] = res.get("qa")
        if res.get("qa") == "fail":
            return _block(ep, job, args, "QA failed on the final render; fix it, then retry")
        return _open_gate(ep, "publish")
    if job == "publish":
        ep["upload"] = res.get("upload")
        return _dispatch(ep, "clips")
    if job == "clips":
        ep["status"] = "done"
        ep["stage"] = "RESULTS"
        ep["gate"] = None
        ep["finished"] = _now()


def _advance(ep: dict) -> bool:
    """Pick up the Mac's result for the job in flight and move on. True if anything changed."""
    job = ep.get("job")
    if ep.get("status") != "running" or not job:
        return False
    from api import device_link
    got, status = device_link.get_message({"id": job["msg"]})
    if status != 200:
        ep["job"] = None
        _block(ep, job["name"], job.get("args", {}), "the job's message is gone from the device link; retry it")
        return True
    msg = got["message"]
    state = msg.get("state")
    if state not in ("done", "failed", "declined"):
        return False
    res = clean_result(msg.get("output")) if state == "done" else {}
    ep.setdefault("jobs", []).append({"job": job["name"], "state": state, "sent": job["sent"],
                                      "finished": msg.get("finished") or _now(), "args": job.get("args", {}), **res})
    ep["job"] = None
    if state != "done":
        try:
            detail = json.loads(msg.get("output") or "").get("reason")
        except (ValueError, AttributeError):
            detail = None
        detail = str(detail if isinstance(detail, str) else msg.get("output") or "")[:200]
        _block(ep, job["name"], job.get("args", {}), f"{job['name']} {state} on the Mac: {detail}")
    else:
        _after(ep, job["name"], job.get("args", {}), res)
    return True


# ---------- operations ----------
def _own(body: dict, device: str | None) -> tuple[dict | None, tuple[dict, int] | None]:
    ep = _load(str(body.get("episode") or ""))
    if not ep:
        return None, ({"error": "no such episode"}, 404)
    if device is not None and ep.get("device") != device:
        return None, ({"error": "that episode belongs to another device"}, 403)
    return ep, None


def start(body: dict, device: str) -> tuple[dict, int]:
    with _LOCK:
        busy = [e for e in _all() if e.get("device") == device and e.get("status") in ACTIVE]
        if busy:
            return {"error": f"episode {busy[0]['id']} is still open; finish or stop it first"}, 409
        eid = "ep-" + time.strftime("%Y%m%d", time.localtime(_now())) + "-" + secrets.token_hex(3)
        ep = {"id": eid, "device": device, "created": _now(), "status": "running", "stage": "TOPIC",
              "dry_run": bool(body.get("dry_run")), "gate": None, "job": None, "jobs": [], "decisions": [],
              "revisions": 0, "version": 0, "meters": {}, "quality": None}
        _dispatch(ep, "scout")
        _save(ep)
        return {"ok": True, "episode": _view(ep)}, 200


def status(body: dict, device: str | None) -> tuple[dict, int]:
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        if _advance(ep):
            _save(ep)
        return {"episode": _view(ep)}, 200


def tick(_body: dict, device: str) -> tuple[dict, int]:
    """The bridge calls this after every poll, so results move the episode on without a server timer."""
    out = []
    with _LOCK:
        for ep in _all():
            if ep.get("device") == device and ep.get("status") in ACTIVE:
                if _advance(ep):
                    _save(ep)
                out.append(_view(ep))
    return {"episodes": out}, 200


def decide(body: dict, device: str) -> tuple[dict, int]:
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        if _advance(ep):          # it may already have sent the next job: save that before anything else
            _save(ep)
        gate_name = str(body.get("gate") or "")
        if gate_name == "stop":
            if ep["status"] not in ACTIVE:
                return {"error": "that episode is already closed"}, 409
            ep.update(status="stopped", gate=None, finished=_now(), reason="stopped by Darnell")
            _save(ep)
            return {"ok": True, "episode": _view(ep)}, 200
        gate = ep.get("gate")
        if not gate or gate.get("name") != gate_name:
            return {"error": f"no {gate_name or 'such'} decision is waiting (now: {gate.get('name') if gate else ep['status']})"}, 409
        minutes = _num(body.get("minutes"), 0, 600) if body.get("minutes") is not None else None
        if body.get("minutes") is not None and minutes is None:
            return {"error": "minutes: a number from 0 to 600"}, 400
        record = {"gate": gate_name, "asked": gate.get("opened"), "at": _now(), "minutes": minutes}
        if gate_name == "topic":
            pick = _int(body.get("pick"), 1, int(ep.get("picks") or 0))
            if pick is None:
                return {"error": f"pick: a number from 1 to {ep.get('picks')}"}, 400
            record["choice"] = pick
            ep["pick"] = pick
            _dispatch(ep, "prep", {"pick": pick})
        elif gate_name == "recorded":
            record["choice"] = "recorded"
            _dispatch(ep, "post")
        elif gate_name == "cut":
            choice = str(body.get("choice") or "")
            if choice not in ("approve", "notes"):
                return {"error": "choice: approve or notes"}, 400
            if choice == "notes" and ep.get("revisions", 0) >= MAX_REVISIONS:
                return {"error": f"{MAX_REVISIONS} revisions already; approve this cut or stop and talk it through"}, 409
            record["choice"] = choice
            if choice == "notes":
                ep["revisions"] = ep.get("revisions", 0) + 1
                _dispatch(ep, "revise", {"version": int(ep.get("version") or 1) + 1})
            else:
                _dispatch(ep, "final", {"version": int(ep.get("version") or 1)})
        elif gate_name == "publish":
            title = _int(body.get("title"), 1, int(ep.get("titles") or 5))
            when = str(body.get("when") or "private")
            if title is None:
                return {"error": f"title: a number from 1 to {ep.get('titles') or 5}"}, 400
            if when != "private" and not WHEN_RE.match(when):
                return {"error": "when: private, or a time like 2026-11-20T18:00"}, 400
            record["choice"] = {"title": title, "when": when}
            _dispatch(ep, "publish", {"title": title, "when": when})
        elif gate_name == "retry":
            record["choice"] = gate.get("job")
            _dispatch(ep, gate["job"], gate.get("args") or {})
        else:
            return {"error": "unknown decision"}, 400
        ep.setdefault("decisions", []).append(record)
        _save(ep)
        return {"ok": True, "episode": _view(ep)}, 200


def meter(body: dict, device: str) -> tuple[dict, int]:
    """Numbers from the Mac's Claude Code session meter: the pilot window, or the Claude Code-alone baseline."""
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        kind = str(body.get("kind") or "")
        if kind not in ("pilot", "baseline"):
            return {"error": "kind: pilot or baseline"}, 400
        turns = _int(body.get("human_turns"), 0, 100_000)
        minutes = _num(body.get("attention_minutes"), 0, 100_000)
        cost = _num(body.get("cost_usd"), 0, 100_000)
        if turns is None or minutes is None or cost is None:
            return {"error": "send human_turns, attention_minutes and cost_usd as numbers"}, 400
        ep.setdefault("meters", {})[kind] = {
            "human_turns": turns, "attention_minutes": round(minutes, 1), "cost_usd": round(cost, 4),
            "since": str(body.get("since") or "")[:32], "until": str(body.get("until") or "")[:32], "at": _now()}
        _save(ep)
        return {"ok": True}, 200


def quality(body: dict, device: str) -> tuple[dict, int]:
    """Blind 1-5 averages from the Mac's A/B rating: the pilot final, the editor finals, Claude Code alone."""
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        scores = {}
        for key in ("pilot", "editor", "claude_code"):
            if body.get(key) is not None:
                n = _num(body.get(key), 1, 5)
                if n is None:
                    return {"error": f"{key}: a score from 1 to 5"}, 400
                scores[key] = round(n, 2)
        if "pilot" not in scores:
            return {"error": "send at least the pilot's score"}, 400
        raters = _int(body.get("raters", 1), 1, 100)
        ep["quality"] = {**scores, "raters": raters or 1, "at": _now()}
        _save(ep)
        return {"ok": True}, 200


def report(body: dict, device: str | None) -> tuple[dict, int]:
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        if _advance(ep):
            _save(ep)
    return {"report": build_report(ep)}, 200


def build_report(ep: dict) -> dict:
    decisions = ep.get("decisions", [])
    jobs = ep.get("jobs", [])
    meters = ep.get("meters", {})
    pilot_meter = meters.get("pilot") or {}
    baseline = meters.get("baseline")
    decision_minutes = round(sum(d.get("minutes") or 0 for d in decisions), 1)
    cc_minutes = float(pilot_meter.get("attention_minutes") or 0)
    hands_on = round(decision_minutes + cc_minutes, 1)
    jobs_cost = round(sum(float(j.get("cost_usd") or 0) for j in jobs), 4)
    interventions_cost = round(float(pilot_meter.get("cost_usd") or 0), 4)
    ai_total = round(jobs_cost + interventions_cost, 4)
    end = ep.get("finished") or _now()
    days = max((end - float(ep.get("created") or end)) / 86400, 0)
    monthly = _num(os.environ.get("ASSIMILIS_VPS_MONTHLY_USD"), 0, 100_000)
    share = round(monthly * days / 30, 2) if monthly is not None else None
    pilot_usd = round(ai_total + (share or 0), 2)
    vs_cc = None
    if baseline:
        base_min = float(baseline.get("attention_minutes") or 0)
        base_cost = float(baseline.get("cost_usd") or 0)
        vs_cc = {**baseline,
                 "hands_on_ratio": round(hands_on / base_min, 2) if base_min else None,
                 "cost_ratio": round(ai_total / base_cost, 2) if base_cost else None}
    q = ep.get("quality")
    done = ep.get("status") == "done"
    wins = {
        "hands_on_at_most_60pct_of_claude_code": (vs_cc["hands_on_ratio"] <= 0.6) if vs_cc and vs_cc["hands_on_ratio"] is not None else None,
        "revisions_at_most_2": ep.get("revisions", 0) <= 2,
        "ai_cost_at_most_baseline_plus_10pct": (vs_cc["cost_ratio"] <= 1.1) if vs_cc and vs_cc["cost_ratio"] is not None else None,
        "quality_at_least_editor": (q["pilot"] >= q["editor"]) if q and "editor" in q else None,
        "final_qa_passed": (ep.get("final_qa") == "pass") if ep.get("final_qa") else None,
        "published_only_on_his_word": all(j["job"] != "publish" or any(d["gate"] == "publish" for d in decisions) for j in jobs),
    }
    return {
        "episode": ep["id"], "status": ep["status"], "stage": ep["stage"], "dry_run": bool(ep.get("dry_run")),
        "decisions": {"count": sum(1 for d in decisions if d["gate"] in FOUR_DECISIONS), "target": 4,
                      "other": sum(1 for d in decisions if d["gate"] not in FOUR_DECISIONS),
                      "list": [{"gate": d["gate"], "choice": d.get("choice"), "minutes": d.get("minutes"),
                                "waited_minutes": round((d["at"] - d["asked"]) / 60, 1) if d.get("asked") else None}
                               for d in decisions]},
        "touches": len(decisions) + int(pilot_meter.get("human_turns") or 0),
        "hands_on": {"decision_minutes": decision_minutes, "claude_code_minutes": round(cc_minutes, 1), "total_minutes": hands_on},
        "revisions": ep.get("revisions", 0),
        "jobs": [{k: j.get(k) for k in ("job", "state", "seconds", "cost_usd", "turns", "version", "qa")} for j in jobs],
        "ai": {"mac_jobs_usd": jobs_cost, "mac_interventions_usd": interventions_cost, "vps_model_usd": 0.0,
               "total_usd": ai_total, "basis": "API-equivalent (it runs on the Max plan; no new bill)"},
        "machine_hours": round(sum(float(j.get("seconds") or 0) for j in jobs) / 3600, 2),
        "wall_clock_hours": round(days * 24, 2),
        "server": {"marginal_usd": 0.0, "vps_monthly_usd": monthly, "share_usd": share},
        "vs_claude_code": vs_cc,
        "vs_editor": {"editor_usd": EDITOR_USD, "pilot_usd": pilot_usd, "saving_usd": round(EDITOR_USD - pilot_usd, 2)},
        "quality": q,
        "wins": wins,
        "complete": done,
    }


def list_episodes(_body: dict, device: str | None) -> tuple[dict, int]:
    with _LOCK:
        items = [_view(e) for e in _all() if device is None or e.get("device") == device]
    return {"episodes": items[::-1]}, 200


def stop(body: dict, device: str | None) -> tuple[dict, int]:
    with _LOCK:
        ep, err = _own(body, device)
        if err:
            return err
        if ep["status"] not in ACTIVE:
            return {"error": "that episode is already closed"}, 409
        ep.update(status="stopped", gate=None, finished=_now(), reason="stopped by the owner" if device is None else "stopped by Darnell")
        _save(ep)
        return {"ok": True, "episode": _view(ep)}, 200


DEVICE_OPS = {"start": start, "status": status, "tick": tick, "decide": decide, "meter": meter,
              "quality": quality, "report": report, "list": list_episodes, "stop": stop}
OWNER_OPS = {"status": status, "report": report, "list": list_episodes, "stop": stop}


def handle(body, token: dict | None = None) -> tuple[dict, int]:
    """``token`` is the verified device token (the Mac), or None for the owner's signed-in session."""
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "")
    if token is None:
        fn = OWNER_OPS.get(op)
        if not fn:
            return {"error": "only the episode's own device can do that" if op in DEVICE_OPS else "Unknown op"}, 403 if op in DEVICE_OPS else 400
        return fn(body, None)
    device = str(token.get("device") or "")
    if not token.get("bind") or not device:
        return {"error": "use a new device token (made after 2026-11-15) and register this device first"}, 403
    fn = DEVICE_OPS.get(op)
    if not fn:
        return {"error": "Unknown op"}, 400
    return fn(body, device)
