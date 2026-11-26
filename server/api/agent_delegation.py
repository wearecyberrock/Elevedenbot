"""Universal Multi-Agent Delegation Hub for Assimilis V2.

Allows Assimilis (Hermes chat, Core voice, Canvas AI, or any sub-agent) to delegate tasks
cleanly and reliably to EVERY agent in Assimilis — including multi-agent systems that manage
their own internal teams of bots (OpenMausBot, Bot HQ / All Agents in One, Bot Kit, Hermes):

* ``openmausbot`` -> routes to a specific bot (or default MausBot) via ``api/openmausbot_proxy.py``
* ``opencode``    -> opens/runs a coding session via ``api/opencode_proxy.py`` (or falls back to
                     ``assimilis_provider`` with OpenCode's assigned Core model)
* ``opendesign``  -> runs a structured UI/brand/system design brief (via Open Design's Core model),
                     saves the design deliverable in ``<STATE_DIR>/opendesign_briefs/``, and
                     optionally summons the brief on the Core/HUD
* ``bothq``       -> runs a multi-agent specialist squad (Lead, Coder, Researcher, Reviewer) via
                     ``assimilis_provider`` and persists the run to ``world_bothq``
* ``botkit``      -> delegates directly through ``world_botkit.handle_rpc("prompt.submit", ...)``
* ``higgsfield``  -> generates an image or video via ``world_studio`` (auto-detecting video vs image)
* ``carmic`` / ``holo-studio`` / ``holo-output`` -> prepares studio brief / summons HUD panel
* ``wahgwan`` / ``hes`` / ``agent-reach`` / ``quantgent`` / ``chappa`` / ``companion`` / ``hermes``
                  -> executes with that agent's persona & Core-assigned model via ``assimilis_provider``
* ``auto``        -> classifies the task and picks the best specialist agent automatically!

Every delegation is logged to ``<STATE_DIR>/delegations.json`` (most recent 100 entries, atomic write).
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

_LOG_LOCK = threading.Lock()
MAX_HISTORY = 100

_AGENT_SYSTEM_PROMPTS: dict[str, str] = {
    "opendesign": (
        "You are Open Design (Assimilis Design Agent). Produce a crisp, actionable design deliverable "
        "covering: visual direction, layout structure, typography & color tokens, component hierarchy, "
        "and accessibility/responsive notes. Output clean Markdown ready for implementation."
    ),
    "opencode": (
        "You are OpenCode (Assimilis Coding Agent). Provide concrete, production-ready code, diffs, "
        "or debugging steps with exact file paths, edge cases, and verification commands."
    ),
    "bothq": (
        "You are Bot HQ (All Agents in One), coordinating a specialist squad (Lead, Coder, Researcher, "
        "Reviewer). Synthesize each specialist's contribution into one clear, verified action plan."
    ),
    "wahgwan": (
        "You are Wha Gwan (Business WhatsApp & Client Inbox Agent). Draft clear, warm, concise client "
        "replies or follow-up plans. Never claim a message was already sent without owner approval."
    ),
    "hes": (
        "You are HES (Human Efficiency System). Organize personal stats, quests, habits, schedules, "
        "and next-step priorities cleanly and realistically."
    ),
    "agent-reach": (
        "You are Agent Reach (Multi-Platform Research & Intelligence Agent). Synthesize structured "
        "research findings, compare sources, and cite concrete angles to verify."
    ),
    "quantgent": (
        "You are Quantgent (Deriv Trading Desk & Strategy Analyst). Analyze setups conservatively "
        "(demo-first), highlight risk/invalidation levels, and never guarantee profits."
    ),
    "chappa": (
        "You are Chappa (Defensive Security & OSINT Analyst). Provide lawful, defensive security "
        "analysis, threat modeling, and concrete hardening steps."
    ),
    "companion": (
        "You are the Assimilis Companion (Roamies). Give a friendly, concise desktop-assistant reply."
    ),
    "carmic": (
        "You are Carmic Studio Director. Break the request into an orderly scene/shot list, dialogue "
        "beats, visual cues, and timing ready for Carmic's editor."
    ),
    "holo-studio": (
        "You are Holo Studio 3D Lab. Describe the 3D hologram geometry, particle/wireframe structure, "
        "and labeled callouts clearly."
    ),
    "holo-output": (
        "You are Holo Output Stage Controller. Prepare clean visual/code/chart presentation output."
    ),
}


def _state_dir() -> Path:
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path(os.environ.get("ASSIMILIS_WORLD_STATE") or "/tmp/assimilis-state")


def _log_path() -> Path:
    return _state_dir() / "delegations.json"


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


def choose_agent_for_task(task: str) -> tuple[str, str]:
    """Classify a free-form task and return (canonical_agent_id, reason)."""
    s = f" {str(task or '').lower()} "
    if re.search(r"\b(video|clip|reel|animation|animate|render\s+video|kling|wan|sora|veo)\b", s):
        return "higgsfield", "Video generation task routed to Higgsfield"
    if re.search(r"\b(image|picture|photo|logo|poster|illustration|artwork|draw|generate\s+an?\s+image|flux|imagen)\b", s):
        return "higgsfield", "Image generation task routed to Higgsfield"
    if re.search(r"\b(ui|ux|design\s+system|wireframe|mockup|landing\s+page\s+design|brand\s+kit|figma|design\s+brief|redesign)\b", s):
        return "opendesign", "Design brief task routed to Open Design"
    if re.search(r"\b(comic|storyboard|scene\s+edit|proof\s+sheet|carmic)\b", s):
        return "carmic", "Scene/comic task routed to Carmic"
    if re.search(r"\b(hologram|3d\s+model|cad|particle|stl|obj|glb|holo\s+studio)\b", s):
        return "holo-studio", "3D hologram task routed to Holo Studio"
    if re.search(r"\b(code|debug|refactor|fix\s+bug|unit\s+test|pull\s+request|typescript|python|rust|sql|api\s+endpoint|build\s+error|repo)\b", s):
        return "opencode", "Coding/engineering task routed to OpenCode"
    if re.search(r"\b(team\s+of\s+agents|multi[- ]?agent|swarm|squad|bot\s*hq|multiple\s+specialists|review\s+and\s+build)\b", s):
        return "bothq", "Multi-agent specialist task routed to Bot HQ"
    if re.search(r"\b(mausbot|openmausbot|routine|browser\s+bot|personal\s+bot|team\s+bot)\b", s):
        return "openmausbot", "Personal/multi-bot workspace task routed to OpenMausBot"
    if re.search(r"\b(email\s+draft|draft\s+email|remote\s+mac|slack|texting[- ]?style|bot\s*kit)\b", s):
        return "botkit", "Bot Kit workflow routed to Bot Kit"
    if re.search(r"\b(whatsapp|wha\s*gwan|client\s+reply|follow[- ]?up\s+client)\b", s):
        return "wahgwan", "WhatsApp/client inbox task routed to Wha Gwan"
    if re.search(r"\b(quest|habit|hes|efficiency|daily\s+plan|workout|routine\s+score)\b", s):
        return "hes", "Personal efficiency task routed to HES"
    if re.search(r"\b(trading|deriv|forex|candlestick|strategy\s+lab|quantgent)\b", s):
        return "quantgent", "Trading analysis routed to Quantgent"
    if re.search(r"\b(osint|security\s+audit|vulnerability|threat|chappa|sekki)\b", s):
        return "chappa", "Security/OSINT task routed to Chappa"
    if re.search(r"\b(reddit|youtube|twitter|x\.com|github\s+trending|web\s+research|scrape|agent\s+reach)\b", s):
        return "agent-reach", "Web intelligence task routed to Agent Reach"
    return "openmausbot", "General personal agent task routed to OpenMausBot"


def _effective_model_for(agent_id: str, override: str = "") -> str:
    if override and override.strip():
        return override.strip()
    try:
        from api import agent_models
        saved = agent_models.model_for(agent_id)
        if saved and saved.get("model"):
            return str(saved["model"])
    except Exception:
        pass
    return "auto"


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


def delegate(
    agent: str,
    task: str,
    *,
    bot_name: str = "",
    bots: list[str] | None = None,
    mode: str = "handoff",
    model: str = "",
    context: str = "",
    show_panel: bool = False,
    delegated_by: str = "assimilis",
) -> tuple[dict[str, Any], int]:
    """Delegate a task to any Assimilis agent (or ``"auto"``) and return ``(result, http_status)``."""
    clean_task = str(task or "").strip()
    if not clean_task:
        return {"ok": False, "error": "task is required"}, 400

    raw_agent = str(agent or "auto").strip()
    auto_reason = ""
    if not raw_agent or raw_agent.lower() == "auto":
        agent_id, auto_reason = choose_agent_for_task(clean_task)
    else:
        resolved = agent_registry.resolve_agent_id(raw_agent)
        if not resolved:
            valid = ", ".join(a["id"] for a in agent_registry.AGENTS if a.get("delegatable"))
            return {"ok": False, "error": f"Unknown agent '{raw_agent}'. Available agents: {valid}"}, 400
        agent_id = resolved

    spec = agent_registry.AGENT_BY_ID[agent_id]
    chosen_model = _effective_model_for(agent_id, override=model)
    full_prompt = f"{clean_task}\n\nAdditional context:\n{context.strip()}" if context and context.strip() else clean_task
    started = time.monotonic()
    delegation_id = "del_" + uuid.uuid4().hex[:12]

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

    try:
        # 1. OpenMausBot (multi-bot personal & team agent)
        if agent_id == "openmausbot":
            from api import openmausbot_proxy
            if openmausbot_proxy.status().get("built") or openmausbot_proxy.status().get("available"):
                omb_res = openmausbot_proxy.delegate_to_bot(
                    full_prompt,
                    bot_name=bot_name,
                    wait_seconds=35.0,
                )
                result.update({
                    "via": "openmausbot",
                    "bot_id": omb_res.get("bot_id", ""),
                    "bot_name": omb_res.get("bot_name", "MausBot"),
                    "thread_id": omb_res.get("thread_id", ""),
                    "pending": bool(omb_res.get("pending")),
                    "text": omb_res.get("text", ""),
                })
            else:
                from api import assimilis_provider
                ans = assimilis_provider.complete_text(
                    chosen_model,
                    [{"role": "user", "content": full_prompt}],
                    system_prompt=f"You are {bot_name or 'MausBot'} inside OpenMausBot. Answer helpfully and concisely.",
                )
                result.update({"via": "assimilis_provider_fallback", "text": ans.get("text", ""), "model": ans.get("model", chosen_model)})

        # 2. OpenCode (coding & engineering agent)
        elif agent_id == "opencode":
            from api import opencode_proxy
            oc_ref = opencode_proxy.core_model_ref(model=model).get("opencode") if model else opencode_proxy.core_model_ref().get("opencode")
            st, sess = opencode_proxy.call("POST", "/session", {"title": f"Delegated: {clean_task[:50]}"})
            if st < 300 and isinstance(sess, dict) and sess.get("id"):
                sid = str(sess["id"])
                msg_body: dict[str, Any] = {"parts": [{"type": "text", "text": full_prompt}]}
                if oc_ref and "/" in oc_ref:
                    pid, mid = oc_ref.split("/", 1)
                    msg_body["model"] = {"providerID": pid, "modelID": mid}
                st2, res2 = opencode_proxy.call("POST", f"/session/{sid}/message", msg_body)
                if st2 < 300 and isinstance(res2, dict):
                    parts = [p.get("text", "") for p in (res2.get("parts") or []) if isinstance(p, dict) and p.get("type") == "text"]
                    text = "\n".join(t for t in parts if t).strip() or str(res2.get("text") or "").strip()
                    result.update({"via": "opencode", "session_id": sid, "model": oc_ref or chosen_model, "text": text or "OpenCode completed the turn."})
                else:
                    raise RuntimeError(f"OpenCode returned HTTP {st2}")
            else:
                from api import assimilis_provider
                ans = assimilis_provider.complete_text(
                    chosen_model,
                    [{"role": "user", "content": full_prompt}],
                    system_prompt=_AGENT_SYSTEM_PROMPTS["opencode"],
                )
                result.update({"via": "assimilis_provider_fallback", "text": ans.get("text", ""), "model": ans.get("model", chosen_model)})

        # 3. Open Design (design briefs, UI systems & brand kits)
        elif agent_id == "opendesign":
            from api import assimilis_provider
            ans = assimilis_provider.complete_text(
                chosen_model,
                [{"role": "user", "content": full_prompt}],
                system_prompt=_AGENT_SYSTEM_PROMPTS["opendesign"],
            )
            text = str(ans.get("text") or "").strip()
            used_model = str(ans.get("model") or chosen_model)
            brief_path = _save_opendesign_brief(clean_task, text, used_model)
            result.update({"via": "opendesign", "model": used_model, "text": text, "brief_path": brief_path})

        # 4. Higgsfield (AI image & video generation studio)
        elif agent_id == "higgsfield":
            from api import world_studio
            is_video = bool(re.search(r"\b(video|clip|animate|animation|motion|kling|wan|sora|veo)\b", clean_task.lower()))
            studio_model = model if model and model not in ("auto", "default") else ""
            if is_video:
                run = world_studio.make_video({"prompt": clean_task, **({"model": studio_model} if studio_model else {})})
                url = str(run.get("url") or "")
                result.update({"via": "higgsfield", "media_kind": "video", "media_url": url,
                               "model": str(run.get("label") or studio_model or "higgsfield"),
                               "text": f"Generated video with **{run.get('label') or 'Higgsfield'}**: {url}"})
                if show_panel and url:
                    _summon_panel_best_effort("Higgsfield · Video", "", media="video", src=url)
            else:
                run = world_studio.make_image({"prompt": clean_task, **({"model": studio_model} if studio_model else {})})
                url = str(run.get("url") or "")
                result.update({"via": "higgsfield", "media_kind": "image", "media_url": url,
                               "model": str(run.get("label") or studio_model or "higgsfield"),
                               "text": f"Generated image with **{run.get('label') or 'Higgsfield'}**:\n\n![{clean_task[:60]}]({url})"})
                if show_panel and url:
                    _summon_panel_best_effort("Higgsfield · Image", "", media="image", src=url)

        # 5. Bot Kit (Hermes Bot Kit: Bot Mode, Email Drafts, Remote Mac, Slack)
        elif agent_id == "botkit":
            from api import world_botkit
            rpc_res, rpc_status = world_botkit.handle_rpc({
                "method": "prompt.submit",
                "params": {"text": full_prompt, "profile": bot_name or "default"},
            })
            if rpc_status >= 300:
                raise RuntimeError(str(rpc_res.get("error") or f"Bot Kit returned HTTP {rpc_status}"))
            reply_text = ""
            for ev in rpc_res.get("events") or []:
                if isinstance(ev, dict) and ev.get("type") == "message.complete":
                    reply_text = str((ev.get("payload") or {}).get("text") or "").strip()
            result.update({"via": "botkit", "profile": bot_name or "default", "text": reply_text or "Delegated to Bot Kit."})

        # 6. Bot HQ / All Agents in One (multi-agent specialist squad)
        elif agent_id == "bothq":
            from api import assimilis_provider
            squad = [str(b).strip() for b in (bots or ["Lead", "Coder", "Researcher", "Reviewer"]) if str(b).strip()][:5]
            sys_prompt = (
                f"{_AGENT_SYSTEM_PROMPTS['bothq']}\n"
                f"Active squad roles ({mode}): {', '.join(squad)}.\n"
                "Structure the response with a short section per active specialist, then a Final Synthesis."
            )
            ans = assimilis_provider.complete_text(
                chosen_model,
                [{"role": "user", "content": full_prompt}],
                system_prompt=sys_prompt,
            )
            result.update({
                "via": "bothq",
                "squad": squad,
                "mode": mode,
                "model": str(ans.get("model") or chosen_model),
                "text": str(ans.get("text") or "").strip(),
            })

        # 7. All other specialized Assimilis agents (Wha Gwan, HES, Agent Reach, Quantgent, Chappa, Carmic, Holo, Companion, Hermes)
        else:
            from api import assimilis_provider
            sys_prompt = _AGENT_SYSTEM_PROMPTS.get(agent_id, f"You are {spec['label']} ({spec['info']}). Complete the delegated task cleanly.")
            ans = assimilis_provider.complete_text(
                chosen_model,
                [{"role": "user", "content": full_prompt}],
                system_prompt=sys_prompt,
            )
            result.update({
                "via": "assimilis_provider",
                "model": str(ans.get("model") or chosen_model),
                "text": str(ans.get("text") or "").strip(),
            })

        if show_panel and result.get("text") and not result.get("media_url"):
            _summon_panel_best_effort(f"{spec['label']} · Delegated Result", result["text"], media="text")

    except Exception as exc:
        logger.warning("Agent delegation to %s failed: %s", agent_id, exc)
        result["ok"] = False
        result["error"] = str(exc)[:400]

    result["elapsed_ms"] = int((time.monotonic() - started) * 1000)
    result["created_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    try:
        _append_log({
            "id": result["id"],
            "agent": agent_id,
            "agent_label": spec["label"],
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
