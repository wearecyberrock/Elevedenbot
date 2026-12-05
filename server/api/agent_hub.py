"""The Assimilis agent hub: agents hand work to each other on their own (owner, 2026-11-29).

Any agent (Hermes through its plugin, OpenCode / Claude Code / Codex through the assimilis-hub MCP server, the
Delegation object, the REST API) submits a run: "agent X, do this". The hub starts X's real runtime
(api/agent_runtimes.py) in its own thread and answers at once with the run id; the caller checks back (or waits a
bounded time). X can hand parts on the same way, so a job becomes a tree of runs under one root.

* **Saved:** every run is a file (<STATE_DIR>/agent_hub/runs/<id>.json), so a restart loses nothing. Runs that were
  in flight when the server stopped are marked "interrupted" and can be retried.
* **Shared board:** each root run has a board: notes any agent on the job posts (findings, files, questions for a
  named agent). Results are posted there too, so the agents see each other's work.
* **Limits (so two agents can never bounce a job forever or burn the credits):** a handoff chain is at most
  MAX_DEPTH deep; one agent appears at most MAX_SAME_AGENT times in a chain; one job has at most MAX_RUNS_PER_ROOT
  runs and MAX_ROOT_SECONDS of wall time; at most MAX_ACTIVE_ROOTS jobs run at once. No approval is asked for a
  handoff (owner's decision); the limits are the only brake.
* **Visible:** every run shows live in the Delegation object (agent_delegation.record_external_event).
* **No double runs:** a submit returns the run id first; waiting never re-submits.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from api import agent_registry

logger = logging.getLogger(__name__)

MAX_DEPTH = int(os.environ.get("ASSIMILIS_HUB_MAX_DEPTH", "4"))
MAX_SAME_AGENT = 2
MAX_RUNS_PER_ROOT = int(os.environ.get("ASSIMILIS_HUB_MAX_RUNS", "20"))
MAX_ROOT_SECONDS = int(os.environ.get("ASSIMILIS_HUB_MAX_SECONDS", "3600"))
MAX_ACTIVE_ROOTS = int(os.environ.get("ASSIMILIS_HUB_MAX_ACTIVE", "4"))
MAX_WAIT_SECONDS = 120
MAX_NOTES = 400
MAX_NOTE_CHARS = 8000
MAX_TASK_CHARS = 40000
RUN_ID_RE = re.compile(r"^hub_[0-9a-f]{12}$")
ACTIVE = ("queued", "running")
FINAL = ("done", "error", "unavailable", "interrupted", "cancelled")

_LOCK = threading.RLock()
_CHANGED = threading.Condition(_LOCK)
_RECOVERED = [False]


class HubError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


# ── storage ──────────────────────────────────────────────────────────────────────────────────────────────────

def _dir() -> Path:
    from api import agent_delegation
    p = agent_delegation._state_dir() / "agent_hub" / "runs"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _path(run_id: str) -> Path:
    if not RUN_ID_RE.match(str(run_id or "")):
        raise HubError(400, "bad run id")
    return _dir() / f"{run_id}.json"


def _load(run_id: str) -> dict | None:
    try:
        return json.loads(_path(run_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save(run: dict) -> None:
    run["updated"] = time.time()
    p = _path(run["id"])
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(run, indent=1), encoding="utf-8")
    os.replace(tmp, p)


def _all() -> list[dict]:
    out = []
    for f in _dir().glob("hub_*.json"):
        try:
            out.append(json.loads(f.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    return out


def _recover() -> None:
    """Runs in flight when the server stopped are interrupted, not silently lost."""
    if _RECOVERED[0]:
        return
    with _LOCK:
        if _RECOVERED[0]:
            return
        _RECOVERED[0] = True
        for run in _all():
            if run.get("status") in ACTIVE and run.get("pid") != os.getpid():
                run["status"] = "interrupted"
                run["error"] = "The server restarted while this run was in flight. Retry it to run it again."
                run["finished"] = time.time()
                _save(run)


def _public(run: dict, *, with_board: bool = False) -> dict:
    keep = ("id", "root", "parent", "depth", "chain", "agent", "agent_label", "from", "task", "status", "created",
            "started", "finished", "text", "via", "model", "error", "need", "children", "source", "files", "workdir")
    out = {k: run.get(k) for k in keep if k in run}
    if with_board:
        root = run if run.get("id") == run.get("root") else (_load(run.get("root", "")) or run)
        out["board"] = root.get("notes", [])[-60:]
    return out


# ── live view in the Delegation object ───────────────────────────────────────────────────────────────────────

def _show(run: dict, status: str, *, thought: str = "", summary: str = "", output: str = "", error: str = "") -> None:
    try:
        from api import agent_delegation
        agent_delegation.record_external_event({
            "run_id": run["root"], "step_id": run["id"], "agent": run["agent"],
            "manager": run.get("from") or "hermes", "task": run["task"][:500], "status": status,
            "thought": thought, "summary": summary, "output": output[:20000], "error": error,
            "source": run.get("source") or "agent-hub", "model": run.get("model") or "",
            "elapsed_ms": int(((run.get("finished") or time.time()) - (run.get("started") or run["created"])) * 1000),
            # lineage: the Command Office ties a handed-on run to the pod that spawned it
            "parent_step": run.get("parent") or "",
            "parent_agent": run.get("from") if run.get("parent") else "",
            "depth": int(run.get("depth") or 0),
            "subagents": list(run.get("bots") or []),
        })
    except Exception as exc:
        logger.debug("hub live view: %s", exc)


# ── the board ────────────────────────────────────────────────────────────────────────────────────────────────

def post_note(run_id: str, from_agent: str, text: str, to: str = "") -> dict:
    """Post a note on the board of the job ``run_id`` belongs to. ``to`` names the agent it is for (optional)."""
    _recover()
    text = str(text or "").strip()
    if not text:
        raise HubError(400, "a note needs text")
    with _LOCK:
        run = _load(run_id)
        if not run:
            raise HubError(404, "no such run")
        root = run if run["id"] == run["root"] else _load(run["root"])
        if not root:
            raise HubError(404, "the job's root run is gone")
        note = {"from": str(from_agent or "agent")[:40], "to": str(to or "")[:40], "run": run_id,
                "text": text[:MAX_NOTE_CHARS], "at": time.time()}
        root.setdefault("notes", []).append(note)
        root["notes"] = root["notes"][-MAX_NOTES:]
        _save(root)
        _CHANGED.notify_all()
    _show(run, run.get("status") if run.get("status") in ("done", "error") else "working",
          thought=f"note from {note['from']}{(' to ' + note['to']) if note['to'] else ''}: {text[:200]}")
    return note


def notes(run_id: str, *, for_agent: str = "", since: float = 0) -> list[dict]:
    _recover()
    run = _load(run_id)
    if not run:
        raise HubError(404, "no such run")
    root = run if run["id"] == run["root"] else (_load(run["root"]) or {})
    out = [n for n in root.get("notes", []) if n.get("at", 0) > float(since or 0)]
    if for_agent:
        out = [n for n in out if not n.get("to") or n.get("to") == for_agent]
    return out


def board_text(run_id: str, limit_chars: int = 24000) -> str:
    lines = [f"[{n['from']}{(' → ' + n['to']) if n.get('to') else ''}] {n['text']}" for n in notes(run_id)]
    text = "\n\n".join(lines)
    return text[-limit_chars:]


# ── submit / run ─────────────────────────────────────────────────────────────────────────────────────────────

def _latest_active_run_of(agent: str) -> dict | None:
    runs = [r for r in _all() if r.get("agent") == agent and r.get("status") in ACTIVE]
    return max(runs, key=lambda r: r.get("created", 0)) if runs else None


def submit(agent: str, task: str, *, context: str = "", parent: str = "", from_agent: str = "", model: str = "",
           bot_name: str = "", bots: list[str] | None = None, source: str = "") -> dict:
    """Start ``agent`` on ``task`` and return the run at once (status 'queued'). Limits raise HubError(429)."""
    _recover()
    task = str(task or "").strip()
    if not task:
        raise HubError(400, "a task is required")
    if len(task) > MAX_TASK_CHARS:
        raise HubError(413, f"task is longer than {MAX_TASK_CHARS} characters")
    raw = str(agent or "auto").strip()
    reason = ""
    if raw.lower() == "auto":
        from api import agent_delegation
        agent_id, reason = agent_delegation.choose_agent_for_task(task)
    else:
        agent_id = agent_registry.resolve_agent_id(raw) or ""
        if not agent_id or not agent_registry.is_delegatable(agent_id):
            valid = ", ".join(a["id"] for a in agent_registry.delegatable_agents())
            raise HubError(400, f"Unknown agent '{raw}'. Agents: {valid}")
    from_agent = str(from_agent or "").strip()[:40]

    with _LOCK:
        par = None
        if parent:
            par = _load(parent)
            if not par:
                raise HubError(404, f"parent run {parent} not found")
        elif from_agent and from_agent not in ("owner", "ui", "assimilis"):
            # An agent that forgot parent_run is still inside the job it is working on.
            par = _latest_active_run_of(from_agent)
        if par:
            root_id, depth, chain = par["root"], int(par.get("depth", 0)) + 1, list(par.get("chain") or []) + [agent_id]
            root = _load(root_id) or par
            if root.get("status") == "cancelled":
                raise HubError(409, "this job was cancelled")
            if depth > MAX_DEPTH:
                raise HubError(429, f"handoff limit: a job can hand work on at most {MAX_DEPTH} levels deep. Do this part yourself.")
            if chain.count(agent_id) > MAX_SAME_AGENT:
                raise HubError(429, f"loop guard: {agent_id} is already on this job {MAX_SAME_AGENT} times. Do this part yourself.")
            if len(chain) >= 4 and chain[-2:] == chain[-4:-2]:
                raise HubError(429, "loop guard: a job cannot pass straight back and forth between the same agents.")
            job_runs = [r for r in _all() if r.get("root") == root_id]
            if len(job_runs) >= MAX_RUNS_PER_ROOT:
                raise HubError(429, f"budget: this job already has {MAX_RUNS_PER_ROOT} runs. Finish with what you have.")
            if time.time() - float(root.get("created", time.time())) > MAX_ROOT_SECONDS:
                raise HubError(429, f"budget: this job has run for over {MAX_ROOT_SECONDS // 60} minutes. Finish with what you have.")
        else:
            active_roots = {r.get("root") for r in _all() if r.get("status") in ACTIVE}
            if len(active_roots) >= MAX_ACTIVE_ROOTS:
                raise HubError(429, f"{MAX_ACTIVE_ROOTS} jobs are already running. Wait for one to finish.")
            depth, chain, root_id = 0, [agent_id], ""
        run_id = "hub_" + uuid.uuid4().hex[:12]
        spec = agent_registry.AGENT_BY_ID[agent_id]
        run = {
            "id": run_id, "root": root_id or run_id, "parent": par["id"] if par else "", "depth": depth, "chain": chain,
            "agent": agent_id, "agent_label": spec["label"], "from": from_agent or (par["agent"] if par else "owner"),
            "task": task, "context": str(context or "")[:MAX_TASK_CHARS], "model": str(model or "")[:200],
            "bot_name": str(bot_name or "")[:80], "bots": [str(b)[:40] for b in (bots or [])][:5],
            "source": str(source or "")[:40], "status": "queued", "created": time.time(), "started": 0, "finished": 0,
            "text": "", "via": "", "error": "", "need": "", "children": [], "notes": [], "pid": os.getpid(),
        }
        if reason:
            run["route_reason"] = reason
        _save(run)
        if par:
            par.setdefault("children", []).append(run_id)
            _save(par)
        _CHANGED.notify_all()
    _show(run, "queued", thought=reason or f"{run['from']} handed this to {spec['label']}.")
    threading.Thread(target=_execute, args=(run_id,), name=f"hub-{run_id}", daemon=True).start()
    return _public(run)


def _execute(run_id: str) -> None:
    from api import agent_delegation, agent_runtimes
    with _LOCK:
        run = _load(run_id)
        if not run or run.get("status") != "queued":
            return
        run["status"], run["started"] = "running", time.time()
        if not run.get("model"):
            run["model"] = agent_delegation._effective_model_for(run["agent"])
        _save(run)
        _CHANGED.notify_all()
    _show(run, "working", thought=f"{run['agent_label']} started.")
    root_id = run["root"]
    task = run["task"] + (f"\n\nContext:\n{run['context']}" if run.get("context") else "")

    def note(msg: str) -> None:
        _show(run, "working", thought=str(msg)[:300])

    try:
        res = agent_runtimes.run(
            run["agent"], task, model=run.get("model") or "", run_id=run_id, depth=int(run.get("depth", 0)),
            bot_name=run.get("bot_name", ""), bots=run.get("bots") or None, note=note,
            workdir=str(agent_runtimes.work_dir(root_id)),
            post=lambda who, text: post_note(run_id, who, text), board=lambda: board_text(run_id))
        status, error, need = "done", "", ""
    except agent_runtimes.AgentUnavailable as exc:
        res, status, error, need = {}, "unavailable", exc.reason, exc.need
    except Exception as exc:  # the agent ran and failed
        logger.warning("hub run %s (%s) failed: %s", run_id, run["agent"], exc)
        res, status, error, need = {}, "error", str(exc)[:600], ""
    with _LOCK:
        cur = _load(run_id) or run
        if cur.get("status") == "cancelled":
            status = "cancelled"
        cur.update(status=status, finished=time.time(), text=str(res.get("text") or "")[:200000],
                   via=str(res.get("via") or ""), error=error, need=need)
        if res.get("model"):
            cur["model"] = str(res["model"])
        for k in ("session_id", "project", "files", "squad"):
            if res.get(k):
                cur[k] = res[k]
        _save(cur)
        _CHANGED.notify_all()
    if status == "done":
        try:
            post_note(run_id, run["agent"], f"Result: {cur['text'][:3000]}")
        except HubError:
            pass
        _show(cur, "done", summary=f"{run['agent_label']} finished.", output=cur["text"])
    else:
        _show(cur, "error", error=error + (f" — {need}" if need else ""), summary=f"{run['agent_label']}: {error[:160]}")
    try:
        agent_delegation._append_log({
            "id": run_id, "agent": run["agent"], "agent_label": run["agent_label"], "manager": run.get("from") or "",
            "manager_label": run.get("from") or "", "category": agent_registry.AGENT_BY_ID[run["agent"]]["category"],
            "task": run["task"][:240], "ok": status == "done", "via": cur.get("via", ""), "model": cur.get("model", ""),
            "elapsed_ms": int((cur["finished"] - cur["started"]) * 1000), "created_at": agent_delegation._utc_now(),
            "preview": (cur.get("text") or error)[:240],
        })
    except Exception:
        pass


# ── reading ──────────────────────────────────────────────────────────────────────────────────────────────────

def get(run_id: str, *, wait_seconds: float = 0, with_board: bool = False) -> dict:
    """The run (and its job's board). With ``wait_seconds`` (at most MAX_WAIT_SECONDS) it waits for it to finish."""
    _recover()
    deadline = time.monotonic() + max(0.0, min(float(wait_seconds or 0), MAX_WAIT_SECONDS))
    with _LOCK:
        run = _load(run_id)
        if not run:
            raise HubError(404, "no such run")
        while run.get("status") in ACTIVE and time.monotonic() < deadline:
            _CHANGED.wait(timeout=min(2.0, max(0.05, deadline - time.monotonic())))
            run = _load(run_id) or run
    return _public(run, with_board=with_board)


def list_runs(*, root: str = "", limit: int = 30, active_only: bool = False) -> list[dict]:
    _recover()
    runs = _all()
    if root:
        runs = [r for r in runs if r.get("root") == root]
    if active_only:
        runs = [r for r in runs if r.get("status") in ACTIVE]
    runs.sort(key=lambda r: r.get("created", 0), reverse=True)
    return [_public(r) for r in runs[: max(1, min(int(limit or 30), 200))]]


def cancel(run_id: str) -> dict:
    """Stop a job taking new handoffs (its running agents finish their current turn; their results are kept)."""
    with _LOCK:
        run = _load(run_id)
        if not run:
            raise HubError(404, "no such run")
        root = _load(run["root"]) or run
        for r in [x for x in _all() if x.get("root") == root["id"]]:
            if r.get("status") in ACTIVE:
                r["status"], r["finished"], r["error"] = "cancelled", time.time(), "cancelled by the owner"
            if r["id"] == root["id"]:
                r["status"] = "cancelled" if r.get("status") in ACTIVE + ("cancelled",) else r.get("status")
            _save(r)
        _CHANGED.notify_all()
    return _public(_load(run_id) or run)


def retry(run_id: str) -> dict:
    """Run an interrupted, failed or unavailable run again (as a new run with the same job)."""
    run = _load(run_id)
    if not run:
        raise HubError(404, "no such run")
    if run.get("status") not in ("interrupted", "error", "unavailable", "cancelled"):
        raise HubError(409, f"run is {run.get('status')}")
    return submit(run["agent"], run["task"], context=run.get("context", ""), parent=run.get("parent", ""),
                  from_agent=run.get("from", "") if run.get("parent") else "owner", model=run.get("model", ""),
                  bot_name=run.get("bot_name", ""), bots=run.get("bots") or None, source="retry")


def agents() -> list[dict]:
    """The agents a run can be handed to, with what they are for."""
    return [{"id": a["id"], "label": a["label"], "category": a["category"], "info": a.get("info", "")}
            for a in agent_registry.delegatable_agents()]


# ── one HTTP entry point ─────────────────────────────────────────────────────────────────────────────────────

def handle(body: dict, *, caller: str = "") -> tuple[dict, int]:
    """{"op": "submit" | "get" | "wait" | "list" | "note" | "notes" | "cancel" | "retry" | "agents", ...}"""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    op = str(body.get("op") or "")
    try:
        if op == "submit":
            run = submit(body.get("agent") or "auto", body.get("task") or "", context=body.get("context") or "",
                         parent=str(body.get("parent_run") or body.get("parent") or ""),
                         from_agent=str(body.get("from_agent") or caller or ""), model=str(body.get("model") or ""),
                         bot_name=str(body.get("bot_name") or ""),
                         bots=body.get("bots") if isinstance(body.get("bots"), list) else None,
                         source=str(body.get("source") or caller or "api"))
            if body.get("wait_seconds"):
                run = get(run["id"], wait_seconds=float(body["wait_seconds"]), with_board=False)
            return {"ok": True, "run": run}, 200
        if op in ("get", "wait"):
            return {"ok": True, "run": get(str(body.get("run_id") or ""), wait_seconds=float(body.get("wait_seconds") or (30 if op == "wait" else 0)),
                                           with_board=bool(body.get("board", True)))}, 200
        if op == "list":
            return {"ok": True, "runs": list_runs(root=str(body.get("root") or ""), limit=int(body.get("limit") or 30),
                                                  active_only=bool(body.get("active")))}, 200
        if op == "note":
            return {"ok": True, "note": post_note(str(body.get("run_id") or ""), str(body.get("from_agent") or caller or "agent"),
                                                  str(body.get("text") or ""), str(body.get("to") or ""))}, 200
        if op == "notes":
            return {"ok": True, "notes": notes(str(body.get("run_id") or ""), for_agent=str(body.get("for_agent") or ""),
                                               since=float(body.get("since") or 0))}, 200
        if op == "cancel":
            return {"ok": True, "run": cancel(str(body.get("run_id") or ""))}, 200
        if op == "retry":
            return {"ok": True, "run": retry(str(body.get("run_id") or ""))}, 200
        if op == "agents":
            return {"ok": True, "agents": agents()}, 200
        if op in ("list_keys", "get_key", "list_mcp"):
            from api import key_vault
            return key_vault.handle(body, caller=caller or "agent", owner=False)
        if op in ("recall", "remember", "facts", "memory_status", "owner_memory"):
            from api import memory_hub
            return memory_hub.handle(dict(body, op="status" if op == "memory_status" else op), caller=caller)
        if op in ("vault_list", "vault_read", "vault_write", "vault_search", "vault_resolve_uri", "vault_health"):
            from api import agent_delegation, world_vault
            mapped = {
                "vault_list": "tree",
                "vault_read": "read",
                "vault_write": "write",
                "vault_search": "search",
                "vault_resolve_uri": "resolve_uri",
                "vault_health": "health",
            }[op]
            res, code = world_vault.handle(dict(body, op=mapped))
            try:
                agent_delegation.emit_memory_access(
                    tier="local",
                    op=mapped,
                    agent=caller or str(body.get("from_agent") or "hermes"),
                    target=str(body.get("path") or body.get("uri") or body.get("q") or ""),
                    ok=(code == 200),
                )
            except Exception:
                pass
            if isinstance(res, dict) and "ok" not in res:
                res = {"ok": code == 200, **res}
            return res, code
    except HubError as exc:
        return {"ok": False, "error": str(exc)}, exc.status
    except (TypeError, ValueError) as exc:
        return {"ok": False, "error": str(exc)[:200]}, 400
    return {"ok": False, "error": "op must be submit, get, wait, list, note, notes, cancel, retry, agents, recall,"
                                  " remember, facts, list_keys, get_key, list_mcp or vault_*"}, 400
