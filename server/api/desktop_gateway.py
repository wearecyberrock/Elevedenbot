"""Assimilis V2 desktop gateway: on a desktop there is no nginx, so the engine does nginx's two jobs itself.

1. Serves the account pages, HES and Wha Gwan (``server/deployment/``) at the same addresses the VPS nginx site uses
   (``deployment/assimilis-nginx-site.conf``): /assimilis-login, /assimilis-account, /hes, /wahgwan and their files.
2. Forwards ``/assimilis-api/...`` to the accounts service (``controlplane/deployment_app.py``, default
   http://127.0.0.1:8793), which owns the one Assimilis login, HES and the Wha Gwan hub.

On only when ``ASSIMILIS_GATEWAY=1`` (start.sh and the desktop app set it). On the VPS nginx does this and the
gateway stays off, so nothing changes there.
"""
from __future__ import annotations

import hashlib
import http.client
import json
import mimetypes
import os
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

DEPLOY = Path(__file__).resolve().parents[1] / "deployment"
ACCOUNTS_URL = os.environ.get("ASSIMILIS_ACCOUNTS_URL", "http://127.0.0.1:8793")
API_PREFIX = "/assimilis-api/"
MAX_BODY = 524288

# Same addresses as the VPS nginx site (deployment/assimilis-nginx-site.conf).
PAGES = {
    "/assimilis-login": "login.html", "/assimilis-login.css": "login.css", "/assimilis-login.js": "login.js",
    "/assimilis-account": "account.html", "/assimilis-account.css": "account.css", "/assimilis-account.js": "account.js",
    "/assimilis-app": "app.html", "/assimilis-app.css": "app.css", "/assimilis-app.js": "app.js",
    "/assimilis-assimilated.js": "assimilated/assimilated.js", "/assimilis-assimilated.css": "assimilated/assimilated.css",
    "/assimilis-privacy": "privacy.html",
    "/wahgwan": "wahgwan.html", "/wahgwan.css": "wahgwan.css", "/wahgwan.js": "wahgwan.js",
    "/hes": "hes.html", "/hes.css": "hes.css", "/hes.js": "hes.js", "/hes-sw.js": "hes-sw.js",
    "/hes.webmanifest": "hes.webmanifest", "/hes-192.png": "hes-192.png", "/hes-512.png": "hes-512.png",
    "/hes-icon.svg": "hes-icon.svg",
    "/wahgwan-oauth-callback": "wahgwan-oauth-callback.html", "/wahgwan-oauth-callback.js": "wahgwan-oauth-callback.js",
}
# The account pages' own strict policy from the nginx site (no inline script, nothing from elsewhere). frame-ancestors
# is 'self' here (nginx has 'none') so the Core can open HES and Wha Gwan as a hologram panel.
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' data: blob:; connect-src 'self'; "
       "frame-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'")


STATIC = Path(__file__).resolve().parents[1] / "static"
BRAND_RE = __import__("re").compile(r"^/assimilis-brand/([a-z0-9-]+\.(?:svg|png|js))$")
STATIC_PAGES = {"/assimilis-shared-models.js": "assimilis-shared-models.js"}


def rewrite(parsed):
    """On the VPS the engine lives under /assimilis/ (nginx strips it). On a desktop it is at /, so strip it here."""
    if enabled() and (parsed.path == "/assimilis" or parsed.path.startswith("/assimilis/")):
        return parsed._replace(path=parsed.path[len("/assimilis"):] or "/")
    return parsed


def enabled() -> bool:
    return os.environ.get("ASSIMILIS_GATEWAY") == "1"


def is_gateway_path(path: str) -> bool:
    return enabled() and (path in PAGES or path.rstrip("/") in PAGES or path.startswith(API_PREFIX))


