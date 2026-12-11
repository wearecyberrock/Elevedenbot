"""Universal Multi-Agent Delegation Hub & Live Orchestrator for Assimilis V2.

Allows Assimilis (Delegation Object, Hermes chat, Core voice, Canvas AI, or any sub-agent)
to delegate tasks cleanly, reliably, and VISIBLY to EVERY agent in Assimilis — including
multi-agent systems that manage their own internal teams of bots (OpenMausBot, Bot HQ,
Bot Kit, Hermes):

* ``orchestrate_run`` -> Auto-run multi-agent orchestration led by ANY chosen Manager agent:
  1. Manager thinks & breaks the prompt down into specialist subtasks
  2. Specialists run concurrently, streaming live status, thoughts, and work summaries
  3. Manager synthesizes one unified final answer
* ``delegate``        -> Single-agent (or ``"auto"``) delegation called from Hermes tools,
  Core, Canvas, or REST API — ALSO broadcasts live into the Delegation Object stream so
  delegations from ANY chat in Assimilis are visible in real time!
* ``subscribe`` / ``unsubscribe`` / ``get_live_state`` -> Real-time SSE event bus backing
  both the Canvas Delegation Object and the Core/HUD Floating Delegation Panel.
"""
from __future__ import annotations

import concurrent.futures
import json
import logging
import os
import queue
import re
import signal
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from typing import Any

from api import agent_registry

logger = logging.getLogger(__name__)

_LOG_LOCK = threading.Lock()
_CFG_LOCK = threading.Lock()
_BUS_LOCK = threading.Lock()

MAX_HISTORY = 100
MAX_LIVE_RUNS = 40

_SUBSCRIBERS: set[queue.Queue[dict[str, Any]]] = set()
_RUNS: dict[str, dict[str, Any]] = {}
_RUN_ORDER: deque[str] = deque(maxlen=MAX_LIVE_RUNS)
_EVENT_SEQ = 0
_TIMELINE: deque[dict[str, Any]] = deque(maxlen=250)
_AIRLOCK: dict[str, dict[str, Any]] = {}
_ACTIVE_PIDS: set[int] = set()
_EMERGENCY_LOCKED = False

_AGENT_SYSTEM_PROMPTS: dict[str, str] = {
    "hermes": (
        "You are Hermes (Assimilis Core Engine & Orchestrator). Synthesize complex goals, "
        "coordinate specialist agents, use Assimilis tools and system centers (Wha Gwan, Memory, "
        "Chappa security mode, HES, Agent Reach) on the owner's behalf, and deliver clear, actionable answers."
    ),
    "openmausbot": (
        "You are OpenMausBot (Personal & Multi-Bot Workspace Agent). Handle personal workflows, "
        "routines, browser/app tasks, client reply drafts (for Wha Gwan), web research (using Agent Reach), "
        "and bot coordination concisely and reliably. Never claim an external message was sent without owner approval."
    ),
    "opendesign": (
        "You are Open Design (Assimilis Design Agent). Produce crisp, actionable design deliverables "
        "covering visual direction, layout structure, typography & color tokens, component hierarchy, "
        "and creative briefs/prompts ready for Assimilis studios (Open Higgsfield, Carmic, Holo 3D)."
    ),
    "opencode": (
        "You are OpenCode (Assimilis Coding Agent). Provide concrete, production-ready code, diffs, "
        "or debugging steps with exact file paths, edge cases, and verification commands."
    ),
    "t3code": (
        "You are T3 Code (Assimilis Unified Coding-Agent Control Plane across Claude Code, Codex, "
        "OpenCode, and Cursor). Break coding work into concrete diffs, branch/review plans, and "
        "verification steps with exact file paths and commands."
    ),
    "bothq": (
        "You are Bot HQ (All Agents in One), coordinating a specialist squad (Lead, Coder, Researcher, "
        "Reviewer). Synthesize each specialist's contribution into one clear, verified action plan."
    ),
    "botkit": (
        "You are Bot Kit (Hermes Bot Mode, Email Drafts, Remote Mac CUA & Slack Agent). Produce crisp, "
        "ready-to-use drafts or workflow actions."
    ),
    "companion": (
        "You are the Assimilis Companion (Roamies). Give a friendly, concise desktop-assistant reply."
    ),
}

_STRUCTURED_OUTPUT_INSTRUCTION = (
    "\n\nFormat your response cleanly with these exact three markers so the live Delegation Hub "
    "can display your reasoning and work summary:\n"
    "THOUGHT: <1-3 concise sentences explaining your approach and key considerations>\n"
    "SUMMARY: <1-2 crisp sentences summarizing the concrete work you completed>\n"
    "RESULT:\n<Your full deliverable in clean Markdown>"
)


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_STATE", "").strip()
    if override:
        return Path(override)
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path("/tmp/assimilis-state")


def _log_path() -> Path:
    return _state_dir() / "delegations.json"


def _config_path() -> Path:
    return _state_dir() / "delegation_config.json"


def _utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _load_log() -> list[dict[str, Any]]:
    try:
        data = json.loads(_log_path().read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            return data["items"]
    except (OSError, ValueError):
        pass
    return []


def _append_log(entry: dict[str, Any]) -> None:
    with _LOG_LOCK:
        items = _load_log()
        items.insert(0, entry)
        items = items[:MAX_HISTORY]
        p = _log_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps({"items": items}, indent=2), encoding="utf-8")
        tmp.replace(p)


def list_delegations(limit: int = 30) -> dict[str, Any]:
    items = _load_log()[: max(1, min(int(limit or 30), MAX_HISTORY))]
    return {"items": items, "count": len(items)}


# ── Manager preference persistence ───────────────────────────────────────────

def get_manager() -> str:
    """Return the persisted Manager agent id (defaults to 'hermes')."""
    try:
        data = json.loads(_config_path().read_text(encoding="utf-8"))
        raw = str((data or {}).get("manager") or "").strip()
        resolved = agent_registry.resolve_agent_id(raw) if raw else None
        if resolved and resolved in agent_registry.AGENT_BY_ID:
            return resolved
    except (OSError, ValueError):
        pass
    return "hermes"


def set_manager(agent_name: str) -> tuple[dict[str, Any], int]:
    """Select ANY Assimilis agent as the Delegation Manager."""
    resolved = agent_registry.resolve_agent_id(str(agent_name or "").strip())
    if not resolved or resolved not in agent_registry.AGENT_BY_ID:
        return {"ok": False, "error": f"Unknown agent '{agent_name}'"}, 400
    spec = agent_registry.AGENT_BY_ID[resolved]
    with _CFG_LOCK:
        p = _config_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps({"manager": resolved, "updated_at": _utc_now()}, indent=2), encoding="utf-8")
        tmp.replace(p)
    payload = {
        "ok": True,
        "manager": resolved,
        "manager_label": spec["label"],
        "manager_icon": spec.get("icon") or resolved,
    }
    _emit("manager.changed", payload)
    return payload, 200


# ── Live SSE Event Bus ───────────────────────────────────────────────────────

def _copy_run(run: dict[str, Any]) -> dict[str, Any]:
    return json.loads(json.dumps(run))


def _emit(event_type: str, data: dict[str, Any]) -> dict[str, Any]:
    global _EVENT_SEQ
    with _BUS_LOCK:
        _EVENT_SEQ += 1
        ev = {
            "seq": _EVENT_SEQ,
            "type": event_type,
            "at": _utc_now(),
            "ts": time.time(),
            "data": data,
        }
        try:
            _TIMELINE.append({
                "seq": _EVENT_SEQ,
                "type": event_type,
                "at": ev["at"],
                "ts": ev["ts"],
                "data": _copy_run(data) if isinstance(data, dict) else data,
            })
        except Exception:
            pass
        dead: list[queue.Queue[dict[str, Any]]] = []
        for q in list(_SUBSCRIBERS):
            try:
                if q.full():
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
                q.put_nowait(ev)
            except Exception:
                dead.append(q)
        for q in dead:
            _SUBSCRIBERS.discard(q)
    if event_type == "run.completed" and isinstance(data, dict):
        _board_after(data)
    return ev


def _board_after(run: dict[str, Any]) -> None:
    """A run ended: the Board settles its card and pulls the next task (api/delegation_board.py), off this thread."""
    def go() -> None:
        try:
            from api import delegation_board
            delegation_board.on_run_completed(run)
        except Exception as exc:  # noqa: BLE001
            logger.debug("board after run: %s", exc)
    threading.Thread(target=go, name="assimilis-board", daemon=True).start()


def subscribe() -> queue.Queue[dict[str, Any]]:
    q: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=256)
    with _BUS_LOCK:
        _SUBSCRIBERS.add(q)
    return q


def unsubscribe(q: queue.Queue[dict[str, Any]]) -> None:
    with _BUS_LOCK:
        _SUBSCRIBERS.discard(q)


def _store_run(run: dict[str, Any]) -> None:
    with _BUS_LOCK:
        rid = str(run["id"])
        _RUNS[rid] = run
        if rid in _RUN_ORDER:
            _RUN_ORDER.remove(rid)
        _RUN_ORDER.appendleft(rid)
        while len(_RUNS) > MAX_LIVE_RUNS:
            oldest = next((k for k in list(_RUNS.keys()) if k not in _RUN_ORDER), None)
            if oldest:
                _RUNS.pop(oldest, None)
            else:
                break


def _update_step(run: dict[str, Any], step_id: str, **updates: Any) -> dict[str, Any] | None:
    with _BUS_LOCK:
        for st in run.get("steps") or []:
            if st.get("step_id") == step_id:
                st.update(updates)
                return dict(st)
    return None


def _append_thought(run: dict[str, Any], step_id: str | None, text: str) -> None:
    clean = str(text or "").strip()
    if not clean:
        return
    with _BUS_LOCK:
        if step_id is None:
            arr = run.setdefault("manager_thoughts", [])
            if not arr or arr[-1] != clean:
                arr.append(clean)
        else:
            for st in run.get("steps") or []:
                if st.get("step_id") == step_id:
                    arr = st.setdefault("thoughts", [])
                    if not arr or arr[-1] != clean:
                        arr.append(clean)
                    break


def get_run(run_id: str) -> dict[str, Any] | None:
    with _BUS_LOCK:
        r = _RUNS.get(str(run_id or ""))
        return _copy_run(r) if r else None


def get_live_state(limit: int = 20) -> dict[str, Any]:
    """Snapshot for initial Delegation Object mount and SSE hydration."""
    reg = agent_registry.list_registry(include_live=True)
    with _BUS_LOCK:
        runs = [_copy_run(_RUNS[rid]) for rid in list(_RUN_ORDER)[: max(1, min(limit, MAX_LIVE_RUNS))] if rid in _RUNS]
        seq = _EVENT_SEQ
        timeline = list(_TIMELINE)[-120:]
        airlock = [_copy_run(v) for v in _AIRLOCK.values() if v.get("status") == "pending"]
        emergency = _EMERGENCY_LOCKED
    active = [r for r in runs if r.get("status") in ("planning", "running", "synthesizing")]
    return {
        "seq": seq,
        "manager": get_manager(),
        "categories": reg["categories"],
        "agents": reg["agents"],
        "active_count": len(active),
        "runs": runs,
        "recent_log": _load_log()[:25],
        "timeline": timeline,
        "airlock": airlock,
        "emergency_stopped": emergency,
        "engines": _engines(),
        "crews": {k: list(v) for k, v in MULTI_BOT_ROLES.items()},
    }


def _engines() -> list[dict[str, Any]]:
    """The engines bar: Hermes, OpenCode and the coding CLIs on this machine (api/cli_engines.py)."""
    try:
        from api import cli_engines
        return cli_engines.status()
    except Exception:
        return []


# ── Thought & Summary Parsing ────────────────────────────────────────────────

