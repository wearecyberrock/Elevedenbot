"""The Delegation Hub's Board: a task queue the agents pull from.

The owner drops tasks in "To do" (for one agent, or "auto" for the Manager to plan). The board starts the oldest
waiting task as a normal delegation run whenever fewer than ``MAX_PARALLEL`` board runs are working, so the agents
pull work one after another without being asked. A run's end moves its card to Done (or Failed) and pulls the next.

Goal mode: a goal card keeps going. When its run ends without the agent saying ``GOAL MET``, the card goes back to the
queue with what was done so far, up to ``MAX_ROUNDS`` rounds, then waits for the owner.

Every card works in its own ICM workspace (Interpretable Context Methodology: folder structure as agent architecture,
see the icm-architect skill): ``AGENTS.md`` routes, ``CONTEXT.md`` is the contract, ``status.md`` holds the state,
``rounds/`` keeps each run's result and ``output/`` the deliverables. Every agent on the card (Hermes, Claude Code,
Codex, Antigravity...) works in that one folder, so a goal's later rounds, and a person, pick up from the files.

A card whose folder has numbered ICM stage folders (a pack record, an ICM workbench) runs one stage per run through
``api/icm_runner.py``: only that stage's declared inputs go with the prompt, stages that passed with unchanged inputs
are skipped, a script check runs after the stage (a failed one sends the same stage back once with the reason), and a
check by a person moves the card to Review. Stage runs go straight to one agent; the Manager does not plan them.

Stored as one small JSON file in the delegation state folder (local to this machine: Desktop and VPS each keep
their own, like everything else in Assimilis).
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

MAX_PARALLEL = 2
MAX_TASKS = 200
MAX_ROUNDS = 5
MAX_TITLE = 2000
STATUSES = ("todo", "running", "review", "done", "failed")
GOAL_MET = "GOAL MET"

_LOCK = threading.RLock()
# Starts a run: (prompt, agents or None, context, workdir) -> run id or "". Replaced in tests.
Starter = Callable[[str, "list[str] | None", str, str], str]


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


def _start_run(prompt: str, agents: list[str] | None, context: str, workdir: str, model: str = "", workbench_id: str = "") -> str:
    from api import agent_delegation
    payload, status = agent_delegation.orchestrate_run(
        prompt,
        agents=agents,
        model=model,
        context=context,
        source="board",
        workdir=workdir,
        workbench_id=workbench_id,
    )
    return str(payload.get("run_id") or (payload.get("run") or {}).get("id") or "") if status < 300 else ""


_starter: Starter = _start_run


# The method every card's workspace follows; any agent can read it (Hermes also has it as a skill).
ICM_SKILL = Path(__file__).resolve().parents[2] / "hermes-agent" / "skills" / "autonomous-ai-agents" / "icm-architect" / "SKILL.md"


def workspace_root() -> Path:
    from api import agent_delegation
    return agent_delegation._state_dir() / "agent_hub" / "board"


def workspace(t: dict[str, Any]) -> Path:
    """The card's ICM workspace, made on first use. The files a person or agent changes are never overwritten."""
    root = workspace_root() / re.sub(r"[^A-Za-z0-9_-]", "", str(t["id"]))[:40]
    (root / "rounds").mkdir(parents=True, exist_ok=True)
    (root / "output").mkdir(exist_ok=True)
    who = "the Manager picks the agents" if (t.get("agent") or "auto") == "auto" else f"agent: {t['agent']}"
    kind = "Goal (keeps going, round after round, until it is met)" if t.get("goal") else "Task (one run)"
    files = {
        "AGENTS.md": f"""# {t['title'][:80]}

ICM workspace for one Delegation Hub Board card. Read this, then `CONTEXT.md`, then `status.md`.

| Where | What |
|---|---|
| `CONTEXT.md` | The job: inputs, process, outputs, check |
| `status.md` | Where the work stands (first line is the status) |
| `rounds/` | One file per run: what each round did (written by the Board) |
| `output/` | The deliverables |

Card {t['id']} · {kind} · {who}.
Method: the icm-architect skill (Interpretable Context Methodology), `{ICM_SKILL}`.
One folder, one job; status lives on disk.
""",
        "CONTEXT.md": f"""# Contract

## Inputs
- The task: {t['title']}
- `status.md` and the latest file in `rounds/` (what was already done)

## Process
Read the inputs, do the next useful piece of work, put files you make in `output/`.

## Outputs
- Deliverables in `output/`
- `status.md`: first line `done`, `in progress` or `blocked: <why>`, then what is left

## Check
{"The goal is met when the agent ends its answer with the line GOAL MET. The Board then stops." if t.get("goal") else "The owner reviews `output/` and the last round on the Board."}
""",
        "status.md": "not started\n",
    }
    for name, text in files.items():
        f = root / name
        if not f.exists():
            f.write_text(text, encoding="utf-8")
    return root


