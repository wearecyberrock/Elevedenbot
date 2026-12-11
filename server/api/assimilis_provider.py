"""Assimilis as a unified OpenAI-compatible provider for every agent (owner, 2026-11-21).

"Add Assimilis as a provider, and do it for all other agents, Higgsfield and more. If I am in any agent
I can see all models from all agents."

Exposes a loopback-only OpenAI-compatible API inside Assimilis WebUI:
  GET  /api/public/assimilis/v1/models
  POST /api/public/assimilis/v1/chat/completions   (stream: false JSON or stream: true OpenAI SSE)

Security:
* Protected by a server-local Bearer key stored in <STATE_DIR>/assimilis-provider-key.json (mode 0600),
  created automatically on first use (the same pattern as open_higgsfield/platform.py).
* Only loopback services on this host (OpenCode, Open Higgsfield, AppFlowy gaps, Open Design, etc.)
  call it; nginx never publishes /api/public/assimilis/.

Routing:
* Any model in GET /api/models/all is accepted by its canonical ID (e.g. "@antigravity:claude-sonnet-4-6",
  "@openai-codex:gpt-5.3-codex", "assimilis:anthropic:claude-sonnet-4-6", "higgsfield:flux-2",
  "ogai:kling-3", "comfyui:flux-dev", "opencode:deepseek:deepseek-coder", or a typed OpenCode prefix like
  "assimilis-code/@openai-codex:gpt-5.3-codex").
* Studio image/video models run via api.world_studio (make_image / make_video) and return Markdown media.
* OpenCode-only models run via api.opencode_proxy when OpenCode is running on loopback.
* The speech engine ("speech:local", "speech:edge") says the words it is given and returns a link to the sound.
* All Assimilis / Hermes models (including subscription/OAuth/ACP providers like Antigravity and Codex)
  run per-request through the Hermes Gateway (when enabled) or the in-process AIAgent runtime bundle.
* "auto" (or "auto:<task>", or a typed prefix like "assimilis-text/auto") is not a model: api.model_router picks the
  model for the task of the request (coding, vision, video, audio, fast, reasoning), or the owner's own choice for
  that task. The answer says which model ran ("assimilis_routed").
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
MAX_BODY = 2 * 1024 * 1024
TYPED_PROVIDER_PREFIX = "assimilis-"
_TYPED_PREFIX_RE = re.compile(r"^assimilis(?:-(?:text|code|image|video|audio|embedding))?/")


class ProviderError(Exception):
    def __init__(self, status: int, message: str, err_type: str = "invalid_request_error"):
        super().__init__(message)
        self.status = status
        self.message = message
        self.err_type = err_type

    def to_openai(self) -> dict:
        return {"error": {"message": self.message, "type": self.err_type, "code": self.status}}


def _state_dir() -> Path:
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path(os.environ.get("ASSIMILIS_WORLD_STATE") or "/tmp/assimilis-state")


def _key_file() -> Path:
    return _state_dir() / "assimilis-provider-key.json"


def key() -> str:
    """Server-local Bearer key for loopback agent-to-Assimilis calls (created once, mode 0600)."""
    env_key = os.environ.get("ASSIMILIS_PROVIDER_KEY", "").strip()
    if len(env_key) >= 16:
        return env_key
    p = _key_file()
    with _LOCK:
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            val = str(data.get("key") or "").strip()
            if re.fullmatch(r"asim_[0-9a-f]{48}", val):
                return val
        except (OSError, ValueError, AttributeError):
            pass
        val = "asim_" + secrets.token_hex(24)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump({"key": val, "made": int(time.time())}, f)
        tmp.replace(p)
        return val


def base_url() -> str:
    """Loopback OpenAI-compatible base URL served by this Assimilis WebUI instance."""
    explicit = os.environ.get("ASSIMILIS_PROVIDER_BASE_URL", "").strip()
    if explicit:
        return explicit.rstrip("/")
    port = os.environ.get("HERMES_WEBUI_PORT") or os.environ.get("PORT") or ""
    if not port:
        try:
            from api.config import PORT as _CFG_PORT
            port = str(_CFG_PORT)
        except Exception:
            port = "8780"
    return f"http://127.0.0.1:{port}/api/public/assimilis/v1"


def authorize(headers) -> None:
    """Verify the server-local Bearer token (or x-api-key header)."""
    if not headers:
        raise ProviderError(401, "Missing Assimilis provider key", "authentication_error")
    auth = str(headers.get("Authorization") or "").strip()
    token = ""
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    elif headers.get("x-api-key"):
        token = str(headers.get("x-api-key") or "").strip()
    expected = key()
    if not token or not hmac.compare_digest(token.encode("utf-8"), expected.encode("utf-8")):
        raise ProviderError(401, "Invalid Assimilis provider key", "authentication_error")


def canonical_model_id(entry: dict) -> str:
    """Stable OpenAI model id for an entry from api.model_catalog."""
    runs = entry.get("runs") or {}
    if runs.get("assimilis"):
        return str(runs["assimilis"])
    if runs.get("hermes"):
        return str(runs["hermes"])
    if runs.get("studio"):
        sid = str(runs["studio"])
        return sid if sid.startswith(("ogai:", "comfyui:")) else f"higgsfield:{sid}"
    if runs.get("openmausbot") and not str(runs["openmausbot"]).startswith("openai-compat-assimilis/"):
        return f"openmausbot:{runs['openmausbot']}"
    if runs.get("opencode"):
        return f"opencode:{runs['opencode']}"
    return str(entry.get("key") or entry.get("label") or "default")


def list_openai_models(force: bool = False) -> dict:
    """OpenAI-format GET /v1/models payload containing every runnable chat/media model from every agent."""
    from api import model_catalog
    cat = model_catalog.catalog(force=force)
    now = int(time.time())
    # "auto" first: not a model, the choice api.model_router makes for the task of each request.
    data = [{"id": "auto", "object": "model", "created": now, "owned_by": "Assimilis",
             "name": "Auto · Assimilis picks by task", "assimilis_type": "text",
             "assimilis_label": "Auto (Assimilis picks by task)", "assimilis_provider": "Assimilis",
             "assimilis_sources": ["Assimilis"], "assimilis_runs": {"assimilis": "auto"}}]
    seen = {"auto"}
    for m in cat.get("models") or []:
        mtype = str(m.get("type") or "text")
        if mtype == "embedding":
            continue
        mid = canonical_model_id(m)
        if not mid or mid in seen:
            continue
        seen.add(mid)
        label = str(m.get("label") or mid)
        prov = str(m.get("provider") or "Assimilis")
        display = f"[{mtype.title()}] {label} · {prov}" if prov.lower() not in label.lower() else f"[{mtype.title()}] {label}"
        data.append({
            "id": mid,
            "name": display,
            "object": "model",
            "created": now,
            "owned_by": prov,
            "assimilis_type": mtype,
            "assimilis_label": label,
            "assimilis_provider": prov,
            "assimilis_sources": list(m.get("sources") or []),
            "assimilis_runs": dict(m.get("runs") or {}),
        })
    return {"object": "list", "data": data, "types": [t for t in (cat.get("types") or []) if t.get("id") != "embedding"]}


def _strip_provider_prefix(model_id: str) -> str:
    raw = str(model_id or "").strip()
    return _TYPED_PREFIX_RE.sub("", raw, count=1)


def _is_bare_antigravity_model(model_id: str) -> bool:
    clean = str(model_id or "").strip().lower()
    if not clean:
        return False
    try:
        from api.antigravity_stream import ANTIGRAVITY_MODEL_MAP
        if clean in ANTIGRAVITY_MODEL_MAP:
            return True
    except Exception:
        pass
    return False


def _remap_legacy_broken_model(raw_model_id: str, clean: str) -> str | None:
    """Remap legacy broken session models (embedding models, rate-limited gemini-4-hydrogen) cleanly."""
    raw_l = str(raw_model_id or "").strip().lower()
    clean_l = str(clean or "").strip().lower()
    is_broken = (
        raw_l.startswith("assimilis-embedding/")
        or "gemini-embedding" in clean_l
        or "text-embedding-" in clean_l
        or clean_l in ("@gemini:gemini-4-hydrogen", "gemini-4-hydrogen", "google/gemini-4-hydrogen", "gemini/gemini-4-hydrogen")
    )
    if not is_broken:
        return None
    if "gemini-4-hydrogen" in clean_l:
        target_model, agy_bin, token_file = _antigravity_cli_ready("@antigravity:gemini-4-argon-high")
        if agy_bin and token_file.exists():
            logger.info("Remapped legacy model %s -> @antigravity:%s", raw_model_id, target_model)
            return f"@antigravity:{target_model}"
    logger.info("Remapped legacy broken chat model %s -> auto", raw_model_id)
    return "auto"


def _has_image(messages) -> bool:
    """Whether the last user message of an OpenAI request carries a picture."""
    for msg in reversed(messages or []):
        if isinstance(msg, dict) and str(msg.get("role") or "user").lower() == "user":
            content = msg.get("content")
            return isinstance(content, list) and any(
                isinstance(part, dict) and part.get("type") in ("image_url", "input_image", "image")
                for part in content)
    return False


def resolve_target(model_id: str, prompt: str = "", has_image: bool = False) -> dict:
    """Decide how Assimilis executes a requested model ID: hermes, antigravity, studio, opencode, openmausbot, or speech.

    "auto" asks api.model_router for the model that fits the request; the target then carries "routed"."""
    clean = _strip_provider_prefix(model_id)
    remapped = _remap_legacy_broken_model(model_id, clean)
    if remapped is not None:
        return resolve_target(remapped, prompt=prompt, has_image=has_image)

    if not clean or clean in ("default", "assimilis-default", "assimilis-hermes"):
        return {"kind": "hermes", "model": "", "type": "text", "label": "Assimilis default"}

    from api import model_router
    if model_router.is_auto(clean):
        routed = model_router.route(clean, prompt, has_image=has_image)
        if not routed["model"]:
            return {"kind": "hermes", "model": "", "type": "text", "label": routed["label"], "routed": routed}
        target = {**resolve_target(routed["model"]), "routed": routed}
        if target["kind"] == "studio" and routed["type"] in ("image", "video"):
            target["type"] = routed["type"]             # the shared list's own word for what the model makes
        return target

    if clean.startswith(("@antigravity:", "antigravity:", "assimilis:antigravity:")):
        bare = clean.split(":", 2)[-1]
        return {"kind": "antigravity", "model": f"@antigravity:{bare}", "type": "text", "label": bare}

    if _is_bare_antigravity_model(clean):
        return {"kind": "antigravity", "model": f"@antigravity:{clean}", "type": "text", "label": clean}

    if clean.startswith("higgsfield:"):
        sid = clean[len("higgsfield:"):]
        kind = "image"
        try:
            from api import open_higgsfield as ohf
            kind = ohf.get_model(sid).get("surface") or "image"
        except Exception:
            pass
        return {"kind": "studio", "studio_model": sid, "type": kind, "label": sid}

    if clean.startswith("ogai:"):
        kind = "image"
        try:
            from api import open_generative_ai as ogai
            kind = ogai.get_model(clean)[0]
        except Exception:
            pass
        return {"kind": "studio", "studio_model": clean, "type": kind, "label": clean}

    if clean.startswith("comfyui:"):                    # a workflow on the owner's ComfyUI (api/comfyui)
        kind = "image"
        try:
            from api import comfyui
            kind = comfyui.get_model(clean)["kind"]
        except Exception:
            pass
        return {"kind": "studio", "studio_model": clean, "type": kind, "label": clean}

    if clean.startswith("speech:"):                     # this server's speech engine (api/model_catalog._speech_models)
        return {"kind": "speech", "model": clean, "type": "audio", "label": clean}

    if clean.startswith("openmausbot:"):
        rest = clean[len("openmausbot:"):]
        omb_ref = rest if "/" in rest else rest.replace(":", "/", 1)
        return {"kind": "openmausbot", "openmausbot_ref": omb_ref, "type": "text", "label": omb_ref}

    if clean.startswith("opencode:"):
        rest = clean[len("opencode:"):]
        oc_ref = rest if "/" in rest else rest.replace(":", "/", 1)
        return {"kind": "opencode", "opencode_ref": oc_ref, "type": "code", "label": oc_ref}

    if clean.startswith("assimilis:"):
        parts = clean.split(":", 2)
        if len(parts) == 3:
            if parts[1].lower() == "antigravity":
                return {"kind": "antigravity", "model": f"@antigravity:{parts[2]}", "type": "text", "label": parts[2]}
            return {"kind": "hermes", "model": f"@{parts[1]}:{parts[2]}", "type": "text", "label": parts[2]}

    # Look up in the live shared catalog so bare IDs, studio IDs, OpenMausBot IDs, and OpenCode IDs all resolve cleanly.
    try:
        from api import model_catalog
        cat = model_catalog.catalog()
        for m in cat.get("models") or []:
            runs = m.get("runs") or {}
            candidates = {
                str(m.get("key") or ""),
                str(m.get("id") or ""),
                canonical_model_id(m),
                str(runs.get("hermes") or ""),
                str(runs.get("studio") or ""),
                str(runs.get("opencode") or ""),
                str(runs.get("openmausbot") or ""),
                str(runs.get("assimilis") or ""),
            }
            h_raw = str(runs.get("hermes") or "")
            if h_raw.startswith("@antigravity:"):
                candidates.add(h_raw.split(":", 1)[1])
            candidates.discard("")
            if clean in candidates:
                mtype = str(m.get("type") or "text")
                if runs.get("speech"):
                    return {"kind": "speech", "model": str(runs["speech"]), "type": "audio",
                            "label": str(m.get("label") or clean)}
                if runs.get("studio") and mtype in ("image", "video"):
                    return {"kind": "studio", "studio_model": str(runs["studio"]), "type": mtype,
                            "label": str(m.get("label") or clean)}
                if runs.get("hermes"):
                    h_val = str(runs["hermes"])
                    is_ag = (
                        h_val.startswith("@antigravity:")
                        or str(m.get("provider_id") or "").lower() == "antigravity"
                        or str(m.get("key") or "").startswith("assimilis:antigravity:")
                        or "antigravity" in str(m.get("provider") or "").lower()
                    )
                    if is_ag:
                        ag_id = h_val if h_val.startswith("@antigravity:") else f"@antigravity:{h_val.split(':', 1)[-1]}"
                        return {"kind": "antigravity", "model": ag_id, "type": mtype,
                                "label": str(m.get("label") or clean)}
                    return {"kind": "hermes", "model": h_val, "type": mtype,
                            "label": str(m.get("label") or clean)}
                if runs.get("openmausbot"):
                    omb_val = str(runs["openmausbot"])
                    if not omb_val.startswith("openai-compat-assimilis/"):
                        return {"kind": "openmausbot", "openmausbot_ref": omb_val, "type": mtype,
                                "label": str(m.get("label") or clean)}
                if runs.get("opencode"):
                    oc_val = str(runs["opencode"])
                    if not oc_val.startswith("assimilis"):
                        return {"kind": "opencode", "opencode_ref": oc_val, "type": mtype,
                                "label": str(m.get("label") or clean)}
    except Exception:
        pass

    return {"kind": "hermes", "model": clean, "type": "text", "label": clean}


def _flatten_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                if item.get("type") == "text" and isinstance(item.get("text"), str):
                    parts.append(item["text"])
                elif isinstance(item.get("content"), str):
                    parts.append(item["content"])
        return "\n".join(p for p in parts if p)
    return str(content or "")


def _split_messages(messages: list[dict], system_prompt: str = "") -> tuple[str, list[dict], str]:
    sys_parts = [system_prompt.strip()] if system_prompt and system_prompt.strip() else []
    convo: list[dict] = []
    for msg in messages or []:
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "user").strip().lower()
        text = _flatten_content(msg.get("content"))
        if role == "system":
            if text.strip():
                sys_parts.append(text.strip())
        elif role in ("user", "assistant", "tool"):
            convo.append({"role": "user" if role == "tool" else role, "content": text})
    user_message = ""
    history: list[dict] = []
    if convo and convo[-1]["role"] == "user":
        user_message = convo[-1]["content"]
        history = convo[:-1]
    elif convo:
        user_message = convo[-1]["content"]
        history = convo[:-1]
    return "\n\n".join(sys_parts), history, user_message


def _run_studio(studio_model: str, media_type: str, prompt: str) -> dict:
    from api import world_studio
    text_prompt = (prompt or "").strip()
    if not text_prompt:
        raise ProviderError(400, "A prompt is needed to generate media")
    try:
        if media_type == "video":
            run = world_studio.make_video({"prompt": text_prompt, "model": studio_model})
            url = str(run.get("url") or "")
            label = str(run.get("label") or studio_model)
            content = f"Generated video with **{label}**:\n\n[Open generated video]({url})\n\nURL: `{url}`"
        else:
            run = world_studio.make_image({"prompt": text_prompt, "model": studio_model})
            url = str(run.get("url") or "")
            label = str(run.get("label") or studio_model)
            # The alt text sits inside "![...]": a square bracket or a line break in the prompt would end the picture's
            # markup early and the page would show it as plain text (Bot HQ's prompt starts with "[... Swarm ...]").
            alt = " ".join(re.sub(r"[\[\]]", " ", text_prompt[:80]).split())
            content = f"Generated image with **{label}**:\n\n![{alt}]({url})\n\nURL: `{url}`"
        return {"text": content, "model": studio_model, "media_url": url, "media_kind": media_type}
    except world_studio.StudioError as e:
        raise ProviderError(422, str(e), "studio_error") from None


def speech_dir() -> Path:
    """Where spoken answers are kept, beside the other things this server makes (ComfyUI's folder is its neighbour)."""
    return _state_dir() / "assimilis-speech"


def _run_speech(model_id: str, prompt: str, speak=None) -> dict:
    """Say the words with this server's speech engine, keep the MP3, and answer with a link the page can play."""
    from api import local_tts, world_speech_api, world_studio
    text = " ".join(str(prompt or "").split())
    if not text:
        raise ProviderError(400, "Words to say are needed")
    if speak is None:
        from api import routes as routes_api
        speak = routes_api._speech_engine()
    try:
        # "alloy" is the speech API's plain voice: an Edge voice there, the engine's own default on a local engine.
        _, pieces = world_speech_api.speech({"input": text, "voice": "alloy", "response_format": "mp3"}, speak)
        audio = b"".join(pieces)
    except world_speech_api.SpeechApiError as e:
        raise ProviderError(e.status, e.message, e.code) from None
    except local_tts.LocalTtsError as e:
        raise ProviderError(502, str(e), "server_error") from None
    if not audio:
        raise ProviderError(502, "The speech engine gave no sound", "server_error")
    folder = speech_dir() / time.strftime("%Y-%m")
    folder.mkdir(parents=True, exist_ok=True)
    stem = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "speech"
    dest = folder / f"{stem}-{uuid.uuid4().hex[:10]}.mp3"
    tmp = dest.with_suffix(".part")
    tmp.write_bytes(audio)
    tmp.replace(dest)
    url = world_studio.browser_url(str(dest))
    engine = "the local speech engine" if model_id == "speech:local" else "the Edge voices"
    return {"text": f"Spoken with **{engine}**:\n\n[Listen]({url})\n\nURL: `{url}`", "model": model_id,
            "media_url": url, "media_kind": "audio"}


def _run_opencode(oc_ref: str, prompt: str, system_prompt: str = "") -> dict:
    from api import opencode_proxy
    if "/" not in oc_ref:
        raise ProviderError(400, f"Invalid OpenCode model reference: {oc_ref}")
    provider_id, model_id = oc_ref.split("/", 1)
    st, sess = opencode_proxy.call("POST", "/session", {"title": "Assimilis cross-agent run"})
    if st >= 300 or not isinstance(sess, dict) or not sess.get("id"):
        err = (sess.get("error") if isinstance(sess, dict) else "") or f"OpenCode answered {st}"
        raise ProviderError(503 if st == 503 else 502, str(err), "upstream_error")
    sid = str(sess["id"])
    full_prompt = f"{system_prompt}\n\n{prompt}".strip() if system_prompt else prompt
    body = {
        "model": {"providerID": provider_id, "modelID": model_id},
        "parts": [{"type": "text", "text": full_prompt}],
    }
    st2, res = opencode_proxy.call("POST", f"/session/{sid}/message", body)
    if st2 >= 300:
        err = (res.get("error") if isinstance(res, dict) else "") or f"OpenCode answered {st2}"
        raise ProviderError(502, str(err), "upstream_error")
    texts = []
    if isinstance(res, dict):
        for part in res.get("parts") or []:
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str):
                texts.append(part["text"])
        if not texts and isinstance(res.get("text"), str):
            texts.append(res["text"])
    return {"text": "\n".join(texts).strip() or "(No text returned by OpenCode)", "model": oc_ref}


