"""Part 3 — Phone & Desktop Sharing + Companion Hub Bridge (the OpenMausBot way).

Connects the owner's phone (`wearecyberrock/Assimilis-mobile`) and desktop/Companion PC to this Assimilis home base
(VPS now, PC later) with:

* **QR pairing** (`assimilis://pair?...`): one-time high-entropy token (`ashr_pair_*`), 6-digit SAS check code,
  this server's X25519 transport public key, P-256 HPKE recipient public key, and prioritised connection routes
  (`hosted`, `tailnet`, `lan`, `relay`) with an end-to-end descriptor `{v: 1, k, h?, r?}` matching OpenMausBot's
  `packages/phone-protocol/src/pairing-link.ts`.
* **End-to-end encrypted sync**:
  - **Models** (`sync_models`): unified `/api/models/all` catalog + per-agent chosen models.
  - **Memory** (`sync_memory`): bidirectional delta sync via `world_memory.changes` / `world_memory.merge` plus
    `memory_hub` recall context.
  - **Keys & MCP servers** (`sync_keys`): HPKE-style P-256 ephemeral ECDH + HKDF-SHA256 + AES-256-GCM sealed
    envelope bound to the peer's pinned P-256 public key (so relays/proxies never see plaintext secrets). Every key
    sync is audited in both `key_vault` and `device_share`.
* **Companion hub jobs**: a paired desktop/Companion polls `companion_poll` and returns E2EE-sealed results via
  `companion_result`, enabling `agent_runtimes.run_companion` to run real hub jobs on the owner's PC.

State: `<STATE_DIR>/device_share/` (`0700` dir, `0600` files, tokens stored only as SHA-256 hashes).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

logger = logging.getLogger(__name__)

PROTOCOL_VERSION = 1
PAIR_PREFIX = "ashr_pair_"
DEV_PREFIX = "ashr_dev_"
OFFER_SECONDS = 600
MAX_PEERS = 16
MAX_AUDIT = 2000
ONLINE_SECONDS = 120
COMPANION_POLL_WAIT_S = 180
MAX_JOB_BYTES = 64_000

E2E_INFO = b"assimilis-device-share-e2e v1"
HPKE_INFO = b"assimilis-device-share-hpke-keys v1"

PEER_ID_RE = re.compile(r"^peer-[a-f0-9]{12}$")
JOB_ID_RE = re.compile(r"^cjob-[a-f0-9]{12}$")
PAIR_TOKEN_RE = re.compile(r"^ashr_pair_[A-Za-z0-9_-]{32,64}$")
DEV_TOKEN_RE = re.compile(r"^ashr_dev_[A-Za-z0-9_-]{32,80}$")
B64U_RE = re.compile(r"^[A-Za-z0-9_-]+$")
VALID_KINDS = ("phone", "desktop", "companion")
VALID_PLATFORMS = ("android", "ios", "mac", "windows", "linux")
ENDPOINT_KINDS = ("hosted", "tailnet", "lan", "relay")

PEER_OPS = {
    "ping",
    "sync_models",
    "sync_memory",
    "sync_keys",
    "sync_bundle",
    "companion_poll",
    "companion_result",
}
OWNER_OPS = {
    "offer",
    "list",
    "routes",
    "revoke",
    "set_scopes",
    "audit",
    "companion_status",
}

_LOCK = threading.RLock()
_JOB_EVENTS: dict[str, threading.Event] = {}


# ── storage & helpers ────────────────────────────────────────────────────────────────────────────────────────

def _root() -> Path:
    override = os.environ.get("ASSIMILIS_DEVICE_SHARE_DIR", "").strip()
    if override:
        p = Path(override)
    else:
        from api.config import STATE_DIR
        p = Path(STATE_DIR) / "device_share"
    p.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(p, 0o700)
    except OSError:
        pass
    return p


def _read(name: str, default: Any) -> Any:
    try:
        return json.loads((_root() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(name: str, data: Any) -> None:
    root = _root()
    fd, tmp = tempfile.mkstemp(dir=root, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False)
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


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _unb64u(text: str) -> bytes:
    s = str(text or "").strip()
    if not s or not B64U_RE.match(s):
        raise ValueError("invalid base64url")
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _sha256_hex(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def audit(event: str, peer: str = "", actor: str = "", detail: str = "") -> None:
    root = _root()
    row = {
        "at": round(_now(), 3),
        "event": str(event)[:60],
        "peer": str(peer)[:40],
        "actor": str(actor)[:40],
        "detail": str(detail)[:300],
    }
    p = root / "audit.jsonl"
    with _LOCK:
        try:
            lines = p.read_text(encoding="utf-8").splitlines()[-(MAX_AUDIT - 1):] if p.is_file() else []
        except OSError:
            lines = []
        lines.append(json.dumps(row, ensure_ascii=False))
        fd, tmp = tempfile.mkstemp(dir=root, prefix=".tmp-aud-")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write("\n".join(lines) + "\n")
            os.chmod(tmp, 0o600)
            os.replace(tmp, p)
        except Exception:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise


def read_audit(limit: int = 100) -> list[dict[str, Any]]:
    p = _root() / "audit.jsonl"
    try:
        lines = p.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    out = []
    for line in lines[-min(max(1, int(limit or 100)), MAX_AUDIT):]:
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return list(reversed(out))


# ── server cryptographic identities (X25519 transport + P-256 HPKE secret key) ───────────────────────────────

def _server_x25519() -> X25519PrivateKey:
    p = _root() / "server_x25519.key"
    try:
        return X25519PrivateKey.from_private_bytes(_unb64u(p.read_text(encoding="ascii").strip()))
    except (OSError, ValueError):
        key = X25519PrivateKey.generate()
        raw = key.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
        p.write_text(_b64u(raw), encoding="ascii")
        os.chmod(p, 0o600)
        return key


def server_x25519_public_b64u() -> str:
    pub = _server_x25519().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return _b64u(pub)


def _server_p256() -> ec.EllipticCurvePrivateKey:
    p = _root() / "server_p256.pem"
    try:
        loaded = serialization.load_pem_private_key(p.read_bytes(), password=None)
        if isinstance(loaded, ec.EllipticCurvePrivateKey):
            return loaded
    except (OSError, ValueError):
        pass
    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    p.write_bytes(pem)
    os.chmod(p, 0o600)
    return key


def p256_public_b64u(key: ec.EllipticCurvePrivateKey | ec.EllipticCurvePublicKey) -> str:
    """Uncompressed 65-byte SEC1 P-256 point, base64url (87 chars) — matches OpenMausBot `secretKey`."""
    pub = key.public_key() if isinstance(key, ec.EllipticCurvePrivateKey) else key
    raw = pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return _b64u(raw)


def parse_p256_public(b64u: str) -> ec.EllipticCurvePublicKey:
    raw = _unb64u(b64u)
    if len(raw) != 65 or raw[0] != 0x04:
        raise ValueError("P-256 public key must be a 65-byte uncompressed point")
    return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)


def server_host_id() -> str:
    """Short 16-byte (22-char base64url) stable host identifier derived from server P-256 public key."""
    pub_raw = _unb64u(p256_public_b64u(_server_p256()))
    return _b64u(hashlib.sha256(b"assimilis-host-id v1" + pub_raw).digest()[:16])


def check_code(server_pub: bytes, peer_pub: bytes) -> str:
    """6-digit SAS code both screens display so the owner can confirm no key swap."""
    digest = hashlib.sha256(E2E_INFO + server_pub + peer_pub).digest()
    return f"{int.from_bytes(digest[:4], 'big') % 1_000_000:06d}"


# ── X25519 pair channel E2EE (Companion jobs & peer messages) ────────────────────────────────────────────────

def derive_pair_key(own: X25519PrivateKey, their_pub_bytes: bytes, offer_id: str) -> bytes:
    shared = own.exchange(X25519PublicKey.from_public_bytes(their_pub_bytes))
    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=offer_id.encode("ascii"),
        info=E2E_INFO,
    ).derive(shared)


def seal_e2e(key: bytes, peer_id: str, msg_id: str, data: dict[str, Any]) -> str:
    nonce = secrets.token_bytes(12)
    aad = f"{peer_id}|{msg_id}".encode("utf-8")
    ct = AESGCM(key).encrypt(nonce, json.dumps(data, ensure_ascii=False).encode("utf-8"), aad)
    return _b64u(nonce + ct)


def open_e2e(key: bytes, peer_id: str, msg_id: str, sealed: str) -> dict[str, Any]:
    raw = _unb64u(sealed)
    if len(raw) < 28:
        raise ValueError("sealed message too short")
    aad = f"{peer_id}|{msg_id}".encode("utf-8")
    pt = AESGCM(key).decrypt(raw[:12], raw[12:], aad)
    return json.loads(pt.decode("utf-8"))


# ── HPKE-style P-256 sealed envelope for key vault sync (DHKEM P-256 + HKDF-SHA256 + AES-256-GCM) ───────────

def seal_hpke_envelope(
    recipient_p256_b64u: str,
    payload: dict[str, Any],
    *,
    peer_id: str,
    purpose: str = "key-sync",
) -> dict[str, Any]:
    """Seal ``payload`` to ``recipient_p256_b64u`` using ephemeral P-256 ECDH + HKDF-SHA256 + AES-256-GCM.

    Mirrors OpenMausBot's `phone-secret-envelope` shape (`version`, `keyId`, `peerId`, `purpose`,
    `encapsulatedKey`, `nonce`, `ciphertext`) so relays/proxies never see plaintext keys.
    """
    rec_pub = parse_p256_public(recipient_p256_b64u)
    rec_raw = rec_pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    eph_priv = ec.generate_private_key(ec.SECP256R1())
    eph_raw = eph_priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    shared = eph_priv.exchange(ec.ECDH(), rec_pub)
    key_id = _b64u(hashlib.sha256(rec_raw).digest()[:16])
    salt = hashlib.sha256(eph_raw + rec_raw).digest()
    aead_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=HPKE_INFO + f"|{purpose}".encode("ascii"),
    ).derive(shared)
    nonce = secrets.token_bytes(12)
    aad = f"v{PROTOCOL_VERSION}|{peer_id}|{key_id}|{purpose}".encode("utf-8")
    ct = AESGCM(aead_key).encrypt(nonce, json.dumps(payload, ensure_ascii=False).encode("utf-8"), aad)
    return {
        "version": PROTOCOL_VERSION,
        "alg": "P256-HKDF-SHA256-AES256GCM",
        "peerId": peer_id,
        "keyId": key_id,
        "purpose": purpose,
        "encapsulatedKey": _b64u(eph_raw),
        "nonce": _b64u(nonce),
        "ciphertext": _b64u(ct),
    }


def open_hpke_envelope(recipient_priv: ec.EllipticCurvePrivateKey, envelope: dict[str, Any]) -> dict[str, Any]:
    """Open an envelope produced by ``seal_hpke_envelope`` (used by desktop/phone clients and tests)."""
    if int(envelope.get("version") or 0) != PROTOCOL_VERSION:
        raise ValueError("unsupported envelope version")
    eph_pub = parse_p256_public(str(envelope.get("encapsulatedKey") or ""))
    eph_raw = eph_pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    rec_raw = recipient_priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    expected_kid = _b64u(hashlib.sha256(rec_raw).digest()[:16])
    key_id = str(envelope.get("keyId") or "")
    if not hmac.compare_digest(key_id, expected_kid):
        raise ValueError("envelope keyId does not match recipient key")
    shared = recipient_priv.exchange(ec.ECDH(), eph_pub)
    purpose = str(envelope.get("purpose") or "key-sync")
    salt = hashlib.sha256(eph_raw + rec_raw).digest()
    aead_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=HPKE_INFO + f"|{purpose}".encode("ascii"),
    ).derive(shared)
    peer_id = str(envelope.get("peerId") or "")
    aad = f"v{PROTOCOL_VERSION}|{peer_id}|{key_id}|{purpose}".encode("utf-8")
    pt = AESGCM(aead_key).decrypt(_unb64u(str(envelope.get("nonce") or "")), _unb64u(str(envelope.get("ciphertext") or "")), aad)
    return json.loads(pt.decode("utf-8"))


# ── route discovery (Hosted / Tailscale / LAN / Relay — OpenMausBot pattern) ────────────────────────────────

def _in_tailscale_range(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if isinstance(addr, ipaddress.IPv4Address):
        return addr in ipaddress.IPv4Network("100.64.0.0/10")
    return addr in ipaddress.IPv6Network("fd7a:115c:a1e0::/48")


def _clean_origin(raw: str, *, require_https: bool = False) -> str | None:
    s = str(raw or "").strip().rstrip("/")
    if not s:
        return None
    try:
        u = urlparse(s)
    except ValueError:
        return None
    if u.scheme not in (("https",) if require_https else ("http", "https")):
        return None
    if not u.hostname or u.username or u.password or (u.path not in ("", "/")) or u.query or u.fragment:
        return None
    port = f":{u.port}" if u.port else ""
    return f"{u.scheme}://{u.hostname.lower()}{port}"


def _detect_local_ips() -> tuple[list[str], list[str]]:
    """Return (tailnet_ips, lan_ips) without blocking on external DNS."""
    tailnet: list[str] = []
    lan: list[str] = []
    seen: set[str] = set()
    # Try `ip -o addr show` on Linux (fast, no external deps)
    try:
        out = subprocess.check_output(["ip", "-o", "addr", "show"], stderr=subprocess.DEVNULL, timeout=2).decode("utf-8", "ignore")
        for m in re.finditer(r"\binet6?\s+([0-9a-fA-F:.]+)/\d+", out):
            ip_s = m.group(1)
            if ip_s in seen:
                continue
            seen.add(ip_s)
            try:
                addr = ipaddress.ip_address(ip_s)
            except ValueError:
                continue
            if addr.is_loopback or addr.is_link_local or addr.is_multicast:
                continue
            if _in_tailscale_range(ip_s):
                tailnet.append(ip_s)
            elif isinstance(addr, ipaddress.IPv4Address) and addr.is_private:
                lan.append(ip_s)
    except Exception:
        pass
    if not lan:
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            try:
                sock.connect(("10.255.255.255", 1))
                ip_s = sock.getsockname()[0]
                if ip_s and not ip_s.startswith("127.") and ip_s not in seen:
                    if _in_tailscale_range(ip_s):
                        tailnet.append(ip_s)
                    else:
                        lan.append(ip_s)
            finally:
                sock.close()
        except OSError:
            pass
    return tailnet[:4], lan[:4]


def discover_routes(*, request_origin: str = "") -> dict[str, Any]:
    """Discover prioritized connection routes (hosted, tailnet, lan, relay) for QR pairing."""
    port = int(os.environ.get("HERMES_WEBUI_PORT") or os.environ.get("PORT") or "8790")
    endpoints: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    def _add(url: str | None, kind: str, priority: int) -> None:
        if not url or url in seen_urls or kind not in ENDPOINT_KINDS:
            return
        seen_urls.add(url)
        endpoints.append({"url": url, "kind": kind, "priority": priority})

    # 1. Hosted HTTPS origin (VPS home base, e.g. https://elevedenbot.tech)
    hosted_env = os.environ.get("ASSIMILIS_PUBLIC_ORIGIN", "").strip()
    if not hosted_env and request_origin and request_origin.startswith("https://"):
        hosted_env = request_origin
    if not hosted_env and os.environ.get("ASSIMILIS_REQUIRE_LOGIN") == "1":
        hosted_env = "https://elevedenbot.tech"
    _add(_clean_origin(hosted_env, require_https=True), "hosted", 10)

    # 2. Tailscale tailnet (either `tailscale serve` HTTPS origin or tailnet interface IP)
    ts_served = os.environ.get("ASSIMILIS_TAILNET_SERVED", "").strip()
    ts_name = os.environ.get("ASSIMILIS_TAILNET_NAME", "").strip().lower().rstrip(".")
    if ts_served:
        _add(_clean_origin(ts_served, require_https=True), "tailnet", 20)
    elif ts_name and ts_name.endswith(".ts.net"):
        _add(_clean_origin(f"http://{ts_name}:{port}"), "tailnet", 21)

    tailnet_ips, lan_ips = _detect_local_ips()
    for idx, ip_s in enumerate(tailnet_ips):
        host = f"[{ip_s}]" if ":" in ip_s else ip_s
        _add(_clean_origin(f"http://{host}:{port}"), "tailnet", 22 + idx)

    # 3. Local LAN routes (for desktop / same Wi-Fi pairing)
    for idx, ip_s in enumerate(lan_ips):
        _add(_clean_origin(f"http://{ip_s}:{port}"), "lan", 30 + idx)

    # 4. WebSocket / HTTP splice relay (optional, end-to-end encrypted)
    relay_raw = os.environ.get("ASSIMILIS_RELAY_URLS") or os.environ.get("ASSIMILIS_RELAY_URL") or ""
    relay_hosts: list[str] = []
    for idx, part in enumerate([x.strip() for x in relay_raw.split(",") if x.strip()][:4]):
        cleaned = _clean_origin(part, require_https=True)
        if cleaned:
            _add(cleaned, "relay", 40 + idx)
            relay_hosts.append(urlparse(cleaned).hostname or "")
        elif re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", part.lower()):
            _add(f"https://{part.lower()}", "relay", 40 + idx)
            relay_hosts.append(part.lower())

    endpoints.sort(key=lambda e: e["priority"])
    e2e_desc: dict[str, Any] = {
        "v": PROTOCOL_VERSION,
        "k": p256_public_b64u(_server_p256()),
        "h": server_host_id(),
    }
    if relay_hosts:
        e2e_desc["r"] = relay_hosts[:4]

    return {
        "endpoints": endpoints[:8],
        "host_id": server_host_id(),
        "e2e": e2e_desc,
        "x25519": server_x25519_public_b64u(),
        "secret_key": p256_public_b64u(_server_p256()),
    }


def build_pairing_link(
    *,
    token: str,
    code: str,
    name: str,
    routes: dict[str, Any],
) -> str:
    """Build an `assimilis://pair?...` URI following OpenMausBot's `phonePairingLink` layout."""
    endpoints = routes.get("endpoints") or []
    primary = endpoints[0]["url"] if endpoints else "http://127.0.0.1:8790"
    fields: list[tuple[str, str]] = [
        ("address", primary),
        ("token", token),
        ("code", code),
        ("name", name.strip()[:48] or "Assimilis"),
    ]
    if endpoints:
        ep_b64 = _b64u(json.dumps(endpoints, separators=(",", ":")).encode("utf-8"))
        fields.append(("endpoints", ep_b64))
    if routes.get("secret_key"):
        fields.append(("secretKey", str(routes["secret_key"])))
    if routes.get("x25519"):
        fields.append(("x25519", str(routes["x25519"])))
    if routes.get("e2e"):
        e2e_b64 = _b64u(json.dumps(routes["e2e"], separators=(",", ":")).encode("utf-8"))
        fields.append(("e2e", e2e_b64))
    return "assimilis://pair?" + "&".join(f"{k}={quote(v, safe='')}" for k, v in fields)


