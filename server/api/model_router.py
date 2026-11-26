"""Pick a model by the kind of task (owner order 2026-11-22, item 1; plan section 4, item 4).

"Assimilis picks a model automatically by task type (coding, vision, video, audio, fast, reasoning), and the owner
can override the choice."

This file is the one place that decides. A caller that says "auto" (or "auto:<task>") instead of naming a model gets:

  classify(text, ...)      the task: general, coding, reasoning, fast, vision, image, video or audio
  table()                  for every task: the model Assimilis picks, the owner's own choice, and the one in use
  route(model, text, ...)  the model to run for this request, and how to run it

Who asks it: GET/POST /api/models/routing and POST /api/models/route (the World's pickers and the routing panel),
/api/chat/start, and api.assimilis_provider (/api/world/models/complete and /api/public/assimilis/v1, which is what
OpenCode, Open Higgsfield, Open Design and the other agents call).

The owner's choices are kept in <STATE_DIR>/model-routing.json (mode 0600), so they survive a restart. Pairing a
steady tool-calling model with a local worker (plan section 4, item 4) is two choices here: "general" is the model
that plans and calls tools, "reasoning" is the worker.

What the automatic pick goes on, and what it does not:
* the type the shared list gives each model (/api/models/all), and whether a studio model runs on this server now;
* what a model's maker calls it: a code model ("codex", "coder"), its small tier ("mini", "flash", "haiku"), its
  reasoning tier ("opus", "pro", "reasoner", "thinking");
* whether a model reads pictures: the engine's own model data when the engine is installed, else the maker's name;
* the model set in Settings is kept whenever it fits the task, and its provider is preferred when it does not.
* No price and no speed figure is used or shown: there is no data for either that can be trusted. "Fast" is the
  maker's small tier by name, nothing measured.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path

TASKS = [
    {"id": "general", "label": "Everything else", "about": "Planning, tool calls and handing work out", "types": ["text", "code"]},
    {"id": "coding", "label": "Coding", "about": "Writing, fixing and reading code", "types": ["text", "code"]},
    {"id": "reasoning", "label": "Reasoning", "about": "Hard problems and long writing", "types": ["text", "code"]},
    {"id": "fast", "label": "Fast", "about": "Short, simple asks", "types": ["text", "code"]},
    {"id": "vision", "label": "Vision", "about": "Reading a picture you attach", "types": ["text", "code"]},
    {"id": "image", "label": "Image", "about": "Making a picture", "types": ["image"]},
    {"id": "video", "label": "Video", "about": "Making a video", "types": ["video"]},
    {"id": "audio", "label": "Audio", "about": "Speech and sound", "types": ["audio"]},
]
TASK_IDS = [t["id"] for t in TASKS]
_TASK = {t["id"]: t for t in TASKS}
_TEXT_TASKS = ("general", "coding", "reasoning", "fast", "vision")

_LOCK = threading.Lock()
_AUTO_RE = re.compile(r"^(?:assimilis-)?auto(?::([a-z]+))?$")
_ID_RE = re.compile(r"[^\x00-\x1f\x7f]{1,240}\Z")


class RoutingError(ValueError):
    """A request the owner can fix (an unknown task, a model that is not in the list, the wrong type)."""


# ---- "auto" ---------------------------------------------------------------------------------------------------------

def is_auto(model_id) -> bool:
    return bool(_AUTO_RE.match(str(model_id or "").strip().lower()))


def auto_task(model_id) -> str:
    """The task named in "auto:<task>", or "" (work it out from the message)."""
    m = _AUTO_RE.match(str(model_id or "").strip().lower())
    task = (m.group(1) or "") if m else ""
    return task if task in _TASK else ""


# ---- The owner's choices, on disk -----------------------------------------------------------------------------------

def _state_dir() -> Path:
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path(os.environ.get("ASSIMILIS_WORLD_STATE") or "/tmp/assimilis-state")


def _file() -> Path:
    return _state_dir() / "model-routing.json"


def load() -> dict:
    """{"overrides": {task: model id}, "auto_default": bool}: what the owner saved, cleaned."""
    try:
        raw = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raw = {}
    raw = raw if isinstance(raw, dict) else {}
    saved = raw.get("overrides") if isinstance(raw.get("overrides"), dict) else {}
    overrides = {t: str(m) for t, m in saved.items()
                 if t in _TASK and isinstance(m, str) and m.strip() and _ID_RE.fullmatch(m)}
    return {"overrides": overrides, "auto_default": raw.get("auto_default") is True}


def _save(data: dict) -> None:
    p = _file()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "overrides": data["overrides"], "auto_default": bool(data["auto_default"]),
                   "updated": int(time.time())}, f, indent=2, sort_keys=True)
    tmp.replace(p)
    try:
        os.chmod(p, 0o600)
    except OSError:
        pass


def set_override(task: str, model_id: str, catalog: dict | None = None) -> dict:
    """The owner's model for one task; an empty model goes back to the automatic pick."""
    task = str(task or "").strip().lower()
    if task not in _TASK:
        raise RoutingError(f"Unknown task: {task or '(none)'}. Use one of: {', '.join(TASK_IDS)}")
    model_id = str(model_id or "").strip()
    with _LOCK:
        data = load()
        if not model_id:
            data["overrides"].pop(task, None)
        else:
            entry = _find(_models(catalog), model_id)
            if entry is None:
                raise RoutingError("That model is not in the shared list (/api/models/all)")
            if entry.get("type") not in _TASK[task]["types"]:
                raise RoutingError(f"{entry.get('label') or model_id} is a {entry.get('type')} model; "
                                   f"{_TASK[task]['label']} takes a {' or '.join(_TASK[task]['types'])} model")
            if _via(entry) is None:
                raise RoutingError(f"{entry.get('label') or model_id} is listed, but nothing on this server runs it")
            data["overrides"][task] = _canonical(entry)
        _save(data)
    return data