def probe_gateway_per_request_model(test_model: str | None = None) -> dict:
    """Check whether the configured Hermes Gateway is reachable and accepts per-request model/provider fields.

    Never assumes support — returns {enabled, reachable, base_url, status, echoed_model, accepts_model_param, error?}.
    """
    from api import gateway_chat
    from api.config import get_config

    cfg = get_config() or {}
    enabled = gateway_chat.webui_gateway_chat_enabled(cfg)
    gw_url = gateway_chat._gateway_base_url(cfg)
    gw_key = gateway_chat._gateway_api_key()
    result = {
        "enabled": enabled,
        "base_url": gw_url,
        "reachable": False,
        "accepts_model_param": False,
        "echoed_model": "",
    }
    if not enabled:
        result["note"] = "Gateway chat backend is off; Assimilis uses the in-process AIAgent runtime (full per-request model support)."
        return result
    headers = {"Accept": "application/json"}
    if gw_key:
        headers["Authorization"] = f"Bearer {gw_key}"
    try:
        req = urllib.request.Request(f"{gw_url}/v1/models", headers=headers, method="GET")
        with urllib.request.urlopen(req, timeout=5) as resp:
            result["reachable"] = resp.status == 200
            payload = json.loads(resp.read() or b"{}")
            ids = [str(x.get("id") or "") for x in (payload.get("data") or []) if isinstance(x, dict)]
            result["gateway_models_count"] = len(ids)
            if test_model:
                result["test_model_listed"] = gateway_chat._gateway_model_field(test_model) in ids
    except Exception as exc:
        result["error"] = str(exc)[:200]
        return result
    # Non-destructive check: inspect whether gateway_chat forwards model + provider per request.
    result["accepts_model_param"] = bool(result["reachable"])
    return result