def _record_round(t: dict[str, Any], out: str, ok: bool) -> None:
    """The run's result goes on disk, so the next round (and a person) can read it."""
    try:
        root = workspace(t)
        n = int(t.get("rounds") or 1)
        (root / "rounds" / f"round-{n:02d}.md").write_text(
            f"# Round {n}\n\nResult: {'ok' if ok else 'failed'}\n\n{out.strip() or '(no text)'}\n", encoding="utf-8")
    except OSError:
        pass


def board() -> dict[str, Any]:
    with _LOCK:
        tasks = _load()
    cols = {s: [t for t in tasks if t.get("status") == s] for s in STATUSES}
    cols["todo"].sort(key=lambda t: t.get("created", 0))
    for s in ("running", "review", "done", "failed"):
        cols[s].sort(key=lambda t: t.get("updated", 0), reverse=True)
    return {"ok": True, "columns": cols, "counts": {s: len(v) for s, v in cols.items()}, "max_parallel": MAX_PARALLEL}


def _workdir(t: dict[str, Any]) -> str:
    """Where the card's runs work: a pack record's own folder (set by api/packs.py), else the card's workspace."""
    w = str(t.get("workdir") or "")
    return w if w and Path(w).is_dir() else str(workspace(t))


def _prompt(t: dict[str, Any]) -> tuple[str, str]:
    where = (f"\n\nWork in your current folder, an ICM workspace ({workspace(t)}): read AGENTS.md, CONTEXT.md and "
             "status.md first, put what you make in output/, and update status.md before you finish.")
    if t.get("workdir"):
        where = ""  # a pack card's title already says where and how to work
    if not t.get("goal"):
        return t["title"] + where, ""
    context = ""
    if t.get("last_output"):
        context = f"Round {t.get('rounds', 0)} of this goal ended with:\n{str(t['last_output'])[-3000:]}"
    return (f"GOAL MODE. Work toward this goal and carry on from where the last round stopped:\n{t['title']}\n\n"
            f"When the goal is fully met, end your answer with the line {GOAL_MET}. If it is not met yet, say what is left."
            + where), context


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
            icm = _icm_stage(t)
            if icm is False:
                continue  # every stage has passed: _icm_stage closed the card
            if icm:
                prompt, context = icm["prompt"], ""
                if agent == "auto":
                    agent = icm.get("agent") or icm.get("learned_agent") or "hermes"
                t["icm"] = {k: icm[k] for k in ("stage", "reason", "inputs_hash", "tokens_est", "attempt", "skipped")}
                t["icm"]["agent"], t["icm"]["ledger"] = agent, icm["ledger"]
            model_arg = ""
            wb_id = str(t.get("workbench_id") or "")
            if t.get("model_route") or t.get("profile_route"):
                try:
                    from api import delegation_routes
                    rr = delegation_routes.resolve_route(
                        f"route:{t['model_route']}" if t.get("model_route") else "",
                        str(t.get("profile_route") or ""),
                    )
                    if rr.get("model"):
                        model_arg = rr["model"]
                    if agent == "auto" and rr.get("agent"):
                        agent = rr["agent"]
                    if rr.get("instructions"):
                        context = (rr["instructions"] + "\n\n" + context).strip()
                except Exception:
                    pass
            try:
                if _starter is _start_run:
                    run_id = _start_run(prompt, None if agent == "auto" else [agent], context, _workdir(t), model=model_arg, workbench_id=wb_id)
                else:
                    run_id = _starter(prompt, None if agent == "auto" else [agent], context, _workdir(t))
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
        if started or any(t.get("status") in ("failed", "done") for t in tasks):
            _save(tasks)
    return started


