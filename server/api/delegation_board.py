"""The Delegation Hub's Board: a task queue the agents pull from.

The owner drops tasks in "To do" (for one agent, or "auto" for the Manager to plan). The board starts the oldest
waiting task as a normal delegation run whenever fewer than ``MAX_PARALLEL`` board runs are working, so the agents
pull work one after another without being asked. A run's end moves its card to Done (or Failed) and pulls the next.

Goal mode: a goal card keeps going. When its run ends without the agent saying ``GOAL MET``, the card goes back to the
queue with what was done so far, up to ``MAX_ROUNDS`` rounds, then waits for the owner.

Stored as one small JSON file in the delegation state folder (local to this machine: Desktop and VPS each keep
their own, like everything else in Assimilis).
"""
from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

MAX_PARALLEL = 2
MAX_TASKS = 200
MAX_ROUNDS = 5
MAX_TITLE = 2000
STATUSES = ("todo", "running", "done", "failed")
GOAL_MET = "GOAL MET"

_LOCK = threading.RLock()
# Starts a run: (prompt, agents or None, context) -> run id or "". Replaced in tests.
Starter = Callable[[str, "list[str] | None", str], str]


def _path() -> Path:
    from api import agent_delegation
    return agent_delegation._state_dir() / "delegation_board.json"


def _load() -> list[dict[str, Any]]:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
        return [t for t in data.get("tasks", []) if isinstance(t, dict) and t.get("id")]
    except (OSError, ValueError, AttributeError):
        return []


def _save(tasks: list[dict[str, Any]]) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"tasks": tasks[-MAX_TASKS:]}, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, p)


def _start_run(prompt: str, agents: list[str] | None, context: str) -> str:
    from api import agent_delegation
    payload, status = agent_delegation.orchestrate_run(prompt, agents=agents, context=context, source="board")
    return str(payload.get("run_id") or (payload.get("run") or {}).get("id") or "") if status < 300 else ""


_starter: Starter = _start_run


def board() -> dict[str, Any]:
    with _LOCK:
        tasks = _load()
    cols = {s: [t for t in tasks if t.get("status") == s] for s in STATUSES}
    cols["todo"].sort(key=lambda t: t.get("created", 0))
    for s in ("running", "done", "failed"):
        cols[s].sort(key=lambda t: t.get("updated", 0), reverse=True)
    return {"ok": True, "columns": cols, "counts": {s: len(v) for s, v in cols.items()}, "max_parallel": MAX_PARALLEL}


def _prompt(t: dict[str, Any]) -> tuple[str, str]:
    if not t.get("goal"):
        return t["title"], ""
    context = ""
    if t.get("last_output"):
        context = f"Round {t.get('rounds', 0)} of this goal ended with:\n{str(t['last_output'])[-3000:]}"
    return (f"GOAL MODE. Work toward this goal and carry on from where the last round stopped:\n{t['title']}\n\n"
            f"When the goal is fully met, end your answer with the line {GOAL_MET}. If it is not met yet, say what is left."), context


def pull() -> list[str]:
    """Start waiting tasks while there is room. Returns the ids of the tasks it started."""
    started: list[str] = []
    with _LOCK:
        tasks = _load()
        running = sum(1 for t in tasks if t.get("status") == "running")
        for t in sorted((t for t in tasks if t.get("status") == "todo"), key=lambda t: t.get("created", 0)):
            if running >= MAX_PARALLEL:
                break
            prompt, context = _prompt(t)
            agent = str(t.get("agent") or "auto")
            try:
                run_id = _starter(prompt, None if agent == "auto" else [agent], context)
            except Exception as exc:  # noqa: BLE001 - one bad card must not stop the board
                run_id, t["error"] = "", str(exc)[:300]
            now = time.time()
            t["updated"] = now
            if run_id:
                t.update(status="running", run_id=run_id, started=now, rounds=int(t.get("rounds") or 0) + 1, error="")
                running += 1
                started.append(t["id"])
            else:
                t.update(status="failed", error=t.get("error") or "The hub would not start it (emergency stop on?)")
        if started or any(t.get("status") == "failed" for t in tasks):
            _save(tasks)
    return started


def add(title: str, *, agent: str = "auto", goal: bool = False) -> tuple[dict[str, Any], int]:
    title = str(title or "").strip()[:MAX_TITLE]
    if not title:
        return {"ok": False, "error": "A task needs a title"}, 400
    agent = str(agent or "auto").strip() or "auto"
    if agent != "auto":
        from api import agent_registry
        aid = agent_registry.resolve_agent_id(agent)
        if not aid or not agent_registry.is_delegatable(aid):
            return {"ok": False, "error": f"No agent called '{agent}' can take work on this machine"}, 400
        agent = aid
    now = time.time()
    task = {"id": "bt_" + uuid.uuid4().hex[:10], "title": title, "agent": agent, "goal": bool(goal), "status": "todo",
            "created": now, "updated": now, "rounds": 0, "run_id": "", "summary": "", "error": ""}
    with _LOCK:
        tasks = _load()
        if sum(1 for t in tasks if t.get("status") == "todo") >= MAX_TASKS // 2:
            return {"ok": False, "error": "The To do column is full"}, 409
        tasks.append(task)
        _save(tasks)
    pull()
    return {"ok": True, "task": next((t for t in _load() if t["id"] == task["id"]), task), **board()}, 200


def move(task_id: str, status: str) -> tuple[dict[str, Any], int]:
    """The owner moves a card: back to To do (run it again), Done, or "delete"."""
    with _LOCK:
        tasks = _load()
        t = next((x for x in tasks if x.get("id") == task_id), None)
        if not t:
            return {"ok": False, "error": "No such task"}, 404
        if status == "delete":
            tasks.remove(t)
        elif status in ("todo", "done"):
            if t.get("status") == "running" and status == "todo":
                return {"ok": False, "error": "It is running: stop it in the hub first"}, 409
            t.update(status=status, updated=time.time(), error="")
        else:
            return {"ok": False, "error": "status must be todo, done or delete"}, 400
        _save(tasks)
    pull()
    return {"ok": True, **board()}, 200


def on_run_completed(run: dict[str, Any]) -> None:
    """A delegation run ended: settle its card, re-queue an unfinished goal, then pull the next task."""
    rid = str((run or {}).get("id") or "")
    if not rid:
        return
    with _LOCK:
        tasks = _load()
        t = next((x for x in tasks if x.get("run_id") == rid and x.get("status") == "running"), None)
        if not t:
            return
        out = str(run.get("final_output") or run.get("final_summary") or "")
        ok = run.get("ok") is not False and run.get("status") != "error"
        t.update(updated=time.time(), summary=str(run.get("final_summary") or out)[:400], last_output=out[-4000:])
        if not ok:
            t.update(status="failed", error=str(run.get("error") or "The run failed")[:300])
        elif t.get("goal") and GOAL_MET not in out.upper() and int(t.get("rounds") or 0) < MAX_ROUNDS:
            t.update(status="todo")  # not there yet: the next round picks up from this one
        else:
            t.update(status="done", goal_met=bool(t.get("goal")) and GOAL_MET in out.upper())
        _save(tasks)
    pull()


def reconcile() -> None:
    """Cards left "running" by a restart whose run is gone go back to To do."""
    from api import agent_delegation
    with _LOCK:
        tasks = _load()
        changed = False
        for t in tasks:
            if t.get("status") == "running" and not agent_delegation.get_run(str(t.get("run_id") or "")):
                t.update(status="todo", run_id="", updated=time.time())
                changed = True
        if changed:
            _save(tasks)
    pull()