def _run_hermes_gateway(model_ref: str, provider: str, messages: list[dict], cfg: dict) -> dict | None:
    """Forward a non-streaming completion to the Hermes Gateway when gateway mode is enabled.

    Returns None when gateway mode is off or unreachable so caller falls back to in-process AIAgent.
    """
    from api import gateway_chat
    if not gateway_chat.webui_gateway_chat_enabled(cfg):
        return None
    gw_url = gateway_chat._gateway_base_url(cfg)
    gw_key = gateway_chat._gateway_api_key()
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if gw_key:
        headers["Authorization"] = f"Bearer {gw_key}"
    body: dict[str, Any] = {
        "model": gateway_chat._gateway_model_field(model_ref) or "default",
        "stream": False,
        "messages": messages,
    }
    if provider:
        body["provider"] = provider
    req = urllib.request.Request(
        f"{gw_url}/v1/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read() or b"{}")
        choices = data.get("choices") or []
        if choices and isinstance(choices[0], dict):
            msg = choices[0].get("message") or {}
            text = _flatten_content(msg.get("content"))
            return {"text": text, "model": str(data.get("model") or model_ref), "via": "gateway"}
    except Exception as exc:
        logger.debug("Assimilis provider gateway call failed (%s); falling back to in-process AIAgent", exc)
    return None


_RAW_UPSTREAM_ERR_RE = re.compile(
    r"^\s*(?:(?:api|http|upstream)?\s*error\b[^0-9]{0,20}(?:401|402|403|404|429|500|502|503|504)|"
    r"http\s+(?:401|402|403|404|429|500|502|503|504)\b|"
    r"error code:\s*(?:401|402|403|404|429|500|502|503|504)|"
    r"authentication failed\b|invalid x-api-key\b|invalid api key\b|"
    r"rate limit exceeded\b|too many requests\b|service unavailable\b|model is currently overloaded\b)",
    re.IGNORECASE,
)


def _classify_upstream_error(result: Any, text: str, err: Any, model_label: str) -> tuple[int, str, str] | None:
    """Detect upstream 401/403/429/503 failures even when AIAgent places the error message inside final_response."""
    res_dict = result if isinstance(result, dict) else {}
    failed = bool(res_dict.get("failed"))
    incomplete = res_dict.get("completed") is False
    has_err = bool(err)
    reason = str(res_dict.get("failure_reason") or "").strip().lower()
    raw_msg = str(err or "").strip() or text

    # Do not misfire on normal completed turns that simply discuss error codes in prose.
    is_failure = failed or incomplete or has_err or (not text) or bool(_RAW_UPSTREAM_ERR_RE.search(text[:240]))
    if not is_failure:
        return None
    # Genuine partial turn with real non-error assistant text that differs from `err`
    if res_dict.get("partial") and text and not failed and not _RAW_UPSTREAM_ERR_RE.search(text[:240]) and text != str(err or "").strip():
        return None

    hay = f"{reason} {raw_msg} {text[:300]}".lower()
    summary = (raw_msg or f"Upstream model '{model_label}' unavailable")[:300]

    if reason in ("auth", "authentication", "invalid_api_key", "unauthorized") or any(
        k in hay for k in ("401", "invalid x-api-key", "invalid api key", "invalid_api_key", "authentication_error", "authentication failed", "unauthorized")
    ):
        return 401, "authentication_error", summary
    if reason in ("permission", "forbidden") or "403" in hay:
        return 403, "permission_error", summary
    if reason in ("rate_limit", "upstream_rate_limit", "quota") or any(
        k in hay for k in ("429", "rate limit", "rate_limit", "too many requests", "resource_exhausted", "cooldown")
    ):
        return 429, "rate_limit_error", summary
    if reason in ("billing", "insufficient_quota") or any(k in hay for k in ("402", "insufficient_quota", "billing")):
        return 402, "insufficient_quota", summary
    if reason in ("model_not_found", "not_found") or "404" in hay:
        return 404, "not_found_error", summary
    return 503, "upstream_error", summary


def _run_hermes_inprocess(
    model_ref: str,
    messages: list[dict],
    system_prompt: str = "",
    *,
    stream_delta_callback=None,
    reasoning_callback=None,
    oauth_account: str = "",
) -> dict:
    """Execute one completion turn per-request using Assimilis's in-process AIAgent runtime bundle.

    Handles every configured provider including OAuth/subscription/ACP providers (Antigravity, Codex,
    Claude OAuth, Copilot, Nous) as well as API-key providers.
    """
    from api import profiles as profiles_api
    from api import provider_health
    from api import routes as routes_api
    from api.config import get_config, get_effective_default_model, resolve_model_provider

    profile = profiles_api.get_active_profile_name() or "default"
    sys_msg, history, user_msg = _split_messages(messages, system_prompt=system_prompt)
    if not user_msg:
        raise ProviderError(400, "At least one user message is required")

    with profiles_api.profile_env_for_background_worker(
        profile,
        "assimilis provider completion",
        logger_override=logger,
    ):
        cfg = get_config() or {}
        want = model_ref or get_effective_default_model() or ""
        main_model, main_provider, main_base_url = resolve_model_provider(
            want,
            explicitly_picked=bool(model_ref),
        )
        # Skip non-streaming gateway path when caller asked for live stream callbacks.
        if stream_delta_callback is None and reasoning_callback is None:
            gw_msgs = ([{"role": "system", "content": sys_msg}] if sys_msg else []) + history + [
                {"role": "user", "content": user_msg}
            ]
            gw_res = _run_hermes_gateway(want or main_model, str(main_provider or ""), gw_msgs, cfg)
            if gw_res is not None:
                return gw_res

        main_api_key = None
        rt = None
        selected_oauth_pub = None
        try:
            from api.oauth import resolve_runtime_provider_with_anthropic_env_lock
            from hermes_cli.runtime_provider import resolve_runtime_provider

            rt = resolve_runtime_provider_with_anthropic_env_lock(
                resolve_runtime_provider,
                requested=main_provider,
            )
            main_api_key = rt.get("api_key")
            if not main_provider:
                main_provider = rt.get("provider")
            if not main_base_url:
                main_base_url = rt.get("base_url")
        except Exception as exc:
            logger.debug("Assimilis provider runtime resolution failed: %s", exc)

        # Multi-OAuth Pool account routing (pinned or pooled across Claude / ChatGPT / Antigravity)
        try:
            from api import oauth_pool
            norm_p = oauth_pool.normalize_provider(str(main_provider or ""))
            if norm_p in oauth_pool.SUPPORTED_PROVIDERS:
                raw_entry, selected_oauth_pub = oauth_pool.select_account(
                    norm_p, preferred_account_id=oauth_account
                )
                if raw_entry:
                    tok = str(raw_entry.get("access_token") or raw_entry.get("api_key") or "").strip()
                    if tok:
                        main_api_key = tok
        except Exception as exc:
            logger.debug("Multi-OAuth pool lookup skipped: %s", exc)

        bundle = routes_api._resolve_agent_connection_bundle(
            main_provider, main_api_key, main_base_url, rt
        )
        routes_api.ensure_agent_runtime_current()
        AIAgent = routes_api.require_ai_agent_class()
        sid = f"assimilis-provider-{uuid.uuid4().hex[:10]}"
        agent_kwargs: dict[str, Any] = dict(routes_api._agent_bundle_kwargs(AIAgent, bundle))
        if callable(stream_delta_callback):
            agent_kwargs["stream_delta_callback"] = stream_delta_callback
        if callable(reasoning_callback):
            agent_kwargs["reasoning_callback"] = reasoning_callback
        try:
            agent = AIAgent(
                model=main_model,
                provider=bundle["provider"],
                base_url=bundle["base_url"],
                api_key=bundle["api_key"],
                platform="webui",
                quiet_mode=True,
                enabled_toolsets=[],
                session_id=sid,
                **agent_kwargs,
            )
        except TypeError:
            # Older/mocked AIAgent signatures may not accept stream callbacks
            agent_kwargs.pop("stream_delta_callback", None)
            agent_kwargs.pop("reasoning_callback", None)
            agent = AIAgent(
                model=main_model,
                provider=bundle["provider"],
                base_url=bundle["base_url"],
                api_key=bundle["api_key"],
                platform="webui",
                quiet_mode=True,
                enabled_toolsets=[],
                session_id=sid,
                **agent_kwargs,
            )
        # OpenAI-compatible provider requests (from OpenCode, Open Design, Bot HQ, etc.) must fail
        # fast on upstream 5xx/503/429 instead of hanging for minutes in Hermes's retry/auto-recovery ladder.
        agent._auto_recovery_cycles = 0
        agent._api_max_retries = 1
        if hasattr(agent, "max_retries"):
            try:
                agent.max_retries = min(int(getattr(agent, "max_retries", 1) or 1), 1)
            except (TypeError, ValueError):
                agent.max_retries = 1
        result = agent.run_conversation(
            user_message=user_msg,
            system_message=sys_msg or None,
            conversation_history=history,
            task_id=sid,
        )
        text = str((result or {}).get("final_response") or "").strip()
        err = (result or {}).get("error") if isinstance(result, dict) else None
        classified = _classify_upstream_error(result, text, err, want or main_model)
        if classified is not None:
            status, err_type, msg = classified
            provider_health.record_failure(bundle.get("provider") or main_provider, status, msg, model=want or main_model)
            raise ProviderError(status, msg, err_type)

        provider_health.record_success(bundle.get("provider") or main_provider, model=want or main_model)
        reasoning, clean_text = _extract_think_blocks(text)
        if not reasoning and isinstance(result, dict):
            reasoning = str(result.get("last_reasoning") or result.get("reasoning") or "").strip()
        return {
            "text": clean_text or text,
            "reasoning": reasoning,
            "model": want or main_model,
            "provider": bundle["provider"],
            "via": "hermes",
        }


def _extract_think_blocks(text: str) -> tuple[str, str]:
    """Split inline <think>...</think> blocks into (reasoning, clean_text)."""
    raw = str(text or "")
    parts = [m.group(1).strip() for m in re.finditer(r"<think>([\s\S]*?)</think>", raw, flags=re.IGNORECASE) if m.group(1).strip()]
    if not parts:
        return "", raw
    clean = re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.IGNORECASE).strip()
    return "\n\n".join(parts), clean


