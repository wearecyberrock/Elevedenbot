"""One model list for every agent (DAOP2 step 3, owner 2026-11-20).

"Every agent sees every model, but every model is grouped by type."

The catalogue merges the models of every agent Assimilis has:
  * Assimilis (the Hermes engine): every provider it has set up (/api/models).
  * OpenCode: the providers connected in OpenCode (its /config/providers), when OpenCode runs on this server.
  * Open Higgsfield and Open Generative AI: the image and video models of the studio.
  * ComfyUI on the owner's GPU box, when COMFYUI_BASE_URL is set: its workflows (Flux, Wan, LTX-Video), run locally.
  * This server's speech engine, as an audio model: the owner's local engine (ASSIMILIS_LOCAL_TTS_URL: Chatterbox,
    Qwen3-TTS), else the Edge voices when the edge-tts package is installed. It says what it is given.
Each model says its type (text, code, image, video, audio, embedding), which agents made it available, and how each
kind of agent runs it ("runs"):
  hermes:   the id /api/chat/start and /api/session/new take ("@provider:model"): AI Brains, chats, Bot HQ bots, the Core
  opencode: OpenCode's "provider/model": the OpenCode object
  studio:   the studio's id (an Open Higgsfield id, "ogai:<id>" or "comfyui:<id>"): the Higgsfield studio
  speech:   the speech engine's id ("speech:local" or "speech:edge"): Assimilis runs it for any agent
A text model of OpenCode runs in Assimilis when Assimilis has that provider; an Assimilis model runs in OpenCode once
the key is shared with it (server to server, /api/opencode/share-keys). No key ever reaches the browser.

GET /api/models/all -> {types, models: [...], sources: {name: {ok, count, error?}}}
"""
from __future__ import annotations

import re
import threading
import time

TYPES = [
    {"id": "text", "label": "Text"},
    {"id": "code", "label": "Code"},
    {"id": "image", "label": "Image"},
    {"id": "video", "label": "Video"},
    {"id": "audio", "label": "Audio and voice"},
    {"id": "embedding", "label": "Embedding"},
]
TYPE_IDS = {t["id"] for t in TYPES}

_TTL = 60.0
_LOCK = threading.Lock()
_CACHE: dict = {"at": 0.0, "data": None}


def kind_of(model_id: str, label: str = "", hint: str | None = None) -> str:
    """The type of a model from what its makers call it (or a hint the source gives)."""
    if hint in TYPE_IDS:
        return hint
    s = f"{model_id} {label}".lower()
    if re.search(r"embed", s):
        return "embedding"
    if re.search(r"(\btts\b|whisper|speech|audio|voice|transcri)", s):
        return "audio"
    if re.search(r"(video|\bveo|sora|kling|hailuo|seedance|\bwan[-_ ]?\d)", s):
        return "video"
    if re.search(r"(imagen|dall-?e|gpt-image|flux|stable-diffusion|sdxl|\bimage\b|-image\b)", s):
        return "image"
    if re.search(r"(coder|codex|codestral|devstral|\bcode\b|-code\b)", s):
        return "code"
    return "text"


def _hermes_to_opencode_provider(pid: str) -> str:
    from api.opencode_proxy import ASSIMILIS_TO_OPENCODE
    return ASSIMILIS_TO_OPENCODE.get(str(pid or "").lower(), "")


def _opencode_to_hermes_provider(oc_id: str) -> str:
    from api.opencode_proxy import ASSIMILIS_TO_OPENCODE
    for pid, oc in ASSIMILIS_TO_OPENCODE.items():
        if oc == oc_id:
            return pid
    return ""


def _assimilis_models() -> tuple[list[dict], set[str]]:
    from api.config import get_available_models
    data = get_available_models() or {}
    out, providers = [], set()
    for g in data.get("groups") or []:
        pid = str(g.get("provider_id") or "").lower()
        if pid:
            providers.add(pid)
        for m in g.get("models") or []:
            mid = str(m.get("id") or "")
            if not mid:
                continue
            bare = mid.split(":", 1)[1] if mid.startswith("@") and ":" in mid else mid
            out.append({"provider": pid, "providerLabel": str(g.get("provider") or pid), "model": bare,
                        "label": str(m.get("label") or bare), "hermes": mid})
    return out, providers


