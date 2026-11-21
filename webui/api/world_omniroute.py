"""The routing card (OmniRoute · assimilated): one endpoint for many model providers, with fallbacks and spend limits.

The routing itself is OmniRoute's own code (api/omniroute): its self-hosted gateway picks the provider, walks the
fallback chain, trips its cooldown breaker and explains every decision in one line; its Caveman compression can shorten
prompts first; its price table fills in what each model costs. This file is ours: it keeps the owner's providers,
strategy and caps, checks addresses, adds the spend up and keeps the log.

With nothing else running the card still routes: the server's own model is a provider ("assimilis", always there, at
no cost the card knows of), so a chain of an outside provider and the server's own model falls back for real.

Keys: a provider names an environment variable on the server (key_env), and the key is read from it for each request
and handed to OmniRoute's worker in memory. The card never takes, stores, shows or logs a key.

Spend: a request's cost is its tokens times the provider's prices (dollars per million tokens). A provider over its own
monthly cap is blacklisted for the rest of the month through OmniRoute's own blacklist rule, so the gateway itself
explains why it was skipped; over the monthly cap for everything, requests stop until the month turns.

State: <STATE_DIR>/assimilis-omniroute.json (ASSIMILIS_OMNIROUTE_DIR overrides the folder).

Ops: state, prices, provider_add, provider_edit, provider_delete, provider_move, strategy, settings, send, compress,
log_clear.
"""
from __future__ import annotations

import ipaddress
import json
import os
import re
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from api import omniroute as omni

MAX_PROVIDERS = 30
MAX_LOG = 50
MAX_MESSAGE = 60_000
MAX_SYSTEM = 20_000
MAX_COMPRESS = 200_000
KINDS = ("openai", "anthropic", "local")
INTENSITIES = ("lite", "full", "ultra")
SELF_ID = "assimilis"
_KEY_ENV = re.compile(r"^[A-Z][A-Z0-9_]{2,63}$")
_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
# Names a provider's key variable may not take: the server's own secrets aren't for sending to an outside provider.
_KEY_ENV_DENY = re.compile(r"(PASSWORD|SECRET_KEY|SESSION|COOKIE|TOKEN_SIGNING|ASSIMILIS_|HERMES_|DEVICE)", re.I)

_lock = threading.RLock()


class CardError(Exception):
    pass


# --- The store ---------------------------------------------------------------------------------------------------

def _path() -> Path:
    folder = os.environ.get("ASSIMILIS_OMNIROUTE_DIR")
    if folder:
        return Path(folder) / "assimilis-omniroute.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-omniroute.json"


def _self_provider() -> dict:
    return {"id": SELF_ID, "kind": "local", "base_url": omni.ASSIMILIS_BASE, "model": "world", "key_env": "",
            "cost_in": 0.0, "cost_out": 0.0, "cap": None, "price_from": "", "builtin": True}


def _empty() -> dict:
    return {"providers": [_self_provider()],
            "strategy": {"blacklist": [], "whitelist": [], "costPriority": False, "latencyAware": False,
                         "cooldownFailures": 2, "cooldownSeconds": 30, "fallbackChain": []},
            "settings": {"monthly_cap": None, "compress": False, "intensity": "lite"},
            "spend": {}, "log": []}


def _read() -> dict:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    base = _empty()
    for k, v in base.items():
        data.setdefault(k, v)
    for k, v in base["strategy"].items():
        data["strategy"].setdefault(k, v)
    for k, v in base["settings"].items():
        data["settings"].setdefault(k, v)
    if not any(p.get("id") == SELF_ID for p in data["providers"]):
        data["providers"].append(_self_provider())
    return data