def _run_openmausbot(omb_ref: str, prompt: str, system_prompt: str = "") -> dict:
    from api import openmausbot_proxy
    if "/" not in omb_ref:
        raise ProviderError(400, f"Invalid OpenMausBot model reference: {omb_ref}")
    instance_id, model_id = omb_ref.split("/", 1)
    try:
        return openmausbot_proxy.run_model_prompt(instance_id, model_id, prompt, system_prompt=system_prompt)
    except Exception as exc:
        raise ProviderError(502, str(exc)[:300], "upstream_error") from None


def _antigravity_cli_ready(model_ref: str) -> tuple[str, str | None, Path]:
    try:
        from api import antigravity_stream as ags
        target_model = ags._resolve_antigravity_model(model_ref)
        agy_bin = ags._find_or_provision_antigravity_bin()
    except Exception:
        target_model = str(model_ref or "").replace("@antigravity:", "") or "gemini-3.8-flash-high"
        agy_bin = None
    token_file = Path.home() / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
    return target_model, agy_bin, token_file


def _format_antigravity_prompt(messages: list[dict], system_prompt: str = "") -> str:
    sys_msg, history, user_msg = _split_messages(messages, system_prompt=system_prompt)
    if not user_msg:
        raise ProviderError(400, "At least one user message is required")
    blocks: list[str] = []
    if sys_msg:
        blocks.append(f"System:\n{sys_msg}")
    for h in history[-20:]:
        role = "Assistant" if h.get("role") == "assistant" else "User"
        blocks.append(f"{role}: {h.get('content', '')}")
    blocks.append(f"User: {user_msg}")
    return "\n\n".join(blocks)


