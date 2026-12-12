"""Multi-OAuth Account Pool for Assimilis V4.

Allows connecting and running MULTIPLE simultaneous OAuth accounts across:
  * Google Antigravity (`antigravity`) — each account gets an isolated profile home
    under `<HERMES_HOME>/oauth-profiles/antigravity/<id>/` so multiple agents can run
    different Antigravity OAuth accounts concurrently without colliding.
  * Anthropic / Claude (`anthropic`) — multiple Claude OAuth / setup-token / CLI-linked
    accounts persisted in Hermes `auth.json` `credential_pool.anthropic`.
  * OpenAI ChatGPT / Codex (`openai-codex`) — multiple ChatGPT OAuth device-code
    accounts persisted in Hermes `auth.json` `credential_pool.openai-codex`.

Browser responses NEVER include raw access_token, refresh_token, or id_token values.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import re
import secrets
import shutil
import stat
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from api import oauth as base_oauth

logger = logging.getLogger(__name__)

SUPPORTED_PROVIDERS = ("antigravity", "anthropic", "openai-codex")
PROVIDER_META: dict[str, dict[str, Any]] = {
    "antigravity": {
        "id": "antigravity",
        "label": "Antigravity OAuth",
        "short": "Antigravity",
        "badge": "AGY",
        "accent": "#00e5ff",
        "login_mode": "pkce_code",
        "description": "Google Antigravity OAuth accounts (Gemini 4, Claude via Antigravity, GPT-OSS).",
    },
    "anthropic": {
        "id": "anthropic",
        "label": "Claude OAuth",
        "short": "Claude",
        "badge": "CLD",
        "accent": "#f59e0b",
        "login_mode": "token_or_cli",
        "description": "Anthropic / Claude Pro & Max OAuth accounts (setup-token or Claude Code link).",
    },
    "openai-codex": {
        "id": "openai-codex",
        "label": "ChatGPT / Codex OAuth",
        "short": "ChatGPT",
        "badge": "GPT",
        "accent": "#10b981",
        "login_mode": "device_code",
        "description": "ChatGPT Plus/Pro & Codex OAuth accounts via OpenAI device-code sign-in.",
    },
}

STRATEGIES = ("round_robin", "least_used", "fill_first")

_LOCK = threading.Lock()
_RR_CURSORS: dict[str, int] = {}
_INFLIGHT: dict[str, int] = {}
_ADD_FLOWS: dict[str, dict[str, Any]] = {}
_ADD_FLOWS_LOCK = threading.Lock()

# Account-qualified model ref syntax: @provider#account_id:model
_QUALIFIED_RE = re.compile(r"^@([a-z0-9._-]+)#([A-Za-z0-9._-]+):(.+)$")


def normalize_provider(raw: str) -> str:
    p = str(raw or "").strip().lower()
    if p in ("antigravity", "agy", "google-antigravity"):
        return "antigravity"
    if p in ("anthropic", "claude", "claude-code", "claude-oauth"):
        return "anthropic"
    if p in ("openai-codex", "codex", "chatgpt", "chatgpt-oauth", "openai"):
        return "openai-codex"
    return p


def parse_account_qualified_model(model_ref: str) -> tuple[str, str, str]:
    """Parse `@provider#account_id:model` -> `(clean_model_ref, provider, account_id)`.

    Plain models (`@provider:model` or `model`) return `(model_ref, "", "")`.
    """
    raw = str(model_ref or "").strip()
    m = _QUALIFIED_RE.match(raw)
    if not m:
        return raw, "", ""
    prov, acct_id, bare = m.group(1), m.group(2), m.group(3)
    return f"@{prov}:{bare}", normalize_provider(prov), acct_id


def format_account_qualified_model(provider: str, account_id: str, bare_model: str) -> str:
    prov = normalize_provider(provider)
    bare = str(bare_model or "").strip()
    if bare.startswith("@") and ":" in bare:
        bare = bare.split(":", 1)[1]
    acct = str(account_id or "").strip()
    if not acct or acct == "auto":
        return f"@{prov}:{bare}"
    return f"@{prov}#{acct}:{bare}"


def _hermes_home() -> Path:
    env_home = os.environ.get("HERMES_HOME", "").strip()
    if env_home:
        return Path(env_home)
    try:
        return base_oauth._get_active_hermes_home()
    except Exception:
        return Path.home() / ".hermes"


def _auth_path(home: Path | None = None) -> Path:
    return (home or _hermes_home()) / "auth.json"


def _meta_path(home: Path | None = None) -> Path:
    return (home or _hermes_home()) / "oauth_pool_meta.json"


def _profiles_root(home: Path | None = None) -> Path:
    return (home or _hermes_home()) / "oauth-profiles" / "antigravity"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _jwt_claims(token: str) -> dict[str, Any]:
    try:
        parts = str(token or "").split(".")
        if len(parts) < 2:
            return {}
        seg = parts[1]
        padded = seg + "=" * (-len(seg) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _extract_email(entry: dict[str, Any]) -> str:
    if entry.get("email"):
        return str(entry["email"]).strip()
    for field in ("id_token", "access_token"):
        claims = _jwt_claims(str(entry.get(field) or ""))
        email = claims.get("email") or (claims.get("https://api.openai.com/profile") or {}).get("email")
        if email:
            return str(email).strip()
    return ""


def _read_meta(home: Path | None = None) -> dict[str, Any]:
    p = _meta_path(home)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {"strategy": "round_robin", "accounts": {}}


def _write_meta(data: dict[str, Any], home: Path | None = None) -> None:
    p = _meta_path(home)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(f"{p.name}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    tmp.replace(p)


def _read_auth(home: Path | None = None) -> dict[str, Any]:
    return base_oauth._read_auth_json(_auth_path(home))


def _write_auth(data: dict[str, Any], home: Path | None = None) -> None:
    base_oauth._write_auth_json(data, _auth_path(home))


def _ensure_primary_antigravity_synced(auth: dict[str, Any], home: Path) -> bool:
    """Import the host's primary Antigravity CLI account (Linux `antigravity-oauth-token` or
    Windows/macOS `~/.gemini/google_accounts.json`) into `credential_pool.antigravity`
    if not already tracked, without overwriting extra accounts."""
    token_file = Path.home() / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
    access = ""
    refresh = ""
    id_token = ""
    expiry = ""
    email = ""
    if token_file.exists():
        try:
            raw = json.loads(token_file.read_text(encoding="utf-8"))
        except Exception:
            return False
        tok = raw.get("token") if isinstance(raw.get("token"), dict) else {}
        access = str(tok.get("access_token") or "").strip()
        refresh = str(tok.get("refresh_token") or "").strip()
        id_token = str(raw.get("id_token") or "").strip()
        expiry = tok.get("expiry") or ""
        if not (access or refresh or id_token):
            return False
        email = _extract_email({"id_token": id_token, "access_token": access})
    else:
        gacct = Path.home() / ".gemini" / "google_accounts.json"
        if not gacct.is_file():
            return False
        try:
            gdata = json.loads(gacct.read_text(encoding="utf-8"))
            email = str((gdata or {}).get("active") or "").strip()
        except Exception:
            email = ""
        if not email:
            return False
    pool = auth.setdefault("credential_pool", {})
    entries = pool.setdefault("antigravity", [])
    if not isinstance(entries, list):
        entries = []
        pool["antigravity"] = entries
    for e in entries:
        if not isinstance(e, dict):
            continue
        if e.get("id") == "agy-primary" or (email and _extract_email(e).lower() == email.lower()):
            if access and not e.get("access_token"):
                e["access_token"] = access
            if refresh and not e.get("refresh_token"):
                e["refresh_token"] = refresh
            if id_token and not e.get("id_token"):
                e["id_token"] = id_token
            if email and not e.get("email"):
                e["email"] = email
            if expiry and not e.get("expiry"):
                e["expiry"] = expiry
            return False
    entries.insert(0, {
        "id": "agy-primary",
        "label": f"Antigravity ({email})" if email else "Antigravity Primary",
        "email": email,
        "auth_type": "oauth",
        "priority": 0,
        "source": "host_cli_primary",
        "access_token": access,
        "refresh_token": refresh,
        "id_token": id_token,
        "expiry": expiry,
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
    })
    return True


def _account_status(entry: dict[str, Any], acct_meta: dict[str, Any]) -> tuple[str, str]:
    now = time.time()
    if acct_meta.get("parked"):
        return "parked", "Paused by owner"
    cooldown = float(entry.get("cooldown_until") or acct_meta.get("cooldown_until") or 0)
    if cooldown > now:
        mins = max(1, int((cooldown - now) / 60))
        reason = str(entry.get("last_error") or acct_meta.get("last_error") or "rate_limited")
        return "rate_limited", f"Cooldown ({mins}m left · {reason[:60]})"
    status_hint = str(entry.get("status") or "").lower()
    if "auth_failed" in status_hint or "expired" in status_hint:
        return "auth_error", str(entry.get("last_error") or "Re-authentication needed")
    has_secret = bool(
        entry.get("access_token")
        or entry.get("refresh_token")
        or entry.get("api_key")
        or entry.get("token")
        or entry.get("source") in ("claude_code_linked", "host_cli_primary")
    )
    if not has_secret:
        return "auth_error", "No credential token stored"
    return "ready", "Connected and ready"


def _public_account(provider: str, entry: dict[str, Any], meta: dict[str, Any], index: int) -> dict[str, Any]:
    aid = str(entry.get("id") or f"{provider}-{index}")
    acct_meta = (meta.get("accounts") or {}).get(aid) or {}
    email = _extract_email(entry) or str(acct_meta.get("email") or "")
    auth_type = str(entry.get("auth_type") or ("oauth" if entry.get("access_token") or entry.get("refresh_token") or entry.get("source") == "claude_code_linked" else "api_key"))
    status, detail = _account_status(entry, acct_meta)
    label = str(acct_meta.get("label") or entry.get("label") or "").strip()
    if not label:
        base_lbl = PROVIDER_META.get(provider, {}).get("short", provider)
        label = f"{base_lbl} #{index + 1}" + (f" ({email})" if email else "")
    return {
        "id": aid,
        "provider": provider,
        "provider_label": PROVIDER_META.get(provider, {}).get("label", provider),
        "badge": PROVIDER_META.get(provider, {}).get("badge", provider[:3].upper()),
        "accent": PROVIDER_META.get(provider, {}).get("accent", "#94a3b8"),
        "label": label,
        "email": email,
        "auth_type": auth_type,
        "source": str(entry.get("source") or ""),
        "status": status,
        "detail": detail,
        "parked": bool(acct_meta.get("parked")),
        "priority": int(acct_meta.get("priority", entry.get("priority", index))),
        "total_uses": int(acct_meta.get("total_uses", 0)),
        "last_used": acct_meta.get("last_used") or "",
        "active_requests": int(_INFLIGHT.get(aid, 0)),
        "cooldown_until": float(entry.get("cooldown_until") or acct_meta.get("cooldown_until") or 0),
        "created_at": str(entry.get("created_at") or ""),
    }


def list_pool(home: Path | None = None) -> dict[str, Any]:
    """Return all multi-OAuth accounts grouped by provider + strategy + per-agent assignments."""
    h = home or _hermes_home()
    with _LOCK:
        auth = _read_auth(h)
        changed = _ensure_primary_antigravity_synced(auth, h)
        if changed:
            try:
                _write_auth(auth, h)
            except Exception:
                pass
        meta = _read_meta(h)

    pool_map = auth.get("credential_pool") if isinstance(auth.get("credential_pool"), dict) else {}
    providers_out: dict[str, dict[str, Any]] = {}
    all_accounts: list[dict[str, Any]] = []

    for pid in SUPPORTED_PROVIDERS:
        raw_entries = pool_map.get(pid) if isinstance(pool_map.get(pid), list) else []
        accts = [
            _public_account(pid, e, meta, idx)
            for idx, e in enumerate(raw_entries)
            if isinstance(e, dict)
        ]
        accts.sort(key=lambda a: (a["parked"], a["priority"], a["id"]))
        ready_count = sum(1 for a in accts if a["status"] == "ready")
        oauth_count = sum(1 for a in accts if a["auth_type"] == "oauth")
        providers_out[pid] = {
            **PROVIDER_META[pid],
            "accounts": accts,
            "total": len(accts),
            "oauth_count": oauth_count,
            "ready_count": ready_count,
        }
        all_accounts.extend(accts)

    agent_assignments: dict[str, Any] = {}
    try:
        from api import agent_models
        agent_assignments = agent_models.load().get("agents") or {}
    except Exception:
        pass

    return {
        "ok": True,
        "strategy": str(meta.get("strategy") or "round_robin"),
        "strategies": list(STRATEGIES),
        "providers": providers_out,
        "accounts": all_accounts,
        "summary": {
            "total_accounts": len(all_accounts),
            "ready_accounts": sum(1 for a in all_accounts if a["status"] == "ready"),
            "oauth_accounts": sum(1 for a in all_accounts if a["auth_type"] == "oauth"),
            "by_provider": {pid: providers_out[pid]["total"] for pid in SUPPORTED_PROVIDERS},
        },
        "agent_assignments": agent_assignments,
    }


def _find_entry(auth: dict[str, Any], provider: str, account_id: str) -> dict[str, Any] | None:
    pool = auth.get("credential_pool") if isinstance(auth.get("credential_pool"), dict) else {}
    entries = pool.get(provider) if isinstance(pool.get(provider), list) else []
    for e in entries:
        if isinstance(e, dict) and str(e.get("id") or "") == account_id:
            return e
    return None


def select_account(
    provider: str,
    *,
    preferred_account_id: str = "",
    agent_id: str = "",
    home: Path | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Select `(raw_entry, public_summary)` for a provider, honoring explicit pinning or pool strategy."""
    pid = normalize_provider(provider)
    h = home or _hermes_home()
    with _LOCK:
        auth = _read_auth(h)
        if pid == "antigravity" and _ensure_primary_antigravity_synced(auth, h):
            try:
                _write_auth(auth, h)
            except Exception:
                pass
        meta = _read_meta(h)
        pool = auth.get("credential_pool") if isinstance(auth.get("credential_pool"), dict) else {}
        raw_entries = [e for e in (pool.get(pid) or []) if isinstance(e, dict)]
        if not raw_entries:
            return None, None

        # Explicit pinned account
        pref = str(preferred_account_id or "").strip()
        if pref and pref != "auto":
            for idx, e in enumerate(raw_entries):
                if str(e.get("id") or "") == pref:
                    pub = _public_account(pid, e, meta, idx)
                    return dict(e), pub

        # Filter healthy candidates
        candidates: list[tuple[dict[str, Any], dict[str, Any]]] = []
        for idx, e in enumerate(raw_entries):
            pub = _public_account(pid, e, meta, idx)
            if pub["status"] == "ready":
                candidates.append((e, pub))
        if not candidates:
            # Fall back to any non-parked account
            for idx, e in enumerate(raw_entries):
                pub = _public_account(pid, e, meta, idx)
                if not pub["parked"]:
                    candidates.append((e, pub))
        if not candidates:
            pub0 = _public_account(pid, raw_entries[0], meta, 0)
            return dict(raw_entries[0]), pub0

        strategy = str(meta.get("strategy") or "round_robin")
        if strategy == "fill_first":
            candidates.sort(key=lambda pair: (pair[1]["priority"], pair[1]["id"]))
            chosen_raw, chosen_pub = candidates[0]
        elif strategy == "least_used":
            candidates.sort(key=lambda pair: (pair[1]["active_requests"], pair[1]["total_uses"], pair[1]["priority"]))
            chosen_raw, chosen_pub = candidates[0]
        else:  # round_robin
            cur = _RR_CURSORS.get(pid, 0) % len(candidates)
            _RR_CURSORS[pid] = (cur + 1) % len(candidates)
            chosen_raw, chosen_pub = candidates[cur]

        return dict(chosen_raw), chosen_pub