def set_auto_default(on: bool) -> dict:
    """Whether a chat with no model picked uses Auto instead of the model set in Settings."""
    with _LOCK:
        data = load()
        data["auto_default"] = bool(on)
        _save(data)
    return data


# ---- Which task a message is ----------------------------------------------------------------------------------------

_MAKE = r"(?:make|create|generate|draw|paint|design|render|produce|animate|sketch|illustrate|shoot|film)"
_CODE_STRONG = re.compile(
    r"```|^\s*(?:def |class |import |from \w+ import |function |const |let |var |#include|public class |SELECT\s)"
    r"|Traceback \(most recent call last\)|\b\w*(?:Error|Exception):\s"
    r"|\b(?:stack ?trace|pull request|unit tests?|regex|regexp|refactor|debug(?:ging)?|compile[sd]?|segfault|null pointer)\b"
    r"|\b(?:write|fix|debug|refactor|implement|review|optimi[sz]e|port|rewrite|explain|add|update|change)\b[^.\n]{0,60}"
    r"\b(?:code|function|method|class|script|bug|endpoint|api|sql|query|component|module|program|algorithm|"
    r"test|tests|migration|schema|dockerfile|makefile|css|html)\b"
    r"|\b(?:in|with|using)\s+(?:python|javascript|typescript|rust|golang|java|c\+\+|c#|ruby|php|swift|kotlin|bash|sql)\b"
    r"|\b\w+\.(?:py|js|mjs|ts|tsx|jsx|rs|go|rb|php|java|cpp|sh|sql|css|html|json|ya?ml|toml)\b",
    re.I | re.M)
_AUDIO = re.compile(
    r"\b(?:text[- ]to[- ]speech|tts|voice[- ]?over|narrat(?:e|ion)|read (?:this|it|that|the following) (?:out )?(?:aloud|out loud)|"
    r"say (?:this|it|that) (?:aloud|out loud)|speak (?:this|it|that)|"
    + _MAKE + r"\b[^.\n]{0,40}\b(?:audio|speech|voice|narration|sound effect|jingle|song|music))\b", re.I)
_VIDEO = re.compile(
    r"\b(?:" + _MAKE + r"\b[^.\n]{0,60}\b(?:video|clip|animation|footage|reel|b-?roll)|"
    r"(?:text|image|picture|photo)[- ]to[- ]video|animate (?:this|it|that|the) )", re.I)