def _write(data: dict) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(f".{uuid.uuid4().hex[:6]}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def _month(at: float | None = None) -> str:
    return time.strftime("%Y-%m", time.gmtime(at if at is not None else time.time()))


# --- Checking what the owner types -------------------------------------------------------------------------------

def _text(raw, limit: int, what: str, need: bool = False) -> str:
    s = str(raw if raw is not None else "").replace("\x00", "").strip()
    if need and not s:
        raise CardError(f"{what} is empty")
    if len(s) > limit:
        raise CardError(f"{what} is longer than {limit:,} characters")
    return s


def _money(raw, what: str):
    if raw in (None, ""):
        return None
    try:
        v = float(raw)
    except (TypeError, ValueError):
        raise CardError(f"{what} isn't a number") from None
    if not (0 <= v <= 1_000_000):
        raise CardError(f"{what} must be between 0 and 1,000,000")
    return round(v, 6)


def check_address(kind: str, raw) -> str:
    """The provider's address. Outside providers (openai, anthropic kinds) must be https and must not name a private
    or loopback address; a local provider (an Ollama or LM Studio on this server or the owner's own network) may."""
    url = _text(raw, 300, "The address", need=True).rstrip("/")
    try:
        parts = urlsplit(url)
    except ValueError:
        raise CardError("That address can't be read") from None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise CardError("The address must start with https:// (or http:// for a local provider)")
    if parts.username or parts.password:
        raise CardError("Put the key in a server setting (key_env), not in the address")
    if parts.query or parts.fragment:
        raise CardError("The address can't have a ? or # part")
    if url == omni.ASSIMILIS_BASE:
        raise CardError("That address is the server's own model, which is already in the list")
    if kind == "local":
        return url
    if parts.scheme != "https":
        raise CardError("An outside provider's address must start with https://")
    host = parts.hostname.lower()
    if host in ("localhost",) or host.endswith((".localhost", ".local", ".internal", ".lan")):
        raise CardError("That's a local address; choose the local kind for a model on this server or your network")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return url
    if not ip.is_global:
        raise CardError("That's a private address; choose the local kind for a model on your own network")
    return url


def _key_env(raw) -> str:
    name = _text(raw, 64, "The key setting").upper()
    if not name:
        return ""
    if not _KEY_ENV.match(name):
        raise CardError("The key setting is the name of an environment variable, like OPENROUTER_API_KEY")
    if _KEY_ENV_DENY.search(name):
        raise CardError("That variable holds one of the server's own secrets, so it can't be sent to a provider")
    return name


def _price_lookup(price_from: str, model: str) -> tuple[float | None, float | None]:
    """OmniRoute's price for a model: price_from names the table's provider ("openai", "anthropic", "openrouter"...)."""
    table = omni.prices()
    row = (table.get(price_from) or {}).get(model) if price_from else None
    if not isinstance(row, dict):
        return None, None
    return (float(row["input"]) if isinstance(row.get("input"), (int, float)) else None,
            float(row["output"]) if isinstance(row.get("output"), (int, float)) else None)


def _provider_fields(body: dict, old: dict | None = None) -> dict:
    old = old or {}
    kind = str(body.get("kind", old.get("kind", "openai")))
    if kind not in KINDS:
        raise CardError("The kind is openai (any OpenAI-compatible API), anthropic, or local")
    out = {"kind": kind,
           "base_url": check_address(kind, body.get("base_url", old.get("base_url"))),
           "model": _text(body.get("model", old.get("model")), 120, "The model", need=True),
           "key_env": _key_env(body.get("key_env", old.get("key_env", ""))),
           "price_from": _text(body.get("price_from", old.get("price_from", "")), 40, "The price table's provider"),
           "cost_in": _money(body.get("cost_in", old.get("cost_in")), "The input price"),
           "cost_out": _money(body.get("cost_out", old.get("cost_out")), "The output price"),
           "cap": _money(body.get("cap", old.get("cap")), "The monthly cap")}
    if out["price_from"] and (out["cost_in"] is None or out["cost_out"] is None or "price_from" in body):
        cin, cout = _price_lookup(out["price_from"], out["model"])
        if cin is None:
            raise CardError(f"OmniRoute's price table has no {out['model']} under {out['price_from']}")
        if out["cost_in"] is None or "price_from" in body:
            out["cost_in"] = cin
        if out["cost_out"] is None or "price_from" in body:
            out["cost_out"] = cout
    return out


# --- What the card shows -----------------------------------------------------------------------------------------

def _public(data: dict) -> dict:
    month = _month()
    spent = data["spend"].get(month, {})
    providers = []
    for p in data["providers"]:
        providers.append({k: p.get(k) for k in ("id", "kind", "base_url", "model", "key_env", "price_from",
                                                  "cost_in", "cost_out", "cap", "builtin")}
                         | {"key_set": bool(p.get("key_env") and os.environ.get(p["key_env"])),
                            "spent": round(spent.get(p["id"], 0.0), 6)})
    return {"providers": providers, "strategy": data["strategy"], "settings": data["settings"],
            "month": month, "spent": round(sum(spent.values()), 6), "log": data["log"][-MAX_LOG:][::-1],
            "source": {"repo": omni.SOURCE["repo"], "commit": omni.SOURCE["commit"][:12]},
            "node": bool(omni.node_path())}


def _strategy_for(data: dict) -> dict:
    """The card's strategy as OmniRoute's `strategy:` block, with every provider over its cap added to the blacklist."""
    s = data["strategy"]
    month = _month()
    spent = data["spend"].get(month, {})
    capped = [p["id"] for p in data["providers"] if p.get("cap") is not None and spent.get(p["id"], 0.0) >= p["cap"]]
    ids = {p["id"] for p in data["providers"]}
    out = {"blacklist": sorted({*[i for i in s["blacklist"] if i in ids], *capped}),
           "whitelist": [i for i in s["whitelist"] if i in ids],
           "costPriority": bool(s["costPriority"]),
           "latencyAware": {"enabled": bool(s["latencyAware"])},
           "cooldown": {"consecutiveFailures": int(s["cooldownFailures"]), "cooldownMs": int(s["cooldownSeconds"]) * 1000},
           "fallbackChain": [i for i in s["fallbackChain"] if i in ids]}
    return {k: v for k, v in out.items() if v not in ([], None)}


def _for_worker(p: dict) -> dict:
    out = {"id": p["id"], "kind": p["kind"], "baseUrl": p["base_url"], "model": p["model"]}
    if p.get("key_env"):
        key = os.environ.get(p["key_env"], "")
        if key:
            out["apiKey"] = key
    if p.get("cost_in") is not None:
        out["costPer1MInput"] = float(p["cost_in"])
    return out


# --- The server's own model as a provider ------------------------------------------------------------------------

def _flatten(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    return ""


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text) + 3) // 4)


