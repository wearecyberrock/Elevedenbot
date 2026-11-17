"""The phone link: the agent works on the owner's own phone, with every guardrail in the core (DAOP 6.4).

Written for Assimilis; no code from Roamies, private-agent or any other project. The phone app (Android companion,
iPhone Shortcuts) is the other half; it is not in this change.

* **Pairing is approved on the phone.** The World shows a pairing offer (QR): the core's public key, an offer id and
  a one-time secret that lasts 10 minutes. The phone scans it, the owner approves on the phone, and the phone sends
  its own public key with the secret. Both sides show the same 6-digit check code. An offer works once.
* **End-to-end encrypted.** Each pair has its own key (X25519, HKDF-SHA256, AES-256-GCM). Commands and results are
  stored and relayed only as ciphertext, bound to the phone and the message id.
* **Tokens can be revoked.** A phone token is random, stored only as a hash, and dies with `revoke`. A phone that is
  not paired, revoked or unknown is refused.
* **Each capability is off by default.** The phone reports what its owner switched on in its own settings; the World
  can switch one off but never on.
* **High-risk actions wait for the owner, unless the phone's own Full Auto is on.** Every send, call, payment,
  delete or post is marked `confirm: true`, so the phone shows the exact action and waits. Full Auto on the phone
  (Darnell's final answers, 2026-11-17) is off until the owner switches it on at the phone itself, and the phone must
  be showing that the agent has access when it does. Once on, those actions run without the phone's yes; each is
  still marked high-risk in the command and in the audit log. The World, the kill switch and unpairing can switch it
  off, never on. Full Auto in the World or on a desktop never reaches a phone.
* **Everything is audited.** Each pairing, action, result, change and stop is appended to `audit.jsonl`.
* **Kill switch.** One call from the World, the desktop or the phone cuts the agent's access at once and drops
  waiting commands; only the phone can turn it back on.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

CAPABILITIES = ("notifications", "sms", "calls", "calendar", "contacts", "apps", "tap_type", "location", "files",
                "photos")
# Verbs that always need the owner's yes on the phone, whatever the mode (task section 2).
# Any action whose name contains one of these waits for the owner on the phone. Matching a part of the name
# over-confirms (a "postpone" asks too), which is the safe way round.
HIGH_RISK = {"send", "call", "dial", "reply", "forward", "share", "post", "publish", "pay", "purchase", "buy",
             "order", "transfer", "delete", "remove", "erase", "wipe", "uninstall"}
ID_RE = re.compile(r"^ph-[a-f0-9]{12}$")
ACTION_RE = re.compile(r"^[a-z][a-z_]{1,31}$")
OFFER_SECONDS = 600
MAX_PHONES = 10
MAX_WAITING = 100
MAX_ARGS = 8_000
MAX_RESULT = 20_000
AUDIT_KEEP = 5_000
INFO = b"assimilis-phone-link v1"
PHONE_OPS = {"poll", "result", "caps", "kill", "resume", "confirm", "full_auto"}
_LOCK = threading.RLock()


# ---- storage -----------------------------------------------------------------------------------------------------
def _root() -> Path:
    override = os.environ.get("ASSIMILIS_PHONE_LINK_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "phone_link"


def _read(name: str, default):
    try:
        return json.loads((_root() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(name: str, data) -> None:
    root = _root()
    root.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=root, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, root / name)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _now() -> float:
    return time.time()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _unb64(text: str) -> bytes:
    text = str(text or "")
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def audit(event: str, phone: str = "", actor: str = "", detail: str = "") -> None:
    """Append one line to the audit log. Never secrets: details are summaries, cut to 300 characters."""
    root = _root()
    root.mkdir(parents=True, exist_ok=True)
    row = {"at": round(_now(), 3), "event": event, "phone": phone, "actor": actor, "detail": str(detail)[:300]}
    path = root / "audit.jsonl"
    with _LOCK:
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
        os.chmod(path, 0o600)


def read_audit(limit: int = 200) -> list:
    try:
        lines = (_root() / "audit.jsonl").read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    out = []
    for line in lines[-min(max(1, int(limit)), AUDIT_KEEP):]:
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return list(reversed(out))


# ---- keys --------------------------------------------------------------------------------------------------------
def _core_key() -> X25519PrivateKey:
    """The core's own key pair, made once and kept in the state folder (0600)."""
    path = _root() / "core.key"
    try:
        return X25519PrivateKey.from_private_bytes(_unb64(path.read_text(encoding="ascii").strip()))
    except (OSError, ValueError):
        key = X25519PrivateKey.generate()
        raw = key.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
        _root().mkdir(parents=True, exist_ok=True)
        path.write_text(_b64(raw), encoding="ascii")
        os.chmod(path, 0o600)
        return key