_IMAGE = re.compile(
    r"\b(?:" + _MAKE + r"\b[^.\n]{0,60}\b(?:image|picture|photo|photograph|logo|poster|illustration|icon|wallpaper|"
    r"thumbnail|drawing|portrait|painting|artwork|sticker|banner|avatar|mock-?up)|text[- ]to[- ]image)\b", re.I)
_REASON = re.compile(
    r"\b(?:think (?:hard|carefully|deeply|it through|this through|step by step)|step[- ]by[- ]step|reason (?:through|about)|"
    r"prove|proof|derive|trade-?offs?|pros and cons|weigh (?:up|the)|root cause|deep dive|in depth|in-depth|"
    r"strategy|long[- ]form|essay|white ?paper|analy[sz]e|critique|plan (?:out|for|the)|compare\b[^.\n]{0,60}\b(?:options|approaches|plans))\b",
    re.I)
_FAST = re.compile(
    r"^\s*(?:hi|hey|hello|yo|thanks|thank you|ok|okay|cheers|good (?:morning|afternoon|evening))\b[\s!.,]*$"
    r"|\b(?:quick(?:ly)?|brief(?:ly)?|tl;?dr|one[- ](?:line|liner|word|sentence)|in (?:one|a|1|2|two) (?:line|sentence|word)s?|"
    r"short answer|yes or no|just the (?:answer|name|number|title)|"
    r"(?:translate|spell|define|rename|synonym for|title for|name for|caption for)\b)", re.I)


def classify(text, *, has_image: bool = False, has_video: bool = False, has_audio: bool = False) -> dict:
    """The task of one message: {"task", "why"}. The words that decide are in the patterns above; nothing is sent
    to a model to work it out."""
    s = str(text or "")[:20000]
    wants_video = bool(_VIDEO.search(s))
    if has_image:
        if wants_video:
            return {"task": "video", "why": "A picture is attached and the message asks for a video"}
        return {"task": "vision", "why": "A picture is attached"}
    if _CODE_STRONG.search(s):
        return {"task": "coding", "why": "The message has code in it or asks for code"}
    if has_audio or _AUDIO.search(s):
        return {"task": "audio", "why": "The message asks for speech or sound"}
    if has_video or wants_video:
        return {"task": "video", "why": "The message asks for a video"}
    if _IMAGE.search(s):
        return {"task": "image", "why": "The message asks for a picture"}
    if _REASON.search(s):
        return {"task": "reasoning", "why": "The message asks for careful thought or long writing"}
    if _FAST.search(s) and len(s) <= 400:
        return {"task": "fast", "why": "A short, simple ask"}
    return {"task": "general", "why": "Nothing in the message points at a special kind of model"}


_SAY = re.compile(r"^\s*(?:please\s+)?(?:can you\s+|could you\s+)?(?:read|say|speak|narrate|voice)\b[^:\n]{0,80}:\s*(\S.*)$",
                  re.I | re.S)
_QUOTED = re.compile(r"[\"\u201c]([^\"\u201d]{2,})[\"\u201d]")


def spoken_text(text) -> str:
    """The words to say in a message that asks for speech: what follows "Read this aloud:", or the quoted words;
    else the whole message. A speech engine says whatever it is handed, the instruction too."""
    s = str(text or "").strip()
    m = _SAY.match(s)
    if m:
        return m.group(1).strip()
    if _AUDIO.search(s):
        q = _QUOTED.search(s)
        if q:
            return q.group(1).strip()
    return s


# ---- Which model does a task ----------------------------------------------------------------------------------------

_SMALL = re.compile(r"(?:^|[^a-z])(?:mini|nano|flash|haiku|lite|small|instant|tiny|8b)(?:[^a-z]|$)")
_REASONER = re.compile(r"(?:^|[^a-z])(?:opus|reasoner|reasoning|thinking|think|deepthink|r1|o[134]|pro)(?:[^a-z]|$)")
_SEES = re.compile(r"(?:claude|gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|gemini|llava|pixtral|vision|multimodal|grok-[234]|"
                   r"(?:^|[^a-z])vl(?:[^a-z]|$)|glm-4v|minicpm-v|moondream|(?:^|[^a-z])o[34](?:[^a-z]|$))")