def _extract_thought_and_summary(raw_text: str, *, fallback_thought: str = "") -> tuple[str, str, str]:
    """Split an agent's output into (thought, summary, clean_output)."""
    text = str(raw_text or "").strip()
    thought_parts: list[str] = []

    # 1. Extract <think>...</think> blocks (DeepSeek / Qwen / reasoning models)
    for m in re.finditer(r"<think>([\s\S]*?)</think>", text, flags=re.IGNORECASE):
        inner = m.group(1).strip()
        if inner:
            thought_parts.append(inner)
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()

    # 2. Extract THOUGHT: / SUMMARY: / RESULT: structured sections if present
    summary = ""
    output = text
    m_struct = re.match(
        r"^\s*(?:\*{0,2})THOUGHT(?:\*{0,2})\s*:\s*([\s\S]*?)\n+\s*(?:\*{0,2})SUMMARY(?:\*{0,2})\s*:\s*([\s\S]*?)(?:\n+\s*(?:\*{0,2})RESULT(?:\*{0,2})\s*:\s*([\s\S]*))?$",
        text,
        flags=re.IGNORECASE,
    )
    if m_struct:
        t_part = m_struct.group(1).strip()
        s_part = m_struct.group(2).strip()
        r_part = (m_struct.group(3) or "").strip()
        if t_part:
            thought_parts.append(t_part)
        summary = s_part
        output = r_part or s_part
    else:
        m_t = re.match(r"^\s*(?:\*{0,2})THOUGHT(?:\*{0,2})\s*:\s*(.+?)\n+([\s\S]+)$", text, flags=re.IGNORECASE)
        if m_t:
            thought_parts.append(m_t.group(1).strip())
            output = m_t.group(2).strip()
        m_s = re.match(r"^\s*(?:\*{0,2})SUMMARY(?:\*{0,2})\s*:\s*(.+?)(?:\n+([\s\S]*))?$", output, flags=re.IGNORECASE)
        if m_s:
            summary = m_s.group(1).strip()
            if (m_s.group(2) or "").strip():
                output = re.sub(r"^\s*(?:\*{0,2})RESULT(?:\*{0,2})\s*:\s*", "", m_s.group(2).strip(), flags=re.IGNORECASE)

    thought = "\n".join(p for p in thought_parts if p).strip() or fallback_thought
    if not summary:
        summary = _summarize_text(output)
    return thought[:900], summary[:340], output


def _summarize_text(text: str, max_len: int = 220) -> str:
    clean = re.sub(r"```[\s\S]*?```", " [code block] ", str(text or ""))
    clean = re.sub(r"!\[[^\]]*\]\([^)]+\)", " [generated media] ", clean)
    clean = re.sub(r"[#*_>`]+", " ", clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) <= max_len:
        return clean
    cut = clean[:max_len].rsplit(" ", 1)[0]
    return (cut or clean[:max_len]).rstrip(".,;:") + "…"


# ── Routing & Multi-Agent Decomposition ──────────────────────────────────────

def choose_agent_for_task(task: str) -> tuple[str, str]:
    """Classify a free-form task and return (canonical_agent_id, reason) using ONLY real Agents."""
    s = f" {str(task or '').lower()} "
    # A coding CLI named in the task goes straight to it when it is on this machine (api/cli_engines.py).
    from api import cli_engines
    for aid, pat, label in (("claude", r"\b(claude\s*code|claude)\b", "Claude Code"), ("codex", r"\bcodex\b", "Codex"),
                            ("antigravity", r"\b(antigravity|agy)\b", "Antigravity")):
        if re.search(pat, s) and cli_engines.is_ready(aid):
            return aid, f"Asked for {label}, which is installed and signed in on this machine"
    if re.search(r"\b(open|go\s+to|navigate|browse|search|play|watch|click|type|screenshot)\b.*\b(youtube|browser|chrome|edge|website|url|https?://|google|desktop|notepad|app|file)\b", s) or re.search(r"\b(open\s+youtube|open\s+chrome|open\s+browser)\b", s):
        return "hermes", "Live browser/PC control routed directly to Hermes native Chrome/CDP controller"
    if re.search(r"\b(t3\s*code|t3code|claude\s+code|codex|cursor\s+agent)\b", s):
        return "t3code", "Multi-CLI coding session routed to T3 Code"
    if re.search(r"\b(ui|ux|design\s+system|wireframe|mockup|landing\s+page\s+design|brand\s+kit|figma|design\s+brief|redesign|image|video|comic|storyboard|hologram|3d\s+model)\b", s):
        return "opendesign", "Design & creative studio task routed to Open Design"
    if re.search(r"\b(code|debug|refactor|fix\s+bug|unit\s+test|pull\s+request|typescript|python|rust|sql|api\s+endpoint|build\s+error|repo)\b", s):
        return "opencode", "Coding/engineering task routed to OpenCode"
    if re.search(r"\b(team\s+of\s+agents|multi[- ]?agent|swarm|squad|bot\s*hq|multiple\s+specialists|review\s+and\s+build)\b", s):
        return "bothq", "Multi-agent specialist task routed to Bot HQ"
    if re.search(r"\b(email\s+draft|draft\s+email|remote\s+mac|slack|texting[- ]?style|bot\s*kit)\b", s):
        return "botkit", "Bot Kit workflow routed to Bot Kit"
    if re.search(r"\b(mausbot|openmausbot|routine|browser\s+bot|personal\s+bot|team\s+bot|whatsapp|wha\s*gwan|client\s+reply|habit|quest|hes|research|reddit)\b", s):
        return "openmausbot", "Personal/workflow task routed to OpenMausBot"
    if re.search(r"\b(companion|roamies|desktop\s+sidekick)\b", s):
        return "companion", "Desktop companion task routed to Companion"
    if re.search(r"\b(osint|security\s+audit|vulnerability|threat|orchestrate|system)\b", s):
        return "hermes", "Core orchestration & system task routed to Hermes"
    return "hermes", "General request routed directly to Hermes Core"


def _decompose_task_heuristically(prompt: str, manager_id: str) -> tuple[str, str, list[dict[str, str]]]:
    """Multi-domain fallback planner when the Manager LLM is unavailable or returns non-JSON."""
    s = f" {str(prompt or '').lower()} "
    subtasks: list[dict[str, str]] = []
    seen: set[str] = set()

    def _add(aid: str, task_text: str, reason: str) -> None:
        if aid in seen or aid not in agent_registry.AGENT_BY_ID:
            return
        if not agent_registry.is_delegatable(aid):
            return
        seen.add(aid)
        subtasks.append({"agent": aid, "task": task_text, "reason": reason})

    # Explicit mentions of real agents by name/alias
    for a in agent_registry.delegatable_agents():
        if a["id"] == "hermes":
            continue
        names = [a["id"], a["label"].lower()]
        for n in names:
            if len(n) >= 4 and re.search(r"\b" + re.escape(n) + r"\b", s):
                _add(a["id"], f"Handle the {a['label']} portion of this request: {prompt}", f"Explicitly requested {a['label']}")
                break

    # Domain signal detection (always routes to REAL Agents, who use Tools & System objects)
    domain_rules = [
        ("opendesign", r"\b(ui|ux|design|wireframe|mockup|layout|brand\s+kit|landing\s+page|typography|color\s+palette|image|video|comic|storyboard|hologram|3d\s+model)\b",
         f"Create the visual/UX design direction, tokens, or creative studio brief for: {prompt}", "Needs Open Design creative & UI direction"),
        ("opencode", r"\b(code|implement|build\s+the|react|python|typescript|api|endpoint|refactor|debug|fix\s+bug|unit\s+test|script)\b",
         f"Implement the engineering/code solution with exact files & tests for: {prompt}", "Needs OpenCode implementation"),
        ("t3code", r"\b(t3\s*code|t3code|claude\s+code|codex|cursor\s+agent)\b",
         f"Coordinate the multi-CLI coding workflow for: {prompt}", "Needs T3 Code coding control plane"),
        ("botkit", r"\b(email\s+draft|draft\s+email|slack\s+message|remote\s+mac|bot\s*kit)\b",
         f"Prepare the email/Slack/Bot Kit action for: {prompt}", "Needs Bot Kit workflow"),
        ("bothq", r"\b(squad|swarm|multi[- ]?agent\s+review|bot\s*hq)\b",
         f"Run a multi-specialist squad review for: {prompt}", "Needs Bot HQ specialist squad"),
        ("openmausbot", r"\b(mausbot|openmausbot|browser\s+bot|personal\s+bot|routine|whatsapp|wha\s*gwan|client\s+reply|research|competitor|reddit|habit|quest|hes)\b",
         f"Execute the personal/research/communication workflow for: {prompt}", "Needs OpenMausBot workspace"),
        ("hermes", r"\b(open\s+youtube|open\s+chrome|open\s+browser|security|osint|threat\s+model|audit|harden|vulnerability|chappa|memory|system)\b",
         f"Execute directly using Assimilis native browser/PC & system tools for: {prompt}", "Needs Hermes core orchestration & live Chrome/PC control"),
    ]
    for aid, pattern, subtask_text, reason in domain_rules:
        if len(subtasks) >= 4:
            break
        if re.search(pattern, s):
            _add(aid, subtask_text, reason)

    if not subtasks:
        best_id, best_reason = choose_agent_for_task(prompt)
        _add(best_id, prompt, best_reason)

    mgr_label = agent_registry.AGENT_BY_ID.get(manager_id, {}).get("label", manager_id)
    picked_labels = ", ".join(agent_registry.AGENT_BY_ID[st["agent"]]["label"] for st in subtasks)
    thought = (
        f"As Manager ({mgr_label}), I analyzed the prompt and mapped it to {len(subtasks)} specialist "
        f"{'agent' if len(subtasks) == 1 else 'agents'}: {picked_labels}."
    )
    plan_summary = f"Dispatching {len(subtasks)} {'task' if len(subtasks) == 1 else 'parallel tasks'} → {picked_labels}"
    return thought, plan_summary, subtasks


_GREETING_OR_CHITCHAT_RE = re.compile(
    r"^\s*(?:please\s+)?(?:just\s+)?(?:say\s+)?(?:hi|hello|hey|yo|sup|good\s+(?:morning|afternoon|evening)|"
    r"how\s+are\s+you|what'?s\s+up|greet\s+me|respond(?:\s+to\s+me)?\s+with\s+(?:a\s+)?(?:nice\s+|warm\s+|friendly\s+)?greeting|"
    r"thanks?|thank\s+you|test(?:ing)?(?:\s+hi)?)[!?.]*\s*$",
    re.IGNORECASE,
)