# ── bearer verification (used by auth.py) ────────────────────────────────────────────────────────────────────

def _find_offer_by_token(raw_token: str) -> tuple[str, dict[str, Any]] | tuple[None, None]:
    if not PAIR_TOKEN_RE.match(str(raw_token or "")):
        return None, None
    want = _sha256_hex(raw_token)
    offers = _read("offers.json", {})
    now = _now()
    for oid, o in offers.items():
        if o.get("expires", 0) > now and o.get("token_hash") and hmac.compare_digest(o["token_hash"], want):
            return oid, o
    return None, None


def verify_peer_token(raw_token: str) -> dict[str, Any] | None:
    if not DEV_TOKEN_RE.match(str(raw_token or "")):
        return None
    want = _sha256_hex(raw_token)
    for peer in _read("peers.json", {}).values():
        if peer.get("token_hash") and not peer.get("revoked") and hmac.compare_digest(peer["token_hash"], want):
            return peer
    return None


def bearer_ok(raw_token: str) -> bool:
    if verify_peer_token(raw_token):
        return True
    oid, _ = _find_offer_by_token(raw_token)
    return bool(oid)


# ── owner operations ─────────────────────────────────────────────────────────────────────────────────────────

def create_offer(body: dict[str, Any], *, request_origin: str = "") -> tuple[dict[str, Any], int]:
    """Create a one-time 10-minute QR pairing offer for a phone, desktop, or Companion."""
    label = str(body.get("label") or "My device").strip()[:48] or "My device"
    kind = str(body.get("kind") or "phone").strip().lower()
    if kind not in VALID_KINDS:
        kind = "phone"
    share_keys = body.get("share_keys", True) is not False
    companion_hub = bool(body.get("companion_hub", kind in ("desktop", "companion")))

    with _LOCK:
        peers = _read("peers.json", {})
        active = [p for p in peers.values() if not p.get("revoked")]
        if len(active) >= MAX_PEERS:
            return {"error": f"at most {MAX_PEERS} paired devices"}, 409
        offers = {k: v for k, v in _read("offers.json", {}).items() if v.get("expires", 0) > _now()}
        oid = "so-" + secrets.token_hex(8)
        token = PAIR_PREFIX + secrets.token_urlsafe(32)
        pin = f"{secrets.randbelow(1_000_000):06d}"
        offers[oid] = {
            "id": oid,
            "token_hash": _sha256_hex(token),
            "pin": pin,
            "label": label,
            "kind": kind,
            "share_keys": share_keys,
            "companion_hub": companion_hub,
            "created": round(_now(), 3),
            "expires": round(_now() + OFFER_SECONDS, 3),
        }
        _write("offers.json", offers)

    routes = discover_routes(request_origin=request_origin)
    server_name = str(body.get("server_name") or os.environ.get("ASSIMILIS_SERVER_NAME") or socket.gethostname() or "Assimilis")[:48]
    link = build_pairing_link(token=token, code=pin, name=server_name, routes=routes)
    audit("pair.offer", actor="owner", detail=f"{oid} ({kind}: {label})")
    return {
        "offer_id": oid,
        "token": token,
        "code": pin,
        "link": link,
        "expires_in": OFFER_SECONDS,
        "kind": kind,
        "label": label,
        "routes": routes,
    }, 200