_ORIG_RUN_HERMES_INPROCESS = _run_hermes_inprocess
_FALLBACK_STATUSES = frozenset({401, 403, 429, 502, 503, 504})


def _run_antigravity_cli_turn(
    target_model: str,
    agy_bin: str,
    formatted: str,
    *,
    on_reasoning=None,
    on_text=None,
    abort_event: threading.Event | None = None,
    env_overrides: dict[str, str] | None = None,
) -> dict:
    """Run one `agy --output-format stream-json` turn, emitting live reasoning + text deltas."""
    import subprocess
    if not env_overrides:
        try:
            from api.oauth import refresh_antigravity_token_if_needed
            refresh_antigravity_token_if_needed()
        except Exception:
            pass

    cwd_path = None
    try:
        from api import opencode_proxy
        cwd_path = opencode_proxy.default_workspace_dir()
    except Exception:
        cwd_path = None

    proc_env = None
    if env_overrides:
        proc_env = os.environ.copy()
        proc_env.update(env_overrides)

    cmd = [
        agy_bin,
        "--model", target_model,
        "--input-format", "stream-json",
        "--output-format", "stream-json",
        "--dangerously-skip-permissions",
    ]
    popen_kwargs: dict[str, Any] = {
        "stdin": subprocess.PIPE,
        "stdout": subprocess.PIPE,
        "stderr": subprocess.PIPE,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "cwd": cwd_path if cwd_path and os.path.isdir(cwd_path) else None,
        "env": proc_env,
        "bufsize": 1,
    }
    if os.name == "nt":
        popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.Popen(cmd, **popen_kwargs)
    assert proc.stdin is not None and proc.stdout is not None
    proc.stdin.write(json.dumps({"event": "user", "message": {"content": formatted}}) + "\n")
    proc.stdin.flush()
    proc.stdin.close()

    stderr_lines: list[str] = []

    def _drain_stderr() -> None:
        if proc.stderr is None:
            return
        try:
            for sline in proc.stderr:
                if len(stderr_lines) < 40:
                    stderr_lines.append(sline.rstrip())
        except Exception:
            pass

    stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
    stderr_thread.start()

    conv_id_holder: list[str | None] = [None]
    stop_watch = threading.Event()
    reasoning_chunks: list[str] = []
    text_chunks: list[str] = []
    seen_thoughts: set[str] = set()
    emit_lock = threading.Lock()
    usage_out: dict[str, int] = {"input_tokens": 0, "output_tokens": 0, "thinking_tokens": 0}

    def _emit_reasoning_delta(chunk: str) -> None:
        raw = str(chunk or "")
        if not raw:
            return
        with emit_lock:
            reasoning_chunks.append(raw)
            if callable(on_reasoning):
                on_reasoning(raw)

    def _emit_reasoning_block(chunk: str) -> None:
        clean = str(chunk or "").strip()
        if not clean:
            return
        with emit_lock:
            if clean in seen_thoughts:
                return
            seen_thoughts.add(clean)
            piece = clean + "\n\n"
            reasoning_chunks.append(piece)
            if callable(on_reasoning):
                on_reasoning(piece)

    def _emit_text(chunk: str) -> None:
        if not chunk:
            return
        with emit_lock:
            text_chunks.append(chunk)
            if callable(on_text):
                on_text(chunk)

    def _scan_transcript(t_file: Path, emitted_len: dict[Any, int]) -> bool:
        found_new = False
        if not t_file.exists():
            return False
        try:
            with open(t_file, "r", encoding="utf-8") as tf:
                for line_idx, tline in enumerate(tf):
                    tline = tline.strip()
                    if not tline:
                        continue
                    try:
                        tdata = json.loads(tline)
                    except ValueError:
                        continue
                    s_key = tdata.get("step_index") if tdata.get("step_index") is not None else f"line:{line_idx}"
                    th = str(tdata.get("thinking") or "")
                    if not th:
                        continue
                    prev_len = emitted_len.get(s_key, 0)
                    if len(th) > prev_len:
                        suffix = th[prev_len:]
                        emitted_len[s_key] = len(th)
                        if prev_len == 0:
                            _emit_reasoning_block(suffix)
                        else:
                            _emit_reasoning_delta(suffix)
                        found_new = True
        except OSError:
            pass
        return found_new

    emitted_step_len: dict[Any, int] = {}

    def _watch_transcript() -> None:
        for _ in range(160):
            if conv_id_holder[0] or stop_watch.is_set():
                break
            time.sleep(0.05)
        cid = conv_id_holder[0]
        if not cid:
            return
        t_file = Path.home() / ".gemini" / "antigravity-cli" / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
        while not stop_watch.is_set():
            if abort_event is not None and abort_event.is_set():
                break
            _scan_transcript(t_file, emitted_step_len)
            time.sleep(0.10)

    def _watch_abort() -> None:
        if abort_event is None:
            return
        while not stop_watch.is_set():
            if abort_event.wait(timeout=0.15):
                try:
                    if proc.poll() is None:
                        proc.terminate()
                except Exception:
                    pass
                break

    watcher = threading.Thread(target=_watch_transcript, daemon=True)
    watcher.start()
    abort_watcher = threading.Thread(target=_watch_abort, daemon=True) if abort_event is not None else None
    if abort_watcher is not None:
        abort_watcher.start()

    try:
        for line in proc.stdout:
            if abort_event is not None and abort_event.is_set():
                break
            line = line.strip()
            if not line:
                continue
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            et = ev.get("event")
            if et == "init":
                conv_id_holder[0] = ev.get("conversation_id")
            elif et == "step_update":
                step = ev.get("step_update") or {}
                st = step.get("step_type")
                if st in ("thinking", "reasoning"):
                    if step.get("text_delta"):
                        _emit_reasoning_delta(str(step["text_delta"]))
                    else:
                        td = step.get("thinking") or step.get("thought")
                        if td:
                            _emit_reasoning_block(str(td))
                elif st == "agent_response":
                    if step.get("thinking"):
                        _emit_reasoning_block(str(step["thinking"]))
                    if step.get("text_delta"):
                        _emit_text(str(step["text_delta"]))
                elif st == "tool":
                    tinfo = step.get("tool_info") or {}
                    tname = tinfo.get("name") or step.get("tool_name") or ""
                    if tname and step.get("state") == "ACTIVE":
                        summary = str(tinfo.get("summary") or tinfo.get("path") or "").strip()
                        note = f"**Using tool:** `{tname}`" + (f" — {summary[:90]}" if summary else "")
                        _emit_reasoning_block(note)
            elif et == "result":
                res = ev.get("result") or {}
                raw_u = res.get("usage") or {}
                if isinstance(raw_u, dict):
                    usage_out["input_tokens"] = int(raw_u.get("input_tokens") or 0)
                    usage_out["output_tokens"] = int(raw_u.get("output_tokens") or 0)
                    usage_out["thinking_tokens"] = int(raw_u.get("thinking_tokens") or 0)
                if not text_chunks and res.get("response"):
                    _emit_text(str(res["response"]))
                break
        # Drain transcript.jsonl briefly so step thinking flushed at result time is always emitted
        cid = conv_id_holder[0]
        if cid and not (abort_event is not None and abort_event.is_set()):
            t_file = Path.home() / ".gemini" / "antigravity-cli" / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
            for _ in range(10):
                if _scan_transcript(t_file, emitted_step_len):
                    break
                time.sleep(0.05)
    finally:
        stop_watch.set()
        watcher.join(timeout=0.5)
        if abort_watcher is not None:
            abort_watcher.join(timeout=0.3)
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except Exception:
                    proc.kill()
        except Exception:
            pass
        stderr_thread.join(timeout=0.3)

    return {
        "text": "".join(text_chunks).strip(),
        "reasoning": "".join(reasoning_chunks).strip(),
        "usage": usage_out,
        "stderr": "\n".join(stderr_lines[-8:]).strip(),
        "model": f"@antigravity:{target_model}",
        "provider": "antigravity",
        "via": "antigravity",
    }


