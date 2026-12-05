"""Tests for Assimilis V4 Holographic AI Command Office, Unified Memory URI Router,
Direct Obsidian Vault MCP, Obsidian/MCP Auto-Provisioning, and Operational Controls
(Standup, HITL Airlock, Peer Handoff, Compaction, Emergency Kill Switch).
"""
from __future__ import annotations

import importlib.util
import json
import os
import queue
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, cli_installer, gdrive_memory, world_vault  # noqa: E402

_mcp_spec = importlib.util.spec_from_file_location("assimilis_hub_mcp", SERVER_DIR / "mcp" / "assimilis_hub_mcp.py")
assimilis_hub_mcp = importlib.util.module_from_spec(_mcp_spec)
_mcp_spec.loader.exec_module(assimilis_hub_mcp)


def _drain(q: queue.Queue) -> list[dict]:
    out = []
    while True:
        try:
            out.append(q.get_nowait())
        except queue.Empty:
            break
    return out


class TestHolographicCommandOffice(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.vault_dir = Path(self._tmp.name) / "vault"
        self.vault_dir.mkdir(parents=True, exist_ok=True)
        (self.vault_dir / "Assimilis.md").write_text("# Assimilis\n\n[[system/Core]]\n", encoding="utf-8")
        (self.vault_dir / "system").mkdir(parents=True, exist_ok=True)
        (self.vault_dir / "system" / "Core.md").write_text("# Core\n\nSystem notes.\n", encoding="utf-8")
        self._orig_env = os.environ.get("ASSIMILIS_NOTES_VAULT")
        self._orig_state = os.environ.get("ASSIMILIS_WORLD_STATE")
        os.environ["ASSIMILIS_NOTES_VAULT"] = str(self.vault_dir)
        os.environ["ASSIMILIS_WORLD_STATE"] = str(Path(self._tmp.name) / "state")

    def tearDown(self):
        if self._orig_env is None:
            os.environ.pop("ASSIMILIS_NOTES_VAULT", None)
        else:
            os.environ["ASSIMILIS_NOTES_VAULT"] = self._orig_env
        if self._orig_state is None:
            os.environ.pop("ASSIMILIS_WORLD_STATE", None)
        else:
            os.environ["ASSIMILIS_WORLD_STATE"] = self._orig_state
        agent_delegation.clear_emergency_lock()
        self._tmp.cleanup()

    def test_unified_memory_uri_router_and_security(self):
        r_local = world_vault.resolve_uri("assimilis://memory/local/system/Core.md")
        self.assertTrue(r_local["ok"])
        self.assertEqual(r_local["tier"], "local")
        self.assertEqual(r_local["path"], "system/Core.md")
        self.assertTrue(r_local["exists"])
        self.assertIn("obsidian://open?vault=", r_local["obsidian_url"])

        r_cloud = world_vault.resolve_uri("assimilis://memory/cloud/drive-doc-42")
        self.assertTrue(r_cloud["ok"])
        self.assertEqual(r_cloud["tier"], "cloud")
        self.assertEqual(r_cloud["id"], "drive-doc-42")

        r_obs = world_vault.resolve_uri("obsidian://open?vault=vault&file=system/Core")
        self.assertTrue(r_obs["ok"])
        self.assertEqual(r_obs["path"], "system/Core.md")
        self.assertTrue(r_obs["exists"])

        r_rel = world_vault.resolve_uri("../Assimilis.md", base_path="system/Core.md")
        self.assertEqual(r_rel["path"], "Assimilis.md")
        self.assertTrue(r_rel["exists"])

        with self.assertRaises(world_vault.VaultError):
            world_vault.resolve_uri("assimilis://memory/local/../../etc/passwd")

    def test_init_obsidian_health_and_emergency_dump(self):
        init_res = world_vault.init_obsidian()
        self.assertTrue(init_res["ok"])
        self.assertTrue((self.vault_dir / ".obsidian" / "app.json").is_file())

        health = world_vault.health()
        self.assertTrue(health["ok"])
        self.assertTrue(health["vault_mcp_ready"])
        self.assertIn("cloud", health)

        dump = world_vault.emergency_dump({
            "reason": "Unit test kill switch",
            "manager": "hermes",
            "cancelled_runs": [{"id": "run_1", "prompt": "Deploy build"}],
            "active_steps": [{"agent": "opencode", "status": "working", "task": "Run tests"}],
        })
        self.assertTrue(dump["ok"])
        self.assertEqual(dump["path"], "EMERGENCY_DUMP.md")
        self.assertTrue((self.vault_dir / "EMERGENCY_DUMP.md").is_file())
        body = (self.vault_dir / "EMERGENCY_DUMP.md").read_text(encoding="utf-8")
        self.assertIn("Unit test kill switch", body)
        self.assertIn("opencode", body)

    def test_mcp_exposes_direct_obsidian_vault_tools(self):
        names = {t["name"] for t in assimilis_hub_mcp.TOOLS}
        for req in ("vault_list", "vault_read", "vault_write", "vault_search", "vault_resolve_uri"):
            self.assertIn(req, names)

    def test_cli_installer_includes_obsidian_and_mcp(self):
        with mock.patch.object(cli_installer, "_vault_mcp_config_path", return_value=Path(self._tmp.name) / "mcp_config.json"):
            prov = cli_installer.provision_obsidian_mcp()
            self.assertTrue(prov["ok"])
            cfg = json.loads((Path(self._tmp.name) / "mcp_config.json").read_text(encoding="utf-8"))
            self.assertIn("assimilis-obsidian-vault", cfg["mcpServers"])

            listing = cli_installer.list_clis()
            ids = {c["id"] for c in listing["clis"]}
            self.assertIn("obsidian-mcp", ids)
            self.assertIn("obsidian", ids)
            mcp_item = next(c for c in listing["clis"] if c["id"] == "obsidian-mcp")
            self.assertTrue(mcp_item["installed"])

    def test_command_office_operations_standup_airlock_handoff_compact_and_kill_switch(self):
        q = agent_delegation.subscribe()
        try:
            # 1. Seed a live working run via external telemetry bridge
            ev_res, code = agent_delegation.record_external_event({
                "run_id": "co_run_1",
                "step_id": "co_step_1",
                "agent": "opencode",
                "manager": "hermes",
                "task": "Refactor memory URI router",
                "status": "working",
                "thought": "Checking relative paths and vault boundaries",
            })
            self.assertEqual(code, 200)

            # 2. Memory access pulse
            agent_delegation.emit_memory_access(tier="local", op="read", agent="opencode", target="system/Core.md")

            # 3. Direct Peer-to-Peer Handoff
            ho_res, ho_code = agent_delegation.peer_handoff(
                "opencode", "opendesign", "Polish holographic floor CSS", dispatch=False
            )
            self.assertEqual(ho_code, 200)
            self.assertTrue(ho_res["ok"])
            self.assertEqual(ho_res["handoff"]["from_agent"], "opencode")
            self.assertEqual(ho_res["handoff"]["to_agent"], "opendesign")

            # 4. HITL Approval Airlock request -> list -> approve
            air_req, air_code = agent_delegation.handle_airlock({
                "op": "request",
                "run_id": "co_run_1",
                "step_id": "co_step_1",
                "agent": "opencode",
                "action": "git push origin main --force",
                "risk": "critical",
            })
            self.assertEqual(air_code, 200)
            aid = air_req["item"]["id"]

            # 5. Manager Standup (reflects active pod & pending airlock!)
            standup, st_code = agent_delegation.manager_standup("What's everyone working on?")
            self.assertEqual(st_code, 200)
            self.assertEqual(len(standup["bullets"]), 3)
            self.assertGreaterEqual(standup["pending_airlock"], 1)

            air_app, app_code = agent_delegation.handle_airlock({"op": "approve", "id": aid})
            self.assertEqual(app_code, 200)
            self.assertEqual(air_app["item"]["status"], "approved")

            # 6. Context Compaction -> saves into Obsidian Vault
            comp_res, comp_code = agent_delegation.compact_agent_context("opencode", run_id="co_run_1")
            self.assertEqual(comp_code, 200)
            self.assertTrue(comp_res["ok"])
            self.assertTrue((self.vault_dir / comp_res["path"]).is_file())

            # 7. Emergency Kill Switch -> freezes run + writes EMERGENCY_DUMP.md
            em_res, em_code = agent_delegation.emergency_stop("Test emergency stop")
            self.assertEqual(em_code, 200)
            self.assertTrue(em_res["ok"])
            self.assertGreaterEqual(em_res["cancelled_count"], 1)
            self.assertTrue(em_res["dump"]["ok"])
            self.assertTrue((self.vault_dir / "EMERGENCY_DUMP.md").is_file())

            events = _drain(q)
            types = {e["type"] for e in events}
            for expected in ("memory.access", "handoff.peer", "airlock.requested", "airlock.resolved", "manager.standup", "system.emergency_stop"):
                self.assertIn(expected, types)

            snap = agent_delegation.get_live_state()
            self.assertTrue(snap["emergency_stopped"])
            self.assertGreater(len(snap["timeline"]), 0)
        finally:
            agent_delegation.unsubscribe(q)

    def test_frontend_wiring_present(self):
        static = SERVER_DIR / "static"
        self.assertTrue((static / "assimilis-command-office.js").is_file())
        self.assertTrue((static / "assimilis-command-office.css").is_file())
        notes_html = (static / "notes.html").read_text(encoding="utf-8")
        shell_html = (static / "assimilis-shell.html").read_text(encoding="utf-8")
        notes_js = (static / "assimilis-notes.js").read_text(encoding="utf-8")
        deleg_js = (static / "assimilis-delegation.js").read_text(encoding="utf-8")

        self.assertIn("assimilis-command-office.js", notes_html)
        self.assertIn("assimilis-command-office.css", notes_html)
        self.assertIn("assimilis-command-office.js", shell_html)
        self.assertNotIn("mainOfficeHtml", notes_js)          # one Command Office: the Delegation Hub's
        self.assertIn("mainOpen('delegation')", notes_js)
        self.assertIn("openMemoryUri", notes_js)
        self.assertIn("AssimilisCommandOffice", deleg_js)

        co_js = (static / "assimilis-command-office.js").read_text(encoding="utf-8")
        self.assertIn("syncChatPane", co_js)
        self.assertIn("data-hco-select-agent", co_js)
        self.assertIn("agent.delta", co_js)
        self.assertIn("X-Hermes-CSRF-Token", co_js)
        self.assertIn("ensureCsrfToken", co_js)
        self.assertIn("AGENT_GUI_META", co_js)
        self.assertIn("data-hco-side-tab", co_js)
        self.assertIn("data-hco-spawn-canvas", co_js)
        self.assertIn("createSpeechEngine", co_js)
        self.assertIn("/api/world/voice", co_js)
        self.assertIn("preferFish", co_js)
        self.assertIn("getCsrfToken", co_js)
        self.assertIn("data-hco-voice-persona", co_js)
        self.assertIn("X-Hermes-CSRF-Token", deleg_js)
        self.assertIn("ensureCsrf", deleg_js)

    def test_fast_path_greeting_skips_slow_llm_planner(self):
        with mock.patch("api.assimilis_provider.complete_text", side_effect=AssertionError("planner LLM should not run for simple greeting")):
            thought, plan_summary, subtasks = agent_delegation._plan_with_manager("hermes", "say hi")
        self.assertEqual(len(subtasks), 1)
        self.assertEqual(subtasks[0]["agent"], "hermes")
        self.assertIn("Hermes", plan_summary)

    def test_greeting_routes_to_hermes_and_streams_delta_events(self):
        ag, _ = agent_delegation.choose_agent_for_task("respond to me with a nice greeting")
        self.assertEqual(ag, "hermes")

        def fake_run(agent_id, task, **kw):
            if callable(kw.get("note")):
                kw["note"]("Composing a warm, concise greeting")
            if callable(kw.get("on_delta")):
                kw["on_delta"]("Hello! Great to see you in the Command Office.")
            return {
                "text": "THOUGHT: Crafting a friendly greeting.\nSUMMARY: Sent warm greeting.\nRESULT:\nHello! Welcome back to Assimilis Command Office.",
                "model": "gemini-4",
                "via": "hermes-agent",
            }

        q = agent_delegation.subscribe()
        try:
            with mock.patch("api.agent_runtimes.run", side_effect=fake_run):
                res, code = agent_delegation.orchestrate_run(
                    "respond to me with a nice greeting",
                    manager="hermes",
                    agents=["hermes"],
                    wait=True,
                )
            self.assertEqual(code, 200)
            self.assertTrue(res["ok"])
            self.assertIn("Welcome back to Assimilis Command Office", res["run"]["final_output"])
            events = _drain(q)
            types = {e["type"] for e in events}
            self.assertIn("agent.thought", types)
            self.assertIn("agent.delta", types)
            self.assertIn("run.completed", types)
        finally:
            agent_delegation.unsubscribe(q)

    def test_bug_001_gdrive_memory_status_contract_and_read_op(self):
        drive_dir = Path(self._tmp.name) / "gdrive-mount"
        drive_dir.mkdir(parents=True, exist_ok=True)
        cfg_res, cfg_code = gdrive_memory.handle({
            "op": "configure",
            "local_mount_path": str(drive_dir),
            "enabled": True,
        })
        self.assertEqual(cfg_code, 200)
        self.assertTrue(cfg_res["connected"])
        self.assertTrue(cfg_res["configured"])
        self.assertEqual(cfg_res["folder_path"], str(drive_dir))

        w_res, w_code = gdrive_memory.handle({
            "op": "write",
            "title": "Cloud Brief",
            "content": "Sync verification body",
            "category": "briefs",
        })
        self.assertEqual(w_code, 200)
        rel_id = w_res["file"]["id"]

        r_res, r_code = gdrive_memory.handle({"op": "read", "id": rel_id})
        self.assertEqual(r_code, 200)
        self.assertTrue(r_res["ok"])
        self.assertIn("Sync verification body", r_res["content"])
        self.assertEqual(r_res["content"], r_res["text"])

        # Path traversal must be rejected
        bad_res, bad_code = gdrive_memory.handle({"op": "read", "id": "../../etc/passwd"})
        self.assertEqual(bad_code, 400)
        self.assertIn("error", bad_res)

        # world_vault.health() must reflect configured Cloud Spire
        h = world_vault.health()
        self.assertTrue(h["cloud"]["configured"])
        self.assertEqual(h["cloud"]["folder_path"], str(drive_dir))

    def test_bug_002_emergency_kill_switch_blocks_new_runs_until_resumed(self):
        em_res, em_code = agent_delegation.emergency_stop("Lockdown test")
        self.assertEqual(em_code, 200)
        self.assertTrue(em_res["ok"])

        orch_res, orch_code = agent_delegation.orchestrate_run("hello while locked", wait=True)
        self.assertEqual(orch_code, 423)
        self.assertFalse(orch_res["ok"])
        self.assertTrue(orch_res["emergency_stopped"])

        del_res, del_code = agent_delegation.delegate("hermes", "task while locked")
        self.assertEqual(del_code, 423)
        self.assertFalse(del_res["ok"])
        self.assertTrue(del_res["emergency_stopped"])

        cleared = agent_delegation.clear_emergency_lock()
        self.assertTrue(cleared["ok"])
        self.assertFalse(cleared["emergency_stopped"])

    def test_bug_003_004_005_006_007_regressions(self):
        import re

        static = SERVER_DIR / "static"
        notes_html = (static / "notes.html").read_text(encoding="utf-8")
        shell_html = (static / "assimilis-shell.html").read_text(encoding="utf-8")
        sw_js = (static / "sw.js").read_text(encoding="utf-8")
        sw2_js = (static / "service_worker.js").read_text(encoding="utf-8")
        co_js = (static / "assimilis-command-office.js").read_text(encoding="utf-8")
        notes_js = (static / "assimilis-notes.js").read_text(encoding="utf-8")

        # BUG-003: consistent ?v= tags and no malformed </script></script>
        self.assertNotIn("</script></script>", notes_html)
        self.assertNotIn("</script></script>", shell_html)
        for asset in ("assimilis-command-office.js", "assimilis-delegation.js"):
            versions = set()
            for content in (notes_html, shell_html, sw_js, sw2_js):
                m = re.search(rf"{re.escape(asset)}\?v=([0-9.]+)", content)
                self.assertIsNotNone(m, f"{asset} version tag missing")
                versions.add(m.group(1))
            self.assertEqual(len(versions), 1, f"Mismatched cache versions for {asset}: {versions}")

        # BUG-004: tag-aware URI linkifier instead of raw regex over rendered HTML
        self.assertIn("function memLinkifyAssimilisUris(html)", notes_js)

        # BUG-005: reply registry keys instead of raw reply text in HTML attributes
        self.assertIn("data-hco-speak-key=", co_js)
        self.assertIn("data-hco-copy-key=", co_js)
        self.assertNotIn('data-hco-speak-text="${esc(', co_js)
        self.assertNotIn('data-hco-copy-text="${esc(', co_js)

        # BUG-006: manager status mirrored onto outer pod
        self.assertIn("const mgrPod = pods.get(live.manager);", co_js)
        self.assertIn("MGR · ${pod.status === 'idle' ? 'READY'", co_js)

        # BUG-007: no legacy /opt/assimilis/webui/ paths in nginx configs
        for conf_name in ("nginx-site.conf", "assimilis-nginx-site.conf"):
            conf_txt = (SERVER_DIR / "deployment" / conf_name).read_text(encoding="utf-8")
            self.assertNotIn("/opt/assimilis/webui/", conf_txt, f"Legacy path left in {conf_name}")

    def test_bug_008_009_010_012_regressions(self):
        # BUG-008: read-only git calls set GIT_OPTIONAL_LOCKS=0
        updates_py = (SERVER_DIR / "api" / "updates.py").read_text(encoding="utf-8")
        workspace_py = (SERVER_DIR / "api" / "workspace.py").read_text(encoding="utf-8")
        self.assertIn("GIT_OPTIONAL_LOCKS", updates_py)
        self.assertIn("GIT_OPTIONAL_LOCKS", workspace_py)

        # BUG-009 & BUG-010: CSRF wiring in command.js, jarvis.js, notes.js, shared-models.js
        static = SERVER_DIR / "static"
        cmd_js = (static / "assimilis-command.js").read_text(encoding="utf-8")
        jarvis_js = (static / "assimilis-jarvis.js").read_text(encoding="utf-8")
        notes_js = (static / "assimilis-notes.js").read_text(encoding="utf-8")
        shared_js = (static / "assimilis-shared-models.js").read_text(encoding="utf-8")

        self.assertIn("async function ensureCsrf(", cmd_js)
        self.assertIn("win.__HERMES_CONFIG__ && win.__HERMES_CONFIG__.csrfToken", jarvis_js)
        self.assertNotIn("fetch(`../api/world/${domainKey}`", notes_js)
        self.assertNotIn("fetch('/api/assimilis/uwi/quiz/export-world'", notes_js)
        self.assertIn("X-Hermes-CSRF-Token", shared_js)

        # BUG-012: peer_handoff & handle_airlock honor Emergency Kill Switch & non-pending rejection
        req, code = agent_delegation.handle_airlock({
            "op": "request",
            "agent": "opencode",
            "action": "rm -rf /tmp/demo",
        })
        self.assertEqual(code, 200)
        aid = req["item"]["id"]

        agent_delegation.emergency_stop("Lockdown for BUG-012")
        ho_res, ho_code = agent_delegation.peer_handoff("opencode", "opendesign", "blocked task", dispatch=True)
        self.assertEqual(ho_code, 423)
        self.assertFalse(ho_res["ok"])
        self.assertFalse(ho_res["dispatched"])
        self.assertTrue(ho_res["emergency_stopped"])

        app_res, app_code = agent_delegation.handle_airlock({"op": "approve", "id": aid})
        self.assertEqual(app_code, 423)
        self.assertFalse(app_res["ok"])

        agent_delegation.clear_emergency_lock()
        # Item was rejected by emergency_stop; re-approving must fail with 409
        re_res, re_code = agent_delegation.handle_airlock({"op": "approve", "id": aid})
        self.assertEqual(re_code, 409)
        self.assertFalse(re_res["ok"])


if __name__ == "__main__":
    unittest.main()