def _models(catalog: dict | None) -> list[dict]:
    if catalog is None:
        from api import model_catalog
        catalog = model_catalog.catalog()
    return [m for m in (catalog or {}).get("models") or [] if isinstance(m, dict)]


def _canonical(entry: dict) -> str:
    runs = entry.get("runs") or {}
    return str(runs.get("assimilis") or runs.get("hermes") or entry.get("key") or "")


def _find(models: list[dict], model_id: str) -> dict | None:
    want = str(model_id or "").strip()
    if not want:
        return None
    for m in models:
        runs = m.get("runs") or {}
        if want in (str(m.get("key") or ""), str(runs.get("assimilis") or ""), str(runs.get("hermes") or ""),
                    str(runs.get("studio") or ""), str(runs.get("speech") or "")):
            return m
    bare = want.split(":", 1)[1] if want.startswith("@") and ":" in want else want
    for m in models:                       # the Settings default is often a bare name ("claude-sonnet-4-6")
        h = str((m.get("runs") or {}).get("hermes") or "")
        if h and (h.split(":", 1)[1] if h.startswith("@") and ":" in h else h) == bare:
            return m
    return None


def _via(entry: dict) -> str | None:
    """How a model is run: "chat" (a chat turn, /api/chat/start) or "complete" (/api/world/models/complete)."""
    runs = entry.get("runs") or {}
    t = entry.get("type")
    if t in ("text", "code"):
        if runs.get("hermes"):
            return "chat"
        oc = str(runs.get("opencode") or "")
        return "complete" if oc and not oc.startswith("assimilis") else None
    if t in ("image", "video"):
        return "complete" if runs.get("studio") else None
    if t == "audio":
        return "complete" if runs.get("speech") else None
    return None


def _name(entry: dict) -> str:
    return f"{_canonical(entry)} {entry.get('label') or ''}".lower()


def _version(entry: dict) -> tuple:
    """The numbers in a model's name, dates left out: a newer model of the same family sorts first."""
    cid = _canonical(entry)
    bare = cid.split(":", 1)[1] if cid.startswith("@") and ":" in cid else cid.split(":")[-1]
    nums = [int(n) for n in re.findall(r"\d+", bare.split("/")[-1]) if len(n) < 4][:4]
    return tuple(nums + [0] * (4 - len(nums)))


_BROKEN_AUTO_MODELS = frozenset({
    "gemini-4-hydrogen",
    "@gemini:gemini-4-hydrogen",
    "gemini-embedding-2",
    "google/gemini-embedding-2",
})


def _provider_key(entry: dict | None) -> str:
    if not isinstance(entry, dict):
        return ""
    pid = str(entry.get("provider_id") or "").strip().lower()
    if pid:
        return pid
    h = str((entry.get("runs") or {}).get("hermes") or "")
    if h.startswith("@") and ":" in h:
        return h[1:].split(":", 1)[0].lower()
    key = str(entry.get("key") or "")
    if key.startswith("assimilis:") and key.count(":") >= 2:
        return key.split(":", 2)[1].lower()
    prov = str(entry.get("provider") or "").lower()
    if "antigravity" in prov:
        return "antigravity"
    return re.sub(r"[^a-z0-9]", "", prov)


def _active_provider_id() -> str:
    """Return configured active provider slug from Hermes config (e.g. 'antigravity'), or ''."""
    try:
        from api import config as cfg_api
        raw_cfg = cfg_api.get_config() if hasattr(cfg_api, "get_config") else getattr(cfg_api, "cfg", None)
        if isinstance(raw_cfg, dict):
            mcfg = raw_cfg.get("model")
            if isinstance(mcfg, dict):
                p = str(mcfg.get("provider") or "").strip().lower()
                if p and p != "auto":
                    return p
    except Exception:
        pass
    return ""


def _fallback_provider_order() -> dict[str, int]:
    """Return provider_id -> rank from config.yaml fallback_providers (if configured)."""
    order: dict[str, int] = {}
    try:
        from api import config as cfg_api
        from api import provider_health
        raw_cfg = cfg_api.get_config() if hasattr(cfg_api, "get_config") else getattr(cfg_api, "cfg", None)
        if isinstance(raw_cfg, dict) and isinstance(raw_cfg.get("fallback_providers"), list):
            for idx, item in enumerate(raw_cfg["fallback_providers"]):
                if not isinstance(item, dict):
                    continue
                p = provider_health.normalize_provider(item.get("provider"))
                if p and p not in order:
                    order[p] = idx
    except Exception:
        pass
    return order