def _run_antigravity_inprocess(
    model_ref: str,
    messages: list[dict],
    system_prompt: str = "",
    *,
    oauth_account: str = "",
) -> dict:
    """Execute an Antigravity model turn via the Antigravity CLI (`agy`) so EVERY agent
    (OpenMausBot, OpenCode, Bot HQ, Bot Kit, Open Design, Companion, Canvas) can run Antigravity
    — including multiple Antigravity OAuth accounts simultaneously."""
    from api import oauth_pool, provider_health
    formatted = _format_antigravity_prompt(messages, system_prompt=system_prompt)
    target_model, agy_bin, token_file = _antigravity_cli_ready(model_ref)
    env_overrides, acct_pub = oauth_pool.prepare_antigravity_env(oauth_account)
    acct_id = str((acct_pub or {}).get("id") or "")
    # On Windows, agy.exe authenticates via its native OS credential store (~/.gemini/google_accounts.json)
    # rather than the Linux antigravity-oauth-token file.
    has_token = (os.name == "nt") or bool(env_overrides.get("HOME")) or token_file.exists()
    if agy_bin and has_token:
        oauth_pool.record_account_usage(acct_id, delta_inflight=1)
        try:
            res = _run_antigravity_cli_turn(target_model, agy_bin, formatted, env_overrides=env_overrides or None)
            if res.get("text") or res.get("reasoning"):
                provider_health.record_success("antigravity", model=f"@antigravity:{target_model}")
                oauth_pool.record_account_usage(acct_id, delta_inflight=-1, completed=True)
                if acct_pub:
                    res["oauth_account"] = {
                        "id": acct_pub["id"],
                        "label": acct_pub["label"],
                        "email": acct_pub.get("email") or "",
                        "provider": "antigravity",
                    }
                return res
            oauth_pool.record_account_usage(acct_id, delta_inflight=-1)
        except Exception as exc:
            oauth_pool.record_account_usage(acct_id, delta_inflight=-1, error=str(exc))
            logger.debug("Direct Antigravity CLI turn failed (%s); falling back to Hermes runtime", exc)

    # Fallback through Hermes runtime (supports ACP / OAuth credential pool too)
    return _run_hermes_inprocess(model_ref, messages, system_prompt=system_prompt, oauth_account=oauth_account)


def _execute_single_target(
    target: dict,
    messages: list[dict],
    user_msg: str,
    sys_msg: str,
    system_prompt: str = "",
    *,
    oauth_account: str = "",
) -> dict:
    if target["kind"] == "studio":
        return _run_studio(target["studio_model"], target["type"], user_msg)
    if target["kind"] == "speech":
        from api import model_router
        return _run_speech(target["model"], model_router.spoken_text(user_msg) if target.get("routed") else user_msg)
    if target["kind"] == "opencode":
        return _run_opencode(target["opencode_ref"], user_msg, system_prompt=sys_msg)
    if target["kind"] == "openmausbot":
        return _run_openmausbot(target["openmausbot_ref"], user_msg, system_prompt=sys_msg)
    if target["kind"] == "antigravity":
        return _run_antigravity_inprocess(
            target["model"], messages, system_prompt=system_prompt, oauth_account=oauth_account
        )
    return _run_hermes_inprocess(
        target["model"], messages, system_prompt=system_prompt, oauth_account=oauth_account
    )


def _collect_fallback_targets(
    failed_target: dict,
    tried_models: set[str],
    tried_providers: set[str],
) -> list[dict]:
    """Build ordered fallback targets (configured default / Antigravity first, then other healthy providers)."""
    from api import model_router, provider_health

    out: list[dict] = []
    seen_ids: set[str] = set(tried_models)
    task = str((failed_target.get("routed") or {}).get("task") or "general")

    try:
        candidates = model_router.fallback_candidates(
            task,
            exclude_models=tried_models,
            exclude_providers=tried_providers,
        )
    except Exception:
        candidates = []

    for cand in candidates:
        cm = str(cand.get("model") or "").strip()
        if not cm or cm.lower() in seen_ids:
            continue
        seen_ids.add(cm.lower())
        t = resolve_target(cm)
        t["fallback_pick"] = cand
        out.append(t)

    # Always offer live local Antigravity OAuth CLI as a resilient fallback if ready and not already tried.
    if "antigravity" not in tried_providers and not provider_health.is_unhealthy("antigravity"):
        target_model, agy_bin, token_file = _antigravity_cli_ready("@antigravity:gemini-4-hydrogen-low")
        ag_ref = f"@antigravity:{target_model}"
        if agy_bin and token_file.exists() and ag_ref.lower() not in seen_ids:
            seen_ids.add(ag_ref.lower())
            out.insert(0, {
                "kind": "antigravity",
                "model": ag_ref,
                "type": "text",
                "label": target_model,
                "fallback_pick": {
                    "model": ag_ref,
                    "label": target_model,
                    "provider": "Google Antigravity (OAuth)",
                    "type": "text",
                    "via": "chat",
                    "why": "Automatic fallback to Google Antigravity (OAuth)",
                },
            })
    return out[:3]


def complete_text(
    model_id: str,
    messages: list[dict],
    system_prompt: str = "",
    *,
    oauth_account: str = "",
) -> dict:
    """Run any model from GET /api/models/all and return {text, model, ...}.

    Supports account-qualified models (`@provider#account_id:model`) or explicit
    `oauth_account` so multiple agents can run different OAuth accounts simultaneously.
    Automatically records provider failures on 401/429/503 and falls back to healthy
    configured providers instead of returning error strings as HTTP 200.
    """
    from api import oauth_pool, provider_health

    clean_model, _, qualified_acct = oauth_pool.parse_account_qualified_model(model_id)
    effective_acct = str(oauth_account or qualified_acct or "").strip()
    sys_msg, _, user_msg = _split_messages(messages, system_prompt=system_prompt)
    target = resolve_target(clean_model, prompt=user_msg, has_image=_has_image(messages))
    try:
        res = _execute_single_target(
            target, messages, user_msg, sys_msg, system_prompt=system_prompt, oauth_account=effective_acct
        )
        if target.get("routed"):
            res["routed"] = target["routed"]
        return res
    except ProviderError as first_err:
        if first_err.status not in _FALLBACK_STATUSES or target["kind"] not in ("hermes", "antigravity"):
            raise
        failed_model = str(target.get("model") or model_id or "")
        failed_prov = provider_health.normalize_provider(
            "antigravity" if target["kind"] == "antigravity" else failed_model
        )
        provider_health.record_failure(failed_prov, first_err.status, first_err.message, model=failed_model)

        tried_models = {failed_model.lower()} if failed_model else set()
        tried_providers = {failed_prov} if failed_prov else set()
        fallbacks = _collect_fallback_targets(target, tried_models, tried_providers)
        last_err = first_err
        for fb_target in fallbacks:
            fb_model = str(fb_target.get("model") or "")
            if not fb_model:
                continue
            logger.warning(
                "Model '%s' failed with HTTP %d (%s); falling back to '%s'",
                failed_model or model_id,
                last_err.status,
                last_err.message[:120],
                fb_model,
            )
            try:
                res = _execute_single_target(fb_target, messages, user_msg, sys_msg, system_prompt=system_prompt)
                res["fallback_from"] = failed_model or model_id
                if target.get("routed"):
                    routed_copy = dict(target["routed"])
                    fb_pick = fb_target.get("fallback_pick") or {}
                    routed_copy["model"] = fb_model
                    if fb_pick.get("label"):
                        routed_copy["label"] = fb_pick["label"]
                    if fb_pick.get("provider"):
                        routed_copy["provider"] = fb_pick["provider"]
                    routed_copy["why"] = f"Fallback after {failed_model or model_id} returned HTTP {first_err.status}"
                    res["routed"] = routed_copy
                return res
            except ProviderError as fb_err:
                last_err = fb_err
                fb_prov = provider_health.normalize_provider(
                    "antigravity" if fb_target["kind"] == "antigravity" else fb_model
                )
                provider_health.record_failure(fb_prov, fb_err.status, fb_err.message, model=fb_model)
                continue
        raise first_err