def _opencode_models() -> list[dict]:
    from api import opencode_proxy
    status, data = opencode_proxy.call("GET", "/config/providers", None, None)
    if status >= 300 or not isinstance(data, dict):
        raise RuntimeError("OpenCode is not running on this server" if status == 503 else f"OpenCode answered {status}")
    out = []
    for p in data.get("providers") or []:
        oc_id = str(p.get("id") or "")
        # Never echo back Assimilis's own custom provider blocks synced into OpenCode.
        if oc_id == "assimilis" or oc_id.startswith("assimilis-"):
            continue
        for key, m in (p.get("models") or {}).items():
            mid = str((m or {}).get("id") or key)
            mods = ((m or {}).get("modalities") or {}).get("output") or []
            hint = "image" if "image" in mods else ("audio" if "audio" in mods else None)
            out.append({"oc": oc_id, "ocLabel": str(p.get("name") or oc_id), "model": mid,
                        "label": str((m or {}).get("name") or mid), "hint": hint})
    return out


def _openmausbot_models() -> list[dict]:
    from api import openmausbot_proxy
    if not openmausbot_proxy._port_open():
        return []
    return openmausbot_proxy.list_models()


def _studio_models() -> tuple[list[dict], list[dict]]:
    from api import open_higgsfield
    ohf = [{"id": m["id"], "label": str(m.get("label") or m["id"]), "type": m.get("surface") or "image",
            "here": bool(open_higgsfield.runs_here(m["id"]))} for m in open_higgsfield.MODELS]
    ogai = []
    try:
        from api import open_generative_ai
        cat = open_generative_ai.catalog()
        for kind in ("image", "video"):
            for m in cat.get(kind) or []:
                ogai.append({"id": "ogai:" + str(m["id"]), "label": str(m.get("name") or m["id"]), "type": kind,
                             "provider": str(m.get("provider") or "")})
    except Exception:
        ogai = []
    return ohf, ogai


def _speech_models() -> list[dict]:
    """The speech engine this server speaks with (routes._speech_engine picks the same one): one audio model."""
    import importlib.util
    from api import local_tts
    if local_tts.configured():
        return [{"id": "speech:local", "label": f"Local speech ({local_tts.model()})", "provider": "Local speech engine",
                 "source": "Local TTS", "local": True}]
    if importlib.util.find_spec("edge_tts") is not None:
        return [{"id": "speech:edge", "label": "Edge voices", "provider": "Microsoft Edge voices",
                 "source": "Assimilis", "local": False}]
    return []


