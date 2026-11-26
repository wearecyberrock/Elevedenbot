"""The Companion's door: Roamies (the Assimilis Companion) talks to Assimilis's models through here.

``/api/public/assimilis/companion/v1/{models,chat/completions}``, with the same server key as the Assimilis provider
(``api/assimilis_provider.py``). Roamies is pointed here by ``roamies/connect-assimilis.mjs`` (its OpenAI slot with this
address), so no Roamies code changes.

Whatever model Roamies names, the answer comes from the model the owner chose for the Companion on the Core
(right-click the Companion: ``api/agent_models.py``, agent ``companion``), or the Assimilis default.

* A model on a key-based OpenAI-style provider (OpenRouter, OpenAI, a local Ollama / LM Studio): the request is passed
  through whole (tools, streaming), so Roamies keeps its pointing, drawing and hands. The key never leaves the server.
* Any other model (Antigravity, Claude through Hermes, Bedrock...): the text-only Assimilis provider answers. Roamies
  then chats, but its screen tools are not offered to the model.
"""
from __future__ import annotations

import http.client
import json
import os
from urllib.parse import urlparse

def _v1_url(raw: str, default: str) -> str:
    base = str(raw or default).strip().rstrip("/")
    return base if base.endswith("/v1") else base + "/v1"


# provider id (as GET /api/models names it) -> (base URL, the Hermes .env key that holds its API key)
PASSTHROUGH = {
    "openrouter": ("https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"),
    "openai": ("https://api.openai.com/v1", "OPENAI_API_KEY"),
    "deepseek": ("https://api.deepseek.com/v1", "DEEPSEEK_API_KEY"),
    "groq": ("https://api.groq.com/openai/v1", "GROQ_API_KEY"),
    "ollama": (_v1_url(os.getenv("OLLAMA_BASE_URL", ""), "http://127.0.0.1:11434"), ""),
    "lmstudio": (_v1_url(os.getenv("LMSTUDIO_BASE_URL") or os.getenv("LM_BASE_URL", ""), "http://127.0.0.1:1234"), ""),
    "llamacpp": (_v1_url(os.getenv("LLAMACPP_BASE_URL", ""), "http://127.0.0.1:8080"), ""),
    "vllm": (_v1_url(os.getenv("VLLM_BASE_URL", ""), "http://127.0.0.1:8000"), ""),
}
ALLOWED = {"model", "messages", "tools", "tool_choice", "temperature", "top_p", "max_tokens", "max_completion_tokens",
           "stream", "stream_options", "parallel_tool_calls", "stop", "seed", "response_format", "reasoning_effort"}


def _env_key(name: str) -> str:
    if not name:
        return ""
    val = os.getenv(name, "").strip()
    if val:
        return val
    try:
        from api.onboarding import _load_env_file
        from api.profiles import get_active_hermes_home
        return (_load_env_file(get_active_hermes_home() / ".env").get(name) or "").strip()
    except Exception:
        return ""


def chosen() -> dict:
    from api import agent_models
    return agent_models.model_for("companion")


def upstream_for(choice: dict):
    """(base_url, api_key, model) when the chosen model can be passed through whole, else None."""
    provider = str(choice.get("provider") or "").strip().lower()
    if provider in ("llama.cpp", "llama-cpp"):
        provider = "llamacpp"
    model = str(choice.get("model") or "").strip()
    if model.startswith("@") and ":" in model:
        inferred_prov, bare_model = model[1:].split(":", 1)
        if not provider:
            provider = inferred_prov.strip().lower()
        model = bare_model.strip()
    if not model or provider not in PASSTHROUGH:
        return None
    if provider == "ollama":
        base, env = _v1_url(
            _env_key("OLLAMA_BASE_URL")
            or _env_key("OLLAMA_HOST")
            or os.getenv("OLLAMA_BASE_URL")
            or os.getenv("OLLAMA_HOST", ""),
            "http://127.0.0.1:11434",
        ), ""
    elif provider == "lmstudio":
        base, env = _v1_url(_env_key("LMSTUDIO_BASE_URL") or _env_key("LM_BASE_URL") or os.getenv("LMSTUDIO_BASE_URL") or os.getenv("LM_BASE_URL", ""), "http://127.0.0.1:1234"), ""
    elif provider == "llamacpp":
        base, env = _v1_url(_env_key("LLAMACPP_BASE_URL") or os.getenv("LLAMACPP_BASE_URL", ""), "http://127.0.0.1:8080"), ""
    elif provider == "vllm":
        base, env = _v1_url(_env_key("VLLM_BASE_URL") or os.getenv("VLLM_BASE_URL", ""), "http://127.0.0.1:8000"), ""
    else:
        base, env = PASSTHROUGH[provider]
    key = _env_key(env)
    if env and not key:
        return None
    return base, key, model


def passthrough(handler, body: dict, target) -> bool:
    """Send the request to the provider as it came (tools, streaming) and copy the answer back."""
    base, key, model = target
    out = {k: v for k, v in body.items() if k in ALLOWED}
    out["model"] = model.split(":", 1)[1] if model.startswith("@") and ":" in model else model
    u = urlparse(base)
    conn_cls = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
    conn = conn_cls(u.hostname, u.port or (443 if u.scheme == "https" else 80), timeout=300)
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    try:
        conn.request("POST", u.path.rstrip("/") + "/chat/completions", body=json.dumps(out).encode(), headers=headers)
        resp = conn.getresponse()
    except OSError as e:
        data = json.dumps({"error": {"message": f"Could not reach the model provider: {e}", "type": "server_error"}}).encode()
        handler.send_response(502)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
        return True
    handler.send_response(resp.status)
    ctype = resp.getheader("Content-Type", "application/json")
    handler.send_header("Content-Type", ctype)
    handler.send_header("Cache-Control", "no-store")
    if "text/event-stream" in ctype:
        handler.send_header("Connection", "close")
        handler.end_headers()
        while True:
            chunk = resp.read1(65536) if hasattr(resp, "read1") else resp.read(4096)
            if not chunk:
                break
            handler.wfile.write(chunk)
            handler.wfile.flush()
        handler.close_connection = True
    else:
        data = resp.read()
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
    conn.close()
    return True


def handle_http(method: str, subpath: str, handler, body: dict | None, speak=None) -> bool:
    from api import assimilis_provider
    clean = "/" + str(subpath or "").strip("/")
    if method == "POST" and clean == "/chat/completions" and isinstance(body, dict):
        try:
            assimilis_provider.authorize(handler.headers)
        except assimilis_provider.ProviderError as e:
            data = json.dumps(e.to_openai()).encode()
            handler.send_response(e.status)
            handler.send_header("Content-Type", "application/json")
            handler.send_header("Content-Length", str(len(data)))
            handler.end_headers()
            handler.wfile.write(data)
            return True
        choice = chosen()
        target = upstream_for(choice)
        if target:
            return passthrough(handler, body, target)
        body = dict(body, model=choice.get("model") or "")      # text-only: the Assimilis provider answers
    return assimilis_provider.handle_http(method, clean, handler, body, speak=speak)
