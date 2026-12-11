"""Assimilis 3 — Hermes Advanced Delegation: Model Routes & Profile Routes.

Implements tiered delegation routing (inspired by Hermes Agent Advanced Delegation):
- Model Routes (`model_map`): named tiers (`fast`, `balanced`, `deep`, `gemini`, `local`) so tasks
  match the right brain without wasting heavy reasoning tokens on quick subtasks.
- Profile Routes (`profile_routes`): named specialist personas (`coder`, `researcher`, `reviewer`,
  `designer`, `ops`), each pairing a preferred Assimilis agent, model tier, and system rules.
"""
from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

_LOCK = threading.RLock()

DEFAULT_CONFIG: dict[str, Any] = {
    "mode": "model_routes",  # "model_routes" | "profile_routes" | "kanban"
    "model_routes": {
        "fast": {
            "label": "Fast / Triage",
            "model": "@openai-codex:gpt-5.6-luna",
            "description": "Quick lookups, formatting, checklists, link audits, and short summaries.",
        },
        "balanced": {
            "label": "Balanced / Daily",
            "model": "@openai-codex:gpt-6-luna",
            "description": "Primary coding, file edits, multi-step tools, and general delegation.",
        },
        "deep": {
            "label": "Deep Reasoning",
            "model": "@antigravity:claude-opus-5-5-high",
            "description": "Hard architecture, root-cause debugging, security reviews, and synthesis.",
        },
        "gemini": {
            "label": "Gemini / Long Context",
            "model": "@antigravity:gemini-4-neon-medium",
            "description": "Large repo synthesis, PC automation, multimodal analysis, and research.",
        },
        "local": {
            "label": "Local (Ollama / LM Studio)",
            "model": "auto",
            "description": "Zero-cost private local model when Ollama or LM Studio is running.",
        },
    },
    "profile_routes": {
        "coder": {
            "label": "Coder",
            "agent": "opencode",
            "model_route": "balanced",
            "instructions": "Write minimal, clean, verified code inside the active workbench or isolated git worktree. Always run syntax/test checks before reporting done.",
        },
        "researcher": {
            "label": "Researcher",
            "agent": "hermes",
            "model_route": "gemini",
            "instructions": "Gather verified facts, sources, and verbatim quotes. Write structured markdown into 01_research/output/ and cite real paths or URLs.",
        },
        "reviewer": {
            "label": "Reviewer / Auditor",
            "agent": "codex",
            "model_route": "deep",
            "instructions": "Audit diffs, run walk-tests, check edge cases and security regressions, and report concrete pass/fail evidence.",
        },
        "designer": {
            "label": "Designer",
            "agent": "opendesign",
            "model_route": "gemini",
            "instructions": "Design crisp UI layouts, tokens, visual hierarchy, and brand assets honoring OPINION.md.",
        },
        "ops": {
            "label": "Ops & Comms",
            "agent": "botkit",
            "model_route": "fast",
            "instructions": "Handle concise email drafts, schedules, routines, and status briefs with human-in-the-loop checkpoints.",
        },
    },
}


def _path() -> Path:
    from api import agent_delegation
    return agent_delegation._state_dir() / "delegation_routes.json"


def load() -> dict[str, Any]:
    with _LOCK:
        base = json.loads(json.dumps(DEFAULT_CONFIG))
        try:
            raw = json.loads(_path().read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                if raw.get("mode") in ("model_routes", "profile_routes", "kanban"):
                    base["mode"] = raw["mode"]
                if isinstance(raw.get("model_routes"), dict):
                    for k, v in raw["model_routes"].items():
                        if isinstance(v, dict):
                            base["model_routes"][k] = {**base["model_routes"].get(k, {}), **v}
                if isinstance(raw.get("profile_routes"), dict):
                    for k, v in raw["profile_routes"].items():
                        if isinstance(v, dict):
                            base["profile_routes"][k] = {**base["profile_routes"].get(k, {}), **v}
        except (OSError, ValueError):
            pass
        return base


def save(update: dict[str, Any]) -> dict[str, Any]:
    with _LOCK:
        cur = load()
        if update.get("mode") in ("model_routes", "profile_routes", "kanban"):
            cur["mode"] = update["mode"]
        if isinstance(update.get("model_routes"), dict):
            for k, v in update["model_routes"].items():
                key = str(k or "").strip().lower()
                if not key or not isinstance(v, dict):
                    continue
                if v.get("_delete"):
                    cur["model_routes"].pop(key, None)
                else:
                    cur["model_routes"][key] = {**cur["model_routes"].get(key, {}), **v}
        if isinstance(update.get("profile_routes"), dict):
            for k, v in update["profile_routes"].items():
                key = str(k or "").strip().lower()
                if not key or not isinstance(v, dict):
                    continue
                if v.get("_delete"):
                    cur["profile_routes"].pop(key, None)
                else:
                    cur["profile_routes"][key] = {**cur["profile_routes"].get(key, {}), **v}
        p = _path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(cur, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, p)
        return cur


def resolve_route(model_or_route: str = "", profile_route: str = "") -> dict[str, str]:
    """Resolve `route:<tier>` or a `profile_route` name into concrete `{model, agent, instructions, route}`."""
    cfg = load()
    out = {"model": str(model_or_route or "").strip(), "agent": "", "instructions": "", "route": ""}
    prof_key = str(profile_route or "").strip().lower()
    if prof_key.startswith("profile:"):
        prof_key = prof_key[8:].strip()
    if prof_key and prof_key in cfg.get("profile_routes", {}):
        prof = cfg["profile_routes"][prof_key]
        out["agent"] = str(prof.get("agent") or "")
        out["instructions"] = str(prof.get("instructions") or "")
        out["route"] = f"profile:{prof_key}"
        if not out["model"] or out["model"] in ("auto", "default"):
            tier = str(prof.get("model_route") or "").strip().lower()
            if tier and tier in cfg.get("model_routes", {}):
                out["model"] = str(cfg["model_routes"][tier].get("model") or "")

    raw_m = out["model"]
    if raw_m.lower().startswith("route:"):
        tier = raw_m.split(":", 1)[1].strip().lower()
        tier_cfg = (cfg.get("model_routes") or {}).get(tier)
        if isinstance(tier_cfg, dict) and tier_cfg.get("model"):
            out["model"] = str(tier_cfg["model"]).strip()
            out["route"] = out["route"] or f"route:{tier}"
        else:
            out["model"] = ""
    elif raw_m.lower().startswith("profile:"):
        return resolve_route("", raw_m)
    return out