def _self_model(llm):
    def answer(body: dict):
        messages = [m for m in body.get("messages") or [] if isinstance(m, dict)]
        system = "\n\n".join(_flatten(m.get("content")) for m in messages if m.get("role") == "system").strip()
        turns = [m for m in messages if m.get("role") != "system"]
        if len(turns) <= 1:
            user = _flatten(turns[0].get("content")) if turns else ""
        else:
            user = "\n\n".join(f"{m.get('role', 'user').upper()}: {_flatten(m.get('content'))}" for m in turns)
        try:
            text = str(llm(system or "You are a helpful assistant.", user) or "").strip()
        except Exception as e:  # the model's own failure is a provider failure, so the chain moves on
            return 502, {"error": {"message": f"The server's own model failed: {str(e)[:200]}", "type": "server_error"}}
        if not text:
            return 502, {"error": {"message": "The server's own model gave no answer", "type": "server_error"}}
        prompt = system + "\n" + user
        return 200, {"id": f"chatcmpl-{uuid.uuid4().hex[:12]}", "object": "chat.completion", "model": "assimilis/world",
                     "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
                     "usage": {"prompt_tokens": _estimate_tokens(prompt), "completion_tokens": _estimate_tokens(text),
                               "estimated": True}}
    return answer


def _reply_text(body: dict) -> str:
    try:
        choice = (body.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        return _flatten(msg.get("content"))
    except (AttributeError, IndexError, TypeError):
        pass
    try:   # an Anthropic-shaped answer
        return "".join(c.get("text", "") for c in body.get("content") or [] if isinstance(c, dict))
    except (AttributeError, TypeError):
        return ""


def _usage(body: dict) -> tuple[int, int]:
    u = body.get("usage") or {}
    return (int(u.get("prompt_tokens") or u.get("input_tokens") or 0),
            int(u.get("completion_tokens") or u.get("output_tokens") or 0))


def send(body: dict, llm) -> dict:
    message = _text(body.get("message"), MAX_MESSAGE, "The message", need=True)
    system = _text(body.get("system"), MAX_SYSTEM, "The system prompt")
    with _lock:
        data = _read()
        month = _month()
        cap = data["settings"].get("monthly_cap")
        spent = sum(data["spend"].get(month, {}).values())
        if cap is not None and spent >= cap:
            raise CardError(f"This month's spend (${spent:.4f}) has reached the cap (${cap:.2f}); raise it or wait for next month")
        pin = str(body.get("pin") or "").strip() or None
        if pin and pin not in {p["id"] for p in data["providers"]}:
            raise CardError("There's no provider with that name")
        providers = [_for_worker(p) for p in data["providers"]]
        strategy = _strategy_for(data)
        compress = ({"enabled": True, "intensity": data["settings"].get("intensity", "lite")}
                    if data["settings"].get("compress") else None)
        by_id = {p["id"]: p for p in data["providers"]}
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": message}]
    started = time.time()
    try:
        out = omni.route(providers, strategy, {"messages": messages}, pin=pin, compress=compress, on_model=_self_model(llm))
    except omni.OmniRouteError as e:
        raise CardError(str(e)) from None
    answered = next((a["provider"] for a in reversed(out.get("attempts") or []) if 200 <= int(a.get("status") or 0) < 300), None)
    tin, tout = _usage(out.get("body") or {}) if answered else (0, 0)
    cost = 0.0
    if answered and answered in by_id:
        p = by_id[answered]
        cost = round(tin * float(p.get("cost_in") or 0) / 1e6 + tout * float(p.get("cost_out") or 0) / 1e6, 8)
    reply = _reply_text(out.get("body") or {}) if answered else ""
    error = "" if answered else str(((out.get("body") or {}).get("error") or {}).get("message") or "No provider answered")
    entry = {"at": int(started), "ms": int((time.time() - started) * 1000), "status": out.get("status"),
             "provider": answered or "", "decision": out.get("decision") or "", "attempts": out.get("attempts") or [],
             "tokens": [tin, tout], "cost": cost, "prompt": message[:200], "reply": reply[:1500], "error": error[:300],
             "compression": ((out.get("compression") or {}).get("stats") or {}).get("savingsPercent")
             if (out.get("compression") or {}).get("compressed") else None}
    with _lock:
        data = _read()
        if answered and cost:
            month_spend = data["spend"].setdefault(_month(started), {})
            month_spend[answered] = round(month_spend.get(answered, 0.0) + cost, 8)
        data["log"] = (data["log"] + [entry])[-MAX_LOG:]
        _write(data)
        return {"ok": bool(answered), "entry": entry, "reply": reply, "state": _public(data)}


# --- The ops -----------------------------------------------------------------------------------------------------

def _find(data: dict, pid) -> dict:
    for p in data["providers"]:
        if p["id"] == pid:
            return p
    raise CardError("There's no provider with that name")


def _ids(raw, data: dict) -> list:
    ids = {p["id"] for p in data["providers"]}
    if not isinstance(raw, list):
        raise CardError("Give a list of provider names")
    out = []
    for i in raw:
        i = str(i)
        if i not in ids:
            raise CardError(f"There's no provider called {i}")
        if i not in out:
            out.append(i)
    return out


def _op(op: str, body: dict, llm) -> dict:
    if op == "send":
        return send(body, llm)
    if op == "compress":
        text = _text(body.get("text"), MAX_COMPRESS, "The text", need=True)
        intensity = body.get("intensity") if body.get("intensity") in INTENSITIES else "lite"
        try:
            out = omni.compress({"messages": [{"role": "user", "content": text}]}, intensity=intensity)
        except omni.OmniRouteError as e:
            raise CardError(str(e)) from None
        return {"compressed": out["compressed"], "text": _flatten(out["body"]["messages"][0].get("content")),
                "stats": out["stats"]}
    if op == "prices":
        q = _text(body.get("q"), 80, "The search").lower()
        rows = []
        for prov, models in omni.prices().items():
            for model, row in models.items():
                if isinstance(row, dict) and (not q or q in model.lower() or q == prov.lower()):
                    rows.append({"provider": prov, "model": model, "input": row.get("input"), "output": row.get("output")})
        rows.sort(key=lambda r: (r["model"], r["provider"]))
        return {"rows": rows[:60], "total": len(rows)}
    with _lock:
        data = _read()
        if op == "state":
            return _public(data)
        if op == "provider_add":
            if len(data["providers"]) >= MAX_PROVIDERS:
                raise CardError(f"The card holds at most {MAX_PROVIDERS} providers")
            pid = _text(body.get("id"), 40, "The name", need=True).lower()
            if not _ID.match(pid):
                raise CardError("A provider's name is lower-case letters, digits, - and _ (it's used in model names)")
            if any(p["id"] == pid for p in data["providers"]):
                raise CardError("There's already a provider with that name")
            data["providers"].append({"id": pid, **_provider_fields(body), "builtin": False})
        elif op == "provider_edit":
            p = _find(data, body.get("id"))
            if p.get("builtin"):
                cap = _money(body.get("cap"), "The monthly cap")
                p["cap"] = cap
            else:
                p.update(_provider_fields(body, p))
        elif op == "provider_delete":
            p = _find(data, body.get("id"))
            if p.get("builtin"):
                raise CardError("The server's own model stays; blacklist it to keep requests off it")
            data["providers"] = [x for x in data["providers"] if x["id"] != p["id"]]
            s = data["strategy"]
            for k in ("blacklist", "whitelist", "fallbackChain"):
                s[k] = [i for i in s[k] if i != p["id"]]
        elif op == "provider_move":
            p = _find(data, body.get("id"))
            i = data["providers"].index(p)
            j = max(0, min(len(data["providers"]) - 1, i + (-1 if body.get("dir") == "up" else 1)))
            data["providers"].insert(j, data["providers"].pop(i))
        elif op == "strategy":
            s = data["strategy"]
            for k in ("blacklist", "whitelist", "fallbackChain"):
                if k in body:
                    s[k] = _ids(body[k], data)
            for k in ("costPriority", "latencyAware"):
                if k in body:
                    s[k] = bool(body[k])
            if "cooldownFailures" in body:
                s["cooldownFailures"] = max(1, min(20, int(body["cooldownFailures"] or 2)))
            if "cooldownSeconds" in body:
                s["cooldownSeconds"] = max(1, min(3600, int(body["cooldownSeconds"] or 30)))
        elif op == "settings":
            st = data["settings"]
            if "monthly_cap" in body:
                st["monthly_cap"] = _money(body["monthly_cap"], "The monthly cap")
            if "compress" in body:
                st["compress"] = bool(body["compress"])
            if "intensity" in body:
                if body["intensity"] not in INTENSITIES:
                    raise CardError("The compression strength is lite, full or ultra")
                st["intensity"] = body["intensity"]
        elif op == "log_clear":
            data["log"] = []
        else:
            raise CardError(f"Unknown op: {op}")
        _write(data)
        return _public(data)


def handle(body, llm=None) -> tuple[dict, int]:
    body = body if isinstance(body, dict) else {}
    op = str(body.get("op") or "state")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "omniroute"})
    try:
        return _op(op, body, llm or (lambda s, u: "")), 200
    except CardError as e:
        return {"error": str(e)}, 400
    except (ValueError, TypeError) as e:
        return {"error": f"That couldn't be read: {str(e)[:200]}"}, 400
    except omni.OmniRouteError as e:
        return {"error": str(e)}, 503