def _is_entry_broken_or_unhealthy(entry: dict) -> bool:
    cid = _canonical(entry).strip().lower()
    bare = cid.split(":", 1)[1] if cid.startswith("@") and ":" in cid else cid
    if cid in _BROKEN_AUTO_MODELS or bare in _BROKEN_AUTO_MODELS:
        return True
    try:
        from api import provider_health
        prov = _provider_key(entry)
        return provider_health.is_unhealthy(prov, model=cid)
    except Exception:
        return False


def _best(rows: list[dict], default: dict | None) -> dict | None:
    """Pick the best healthy model: default provider first (the working configured account), then
    configured fallback_providers, then healthy providers over unhealthy ones, text before code,
    and within one provider the newest by name."""
    if not rows:
        return None
    healthy = [m for m in rows if not _is_entry_broken_or_unhealthy(m)]
    pool = healthy or rows
    home = _provider_key(default) if default else _active_provider_id()
    fb_rank = _fallback_provider_order()
    return sorted(
        pool,
        key=lambda m: (
            0 if not _is_entry_broken_or_unhealthy(m) else 1,
            0 if home and _provider_key(m) == home else 1,
            fb_rank.get(_provider_key(m), 999),
            0 if m.get("type") == "text" else 1,
            str(m.get("provider") or "").lower(),
            tuple(-n for n in _version(m)),
            str(m.get("label") or "").lower(),
        ),
    )[0]


def _sees(entry: dict) -> bool:
    """Whether a model reads pictures: the engine's model data when it is installed and knows, else the name."""
    h = str((entry.get("runs") or {}).get("hermes") or "")
    try:
        from agent.models_dev import get_model_capabilities
        provider, model = (h[1:].split(":", 1) if h.startswith("@") and ":" in h else ("", h))
        if provider and model:
            caps = get_model_capabilities(provider=provider, model=model)
            known = getattr(caps, "supports_vision", None) if caps is not None else None
            if known is not None:
                return bool(known)
    except Exception:
        pass
    return bool(_SEES.search(_name(entry)))


def _default_entry(models: list[dict]) -> tuple[dict | None, str]:
    try:
        from api.config import get_effective_default_model
        want = str(get_effective_default_model() or "").strip()
    except Exception:
        want = ""
    active_prov = _active_provider_id()
    if want and active_prov and not want.startswith("@"):
        # When config sets model.provider (e.g. "antigravity") with a bare model.default,
        # prefer the matching entry on that exact active provider rather than an alphabetically
        # earlier provider (like Anthropic) that happens to share a bare model name.
        prefixed = _find(models, f"@{active_prov}:{want}")
        if prefixed is not None:
            return prefixed, want
        for m in models:
            if _provider_key(m) == active_prov:
                cid = _canonical(m)
                bare = cid.split(":", 1)[1] if cid.startswith("@") and ":" in cid else cid
                if bare == want:
                    return m, want
    found = _find(models, want)
    if found is None and active_prov:
        # If the configured default model name wasn't listed verbatim, pick the best healthy model
        # on the configured active provider so auto-routing still honors the owner's active provider.
        same_prov = [
            m for m in models
            if m.get("type") in ("text", "code") and _via(m) == "chat" and _provider_key(m) == active_prov
        ]
        if same_prov:
            found = _best(same_prov, None)
    return found, want


def _pick(entry: dict, why: str) -> dict:
    return {"model": _canonical(entry), "label": str(entry.get("label") or _canonical(entry)),
            "provider": str(entry.get("provider") or ""), "type": str(entry.get("type") or "text"),
            "via": _via(entry) or "chat", "why": why}


