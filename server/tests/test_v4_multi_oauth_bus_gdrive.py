"""Tests for Assimilis V4: Multi-OAuth Account Pool, Inter-Agent Bus, Google Drive Memory, and Relay Delegation."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, agent_messenger, agent_models, gdrive_memory, oauth_pool


class MultiOAuthPoolTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_multiple_accounts_per_provider_and_no_secret_leak(self):
        a1 = oauth_pool._append_pool_account(
            "antigravity",
            {"auth_type": "oauth", "source": "google_oauth_pool", "access_token": "tok_ag_1", "refresh_token": "ref_1", "email": "one@example.com"},
            label="AGY Personal",
            home=self.home,
        )
        a2 = oauth_pool._append_pool_account(
            "antigravity",
            {"auth_type": "oauth", "source": "google_oauth_pool", "access_token": "tok_ag_2", "refresh_token": "ref_2", "email": "two@example.com"},
            label="AGY Work",
            home=self.home,
        )
        c1 = oauth_pool._append_pool_account(
            "anthropic",
            {"auth_type": "oauth", "source": "claude_setup_token", "access_token": "sk-ant-oat01-secret1", "email": "claude1@example.com"},
            label="Claude #1",
            home=self.home,
        )
        c2 = oauth_pool._append_pool_account(
            "anthropic",
            {"auth_type": "oauth", "source": "claude_setup_token", "access_token": "sk-ant-oat01-secret2", "email": "claude2@example.com"},
            label="Claude #2",
            home=self.home,
        )
        g1 = oauth_pool._append_pool_account(
            "openai-codex",
            {"auth_type": "oauth", "source": "device_code_pool", "access_token": "tok_gpt_1", "email": "gpt1@example.com"},
            label="ChatGPT #1",
            home=self.home,
        )
        self.assertNotEqual(a1["id"], a2["id"])
        self.assertNotEqual(c1["id"], c2["id"])

        pool = oauth_pool.list_pool(self.home)
        raw_json = json.dumps(pool)
        for secret in ("tok_ag_1", "tok_ag_2", "ref_1", "sk-ant-oat01-secret1", "tok_gpt_1"):
            self.assertNotIn(secret, raw_json)

        self.assertGreaterEqual(pool["providers"]["antigravity"]["total"], 2)
        self.assertEqual(pool["providers"]["anthropic"]["total"], 2)
        self.assertEqual(pool["providers"]["openai-codex"]["total"], 1)

        # Isolated Antigravity profile homes so multiple Antigravity accounts run simultaneously
        env1, pub1 = oauth_pool.prepare_antigravity_env(a1["id"], home=self.home)
        env2, pub2 = oauth_pool.prepare_antigravity_env(a2["id"], home=self.home)
        self.assertEqual(pub1["id"], a1["id"])
        self.assertEqual(pub2["id"], a2["id"])
        self.assertNotEqual(env1["HOME"], env2["HOME"])
        tok1 = Path(env1["HOME"]) / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
        tok2 = Path(env2["HOME"]) / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
        self.assertTrue(tok1.is_file() and tok2.is_file())
        self.assertEqual(json.loads(tok1.read_text())["token"]["access_token"], "tok_ag_1")
        self.assertEqual(json.loads(tok2.read_text())["token"]["access_token"], "tok_ag_2")

        # Park a1 and verify selection skips it
        res, code = oauth_pool.manage_account({"op": "park", "provider": "antigravity", "account_id": a1["id"]}, home=self.home)
        self.assertEqual(code, 200)
        _, picked = oauth_pool.select_account("antigravity", home=self.home)
        self.assertNotEqual(picked["id"], a1["id"])

        # Qualified model ref parsing
        clean, prov, acct = oauth_pool.parse_account_qualified_model(f"@antigravity#{a2['id']}:gemini-4-argon-high")
        self.assertEqual(clean, "@antigravity:gemini-4-argon-high")
        self.assertEqual(prov, "antigravity")
        self.assertEqual(acct, a2["id"])


class AgentModelsAndMessengerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_state = os.environ.get("ASSIMILIS_WORLD_STATE")
        self.old_models = os.environ.get("ASSIMILIS_AGENT_MODELS_FILE")
        os.environ["ASSIMILIS_WORLD_STATE"] = self.tmp.name
        os.environ["ASSIMILIS_AGENT_MODELS_FILE"] = str(Path(self.tmp.name) / "agent_models.json")

    def tearDown(self):
        if self.old_state is None:
            os.environ.pop("ASSIMILIS_WORLD_STATE", None)
        else:
            os.environ["ASSIMILIS_WORLD_STATE"] = self.old_state
        if self.old_models is None:
            os.environ.pop("ASSIMILIS_AGENT_MODELS_FILE", None)
        else:
            os.environ["ASSIMILIS_AGENT_MODELS_FILE"] = self.old_models
        self.tmp.cleanup()

    def test_agent_model_with_oauth_account(self):
        payload, code = agent_models.handle({
            "agent": "opencode",
            "model": "@anthropic#cld-123:claude-sonnet-4-6",
        })
        self.assertEqual(code, 200)
        got = agent_models.model_for("opencode")
        self.assertEqual(got["model"], "@anthropic:claude-sonnet-4-6")
        self.assertEqual(got["provider"], "anthropic")
        self.assertEqual(got["oauth_account"], "cld-123")

    def test_peer_pairing_and_inbound_auth(self):
        res, code = agent_messenger.manage_peers({
            "op": "add",
            "name": "MacBook Assimilis",
            "url": "https://mac.example.local:8790",
            "token": "secret-peer-token-12345",
        })
        self.assertEqual(code, 200)
        self.assertEqual(res["peer"]["id"], "macbook-assimilis")
        self.assertNotIn("secret-peer-token-12345", json.dumps(res))

        # Inbound auth rejects wrong token and accepts valid token
        bad_res, bad_code = agent_messenger.handle_inbound_peer({"Authorization": "Bearer wrong"}, {"kind": "ping"})
        self.assertEqual(bad_code, 401)
        tok = agent_messenger.ensure_inbound_token()
        ok_res, ok_code = agent_messenger.handle_inbound_peer({"Authorization": f"Bearer {tok}"}, {"kind": "ping"})
        self.assertEqual(ok_code, 200)
        self.assertTrue(ok_res["pong"])

    def test_gdrive_shared_memory_local_folder(self):
        self.assertEqual(
            gdrive_memory.parse_folder_id("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz"),
            "1AbCdEfGhIjKlMnOpQrStUvWxYz",
        )
        drive_dir = Path(self.tmp.name) / "GoogleDriveShared"
        cfg, code = gdrive_memory.configure({
            "folder": "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz",
            "local_mount_path": str(drive_dir),
            "create_dir": True,
            "node_name": "VPS-Test",
        })
        self.assertEqual(code, 200)
        self.assertTrue(cfg["connected"])
        self.assertEqual(cfg["backend"], "local_folder")

        wres, wcode = gdrive_memory.write_memory("relay-note", "Shared fact: Assimilis V4 online", category="memory")
        self.assertEqual(wcode, 200)
        sres, scode = gdrive_memory.search_memory("Assimilis V4")
        self.assertEqual(scode, 200)
        self.assertEqual(len(sres["hits"]), 1)

    def test_relay_run_counts_and_multibot_roles(self):
        def fake_delegate(agent, task, **kwargs):
            if agent == "hermes" and "Audit the completed multi-agent relay" in task:
                return {"ok": True, "id": "del_audit", "text": "Manager Audit Report: ALL VERIFIED.", "via": "hermes"}, 200
            if agent == "hermes":
                return {"ok": True, "id": "del_1", "text": "1 - Hermes (Manager) -> passing to OpenCode", "via": "hermes"}, 200
            if agent == "opencode":
                return {"ok": True, "id": "del_2", "text": "2 - OpenCode -> passing to Bot HQ", "via": "opencode"}, 200
            if agent == "bothq":
                return {"ok": True, "id": "del_3", "text": "3 - Lead\n3 - Coder\n3 - Researcher\n3 - Reviewer", "via": "bothq"}, 200
            return {"ok": False, "error": "offline"}, 502

        with mock.patch.object(agent_delegation, "delegate", side_effect=fake_delegate):
            res, code = agent_delegation.relay_run(manager="hermes", agents=["opencode", "bothq"])
        self.assertEqual(code, 200)
        self.assertTrue(res["all_passed"])
        self.assertEqual(res["passed_hops"], 3)
        self.assertEqual(res["hops"][0]["number"], 1)
        self.assertEqual(res["hops"][1]["number"], 2)
        self.assertEqual(res["hops"][2]["number"], 3)
        self.assertEqual(len(res["hops"][2]["matched_roles"]), 4)
        self.assertIn("ALL VERIFIED", res["manager_report"])


if __name__ == "__main__":
    unittest.main()