def _plan_with_manager(
    manager_id: str,
    prompt: str,
    *,
    preferred_agents: list[str] | None = None,
    model_override: str = "",
) -> tuple[str, str, list[dict[str, str]]]:
    """Have the selected Manager plan which specialist agents to delegate to."""
    if preferred_agents:
        clean_agents: list[str] = []
        for raw in preferred_agents:
            rid = agent_registry.resolve_agent_id(str(raw or ""))
            if rid and rid not in clean_agents and agent_registry.is_delegatable(rid):
                clean_agents.append(rid)
        if clean_agents:
            mgr_label = agent_registry.AGENT_BY_ID.get(manager_id, {}).get("label", manager_id)
            labels = ", ".join(agent_registry.AGENT_BY_ID[a]["label"] for a in clean_agents)
            subtasks = [
                {
                    "agent": aid,
                    "task": prompt if len(clean_agents) == 1 else f"[{agent_registry.AGENT_BY_ID[aid]['label']} focus] {prompt}",
                    "reason": f"Assigned directly by {mgr_label}",
                }
                for aid in clean_agents[:4]
            ]
            return (
                f"{mgr_label} is dispatching directly to {labels}.",
                f"Direct squad dispatch → {labels}",
                subtasks,
            )

    # Fast-path simple conversational greetings directly to the Manager (saves ~10-13s extra planner LLM call)
    if _GREETING_OR_CHITCHAT_RE.match(str(prompt or "")):
        target_id = manager_id if manager_id in agent_registry.AGENT_BY_ID else "hermes"
        t_lbl = agent_registry.AGENT_BY_ID[target_id]["label"]
        return (
            f"Direct conversational greeting — routing immediately to {t_lbl}.",
            f"Direct reply → {t_lbl}",
            [{"agent": target_id, "task": prompt, "reason": "Direct conversational greeting"}],
        )

    # Fast-path direct local Chrome/YouTube/PC control tasks straight to Hermes (skips slow planner & avoids misrouting to OpenMausBot)
    _p_low = f" {str(prompt or '').lower()} "
    _explicit_maus = bool(re.search(r"\b(mausbot|openmausbot)\b", _p_low))
    if not _explicit_maus and (
        re.search(
            r"\b(open|go\s+to|navigate|browse|search|play|watch|click|type|screenshot|pop\s*up|popup|launch|start|pull\s+up)\b"
            r".*\b(you\s*tube|yotube|youtub|ytube|yt|video|vidoe|vedio|browser|broswer|chrome|edge|website|web\s*site|url|https?://|google|desktop|notepad|app|file|spotify|twitch|tiktok|reddit|instagram|twitter|x\.com)\b",
            _p_low,
        )
        or re.search(r"\b(you\s*tube|yotube|youtub|ytube|open\s+chrome|open\s+browser|open\s+broswer)\b", _p_low)
    ):
        return (
            "Direct local browser/PC action — bypassing slow planning and routing straight to Hermes Chrome/PC controller.",
            "Fast PC/Browser dispatch → Hermes",
            [{"agent": "hermes", "task": prompt, "reason": "Direct native Chrome/Edge & Windows PC control"}],
        )

    # Try Manager LLM planner for intelligent multi-agent decomposition
    try:
        from api import assimilis_provider
        mgr_spec = agent_registry.AGENT_BY_ID.get(manager_id, {"label": manager_id})
        mgr_model = _effective_model_for(manager_id, override=model_override)
        roster_lines = [
            f"- {a['id']} ({a['label']}, {a['category_label']}): {a['info']}"
            for a in agent_registry.delegatable_agents()
        ]
        planner_sys = (
            f"You are {mgr_spec['label']}, currently acting as the Assimilis Delegation Manager.\n"
            "Analyze the user's prompt and decide which 1 to 4 specialist agents should handle it.\n"
            "Available Assimilis agents:\n" + "\n".join(roster_lines) + "\n\n"
            "CRITICAL ROUTING RULE: For ANY live desktop browser, Chrome/Edge, YouTube, website, video playback, screenshot, or Windows PC/app control task, ALWAYS assign 'hermes' (Hermes controls the user's real visible Chrome & Windows desktop directly). NEVER route desktop Chrome/YouTube/video/PC tasks to 'openmausbot' unless the user explicitly mentions 'OpenMausBot' or 'MausBot'.\n\n"
            "Reply with ONLY raw JSON (no markdown fences) using this exact schema:\n"
            '{"thought":"1-2 sentences of your manager reasoning","plan_summary":"short 1-line plan",'
            '"subtasks":[{"agent":"<agent_id>","task":"<clear task for that agent>","reason":"<why this agent>"}]}'
        )
        ans = assimilis_provider.complete_text(
            mgr_model,
            [{"role": "user", "content": prompt}],
            system_prompt=planner_sys,
        )
        raw = str(ans.get("text") or "").strip()
        raw = re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.IGNORECASE).strip()
        m_json = re.search(r"\{[\s\S]*\}", raw)
        if m_json:
            parsed = json.loads(m_json.group(0))
            raw_subs = parsed.get("subtasks") if isinstance(parsed, dict) else None
            valid_subs: list[dict[str, str]] = []
            seen: set[str] = set()
            if isinstance(raw_subs, list):
                for item in raw_subs[:4]:
                    if not isinstance(item, dict):
                        continue
                    aid = agent_registry.resolve_agent_id(str(item.get("agent") or ""))
                    t_txt = str(item.get("task") or "").strip()
                    if aid and t_txt and aid not in seen and agent_registry.is_delegatable(aid):
                        seen.add(aid)
                        valid_subs.append({
                            "agent": aid,
                            "task": t_txt,
                            "reason": str(item.get("reason") or f"Delegated by {mgr_spec['label']}")[:180],
                        })
            if valid_subs:
                thought = str(parsed.get("thought") or "").strip() or (
                    f"{mgr_spec['label']} planned {len(valid_subs)} specialist delegation(s)."
                )
                plan_summary = str(parsed.get("plan_summary") or "").strip() or (
                    "Dispatching → " + ", ".join(agent_registry.AGENT_BY_ID[s["agent"]]["label"] for s in valid_subs)
                )
                return thought[:600], plan_summary[:240], valid_subs
    except Exception as exc:
        logger.debug("Manager LLM planner fell back to heuristic routing: %s", exc)

    return _decompose_task_heuristically(prompt, manager_id)


def _synthesize_with_manager(
    manager_id: str,
    prompt: str,
    steps: list[dict[str, Any]],
    *,
    model_override: str = "",
) -> tuple[str, str]:
    """Combine specialist results into a Manager final summary + output."""
    if len(steps) == 1:
        st = steps[0]
        if st.get("ok"):
            return (
                str(st.get("summary") or _summarize_text(st.get("output") or "")),
                str(st.get("output") or st.get("summary") or ""),
            )
        err = str(st.get("error") or "Agent did not complete.")
        return f"{st.get('agent_label', st.get('agent'))} reported an error: {err}", err

    # If a single recovery step succeeded after an earlier agent failed, return its result immediately (fast & clean)
    ok_steps = [s for s in steps if s.get("ok")]
    if len(ok_steps) == 1 and any(not s.get("ok") for s in steps):
        st = ok_steps[0]
        rec_lbl = str(st.get("agent_label") or st.get("agent") or "Manager")
        failed_lbls = [str(s.get("agent_label") or s.get("agent")) for s in steps if not s.get("ok")]
        base_sum = str(st.get("summary") or _summarize_text(st.get("output") or ""))
        prefix = f"{rec_lbl} took over after {', '.join(failed_lbls)} failed: " if failed_lbls else ""
        return (prefix + base_sum)[:260], str(st.get("output") or base_sum)

    # Multi-agent synthesis
    digest_parts: list[str] = []
    for st in steps:
        lbl = st.get("agent_label") or st.get("agent")
        if st.get("ok"):
            digest_parts.append(f"### {lbl}\n**Summary:** {st.get('summary') or 'Done'}\n\n{str(st.get('output') or '')[:2200]}")
        else:
            digest_parts.append(f"### {lbl}\n**Error:** {st.get('error') or 'Failed'}")
    combined_fallback = "\n\n---\n\n".join(digest_parts)
    ok_labels = [str(s.get("agent_label") or s.get("agent")) for s in steps if s.get("ok")]
    summary_fallback = (
        f"Completed {len(ok_labels)}/{len(steps)} delegated tasks ({', '.join(ok_labels)})."
        if ok_labels
        else "Delegated tasks encountered errors — see agent cards above."
    )

    try:
        from api import assimilis_provider
        mgr_spec = agent_registry.AGENT_BY_ID.get(manager_id, {"label": manager_id})
        mgr_model = _effective_model_for(manager_id, override=model_override)
        syn_sys = (
            f"You are {mgr_spec['label']}, the Assimilis Delegation Manager. "
            "Synthesize the specialist agents' outputs below into one concise, cohesive answer for the owner.\n"
            "Start with `SUMMARY: <1-2 sentence executive summary>` followed by `RESULT:` and the unified answer."
        )
        ans = assimilis_provider.complete_text(
            mgr_model,
            [{"role": "user", "content": f"Original request:\n{prompt}\n\nSpecialist outputs:\n{combined_fallback[:9000]}"}],
            system_prompt=syn_sys,
        )
        raw = str(ans.get("text") or "").strip()
        if raw:
            _, s_txt, o_txt = _extract_thought_and_summary(raw)
            return s_txt or summary_fallback, o_txt or combined_fallback
    except Exception:
        pass

    return summary_fallback, combined_fallback


# ── Helpers for Single-Agent Execution ───────────────────────────────────────

def _effective_model_for(agent_id: str, override: str = "", oauth_account: str = "") -> str:
    chosen_m = override.strip() if override and override.strip() else ""
    chosen_acct = oauth_account.strip() if oauth_account and oauth_account.strip() else ""
    chosen_prov = ""
    try:
        from api import agent_models
        saved = agent_models.model_for(agent_id)
        if saved:
            if not chosen_m and saved.get("model"):
                chosen_m = str(saved["model"])
            if not chosen_prov and saved.get("provider"):
                chosen_prov = str(saved["provider"])
            if not chosen_acct and saved.get("oauth_account"):
                chosen_acct = str(saved["oauth_account"])
    except Exception:
        pass
    if not chosen_m:
        chosen_m = "auto"
    if chosen_acct and chosen_acct != "auto" and chosen_m != "auto" and "#" not in chosen_m:
        try:
            from api import oauth_pool
            if chosen_m.startswith("@") and ":" in chosen_m:
                p_part, bare = chosen_m[1:].split(":", 1)
                return oauth_pool.format_account_qualified_model(p_part, chosen_acct, bare)
            if chosen_prov:
                return oauth_pool.format_account_qualified_model(chosen_prov, chosen_acct, chosen_m)
        except Exception:
            pass
    return chosen_m


def _save_opendesign_brief(task: str, content: str, model_used: str) -> str:
    folder = _state_dir() / "opendesign_briefs"
    folder.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", task.lower()).strip("-")[:42] or "design-brief"
    fname = f"{time.strftime('%Y%m%d-%H%M%S')}-{slug}.md"
    dest = folder / fname
    header = f"# Open Design Brief\n\n- Prompt: {task}\n- Model: `{model_used}`\n- Created: {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}\n\n---\n\n"
    dest.write_text(header + content, encoding="utf-8")
    return str(dest)


def _summon_panel_best_effort(title: str, body: str, *, media: str = "text", src: str = "") -> None:
    try:
        from api import hud_panels
        payload: dict[str, Any] = {"media": media, "title": title[:80]}
        if media == "text":
            payload["body"] = body[:12000]
        elif src:
            payload["src"] = src
        hud_panels.summon(payload)
    except Exception:
        pass


def _execute_single_agent(
    agent_id: str,
    clean_task: str,
    full_prompt: str,
    chosen_model: str,
    *,
    bot_name: str = "",
    bots: list[str] | None = None,
    mode: str = "handoff",
    model_override: str = "",
    show_panel: bool = False,
    structured_thoughts: bool = False,
    on_thought: Any = None,
    on_delta: Any = None,
    run_id: str = "",
    workdir: str = "",
) -> dict[str, Any]:
    """Run one agent's REAL runtime (api/agent_runtimes.py) and return a partial result dict.

    No role-play: an agent that cannot run here raises ``agent_runtimes.AgentUnavailable`` (reason + what fixes it),
    which the callers report as that step's error.
    """
    from api import agent_runtimes

    def _note(msg: str) -> None:
        if callable(on_thought):
            try:
                on_thought(msg)
            except Exception:
                pass

    suffix = ("\n\n" + _STRUCTURED_OUTPUT_INSTRUCTION) if structured_thoughts else ""
    run_kwargs: dict[str, Any] = {
        "model": model_override or chosen_model,
        "run_id": run_id,
        "bot_name": bot_name,
        "bots": bots,
        "note": _note,
    }
    if callable(on_delta):
        run_kwargs["on_delta"] = on_delta
    if workdir:
        run_kwargs["workdir"] = workdir
    try:
        out = agent_runtimes.run(
            agent_id,
            full_prompt + suffix,
            **run_kwargs,
        )
    except TypeError:
        run_kwargs.pop("on_delta", None)
        out = agent_runtimes.run(
            agent_id,
            full_prompt + suffix,
            **run_kwargs,
        )
    if agent_id == "opendesign" and out.get("text"):
        out.setdefault("brief_path", _save_opendesign_brief(clean_task, out["text"], str(out.get("model") or chosen_model)))
    return out


# ── Multi-Agent Auto-Run Orchestrator ────────────────────────────────────────

