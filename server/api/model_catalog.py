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


def _canonical_provider_id(raw: str, label: str = "") -> str:
    """Normalize heterogeneous agent/provider names into canonical Assimilis provider_ids."""
    s = str(raw or "").strip().lower()
    lbl = str(label or "").strip().lower()
    if "assimilis" in s or "assimilis" in lbl:
        return "assimilis"
    if s in ("antigravity", "agy", "google-antigravity") or "antigravity" in s or "antigravity" in lbl:
        return "antigravity"
    if s in ("openai-codex", "codex", "chatgpt", "chatgpt-oauth") or "codex" in s or "chatgpt" in lbl:
        return "openai-codex"
    if s in ("anthropic", "claude", "claude-code", "claude-oauth") or s.startswith("claude"):
        return "anthropic"
    if s in ("openrouter", "open-router"):
        return "openrouter"
    if s in ("openai", "openai-api"):
        return "openai"
    if s in ("gemini", "google", "google-gemini", "google-ai", "vertex"):
        return "gemini"
    if s in ("deepseek",):
        return "deepseek"
    if s in ("xai", "x-ai", "grok"):
        return "xai"
    if s in ("groq",):
        return "groq"
    if s in ("nous", "nous-portal"):
        return "nous"
    if s in ("ollama",):
        return "ollama"
    if s in ("lmstudio", "lm-studio"):
        return "lmstudio"
    if s.startswith("openai-compat-assimilis") or s.startswith("assimilis"):
        return "assimilis"
    return s