def _settings_pick(default: dict | None, why: str, chat: list[dict] | None = None) -> dict:
    if default is not None and _via(default) == "chat":
        if not _is_entry_broken_or_unhealthy(default):
            return _pick(default, why)
        if chat:
            healthy = [m for m in chat if not _is_entry_broken_or_unhealthy(m)]
            if healthy:
                alt = _best(healthy, None)
                if alt is not None:
                    return _pick(alt, f"{why} (switched to healthy provider because default is temporarily unavailable)")
        return _pick(default, why)
    return {"model": "", "label": "Default model", "provider": "", "type": "text", "via": "chat", "why": why}


def auto_pick(task: str, catalog: dict | None = None, *, has_image: bool = False) -> dict:
    """The model Assimilis picks for a task when the owner has not chosen one."""
    models = _models(catalog)
    default, _ = _default_entry(models)
    chat = [m for m in models if m.get("type") in ("text", "code") and _via(m) == "chat"]
    if task == "general" or task not in _TASK:
        return _settings_pick(default, "The model set in Settings", chat=chat)
    if task == "coding":
        if default is not None and default.get("type") == "code" and not _is_entry_broken_or_unhealthy(default):
            return _settings_pick(default, "The model set in Settings is a code model", chat=chat)
        best = _best([m for m in chat if m.get("type") == "code"], default)
        if best is not None and not _is_entry_broken_or_unhealthy(best):
            return _pick(best, "Its maker names it a code model")
        return _settings_pick(default, "No code model is set up, so the model set in Settings", chat=chat)
    if task == "reasoning":
        fits = lambda m: bool(_REASONER.search(_name(m))) and not _SMALL.search(_name(m))
        if default is not None and fits(default) and not _is_entry_broken_or_unhealthy(default):
            return _settings_pick(default, "The model set in Settings is its maker's reasoning tier", chat=chat)
        best = _best([m for m in chat if fits(m)], default)
        if best is not None and not _is_entry_broken_or_unhealthy(best):
            return _pick(best, "Its maker names it for reasoning")
        return _settings_pick(default, "No reasoning-tier model is set up, so the model set in Settings", chat=chat)
    if task == "fast":
        fits = lambda m: bool(_SMALL.search(_name(m)))
        if default is not None and fits(default) and not _is_entry_broken_or_unhealthy(default):
            return _settings_pick(default, "The model set in Settings is its maker's small tier", chat=chat)
        best = _best([m for m in chat if fits(m) and m.get("type") == "text"] or [m for m in chat if fits(m)], default)
        if best is not None and not _is_entry_broken_or_unhealthy(best):
            # If the owner's default provider (e.g. Google Antigravity OAuth) is healthy and has no small-tier
            # model of its own, and the picked small model is from a DIFFERENT provider that is marked unhealthy,
            # stay on the owner's working default model rather than failing over to a broken key.
            return _pick(best, "Its maker's small tier, by name (no speed was measured)")
        return _settings_pick(default, "No small-tier model is set up, so the model set in Settings", chat=chat)
    if task == "vision":
        if default is not None and _sees(default) and not _is_entry_broken_or_unhealthy(default):
            return _settings_pick(default, "The model set in Settings reads pictures", chat=chat)
        best = _best([m for m in chat if _sees(m)], default)
        if best is not None and not _is_entry_broken_or_unhealthy(best):
            return _pick(best, "It reads pictures")
        return _settings_pick(default, "No model here is known to read pictures, so the model set in Settings", chat=chat)
    # image, video, audio: a model of that type that something on this server runs
    kind = _TASK[task]["types"][0]
    rows = [m for m in models if m.get("type") == kind and _via(m) == "complete" and m.get("here") is not False]
    if task == "video":
        rows = [m for m in rows if bool(m.get("needs_image")) == bool(has_image)] or \
               ([] if not has_image else [m for m in rows if not m.get("needs_image")])
    if rows:
        best = sorted(rows, key=lambda m: (0 if m.get("local") else 1, 0 if m.get("here") is True else 1))[0]
        own = "your own speech engine" if kind == "audio" else "your own ComfyUI"
        where = f"runs on {own}" if best.get("local") else \
            ("runs on this server" if best.get("here") is True else "the first one in the list")
        return _pick(best, f"{_TASK[task]['label']} model: {where}")
    return _settings_pick(default, f"No {kind} model runs on this server now, so the model set in Settings", chat=chat)