def _public(key) -> bytes:
    pub = key.public_key() if isinstance(key, X25519PrivateKey) else key
    return pub.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def pair_key(own: X25519PrivateKey, their_public: bytes, offer_id: str) -> bytes:
    """The pair's AES key: X25519 shared secret -> HKDF-SHA256 (salt: the offer id)."""
    shared = own.exchange(X25519PublicKey.from_public_bytes(their_public))
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=offer_id.encode("ascii"), info=INFO).derive(shared)


def check_code(core_public: bytes, phone_public: bytes) -> str:
    """The 6 digits both screens show, so the owner can see no one swapped a key."""
    digest = hashlib.sha256(INFO + core_public + phone_public).digest()
    return f"{int.from_bytes(digest[:4], 'big') % 1_000_000:06d}"


def seal(key: bytes, phone: str, mid: str, data: dict) -> str:
    nonce = secrets.token_bytes(12)
    box = AESGCM(key).encrypt(nonce, json.dumps(data, ensure_ascii=False).encode("utf-8"), f"{phone}|{mid}".encode())
    return _b64(nonce + box)


def open_sealed(key: bytes, phone: str, mid: str, sealed: str) -> dict:
    raw = _unb64(sealed)
    return json.loads(AESGCM(key).decrypt(raw[:12], raw[12:], f"{phone}|{mid}".encode()).decode("utf-8"))


def _key_for(phone: dict) -> bytes:
    return pair_key(_core_key(), _unb64(phone["public_key"]), phone["offer"])


# ---- owner ops (signed-in owner on the core) --------------------------------------------------------------------
def offer(body: dict) -> tuple[dict, int]:
    """A one-time pairing offer for the World to show as a QR code."""
    with _LOCK:
        phones = _read("phones.json", {})
        if len([p for p in phones.values() if not p.get("revoked")]) >= MAX_PHONES:
            return {"error": f"at most {MAX_PHONES} phones"}, 409
        offers = {k: v for k, v in _read("offers.json", {}).items() if v.get("expires", 0) > _now()}
        oid = "of-" + secrets.token_hex(8)
        secret = secrets.token_urlsafe(24)
        offers[oid] = {"secret": _hash(secret), "expires": _now() + OFFER_SECONDS,
                       "label": str(body.get("label") or "My phone")[:40]}
        _write("offers.json", offers)
    audit("pair.offer", actor="owner", detail=oid)
    return {"offer": oid, "secret": secret, "core_key": _b64(_public(_core_key())), "expires_in": OFFER_SECONDS,
            "note": "Scan this on the phone and approve it there. It works once, for 10 minutes."}, 200


def list_phones(_body=None) -> tuple[dict, int]:
    phones = _read("phones.json", {})
    keep = ("id", "label", "platform", "paired_at", "revoked", "killed", "full_auto", "caps", "seen", "check_code")
    view = [{k: p.get(k) for k in keep} for p in phones.values()]
    return {"phones": sorted(view, key=lambda p: p.get("paired_at") or 0), "capabilities": list(CAPABILITIES),
            "high_risk": sorted(HIGH_RISK)}, 200


def needs_confirm(action: str) -> bool:
    return any(word in action for word in HIGH_RISK)