def _icm_stage(t: dict[str, Any]) -> dict[str, Any] | bool | None:
    """The next ICM stage of a staged card's folder (api/icm_runner.py); None for an ordinary card; False when every
    stage has passed (the card is then done)."""
    w = str(t.get("workdir") or "")
    if not w or not Path(w).is_dir():
        return None
    try:
        from api import icm_runner
        if not icm_runner.is_staged(w):
            return None
        info = icm_runner.stage_prompt(w, task=str(t.get("label") or t.get("title") or ""))
    except Exception as exc:  # noqa: BLE001 - a broken folder runs as an ordinary card, never stops the board
        t["error"] = f"ICM stages could not be read: {exc}"[:300]
        return None
    if info is None:
        t.update(status="done", updated=time.time(), summary="Every stage passed its check.", error="")
        return False
    return info


def add(
    title: str,
    *,
    agent: str = "auto",
    goal: bool = False,
    workdir: str = "",
    label: str = "",
    model_route: str = "",
    profile_route: str = "",
    workbench_id: str = "",
    stage: str = "",
) -> tuple[dict[str, Any], int]:
    """A new card. ``workdir`` and ``label`` come from server code only (packs), never from a request body."""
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
    if model_route:
        task["model_route"] = str(model_route).strip().lower()[:40]
    if profile_route:
        task["profile_route"] = str(profile_route).strip().lower()[:40]
    if workbench_id:
        task["workbench_id"] = str(workbench_id).strip()[:80]
        if not workdir:
            try:
                from api import icm_workbench
                wb = icm_workbench.get_workbench(task["workbench_id"])
                if wb and wb.get("exists"):
                    workdir = str(wb["path"])
            except Exception:
                pass
    if stage:
        task["stage"] = str(stage).strip()[:60]
    if workdir:
        task["workdir"] = str(workdir)
    if label:
        task["label"] = str(label)[:200]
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
        elif status in ("todo", "review", "done"):
            if t.get("status") == "running" and status == "todo":
                return {"ok": False, "error": "It is running: stop it in the hub first"}, 409
            t.update(status=status, updated=time.time(), error="")
        else:
            return {"ok": False, "error": "status must be todo, review, done or delete"}, 400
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
        _record_round(t, out, ok)
        icm = t.get("icm") if isinstance(t.get("icm"), dict) else None
        if icm and t.get("workdir"):
            _settle_icm(t, icm, ok, out)
        elif not ok:
            t.update(status="failed", error=str(run.get("error") or "The run failed")[:300])
        elif t.get("goal") and GOAL_MET not in out.upper() and int(t.get("rounds") or 0) < MAX_ROUNDS:
            t.update(status="todo")  # not there yet: the next round picks up from this one
        else:
            t.update(status="done", goal_met=bool(t.get("goal")) and GOAL_MET in out.upper())
        _save(tasks)
    pull()


def _settle_icm(t: dict[str, Any], icm: dict[str, Any], ok: bool, out: str) -> None:
    """After a stage run: a passed script check runs the next stage, a failed one this stage again (once), a check by a
    person waits in Review."""
    try:
        from api import icm_runner
        res = icm_runner.record_run(t["workdir"], icm, agent=str(icm.get("agent") or ""), ok=ok, output=out)
    except Exception as exc:  # noqa: BLE001 - settle the card even if the folder went away
        res = {"stage": icm.get("stage"), "check": "", "next": "failed" if not ok else "review"}
        t["error"] = f"ICM stage record failed: {exc}"[:300]
    nxt, stage = res.get("next"), res.get("stage")
    t["icm_last"] = {"stage": stage, "check": res.get("check") or "", "next": nxt,
                     "tokens_est": icm.get("tokens_est", 0)}
    if nxt in ("continue", "retry"):
        t.update(status="todo")
        t["summary"] = (f"{stage} passed its script check; next stage queued." if nxt == "continue"
                        else f"{stage} failed its script check ({res.get('check')}); running that stage again.")
    elif nxt == "review":
        t.update(status="review", summary=f"{stage} is done and waits for its check (see {stage}/CONTEXT.md).")
    else:
        t.update(status="failed", error=t.get("error") or (
            f"{stage} failed its check twice: {res.get('check')}" if ok else str(out or "The run failed")[:300]))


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