def orchestrate_run(
    prompt: str,
    *,
    manager: str = "",
    agents: list[str] | None = None,
    model: str = "",
    profile_route: str = "",
    workbench_id: str = "",
    context: str = "",
    source: str = "delegation-object",
    show_panel: bool = False,
    wait: bool = False,
    workdir: str = "",
) -> tuple[dict[str, Any], int]:
    """Start a live, manager-led multi-agent delegation run.

    ``workdir``: the folder every agent on the run works in (a Board card's ICM workspace); default, one per run.

    Streams real-time thoughts, status, and work summaries for the Manager and every
    delegated specialist agent over the live SSE bus. Returns immediately (HTTP 202)
    unless ``wait=True`` (HTTP 200).
    """
    with _BUS_LOCK:
        if _EMERGENCY_LOCKED:
            return {
                "ok": False,
                "emergency_stopped": True,
                "error": "Emergency Kill Switch is active. Resume operations before dispatching new runs.",
            }, 423

    clean_prompt = str(prompt or "").strip()
    if not clean_prompt:
        return {"ok": False, "error": "prompt is required"}, 400

    # Assimilis 3: Resolve Model/Profile Routes + deterministic ICM Workbench AGENTS.md context
    if model or profile_route:
        try:
            from api import delegation_routes
            rr = delegation_routes.resolve_route(model, profile_route)
            if rr.get("model"):
                model = rr["model"]
            if not agents and rr.get("agent"):
                agents = [rr["agent"]]
            if rr.get("instructions"):
                context = (rr["instructions"] + "\n\n" + str(context or "")).strip()
        except Exception:
            pass

    if workbench_id:
        try:
            from api import icm_workbench
            wb = icm_workbench.get_workbench(workbench_id)
            if wb and wb.get("exists"):
                if not workdir:
                    workdir = str(wb["path"])
                wb_ctx = icm_workbench.workbench_context_block(workbench_id)
                if wb_ctx:
                    context = (wb_ctx + str(context or "")).strip()
        except Exception:
            pass

    mgr_id = agent_registry.resolve_agent_id(manager) if manager else None
    if not mgr_id or mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = get_manager()
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]

    run_id = "run_" + uuid.uuid4().hex[:12]
    started_mono = time.monotonic()
    run_obj: dict[str, Any] = {
        "id": run_id,
        "prompt": clean_prompt,
        "source": str(source or "delegation-object"),
        "workdir": str(workdir or ""),
        "manager": mgr_id,
        "manager_label": mgr_spec["label"],
        "manager_icon": mgr_spec.get("icon") or mgr_id,
        "manager_accent": mgr_spec.get("accent") or "#a855f7",
        "status": "planning",
        "manager_thoughts": [],
        "plan_summary": "",
        "steps": [],
        "final_summary": "",
        "final_output": "",
        "ok": True,
        "started_at": _utc_now(),
        "completed_at": "",
        "elapsed_ms": 0,
    }
    _store_run(run_obj)
    _emit("run.started", _copy_run(run_obj))

    def _worker() -> None:
        try:
            init_thought = f"Reviewing prompt and choosing the best Assimilis agents for this work…"
            _append_thought(run_obj, None, init_thought)
            _emit("manager.thinking", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": init_thought})

            plan_thought, plan_summary, subtasks = _plan_with_manager(
                mgr_id,
                clean_prompt,
                preferred_agents=agents,
                model_override=model,
            )
            _append_thought(run_obj, None, plan_thought)
            _emit("manager.thinking", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": plan_thought})

            step_records: list[dict[str, Any]] = []
            for idx, sub in enumerate(subtasks):
                aid = sub["agent"]
                aspec = agent_registry.AGENT_BY_ID[aid]
                step_records.append({
                    "step_id": f"{run_id}_s{idx + 1}",
                    "agent": aid,
                    "agent_label": aspec["label"],
                    "agent_icon": aspec.get("icon") or aid,
                    "agent_accent": aspec.get("accent") or "#38bdf8",
                    "category": aspec["category"],
                    "category_label": aspec["category_label"],
                    "multi_agent": bool(aspec.get("multi_agent")),
                    "url": aspec.get("url") or "",
                    "task": sub["task"],
                    "reason": sub.get("reason") or "",
                    "model": _effective_model_for(aid, override=model),
                    "status": "queued",
                    "thoughts": [],
                    "summary": "",
                    "output": "",
                    "via": "",
                    "media_kind": "",
                    "media_url": "",
                    "brief_path": "",
                    "ok": True,
                    "error": "",
                    "elapsed_ms": 0,
                })

            with _BUS_LOCK:
                run_obj["status"] = "running"
                run_obj["plan_summary"] = plan_summary
                run_obj["steps"] = step_records

            _emit("manager.plan", {
                "run_id": run_id,
                "manager": mgr_id,
                "manager_label": mgr_spec["label"],
                "plan_summary": plan_summary,
                "steps": _copy_run(run_obj)["steps"],
            })

            def _run_step(st: dict[str, Any]) -> None:
                step_id = st["step_id"]
                aid = st["agent"]
                aspec = agent_registry.AGENT_BY_ID[aid]
                step_t0 = time.monotonic()
                chosen_model = st["model"]

                _update_step(run_obj, step_id, status="thinking")
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": aid,
                    "agent_label": aspec["label"], "status": "thinking", "model": chosen_model,
                })

                def _on_thought(msg: str) -> None:
                    _append_thought(run_obj, step_id, msg)
                    _emit("agent.thought", {
                        "run_id": run_id, "step_id": step_id, "agent": aid,
                        "agent_label": aspec["label"], "thought": msg,
                    })

                delta_buf: list[str] = []
                delta_last_emit = [0.0]

                def _on_delta(chunk: str) -> None:
                    if not chunk:
                        return
                    delta_buf.append(str(chunk))
                    now_m = time.monotonic()
                    if now_m - delta_last_emit[0] < 0.08 and len(chunk) < 48:
                        return
                    delta_last_emit[0] = now_m
                    full_live = "".join(delta_buf)
                    _update_step(run_obj, step_id, live_text=full_live)
                    _emit("agent.delta", {
                        "run_id": run_id, "step_id": step_id, "agent": aid,
                        "agent_label": aspec["label"], "delta": str(chunk), "text": full_live,
                    })

                _on_thought(f"Picked up task from {mgr_spec['label']}: {st['task'][:160]}")

                _update_step(run_obj, step_id, status="working")
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": aid,
                    "agent_label": aspec["label"], "status": "working", "model": chosen_model,
                })

                full_p = f"{st['task']}\n\nContext:\n{context.strip()}" if context and context.strip() else st["task"]
                try:
                    raw_res = _execute_single_agent(
                        aid,
                        st["task"],
                        full_p,
                        chosen_model,
                        model_override=model,
                        show_panel=show_panel,
                        structured_thoughts=True,
                        on_thought=_on_thought,
                        on_delta=_on_delta,
                        run_id=run_id,
                        workdir=str(workdir or ""),
                    )
                    raw_text = str(raw_res.get("text") or "").strip()
                    thought_txt, summary_txt, clean_output = _extract_thought_and_summary(
                        raw_text,
                        fallback_thought=f"Completed work for {mgr_spec['label']} using {raw_res.get('model') or chosen_model}.",
                    )
                    if thought_txt:
                        _on_thought(thought_txt)
                    elapsed_s = int((time.monotonic() - step_t0) * 1000)
                    updated = _update_step(
                        run_obj,
                        step_id,
                        status="done",
                        ok=True,
                        summary=summary_txt or f"{aspec['label']} completed the delegated task.",
                        output=clean_output or raw_text,
                        model=str(raw_res.get("model") or chosen_model),
                        via=str(raw_res.get("via") or ""),
                        media_kind=str(raw_res.get("media_kind") or ""),
                        media_url=str(raw_res.get("media_url") or ""),
                        brief_path=str(raw_res.get("brief_path") or ""),
                        elapsed_ms=elapsed_s,
                    )
                    _emit("agent.summary", {"run_id": run_id, **(updated or {})})
                except Exception as exc:
                    err_txt = str(exc)[:400]
                    elapsed_s = int((time.monotonic() - step_t0) * 1000)
                    _on_thought(f"Encountered an issue: {err_txt[:180]}")
                    updated = _update_step(
                        run_obj,
                        step_id,
                        status="error",
                        ok=False,
                        error=err_txt,
                        summary=f"Could not complete: {err_txt[:160]}",
                        elapsed_ms=elapsed_s,
                    )
                    _emit("agent.summary", {"run_id": run_id, **(updated or {})})

            # Execute all planned specialist tasks concurrently
            max_w = max(1, min(4, len(step_records)))
            with concurrent.futures.ThreadPoolExecutor(max_workers=max_w) as pool:
                futs = [pool.submit(_run_step, st) for st in step_records]
                for fut in concurrent.futures.as_completed(futs):
                    try:
                        fut.result()
                    except Exception:
                        pass

            # Manager self-healing failover: if any specialist errored or hit a tool/access refusal,
            # report back to the Manager so the Manager automatically takes over or re-delegates!
            _SOFT_REFUSAL_RE = re.compile(
                r"(only the openmausbot app on this computer|place-failed|can['’]t access your computer|"
                r"switch mausbot to|chromium is not installed|browser automation couldn['’]t start|"
                r"browser access isn['’]t connected|computer access isn['’]t connected|"
                r"cannot open a browser|unable to open a browser)",
                re.IGNORECASE,
            )

            def _step_needs_recovery(st: dict[str, Any]) -> tuple[bool, str]:
                if not st.get("ok"):
                    return True, str(st.get("error") or st.get("summary") or "agent failed")
                body = f"{st.get('summary') or ''}\n{st.get('output') or ''}"
                m = _SOFT_REFUSAL_RE.search(body)
                if m:
                    return True, f"capability refusal ({m.group(0)})"
                return False, ""

            def _pick_failover_agent(failed_st: dict[str, Any], tried: set[str]) -> tuple[str | None, str]:
                f_aid = str(failed_st.get("agent") or "")
                f_lbl = str(failed_st.get("agent_label") or f_aid)
                # 1. Manager steps in directly if the Manager hasn't tried yet
                if mgr_id not in tried and agent_registry.is_delegatable(mgr_id):
                    return mgr_id, f"{mgr_spec['label']} (Manager) taking over after {f_lbl} failed"
                # 2. Otherwise pick the strongest healthy fallback specialist (Hermes first — full tools/Chrome/PC)
                cat = str(failed_st.get("category") or "")
                candidates = ["hermes", "t3code", "opencode", "companion", "bothq"]
                if cat == "coding":
                    candidates = ["hermes", "opencode", "t3code", "bothq"]
                elif cat == "design":
                    candidates = ["hermes", "opendesign", "opencode"]
                for cand in candidates:
                    if cand not in tried and cand != f_aid and agent_registry.is_delegatable(cand):
                        c_lbl = agent_registry.AGENT_BY_ID[cand]["label"]
                        return cand, f"{mgr_spec['label']} re-delegating to {c_lbl} after {f_lbl} failed"
                return None, ""

            tried_agents: set[str] = {str(s.get("agent") or "") for s in step_records}
            recovery_steps: list[dict[str, Any]] = []
            for st in list(step_records):
                needs_rec, fail_reason = _step_needs_recovery(st)
                if not needs_rec:
                    continue
                if st.get("ok"):
                    # Mark soft refusal step as error so Command Office clearly shows why failover happened
                    upd_fail = _update_step(
                        run_obj,
                        st["step_id"],
                        status="error",
                        ok=False,
                        error=fail_reason[:300],
                        summary=f"Handed back to {mgr_spec['label']}: {fail_reason[:150]}",
                    )
                    _emit("agent.summary", {"run_id": run_id, **(upd_fail or {})})
                rec_aid, rec_reason = _pick_failover_agent(st, tried_agents)
                if not rec_aid:
                    continue
                tried_agents.add(rec_aid)
                rec_spec = agent_registry.AGENT_BY_ID[rec_aid]
                f_lbl = str(st.get("agent_label") or st.get("agent"))
                handover_msg = (
                    f"{f_lbl} could not complete its step ({fail_reason[:120]}) — "
                    f"{mgr_spec['label']} is taking over via {rec_spec['label']}."
                )
                _append_thought(run_obj, None, handover_msg)
                _emit("manager.thought", {
                    "run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"],
                    "thought": handover_msg,
                })
                rec_task = (
                    f"{st['task']}\n\n"
                    f"[Manager Failover Notice: {f_lbl} could not complete this task ({fail_reason[:180]}). "
                    f"You ({rec_spec['label']}) are taking over — complete the request directly using Assimilis's "
                    "native tools (`scripts/assimilis_pc.py` or `browser_action` / `desktop_action`) and leave any opened Chrome window open.]"
                )
                rec_step = {
                    "step_id": f"{st['step_id']}_failover",
                    "agent": rec_aid,
                    "agent_label": rec_spec["label"],
                    "agent_icon": rec_spec.get("icon") or rec_aid,
                    "agent_accent": rec_spec.get("accent") or "#a855f7",
                    "category": rec_spec.get("category") or "general",
                    "category_label": rec_spec.get("category_label") or "General",
                    "multi_agent": bool(rec_spec.get("multi_agent")),
                    "url": rec_spec.get("url") or "",
                    "task": rec_task,
                    "reason": rec_reason,
                    "recovered_from": st["agent"],
                    "model": _effective_model_for(rec_aid, override=model),
                    "status": "queued",
                    "thoughts": [],
                    "summary": "",
                    "output": "",
                    "via": "",
                    "media_kind": "",
                    "media_url": "",
                    "brief_path": "",
                    "ok": False,
                    "error": "",
                    "elapsed_ms": 0,
                }
                with _BUS_LOCK:
                    run_obj["steps"].append(rec_step)
                recovery_steps.append(rec_step)

            if recovery_steps:
                _emit("manager.plan", {
                    "run_id": run_id,
                    "manager": mgr_id,
                    "manager_label": mgr_spec["label"],
                    "plan_summary": f"Manager failover → {', '.join(s['agent_label'] for s in recovery_steps)}",
                    "steps": _copy_run(run_obj)["steps"],
                })
                for r_st in recovery_steps:
                    _run_step(r_st)

            # Manager synthesis phase
            with _BUS_LOCK:
                run_obj["status"] = "synthesizing"
            syn_thought = f"All {len(step_records)} specialist {'agent' if len(step_records) == 1 else 'agents'} reported back — synthesizing final summary…"
            _append_thought(run_obj, None, syn_thought)
            _emit("run.synthesizing", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": syn_thought})

            final_summary, final_output = _synthesize_with_manager(
                mgr_id,
                clean_prompt,
                run_obj["steps"],
                model_override=model,
            )
            any_ok = any(bool(s.get("ok")) for s in run_obj["steps"])
            elapsed_total = int((time.monotonic() - started_mono) * 1000)
            with _BUS_LOCK:
                run_obj["status"] = "done" if any_ok else "error"
                run_obj["ok"] = any_ok
                run_obj["final_summary"] = final_summary
                run_obj["final_output"] = final_output
                run_obj["elapsed_ms"] = elapsed_total
                run_obj["completed_at"] = _utc_now()

            snap = _copy_run(run_obj)
            _emit("run.completed", snap)

            if show_panel and final_output:
                _summon_panel_best_effort(f"{mgr_spec['label']} · Delegation Result", final_output, media="text")

            try:
                _append_log({
                    "id": run_id,
                    "agent": run_obj["steps"][0]["agent"] if len(run_obj["steps"]) == 1 else mgr_id,
                    "agent_label": (
                        run_obj["steps"][0]["agent_label"]
                        if len(run_obj["steps"]) == 1
                        else f"{mgr_spec['label']} ({len(run_obj['steps'])} agents)"
                    ),
                    "manager": mgr_id,
                    "manager_label": mgr_spec["label"],
                    "agents": [s["agent"] for s in run_obj["steps"]],
                    "category": mgr_spec["category"],
                    "task": clean_prompt[:240],
                    "ok": any_ok,
                    "via": "orchestrator",
                    "model": _effective_model_for(mgr_id, override=model),
                    "elapsed_ms": elapsed_total,
                    "created_at": run_obj["completed_at"],
                    "preview": final_summary[:240],
                })
            except Exception:
                pass
        except Exception as exc:
            logger.warning("Delegation orchestrator failed: %s", exc)
            elapsed_total = int((time.monotonic() - started_mono) * 1000)
            with _BUS_LOCK:
                run_obj["status"] = "error"
                run_obj["ok"] = False
                run_obj["final_summary"] = str(exc)[:240]
                run_obj["final_output"] = str(exc)[:600]
                run_obj["elapsed_ms"] = elapsed_total
                run_obj["completed_at"] = _utc_now()
            _emit("run.completed", _copy_run(run_obj))

    if wait:
        _worker()
        done_run = get_run(run_id) or _copy_run(run_obj)
        return {"ok": bool(done_run.get("ok")), "run_id": run_id, "run": done_run}, (200 if done_run.get("ok") else 502)

    threading.Thread(target=_worker, name=f"assimilis-deleg-{run_id}", daemon=True).start()
    return {"ok": True, "run_id": run_id, "run": _copy_run(run_obj)}, 202


# ── Single-Agent Delegation (also live-broadcasts to Delegation Object!) ─────

def delegate(
    agent: str,
    task: str,
    *,
    bot_name: str = "",
    bots: list[str] | None = None,
    mode: str = "handoff",
    model: str = "",
    oauth_account: str = "",
    context: str = "",
    show_panel: bool = False,
    delegated_by: str = "assimilis",
) -> tuple[dict[str, Any], int]:
    """Delegate a task to any Assimilis agent (or ``"auto"``) and broadcast live to the Delegation Object."""
    with _BUS_LOCK:
        if _EMERGENCY_LOCKED:
            return {
                "ok": False,
                "emergency_stopped": True,
                "error": "Emergency Kill Switch is active. Resume operations before delegating tasks.",
            }, 423

    clean_task = str(task or "").strip()
    if not clean_task:
        return {"ok": False, "error": "task is required"}, 400

    if model and str(model).lower().startswith(("route:", "profile:")):
        try:
            from api import delegation_routes
            rr = delegation_routes.resolve_route(model)
            if rr.get("model"):
                model = rr["model"]
            if (not agent or str(agent).lower() == "auto") and rr.get("agent"):
                agent = rr["agent"]
            if rr.get("instructions"):
                context = (rr["instructions"] + "\n\n" + str(context or "")).strip()
        except Exception:
            pass

    raw_agent = str(agent or "auto").strip()
    auto_reason = ""
    if not raw_agent or raw_agent.lower() == "auto":
        agent_id, auto_reason = choose_agent_for_task(clean_task)
    else:
        resolved = agent_registry.resolve_agent_id(raw_agent)
        if not resolved:
            valid = ", ".join(a["id"] for a in agent_registry.delegatable_agents())
            return {"ok": False, "error": f"Unknown agent '{raw_agent}'. Available agents: {valid}"}, 400
        agent_id = resolved

    spec = agent_registry.AGENT_BY_ID[agent_id]
    chosen_model = _effective_model_for(agent_id, override=model, oauth_account=oauth_account)
    full_prompt = f"{clean_task}\n\nAdditional context:\n{context.strip()}" if context and context.strip() else clean_task
    started = time.monotonic()
    delegation_id = "del_" + uuid.uuid4().hex[:12]

    # Resolve manager for live visibility in the Delegation Object
    mgr_id = agent_registry.resolve_agent_id(str(delegated_by or "")) or get_manager()
    if mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = "hermes"
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]
    step_id = f"{delegation_id}_s1"

    step_rec: dict[str, Any] = {
        "step_id": step_id,
        "agent": agent_id,
        "agent_label": spec["label"],
        "agent_icon": spec.get("icon") or agent_id,
        "agent_accent": spec.get("accent") or "#38bdf8",
        "category": spec["category"],
        "category_label": spec["category_label"],
        "multi_agent": bool(spec.get("multi_agent")),
        "url": spec.get("url") or "",
        "task": clean_task,
        "reason": auto_reason or f"Delegated from {delegated_by or mgr_spec['label']}",
        "model": chosen_model,
        "status": "thinking",
        "thoughts": [],
        "summary": "",
        "output": "",
        "via": "",
        "media_kind": "",
        "media_url": "",
        "brief_path": "",
        "ok": True,
        "error": "",
        "elapsed_ms": 0,
    }
    live_run: dict[str, Any] = {
        "id": delegation_id,
        "prompt": clean_task,
        "source": str(delegated_by or "assimilis"),
        "manager": mgr_id,
        "manager_label": mgr_spec["label"],
        "manager_icon": mgr_spec.get("icon") or mgr_id,
        "manager_accent": mgr_spec.get("accent") or "#a855f7",
        "status": "running",
        "manager_thoughts": [auto_reason or f"Delegating task directly to {spec['label']}."],
        "plan_summary": f"Delegated → {spec['label']}",
        "steps": [step_rec],
        "final_summary": "",
        "final_output": "",
        "ok": True,
        "started_at": _utc_now(),
        "completed_at": "",
        "elapsed_ms": 0,
    }
    _store_run(live_run)
    _emit("run.started", _copy_run(live_run))
    _emit("agent.status", {
        "run_id": delegation_id, "step_id": step_id, "agent": agent_id,
        "agent_label": spec["label"], "status": "working", "model": chosen_model,
    })

    result: dict[str, Any] = {
        "ok": True,
        "id": delegation_id,
        "agent": agent_id,
        "agent_label": spec["label"],
        "category": spec["category"],
        "category_label": spec["category_label"],
        "multi_agent": bool(spec.get("multi_agent")),
        "delegated_by": str(delegated_by or "assimilis"),
        "model": chosen_model,
        "url": spec.get("url") or "",
        **({"auto_reason": auto_reason} if auto_reason else {}),
    }

    def _on_thought(msg: str) -> None:
        _append_thought(live_run, step_id, msg)
        _emit("agent.thought", {
            "run_id": delegation_id, "step_id": step_id, "agent": agent_id,
            "agent_label": spec["label"], "thought": msg,
        })

    try:
        exec_res = _execute_single_agent(
            agent_id,
            clean_task,
            full_prompt,
            chosen_model,
            bot_name=bot_name,
            bots=bots,
            mode=mode,
            model_override=model,
            show_panel=show_panel,
            structured_thoughts=False,
            on_thought=_on_thought,
        )
        result.update(exec_res)
        if show_panel and result.get("text") and not result.get("media_url"):
            _summon_panel_best_effort(f"{spec['label']} · Delegated Result", result["text"], media="text")

        thought_txt, summary_txt, clean_output = _extract_thought_and_summary(
            str(result.get("text") or ""),
            fallback_thought=f"Completed via {result.get('via') or agent_id} ({result.get('model') or chosen_model}).",
        )
        if thought_txt:
            _on_thought(thought_txt)
        elapsed_ms = int((time.monotonic() - started) * 1000)
        updated = _update_step(
            live_run,
            step_id,
            status="done",
            ok=True,
            summary=summary_txt or f"{spec['label']} completed the task.",
            output=clean_output or str(result.get("text") or ""),
            model=str(result.get("model") or chosen_model),
            via=str(result.get("via") or ""),
            media_kind=str(result.get("media_kind") or ""),
            media_url=str(result.get("media_url") or ""),
            brief_path=str(result.get("brief_path") or ""),
            elapsed_ms=elapsed_ms,
        )
        _emit("agent.summary", {"run_id": delegation_id, **(updated or {})})
        with _BUS_LOCK:
            live_run["status"] = "done"
            live_run["ok"] = True
            live_run["final_summary"] = summary_txt or f"{spec['label']} completed the task."
            live_run["final_output"] = clean_output or str(result.get("text") or "")
            live_run["elapsed_ms"] = elapsed_ms
            live_run["completed_at"] = _utc_now()
        _emit("run.completed", _copy_run(live_run))

    except Exception as exc:
        logger.warning("Agent delegation to %s failed: %s", agent_id, exc)
        result["ok"] = False
        result["error"] = str(exc)[:400]
        elapsed_ms = int((time.monotonic() - started) * 1000)
        _on_thought(f"Error: {result['error'][:180]}")
        updated = _update_step(
            live_run,
            step_id,
            status="error",
            ok=False,
            error=result["error"],
            summary=f"Failed: {result['error'][:160]}",
            elapsed_ms=elapsed_ms,
        )
        _emit("agent.summary", {"run_id": delegation_id, **(updated or {})})
        with _BUS_LOCK:
            live_run["status"] = "error"
            live_run["ok"] = False
            live_run["final_summary"] = f"{spec['label']} error: {result['error'][:160]}"
            live_run["elapsed_ms"] = elapsed_ms
            live_run["completed_at"] = _utc_now()
        _emit("run.completed", _copy_run(live_run))

    result["elapsed_ms"] = int((time.monotonic() - started) * 1000)
    result["created_at"] = _utc_now()

    try:
        _append_log({
            "id": result["id"],
            "agent": agent_id,
            "agent_label": spec["label"],
            "manager": mgr_id,
            "manager_label": mgr_spec["label"],
            "category": spec["category"],
            "task": clean_task[:240],
            "ok": result["ok"],
            "via": result.get("via", ""),
            "model": result.get("model", chosen_model),
            "elapsed_ms": result["elapsed_ms"],
            "created_at": result["created_at"],
            "preview": str(result.get("text") or result.get("error") or "")[:240],
        })
    except Exception:
        pass

    return result, (200 if result["ok"] else 502)