def record_account_usage(
    account_id: str,
    *,
    delta_inflight: int = 0,
    completed: bool = False,
    rate_limit_seconds: float = 0.0,
    error: str = "",
    home: Path | None = None,
) -> None:
    if not account_id:
        return
    h = home or _hermes_home()
    with _LOCK:
        if delta_inflight:
            _INFLIGHT[account_id] = max(0, _INFLIGHT.get(account_id, 0) + delta_inflight)
        if completed or rate_limit_seconds > 0 or error:
            meta = _read_meta(h)
            accts = meta.setdefault("accounts", {})
            rec = accts.setdefault(account_id, {})
            if completed:
                rec["total_uses"] = int(rec.get("total_uses", 0)) + 1
                rec["last_used"] = _now_iso()
                rec.pop("cooldown_until", None)
                rec.pop("last_error", None)
            if rate_limit_seconds > 0:
                rec["cooldown_until"] = time.time() + rate_limit_seconds
                rec["last_error"] = error[:180] or "rate_limited"
            elif error:
                rec["last_error"] = error[:180]
            try:
                _write_meta(meta, h)
            except Exception:
                pass


def _refresh_antigravity_entry(entry: dict[str, Any], home: Path) -> dict[str, Any]:
    """Refresh an Antigravity Google OAuth entry if nearing expiry."""
    refresh_token = str(entry.get("refresh_token") or "").strip()
    if not refresh_token:
        return entry
    expiry_str = str(entry.get("expiry") or "").strip()
    if expiry_str:
        try:
            exp_dt = datetime.fromisoformat(expiry_str.split(".")[0].replace("Z", "+00:00"))
            if exp_dt - datetime.now(timezone.utc) > timedelta(minutes=10):
                return entry
        except Exception:
            pass
    try:
        payload = urllib.parse.urlencode({
            "client_id": base_oauth.ANTIGRAVITY_CLIENT_ID,
            "client_secret": base_oauth.ANTIGRAVITY_CLIENT_SECRET,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }).encode("utf-8")
        req = urllib.request.Request(
            base_oauth.ANTIGRAVITY_TOKEN_URL,
            data=payload,
            method="POST",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            new_tok = json.loads(resp.read().decode("utf-8"))
        access = str(new_tok.get("access_token") or "").strip()
        if access:
            expires_in = int(new_tok.get("expires_in") or 3599)
            now_dt = datetime.now(timezone.utc)
            entry["access_token"] = access
            entry["expiry"] = (now_dt + timedelta(seconds=expires_in)).isoformat().replace("+00:00", "Z")
            if new_tok.get("id_token"):
                entry["id_token"] = new_tok["id_token"]
            entry["last_refresh"] = _now_iso()
            with _LOCK:
                auth = _read_auth(home)
                stored = _find_entry(auth, "antigravity", str(entry.get("id") or ""))
                if stored is not None:
                    stored.update({
                        "access_token": entry["access_token"],
                        "expiry": entry["expiry"],
                        "id_token": entry.get("id_token", ""),
                        "last_refresh": entry["last_refresh"],
                        "updated_at": _now_iso(),
                    })
                    _write_auth(auth, home)
    except Exception as exc:
        logger.debug("Antigravity pool token refresh failed for %s: %s", entry.get("id"), exc)
    return entry


def prepare_antigravity_env(
    account_id: str = "",
    *,
    agent_id: str = "",
    home: Path | None = None,
) -> tuple[dict[str, str], dict[str, Any] | None]:
    """Return `(env_overrides, account_summary)` for running an Antigravity CLI turn
    on a specific OAuth account (using an isolated HOME when non-primary so N accounts
    run simultaneously without overwriting each other's token file)."""
    h = home or _hermes_home()
    raw, pub = select_account("antigravity", preferred_account_id=account_id, agent_id=agent_id, home=h)
    if not raw or not pub:
        return {}, None

    raw = _refresh_antigravity_entry(raw, h)
    aid = pub["id"]

    # Primary host CLI account uses normal HOME (fastest path, preserves existing CLI session caches)
    if aid == "agy-primary":
        try:
            base_oauth.refresh_antigravity_token_if_needed()
        except Exception:
            pass
        return {}, pub

    # Dedicated isolated profile HOME for additional Antigravity OAuth accounts
    safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", aid)[:64]
    prof_home = _profiles_root(h) / safe_id
    tok_dir = prof_home / ".gemini" / "antigravity-cli"
    tok_dir.mkdir(parents=True, exist_ok=True)
    tok_file = tok_dir / "antigravity-oauth-token"
    payload = {
        "token": {
            "access_token": raw.get("access_token", ""),
            "token_type": "Bearer",
            "refresh_token": raw.get("refresh_token", ""),
            "expiry": raw.get("expiry") or _now_iso(),
        },
        "auth_method": "google_oauth",
        "id_token": raw.get("id_token", ""),
    }
    tmp = tok_file.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    tmp.replace(tok_file)
    return {"HOME": str(prof_home)}, pub


# ── Multi-Account Add Flows (never overwrite existing accounts) ──────────────

def _append_pool_account(
    provider: str,
    entry: dict[str, Any],
    *,
    label: str = "",
    home: Path | None = None,
) -> dict[str, Any]:
    """Append (or update matching email) a credential entry in Hermes auth.json credential_pool."""
    pid = normalize_provider(provider)
    h = home or _hermes_home()
    now = _now_iso()
    email = _extract_email(entry)
    with _LOCK:
        auth = _read_auth(h)
        pool = auth.setdefault("credential_pool", {})
        entries = pool.setdefault(pid, [])
        if not isinstance(entries, list):
            entries = []
            pool[pid] = entries

        # Only update in-place if the EXACT same email is re-authing; otherwise ALWAYS append!
        matched = None
        if email:
            for existing in entries:
                if isinstance(existing, dict) and _extract_email(existing).lower() == email.lower():
                    matched = existing
                    break

        if matched is not None:
            matched.update({k: v for k, v in entry.items() if v is not None})
            matched["updated_at"] = now
            if email:
                matched["email"] = email
            if label:
                matched["label"] = label
            saved = matched
        else:
            short = PROVIDER_META.get(pid, {}).get("short", pid)
            aid = str(entry.get("id") or f"{pid.replace('-', '')}-{uuid.uuid4().hex[:10]}")
            next_prio = max((int(e.get("priority", 0)) for e in entries if isinstance(e, dict)), default=-1) + 1
            saved = {
                **entry,
                "id": aid,
                "email": email,
                "label": label or (f"{short} ({email})" if email else f"{short} #{len(entries) + 1}"),
                "priority": next_prio,
                "created_at": now,
                "updated_at": now,
            }
            entries.append(saved)

        auth["updated_at"] = now
        _write_auth(auth, h)

        meta = _read_meta(h)
        accts = meta.setdefault("accounts", {})
        rec = accts.setdefault(saved["id"], {})
        if label:
            rec["label"] = label
        if email:
            rec["email"] = email
        rec.pop("parked", None)
        rec.pop("cooldown_until", None)
        rec.pop("last_error", None)
        _write_meta(meta, h)

    base_oauth._invalidate_provider_state_caches(pid)
    try:
        from api import model_catalog
        model_catalog.invalidate()
    except Exception:
        pass
    return _public_account(pid, saved, meta, 0)


def start_add_account(body: dict[str, Any] | None, home: Path | None = None) -> dict[str, Any]:
    """Start an OAuth add-account flow for Antigravity, Claude, or ChatGPT/Codex.
    Always creates a fresh flow so users can connect 2, 3, 4+ accounts for the same provider."""
    b = body if isinstance(body, dict) else {}
    pid = normalize_provider(str(b.get("provider") or ""))
    if pid not in SUPPORTED_PROVIDERS:
        raise ValueError(f"Unsupported OAuth pool provider: {pid!r}. Use antigravity, anthropic, or openai-codex.")
    label = str(b.get("label") or "").strip()[:80]
    h = home or _hermes_home()
    flow_id = uuid.uuid4().hex

    if pid == "antigravity":
        auth_url, code_verifier, state = base_oauth._generate_google_oauth_url()
        # Force Google account chooser so the user can pick a DIFFERENT Google account!
        if "prompt=" in auth_url:
            auth_url = re.sub(r"prompt=[^&]+", "prompt=select_account+consent", auth_url)
        else:
            auth_url += "&prompt=select_account+consent"
        flow = {
            "flow_id": flow_id,
            "provider": "antigravity",
            "status": "pending",
            "label": label,
            "verification_uri": auth_url,
            "code_verifier": code_verifier,
            "state": state,
            "hermes_home": str(h),
            "expires_at": time.time() + 900,
            "created_at": time.time(),
        }
        with _ADD_FLOWS_LOCK:
            _ADD_FLOWS[flow_id] = flow
        return {
            "ok": True,
            "flow_id": flow_id,
            "provider": "antigravity",
            "login_mode": "pkce_code",
            "status": "pending",
            "verification_uri": auth_url,
            "instructions": (
                "1. Open the Google login link and choose the Google account to connect.\n"
                "2. After approving, copy the full redirect URL (or `code=` value) from your browser address bar.\n"
                "3. Paste it below and click Complete Connection."
            ),
        }

    if pid == "openai-codex":
        resp = base_oauth._request_codex_user_code()
        device_auth_id = str(resp.get("device_auth_id") or "").strip()
        user_code = str(resp.get("user_code") or "").strip()
        interval = max(3, int(resp.get("interval") or 5))
        if not device_auth_id or not user_code:
            raise RuntimeError("OpenAI Codex device auth did not return a user code")
        flow = {
            "flow_id": flow_id,
            "provider": "openai-codex",
            "status": "pending",
            "label": label,
            "device_auth_id": device_auth_id,
            "user_code": user_code,
            "verification_uri": base_oauth.CODEX_VERIFICATION_URI,
            "poll_interval_seconds": interval,
            "hermes_home": str(h),
            "expires_at": time.time() + 900,
            "created_at": time.time(),
        }
        with _ADD_FLOWS_LOCK:
            _ADD_FLOWS[flow_id] = flow
        threading.Thread(target=_codex_add_worker, args=(flow_id,), daemon=True).start()
        return {
            "ok": True,
            "flow_id": flow_id,
            "provider": "openai-codex",
            "login_mode": "device_code",
            "status": "pending",
            "verification_uri": base_oauth.CODEX_VERIFICATION_URI,
            "user_code": user_code,
            "poll_interval_seconds": interval,
            "instructions": (
                f"1. Open {base_oauth.CODEX_VERIFICATION_URI} (use an Incognito/private window to sign into an additional ChatGPT account).\n"
                f"2. Enter code: {user_code}\n"
                "3. Assimilis will detect authorization automatically and add the account to your pool."
            ),
        }

    # Anthropic / Claude OAuth — supports pasting a Claude OAuth setup-token (`sk-ant-oat01-...`)
    # from `claude setup-token` OR importing the local Claude Code OAuth credentials.
    flow = {
        "flow_id": flow_id,
        "provider": "anthropic",
        "status": "pending",
        "label": label,
        "hermes_home": str(h),
        "expires_at": time.time() + 900,
        "created_at": time.time(),
    }
    with _ADD_FLOWS_LOCK:
        _ADD_FLOWS[flow_id] = flow
    return {
        "ok": True,
        "flow_id": flow_id,
        "provider": "anthropic",
        "login_mode": "token_or_cli",
        "status": "pending",
        "instructions": (
            "1. Run `claude setup-token` on any machine signed into the Claude Pro/Max account you want to add.\n"
            "2. Paste the generated Claude OAuth token (`sk-ant-oat01-...`) below (or click Import Local Claude Code Credentials)."
        ),
    }


def _codex_add_worker(flow_id: str) -> None:
    while True:
        with _ADD_FLOWS_LOCK:
            flow = dict(_ADD_FLOWS.get(flow_id) or {})
        if not flow or flow.get("status") != "pending":
            return
        if float(flow.get("expires_at") or 0) <= time.time():
            with _ADD_FLOWS_LOCK:
                if flow_id in _ADD_FLOWS:
                    _ADD_FLOWS[flow_id]["status"] = "expired"
            return
        time.sleep(max(2, int(flow.get("poll_interval_seconds") or 5)))
        with _ADD_FLOWS_LOCK:
            live = dict(_ADD_FLOWS.get(flow_id) or {})
        if live.get("status") != "pending":
            return
        try:
            code_resp = base_oauth._poll_codex_authorization(
                str(live.get("device_auth_id") or ""),
                str(live.get("user_code") or ""),
            )
            if code_resp is None:
                continue
            auth_code = str(code_resp.get("authorization_code") or "").strip()
            verifier = str(code_resp.get("code_verifier") or "").strip()
            if not auth_code or not verifier:
                raise RuntimeError("Codex authorization response incomplete")
            tokens = base_oauth._exchange_codex_authorization(auth_code, verifier)
            access = str(tokens.get("access_token") or "").strip()
            refresh = str(tokens.get("refresh_token") or "").strip()
            id_token = str(tokens.get("id_token") or "").strip()
            if not access:
                raise RuntimeError("Codex token exchange returned no access_token")
            acct = _append_pool_account(
                "openai-codex",
                {
                    "auth_type": "oauth",
                    "source": "device_code_pool",
                    "access_token": access,
                    "refresh_token": refresh,
                    "id_token": id_token,
                    "last_refresh": _now_iso(),
                },
                label=str(live.get("label") or ""),
                home=Path(live["hermes_home"]),
            )
            with _ADD_FLOWS_LOCK:
                if flow_id in _ADD_FLOWS:
                    _ADD_FLOWS[flow_id]["status"] = "success"
                    _ADD_FLOWS[flow_id]["account"] = acct
                    _ADD_FLOWS[flow_id].pop("device_auth_id", None)
            return
        except Exception as exc:
            logger.warning("Codex pool add-account flow failed: %s", exc)
            with _ADD_FLOWS_LOCK:
                if flow_id in _ADD_FLOWS:
                    _ADD_FLOWS[flow_id]["status"] = "error"
                    _ADD_FLOWS[flow_id]["error"] = str(exc)[:200]
            return


def poll_add_account(flow_id: str) -> dict[str, Any]:
    fid = str(flow_id or "").strip()
    if not fid:
        raise ValueError("flow_id is required")
    with _ADD_FLOWS_LOCK:
        flow = dict(_ADD_FLOWS.get(fid) or {})
    if not flow:
        raise KeyError("OAuth add-account flow not found or expired")
    out: dict[str, Any] = {
        "ok": True,
        "flow_id": fid,
        "provider": flow.get("provider"),
        "status": flow.get("status", "pending"),
    }
    if flow.get("account"):
        out["account"] = flow["account"]
    if flow.get("error"):
        out["error"] = flow["error"]
    return out


def _extract_code_from_input(raw: str) -> str:
    txt = str(raw or "").strip()
    if "code=" in txt:
        parsed = urllib.parse.urlparse(txt)
        qs = urllib.parse.parse_qs(parsed.query)
        if qs.get("code"):
            return qs["code"][0].strip()
        m = re.search(r"[?&]code=([^&\s]+)", txt)
        if m:
            return urllib.parse.unquote(m.group(1)).strip()
    return txt


def exchange_add_account(body: dict[str, Any] | None, home: Path | None = None) -> dict[str, Any]:
    """Complete an Antigravity PKCE code exchange OR add a Claude OAuth token to the pool."""
    b = body if isinstance(body, dict) else {}
    flow_id = str(b.get("flow_id") or "").strip()
    provider = normalize_provider(str(b.get("provider") or ""))
    label = str(b.get("label") or "").strip()[:80]
    h = home or _hermes_home()

    flow: dict[str, Any] = {}
    if flow_id:
        with _ADD_FLOWS_LOCK:
            flow = dict(_ADD_FLOWS.get(flow_id) or {})
        if flow:
            provider = flow.get("provider") or provider
            label = label or str(flow.get("label") or "")
            h = Path(flow.get("hermes_home") or h)

    if provider == "antigravity":
        code = _extract_code_from_input(str(b.get("code") or b.get("redirect_url") or ""))
        verifier = str(flow.get("code_verifier") or "").strip()
        if not code or not verifier:
            raise ValueError("Both authorization code (or redirect URL) and active flow_id are required")
        form_data = urllib.parse.urlencode({
            "client_id": base_oauth.ANTIGRAVITY_CLIENT_ID,
            "client_secret": base_oauth.ANTIGRAVITY_CLIENT_SECRET,
            "code": code,
            "code_verifier": verifier,
            "grant_type": "authorization_code",
            "redirect_uri": base_oauth.ANTIGRAVITY_REDIRECT_URI,
        }).encode("utf-8")
        req = urllib.request.Request(
            base_oauth.ANTIGRAVITY_TOKEN_URL,
            data=form_data,
            method="POST",
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Accept": "application/json",
                "User-Agent": "Antigravity/1.5.2 (Assimilis)",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                tok_resp = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            err = exc.read().decode("utf-8", errors="replace")[:240]
            raise RuntimeError(f"Google OAuth exchange failed ({exc.code}): {err}") from exc
        access = str(tok_resp.get("access_token") or "").strip()
        if not access:
            raise RuntimeError("Google did not return an access_token")
        expires_in = int(tok_resp.get("expires_in") or 3599)
        expiry = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat().replace("+00:00", "Z")
        acct = _append_pool_account(
            "antigravity",
            {
                "auth_type": "oauth",
                "source": "google_oauth_pool",
                "access_token": access,
                "refresh_token": str(tok_resp.get("refresh_token") or "").strip(),
                "id_token": str(tok_resp.get("id_token") or "").strip(),
                "expiry": expiry,
                "last_refresh": _now_iso(),
            },
            label=label,
            home=h,
        )
        if flow_id:
            with _ADD_FLOWS_LOCK:
                if flow_id in _ADD_FLOWS:
                    _ADD_FLOWS[flow_id]["status"] = "success"
                    _ADD_FLOWS[flow_id]["account"] = acct
                    _ADD_FLOWS[flow_id].pop("code_verifier", None)
        return {"ok": True, "provider": "antigravity", "status": "success", "account": acct}

    if provider == "anthropic":
        token = str(b.get("token") or b.get("code") or "").strip()
        import_local = bool(b.get("import_local"))
        email = str(b.get("email") or "").strip()
        if import_local:
            creds = base_oauth._read_claude_code_credentials()
            if not creds:
                raise ValueError("No local Claude Code credentials found on this machine. Paste a `claude setup-token` instead.")
            oauth_block = creds.get("claudeAiOauth") if isinstance(creds.get("claudeAiOauth"), dict) else {}
            access = str(oauth_block.get("accessToken") or "").strip()
            refresh = str(oauth_block.get("refreshToken") or "").strip()
            acct = _append_pool_account(
                "anthropic",
                {
                    "auth_type": "oauth",
                    "source": "claude_code_linked",
                    "access_token": access,
                    "refresh_token": refresh,
                    "email": email,
                },
                label=label or "Claude Code OAuth",
                home=h,
            )
        else:
            if not token or len(token) < 16:
                raise ValueError("Paste a valid Claude OAuth token (e.g. from `claude setup-token`) or Anthropic token.")
            is_oauth = token.startswith("sk-ant-oat") or b.get("auth_type") == "oauth"
            acct = _append_pool_account(
                "anthropic",
                {
                    "auth_type": "oauth" if is_oauth else "api_key",
                    "source": "claude_setup_token" if is_oauth else "manual_api_key",
                    "access_token": token if is_oauth else "",
                    "api_key": "" if is_oauth else token,
                    "email": email,
                },
                label=label or ("Claude OAuth" if is_oauth else "Anthropic Key"),
                home=h,
            )
        if flow_id:
            with _ADD_FLOWS_LOCK:
                if flow_id in _ADD_FLOWS:
                    _ADD_FLOWS[flow_id]["status"] = "success"
                    _ADD_FLOWS[flow_id]["account"] = acct
        return {"ok": True, "provider": "anthropic", "status": "success", "account": acct}

    raise ValueError(f"Exchange is not used for provider {provider!r}")


def manage_account(body: dict[str, Any] | None, home: Path | None = None) -> tuple[dict[str, Any], int]:
    """Manage pool accounts: set_strategy, rename, park, unpark, set_priority, remove, clear_cooldown."""
    b = body if isinstance(body, dict) else {}
    op = str(b.get("op") or b.get("action") or "").strip().lower()
    h = home or _hermes_home()

    if op == "set_strategy":
        strat = str(b.get("strategy") or "").strip().lower()
        if strat not in STRATEGIES:
            return {"error": f"Invalid strategy. Choose one of: {', '.join(STRATEGIES)}"}, 400
        with _LOCK:
            meta = _read_meta(h)
            meta["strategy"] = strat
            _write_meta(meta, h)
        return {"ok": True, "strategy": strat, "pool": list_pool(h)}, 200

    pid = normalize_provider(str(b.get("provider") or ""))
    aid = str(b.get("account_id") or b.get("id") or "").strip()
    if not aid:
        return {"error": "account_id is required"}, 400

    with _LOCK:
        auth = _read_auth(h)
        meta = _read_meta(h)
        accts = meta.setdefault("accounts", {})
        rec = accts.setdefault(aid, {})

        if op == "rename":
            new_label = str(b.get("label") or "").strip()[:80]
            if not new_label:
                return {"error": "label is required"}, 400
            rec["label"] = new_label
            if pid in SUPPORTED_PROVIDERS:
                entry = _find_entry(auth, pid, aid)
                if entry is not None:
                    entry["label"] = new_label
                    entry["updated_at"] = _now_iso()
                    _write_auth(auth, h)
            _write_meta(meta, h)
        elif op == "park":
            rec["parked"] = True
            _write_meta(meta, h)
        elif op == "unpark":
            rec["parked"] = False
            rec.pop("cooldown_until", None)
            rec.pop("last_error", None)
            _write_meta(meta, h)
        elif op == "clear_cooldown":
            rec.pop("cooldown_until", None)
            rec.pop("last_error", None)
            if pid in SUPPORTED_PROVIDERS:
                entry = _find_entry(auth, pid, aid)
                if entry is not None:
                    entry.pop("cooldown_until", None)
                    entry.pop("last_error", None)
                    _write_auth(auth, h)
            _write_meta(meta, h)
        elif op == "set_priority":
            prio = int(b.get("priority", 0))
            rec["priority"] = prio
            if pid in SUPPORTED_PROVIDERS:
                entry = _find_entry(auth, pid, aid)
                if entry is not None:
                    entry["priority"] = prio
                    _write_auth(auth, h)
            _write_meta(meta, h)
        elif op == "remove":
            if pid not in SUPPORTED_PROVIDERS:
                return {"error": "provider is required for remove"}, 400
            pool = auth.get("credential_pool") if isinstance(auth.get("credential_pool"), dict) else {}
            entries = pool.get(pid) if isinstance(pool.get(pid), list) else []
            kept = [e for e in entries if not (isinstance(e, dict) and str(e.get("id") or "") == aid)]
            if len(kept) == len(entries):
                return {"error": "Account not found"}, 404
            pool[pid] = kept
            auth["updated_at"] = _now_iso()
            _write_auth(auth, h)
            accts.pop(aid, None)
            _write_meta(meta, h)
            if pid == "antigravity" and aid != "agy-primary":
                safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", aid)[:64]
                shutil.rmtree(_profiles_root(h) / safe_id, ignore_errors=True)
            base_oauth._invalidate_provider_state_caches(pid)
        else:
            return {"error": f"Unknown pool operation: {op!r}"}, 400

    return {"ok": True, "pool": list_pool(h)}, 200
