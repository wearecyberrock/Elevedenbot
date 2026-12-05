"""The Assimilis Link: one way for HES, Assimilis Desktop and the Assimilis VPS to reach each other, and to share AI models.

The link is the HES pairing (organelle/hes/store.py ``pair_device``). The owner makes a pairing code in HES > Connect on
the install that lends (Desktop or VPS); the code is the same pairing JSON HES Mobile already takes:

    {"server_url": ..., "fallback_url": ..., "device_id": ..., "token": "hes_...", "hmac_secret": ...}

Whoever holds the code is linked: HES Mobile, or another Assimilis install (Desktop links to the VPS and the VPS to
the Desktop with the same code). Revoking the device in HES > Connect ends the link at once.

Shared models: every install answers an OpenAI-compatible API to linked devices only, at

    GET  /assimilis-api/v1/link/info
    GET  /assimilis-api/v1/link/v1/models
    POST /assimilis-api/v1/link/v1/chat/completions      (stream true or false)

with ``Authorization: Bearer hes_...``. It runs the turn on this install's own Hermes engine and models, so HES's
brain can run on the server or the Desktop, the Desktop can use the VPS's models, the VPS can use a local model on the
Desktop, and anything that speaks OpenAI can borrow. The owner decides what is lent (``assimilis_link`` in config.yaml:
``lend`` on or off, ``models`` the extra model ids lent besides the default). Nothing is lent to anyone unlinked.

Borrowing on an Assimilis install: ``borrow(code, name)`` turns a pairing code from another install into a named
``custom_providers`` entry, so its lent models show in every model picker here. HES Mobile borrows in its brain router.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import uuid
from typing import Any
from urllib.parse import urlparse

log = logging.getLogger("assimilis.link")

PREFIX = "/assimilis-api/v1/link/"
API_PATH = "/assimilis-api/v1/link/v1"
DEFAULT_ID = "assimilis"            # always means "this install's default model"
PROVIDER_PREFIX = "Assimilis Link: "
MAX_MESSAGES = 200
MAX_TEXT = 200_000
_BUSY = threading.BoundedSemaphore(4)  # at most four borrowed turns at once per install


# ---- the owner's lend policy (config.yaml ``assimilis_link``) ------------------------------------------------------

def policy(config_obj: dict | None = None) -> dict:
    if config_obj is None:
        from api.config import get_config
        config_obj = get_config()
    raw = (config_obj or {}).get("assimilis_link") if isinstance(config_obj, dict) else None
    raw = raw if isinstance(raw, dict) else {}
    models = raw.get("models") if isinstance(raw.get("models"), list) else []
    clean = []
    for m in models:
        m = str(m or "").strip()
        if m and m != DEFAULT_ID and m not in clean and len(m) <= 200:
            clean.append(m)
    return {"lend": raw.get("lend", True) is not False, "models": clean}


def set_policy(lend: bool | None = None, models: list | None = None) -> dict:
    from api import config as cfgmod
    path = cfgmod._get_config_path()
    with cfgmod._cfg_lock:
        data = cfgmod._load_yaml_config_file(path)
        cur = policy(data)
        if lend is not None:
            cur["lend"] = bool(lend)
        if models is not None:
            if not isinstance(models, list) or len(models) > 50:
                raise ValueError("models must be a list of at most 50 model ids")
            cur["models"] = policy({"assimilis_link": {"models": models}})["models"]
        data["assimilis_link"] = cur
        cfgmod._save_yaml_config_file(path, data)
    cfgmod.reload_config()
    return policy(data)


def lent_ids(pol: dict | None = None) -> list[str]:
    pol = pol or policy()
    return [DEFAULT_ID] + list(pol["models"]) if pol["lend"] else []


# ---- the model run (Hermes engine; replaced in tests) -------------------------------------------------------------

class ModelFailed(RuntimeError):
    """The model on this install did not answer (rate limit, provider down, bad key...)."""

    def __init__(self, reason: str, detail: str = ""):
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason = reason


def _content_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):  # OpenAI content parts: keep the text ones
        return "\n".join(str(p.get("text") or "") for p in content if isinstance(p, dict) and p.get("type") == "text")
    return ""


def split_messages(messages: Any) -> tuple[str, list[dict], str]:
    """OpenAI messages -> (system text, history, last user message). Raises ValueError on a bad shape."""
    if not isinstance(messages, list) or not messages or len(messages) > MAX_MESSAGES:
        raise ValueError(f"messages must be a list of 1 to {MAX_MESSAGES} messages")
    system, history, total = [], [], 0
    for m in messages:
        if not isinstance(m, dict) or m.get("role") not in ("system", "developer", "user", "assistant", "tool"):
            raise ValueError("each message needs a role of system, user or assistant")
        text = _content_text(m.get("content"))
        total += len(text)
        if total > MAX_TEXT:
            raise ValueError("messages are too long")
        if m["role"] in ("system", "developer"):
            if text.strip():
                system.append(text)
        elif m["role"] in ("user", "assistant"):
            history.append({"role": m["role"], "content": text})
    if not history or history[-1]["role"] != "user":
        raise ValueError("the last message must be from the user")
    last = history.pop()["content"]
    return "\n\n".join(system), history, last


def _hermes_run(model: str | None, system: str, history: list[dict], user_text: str) -> tuple[str, str]:
    """Run one turn on this install's Hermes engine with no tools. Returns (reply, model id used)."""
    from api import profiles as profiles_api
    from api import routes as routes_api
    from api.config import get_effective_default_model, resolve_model_provider

    profile = profiles_api.get_active_profile_name() or "default"
    with profiles_api.profile_env_for_background_worker(profile, "assimilis link"):
        want = model or get_effective_default_model() or ""
        main_model, main_provider, main_base_url = resolve_model_provider(want, explicitly_picked=bool(model))
        if isinstance(main_provider, str) and " " in main_provider.strip():
            main_provider = main_provider.strip().lower().replace(" ", "-")
        # The same resolution as a chat (routes.py): the model's own provider; a named custom provider (another
        # linked install) is completed by the bundle from its config entry, never swapped for the ambient one.
        rt, api_key = None, None
        try:
            from api.oauth import resolve_runtime_provider_with_anthropic_env_lock
            from hermes_cli.runtime_provider import resolve_runtime_provider
            rt = resolve_runtime_provider_with_anthropic_env_lock(resolve_runtime_provider, requested=main_provider)
            api_key = rt.get("api_key")
            main_provider = main_provider or rt.get("provider")
            main_base_url = main_base_url or rt.get("base_url")
        except Exception as exc:
            log.info("link runtime resolve: %s", exc)
        bundle = routes_api._resolve_agent_connection_bundle(main_provider, api_key, main_base_url, rt)
        routes_api.ensure_agent_runtime_current()
        AIAgent = routes_api.require_ai_agent_class()
        kwargs = dict(routes_api._agent_bundle_kwargs(AIAgent, bundle))
        kwargs["enabled_toolsets"] = []
        kwargs["max_iterations"] = 1
        sid = "assimilis-link-" + uuid.uuid4().hex[:8]
        agent = AIAgent(model=main_model, provider=bundle["provider"], base_url=bundle["base_url"],
                        api_key=bundle["api_key"], platform="api_server", quiet_mode=True, session_id=sid, **kwargs)
        result = agent.run_conversation(user_message=user_text, system_message=system or None,
                                        conversation_history=history, task_id=sid) or {}
        if result.get("failed"):  # the engine's failure text is for the owner's log, not a borrower's answer
            raise ModelFailed(str(result.get("failure_reason") or "failed"), str(result.get("error") or "")[:500])
        return str(result.get("final_response") or "").strip(), (want or main_model or DEFAULT_ID)