def act(body: dict, actor: str = "agent") -> tuple[dict, int]:
    """Queue one action for a phone. Refused unless the phone is paired, live and the capability is switched on."""
    pid, cap, action = str(body.get("phone") or ""), str(body.get("capability") or ""), str(body.get("action") or "")
    args = body.get("args") if isinstance(body.get("args"), dict) else {}
    if cap not in CAPABILITIES or not ACTION_RE.match(action):
        return {"error": "unknown capability or action"}, 400
    if len(json.dumps(args)) > MAX_ARGS:
        return {"error": "args too large"}, 413
    with _LOCK:
        phones = _read("phones.json", {})
        phone = phones.get(pid)
        if not phone or phone.get("revoked"):
            return {"error": "no such paired phone"}, 404
        if phone.get("killed"):
            audit("act.refused", pid, actor, f"{cap}.{action}: the kill switch is on")
            return {"error": "the kill switch is on for this phone"}, 423
        if not (phone.get("caps") or {}).get(cap):
            audit("act.refused", pid, actor, f"{cap}.{action}: capability off")
            return {"error": f"{cap} is off on this phone; the owner switches it on in the phone's settings"}, 403
        waiting = _read("waiting.json", [])
        if len([m for m in waiting if m.get("phone") == pid]) >= MAX_WAITING:
            return {"error": "too many waiting actions"}, 429
        # Only the phone's own Full Auto lowers the yes; nothing the caller sends can (a "confirm" or "mode" in the
        # body is ignored).
        high_risk = needs_confirm(action)
        full_auto = bool(phone.get("full_auto"))
        confirm = high_risk and not full_auto
        summary = str(body.get("summary") or f"{action.replace('_', ' ')} ({cap})")[:200]
        mid = "pm-" + secrets.token_hex(8)
        payload = {"capability": cap, "action": action, "args": args, "confirm": confirm, "high_risk": high_risk,
                   "full_auto": full_auto, "summary": summary}
        waiting.append({"id": mid, "phone": pid, "at": _now(), "box": seal(_key_for(phone), pid, mid, payload)})
        _write("waiting.json", waiting)
        results = _read("results.json", {})
        results[mid] = {"phone": pid, "state": "waiting", "confirm": confirm, "high_risk": high_risk,
                        "full_auto": full_auto, "summary": summary, "at": _now()}
        _write("results.json", results)
    tag = (" [needs the owner on the phone]" if confirm
           else " [high-risk, run by the phone's Full Auto]" if high_risk else "")
    audit("act", pid, actor, f"{summary}{tag}")
    return {"id": mid, "confirm": confirm, "high_risk": high_risk, "full_auto": full_auto, "state": "waiting"}, 200


def get_result(body: dict) -> tuple[dict, int]:
    """An action's state for the owner. The phone's output is kept sealed on disk and opened only here."""
    r = _read("results.json", {}).get(str(body.get("id") or ""))
    if not r:
        return {"error": "no such action"}, 404
    view = {k: v for k, v in r.items() if k != "box"}
    phone = _read("phones.json", {}).get(r.get("phone"))
    if r.get("box") and phone:
        try:
            view["output"] = str(open_sealed(_key_for(phone), phone["id"], str(body.get("id")), r["box"]).get("output")
                                 or "")[:MAX_RESULT]
        except Exception:
            view["output"] = ""
    return view, 200


def set_cap_off(body: dict) -> tuple[dict, int]:
    """The World may switch a capability off, never on (that is done on the phone)."""
    pid, cap = str(body.get("phone") or ""), str(body.get("capability") or "")
    with _LOCK:
        phones = _read("phones.json", {})
        if pid not in phones or cap not in CAPABILITIES:
            return {"error": "no such phone or capability"}, 404
        phones[pid].setdefault("caps", {})[cap] = False
        _write("phones.json", phones)
    audit("caps.off", pid, "owner", cap)
    return {"phone": pid, "caps": phones[pid]["caps"]}, 200


def set_full_auto_off(body: dict) -> tuple[dict, int]:
    """The World may switch a phone's Full Auto off, never on (that is done on the phone)."""
    pid = str(body.get("phone") or "")
    with _LOCK:
        phones = _read("phones.json", {})
        if pid not in phones:
            return {"error": "no such phone"}, 404
        was = bool(phones[pid].get("full_auto"))
        phones[pid]["full_auto"] = False
        _write("phones.json", phones)
    if was:
        audit("full_auto.off", pid, "owner", "high-risk actions wait for the owner's yes on the phone again")
    return {"phone": pid, "full_auto": False}, 200


def revoke(body: dict) -> tuple[dict, int]:
    pid = str(body.get("phone") or "")
    with _LOCK:
        phones = _read("phones.json", {})
        if pid not in phones:
            return {"error": "no such phone"}, 404
        phones[pid].update({"revoked": True, "token": "", "killed": True, "full_auto": False})
        _write("phones.json", phones)
        _write("waiting.json", [m for m in _read("waiting.json", []) if m.get("phone") != pid])
    audit("revoke", pid, "owner", "token revoked; the phone must pair again")
    return {"phone": pid, "revoked": True}, 200


def kill(body: dict, actor: str = "owner", own_phone: str = "") -> tuple[dict, int]:
    """Cut the agent's access at once: one phone, or every phone (`"phone": "all"`). Waiting actions are dropped."""
    target = own_phone or str(body.get("phone") or "all")
    with _LOCK:
        phones = _read("phones.json", {})
        hit = [pid for pid in phones if target in ("all", pid)]
        if not hit:
            return {"error": "no such phone"}, 404
        for pid in hit:
            phones[pid]["killed"] = True
            phones[pid]["full_auto"] = False                          # turning back on never brings Full Auto back
        _write("phones.json", phones)
        _write("waiting.json", [m for m in _read("waiting.json", []) if m.get("phone") not in hit])
        results = _read("results.json", {})
        for r in results.values():
            if r.get("phone") in hit and r.get("state") == "waiting":
                r["state"] = "stopped"
        _write("results.json", results)
    for pid in hit:
        audit("kill", pid, actor, "the agent's access is cut")
    return {"killed": hit}, 200


