#!/usr/bin/env python3
"""Assimilis's answers for the AppFlowy API calls its public backend doesn't have.

AppFlowy's own GUI (components/appflowy-web, 2026-11) is two months newer than the public AppFlowy-Cloud backend
(components/appflowy-cloud, 2026-09). Most of what the GUI asks, the backend answers; nginx sends the calls it
can't answer (plus AI, chat, and single sign-on) here (owner, 2026-11-21: "keep their backend, but fit
Assimilis's backend where it can").

Every workspace/AI/chat answer checks the caller's own AppFlowy sign-in token against AppFlowy's backend, so
nothing here grants more than AppFlowy itself would:

  GET  /api/workspace/{ws}/collab/{object}/permission   what this user may do with a page, from their workspace role
  GET  /api/workspace/{ws}/spaces/{space}/permission    the same for a space
  GET  /api/workspace/{ws}/workspace-profile            the user's own profile in the workspace (name, email, role)
  GET  /api/workspace/{ws}/document/{page}/inline-comment[/reaction]
                                                        empty list instead of "we couldn't find this"
  GET  /api/ai/{ws}/model/list                          every model from Assimilis (/api/public/assimilis/v1/models)
  POST /api/ai/{ws}/v2/complete/stream                  AI writer completions via Assimilis
  POST /api/ai/{ws}/summarize_row | translate_row       row AI helpers via Assimilis
  GET/POST /api/chat/{ws}/{chat}/settings               chat model & RAG settings
  GET/POST /api/chat/{ws}/{chat}/message[/question|/answer], /{qid}/related_question, /answer/stream
                                                        AppFlowy AI chat backed by Assimilis
  GET  /api/assimilis/sso                               single sign-in (behind nginx owner gate): exchanges owner's
                                                        local GoTrue credentials or mints an HS256 GoTrue JWT

Standard library only. Listens on loopback; nginx puts the owner gate in front.
    ASSIMILIS_APPFLOWY_CLOUD=http://127.0.0.1:7492 ASSIMILIS_APPFLOWY_GAPS_PORT=7493 python3 appflowy_gaps.py
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

CLOUD = os.environ.get("ASSIMILIS_APPFLOWY_CLOUD", "http://127.0.0.1:7492").rstrip("/")
GOTRUE = os.environ.get("ASSIMILIS_APPFLOWY_GOTRUE", "http://127.0.0.1:9999").rstrip("/")
ASSIMILIS_PROVIDER_URL = os.environ.get(
    "ASSIMILIS_PROVIDER_URL", "http://127.0.0.1:8790/api/public/assimilis/v1"
).rstrip("/")
ASSIMILIS_PROVIDER_KEY = os.environ.get("ASSIMILIS_PROVIDER_KEY", "").strip()
ASSIMILIS_PROVIDER_KEY_FILE = os.environ.get(
    "ASSIMILIS_PROVIDER_KEY_FILE", "/root/.local/state/assimilis-webui/assimilis-provider-key.json"
)
STATE_DIR = Path(os.environ.get("ASSIMILIS_APPFLOWY_STATE", "/var/lib/assimilis-appflowy"))
OWNER_EMAIL = os.environ.get("ASSIMILIS_OWNER_EMAIL", "").strip()

PORT = int(os.environ.get("ASSIMILIS_APPFLOWY_GAPS_PORT", "7493"))
HOST = os.environ.get("ASSIMILIS_APPFLOWY_GAPS_HOST", "127.0.0.1")
UUID = r"[0-9a-fA-F-]{36}"
ID_SEG = r"[A-Za-z0-9_-]{1,128}"

GET_ROUTES = [
    (re.compile(rf"^/api/workspace/({UUID})/collab/({UUID})/permission$"), "object"),
    (re.compile(rf"^/api/workspace/({UUID})/spaces/({UUID})/permission$"), "space"),
    (re.compile(rf"^/api/workspace/({UUID})/workspace-profile$"), "profile"),
    (re.compile(rf"^/api/workspace/({UUID})/document/({UUID})/inline-comment$"), "comments"),
    (re.compile(rf"^/api/workspace/({UUID})/document/({UUID})/inline-comment/reaction$"), "reactions"),
    (re.compile(rf"^/api/ai/({UUID})/model/list$"), "ai_models"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/settings$"), "chat_settings"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/message$"), "chat_messages"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/({ID_SEG})/related_question$"), "chat_related"),
]

POST_ROUTES = [
    (re.compile(rf"^/api/ai/({UUID})/v2/complete/stream$"), "ai_complete_stream"),
    (re.compile(rf"^/api/ai/({UUID})/summarize_row$"), "ai_summarize_row"),
    (re.compile(rf"^/api/ai/({UUID})/translate_row$"), "ai_translate_row"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/settings$"), "chat_settings_set"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/message/question$"), "chat_question"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/message/answer$"), "chat_answer"),
    (re.compile(rf"^/api/chat/({UUID})/({ID_SEG})/answer/stream$"), "chat_answer_stream"),
]

# AppFlowy's access levels (components/appflowy-web/src/application/types.ts, AccessLevel).
LEVELS = {"Owner": 50, "Member": 30, "Guest": 10}
_CACHE: dict[str, tuple[float, dict]] = {}
_CHAT_SETTINGS: dict[tuple[str, str], dict] = {}
_CHAT_MESSAGES: dict[tuple[str, str], list[dict]] = {}
_MSG_SEQ = [1000]
_LOCK = threading.Lock()
CACHE_SECONDS = 20


def _provider_key() -> str:
    if ASSIMILIS_PROVIDER_KEY:
        return ASSIMILIS_PROVIDER_KEY
    try:
        data = json.loads(Path(ASSIMILIS_PROVIDER_KEY_FILE).read_text(encoding="utf-8"))
        return str(data.get("key") or "").strip()
    except (OSError, ValueError, AttributeError):
        return ""


def _provider_get(subpath: str) -> dict:
    headers = {"Accept": "application/json"}
    k = _provider_key()
    if k:
        headers["Authorization"] = f"Bearer {k}"
    req = urllib.request.Request(ASSIMILIS_PROVIDER_URL + subpath, headers=headers, method="GET")
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read() or b"{}")


def _provider_complete(model: str, messages: list[dict]) -> str:
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    k = _provider_key()
    if k:
        headers["Authorization"] = f"Bearer {k}"
    want = "" if (not model or model.lower() == "auto") else model
    body = {"model": want or "default", "stream": False, "messages": messages}
    req = urllib.request.Request(
        ASSIMILIS_PROVIDER_URL + "/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        data = json.loads(r.read() or b"{}")
    choices = data.get("choices") or []
    if choices and isinstance(choices[0], dict):
        return str(((choices[0].get("message") or {}).get("content")) or "").strip()
    return ""


def _me(token: str) -> dict:
    """The signed-in user's workspaces and profile, from AppFlowy's own backend (cached briefly per token)."""
    now = time.time()
    with _LOCK:
        hit = _CACHE.get(token)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    req = urllib.request.Request(CLOUD + "/api/user/workspace", headers={"Authorization": token})
    with urllib.request.urlopen(req, timeout=10) as r:
        data = (json.loads(r.read() or b"{}").get("data") or {})
    with _LOCK:
        if len(_CACHE) > 500:
            _CACHE.clear()
        _CACHE[token] = (now, data)
    return data


def roles_for(token: str) -> dict:
    """{workspace_id: role} for the signed-in user."""
    return {str(w.get("workspace_id")): str(w.get("role") or "") for w in (_me(token).get("workspaces") or [])}


def permission(role: str, object_id: str, collab_type) -> dict:
    level = LEVELS.get(role)
    return {
        "object_id": object_id,
        "collab_type": collab_type,
        "governing_view_id": object_id,
        "access_level": level,
        "can_read": level is not None,
        "can_write": (level or 0) >= 30,
        "can_comment": (level or 0) >= 20,
        "can_share": (level or 0) >= 50,
    }


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def mint_gotrue_jwt(secret: str, user_id: str, email: str, ttl: int = 86400) -> dict:
    """Mint a standard HS256 GoTrue-compatible JWT session for the Assimilis owner."""
    now = int(time.time())
    exp = now + ttl
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(json.dumps({
        "aud": "authenticated",
        "exp": exp,
        "iat": now,
        "sub": user_id,
        "email": email,
        "role": "authenticated",
        "app_metadata": {"provider": "email", "providers": ["email"]},
        "user_metadata": {"email": email},
    }, separators=(",", ":")).encode())
    sig = _b64url(hmac.new(secret.encode("utf-8"), f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest())
    return {
        "access_token": f"{header}.{payload}.{sig}",
        "token_type": "bearer",
        "expires_in": ttl,
        "expires_at": exp,
        "refresh_token": f"assimilis-sso-{user_id}",
        "user": {"id": user_id, "email": email},
    }


def _owner_sso_session() -> dict:
    """Sign the already-owner-gated Assimilis user straight into AppFlowy via loopback GoTrue (or JWT mint)."""
    email = OWNER_EMAIL
    pw = ""
    pw_file = STATE_DIR / "owner-password"
    if pw_file.is_file():
        pw = pw_file.read_text(encoding="utf-8").strip()
    if not email:
        email_file = STATE_DIR / "owner-email"
        if email_file.is_file():
            email = email_file.read_text(encoding="utf-8").strip()
    if not email:
        email = "owner@elevedenbot.tech"

    # Preferred: real GoTrue password token grant on loopback so refresh_token and user UUID are exact.
    if pw:
        try:
            body = json.dumps({"email": email, "password": pw}).encode("utf-8")
            req = urllib.request.Request(
                GOTRUE + "/token?grant_type=password",
                data=body,
                headers={"Content-Type": "application/json", "Accept": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as r:
                tok = json.loads(r.read() or b"{}")
            if tok.get("access_token"):
                exp = int(tok.get("expires_at") or (time.time() + int(tok.get("expires_in") or 3600)))
                user = tok.get("user") or {}
                return {
                    "access_token": tok["access_token"],
                    "token_type": tok.get("token_type") or "bearer",
                    "expires_in": int(tok.get("expires_in") or 3600),
                    "expires_at": exp,
                    "refresh_token": tok.get("refresh_token") or "",
                    "user": {"id": str(user.get("id") or ""), "email": str(user.get("email") or email)},
                }
        except Exception:
            pass

    # Fallback: mint an HS256 JWT with GoTrue's shared secret if GoTrue password grant wasn't available.
    jwt_file = STATE_DIR / "jwt-secret"
    secret = jwt_file.read_text(encoding="utf-8").strip() if jwt_file.is_file() else os.environ.get("GOTRUE_JWT_SECRET", "")
    if not secret:
        raise RuntimeError("AppFlowy SSO credentials are not configured on this server")
    uid = os.environ.get("ASSIMILIS_APPFLOWY_OWNER_UID", "00000000-0000-4000-8000-000000000001")
    return mint_gotrue_jwt(secret, uid, email)


def _ai_models_payload() -> dict:
    """Convert Assimilis's /v1/models list into AppFlowy's ModelList {models: [{name, provider, metadata}]}."""
    models = [{"name": "Auto", "provider": "Assimilis",
               "metadata": {"is_default": True, "desc": "Assimilis default model (Hermes)"}}]
    try:
        raw = _provider_get("/models")
        for m in raw.get("data") or []:
            mid = str(m.get("id") or "").strip()
            if not mid:
                continue
            label = str(m.get("assimilis_label") or mid)
            mtype = str(m.get("assimilis_type") or "text")
            prov = str(m.get("assimilis_provider") or m.get("owned_by") or "Assimilis")
            models.append({
                "name": mid,
                "provider": prov,
                "metadata": {"is_default": False, "desc": f"{label} · {mtype} ({prov})"},
            })
    except Exception:
        pass
    return {"models": models}


def _next_msg_id() -> int:
    with _LOCK:
        _MSG_SEQ[0] += 1
        return _MSG_SEQ[0]


def _completion_prompt(body: dict) -> list[dict]:
    text = str(body.get("text") or "").strip()
    ctype = str(body.get("completion_type") or "").strip()
    custom = str((body.get("metadata") or {}).get("custom_prompt") or body.get("custom_prompt") or "").strip()
    sys_parts = ["You are Assimilis AI inside AppFlowy. Answer concisely and return clean Markdown."]
    if ctype:
        sys_parts.append(f"Requested task: {ctype}.")
    if custom:
        sys_parts.append(f"Instruction: {custom}")
    msgs = [{"role": "system", "content": " ".join(sys_parts)}]
    for item in ((body.get("metadata") or {}).get("completion_history") or []):
        if isinstance(item, dict) and item.get("content"):
            msgs.append({"role": "assistant", "content": str(item["content"])})
    msgs.append({"role": "user", "content": text or custom or "Help with this document."})
    return msgs


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "AssimilisAppFlowyGaps/2"

    def log_message(self, *args):
        pass

    def _reply(self, status: int, data=None, message: str = "", code: int = 0):
        body = json.dumps({"code": code, "data": data, "message": message}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _reply_raw_json(self, status: int, payload: dict):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _reply_stream_text(self, text: str):
        chunk = json.dumps({"text": text}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(chunk)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(chunk)

    def _read_json(self) -> dict:
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 2 * 1024 * 1024:
            return {}
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return {}

    def _auth_workspace(self, ws: str) -> tuple[str | None, str | None]:
        token = self.headers.get("Authorization") or ""
        if not token.lower().startswith("bearer "):
            self._reply(401, None, "Sign in first", 1001)
            return None, None
        try:
            roles = roles_for(token)
        except urllib.error.HTTPError as e:
            self._reply(401 if e.code in (401, 403) else 502, None, "AppFlowy could not confirm who you are", 1001)
            return None, None
        except (urllib.error.URLError, OSError, ValueError):
            self._reply(502, None, "AppFlowy's backend is not answering", 1001)
            return None, None
        role = roles.get(ws) or roles.get(ws.lower())
        if not role:
            self._reply(403, None, "You are not in this workspace", 1012)
            return None, None
        return token, role

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/api/assimilis/sso":
            try:
                return self._reply_raw_json(200, _owner_sso_session())
            except Exception as exc:
                return self._reply(503, None, str(exc)[:200], 503)

        for rx, kind in GET_ROUTES:
            m = rx.match(path)
            if m:
                break
        else:
            return self._reply(404, None, "Not found", 404)

        ws = m.group(1)
        token, role = self._auth_workspace(ws)
        if not role:
            return

        if kind == "ai_models":
            return self._reply(200, _ai_models_payload())
        if kind == "chat_settings":
            chat_id = m.group(2)
            with _LOCK:
                st = _CHAT_SETTINGS.get((ws, chat_id), {"model": "Auto", "rag_ids": []})
            return self._reply(200, st)
        if kind == "chat_messages":
            chat_id = m.group(2)
            with _LOCK:
                msgs = list(_CHAT_MESSAGES.get((ws, chat_id), []))
            return self._reply(200, {"messages": msgs, "total": len(msgs)})
        if kind == "chat_related":
            return self._reply(200, {"items": []})

        obj = m.group(2) if m.lastindex and m.lastindex >= 2 else ""
        params = dict(p.split("=", 1) for p in query.split("&") if "=" in p)
        try:
            ctype = int(params.get("collab_type", "0"))
        except ValueError:
            ctype = 0
        if kind == "comments":
            return self._reply(200, {"comments": [], "has_more": False, "next_offset": None})
        if kind == "reactions":
            return self._reply(200, {"reactions": []})
        if kind == "profile":
            me = _me(token).get("user_profile") or {}
            return self._reply(200, {
                "uid": me.get("uid") or "", "person_id": str(me.get("uuid") or me.get("uid") or ""),
                "name": me.get("name") or me.get("email") or "", "email": me.get("email") or "",
                "avatar_url": None, "cover_image_url": None, "custom_image_url": None, "description": None,
                "role": 2 if role == "Guest" else 1, "invited": False, "last_mentioned_at": None,
            })
        data = permission(role, obj, ctype)
        if kind == "space":
            data = {"space_id": obj, **data}
        return self._reply(200, data)

    def do_POST(self):
        path, _, _ = self.path.partition("?")
        for rx, kind in POST_ROUTES:
            m = rx.match(path)
            if m:
                break
        else:
            # Writing comments (and anything else not answered above): 405 hides the feature quietly.
            return self._reply(405, None, "Not available on this server", 405)

        ws = m.group(1)
        _, role = self._auth_workspace(ws)
        if not role:
            return
        body = self._read_json()
        model = str(self.headers.get("ai-model") or body.get("model_name") or body.get("model") or "Auto").strip()

        if kind == "chat_settings_set":
            chat_id = m.group(2)
            with _LOCK:
                cur = dict(_CHAT_SETTINGS.get((ws, chat_id), {"model": "Auto", "rag_ids": []}))
                if isinstance(body.get("model"), str):
                    cur["model"] = body["model"]
                if isinstance(body.get("rag_ids"), list):
                    cur["rag_ids"] = body["rag_ids"]
                _CHAT_SETTINGS[(ws, chat_id)] = cur
            return self._reply(200, cur)

        if kind in ("chat_question", "chat_answer"):
            chat_id = m.group(2)
            mid = _next_msg_id()
            msg = {
                "message_id": mid,
                "content": str(body.get("content") or ""),
                "author_type": 1 if kind == "chat_question" else 2,
                "created_at": int(time.time()),
                "metadata": body.get("metadata") or [],
            }
            with _LOCK:
                _CHAT_MESSAGES.setdefault((ws, chat_id), []).append(msg)
            return self._reply(200, msg)

        if kind == "ai_summarize_row":
            prompt = f"Summarize this database row concisely:\n{json.dumps(body, ensure_ascii=False)[:4000]}"
            try:
                text = _provider_complete(model, [{"role": "user", "content": prompt}])
                return self._reply(200, {"text": text})
            except Exception as exc:
                return self._reply(502, None, f"Assimilis AI error: {exc}", 502)

        if kind == "ai_translate_row":
            lang = str(body.get("language") or "English")
            prompt = f"Translate this content into {lang}:\n{json.dumps(body, ensure_ascii=False)[:4000]}"
            try:
                text = _provider_complete(model, [{"role": "user", "content": prompt}])
                return self._reply(200, {"text": text})
            except Exception as exc:
                return self._reply(502, None, f"Assimilis AI error: {exc}", 502)

        if kind == "ai_complete_stream":
            try:
                text = _provider_complete(model, _completion_prompt(body))
                return self._reply_stream_text(text)
            except Exception as exc:
                return self._reply(502, None, f"Assimilis AI error: {exc}", 502)

        if kind == "chat_answer_stream":
            chat_id = m.group(2)
            with _LOCK:
                hist = list(_CHAT_MESSAGES.get((ws, chat_id), []))
                saved_model = (_CHAT_SETTINGS.get((ws, chat_id)) or {}).get("model") or ""
            want_model = model if (model and model.lower() != "auto") else saved_model
            messages = [{"role": "system", "content": "You are Assimilis AI inside AppFlowy."}]
            for h in hist[-12:]:
                messages.append({
                    "role": "user" if h.get("author_type") == 1 else "assistant",
                    "content": str(h.get("content") or ""),
                })
            q = str(body.get("message") or body.get("content") or body.get("question") or "").strip()
            if q and (not messages or messages[-1]["content"] != q):
                messages.append({"role": "user", "content": q})
            try:
                text = _provider_complete(want_model, messages)
                return self._reply_stream_text(text)
            except Exception as exc:
                return self._reply(502, None, f"Assimilis AI error: {exc}", 502)


def _not_here(self):
    self._reply(405, None, "Not available on this server", 405)


Handler.do_PUT = Handler.do_PATCH = Handler.do_DELETE = _not_here


def main():
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()


if __name__ == "__main__":
    main()
