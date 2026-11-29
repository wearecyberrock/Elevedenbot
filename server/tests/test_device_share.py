"""Tests for Part 3: Phone & Desktop Sharing (QR pairing, routes, E2EE sync of models/memory/HPKE keys,
and Companion hub job dispatch).
"""
from __future__ import annotations

import base64
import json
import threading
import time
from urllib.parse import parse_qs, urlparse

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


@pytest.fixture
def share_env(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_DEVICE_SHARE_DIR", str(tmp_path / "device_share"))
    monkeypatch.setenv("ASSIMILIS_VAULT_DIR", str(tmp_path / "key_vault"))
    monkeypatch.setenv("ASSIMILIS_MEMORY_DIR", str(tmp_path / "memory"))
    monkeypatch.setenv("ASSIMILIS_PUBLIC_ORIGIN", "https://elevedenbot.tech")
    monkeypatch.setenv("ASSIMILIS_TAILNET_NAME", "home-box.tail1234.ts.net")
    monkeypatch.setenv("ASSIMILIS_RELAY_URL", "https://relay1.elevedenbot.tech")
    from api import device_share, key_vault, world_memory
    return device_share, key_vault, world_memory


def _pair_peer(device_share, *, kind="phone", platform="android", label="Pixel 9", share_keys=True, companion_hub=False):
    offer, status = device_share.handle(
        {"op": "offer", "kind": kind, "label": label, "share_keys": share_keys, "companion_hub": companion_hub},
        owner=True,
    )
    assert status == 200, offer
    assert offer["link"].startswith("assimilis://pair?")
    parsed = parse_qs(urlparse(offer["link"]).query)
    assert parsed["token"][0] == offer["token"]
    assert parsed["code"][0] == offer["code"]
    assert len(parsed["secretKey"][0]) == 87  # 65-byte uncompressed P-256 base64url

    # Client generates its own X25519 + P-256 key pairs
    x_priv = X25519PrivateKey.generate()
    x_pub = x_priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    p256_priv = ec.generate_private_key(ec.SECP256R1())
    p256_pub_b64 = device_share.p256_public_b64u(p256_priv)

    done, code = device_share.handle(
        {
            "op": "pair_complete",
            "public_key": _b64u(x_pub),
            "secret_public_key": p256_pub_b64,
            "code": offer["code"],
            "kind": kind,
            "platform": platform,
            "label": label,
        },
        bearer=offer["token"],
    )
    assert code == 200, done
    assert done["token"].startswith("ashr_dev_")
    assert len(done["check_code"]) == 6
    # Verify SAS check code matches symmetrically on the peer side
    srv_x_pub = _unb64u(done["server_x25519"])
    assert device_share.check_code(srv_x_pub, x_pub) == done["check_code"]
    return offer, done, x_priv, p256_priv


def test_qr_pairing_routes_one_time_token_and_auth_guardrails(share_env):
    ds, _, _ = share_env
    offer, done, x_priv, _ = _pair_peer(ds)

    # Routes include hosted, tailnet, and relay in priority order
    parsed = parse_qs(urlparse(offer["link"]).query)
    endpoints = json.loads(_unb64u(parsed["endpoints"][0]).decode("utf-8"))
    kinds = [e["kind"] for e in endpoints]
    assert "hosted" in kinds and "tailnet" in kinds and "relay" in kinds
    assert kinds.index("hosted") < kinds.index("tailnet") < kinds.index("relay")

    # E2E descriptor carries v=1, server P-256 key, host id, and relay host
    e2e = json.loads(_unb64u(parsed["e2e"][0]).decode("utf-8"))
    assert e2e["v"] == 1
    assert len(e2e["k"]) == 87
    assert len(e2e["h"]) == 22
    assert e2e["r"] == ["relay1.elevedenbot.tech"]

    # Replaying the one-time pairing token fails cleanly
    _, replay_code = ds.handle(
        {"op": "pair_complete", "public_key": _b64u(x_priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw))},
        bearer=offer["token"],
    )
    assert replay_code == 403

    # Device token cannot invoke owner ops (list/offer/revoke)
    _, owner_code = ds.handle({"op": "list"}, bearer=done["token"])
    assert owner_code == 403
    _, offer_code = ds.handle({"op": "offer"}, bearer=done["token"])
    assert offer_code == 403

    # Owner can list and revoke; revoked token is immediately rejected
    listed, lcode = ds.handle({"op": "list"}, owner=True)
    assert lcode == 200 and len(listed["peers"]) == 1
    assert listed["peers"][0]["online"] is True

    _, rcode = ds.handle({"op": "revoke", "peer_id": done["peer_id"]}, owner=True)
    assert rcode == 200
    assert ds.bearer_ok(done["token"]) is False
    _, denied = ds.handle({"op": "ping"}, bearer=done["token"])
    assert denied == 401