def list_peers(_body: dict[str, Any] | None = None, *, request_origin: str = "") -> tuple[dict[str, Any], int]:
    peers = _read("peers.json", {})
    now = _now()
    rows = []
    for p in peers.values():
        last_seen = float(p.get("seen") or 0)
        rows.append({
            "id": p.get("id"),
            "label": p.get("label"),
            "kind": p.get("kind"),
            "platform": p.get("platform"),
            "paired_at": p.get("paired_at"),
            "seen": last_seen,
            "online": (not p.get("revoked")) and (now - last_seen) < ONLINE_SECONDS,
            "revoked": bool(p.get("revoked")),
            "check_code": p.get("check_code"),
            "scopes": dict(p.get("scopes") or {}),
            "has_hpke_key": bool(p.get("secret_public_key")),
        })
    rows.sort(key=lambda r: r.get("paired_at") or 0, reverse=True)
    return {"peers": rows, "routes": discover_routes(request_origin=request_origin)}, 200


def revoke_peer(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    pid = str(body.get("peer_id") or body.get("id") or "").strip()
    with _LOCK:
        peers = _read("peers.json", {})
        if pid not in peers:
            return {"error": "no such paired device"}, 404
        peers[pid].update({"revoked": True, "token_hash": ""})
        _write("peers.json", peers)
    audit("pair.revoke", peer=pid, actor="owner", detail="device revoked")
    return {"peer_id": pid, "revoked": True}, 200


def set_peer_scopes(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    pid = str(body.get("peer_id") or body.get("id") or "").strip()
    scopes = body.get("scopes") if isinstance(body.get("scopes"), dict) else {}
    with _LOCK:
        peers = _read("peers.json", {})
        if pid not in peers or peers[pid].get("revoked"):
            return {"error": "no such paired device"}, 404
        cur = dict(peers[pid].get("scopes") or {})
        for k in ("models", "memory", "keys", "companion_hub"):
            if k in scopes:
                cur[k] = bool(scopes[k])
        peers[pid]["scopes"] = cur
        _write("peers.json", peers)
    audit("scopes.update", peer=pid, actor="owner", detail=json.dumps(cur))
    return {"peer_id": pid, "scopes": cur}, 200


# ── pairing redemption (one-time bearer `ashr_pair_*`) ───────────────────────────────────────────────────────

def complete_pairing(body: dict[str, Any], raw_pair_token: str) -> tuple[dict[str, Any], int]:
    """Redeem a one-time pairing offer, pin the peer's X25519 + P-256 keys, and issue a device bearer token."""
    try:
        peer_x25519 = _unb64u(str(body.get("public_key") or ""))
        X25519PublicKey.from_public_bytes(peer_x25519)
    except ValueError:
        return {"error": "valid X25519 public_key (base64url) is required"}, 400

    secret_pub_b64 = str(body.get("secret_public_key") or "").strip()
    if secret_pub_b64:
        try:
            parse_p256_public(secret_pub_b64)
        except ValueError:
            return {"error": "invalid P-256 secret_public_key"}, 400

    with _LOCK:
        oid, offer_obj = _find_offer_by_token(raw_pair_token)
        offers = _read("offers.json", {})
        if oid:
            offers.pop(oid, None)  # single-use: burned immediately
            _write("offers.json", offers)
        if not oid or not offer_obj:
            audit("pair.refused", actor="peer", detail="invalid or expired pairing token")
            return {"error": "pairing offer is invalid or expired; generate a new QR"}, 403
        pin_sent = str(body.get("code") or "").strip()
        if pin_sent and not hmac.compare_digest(pin_sent, str(offer_obj.get("pin") or "")):
            audit("pair.refused", actor="peer", detail=f"{oid}: wrong code")
            return {"error": "pairing code did not match"}, 403

        pid = "peer-" + secrets.token_hex(6)
        dev_token = DEV_PREFIX + secrets.token_urlsafe(36)
        kind = str(body.get("kind") or offer_obj.get("kind") or "phone").strip().lower()
        if kind not in VALID_KINDS:
            kind = offer_obj.get("kind") or "phone"
        platform = str(body.get("platform") or "").strip().lower()
        if platform not in VALID_PLATFORMS:
            platform = "android" if kind == "phone" else "linux"
        label = str(body.get("label") or offer_obj.get("label") or f"My {kind}").strip()[:48]

        srv_x25519_pub = _server_x25519().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        sas = check_code(srv_x25519_pub, peer_x25519)

        peers = _read("peers.json", {})
        peers[pid] = {
            "id": pid,
            "offer_id": oid,
            "label": label,
            "kind": kind,
            "platform": platform,
            "public_key": _b64u(peer_x25519),
            "secret_public_key": secret_pub_b64,
            "token_hash": _sha256_hex(dev_token),
            "check_code": sas,
            "paired_at": round(_now(), 3),
            "seen": round(_now(), 3),
            "revoked": False,
            "scopes": {
                "models": True,
                "memory": True,
                "keys": bool(offer_obj.get("share_keys", True)),
                "companion_hub": bool(offer_obj.get("companion_hub", kind in ("desktop", "companion"))),
            },
        }
        _write("peers.json", peers)

    audit("pair.complete", peer=pid, actor=kind, detail=f"{label} ({platform})")
    return {
        "peer_id": pid,
        "token": dev_token,
        "check_code": sas,
        "server_x25519": server_x25519_public_b64u(),
        "server_secret_key": p256_public_b64u(_server_p256()),
        "host_id": server_host_id(),
        "scopes": peers[pid]["scopes"],
    }, 200


# ── paired peer sync operations (models, memory, HPKE-sealed keys) ───────────────────────────────────────────

def _touch_peer(pid: str) -> dict[str, Any] | None:
    with _LOCK:
        peers = _read("peers.json", {})
        p = peers.get(pid)
        if not p or p.get("revoked"):
            return None
        p["seen"] = round(_now(), 3)
        peers[pid] = p
        _write("peers.json", peers)
        return p


def _sync_models_payload() -> dict[str, Any]:
    from api import agent_models, model_catalog
    cat = model_catalog.catalog()
    chosen = agent_models.load()
    return {
        "types": cat.get("types", []),
        "models": cat.get("models", []),
        "chosen": chosen,
        "synced_at": round(_now(), 3),
    }


def _sync_memory_payload(body: dict[str, Any]) -> dict[str, Any]:
    from api import world_memory
    store = str(body.get("store") or "main").strip() or "main"
    since = body.get("since", 0)
    merged = None
    if body.get("entries") is not None or body.get("forgotten") is not None:
        merged = world_memory.merge(store, entries=body.get("entries"), forgotten=body.get("forgotten"))
    delta = world_memory.changes(store, since=since)
    return {
        "store": store,
        "merged": merged,
        "changes": delta,
        "synced_at": round(_now(), 3),
    }


def _sync_keys_envelope(peer: dict[str, Any]) -> tuple[dict[str, Any], int]:
    scopes = peer.get("scopes") or {}
    if not scopes.get("keys"):
        return {"error": "key sharing is disabled for this device"}, 403
    secret_pub = str(peer.get("secret_public_key") or "").strip()
    if not secret_pub:
        return {"error": "device has no P-256 secret_public_key; re-pair with an HPKE key"}, 400
    from api import key_vault
    caller = f"device-share:{peer['id']}"
    listed = key_vault.list_keys()
    secrets_map: dict[str, str] = {}
    for row in listed:
        name = str(row.get("name") or "")
        if not name:
            continue
        val = key_vault.get_key(name, caller=caller)
        if val is not None:
            secrets_map[name] = val
    mcp_servers = key_vault.mcp_servers(resolved=False) if hasattr(key_vault, "mcp_servers") else {}
    bundle = {
        "keys": secrets_map,
        "mcp_servers": mcp_servers,
        "synced_at": round(_now(), 3),
    }
    envelope = seal_hpke_envelope(secret_pub, bundle, peer_id=peer["id"], purpose="key-sync")
    audit("sync.keys", peer=peer["id"], actor=peer.get("kind") or "peer", detail=f"sealed {len(secrets_map)} keys")
    return {"envelope": envelope, "count": len(secrets_map), "synced_at": bundle["synced_at"]}, 200


# ── Companion hub job queue (connects paired desktop Companion to agent_runtimes.run_companion) ──────────────

def online_companion_peers() -> list[dict[str, Any]]:
    peers = _read("peers.json", {})
    now = _now()
    out = []
    for p in peers.values():
        if p.get("revoked"):
            continue
        scopes = p.get("scopes") or {}
        if not scopes.get("companion_hub"):
            continue
        if (now - float(p.get("seen") or 0)) < ONLINE_SECONDS:
            out.append(p)
    out.sort(key=lambda x: float(x.get("seen") or 0), reverse=True)
    return out


def _pair_key_for(peer: dict[str, Any]) -> bytes:
    return derive_pair_key(_server_x25519(), _unb64u(peer["public_key"]), str(peer["offer_id"]))


def dispatch_companion_job(task: str, *, run_id: str = "", model: str = "", timeout_s: float = COMPANION_POLL_WAIT_S) -> dict[str, Any]:
    """Queue an E2EE-sealed hub job for an online paired Companion/desktop and wait for its result."""
    candidates = online_companion_peers()
    if not candidates:
        raise RuntimeError("no paired Companion desktop is currently online")
    peer = candidates[0]
    pid = peer["id"]
    jid = "cjob-" + secrets.token_hex(6)
    payload = {"job_id": jid, "run_id": run_id, "task": task[:MAX_JOB_BYTES], "model": model, "at": round(_now(), 3)}
    box = seal_e2e(_pair_key_for(peer), pid, jid, payload)
    evt = threading.Event()
    with _LOCK:
        _JOB_EVENTS[jid] = evt
        jobs = _read("companion_jobs.json", {})
        jobs[jid] = {
            "id": jid,
            "peer_id": pid,
            "run_id": run_id,
            "state": "queued",
            "box": box,
            "created": round(_now(), 3),
        }
        _write("companion_jobs.json", jobs)
    audit("companion.dispatch", peer=pid, actor="agent_hub", detail=f"{jid} run={run_id}")

    try:
        finished = evt.wait(timeout=max(1.0, float(timeout_s)))
    finally:
        with _LOCK:
            _JOB_EVENTS.pop(jid, None)

    with _LOCK:
        job = (_read("companion_jobs.json", {}) or {}).get(jid) or {}
    if not finished or job.get("state") == "queued":
        with _LOCK:
            jobs = _read("companion_jobs.json", {})
            if jid in jobs and jobs[jid].get("state") == "queued":
                jobs[jid]["state"] = "timed_out"
                _write("companion_jobs.json", jobs)
        raise TimeoutError(f"Companion desktop ({peer.get('label') or pid}) did not answer within {int(timeout_s)}s")
    if job.get("state") != "done":
        raise RuntimeError(str(job.get("error") or f"Companion job ended with state={job.get('state')}"))
    res_box = str(job.get("result_box") or "")
    opened = open_e2e(_pair_key_for(peer), pid, jid, res_box)
    return {
        "text": str(opened.get("text") or opened.get("output") or ""),
        "via": "companion",
        "peer_id": pid,
        "peer_label": peer.get("label") or pid,
        "job_id": jid,
    }


def _companion_poll(peer: dict[str, Any]) -> tuple[dict[str, Any], int]:
    if not (peer.get("scopes") or {}).get("companion_hub"):
        return {"error": "companion_hub scope is disabled for this device"}, 403
    pid = peer["id"]
    with _LOCK:
        jobs = _read("companion_jobs.json", {})
        queued = [
            {"id": j["id"], "run_id": j.get("run_id") or "", "box": j["box"], "created": j.get("created")}
            for j in jobs.values()
            if j.get("peer_id") == pid and j.get("state") == "queued"
        ]
    return {"peer_id": pid, "jobs": queued, "now": round(_now(), 3)}, 200


def _companion_result(peer: dict[str, Any], body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    pid = peer["id"]
    jid = str(body.get("job_id") or body.get("id") or "").strip()
    if not JOB_ID_RE.match(jid):
        return {"error": "invalid job_id"}, 400
    res_box = str(body.get("box") or "").strip()
    if not res_box:
        return {"error": "sealed result box is required"}, 400
    with _LOCK:
        jobs = _read("companion_jobs.json", {})
        job = jobs.get(jid)
        if not job or job.get("peer_id") != pid:
            return {"error": "job does not belong to this device"}, 403
        # Verify decryption cleanly before marking done
        try:
            opened = open_e2e(_pair_key_for(peer), pid, jid, res_box)
        except Exception:
            return {"error": "could not decrypt result box"}, 400
        state = "failed" if opened.get("ok") is False else "done"
        job["state"] = state
        job["result_box"] = res_box
        if state == "failed":
            job["error"] = str(opened.get("error") or "Companion reported failure")[:400]
        job["finished"] = round(_now(), 3)
        jobs[jid] = job
        _write("companion_jobs.json", jobs)
        evt = _JOB_EVENTS.get(jid)
        if evt:
            evt.set()
    audit(f"companion.{state}", peer=pid, actor="companion", detail=jid)
    return {"job_id": jid, "state": state}, 200


# ── unified HTTP entrypoint ──────────────────────────────────────────────────────────────────────────────────

def handle(body: Any, *, bearer: str = "", owner: bool = False, request_origin: str = "") -> tuple[dict[str, Any], int]:
    """Single entry point for `/api/device-share`. A device bearer never elevates to owner ops."""
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "").strip()

    if bearer.startswith(PAIR_PREFIX):
        if op != "pair_complete":
            return {"error": "a pairing token can only complete pairing"}, 403
        return complete_pairing(body, bearer)

    if bearer.startswith(DEV_PREFIX):
        peer = verify_peer_token(bearer)
        if not peer:
            return {"error": "device token is not valid or has been revoked"}, 401
        if op not in PEER_OPS:
            return {"error": "forbidden for a device token"}, 403
        peer = _touch_peer(peer["id"])
        if not peer:
            return {"error": "device has been revoked"}, 401
        scopes = peer.get("scopes") or {}
        if op == "ping":
            return {"ok": True, "peer_id": peer["id"], "scopes": scopes, "now": round(_now(), 3)}, 200
        if op == "sync_models":
            if not scopes.get("models", True):
                return {"error": "model sharing is disabled for this device"}, 403
            return _sync_models_payload(), 200
        if op == "sync_memory":
            if not scopes.get("memory", True):
                return {"error": "memory sharing is disabled for this device"}, 403
            try:
                return _sync_memory_payload(body), 200
            except Exception as exc:
                return {"error": str(exc)}, 400
        if op == "sync_keys":
            return _sync_keys_envelope(peer)
        if op == "sync_bundle":
            out: dict[str, Any] = {"peer_id": peer["id"], "server_time": round(_now(), 3)}
            if scopes.get("models", True):
                out["models"] = _sync_models_payload()
            if scopes.get("memory", True):
                out["memory"] = _sync_memory_payload(body)
            if scopes.get("keys") and peer.get("secret_public_key"):
                kres, kcode = _sync_keys_envelope(peer)
                if kcode == 200:
                    out["keys"] = kres
            return out, 200
        if op == "companion_poll":
            return _companion_poll(peer)
        if op == "companion_result":
            return _companion_result(peer, body)
        return {"error": "unknown op"}, 400

    if not owner:
        return {"error": "sign in"}, 401

    if op == "offer":
        return create_offer(body, request_origin=request_origin)
    if op == "list":
        return list_peers(body, request_origin=request_origin)
    if op == "routes":
        return discover_routes(request_origin=request_origin), 200
    if op == "revoke":
        return revoke_peer(body)
    if op == "set_scopes":
        return set_peer_scopes(body)
    if op == "audit":
        return {"entries": read_audit(int(body.get("limit") or 100))}, 200
    if op == "companion_status":
        online = online_companion_peers()
        return {"online": bool(online), "peers": [{"id": p["id"], "label": p["label"], "platform": p["platform"]} for p in online]}, 200
    return {"error": "unknown op"}, 400