run_turn = _hermes_run


# ---- HTTP (called from desktop_gateway.forward for /assimilis-api/v1/link/...) --------------------------------------

def handles(path_only: str) -> bool:
    return path_only.startswith(PREFIX)


def _send(handler, status: int, payload: dict) -> bool:
    data = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
    return True


def _error(handler, status: int, message: str, kind: str) -> bool:
    return _send(handler, status, {"error": {"message": message, "type": kind}})


def _authorized(handler, accounts_request) -> tuple[int, dict]:
    """Only a linked device's Bearer token (hes_...) is accepted: a browser cookie never borrows a model."""
    auth = str(handler.headers.get("Authorization") or "")
    if not re.fullmatch(r"Bearer hes_[A-Za-z0-9_-]{16,128}", auth.strip()):
        return 401, {}

    class _OnlyBearer:  # forward the Authorization header and nothing else (no cookie, no origin)
        headers = {"Authorization": auth.strip(), "Host": handler.headers.get("Host", "127.0.0.1")}
        client_address = handler.client_address

    try:
        status, _, raw = accounts_request(_OnlyBearer, "GET", "/v1/hes/status")
    except OSError:
        return 502, {}
    if status != 200:
        return (401 if status in (401, 403) else 502), {}
    try:
        return 200, json.loads(raw or b"{}")
    except ValueError:
        return 502, {}