def fallback_candidates(
    task: str = "general",
    *,
    exclude_models: set[str] | None = None,
    exclude_providers: set[str] | None = None,
    catalog: dict | None = None,
) -> list[dict]:
    """Ordered healthy fallback chat models (default provider & Antigravity first, then local/other healthy providers)."""
    excl_m = {str(x).strip().lower() for x in (exclude_models or set()) if x}
    excl_p = {str(x).strip().lower() for x in (exclude_providers or set()) if x}
    models = _models(catalog)
    default, _ = _default_entry(models)
    chat = [m for m in models if m.get("type") in ("text", "code") and _via(m) == "chat"]
    home = _provider_key(default) if default else _active_provider_id()
    fb_rank = _fallback_provider_order()

    out: list[dict] = []
    seen_providers: set[str] = set()

    def _eligible(entry: dict) -> bool:
        cid = _canonical(entry).strip().lower()
        prov = _provider_key(entry)
        if not cid or cid in excl_m or prov in excl_p:
            return False
        return not _is_entry_broken_or_unhealthy(entry)

    if default is not None and _via(default) == "chat" and _eligible(default):
        out.append(_pick(default, "Configured default model fallback"))
        seen_providers.add(_provider_key(default))

    ordered = sorted(
        [m for m in chat if _eligible(m)],
        key=lambda m: (
            0 if home and _provider_key(m) == home else 1,
            0 if _provider_key(m) == "antigravity" else 1,
            fb_rank.get(_provider_key(m), 999),
            0 if m.get("local") else 1,
            0 if m.get("type") == ("code" if task == "coding" else "text") else 1,
            str(m.get("provider") or "").lower(),
            tuple(-n for n in _version(m)),
            str(m.get("label") or "").lower(),
        ),
    )
    for m in ordered:
        prov = _provider_key(m)
        if prov in seen_providers:
            continue
        seen_providers.add(prov)
        out.append(_pick(m, f"Healthy fallback provider ({m.get('provider') or prov})"))
        if len(out) >= 4:
            break
    return out


def table(catalog: dict | None = None) -> dict:
    """Every task with the automatic pick, the owner's choice and the model in use: GET /api/models/routing."""
    models = _models(catalog)
    cat = {"models": models}
    saved = load()
    rows = []
    for t in TASKS:
        auto = auto_pick(t["id"], cat)
        want = saved["overrides"].get(t["id"], "")
        entry = _find(models, want) if want else None
        usable = entry is not None and _via(entry) is not None and entry.get("type") in t["types"]
        override = None
        if want:
            override = _pick(entry, "Your choice") if usable else \
                {"model": want, "label": want, "provider": "", "type": "", "via": "", "why": "Your choice"}
        rows.append({"id": t["id"], "label": t["label"], "about": t["about"], "types": t["types"], "auto": auto,
                     "override": override, "override_missing": bool(want) and not usable,
                     "chosen": override if usable else auto})
    return {"tasks": rows, "auto_default": saved["auto_default"]}


def route(model_id="auto", text="", *, has_image: bool = False, has_video: bool = False, has_audio: bool = False,
          catalog: dict | None = None) -> dict:
    """The model for one request that asked for "auto": the task, the model, how to run it, and why."""
    explicit = auto_task(model_id)
    seen = {"task": explicit, "why": "The task was named"} if explicit else \
        classify(text, has_image=has_image, has_video=has_video, has_audio=has_audio)
    task = seen["task"]
    models = _models(catalog)
    cat = {"models": models}
    want = load()["overrides"].get(task, "")
    entry = _find(models, want) if want else None
    if entry is not None and _via(entry) is not None and entry.get("type") in _TASK[task]["types"]:
        chosen, by = _pick(entry, "Your choice for this task"), "owner"
    else:
        chosen, by = auto_pick(task, cat, has_image=has_image), "auto"
        if want:
            chosen["why"] += f" (your choice, {want}, is not in the list now)"
    out = {"auto": True, "task": task, "task_label": _TASK[task]["label"], "task_why": seen["why"], "by": by, **chosen}
    if task == "audio" and chosen["type"] == "audio":
        out["say"] = spoken_text(text)                 # the words to hand a speech engine, without the instruction
    return out