def build() -> dict:
    try:  # a local Ollama that is running but not connected yet joins the list (checked every few minutes)
        from api import ollama_local
        ollama_local.ensure_connected()
    except Exception:
        pass
    sources: dict[str, dict] = {}
    by_key: dict[tuple, dict] = {}
    models: list[dict] = []

    def add(key, entry):
        if key in by_key:
            have = by_key[key]
            for s in entry["sources"]:
                if s not in have["sources"]:
                    have["sources"].append(s)
            for k, v in entry["runs"].items():
                # Prefer direct native routes over Assimilis bridge routes when both exist.
                if k == "opencode" and str(have["runs"].get(k) or "").startswith("assimilis-"):
                    have["runs"][k] = v
                elif k == "openmausbot" and str(have["runs"].get(k) or "").startswith("openai-compat-assimilis/"):
                    have["runs"][k] = v
                else:
                    have["runs"].setdefault(k, v)
            return
        by_key[key] = entry
        models.append(entry)

    _LOCAL_LLM_PROVIDERS = frozenset({"ollama", "lmstudio", "llamacpp", "llama.cpp", "llama-cpp", "vllm", "local"})
    hermes_providers: set[str] = set()
    try:
        rows, hermes_providers = _assimilis_models()
        for r in rows:
            t = kind_of(r["model"], r["label"])
            pid_l = str(r["provider"] or "").lower()
            hermes_id = str(r["hermes"] or "")
            if pid_l == "antigravity":
                # Keep canonical @antigravity:<model> even when Antigravity is the active provider
                # (where config._apply_provider_prefix strips the @ prefix), so cross-agent callers
                # always route through the Antigravity CLI/OAuth runner cleanly.
                bare_ag = hermes_id.split(":", 1)[1] if hermes_id.startswith("@") and ":" in hermes_id else r["model"]
                hermes_id = f"@antigravity:{bare_ag}"
            assimilis_id = hermes_id or f"assimilis:{pid_l}:{r['model']}"
            runs: dict[str, str] = {
                "assimilis": assimilis_id,
                "openmausbot": f"openai-compat-assimilis/{assimilis_id}",
            }
            if t in ("text", "code"):
                runs["hermes"] = hermes_id
                oc = _hermes_to_opencode_provider(pid_l)
                if oc:
                    runs["opencode"] = f"{oc}/{r['model']}"
                else:
                    # Subscription/OAuth/ACP models (Antigravity, Codex, Copilot, Nous, local) run in OpenCode
                    # through Assimilis's OpenAI-compatible provider.
                    runs["opencode"] = f"assimilis-{t}/{assimilis_id}"
            elif t != "embedding":
                runs["opencode"] = f"assimilis-{t}/{assimilis_id}"
            src_tags = ["Assimilis", "Antigravity"] if pid_l == "antigravity" else ["Assimilis"]
            is_local = pid_l in _LOCAL_LLM_PROVIDERS or pid_l.startswith("custom:local")
            entry = {
                "key": f"assimilis:{pid_l}:{r['model']}",
                "label": r["label"],
                "type": t,
                "provider": r["providerLabel"],
                "provider_id": pid_l,
                "sources": src_tags,
                "runs": runs,
            }
            if is_local:
                entry["local"] = True
            add(("llm", pid_l, r["model"]), entry)
        sources["assimilis"] = {"ok": True, "count": len(rows)}
    except Exception as e:  # the engine is not importable here
        sources["assimilis"] = {"ok": False, "count": 0, "error": type(e).__name__}

    try:
        rows = _opencode_models()
        for r in rows:
            t = kind_of(r["model"], r["label"], r["hint"])
            pid = _opencode_to_hermes_provider(r["oc"])
            oc_ref = f"{r['oc']}/{r['model']}"
            assim_ref = f"opencode:{oc_ref}"
            runs = {
                "opencode": oc_ref,
                "assimilis": assim_ref,
                "openmausbot": f"openai-compat-assimilis/{assim_ref}",
            }
            if t in ("text", "code") and pid and pid in hermes_providers:
                runs["hermes"] = f"@{pid}:{r['model']}"
                runs["assimilis"] = f"@{pid}:{r['model']}"
                runs["openmausbot"] = f"openai-compat-assimilis/@{pid}:{r['model']}"
            add(("llm", pid or ("oc:" + r["oc"]), r["model"]),
                {"key": f"opencode:{r['oc']}:{r['model']}", "label": r["label"], "type": t,
                 "provider": r["ocLabel"], "sources": ["OpenCode"], "runs": runs})
        sources["opencode"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["opencode"] = {"ok": False, "count": 0, "error": str(e)[:200]}

    try:
        rows = _openmausbot_models()
        for r in rows:
            t = kind_of(r["model"], r["label"])
            omb_ref = f"{r['instance']}/{r['model']}"
            assim_ref = f"openmausbot:{omb_ref}"
            runs = {
                "openmausbot": omb_ref,
                "assimilis": assim_ref,
                "opencode": f"assimilis-{t}/{assim_ref}",
            }
            src_tags = ["OpenMausBot", "Antigravity"] if "antigravity" in r["instance"].lower() or "antigravity" in r["driver"].lower() else ["OpenMausBot"]
            add(("llm", "omb:" + r["instance"], r["model"]),
                {"key": f"openmausbot:{r['instance']}:{r['model']}", "label": r["label"], "type": t,
                 "provider": r["providerLabel"], "sources": src_tags, "runs": runs})
        sources["openmausbot"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["openmausbot"] = {"ok": False, "count": 0, "error": str(e)[:200]}

    try:
        ohf, ogai = _studio_models()
        for m in ohf:
            aid = "higgsfield:" + m["id"]
            add(("studio", m["id"]), {"key": aid, "label": m["label"], "type": m["type"],
                                      "provider": "Open Higgsfield", "sources": ["Higgsfield"],
                                      "runs": {"studio": m["id"], "assimilis": aid,
                                               "opencode": f"assimilis-{m['type']}/{aid}",
                                               "openmausbot": f"openai-compat-assimilis/{aid}"}, "here": m["here"]})
        for m in ogai:
            aid = m["id"]
            add(("studio", m["id"]), {"key": aid, "label": m["label"], "type": m["type"],
                                      "provider": m["provider"] or "Open Generative AI",
                                      "sources": ["Open Generative AI"],
                                      "runs": {"studio": m["id"], "assimilis": aid,
                                               "opencode": f"assimilis-{m['type']}/{aid}",
                                               "openmausbot": f"openai-compat-assimilis/{aid}"}})
        sources["higgsfield"] = {"ok": True, "count": len(ohf)}
        sources["ogai"] = {"ok": bool(ogai), "count": len(ogai)}
    except Exception as e:
        sources["higgsfield"] = {"ok": False, "count": 0, "error": type(e).__name__}

    try:
        from api import comfyui
        if comfyui.configured():                       # with no ComfyUI set, the list is exactly as it was
            up = comfyui.reachable()
            rows = comfyui.models()
            for m in rows:
                add(("studio", m["id"]), {"key": m["id"], "label": m["label"], "type": m["type"],
                                          "provider": "ComfyUI", "sources": ["ComfyUI"],
                                          "runs": {"studio": m["id"], "assimilis": m["id"],
                                                   "opencode": f"assimilis-{m['type']}/{m['id']}",
                                                   "openmausbot": f"openai-compat-assimilis/{m['id']}"},
                                          "here": up["ok"], "local": True, "needs_image": m["needs_image"]})
            sources["comfyui"] = {"ok": up["ok"], "count": len(rows), **({} if up["ok"] else {"error": up["why"][:200]})}
    except Exception as e:
        sources["comfyui"] = {"ok": False, "count": 0, "error": type(e).__name__}

    try:
        rows = _speech_models()
        for m in rows:                                 # with no speech engine, the list is exactly as it was
            add(("speech", m["id"]), {"key": m["id"], "label": m["label"], "type": "audio", "provider": m["provider"],
                                      "sources": [m["source"]],
                                      "runs": {"speech": m["id"], "assimilis": m["id"],
                                               "opencode": f"assimilis-audio/{m['id']}",
                                               "openmausbot": f"openai-compat-assimilis/{m['id']}"},
                                      "here": True, **({"local": True} if m["local"] else {})})
        if rows:
            sources["speech"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["speech"] = {"ok": False, "count": 0, "error": type(e).__name__}

    # One name per provider: "ALIBABA" and "BLACKFOREST_LABS" join "Alibaba" and "Black Forest Labs".
    names: dict[str, str] = {}
    for m in models:
        key = re.sub(r"[^a-z0-9]", "", m["provider"].lower())
        label = m["provider"]
        if key not in names or (names[key].isupper() or "_" in names[key]) and not (label.isupper() or "_" in label):
            names[key] = label
    for m in models:
        label = names[re.sub(r"[^a-z0-9]", "", m["provider"].lower())]
        m["provider"] = label.replace("_", " ").title() if label.isupper() or "_" in label else label

    order = {t["id"]: i for i, t in enumerate(TYPES)}
    models.sort(key=lambda m: (order.get(m["type"], 99), m["provider"].lower(), m["label"].lower()))
    oauth_pool_summary = {}
    try:
        from api import oauth_pool
        oauth_pool_summary = oauth_pool.list_pool()
    except Exception:
        oauth_pool_summary = {}
    return {"types": TYPES, "models": models, "sources": sources, "oauth_pool": oauth_pool_summary}


def invalidate() -> None:
    with _LOCK:
        _CACHE.update(at=0.0, data=None)


def catalog(force: bool = False) -> dict:
    with _LOCK:
        if not force and _CACHE["data"] is not None and time.time() - _CACHE["at"] < _TTL:
            return _CACHE["data"]
    data = build()
    with _LOCK:
        _CACHE.update(at=time.time(), data=data)
    return data