# ── External / Client-Side Delegation Telemetry Bridge ───────────────────────

def _lineage(body: dict[str, Any], agent_id: str) -> dict[str, Any]:
    """Who spawned this step: the parent step and agent, and the subagent(s) it runs as.

    ``subagent`` names a worker that is not an agent of its own (a Hermes subagent, a Bot HQ bot); ``subagents``
    lists the crew a multi-bot agent is running. The Command Office draws both as satellites of the parent's pod.
    """
    parent_agent = agent_registry.resolve_agent_id(str(body.get("parent_agent") or "").strip()) or ""
    raw = body.get("subagents")
    crew = [str(x).strip()[:40] for x in raw if str(x).strip()][:12] if isinstance(raw, list) else []
    try:
        depth = max(0, min(9, int(body.get("depth") or 0)))
    except (TypeError, ValueError):
        depth = 0
    return {
        "parent_step": str(body.get("parent_step") or "").strip()[:80],
        "parent_agent": parent_agent,
        "subagent": str(body.get("subagent") or "").strip()[:60],
        "subagents": crew,
        "depth": depth,
    }


def record_external_event(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Let any Assimilis chat (Canvas AI, OpenCode, Bot HQ, Hermes subagents) publish
    live delegation status, thoughts, and summaries into the Delegation Object stream."""
    if not isinstance(body, dict):
        return {"ok": False, "error": "body must be a JSON object"}, 400

    raw_agent = str(body.get("agent") or "").strip()
    agent_id = agent_registry.resolve_agent_id(raw_agent) or ""
    if not agent_id:
        # Not an agent of its own: a subagent working for its parent (or Hermes when no parent is named).
        agent_id = agent_registry.resolve_agent_id(str(body.get("parent_agent") or "").strip()) or "hermes"
        if raw_agent and not body.get("subagent"):
            body = {**body, "subagent": raw_agent}
    lineage = _lineage(body, agent_id)
    spec = agent_registry.AGENT_BY_ID[agent_id]
    mgr_id = agent_registry.resolve_agent_id(str(body.get("manager") or body.get("delegated_by") or "")) or get_manager()
    if mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = "hermes"
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]

    run_id = str(body.get("run_id") or "").strip() or ("ext_" + uuid.uuid4().hex[:12])
    step_id = str(body.get("step_id") or f"{run_id}_{agent_id}")
    status = str(body.get("status") or "working").strip().lower()
    if status not in ("queued", "thinking", "working", "done", "error"):
        status = "working"
    task = str(body.get("task") or body.get("prompt") or "").strip()
    thought = str(body.get("thought") or "").strip()
    summary = str(body.get("summary") or "").strip()
    output = str(body.get("output") or "").strip()
    source = str(body.get("source") or "chat").strip()
    model = str(body.get("model") or _effective_model_for(agent_id)).strip()

    with _BUS_LOCK:
        run_obj = _RUNS.get(run_id)

    if run_obj is None:
        step_rec = {
            "step_id": step_id,
            "agent": agent_id,
            "agent_label": spec["label"],
            "agent_icon": spec.get("icon") or agent_id,
            "agent_accent": spec.get("accent") or "#38bdf8",
            "category": spec["category"],
            "category_label": spec["category_label"],
            "multi_agent": bool(spec.get("multi_agent")),
            "url": spec.get("url") or "",
            "task": task or f"Task delegated to {spec['label']}",
            "reason": str(body.get("reason") or f"Triggered from {source}"),
            "model": model,
            "status": status,
            "thoughts": [thought] if thought else [],
            "summary": summary,
            "output": output,
            "via": source,
            "media_kind": "",
            "media_url": "",
            "brief_path": "",
            "ok": status != "error",
            "error": str(body.get("error") or ""),
            "elapsed_ms": int(body.get("elapsed_ms") or 0),
            **lineage,
        }
        run_obj = {
            "id": run_id,
            "prompt": task or f"Delegated to {spec['label']}",
            "source": source,
            "manager": mgr_id,
            "manager_label": mgr_spec["label"],
            "manager_icon": mgr_spec.get("icon") or mgr_id,
            "manager_accent": mgr_spec.get("accent") or "#a855f7",
            "status": "done" if status == "done" else ("error" if status == "error" else "running"),
            "manager_thoughts": [f"Tracking live delegation from {source} to {spec['label']}."],
            "plan_summary": f"{mgr_spec['label']} → {spec['label']}",
            "steps": [step_rec],
            "final_summary": summary,
            "final_output": output,
            "ok": status != "error",
            "started_at": _utc_now(),
            "completed_at": _utc_now() if status in ("done", "error") else "",
            "elapsed_ms": int(body.get("elapsed_ms") or 0),
        }
        _store_run(run_obj)
        _emit("run.started", _copy_run(run_obj))
    else:
        exists = any(s.get("step_id") == step_id for s in (run_obj.get("steps") or []))
        if not exists:
            new_step = {
                "step_id": step_id,
                "agent": agent_id,
                "agent_label": spec["label"],
                "agent_icon": spec.get("icon") or agent_id,
                "agent_accent": spec.get("accent") or "#38bdf8",
                "category": spec["category"],
                "category_label": spec["category_label"],
                "multi_agent": bool(spec.get("multi_agent")),
                "url": spec.get("url") or "",
                "task": task or f"Task delegated to {spec['label']}",
                "reason": str(body.get("reason") or f"Triggered from {source}"),
                "model": model,
                "status": status,
                "thoughts": [thought] if thought else [],
                "summary": summary,
                "output": output,
                "via": source,
                "media_kind": "",
                "media_url": "",
                "brief_path": "",
                "ok": status != "error",
                "error": str(body.get("error") or ""),
                "elapsed_ms": int(body.get("elapsed_ms") or 0),
                **lineage,
            }
            with _BUS_LOCK:
                run_obj.setdefault("steps", []).append(new_step)
            _emit("manager.plan", {
                "run_id": run_id,
                "manager": mgr_id,
                "manager_label": mgr_spec["label"],
                "plan_summary": run_obj.get("plan_summary") or "",
                "steps": _copy_run(run_obj)["steps"],
            })
        else:
            if thought:
                _append_thought(run_obj, step_id, thought)
                _emit("agent.thought", {
                    "run_id": run_id, "step_id": step_id, "agent": agent_id,
                    "agent_label": spec["label"], "thought": thought,
                })
            upd: dict[str, Any] = {"status": status, "ok": status != "error"}
            if summary:
                upd["summary"] = summary
            if output:
                upd["output"] = output
            if body.get("error"):
                upd["error"] = str(body["error"])[:400]
            if body.get("elapsed_ms"):
                upd["elapsed_ms"] = int(body["elapsed_ms"])
            if lineage["subagents"]:
                upd["subagents"] = lineage["subagents"]
            updated = _update_step(run_obj, step_id, **upd)
            if status in ("done", "error") or summary:
                _emit("agent.summary", {"run_id": run_id, **(updated or {})})
            else:
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": agent_id,
                    "agent_label": spec["label"], "status": status, "model": model,
                })

        # Update overall run status if all steps are finished
        with _BUS_LOCK:
            all_done = all(s.get("status") in ("done", "error") for s in (run_obj.get("steps") or []))
            if all_done:
                run_obj["status"] = "done" if any(s.get("ok") for s in run_obj["steps"]) else "error"
                run_obj["ok"] = run_obj["status"] == "done"
                run_obj["completed_at"] = _utc_now()
                if summary:
                    run_obj["final_summary"] = summary
                if output:
                    run_obj["final_output"] = output
        if all_done:
            _emit("run.completed", _copy_run(run_obj))

    return {"ok": True, "run_id": run_id, "step_id": step_id, "run": _copy_run(run_obj)}, 200


# ── Sequential Multi-Agent Relay Delegation & Manager Verification Audit ─────

MULTI_BOT_ROLES: dict[str, list[str]] = {
    "bothq": ["Lead", "Coder", "Researcher", "Reviewer"],
    "openmausbot": ["Personal-Bot", "Research-Bot", "Routine-Bot"],
    "botkit": ["Bot-Mode", "Email-Drafts", "Remote-CUA"],
    "t3code": ["Claude-Code", "Codex", "OpenCode-CLI"],
}


def build_relay_prompt(manager_id: str, chain: list[str]) -> str:
    """Build the human-readable test prompt given to the selected Manager agent."""
    mgr_lbl = agent_registry.AGENT_BY_ID.get(manager_id, {}).get("label", manager_id)
    lines = [
        f"ASSIMILIS MULTI-AGENT RELAY DELEGATION TEST (Manager: {mgr_lbl})",
        "",
        "Rules:",
        "1. You (the Manager) start by outputting number 1 along with your agent name and role.",
        "2. Pass the baton sequentially to the next agent in the chain so each agent outputs the next number (2, 3, 4, ...).",
        "3. Any multi-bot / multi-agent system MUST output each bot's ROLE alongside its assigned number.",
        "4. Every hop runs on that agent's REAL runtime (never simulate an offline agent; report UNAVAILABLE honestly).",
        "5. After the final agent responds, audit all hops and compile a Final Delegation Verification Report.",
        "",
        "Assigned Relay Sequence:",
    ]
    for idx, aid in enumerate(chain, start=1):
        spec = agent_registry.AGENT_BY_ID.get(aid, {"label": aid})
        roles = MULTI_BOT_ROLES.get(aid)
        role_hint = f" [MULTI-BOT: must output roles {', '.join(roles)} with #{idx}]" if roles else ""
        lines.append(f"  #{idx} -> {spec['label']} ({aid}){role_hint}")
    return "\n".join(lines)


def relay_run(
    *,
    manager: str = "hermes",
    agents: list[str] | None = None,
    model: str = "",
    context: str = "",
) -> tuple[dict[str, Any], int]:
    """Run a verified sequential delegation relay (1 -> 2 -> ... -> N -> Manager Audit Report).

    Every hop dispatches through the real agent runtime (`agent_runtimes.run`) via the
    Assimilis agent messenger bus, logs full auditable evidence, and asks the Manager to
    verify every number and multi-bot role before emitting the final report.
    """
    from api import agent_messenger

    mgr_id = agent_registry.resolve_agent_id(manager) or get_manager() or "hermes"
    if mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = "hermes"

    if agents:
        chain: list[str] = [mgr_id]
        for raw in agents:
            aid = agent_registry.resolve_agent_id(str(raw or ""))
            if aid and aid not in chain and agent_registry.is_delegatable(aid):
                chain.append(aid)
    else:
        others = [a["id"] for a in agent_registry.delegatable_agents() if a["id"] != mgr_id]
        chain = [mgr_id, *others]

    relay_id = "relay_" + uuid.uuid4().hex[:10]
    master_prompt = build_relay_prompt(mgr_id, chain)
    started_mono = time.monotonic()
    hops: list[dict[str, Any]] = []
    prior_summary: list[str] = []

    for idx, aid in enumerate(chain, start=1):
        spec = agent_registry.AGENT_BY_ID[aid]
        roles = MULTI_BOT_ROLES.get(aid)
        next_agent = chain[idx] if idx < len(chain) else None
        next_lbl = agent_registry.AGENT_BY_ID[next_agent]["label"] if next_agent else "Manager (Final Audit)"
        hop_t0 = time.monotonic()

        if roles:
            role_inst = (
                f"You are a MULTI-BOT system ({spec['label']}). Output your assigned number `{idx}` "
                f"alongside EACH of your internal bot roles ({', '.join(roles)}) — e.g. "
                + ", ".join(f"`{idx} - {r}`" for r in roles)
                + "."
            )
        else:
            role_inst = f"Output your assigned number `{idx}` and your agent role (`{spec['label']}`)."

        hop_prompt = (
            f"[RELAY {relay_id} | STEP {idx} of {len(chain)}]\n"
            f"Assigned Number: {idx}\n"
            f"{role_inst}\n"
            f"Then acknowledge handoff to: {next_lbl}.\n"
            f"Keep your response concise (under 6 lines).\n"
            + (f"\nPrevious hops received:\n" + "\n".join(prior_summary[-6:]) if prior_summary else "")
            + (f"\n\nExtra context: {context}" if context else "")
        )

        sender = chain[idx - 2] if idx > 1 else "owner"
        if idx > 1:
            _emit("handoff.peer", {
                "id": f"{relay_id}_hop{idx}",
                "run_id": relay_id,
                "from_agent": sender,
                "from_label": agent_registry.AGENT_BY_ID.get(sender, {}).get("label", sender),
                "to_agent": aid,
                "to_label": spec["label"],
                "task": f"Relay #{idx} → {spec['label']}",
                "at": _utc_now(),
            })
        msg_res, msg_code = agent_messenger.send_message(
            to_agent=aid,
            from_agent=sender,
            kind="relay",
            text=hop_prompt,
            thread_id=relay_id,
            auto_reply=True,
            model=model,
        )
        msg_obj = msg_res.get("message") or {}
        deleg_obj = msg_res.get("delegation") or {}
        reply_txt = str(msg_obj.get("reply") or deleg_obj.get("text") or "").strip()
        ok = bool(msg_res.get("ok")) and bool(reply_txt)
        err = str(msg_res.get("error") or deleg_obj.get("error") or "")

        # Deterministic verification checks on the real agent's raw output
        has_number = bool(re.search(rf"(?<!\d){idx}(?!\d)", reply_txt)) if reply_txt else False
        matched_roles: list[str] = []
        if roles and reply_txt:
            low = reply_txt.lower()
            for r in roles:
                if r.lower() in low or r.split("-")[0].lower() in low:
                    matched_roles.append(r)

        hop_entry = {
            "number": idx,
            "agent": aid,
            "agent_label": spec["label"],
            "multi_agent": bool(roles),
            "expected_roles": roles or [spec["label"]],
            "matched_roles": matched_roles if roles else ([spec["label"]] if has_number else []),
            "from_agent": sender,
            "next_agent": next_agent or f"{mgr_id} (audit)",
            "ok": ok,
            "verified_number": has_number,
            "verified_roles": (len(matched_roles) >= 1) if roles else has_number,
            "via": str(deleg_obj.get("via") or ""),
            "model_used": str(deleg_obj.get("model") or deleg_obj.get("model_used") or ""),
            "oauth_account": deleg_obj.get("oauth_account") or (msg_obj.get("reply_meta") or {}).get("oauth_account"),
            "message_id": str(msg_obj.get("id") or ""),
            "delegation_id": str(deleg_obj.get("id") or ""),
            "output": reply_txt[:1500],
            "error": err[:300],
            "elapsed_ms": int((time.monotonic() - hop_t0) * 1000),
            "timestamp": _utc_now(),
        }
        hops.append(hop_entry)
        if ok:
            prior_summary.append(f"#{idx} {spec['label']} ({hop_entry['via'] or 'runtime'}): {reply_txt[:180]}")
        else:
            prior_summary.append(f"#{idx} {spec['label']}: UNAVAILABLE/ERROR ({err[:120]})")

    # Manager Final Audit & Report
    passed = [h for h in hops if h["ok"] and h["verified_number"]]
    failed = [h for h in hops if not (h["ok"] and h["verified_number"])]
    audit_lines = [
        f"Relay ID: {relay_id}",
        f"Manager: {agent_registry.AGENT_BY_ID[mgr_id]['label']} ({mgr_id})",
        f"Verified Hops: {len(passed)}/{len(hops)}",
        "",
        "Hop-by-Hop Evidence:",
    ]
    for h in hops:
        st = "PASS" if (h["ok"] and h["verified_number"]) else "FAIL/UNAVAILABLE"
        role_str = f" roles={h['matched_roles']}" if h["multi_agent"] else ""
        audit_lines.append(
            f"- #{h['number']} {h['agent_label']} ({h['agent']}): {st} | via={h['via'] or '-'} | "
            f"model={h['model_used'] or '-'}{role_str} | "
            + (f"output={h['output'][:140]!r}" if h["ok"] else f"error={h['error'][:140]!r}")
        )
    audit_digest = "\n".join(audit_lines)

    mgr_report = ""
    try:
        mgr_res, _ = delegate(
            mgr_id,
            (
                f"You are the Manager ({agent_registry.AGENT_BY_ID[mgr_id]['label']}). "
                f"Audit the completed multi-agent relay delegation test `{relay_id}` below and write a crisp "
                f"Final Delegation Verification Report confirming which agents passed with their exact number "
                f"(and multi-bot roles) and which agents failed or were unavailable.\n\n{audit_digest}"
            ),
            mode="handoff",
            model=model,
            delegated_by="relay-audit",
        )
        mgr_report = str(mgr_res.get("text") or mgr_res.get("output") or "").strip()
    except Exception as exc:
        mgr_report = f"(Manager report generation fallback: {exc})\n\n{audit_digest}"

    total_ms = int((time.monotonic() - started_mono) * 1000)
    result = {
        "ok": len(passed) > 0,
        "all_passed": len(passed) == len(hops),
        "relay_id": relay_id,
        "manager": mgr_id,
        "manager_label": agent_registry.AGENT_BY_ID[mgr_id]["label"],
        "prompt": master_prompt,
        "total_hops": len(hops),
        "passed_hops": len(passed),
        "failed_hops": len(failed),
        "hops": hops,
        "audit_digest": audit_digest,
        "manager_report": mgr_report,
        "elapsed_ms": total_ms,
        "completed_at": _utc_now(),
    }
    try:
        _append_log({
            "id": relay_id,
            "agent": mgr_id,
            "agent_label": f"Relay Test ({len(passed)}/{len(hops)} passed)",
            "manager": mgr_id,
            "manager_label": agent_registry.AGENT_BY_ID[mgr_id]["label"],
            "agents": chain,
            "category": "relay",
            "task": f"Multi-Agent Relay Test ({len(chain)} agents)",
            "ok": result["ok"],
            "via": "relay",
            "elapsed_ms": total_ms,
            "created_at": result["completed_at"],
            "preview": f"{len(passed)}/{len(hops)} hops verified",
        })
    except Exception:
        pass
    return result, 200


# ── Holographic Command Office Operations (V4) ───────────────────────────────

def register_active_pid(pid: int) -> None:
    if isinstance(pid, int) and pid > 1:
        with _BUS_LOCK:
            _ACTIVE_PIDS.add(pid)


def unregister_active_pid(pid: int) -> None:
    with _BUS_LOCK:
        _ACTIVE_PIDS.discard(pid)


def emit_memory_access(
    *,
    tier: str = "local",
    op: str = "read",
    agent: str = "hermes",
    target: str = "",
    ok: bool = True,
) -> dict[str, Any]:
    """Broadcast a Local Vault or Cloud Drive memory pulse to the Holographic Command Office."""
    resolved = agent_registry.resolve_agent_id(str(agent or "")) or "hermes"
    spec = agent_registry.AGENT_BY_ID.get(resolved, {"label": resolved})
    payload = {
        "tier": "cloud" if str(tier).lower() == "cloud" else "local",
        "op": str(op or "read")[:32],
        "agent": resolved,
        "agent_label": spec["label"],
        "target": str(target or "")[:240],
        "ok": bool(ok),
    }
    return _emit("memory.access", payload)


def peer_handoff(
    from_agent: str,
    to_agent: str,
    task: str,
    *,
    context: str = "",
    run_id: str = "",
    dispatch: bool = True,
    model: str = "",
) -> tuple[dict[str, Any], int]:
    """Direct Agent-to-Agent Peer Handoff (cyan handoff beam bypassing the Manager bottleneck)."""
    src = agent_registry.resolve_agent_id(str(from_agent or "").strip())
    dst = agent_registry.resolve_agent_id(str(to_agent or "").strip())
    if not src or src not in agent_registry.AGENT_BY_ID:
        return {"ok": False, "error": f"Unknown source agent '{from_agent}'"}, 400
    if not dst or dst not in agent_registry.AGENT_BY_ID:
        return {"ok": False, "error": f"Unknown target agent '{to_agent}'"}, 400
    clean_task = str(task or "").strip()
    if not clean_task:
        return {"ok": False, "error": "A handoff task is required"}, 400

    if dispatch:
        with _BUS_LOCK:
            if _EMERGENCY_LOCKED:
                return {
                    "ok": False,
                    "emergency_stopped": True,
                    "dispatched": False,
                    "error": "Emergency Kill Switch is active. Resume operations before dispatching peer handoffs.",
                }, 423

    hid = "ho_" + uuid.uuid4().hex[:10]
    src_spec = agent_registry.AGENT_BY_ID[src]
    dst_spec = agent_registry.AGENT_BY_ID[dst]
    payload = {
        "id": hid,
        "run_id": str(run_id or ""),
        "from_agent": src,
        "from_label": src_spec["label"],
        "to_agent": dst,
        "to_label": dst_spec["label"],
        "task": clean_task[:400],
        "at": _utc_now(),
    }
    _emit("handoff.peer", payload)

    if not dispatch:
        return {"ok": True, "handoff": payload, "dispatched": False}, 200

    res, code = orchestrate_run(
        clean_task,
        manager=src,
        agents=[dst],
        model=model,
        context=f"[Peer handoff from {src_spec['label']} to {dst_spec['label']}]\n{context}".strip(),
        source=f"peer-handoff:{src}->{dst}",
        wait=False,
    )
    ok_dispatch = code < 400
    out: dict[str, Any] = {
        "ok": ok_dispatch,
        "handoff": payload,
        "dispatched": ok_dispatch,
        "run": res.get("run"),
    }
    if not ok_dispatch:
        if res.get("error"):
            out["error"] = res["error"]
        if res.get("emergency_stopped"):
            out["emergency_stopped"] = True
    return out, code


def handle_airlock(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """HITL Approval Airlock: list, request, approve, or reject gated high-risk agent actions."""
    if not isinstance(body, dict):
        return {"ok": False, "error": "body must be a JSON object"}, 400
    op = str(body.get("op") or "list").strip().lower()

    if op == "list":
        with _BUS_LOCK:
            items = [_copy_run(v) for v in _AIRLOCK.values()]
        items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
        return {"ok": True, "items": items[:50], "pending_count": sum(1 for x in items if x.get("status") == "pending")}, 200

    if op == "request":
        ag = agent_registry.resolve_agent_id(str(body.get("agent") or "hermes")) or "hermes"
        spec = agent_registry.AGENT_BY_ID.get(ag, {"label": ag})
        action = str(body.get("action") or body.get("command") or "").strip()
        if not action:
            return {"ok": False, "error": "action is required"}, 400
        aid = "air_" + uuid.uuid4().hex[:10]
        rec = {
            "id": aid,
            "run_id": str(body.get("run_id") or ""),
            "step_id": str(body.get("step_id") or ""),
            "agent": ag,
            "agent_label": spec["label"],
            "action": action[:400],
            "reason": str(body.get("reason") or "High-impact action requires owner approval")[:300],
            "risk": str(body.get("risk") or "high").lower(),
            "status": "pending",
            "created_at": _utc_now(),
            "resolved_at": "",
            "note": "",
        }
        with _BUS_LOCK:
            _AIRLOCK[aid] = rec
            if len(_AIRLOCK) > 200:
                resolved_ids = sorted(
                    (k for k, v in _AIRLOCK.items() if v.get("status") != "pending"),
                    key=lambda k: str(_AIRLOCK[k].get("created_at") or ""),
                )
                for old_id in resolved_ids[: max(0, len(_AIRLOCK) - 200)]:
                    _AIRLOCK.pop(old_id, None)
            if rec["run_id"] in _RUNS and rec["step_id"]:
                for st in _RUNS[rec["run_id"]].get("steps") or []:
                    if st.get("step_id") == rec["step_id"]:
                        st["status"] = "awaiting_approval"
                        break
        _emit("airlock.requested", _copy_run(rec))
        return {"ok": True, "item": _copy_run(rec)}, 200

    if op in ("approve", "reject"):
        aid = str(body.get("id") or body.get("airlock_id") or "").strip()
        note = str(body.get("note") or "").strip()[:300]
        with _BUS_LOCK:
            if op == "approve" and _EMERGENCY_LOCKED:
                return {
                    "ok": False,
                    "emergency_stopped": True,
                    "error": "Emergency Kill Switch is active. Resume operations before approving airlock actions.",
                }, 423
            rec = _AIRLOCK.get(aid)
            if not rec:
                return {"ok": False, "error": f"Unknown airlock item '{aid}'"}, 404
            if rec.get("status") != "pending":
                return {
                    "ok": False,
                    "error": f"Airlock item '{aid}' is already {rec.get('status')} and cannot be {op}d.",
                    "item": _copy_run(rec),
                }, 409
            rec["status"] = "approved" if op == "approve" else "rejected"
            rec["resolved_at"] = _utc_now()
            rec["note"] = note
            if rec.get("run_id") in _RUNS and rec.get("step_id"):
                for st in _RUNS[rec["run_id"]].get("steps") or []:
                    if st.get("step_id") == rec["step_id"]:
                        if st.get("status") != "cancelled":
                            st["status"] = "working" if op == "approve" else "error"
                            if op == "reject":
                                st["error"] = note or "Rejected in HITL Approval Airlock"
                        break
            snap = _copy_run(rec)
        _emit("airlock.resolved", snap)
        return {"ok": True, "item": snap}, 200

    return {"ok": False, "error": "op must be list, request, approve, or reject"}, 400


def manager_standup(question: str = "") -> tuple[dict[str, Any], int]:
    """Conversational Manager Standup: instant 3-bullet executive briefing across all agents."""
    mgr_id = get_manager()
    mgr_spec = agent_registry.AGENT_BY_ID.get(mgr_id, {"label": mgr_id})
    with _BUS_LOCK:
        runs = [_copy_run(_RUNS[rid]) for rid in list(_RUN_ORDER)[:15] if rid in _RUNS]
        pending_air = [_copy_run(v) for v in _AIRLOCK.values() if v.get("status") == "pending"]
        emergency = _EMERGENCY_LOCKED

    active = [r for r in runs if r.get("status") in ("planning", "running", "synthesizing")]
    working_steps: list[dict[str, Any]] = []
    blockers: list[str] = []
    for r in active:
        for st in r.get("steps") or []:
            if st.get("status") in ("thinking", "working", "queued", "awaiting_approval"):
                working_steps.append(st)
            if st.get("status") in ("error", "awaiting_approval"):
                blockers.append(f"{st.get('agent_label') or st.get('agent')}: {st.get('error') or 'awaiting HITL approval'}")
    for air in pending_air:
        blockers.append(f"Airlock [{air.get('agent_label')}]: {air.get('action')}")

    recent_done = [r for r in runs if r.get("status") == "done"][:3]

    # Bullet 1: Active workload
    if working_steps:
        active_desc = "; ".join(
            f"{s.get('agent_label') or s.get('agent')} ({s.get('status')}) — {str(s.get('task') or '')[:70]}"
            for s in working_steps[:4]
        )
        b1 = f"Active Work ({len(active)} run{'s' if len(active) != 1 else ''}, {len(working_steps)} pod{'s' if len(working_steps) != 1 else ''}): {active_desc}."
    else:
        b1 = f"Active Work: All {len(agent_registry.delegatable_agents())} agent pods are currently idle and standing by under {mgr_spec['label']}."

    # Bullet 2: Recent completions / momentum
    if recent_done:
        latest = recent_done[0]
        sum_txt = str(latest.get("final_summary") or latest.get("prompt") or "Completed run")[:110]
        b2 = f"Latest Delivery: {latest.get('manager_label') or mgr_spec['label']} completed \"{sum_txt}\" ({len(recent_done)} recent run{'s' if len(recent_done) != 1 else ''} logged)."
    else:
        b2 = "Latest Delivery: No completed runs in this session yet — drop a memory card onto any pod or send a directive to begin."

    # Bullet 3: Blockers / Airlock / Emergency status
    if emergency:
        b3 = "Alerts & Blockers: EMERGENCY FREEZE is active — review EMERGENCY_DUMP.md in the Local Memory Tower before resuming."
    elif blockers:
        b3 = f"Alerts & Blockers ({len(blockers)}): " + " | ".join(blockers[:3])
    else:
        b3 = "Alerts & Blockers: All clear — zero errors and zero pending HITL airlock approvals."

    bullets = [b1, b2, b3]
    briefing = {
        "ok": True,
        "manager": mgr_id,
        "manager_label": mgr_spec["label"],
        "question": str(question or "What's everyone working on?").strip(),
        "bullets": bullets,
        "summary": "\n".join(f"• {b}" for b in bullets),
        "active_runs": len(active),
        "active_pods": len(working_steps),
        "pending_airlock": len(pending_air),
        "blockers_count": len(blockers),
        "emergency_stopped": emergency,
        "generated_at": _utc_now(),
    }
    _emit("manager.standup", briefing)
    return briefing, 200


def compact_agent_context(agent: str, *, run_id: str = "") -> tuple[dict[str, Any], int]:
    """Compact an agent's active thoughts & outputs into a Markdown note in the Local Obsidian Vault."""
    ag = agent_registry.resolve_agent_id(str(agent or "").strip())
    if not ag or ag not in agent_registry.AGENT_BY_ID:
        return {"ok": False, "error": f"Unknown agent '{agent}'"}, 400
    spec = agent_registry.AGENT_BY_ID[ag]
    with _BUS_LOCK:
        target_runs = [_copy_run(_RUNS[run_id])] if (run_id and run_id in _RUNS) else [
            _copy_run(_RUNS[rid]) for rid in list(_RUN_ORDER)[:5] if rid in _RUNS
        ]

    sections: list[str] = [
        f"# Context Compaction — {spec['label']} (`{ag}`)",
        "",
        f"- **Compacted At:** {_utc_now()}",
        f"- **Source Runs Inspected:** {len(target_runs)}",
        "",
    ]
    kept = 0
    for r in target_runs:
        for st in r.get("steps") or []:
            if st.get("agent") != ag:
                continue
            kept += 1
            sections.append(f"## Run `{r.get('id')}` — {str(st.get('task') or r.get('prompt') or '')[:120]}")
            if st.get("summary"):
                sections.append(f"**Summary:** {st['summary']}")
            thoughts = st.get("thoughts") or []
            if thoughts:
                sections.append("**Key Thoughts:**")
                for t in thoughts[-5:]:
                    sections.append(f"- {str(t)[:220]}")
            sections.append("")

    if kept == 0:
        sections.append("_No active steps recorded for this pod yet — baseline checkpoint saved._\n")

    stamp = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
    rel_path = f"compactions/{ag}-{stamp}.md"
    from api import world_vault
    try:
        saved = world_vault.write(rel_path, "\n".join(sections))
        uri_info = world_vault.resolve_uri(f"assimilis://memory/local/{saved['path']}")
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:240]}, 400

    emit_memory_access(tier="local", op="compact", agent=ag, target=saved["path"], ok=True)
    return {
        "ok": True,
        "agent": ag,
        "agent_label": spec["label"],
        "path": saved["path"],
        "uri": uri_info.get("uri"),
        "obsidian_url": uri_info.get("obsidian_url"),
        "steps_compacted": kept,
    }, 200