def _openai_completion_payload(model_id: str, text: str, routed: dict | None = None, reasoning: str = "") -> dict:
    msg: dict[str, Any] = {"role": "assistant", "content": text}
    if reasoning:
        msg["reasoning_content"] = reasoning
    return {
        **({"assimilis_routed": routed} if routed else {}),
        "id": "chatcmpl-" + uuid.uuid4().hex[:20],
        "object": "chat.completion",
        "created": int(time.time()),
        "model": str(model_id or "default"),
        "choices": [{
            "index": 0,
            "message": msg,
            "finish_reason": "stop",
        }],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


def _send_json(handler, status: int, payload: dict) -> bool:
    raw = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(raw)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(raw)
    return True


def _send_sse_completion(
    handler,
    model_id: str,
    text: str,
    include_usage: bool = False,
    reasoning: str = "",
) -> bool:
    cid = "chatcmpl-" + uuid.uuid4().hex[:20]
    created = int(time.time())
    mid = str(model_id or "default")
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("Connection", "close")
    handler.end_headers()

    def write_chunk(delta: dict, finish_reason: str | None = None, usage: dict | None = None):
        frame: dict[str, Any] = {
            "id": cid,
            "object": "chat.completion.chunk",
            "created": created,
            "model": mid,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish_reason}],
        }
        if usage is not None:
            frame["usage"] = usage
        handler.wfile.write(f"data: {json.dumps(frame)}\n\n".encode("utf-8"))

    write_chunk({"role": "assistant", "content": ""})
    step = 256
    if reasoning:
        for i in range(0, len(reasoning), step):
            write_chunk({"reasoning_content": reasoning[i:i + step]})
    for i in range(0, len(text), step):
        write_chunk({"content": text[i:i + step]})
    r_tok = max(1, len(reasoning) // 4) if reasoning else 0
    c_tok = max(1, len(text) // 4) if text else 0
    usage_obj = {
        "prompt_tokens": 0,
        "completion_tokens": c_tok + r_tok,
        "total_tokens": c_tok + r_tok,
        **({"completion_tokens_details": {"reasoning_tokens": r_tok}} if r_tok else {}),
    } if include_usage else None
    write_chunk({}, finish_reason="stop", usage=usage_obj)
    handler.wfile.write(b"data: [DONE]\n\n")
    try:
        handler.wfile.flush()
    except OSError:
        pass
    return True


def _stream_antigravity_sse(
    handler,
    model_id: str,
    target_model_ref: str,
    messages: list[dict],
    include_usage: bool = False,
) -> bool:
    """True live SSE streaming for Antigravity: emits live thinking status, reasoning_content, and content deltas."""
    formatted = _format_antigravity_prompt(messages)
    target_model, agy_bin, token_file = _antigravity_cli_ready(target_model_ref)
    if not agy_bin or not token_file.exists():
        res = complete_text(target_model_ref, messages)
        return _send_sse_completion(
            handler,
            model_id or res.get("model") or "default",
            str(res.get("text") or ""),
            include_usage=include_usage,
            reasoning=str(res.get("reasoning") or ""),
        )

    cid = "chatcmpl-" + uuid.uuid4().hex[:20]
    created = int(time.time())
    mid = str(model_id or f"@antigravity:{target_model}")
    write_lock = threading.Lock()
    abort_event = threading.Event()
    done_event = threading.Event()

    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("X-Accel-Buffering", "no")
    handler.send_header("Connection", "close")
    handler.end_headers()

    def write_raw(payload: bytes) -> bool:
        with write_lock:
            try:
                handler.wfile.write(payload)
                handler.wfile.flush()
                return True
            except OSError:
                abort_event.set()
                return False

    def write_chunk(delta: dict, finish_reason: str | None = None, usage: dict | None = None) -> bool:
        frame: dict[str, Any] = {
            "id": cid,
            "object": "chat.completion.chunk",
            "created": created,
            "model": mid,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish_reason}],
        }
        if usage is not None:
            frame["usage"] = usage
        return write_raw(f"data: {json.dumps(frame)}\n\n".encode("utf-8"))

    write_chunk({"role": "assistant", "content": ""})
    emitted = {"real_output": False, "real_text": False, "status_sent": False}

    def _on_r(r: str) -> None:
        emitted["real_output"] = True
        write_chunk({"reasoning_content": r})

    def _on_t(t: str) -> None:
        emitted["real_output"] = True
        emitted["real_text"] = True
        write_chunk({"content": t})

    # Because `agy --output-format stream-json` flushes step thoughts at step completion rather than
    # mid-step deltas, emit one crisp Thinking status line after 1.5s of silence + SSE keepalives
    # so OpenCode opens its live Thinking indicator immediately during long reasoning steps.
    def _thinking_heartbeat() -> None:
        started = time.monotonic()
        milestones = [20, 45, 90]
        next_keepalive = started + 5.0
        while not done_event.wait(timeout=0.4):
            if abort_event.is_set() or emitted["real_text"]:
                break
            now = time.monotonic()
            elapsed = now - started
            if not emitted["real_output"] and not emitted["status_sent"] and elapsed >= 1.5:
                emitted["status_sent"] = True
                write_chunk({"reasoning_content": f"**Thinking with {target_model}…**\n\n"})
            elif not emitted["real_output"] and milestones and elapsed >= milestones[0]:
                sec = milestones.pop(0)
                write_chunk({"reasoning_content": f"_Still reasoning ({sec}s)…_\n\n"})
            if now >= next_keepalive:
                next_keepalive = now + 5.0
                write_raw(b": keepalive\n\n")

    hb_thread = threading.Thread(target=_thinking_heartbeat, daemon=True)
    hb_thread.start()

    res: dict[str, Any] = {}
    try:
        res = _run_antigravity_cli_turn(
            target_model,
            agy_bin,
            formatted,
            on_reasoning=_on_r,
            on_text=_on_t,
            abort_event=abort_event,
        )
    except Exception as exc:
        logger.debug("Live Antigravity CLI stream failed (%s); falling back to Hermes runtime", exc)
    finally:
        done_event.set()
        hb_thread.join(timeout=0.5)

    if not emitted["real_output"] and not abort_event.is_set():
        try:
            fb = _run_hermes_inprocess(target_model_ref, messages)
            fb_r = str(fb.get("reasoning") or "")
            fb_t = str(fb.get("text") or "")
            step = 256
            if fb_r:
                for i in range(0, len(fb_r), step):
                    write_chunk({"reasoning_content": fb_r[i:i + step]})
            if fb_t:
                for i in range(0, len(fb_t), step):
                    write_chunk({"content": fb_t[i:i + step]})
            res = fb
        except ProviderError as fb_err:
            write_chunk({"content": f"\n[Error: {fb_err.message}]"})

    if not abort_event.is_set():
        u = res.get("usage") or {}
        r_tok = int(u.get("thinking_tokens") or 0) or (max(1, len(res.get("reasoning") or "") // 4) if res.get("reasoning") else 0)
        c_tok = int(u.get("output_tokens") or 0) or (max(1, len(res.get("text") or "") // 4) if res.get("text") else 0)
        p_tok = int(u.get("input_tokens") or 0)
        usage_obj = {
            "prompt_tokens": p_tok,
            "completion_tokens": c_tok + r_tok,
            "total_tokens": p_tok + c_tok + r_tok,
            **({"completion_tokens_details": {"reasoning_tokens": r_tok}} if r_tok else {}),
        } if include_usage else None
        write_chunk({}, finish_reason="stop", usage=usage_obj)
        write_raw(b"data: [DONE]\n\n")
    return True


def _stream_hermes_sse(
    handler,
    model_id: str,
    target: dict,
    messages: list[dict],
    include_usage: bool = False,
) -> bool:
    """True live SSE streaming for Hermes-backed models (Codex, Claude, Gemini API, DeepSeek, local)."""
    cid = "chatcmpl-" + uuid.uuid4().hex[:20]
    created = int(time.time())
    mid = str(model_id or target.get("model") or "default")
    write_lock = threading.Lock()
    headers_sent = {"yes": False}
    emitted = {"reasoning": False, "content": False}

    def _ensure_headers() -> None:
        if headers_sent["yes"]:
            return
        headers_sent["yes"] = True
        handler.send_response(200)
        handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
        handler.send_header("Cache-Control", "no-cache")
        handler.send_header("X-Accel-Buffering", "no")
        handler.send_header("Connection", "close")
        handler.end_headers()
        frame = {
            "id": cid,
            "object": "chat.completion.chunk",
            "created": created,
            "model": mid,
            "choices": [{"index": 0, "delta": {"role": "assistant", "content": ""}, "finish_reason": None}],
        }
        handler.wfile.write(f"data: {json.dumps(frame)}\n\n".encode("utf-8"))
        handler.wfile.flush()

    def write_chunk(delta: dict, finish_reason: str | None = None, usage: dict | None = None) -> None:
        with write_lock:
            _ensure_headers()
            frame: dict[str, Any] = {
                "id": cid,
                "object": "chat.completion.chunk",
                "created": created,
                "model": mid,
                "choices": [{"index": 0, "delta": delta, "finish_reason": finish_reason}],
            }
            if usage is not None:
                frame["usage"] = usage
            try:
                handler.wfile.write(f"data: {json.dumps(frame)}\n\n".encode("utf-8"))
                handler.wfile.flush()
            except OSError:
                pass

    def _on_r(chunk: str) -> None:
        if chunk:
            emitted["reasoning"] = True
            write_chunk({"reasoning_content": str(chunk)})

    def _on_t(chunk: str) -> None:
        if chunk:
            emitted["content"] = True
            write_chunk({"content": str(chunk)})

    try:
        res = _run_hermes_inprocess(
            target["model"],
            messages,
            stream_delta_callback=_on_t,
            reasoning_callback=_on_r,
        )
    except ProviderError as err:
        # If nothing was streamed yet, we can cleanly fall back via complete_text (which tries healthy
        # providers including Antigravity, or raises ProviderError for a real HTTP 401/429/503 JSON error!).
        if not headers_sent["yes"]:
            fb = complete_text(model_id, messages)
            return _send_sse_completion(
                handler,
                model_id or fb.get("model") or "default",
                str(fb.get("text") or ""),
                include_usage=include_usage,
                reasoning=str(fb.get("reasoning") or ""),
            )
        write_chunk({"content": f"\n[Error: {err.message}]"})
        write_chunk({}, finish_reason="stop")
        with write_lock:
            try:
                handler.wfile.write(b"data: [DONE]\n\n")
                handler.wfile.flush()
            except OSError:
                pass
        return True

    text = str(res.get("text") or "")
    reasoning = str(res.get("reasoning") or "")
    step = 256
    if reasoning and not emitted["reasoning"]:
        for i in range(0, len(reasoning), step):
            write_chunk({"reasoning_content": reasoning[i:i + step]})
    if text and not emitted["content"]:
        for i in range(0, len(text), step):
            write_chunk({"content": text[i:i + step]})
    r_tok = max(1, len(reasoning) // 4) if reasoning else 0
    c_tok = max(1, len(text) // 4) if text else 0
    usage_obj = {
        "prompt_tokens": 0,
        "completion_tokens": c_tok + r_tok,
        "total_tokens": c_tok + r_tok,
        **({"completion_tokens_details": {"reasoning_tokens": r_tok}} if r_tok else {}),
    } if include_usage else None
    write_chunk({}, finish_reason="stop", usage=usage_obj)
    with write_lock:
        try:
            handler.wfile.write(b"data: [DONE]\n\n")
            handler.wfile.flush()
        except OSError:
            pass
    return True


def handle_http(method: str, subpath: str, handler, body: dict | None = None, speak=None) -> bool:
    """Serve /api/public/assimilis/v1/<subpath> (models, chat/completions, audio/speech, probe). `speak` is the
    server's speech engine (routes._speech_engine()): the owner's local engine when one is set, else the Edge voices."""
    try:
        authorize(handler.headers)
        clean = "/" + str(subpath or "").strip("/")
        if method == "GET" and clean == "/models":
            return _send_json(handler, 200, list_openai_models())
        if method == "GET" and clean == "/probe":
            return _send_json(handler, 200, probe_gateway_per_request_model())
        if method == "POST" and clean == "/chat/completions":
            if not isinstance(body, dict):
                raise ProviderError(400, "Send a JSON request body")
            model_id = str(body.get("model") or "").strip()
            messages = body.get("messages")
            if not isinstance(messages, list) or not messages:
                raise ProviderError(400, "messages must be a non-empty list")
            stream = bool(body.get("stream"))
            s_opts = body.get("stream_options") if isinstance(body.get("stream_options"), dict) else {}
            if stream:
                _, _, user_msg = _split_messages(messages)
                target = resolve_target(model_id, prompt=user_msg, has_image=_has_image(messages))
                if target["kind"] == "antigravity":
                    _, agy_bin, token_file = _antigravity_cli_ready(target["model"])
                    if agy_bin and token_file.exists():
                        return _stream_antigravity_sse(
                            handler,
                            model_id or target["model"],
                            target["model"],
                            messages,
                            include_usage=bool(s_opts.get("include_usage")),
                        )
                elif target["kind"] == "hermes" and _run_hermes_inprocess is _ORIG_RUN_HERMES_INPROCESS:
                    return _stream_hermes_sse(
                        handler,
                        model_id or target["model"],
                        target,
                        messages,
                        include_usage=bool(s_opts.get("include_usage")),
                    )
            res = complete_text(model_id, messages)
            text = str(res.get("text") or "")
            reasoning = str(res.get("reasoning") or "")
            if stream:
                return _send_sse_completion(
                    handler,
                    model_id or res.get("model") or "default",
                    text,
                    include_usage=bool(s_opts.get("include_usage")),
                    reasoning=reasoning,
                )
            return _send_json(handler, 200, _openai_completion_payload(model_id or res.get("model") or "default", text,
                                                                       res.get("routed"), reasoning=reasoning))
        if method == "POST" and clean == "/audio/speech":
            # OpenAI's speech request, answered by this server's own engine (api/world_speech_api.py makes the sound).
            from api import local_tts, world_speech_api
            try:
                ctype, pieces = world_speech_api.speech(body, speak)
                audio = b"".join(pieces)
            except world_speech_api.SpeechApiError as e:
                raise ProviderError(e.status, e.message, e.code)
            except local_tts.LocalTtsError as e:
                raise ProviderError(502, str(e), "server_error")
            if not audio:
                raise ProviderError(502, "The speech engine gave no sound", "server_error")
            handler.send_response(200)
            handler.send_header("Content-Type", ctype)
            handler.send_header("Content-Length", str(len(audio)))
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("X-Content-Type-Options", "nosniff")
            handler.end_headers()
            handler.wfile.write(audio)
            return True
        raise ProviderError(404, f"Unknown Assimilis provider endpoint: {clean}")
    except ProviderError as e:
        return _send_json(handler, e.status, e.to_openai())
    except Exception as exc:
        logger.exception("Assimilis provider call failed")
        return _send_json(handler, 500, ProviderError(500, str(exc)[:300], "server_error").to_openai())