# ---- phone ops (the phone's own token) ---------------------------------------------------------------------------
def _pairing_parts(raw: str) -> tuple[str, str]:
    """`aphp_<offer>.<secret>`: the pairing bearer the phone builds from the QR code."""
    m = re.fullmatch(r"aphp_(of-[a-f0-9]{16})\.([A-Za-z0-9_-]{20,64})", str(raw or ""))
    return (m.group(1), m.group(2)) if m else ("", "")


def bearer_ok(raw: str) -> bool:
    """For the World server's sign-in check: a live phone token, or a pairing bearer for a live offer."""
    if verify_phone_token(raw):
        return True
    oid, secret = _pairing_parts(raw)
    o = _read("offers.json", {}).get(oid) if oid else None
    return bool(o and o.get("expires", 0) > _now() and hmac.compare_digest(o.get("secret", ""), _hash(secret)))


def pair_complete(body: dict, oid: str, secret: str) -> tuple[dict, int]:
    """Sent by the phone after its owner approved the pairing on the phone."""
    if body.get("approved_on_phone") is not True:
        return {"error": "pairing is approved on the phone"}, 400
    try:
        phone_public = _unb64(str(body.get("phone_key") or ""))
        X25519PublicKey.from_public_bytes(phone_public)
    except ValueError:
        return {"error": "bad phone key"}, 400
    with _LOCK:
        offers = _read("offers.json", {})
        o = offers.pop(oid, None)                                      # one use, whatever happens next
        _write("offers.json", offers)
        if not o or o.get("expires", 0) <= _now() or not hmac.compare_digest(o.get("secret", ""), _hash(secret)):
            audit("pair.refused", actor="phone", detail=oid or "no offer")
            return {"error": "this pairing offer is not valid; make a new one"}, 403
        pid = "ph-" + secrets.token_hex(6)
        token = "aphn_" + secrets.token_urlsafe(32)
        core_public = _public(_core_key())
        platform = str(body.get("platform") or "")
        phones = _read("phones.json", {})
        phones[pid] = {"id": pid, "label": o.get("label") or "My phone", "offer": oid, "public_key": _b64(phone_public),
                       "token": _hash(token), "platform": platform if platform in ("android", "ios") else "android",
                       "paired_at": _now(), "revoked": False, "killed": False, "full_auto": False,
                       "caps": {c: False for c in CAPABILITIES}, "check_code": check_code(core_public, phone_public)}
        _write("phones.json", phones)
    audit("pair", pid, "phone", f"paired {phones[pid]['label']} ({phones[pid]['platform']}); every capability off")
    return {"phone": pid, "token": token, "check_code": phones[pid]["check_code"]}, 200


def verify_phone_token(raw: str) -> dict | None:
    if not str(raw or "").startswith("aphn_"):
        return None
    want = _hash(raw)
    for p in _read("phones.json", {}).values():
        if p.get("token") and not p.get("revoked") and hmac.compare_digest(p["token"], want):
            return p
    return None


def _phone_handle(op: str, body: dict, phone: dict) -> tuple[dict, int]:
    pid = phone["id"]
    if op == "kill":
        return kill(body, actor="phone", own_phone=pid)
    if op == "full_auto":
        return _phone_full_auto(pid, body)
    with _LOCK:
        phones = _read("phones.json", {})
        me = phones.get(pid) or {}
        me["seen"] = _now()
        if op == "resume":                                             # only the phone turns the agent back on
            me["killed"] = False
        if op == "caps":
            asked = body.get("caps") if isinstance(body.get("caps"), dict) else {}
            me["caps"] = {c: bool(asked.get(c)) for c in CAPABILITIES}
        phones[pid] = me
        _write("phones.json", phones)
    if op == "resume":
        audit("resume", pid, "phone", "the owner turned the agent's access back on")
        return {"killed": False}, 200
    if op == "caps":
        on = [c for c, v in me["caps"].items() if v]
        audit("caps", pid, "phone", "on: " + (", ".join(on) or "none"))
        return {"caps": me["caps"]}, 200
    if op == "poll":
        if me.get("killed"):
            return {"killed": True, "full_auto": False, "messages": []}, 200
        mine = [m for m in _read("waiting.json", []) if m.get("phone") == pid]
        # While the agent has access the phone must show it, in every mode.
        return {"killed": False, "full_auto": bool(me.get("full_auto")), "show_access_notice": True,
                "messages": [{"id": m["id"], "box": m["box"]} for m in mine]}, 200
    if op in ("result", "confirm"):
        with _LOCK:
            return _phone_result(pid, me, body)
    return {"error": "Unknown op"}, 400