def emergency_stop(reason: str = "") -> tuple[dict[str, Any], int]:
    """Master Kill Switch: freeze all runs, SIGINT tracked CLI subprocesses, snapshot to EMERGENCY_DUMP.md."""
    global _EMERGENCY_LOCKED
    clean_reason = str(reason or "Emergency Kill Switch activated by owner").strip()
    cancelled_runs: list[dict[str, Any]] = []
    active_steps: list[dict[str, Any]] = []
    killed_pids: list[int] = []

    with _BUS_LOCK:
        _EMERGENCY_LOCKED = True
        for rid in list(_RUN_ORDER):
            r = _RUNS.get(rid)
            if not r:
                continue
            was_active = r.get("status") in ("planning", "running", "synthesizing")
            for st in r.get("steps") or []:
                active_steps.append({
                    "agent": st.get("agent"),
                    "status": st.get("status"),
                    "task": st.get("task"),
                })
                if st.get("status") in ("queued", "thinking", "working", "awaiting_approval"):
                    st["status"] = "cancelled"
                    st["error"] = clean_reason
            if was_active:
                r["status"] = "cancelled"
                r["ok"] = False
                r["completed_at"] = _utc_now()
                r["final_summary"] = f"Frozen by Emergency Kill Switch: {clean_reason}"
                cancelled_runs.append({"id": r["id"], "prompt": r.get("prompt") or ""})

        for aid, rec in list(_AIRLOCK.items()):
            if rec.get("status") == "pending":
                rec["status"] = "rejected"
                rec["resolved_at"] = _utc_now()
                rec["note"] = clean_reason

        pids = list(_ACTIVE_PIDS)
        _ACTIVE_PIDS.clear()

    # Best-effort SIGINT to any tracked child CLI subprocesses
    for pid in pids:
        try:
            os.kill(pid, signal.SIGINT)
            killed_pids.append(pid)
        except Exception:
            pass

    # Cancel active runs in agent_hub too
    try:
        from api import agent_hub
        for r in agent_hub.list_runs(active_only=True):
            try:
                agent_hub.cancel(r["id"])
            except Exception:
                pass
    except Exception:
        pass

    # Snapshot state into EMERGENCY_DUMP.md in the Obsidian vault
    dump_info: dict[str, Any] = {"ok": False}
    try:
        from api import world_vault
        dump_info = world_vault.emergency_dump({
            "reason": clean_reason,
            "manager": get_manager(),
            "cancelled_runs": cancelled_runs,
            "killed_pids": killed_pids,
            "active_steps": active_steps,
        })
    except Exception as exc:
        dump_info = {"ok": False, "error": str(exc)[:240]}

    payload = {
        "ok": True,
        "reason": clean_reason,
        "cancelled_count": len(cancelled_runs),
        "cancelled_runs": cancelled_runs,
        "killed_pids": killed_pids,
        "dump": dump_info,
        "at": _utc_now(),
    }
    _emit("system.emergency_stop", payload)
    if dump_info.get("ok"):
        emit_memory_access(tier="local", op="emergency_dump", agent=get_manager(), target=str(dump_info.get("path") or "EMERGENCY_DUMP.md"), ok=True)
    return payload, 200


def clear_emergency_lock() -> dict[str, Any]:
    global _EMERGENCY_LOCKED
    with _BUS_LOCK:
        _EMERGENCY_LOCKED = False
    payload = {"ok": True, "emergency_stopped": False, "at": _utc_now()}
    _emit("system.emergency_cleared", payload)
    return payload