def serve_page(handler, path: str) -> bool:
    name = PAGES.get(path) or PAGES.get(path.rstrip("/"))
    base = DEPLOY
    brand = BRAND_RE.match(path)
    if brand:
        name, base = "brand/" + brand.group(1), STATIC
    elif path in STATIC_PAGES:
        name, base = STATIC_PAGES[path], STATIC
    if not name:
        return False
    full = (base / name).resolve()
    if base.resolve() not in full.parents or not full.is_file():
        handler.send_response(404)
        handler.end_headers()
        return True
    data = full.read_bytes()
    ctype = "text/html; charset=utf-8" if full.suffix == ".html" else (
        "application/manifest+json" if full.suffix == ".webmanifest" else (mimetypes.guess_type(full.name)[0] or "application/octet-stream"))
    handler.send_response(200)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    if full.suffix == ".html":
        handler.send_header("Content-Security-Policy", CSP)
        handler.send_header("Referrer-Policy", "no-referrer")
    handler.end_headers()
    handler.wfile.write(data)
    return True


def _accounts_request(handler, method: str, sub: str, body: bytes | None = None):
    """Send one HTTP request to the accounts service forwarding caller auth headers."""
    target = urlparse(ACCOUNTS_URL)
    headers = {"Host": handler.headers.get("Host", "127.0.0.1"), "X-Real-IP": handler.client_address[0]}
    for name in ("Content-Type", "Cookie", "Origin", "Referer", "Accept", "User-Agent", "X-Requested-With",
                 "Authorization", "X-Assimilis-Session", "X-HES-Device", "X-HES-Signature"):
        if handler.headers.get(name):
            headers[name] = handler.headers[name]
    if body is not None and "Content-Type" not in headers:
        headers["Content-Type"] = "application/json"
    conn = http.client.HTTPConnection(target.hostname, target.port or 80, timeout=15)
    conn.request(method, sub, body=body, headers=headers)
    resp = conn.getresponse()
    return resp.status, resp.getheaders(), resp.read()


def _send_json(handler, status: int, payload: dict) -> bool:
    data = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
    return True


def _webui_hes_llm_call(sys_prompt: str, user_text: str) -> tuple[str | None, str]:
    """Run one fast conversational turn through Assimilis's active Hermes/Codex/Antigravity runtime."""
    import logging
    _log = logging.getLogger("assimilis.hes.voice")
    from api import profiles as profiles_api
    from api import routes as routes_api
    from api.config import get_effective_default_model, resolve_model_provider

    try:
        profile = profiles_api.get_active_profile_name() or "default"
        with profiles_api.profile_env_for_background_worker(profile, "hes voice reply"):
            want = get_effective_default_model() or ""
            main_model, main_provider, main_base_url = resolve_model_provider(want, explicitly_picked=False)
            if isinstance(main_provider, str) and " " in main_provider.strip():
                main_provider = main_provider.strip().lower().replace(" ", "-")
            rt = None
            api_key = None
            try:
                from api.oauth import resolve_runtime_provider_with_anthropic_env_lock
                from hermes_cli.runtime_provider import resolve_runtime_provider
                try:
                    rt = resolve_runtime_provider_with_anthropic_env_lock(resolve_runtime_provider, requested=main_provider)
                except Exception:
                    rt = resolve_runtime_provider_with_anthropic_env_lock(resolve_runtime_provider, requested=None)
                api_key = rt.get("api_key")
                main_provider = rt.get("provider") or main_provider
                main_base_url = main_base_url or rt.get("base_url")
            except Exception as exc:
                _log.warning("hes voice runtime resolve failed: %s", exc)
            bundle = routes_api._resolve_agent_connection_bundle(main_provider, api_key, main_base_url, rt)
            routes_api.ensure_agent_runtime_current()
            AIAgent = routes_api.require_ai_agent_class()
            kwargs = dict(routes_api._agent_bundle_kwargs(AIAgent, bundle))
            kwargs["enabled_toolsets"] = []
            kwargs["max_iterations"] = 1
            agent = AIAgent(
                model=main_model,
                provider=bundle["provider"],
                base_url=bundle["base_url"],
                api_key=bundle["api_key"],
                platform="api_server",
                quiet_mode=True,
                session_id="hes-voice-reply",
                **kwargs,
            )
            result = agent.run_conversation(
                user_message=user_text,
                system_message=sys_prompt,
                conversation_history=[],
                task_id="hes-voice-reply",
            )
            text = str((result or {}).get("final_response") or "").strip() or None
            if not text:
                _log.warning("hes voice empty response: %s", result)
            return text, (want or main_model or "assimilis")
    except Exception as exc:
        _log.exception("hes voice llm call failed: %s", exc)
        raise