def _canonical_model_slug(provider_id: str, model_id: str) -> str:
    """Canonical dedup key for a model under a provider (prevents Assimilis/OpenCode/OpenMausBot duplicates)."""
    mid = str(model_id or "").strip().lower()
    if mid.startswith("@") and ":" in mid:
        mid = mid.split(":", 1)[1]
    pid = str(provider_id or "").strip().lower()
    if pid and pid not in ("openrouter", "nous", "opencode-zen", "opencode-go", "nvidia"):
        for pref in (f"{pid}/", "openai/" if pid == "openai-codex" else "", "google/" if pid == "gemini" else ""):
            if pref and mid.startswith(pref):
                mid = mid[len(pref):]
                break
    return mid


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
            if pid_l:
                # Always keep canonical @<provider>:<model> so cross-provider picks
                # (e.g. OpenRouter when config.yaml default provider is Antigravity)
                # never get hijacked by the default provider.
                bare_m = hermes_id.split(":", 1)[1] if hermes_id.startswith("@") and ":" in hermes_id else r["model"]
                hermes_id = f"@{pid_l}:{bare_m}"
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
            add(("llm", _canonical_provider_id(pid_l, r["providerLabel"]), _canonical_model_slug(pid_l, r["model"])), entry)
        sources["assimilis"] = {"ok": True, "count": len(rows)}
    except Exception as e:  # the engine is not importable here
        sources["assimilis"] = {"ok": False, "count": 0, "error": type(e).__name__}

    try:
        rows = _opencode_models()
        for r in rows:
            t = kind_of(r["model"], r["label"], r["hint"])
            pid = _opencode_to_hermes_provider(r["oc"]) or _canonical_provider_id(r["oc"], r["ocLabel"])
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
            add(("llm", pid or ("oc:" + r["oc"]), _canonical_model_slug(pid, r["model"])),
                {"key": f"opencode:{r['oc']}:{r['model']}", "label": r["label"], "type": t,
                 "provider": r["ocLabel"], "provider_id": pid or ("oc:" + r["oc"]),
                 "sources": ["OpenCode"], "runs": runs})
        sources["opencode"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["opencode"] = {"ok": False, "count": 0, "error": str(e)[:200]}

    try:
        rows = _openmausbot_models()
        for r in rows:
            t = kind_of(r["model"], r["label"])
            omb_ref = f"{r['instance']}/{r['model']}"
            assim_ref = f"openmausbot:{omb_ref}"
            raw_omb_prov = r.get("instance") or r.get("driver") or ""
            if str(raw_omb_prov).lower() in ("openai-compat", "openai-compatible"):
                raw_omb_prov = r.get("providerLabel") or raw_omb_prov
            canon_pid = _canonical_provider_id(raw_omb_prov, r.get("providerLabel") or "")
            if canon_pid == "assimilis":
                # Skip bridged loopback copies of Assimilis's own models to prevent duplicates
                continue
            runs = {
                "openmausbot": omb_ref,
                "assimilis": assim_ref,
                "opencode": f"assimilis-{t}/{assim_ref}",
            }
            if t in ("text", "code") and canon_pid and canon_pid in hermes_providers:
                bare_m = _canonical_model_slug(canon_pid, r["model"]) if canon_pid != "openrouter" else r["model"]
                runs["hermes"] = f"@{canon_pid}:{bare_m}"
                runs["assimilis"] = f"@{canon_pid}:{bare_m}"
            src_tags = ["OpenMausBot", "Antigravity"] if canon_pid == "antigravity" else ["OpenMausBot"]
            add(("llm", canon_pid or ("omb:" + r["instance"]), _canonical_model_slug(canon_pid, r["model"])),
                {"key": f"openmausbot:{r['instance']}:{r['model']}", "label": r["label"], "type": t,
                 "provider": r["providerLabel"], "provider_id": canon_pid or ("omb:" + r["instance"]),
                 "sources": src_tags, "runs": runs})
        sources["openmausbot"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["openmausbot"] = {"ok": False, "count": 0, "error": str(e)[:200]}

    try:
        ohf, ogai = _studio_models()
        env_keys_studio = _read_hermes_env_keys()
        muapi_ready = "MUAPI_API_KEY" in env_keys_studio
        for m in ohf:
            aid = "higgsfield:" + m["id"]
            lbl_key = re.sub(r"[^a-z0-9]+", "", str(m["label"]).lower()) or m["id"]
            add(("studio", m["type"], lbl_key), {"key": aid, "label": m["label"], "type": m["type"],
                                      "provider": "Open Higgsfield", "provider_id": "higgsfield",
                                      "sources": ["Higgsfield"],
                                      "runs": {"studio": m["id"], "assimilis": aid,
                                               "opencode": f"assimilis-{m['type']}/{aid}",
                                               "openmausbot": f"openai-compat-assimilis/{aid}"}, "here": m["here"]})
        for m in ogai:
            aid = m["id"]
            lbl_key = re.sub(r"[^a-z0-9]+", "", str(m["label"]).lower()) or m["id"]
            add(("studio", m["type"], lbl_key), {"key": aid, "label": m["label"], "type": m["type"],
                                      "provider": m["provider"] or "Open Generative AI",
                                      "provider_id": "ogai",
                                      "sources": ["Open Generative AI"],
                                      "runs": {"studio": m["id"], "assimilis": aid,
                                               "opencode": f"assimilis-{m['type']}/{aid}",
                                               "openmausbot": f"openai-compat-assimilis/{aid}"},
                                      "here": muapi_ready})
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
                add(("studio", m["type"], m["id"]), {"key": m["id"], "label": m["label"], "type": m["type"],
                                          "provider": "ComfyUI", "provider_id": "comfyui", "sources": ["ComfyUI"],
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
                                      "provider_id": "speech",
                                      "sources": [m["source"]],
                                      "runs": {"speech": m["id"], "assimilis": m["id"],
                                               "opencode": f"assimilis-audio/{m['id']}",
                                               "openmausbot": f"openai-compat-assimilis/{m['id']}"},
                                      "here": True, **({"local": True} if m["local"] else {})})
        if rows:
            sources["speech"] = {"ok": True, "count": len(rows)}
    except Exception as e:
        sources["speech"] = {"ok": False, "count": 0, "error": type(e).__name__}

    return _finalize_catalog(models, by_key, add, sources, hermes_providers)


_PROVIDER_SPECS: tuple[dict, ...] = (
    {"id": "anthropic", "label": "Anthropic", "auth_mode": "api_key", "env_vars": ("ANTHROPIC_API_KEY",), "hint": "Add ANTHROPIC_API_KEY in .env or Settings → Providers"},
    {"id": "openai", "label": "OpenAI", "auth_mode": "api_key", "env_vars": ("OPENAI_API_KEY",), "hint": "Add OPENAI_API_KEY in .env or Settings → Providers"},
    {"id": "openrouter", "label": "OpenRouter", "auth_mode": "api_key", "env_vars": ("OPENROUTER_API_KEY",), "hint": "Add OPENROUTER_API_KEY in .env or Settings → Providers"},
    {"id": "gemini", "label": "Google Gemini", "auth_mode": "api_key", "env_vars": ("GEMINI_API_KEY", "GOOGLE_API_KEY"), "hint": "Add GEMINI_API_KEY in .env or Settings → Providers"},
    {"id": "antigravity", "label": "Antigravity", "auth_mode": "oauth", "env_vars": (), "hint": "Sign in to Google Antigravity in Settings → Providers"},
    {"id": "openai-codex", "label": "OpenAI Codex", "auth_mode": "oauth", "env_vars": (), "hint": "Sign in with ChatGPT/Codex OAuth in Settings → Providers"},
    {"id": "nous", "label": "Nous Portal", "auth_mode": "oauth", "env_vars": ("NOUS_API_KEY",), "hint": "Connect Nous Portal in Settings → Providers"},
    {"id": "groq", "label": "Groq", "auth_mode": "api_key", "env_vars": ("GROQ_API_KEY",), "hint": "Add GROQ_API_KEY in .env or Settings → Providers"},
    {"id": "xai", "label": "xAI", "auth_mode": "api_key", "env_vars": ("XAI_API_KEY",), "hint": "Add XAI_API_KEY in .env or Settings → Providers"},
    {"id": "deepseek", "label": "DeepSeek", "auth_mode": "api_key", "env_vars": ("DEEPSEEK_API_KEY",), "hint": "Add DEEPSEEK_API_KEY in .env or Settings → Providers"},
    {"id": "ollama", "label": "Ollama (Local)", "auth_mode": "local", "env_vars": ("OLLAMA_HOST",), "hint": "Start Ollama locally (http://127.0.0.1:11434) to auto-connect"},
    {"id": "lmstudio", "label": "LM Studio (Local)", "auth_mode": "local", "env_vars": ("LMSTUDIO_HOST",), "hint": "Start LM Studio local server to auto-connect"},
)

_BASELINE_MODELS: tuple[dict, ...] = (
    {"provider_id": "anthropic", "provider": "Anthropic", "model": "claude-sonnet-4-6", "label": "Claude Sonnet 4.6", "type": "text"},
    {"provider_id": "openai", "provider": "OpenAI", "model": "gpt-4.1", "label": "GPT-4.1", "type": "text"},
    {"provider_id": "gemini", "provider": "Google Gemini", "model": "gemini-2.5-pro", "label": "Gemini 2.5 Pro", "type": "text"},
    {"provider_id": "openrouter", "provider": "OpenRouter", "model": "anthropic/claude-sonnet-4", "label": "Claude Sonnet 4 (OpenRouter)", "type": "text"},
    {"provider_id": "antigravity", "provider": "Antigravity", "model": "gemini-4-neon-high", "label": "Gemini 4 Neon (High)", "type": "text"},
    {"provider_id": "openai-codex", "provider": "OpenAI Codex", "model": "gpt-6-sol", "label": "GPT-6 Sol (Codex)", "type": "code"},
    {"provider_id": "openai-codex", "provider": "OpenAI Codex", "model": "gpt-5.6-sol", "label": "GPT-5.6 Sol (Codex)", "type": "code"},
    {"provider_id": "openai-codex", "provider": "OpenAI Codex", "model": "gpt-5.5", "label": "GPT-5.5 (Codex)", "type": "code"},
    {"provider_id": "anthropic", "provider": "Anthropic", "model": "claude-opus-4-6", "label": "Claude Opus 4.6 (Coding)", "type": "code"},
    {"provider_id": "openai", "provider": "OpenAI", "model": "text-embedding-3-large", "label": "Text Embedding 3 Large", "type": "embedding"},
    {"provider_id": "ollama", "provider": "Ollama (Local)", "model": "nomic-embed-text", "label": "Nomic Embed Text (Local)", "type": "embedding", "local": True},
    {"provider_id": "openai", "provider": "OpenAI", "model": "gpt-4o-mini-tts", "label": "GPT-4o Mini TTS", "type": "audio"},
)


def _read_hermes_env_keys() -> set[str]:
    """Return non-empty key names from os.environ and <HERMES_HOME>/.env without leaking values."""
    import os
    from pathlib import Path

    found = {k for k, v in os.environ.items() if isinstance(v, str) and v.strip()}
    try:
        from api.config import _get_active_hermes_home
        env_file = Path(_get_active_hermes_home()) / ".env"
        if env_file.is_file():
            for raw in env_file.read_text(encoding="utf-8", errors="replace").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and v:
                    found.add(k)
    except Exception:
        pass
    try:
        from api import key_vault
        for row in (key_vault.list_keys() or []):
            if isinstance(row, dict) and row.get("name"):
                found.add(str(row["name"]).strip().upper())
    except Exception:
        pass
    return found


def build_provider_readiness(hermes_providers: set[str] | None = None) -> dict[str, dict]:
    """Inspect every core provider and report ready vs needs_setup with a clear reason."""
    env_keys = _read_hermes_env_keys()
    active_set = {p.lower() for p in (hermes_providers or set())}

    ag_connected = False
    ag_email = ""
    try:
        from api import oauth
        ag_info = oauth.get_antigravity_account_info() or {}
        ag_connected = bool(ag_info.get("connected"))
        ag_email = str(ag_info.get("email") or "")
    except Exception:
        pass

    pool_ready: set[str] = set()
    try:
        from api import oauth_pool
        pool = oauth_pool.list_pool() or {}
        for acct in (pool.get("accounts") or []):
            if isinstance(acct, dict) and acct.get("status") not in ("expired", "revoked", "error"):
                p = str(acct.get("provider") or "").lower()
                if p:
                    pool_ready.add(p)
    except Exception:
        pass

    # Also check Hermes config/providers status if available
    configured_from_api: set[str] = set()
    try:
        from api.config import get_providers_status
        for row in (get_providers_status() or []):
            if isinstance(row, dict) and row.get("has_key") and row.get("id"):
                configured_from_api.add(str(row["id"]).lower())
    except Exception:
        pass

    readiness: dict[str, dict] = {}
    for spec in _PROVIDER_SPECS:
        pid = spec["id"]
        ready = False
        reason = spec["hint"]
        if pid in active_set or pid in configured_from_api:
            ready = True
            reason = "Configured"
        elif pid == "antigravity" and (ag_connected or "antigravity" in pool_ready):
            ready = True
            reason = f"Signed in as {ag_email}" if ag_email else "Connected via Antigravity OAuth"
        elif pid in pool_ready:
            ready = True
            reason = "Connected via OAuth"
        elif any(k in env_keys for k in spec["env_vars"]):
            ready = True
            reason = "API key configured"
        readiness[pid] = {
            "id": pid,
            "label": spec["label"],
            "ready": ready,
            "status": "ready" if ready else "needs_setup",
            "auth_mode": spec["auth_mode"],
            "reason": reason,
        }
    return readiness


def _ensure_catalog_readiness_and_baselines(
    models: list[dict],
    by_key: dict[tuple, dict],
    add_fn,
    readiness: dict[str, dict],
) -> None:
    """Annotate every model with ready/status and ensure all 6 type buckets remain discoverable."""
    # First annotate existing live models
    for m in models:
        pid = str(m.get("provider_id") or "").lower()
        if pid and pid in readiness:
            info = readiness[pid]
            m.setdefault("ready", bool(info["ready"]))
            m.setdefault("status", info["status"])
            if not info["ready"]:
                m.setdefault("reason", info["reason"])
        else:
            is_ready = bool(m.get("here", True))
            m.setdefault("ready", is_ready)
            m.setdefault("status", "ready" if is_ready else "needs_setup")

    # Ensure curated baseline text/code/embedding/audio models exist with accurate readiness
    # so fresh installs always get a structured, non-empty grouped catalog across all 6 types.
    live_codex_present = any(
        isinstance(k, tuple) and len(k) >= 2 and k[0] == "llm" and k[1] == "openai-codex"
        for k in by_key
    )
    for b in _BASELINE_MODELS:
        pid = b["provider_id"]
        if pid == "openai-codex" and live_codex_present:
            continue
        info = readiness.get(pid, {"ready": False, "status": "needs_setup", "reason": f"Configure {b['provider']} in Settings"})
        k = ("llm", pid, _canonical_model_slug(pid, b["model"]))
        if k in by_key:
            continue
        hermes_id = f"@{pid}:{b['model']}"
        entry = {
            "key": f"assimilis:{pid}:{b['model']}",
            "label": b["label"],
            "type": b["type"],
            "provider": b["provider"],
            "provider_id": pid,
            "sources": ["Assimilis", "Antigravity"] if pid == "antigravity" else ["Assimilis"],
            "runs": {
                "assimilis": hermes_id,
                "hermes": hermes_id,
                "openmausbot": f"openai-compat-assimilis/{hermes_id}",
            },
            "ready": bool(info["ready"]),
            "status": info["status"],
            "baseline": True,
        }
        if not info["ready"]:
            entry["reason"] = info["reason"]
        if b.get("local"):
            entry["local"] = True
        add_fn(k, entry)


def _finalize_catalog(models: list[dict], by_key: dict[tuple, dict], add_fn, sources: dict, hermes_providers: set[str]) -> dict:
    readiness = build_provider_readiness(hermes_providers)
    _ensure_catalog_readiness_and_baselines(models, by_key, add_fn, readiness)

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
    # Sort ready models before needs_setup within each type bucket
    models.sort(key=lambda m: (order.get(m["type"], 99), 0 if m.get("ready") else 1, m["provider"].lower(), m["label"].lower()))

    oauth_pool_summary = {}
    try:
        from api import oauth_pool
        oauth_pool_summary = oauth_pool.list_pool()
    except Exception:
        oauth_pool_summary = {}

    default_model = ""
    active_provider = ""
    try:
        from api.config import get_effective_default_model, get_config_snapshot
        cfg = get_config_snapshot() or {}
        default_model = get_effective_default_model(cfg) or ""
        mcfg = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
        active_provider = str(mcfg.get("provider") or "")
    except Exception:
        pass

    return {
        "types": TYPES,
        "models": models,
        "sources": sources,
        "providers": readiness,
        "default_model": default_model,
        "active_provider": active_provider,
        "oauth_pool": oauth_pool_summary,
    }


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