def test_sync_models_memory_and_hpke_sealed_keys(share_env, monkeypatch):
    ds, kv, wm = share_env

    # Populate vault key + canvas memory
    kv.set_key("TEST_SYNC_API_KEY", "sk-test-secret-value-998877", note="test")
    wm.add("main", "Shakir prefers concise answers.", kind="preference", tags=["style"])

    # Mock model catalog for deterministic test
    monkeypatch.setattr(
        "api.model_catalog.catalog",
        lambda force=False: {"types": [{"id": "text", "label": "Text"}], "models": [{"key": "@antigravity:gemini-3-flash", "type": "text", "label": "Gemini 3 Flash"}]},
    )

    _, done, _, peer_p256 = _pair_peer(ds, kind="phone", platform="ios", label="iPhone", share_keys=True)

    # 1. Models sync
    mres, mcode = ds.handle({"op": "sync_models"}, bearer=done["token"])
    assert mcode == 200
    assert mres["models"][0]["key"] == "@antigravity:gemini-3-flash"

    # 2. Memory sync (push an entry from phone & pull server entry)
    phone_entry = {
        "id": "mem-aabbccddeeff",
        "text": "Buy coffee beans on the way home.",
        "kind": "project",
        "tags": ["errand"],
        "created": round(time.time(), 3),
        "updated": round(time.time(), 3),
    }
    mem_res, mem_code = ds.handle({"op": "sync_memory", "store": "main", "since": 0, "entries": [phone_entry]}, bearer=done["token"])
    assert mem_code == 200
    assert mem_res["merged"]["added"] == 1
    texts = [e["text"] for e in mem_res["changes"]["entries"]]
    assert any("concise answers" in t for t in texts)
    assert any("coffee beans" in t for t in texts)

    # 3. HPKE-sealed key vault sync (plaintext NEVER appears in raw JSON)
    kres, kcode = ds.handle({"op": "sync_keys"}, bearer=done["token"])
    assert kcode == 200
    assert "sk-test-secret-value-998877" not in json.dumps(kres)
    opened = ds.open_hpke_envelope(peer_p256, kres["envelope"])
    assert opened["keys"]["TEST_SYNC_API_KEY"] == "sk-test-secret-value-998877"

    # Another device's private key cannot open the envelope
    wrong_priv = ec.generate_private_key(ec.SECP256R1())
    with pytest.raises(Exception):
        ds.open_hpke_envelope(wrong_priv, kres["envelope"])

    # Disabling key scope blocks future key syncs
    _, scode = ds.handle({"op": "set_scopes", "peer_id": done["peer_id"], "scopes": {"keys": False}}, owner=True)
    assert scode == 200
    _, kdenied = ds.handle({"op": "sync_keys"}, bearer=done["token"])
    assert kdenied == 403


def test_companion_hub_e2ee_job_roundtrip_and_offline_fallback(share_env):
    ds, _, _ = share_env
    from api import agent_runtimes

    # Without a paired online Companion desktop, run_companion raises AgentUnavailable
    with pytest.raises(agent_runtimes.AgentUnavailable):
        agent_runtimes.run_companion("Open Figma on my PC")

    # Pair a desktop Companion with companion_hub=True
    offer, done, comp_x_priv, _ = _pair_peer(
        ds,
        kind="companion",
        platform="mac",
        label="Shakir MacBook",
        companion_hub=True,
    )
    pair_key = ds.derive_pair_key(comp_x_priv, _unb64u(done["server_x25519"]), offer["offer_id"])

    # Simulate the PC Companion polling and answering the E2EE-sealed job in a background thread
    seen_task = {}

    def companion_worker():
        deadline = time.time() + 5.0
        while time.time() < deadline:
            polled, pcode = ds.handle({"op": "companion_poll"}, bearer=done["token"])
            assert pcode == 200
            if polled["jobs"]:
                job = polled["jobs"][0]
                opened = ds.open_e2e(pair_key, done["peer_id"], job["id"], job["box"])
                seen_task["task"] = opened["task"]
                reply_box = ds.seal_e2e(pair_key, done["peer_id"], job["id"], {"ok": True, "text": "Opened Figma on MacBook."})
                _, rcode = ds.handle({"op": "companion_result", "job_id": job["id"], "box": reply_box}, bearer=done["token"])
                assert rcode == 200
                return
            time.sleep(0.05)

    t = threading.Thread(target=companion_worker, daemon=True)
    t.start()
    res = agent_runtimes.run_companion("Open Figma on my PC", run_id="run-comp-1")
    t.join(timeout=3.0)

    assert "Open Figma on my PC" in seen_task.get("task", "")
    assert res["via"] == "companion"
    assert res["text"] == "Opened Figma on MacBook."
    assert res["peer_id"] == done["peer_id"]