def _handle_hes_voice(handler, method: str, path_only: str) -> bool:
    """Run HES Fish Audio TTS + AI talk-back in the WebUI process (which has voice keys & outbound HTTPS)."""
    import sys
    repo_root = str(Path(__file__).resolve().parents[2])
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)
    from organelle.hes import voice as hes_voice

    try:
        auth_st, _, auth_raw = _accounts_request(handler, "GET", "/v1/hes/status")
    except OSError:
        return _send_json(handler, 502, {"error": "accounts_service_unavailable"})
    if auth_st != 200:
        handler.send_response(auth_st)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Length", str(len(auth_raw)))
        handler.end_headers()
        handler.wfile.write(auth_raw)
        return True

    if method == "GET" and path_only == "/assimilis-api/v1/hes/voice/status":
        st = hes_voice.voice_status()
        try:
            from api.config import get_effective_default_model
            active_model = get_effective_default_model() or ""
            if active_model:
                st["ai_configured"] = True
                st["ai_model"] = active_model
        except Exception:
            pass
        return _send_json(handler, 200, {"voice": st})

    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        return _send_json(handler, 413, {"error": "body_too_large"})
    try:
        body = json.loads((handler.rfile.read(n) if n > 0 else b"{}") or b"{}")
        if not isinstance(body, dict):
            raise ValueError()
    except (ValueError, UnicodeError):
        return _send_json(handler, 400, {"error": "invalid_json"})

    if method == "POST" and path_only == "/assimilis-api/v1/hes/voice/speak":
        text = str(body.get("text") or "").strip()
        if not text:
            return _send_json(handler, 400, {"error": "Text to speak is required"})
        try:
            res = hes_voice.synthesize_jarvis(
                text,
                persona=body.get("persona") or "jarvis",
                voice_id=body.get("voice_id") or "",
            )
            return _send_json(handler, 200, res)
        except ValueError as exc:
            return _send_json(handler, 400, {"error": str(exc)})

    if method == "POST" and path_only == "/assimilis-api/v1/hes/voice/reply":
        text = str(body.get("text") or "").strip()
        if not text:
            return _send_json(handler, 400, {"error": "Reply text is required"})
        try:
            subj = (json.loads(auth_raw.decode("utf-8")) or {}).get("subject") or {}
        except Exception:
            subj = {}
        evolved_domains: list[str] = []
        prod_min, dist_min = 0.0, 0.0
        money_summary: dict = {}
        prof_data: dict = {}
        settings_data: dict = {}
        try:
            st_e, _, raw_e = _accounts_request(handler, "GET", "/v1/hes/evolution")
            if st_e == 200:
                evos = (json.loads(raw_e.decode("utf-8")) or {}).get("evolution", {}).get("domains") or []
                evolved_domains = [e.get("domain") for e in evos[:6] if isinstance(e, dict) and e.get("domain")]
        except Exception:
            pass
        try:
            st_t, _, raw_t = _accounts_request(handler, "GET", "/v1/hes/telemetry?days=3")
            if st_t == 200:
                totals = ((json.loads(raw_t.decode("utf-8")) or {}).get("telemetry") or {}).get("totals") or {}
                prod_min = float(totals.get("productive_min") or 0.0)
                dist_min = float(totals.get("distraction_min") or 0.0)
        except Exception:
            pass
        try:
            st_m, _, raw_m = _accounts_request(handler, "GET", "/v1/hes/money")
            if st_m == 200:
                money_summary = ((json.loads(raw_m.decode("utf-8")) or {}).get("money") or {}).get("summary") or {}
        except Exception:
            pass
        try:
            st_pr, _, raw_pr = _accounts_request(handler, "GET", "/v1/hes/profile")
            if st_pr == 200:
                prof_data = (json.loads(raw_pr.decode("utf-8")) or {}).get("profile") or {}
        except Exception:
            pass
        try:
            st_s, _, raw_s = _accounts_request(handler, "GET", "/v1/hes/settings")
            if st_s == 200:
                settings_data = (json.loads(raw_s.decode("utf-8")) or {}).get("settings") or {}
        except Exception:
            pass

        ctx = {
            "class": ((subj.get("dynamic_class") or {}).get("name")) or "Unproven",
            "evolved_domains": evolved_domains,
            "productive_min": prod_min,
            "distraction_min": dist_min,
            "money": money_summary,
            "level": prof_data.get("level"),
            "rank": prof_data.get("rank"),
            "xp": prof_data.get("xp"),
            "coins": prof_data.get("coins"),
            "timezone": settings_data.get("timezone") or "America/Jamaica",
            "wake_time": settings_data.get("wake_time") or "",
            "sleep_time": settings_data.get("sleep_time") or "",
            "quiet_start": settings_data.get("quiet_start") or "",
            "quiet_end": settings_data.get("quiet_end") or "",
            "targets": settings_data.get("targets") or {},
        }
        reply_text, ops, model_used = hes_voice.generate_jarvis_reply(
            text,
            hes_context=ctx,
            popup_title=body.get("popup_title") or "",
            popup_mode=body.get("mode") or "soft",
            llm_caller=_webui_hes_llm_call,
        )
        ops_applied: list = []
        journal_saved = False
        popup_action_res = None
        if ops:
            try:
                st_o, _, raw_o = _accounts_request(handler, "POST", "/v1/hes/ops", json.dumps({"ops": ops}).encode("utf-8"))
                if st_o == 200:
                    ops_applied = (json.loads(raw_o.decode("utf-8")) or {}).get("result", {}).get("applied") or []
            except Exception:
                pass
        already_journaled = any(isinstance(a, dict) and a.get("op") == "journal" for a in ops_applied)
        if not already_journaled and len(text.split()) >= 3:
            try:
                st_j, _, _ = _accounts_request(
                    handler, "POST", "/v1/hes/journal", json.dumps({"text": text, "source": "voice"}).encode("utf-8")
                )
                journal_saved = st_j in (200, 201)
            except Exception:
                pass
        popup_id = str(body.get("popup_id") or "")
        if popup_id and not popup_id.startswith(("offline-", "test-", "local-test-")):
            low = text.lower()
            act_kind = "snooze" if any(w in low for w in ("snooze", "10 min", "5 min", "give me")) else (
                "dismiss" if any(w in low for w in ("done", "closed", "finished", "ok", "got it", "acknowledged")) else None
            )
            if act_kind:
                try:
                    st_p, _, raw_p = _accounts_request(
                        handler,
                        "POST",
                        f"/v1/hes/popups/{popup_id}/action",
                        json.dumps({"action": act_kind, "payload": {"note": text}}).encode("utf-8"),
                    )
                    if st_p == 200:
                        popup_action_res = json.loads(raw_p.decode("utf-8"))
                except Exception:
                    pass

        voice_res = None
        if body.get("speak", True) is not False:
            voice_res = hes_voice.synthesize_jarvis(
                reply_text,
                persona=body.get("persona") or "jarvis",
                voice_id=body.get("voice_id") or "",
            )
        return _send_json(handler, 200, {
            "ok": True,
            "reply": reply_text,
            "model": model_used,
            "ops_applied": ops_applied,
            "journal_saved": journal_saved,
            "popup_action": popup_action_res,
            "voice": voice_res,
        })
    return False