def handle(handler, method: str, path_only: str, *, accounts_request, max_body: int) -> bool:
    sub = path_only[len(PREFIX):]
    if sub not in ("info", "v1/models", "v1/chat/completions"):
        return _error(handler, 404, "Not found", "not_found")
    if (sub == "v1/chat/completions") != (method == "POST") or method not in ("GET", "POST"):
        return _error(handler, 405, "Method not allowed", "invalid_request_error")
    status, _ = _authorized(handler, accounts_request)
    if status == 401:
        return _error(handler, 401, "Link this device first: pair it in HES > Connect and use its token.",
                      "authentication_error")
    if status != 200:
        return _error(handler, 502, "The accounts service is not answering.", "server_error")
    pol = policy()
    ids = lent_ids(pol)
    if sub == "info":
        return _send(handler, 200, {"link": 1, "api": "openai", "api_path": API_PATH, "lend": pol["lend"],
                                    "models": ids})
    if sub == "v1/models":
        now = int(time.time())
        return _send(handler, 200, {"object": "list", "data": [
            {"id": m, "object": "model", "created": now, "owned_by": "assimilis"} for m in ids]})
    if not pol["lend"]:
        return _error(handler, 403, "This Assimilis is not lending its models. The owner can switch lending on.",
                      "permission_error")
    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n <= 0 or n > max_body:
        return _error(handler, 413 if n > max_body else 400, "Send a JSON body under 512 KB.", "invalid_request_error")
    try:
        body = json.loads(handler.rfile.read(n) or b"{}")
        if not isinstance(body, dict):
            raise ValueError("body must be a JSON object")
        system, history, last = split_messages(body.get("messages"))
    except ValueError as exc:
        return _error(handler, 400, str(exc), "invalid_request_error")
    want = str(body.get("model") or "").strip()
    if want in ("", DEFAULT_ID, "default"):
        model = None
    elif want in pol["models"]:
        model = want
    else:
        return _error(handler, 404, f"The model {want!r} is not lent. Ask for one of: {', '.join(ids)}.",
                      "model_not_found")
    if not _BUSY.acquire(timeout=30):
        return _error(handler, 429, "This Assimilis is busy; try again shortly.", "rate_limit_error")
    try:
        text, used = run_turn(model, system, history, last)
    except ModelFailed as exc:
        log.warning("link turn failed: %s", exc)
        limited = exc.reason in ("rate_limit", "upstream_rate_limit", "overloaded", "billing")
        return _error(handler, 429 if limited else 502,
                      "The model on this Assimilis is busy or out of quota; try again later." if limited
                      else f"The model on this Assimilis did not answer ({exc.reason}).",
                      "rate_limit_error" if limited else "server_error")
    except Exception as exc:  # the engine's own error stays in this install's log
        log.exception("link turn failed: %s", exc)
        return _error(handler, 502, "The model on this Assimilis did not answer.", "server_error")
    finally:
        _BUSY.release()
    if not text:
        return _error(handler, 502, "The model on this Assimilis gave an empty reply.", "server_error")
    cid, now, name = "chatcmpl-" + uuid.uuid4().hex[:24], int(time.time()), (want or DEFAULT_ID)
    if body.get("stream") is True:
        chunks = [
            {"id": cid, "object": "chat.completion.chunk", "created": now, "model": name,
             "choices": [{"index": 0, "delta": {"role": "assistant", "content": text}, "finish_reason": None}]},
            {"id": cid, "object": "chat.completion.chunk", "created": now, "model": name,
             "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]},
        ]
        data = "".join("data: " + json.dumps(c) + "\n\n" for c in chunks).encode("utf-8") + b"data: [DONE]\n\n"
        handler.send_response(200)
        handler.send_header("Content-Type", "text/event-stream")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
        return True
    return _send(handler, 200, {
        "id": cid, "object": "chat.completion", "created": now, "model": name,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        "assimilis": {"model": used},
    })


# ---- borrowing: another install's pairing code becomes a model provider here ---------------------------------------

def parse_code(code: Any) -> dict:
    """Read a pairing code (the HES pairing JSON, as text or a dict). Raises ValueError if it is not one."""
    if isinstance(code, str):
        try:
            code = json.loads(code.strip())
        except ValueError:
            raise ValueError("That is not a pairing code: paste the whole pairing JSON from HES > Connect.") from None
    if not isinstance(code, dict):
        raise ValueError("That is not a pairing code.")
    token = str(code.get("token") or "").strip()
    if not re.fullmatch(r"hes_[A-Za-z0-9_-]{16,128}", token):
        raise ValueError("The pairing code has no device token (hes_...).")
    urls = []
    for key in ("server_url", "fallback_url"):
        u = str(code.get(key) or "").strip().rstrip("/")
        p = urlparse(u)
        if u and p.scheme in ("http", "https") and p.hostname and not p.query and not p.fragment and u not in urls:
            urls.append(u)
    if not urls:
        raise ValueError("The pairing code has no server address.")
    return {"urls": urls, "token": token, "device_id": str(code.get("device_id") or "")[:40]}


def _clean_name(name: str) -> str:
    name = re.sub(r"[^A-Za-z0-9 ._-]", "", str(name or "")).strip()[:40]
    if not name:
        raise ValueError("Give the linked install a name, e.g. VPS or Desktop.")
    return name


def _models_from(base: str, token: str, timeout: float = 10.0) -> list[str]:
    import urllib.request
    req = urllib.request.Request(base + "/models", headers={"Authorization": "Bearer " + token,
                                                            "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (owner-given address)
        data = json.loads(resp.read(1_000_000) or b"{}")
    ids = [str(m.get("id")) for m in (data.get("data") or []) if isinstance(m, dict) and m.get("id")]
    if not ids:
        raise ValueError("The other install lends no models.")
    return ids


fetch_models = _models_from


def borrow(code: Any, name: str) -> dict:
    """Link to another install with its pairing code; its lent models become the provider 'Assimilis Link: <name>'."""
    info, name = parse_code(code), _clean_name(name)
    errors, base, models = [], None, []
    for url in info["urls"]:  # the LAN address first, then the public one (the same order HES Mobile tries)
        candidate = url + API_PATH
        try:
            models = fetch_models(candidate, info["token"])
            base = candidate
            break
        except Exception as exc:
            errors.append(f"{url}: {exc}")
    if not base:
        raise ValueError("Could not reach the other install with that code (" + "; ".join(errors)[:300] + ").")
    entry = {"name": PROVIDER_PREFIX + name, "base_url": base, "api_key": info["token"], "model": models[0],
             "models": models, "assimilis_link": {"device_id": info["device_id"], "linked_at": int(time.time())}}
    from api import config as cfgmod
    path = cfgmod._get_config_path()
    with cfgmod._cfg_lock:
        data = cfgmod._load_yaml_config_file(path)
        cps = [e for e in (data.get("custom_providers") or []) if isinstance(e, dict)]
        cps = [e for e in cps if str(e.get("name") or "") != entry["name"]] + [entry]
        data["custom_providers"] = cps
        cfgmod._save_yaml_config_file(path, data)
    cfgmod.reload_config()
    return _public(entry)


def unborrow(name: str) -> dict:
    full = PROVIDER_PREFIX + _clean_name(name)
    from api import config as cfgmod
    path = cfgmod._get_config_path()
    with cfgmod._cfg_lock:
        data = cfgmod._load_yaml_config_file(path)
        cps = [e for e in (data.get("custom_providers") or []) if isinstance(e, dict)]
        kept = [e for e in cps if str(e.get("name") or "") != full]
        if len(kept) == len(cps):
            raise LookupError("No linked install by that name.")
        data["custom_providers"] = kept
        cfgmod._save_yaml_config_file(path, data)
    cfgmod.reload_config()
    return {"removed": full}


def _public(entry: dict) -> dict:
    return {"name": str(entry.get("name") or "")[len(PROVIDER_PREFIX):], "provider": entry.get("name"),
            "base_url": entry.get("base_url"), "models": list(entry.get("models") or [])}


def borrowed(config_obj: dict | None = None) -> list[dict]:
    if config_obj is None:
        from api.config import get_config
        config_obj = get_config()
    return [_public(e) for e in (config_obj.get("custom_providers") or [])
            if isinstance(e, dict) and str(e.get("name") or "").startswith(PROVIDER_PREFIX)]


def owner_api(body: Any) -> tuple[dict, int]:
    """POST /api/assimilis-link (the signed-in owner): {op: status | lend | borrow | unborrow, ...}."""
    if not isinstance(body, dict):
        return {"error": "Send a JSON object."}, 400
    op = body.get("op") or "status"
    try:
        if op == "status":
            pol = policy()
            return {"lend": pol["lend"], "models": pol["models"], "lent": lent_ids(pol), "borrowed": borrowed(),
                    "api_path": API_PATH}, 200
        if op == "lend":
            models = body.get("models")
            lend = body.get("lend")
            if lend is not None and not isinstance(lend, bool):
                return {"error": "lend must be true or false"}, 400
            pol = set_policy(lend=lend, models=models)
            return {"lend": pol["lend"], "models": pol["models"], "lent": lent_ids(pol)}, 200
        if op == "borrow":
            return {"borrowed": borrow(body.get("code"), body.get("name"))}, 200
        if op == "unborrow":
            return unborrow(body.get("name")), 200
    except LookupError as exc:
        return {"error": str(exc)}, 404
    except ValueError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown op: use status, lend, borrow or unborrow."}, 400