def _phone_full_auto(pid: str, body: dict) -> tuple[dict, int]:
    """The phone switches its own Full Auto on or off. On needs a live phone that says its access notice is showing."""
    on = body.get("on") is True
    with _LOCK:
        phones = _read("phones.json", {})
        me = phones.get(pid) or {}
        if on and me.get("killed"):
            return {"error": "the kill switch is on; turn the agent back on first"}, 423
        if on and body.get("notice") is not True:
            return {"error": "the phone must show that the agent has access before Full Auto goes on"}, 409
        was = bool(me.get("full_auto"))
        me["full_auto"] = on
        me["seen"] = _now()
        phones[pid] = me
        _write("phones.json", phones)
    if on != was:
        audit("full_auto.on" if on else "full_auto.off", pid, "owner on the phone",
              "sends, calls, payments, deletes and posts run without asking" if on
              else "high-risk actions wait for the owner's yes again")
    return {"full_auto": on}, 200


def _phone_result(pid: str, me: dict, body: dict) -> tuple[dict, int]:
    """A result or the owner's yes/no from the phone, opened with the pair's key. Called under the lock."""
    mid = str(body.get("id") or "")
    results = _read("results.json", {})
    r = results.get(mid)
    if not r or r.get("phone") != pid:
        return {"error": "that action is not this phone's"}, 403
    try:
        data = open_sealed(_key_for(me), pid, mid, str(body.get("box") or ""))
    except Exception:
        return {"error": "the result could not be opened"}, 400
    state = str(data.get("state") or "")
    if state not in ("done", "failed", "declined", "confirmed"):
        return {"error": "bad state"}, 400
    if r.get("confirm") and state == "done" and not r.get("confirmed"):
        audit("result.refused", pid, "phone", f"{r.get('summary')}: done without the owner's yes")
        return {"error": "a high-risk action needs the owner's yes first"}, 409
    if len(str(body.get("box"))) > MAX_RESULT * 2:
        return {"error": "result too large"}, 413
    r.update({"state": state, "updated": _now(), "confirmed": r.get("confirmed") or state == "confirmed"})
    if state != "confirmed":
        r["box"] = str(body.get("box"))                                # the output stays sealed on disk
    results[mid] = r
    _write("results.json", results)
    if state != "confirmed":
        _write("waiting.json", [m for m in _read("waiting.json", []) if m.get("id") != mid])
    audit(f"result.{state}", pid, "owner on the phone" if state in ("confirmed", "declined") else "phone",
          r.get("summary"))
    return {"id": mid, "state": state}, 200


OWNER_OPS = {"offer": offer, "list": list_phones, "act": act, "result_get": get_result, "cap_off": set_cap_off,
             "full_auto_off": set_full_auto_off, "revoke": revoke, "kill": kill}


def handle(body, bearer: str = "", owner: bool = False, device: dict | None = None) -> tuple[dict, int]:
    """One entry point: a phone with its own token, a phone pairing with an offer's bearer, a linked desktop's device
    token (it may only stop phones: the tray's kill switch), or the signed-in owner on the core. A bearer never
    speaks for the owner."""
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "")
    if device is not None:
        if op != "kill":
            return {"error": "a desktop's device token can only stop phones here"}, 403
        name = str(device.get("name") or device.get("device") or "a desktop")[:60]
        return kill(body, actor=f"desktop ({name})")
    if bearer.startswith("aphp_"):
        if op != "pair_complete":
            return {"error": "a pairing offer can only complete a pairing"}, 403
        return pair_complete(body, *_pairing_parts(bearer))
    if bearer:
        phone = verify_phone_token(bearer)
        if not phone:
            return {"error": "this phone is not paired"}, 401
        if op not in PHONE_OPS:
            return {"error": "Forbidden for a phone token"}, 403
        return _phone_handle(op, body, phone)
    if not owner:
        return {"error": "sign in"}, 401
    if op == "audit":
        return {"entries": read_audit(int(body.get("limit") or 200))}, 200
    fn = OWNER_OPS.get(op)
    return fn(body) if fn else ({"error": "Unknown op"}, 400)