def forward(handler, method: str, path_and_query: str) -> bool:
    """Forward one request under /assimilis-api/ to the accounts service, the way nginx does."""
    path_only = path_and_query.split("?", 1)[0]
    if path_only in (
        "/assimilis-api/v1/hes/voice/status",
        "/assimilis-api/v1/hes/voice/speak",
        "/assimilis-api/v1/hes/voice/reply",
    ) and method in ("GET", "POST"):
        return _handle_hes_voice(handler, method, path_only)
    from api import assimilis_link
    if assimilis_link.handles(path_only):  # the Assimilis Link: shared models for linked devices (api/assimilis_link.py)
        return assimilis_link.handle(handler, method, path_only, accounts_request=_accounts_request, max_body=MAX_BODY)
    target = urlparse(ACCOUNTS_URL)
    sub = "/" + path_and_query[len(API_PREFIX):]
    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
        handler.send_response(413)
        handler.end_headers()
        return True
    body = handler.rfile.read(n) if n > 0 else None
    headers = {"Host": handler.headers.get("Host", "127.0.0.1"), "X-Real-IP": handler.client_address[0]}
    for name in ("Content-Type", "Cookie", "Origin", "Referer", "Accept", "User-Agent", "X-Requested-With",
                 "Authorization", "X-Assimilis-Session", "X-HES-Device", "X-HES-Signature"):
        if handler.headers.get(name):
            headers[name] = handler.headers[name]
    try:
        conn = http.client.HTTPConnection(target.hostname, target.port or 80, timeout=15)
        conn.request(method, sub, body=body, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
    except OSError:
        data = b'{"error":"accounts_service_unavailable"}'
        handler.send_response(502)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
        return True
    # In local single-user desktop mode (login not required), passive background probes from /world
    # send X-Assimilis-Optional-Probe: 1 so an unauthenticated boot does not spam red 401s in DevTools.
    if (
        resp.status == 401
        and method == "GET"
        and sub.split("?", 1)[0] in ("/v1/me", "/v1/business/me")
        and os.environ.get("ASSIMILIS_DESKTOP") == "1"
        and not login_required()
        and handler.headers.get("X-Assimilis-Optional-Probe") == "1"
    ):
        return _send_json(handler, 200, {"authenticated": False, "user": None, "business": None})
    handler.send_response(resp.status)
    for name, value in resp.getheaders():
        if name.lower() in ("content-type", "set-cookie", "location", "cache-control"):
            handler.send_header(name, value)
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
    return True


def handle(handler, method: str, parsed) -> bool:
    """True when the gateway answered this request."""
    if not enabled():
        return False
    if method == "GET" and parsed.path in ("/login", "/login/"):
        handler.send_response(302)
        handler.send_header("Location", "/assimilis-login")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True
    if parsed.path.startswith(API_PREFIX):
        return forward(handler, method, parsed.path + (("?" + parsed.query) if parsed.query else ""))
    if method == "GET":
        return serve_page(handler, parsed.path)
    return False


# ---------------------------------------------------------------------------------------------------------------------
# The owner gate (on the VPS: ASSIMILIS_REQUIRE_LOGIN=1). The same rules as V1's deployment/owner-gate.mjs, which nginx
# asked on every request: only the signed-in owner (the one Assimilis login) reaches the engine; cross-site requests are
# refused; anything that changes something must come from this site's own origin. The account pages, HES, Wha Gwan and
# their API have their own sign-in and pass through.
OWNER = os.environ.get("ASSIMILIS_OWNER_USERNAME", "SHAKIRCREATOR")
OPEN_PATHS = {"/health", "/favicon.ico", "/manifest.json", "/manifest.webmanifest", "/sw.js", "/login", "/login/"}
_GATE_CACHE: dict = {}
_GATE_LOCK = threading.Lock()
_GATE_TTL = 15.0


def login_required() -> bool:
    return os.environ.get("ASSIMILIS_REQUIRE_LOGIN") == "1"


def _session_cookie(header: str):
    parts = [p.strip() for p in (header or "").split(";")]
    for session in ("creator", "account"):
        found = [p for p in parts if p.startswith(f"__Host-assimilis_{session}=")]
        if found:
            value = found[0].split("=", 1)[1]
            if len(found) == 1 and 0 < len(value) <= 256 and all(c.isalnum() or c in "_-" for c in value):
                return session, found[0]
            return None
    return None


def _actor(handler):
    """The signed-in account (None: not signed in). Raises OSError when the accounts service is down."""
    found = _session_cookie(handler.headers.get("Cookie", ""))
    if not found:
        return None
    session, cookie = found
    key = hashlib.sha256(cookie.encode()).hexdigest()
    now = time.time()
    with _GATE_LOCK:
        hit = _GATE_CACHE.get(key)
        if hit and now - hit[0] < _GATE_TTL:
            return hit[1]
    target = urlparse(ACCOUNTS_URL)
    conn = http.client.HTTPConnection(target.hostname, target.port or 80, timeout=3)
    conn.request("GET", "/v1/me", headers={"Host": handler.headers.get("Host", ""), "Cookie": cookie,
                                           "X-Assimilis-Session": session})
    resp = conn.getresponse()
    body = resp.read(16384)
    if resp.status == 401:
        actor = None
    elif resp.status != 200:
        raise OSError("identity service unavailable")
    else:
        actor = (json.loads(body or b"{}") or {}).get("user")
    with _GATE_LOCK:
        if len(_GATE_CACHE) > 500:
            _GATE_CACHE.clear()
        _GATE_CACHE[key] = (now, actor)
    return actor


def authorize(handler, method: str) -> int:
    """204 allowed; 401 sign in; 403 refused; 503 the accounts service is down."""
    origin_host = urlparse(os.environ.get("ASSIMILIS_ORIGIN", "")).netloc
    host = handler.headers.get("Host", "")
    if origin_host and host != origin_host:
        return 403
    unsafe = method not in ("GET", "HEAD", "OPTIONS")
    mode, dest = handler.headers.get("Sec-Fetch-Mode", ""), handler.headers.get("Sec-Fetch-Dest", "")
    top_nav = not unsafe and mode == "navigate" and dest in ("document", "iframe")
    if handler.headers.get("Sec-Fetch-Site") == "cross-site" and not top_nav:
        return 403
    origin = handler.headers.get("Origin")
    own = os.environ.get("ASSIMILIS_ORIGIN", "")
    if (origin and own and origin != own) or (unsafe and not origin):
        return 403
    try:
        actor = _actor(handler)
    except (OSError, ValueError, http.client.HTTPException):
        return 503
    if not actor:
        return 401
    if actor.get("enabled") is not True or actor.get("role") != "developer" or actor.get("username") != OWNER:
        return 403
    return 204


def _self_checked(path: str) -> bool:
    """Paths that check their own caller (a device token, the account login, a public token) or are public files."""
    return bool(path in OPEN_PATHS or path.startswith("/api/public/") or path in PAGES or path.rstrip("/") in PAGES
                or path.startswith(API_PREFIX) or BRAND_RE.match(path) or path in STATIC_PAGES)


def owner_ok(handler, method: str, parsed) -> bool:
    """True: go on. False: the gate already answered (sign-in redirect or an error)."""
    if not login_required():
        # A desktop listens on the network only for HES and the Assimilis Link (Setup: "Allow HES Mobile to connect
        # over Wi-Fi / LAN / Tailscale"). Its own screen is loopback and passes; another machine reaches only what
        # checks its own token (/assimilis-api/..., the HES and sign-in pages), and the rest needs the owner's sign-in.
        desktop_lan = (os.environ.get("ASSIMILIS_DESKTOP_LOCAL") == "1"
                       and handler.client_address[0] not in ("127.0.0.1", "::1", "::ffff:127.0.0.1"))
        if not desktop_lan or _self_checked(parsed.path):
            return True
        from api.auth import is_auth_enabled
        if is_auth_enabled():  # the owner set an app password (Settings): the engine checks it on every request
            return True
        data = json.dumps({"error": "lan_needs_password", "message": (
            "This Assimilis Desktop answers other devices through the Assimilis Link only (pair them in HES > Connect). "
            "To open the full app from another device, set an app password in Settings first.")}).encode()
        handler.send_response(401)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Length", str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
        return False
    # The engine trusts this header as "who is signed in" (HERMES_WEBUI_TRUSTED_AUTH_HEADER, as V1's nginx set it after
    # its owner check). Nobody outside may send it: strip it, and set it only once this gate has checked the owner.
    trusted = os.environ.get("HERMES_WEBUI_TRUSTED_AUTH_HEADER", "").strip()
    # A service on this same machine (the automations runner, the owner agent) calls the engine directly, without
    # nginx: loopback, and none of the forwarding headers nginx always adds. It keeps V1's trust: its own header
    # passes. Everything from the internet arrives through nginx with X-Real-IP set, and is checked below.
    local = (handler.client_address[0] in ("127.0.0.1", "::1")
             and not handler.headers.get("X-Real-IP") and not handler.headers.get("X-Forwarded-For"))
    if local:
        return True
    if trusted:
        del handler.headers[trusted]
    if _self_checked(parsed.path):
        return True
    status = authorize(handler, method)
    if status == 204:
        if trusted:
            handler.headers[trusted] = OWNER
        return True
    if status == 401 and method == "GET" and handler.headers.get("Sec-Fetch-Mode", "navigate") == "navigate":
        handler.send_response(302)
        handler.send_header("Location", "/assimilis-login")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return False
    data = json.dumps({"error": {401: "sign_in_required", 403: "owner_only", 503: "identity_unavailable"}[status]}).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
    return False
