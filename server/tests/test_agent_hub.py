"""The agent hub: real agents hand work to each other, with a shared board, saved runs and limits (owner, 2026-11-29)."""
import http.server
import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path
from unittest import mock

import pytest

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / "server"
sys.path.insert(0, str(SERVER))

from api import agent_delegation, agent_hub, agent_runtimes  # noqa: E402


@pytest.fixture
def hub_state(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_HUB_WORKDIR", str(tmp_path / "work"))
    agent_hub._RECOVERED[0] = True  # a fresh state folder: nothing to recover
    return tmp_path


def _wait_done(run_id, seconds=10):
    return agent_hub.get(run_id, wait_seconds=seconds, with_board=True)


def test_a_run_uses_the_real_runtime_and_lands_on_the_board(hub_state):
    seen = {}

    def fake_run(agent, task, **kw):
        seen.update(agent=agent, task=task, run_id=kw["run_id"], workdir=kw["workdir"])
        return {"text": "Fixed the login bug in auth.py", "via": "opencode", "model": "m1"}

    with mock.patch.object(agent_runtimes, "run", side_effect=fake_run):
        run = agent_hub.submit("opencode", "Fix the login bug", from_agent="owner")
        assert run["status"] == "queued" and run["depth"] == 0
        done = _wait_done(run["id"])
    assert done["status"] == "done" and done["via"] == "opencode"
    assert seen["agent"] == "opencode" and seen["run_id"] == run["id"]
    assert Path(seen["workdir"]).is_dir()
    assert any("Fixed the login bug" in n["text"] for n in done["board"])
    # saved to disk, and visible live in the Delegation object
    assert (Path(os.environ["ASSIMILIS_WORLD_STATE"]) / "agent_hub" / "runs" / f"{run['id']}.json").is_file()
    live = agent_delegation.get_live_state(limit=10)
    assert any(r["id"] == run["id"] for r in live["runs"])


def test_agents_hand_work_to_each_other_inside_one_job_and_the_loop_guard_stops_ping_pong(hub_state):
    def fake_run(agent, task, *, run_id, **kw):
        if agent == "hermes":
            child = agent_hub.submit("opencode", "write the code", parent=run_id, from_agent="hermes")
            agent_hub.get(child["id"], wait_seconds=10)
            agent_hub.post_note(run_id, "hermes", "plan: opencode writes it")
            return {"text": "Hermes: done with OpenCode's help", "via": "hermes-agent"}
        if agent == "opencode":
            return {"text": "OpenCode: code written", "via": "opencode"}
        return {"text": agent, "via": agent}

    with mock.patch.object(agent_runtimes, "run", side_effect=fake_run):
        root = agent_hub.submit("hermes", "Build the feature", from_agent="owner")
        done = _wait_done(root["id"])
        assert done["status"] == "done"
        assert len(done["children"]) == 1
        child = agent_hub.get(done["children"][0])
        assert child["root"] == root["id"] and child["parent"] == root["id"] and child["depth"] == 1
        assert child["chain"] == ["hermes", "opencode"] and child["from"] == "hermes"
        texts = [n["text"] for n in done["board"]]
        assert any("OpenCode: code written" in t for t in texts) and "plan: opencode writes it" in texts

    # loop guard: an agent may not be on one job more than MAX_SAME_AGENT times
    with mock.patch.object(agent_runtimes, "run", return_value={"text": "x"}):
        a = agent_hub.submit("hermes", "job", from_agent="owner")
        b = agent_hub.submit("opencode", "part", parent=a["id"])
        c = agent_hub.submit("hermes", "part", parent=b["id"])
        with pytest.raises(agent_hub.HubError) as e:
            agent_hub.submit("opencode", "part", parent=c["id"])
        assert e.value.status == 429 and "back and forth" in str(e.value)


def test_depth_and_budget_limits(hub_state, monkeypatch):
    monkeypatch.setattr(agent_hub, "MAX_DEPTH", 2)
    monkeypatch.setattr(agent_hub, "MAX_RUNS_PER_ROOT", 4)
    agents = ["hermes", "opencode", "t3code", "bothq", "botkit"]
    with mock.patch.object(agent_runtimes, "run", side_effect=lambda *a, **k: time.sleep(0.3) or {"text": "ok"}):
        r = agent_hub.submit("hermes", "job", from_agent="owner")
        r1 = agent_hub.submit(agents[1], "p", parent=r["id"])
        r2 = agent_hub.submit(agents[2], "p", parent=r1["id"])
        with pytest.raises(agent_hub.HubError) as e:
            agent_hub.submit(agents[3], "p", parent=r2["id"])
        assert "levels deep" in str(e.value)
        agent_hub.submit(agents[3], "p", parent=r["id"])
        with pytest.raises(agent_hub.HubError) as e:
            agent_hub.submit(agents[4], "p", parent=r["id"])
        assert "budget" in str(e.value)


def test_a_child_without_parent_run_still_joins_the_job_of_the_agent_that_sent_it(hub_state):
    gate = threading.Event()

    def fake_run(agent, task, **kw):
        if agent == "opencode":
            gate.wait(5)
        return {"text": agent}

    with mock.patch.object(agent_runtimes, "run", side_effect=fake_run):
        job = agent_hub.submit("opencode", "big job", from_agent="owner")
        time.sleep(0.2)
        child = agent_hub.submit("hermes", "side task", from_agent="opencode")  # forgot parent_run
        assert child["root"] == job["id"] and child["depth"] == 1
        gate.set()
        _wait_done(job["id"])


def test_unavailable_agents_say_why_and_runs_survive_a_restart(hub_state):
    with mock.patch.object(agent_runtimes, "run",
                           side_effect=agent_runtimes.AgentUnavailable("t3code", "Claude Code is not installed", "install it")):
        r = agent_hub.submit("t3code", "refactor", from_agent="owner")
        done = _wait_done(r["id"])
    assert done["status"] == "unavailable" and "not installed" in done["error"] and done["need"] == "install it"
    # a run that was in flight when the server stopped comes back as interrupted, and can be retried
    path = Path(os.environ["ASSIMILIS_WORLD_STATE"]) / "agent_hub" / "runs" / f"{r['id']}.json"
    data = json.loads(path.read_text())
    data.update(status="running", pid=-1)
    path.write_text(json.dumps(data))
    agent_hub._RECOVERED[0] = False
    assert agent_hub.get(r["id"])["status"] == "interrupted"
    with mock.patch.object(agent_runtimes, "run", return_value={"text": "second time lucky", "via": "claude-code"}):
        again = agent_hub.retry(r["id"])
        assert _wait_done(again["id"])["status"] == "done"


def test_the_hub_door_handles_ops_and_errors(hub_state):
    with mock.patch.object(agent_runtimes, "run", return_value={"text": "hello"}):
        out, code = agent_hub.handle({"op": "submit", "agent": "hermes", "task": "hi", "wait_seconds": 5}, caller="owner")
        assert code == 200 and out["run"]["status"] == "done"
    out, code = agent_hub.handle({"op": "submit", "agent": "carmic", "task": "x"})
    assert code == 400 and "Unknown agent" in out["error"]
    out, code = agent_hub.handle({"op": "get", "run_id": "nope"})
    assert code == 400
    out, code = agent_hub.handle({"op": "agents"})
    assert code == 200 and {"hermes", "t3code", "opencode", "bothq"} <= {a["id"] for a in out["agents"]}


# ── runtimes ──────────────────────────────────────────────────────────────────────────────────────────────────

def _fake_cli(tmp_path, name, script):
    p = tmp_path / name
    p.write_text("#!/usr/bin/env python3\n" + script)
    p.chmod(0o755)
    return str(p)


def test_t3code_runs_claude_code_headless_with_the_hub_mcp_and_falls_back_to_codex_on_a_limit(tmp_path, monkeypatch):
    log = tmp_path / "argv.json"
    claude = _fake_cli(tmp_path, "claude", f"""
import json, sys
json.dump(sys.argv, open({str(log)!r}, 'w'))
mcp = json.load(open(sys.argv[sys.argv.index('--mcp-config') + 1]))
assert 'assimilis-hub' in mcp['mcpServers'] and mcp['mcpServers']['assimilis-hub']['env']['ASSIMILIS_HUB_PARENT_RUN'] == 'hub_0123456789ab'
print(json.dumps({{"type": "result", "result": "Claude did it", "is_error": False}}))
""")
    monkeypatch.setenv("ASSIMILIS_CLAUDE_BIN", claude)
    res = agent_runtimes.run_t3code("do it", run_id="hub_0123456789ab", workdir=str(tmp_path))
    assert res == {"text": "Claude did it", "via": "claude-code", "model": "claude (your plan)"}
    argv = json.loads(log.read_text())
    assert argv[1:3] == ["-p", "do it"] and "acceptEdits" in argv

    limited = _fake_cli(tmp_path, "claude2", "import sys; print('Claude usage limit reached', file=sys.stderr); sys.exit(1)\n")
    codex = _fake_cli(tmp_path, "codex", """
import sys
out = sys.argv[sys.argv.index('--output-last-message') + 1]
open(out, 'w').write('Codex did it')
""")
    monkeypatch.setenv("ASSIMILIS_CLAUDE_BIN", limited)
    monkeypatch.setenv("ASSIMILIS_CODEX_BIN", codex)
    notes = []
    res = agent_runtimes.run_t3code("do it", run_id="hub_0123456789ab", workdir=str(tmp_path), note=notes.append)
    assert res["via"] == "codex" and res["text"] == "Codex did it"
    assert any("usage limit" in n for n in notes)


def test_no_role_play_when_an_agent_cannot_run(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_CLAUDE_BIN", str(tmp_path / "missing"))
    monkeypatch.setenv("ASSIMILIS_CODEX_BIN", str(tmp_path / "missing"))
    monkeypatch.setattr(agent_runtimes.shutil, "which", lambda name: None if name in ("claude", "codex") else "/usr/bin/" + name)
    with pytest.raises(agent_runtimes.AgentUnavailable) as e:
        agent_runtimes.run_t3code("x", run_id="", workdir=str(tmp_path))
    assert "Claude Code" in str(e.value) and "Codex" in str(e.value)
    with pytest.raises(agent_runtimes.AgentUnavailable):
        agent_runtimes.run("companion", "x", workdir=str(tmp_path))
    # the old persona path is gone: nothing in the runtimes asks a model to pretend to be an agent
    src = (SERVER / "api" / "agent_runtimes.py").read_text()
    assert "assimilis_provider.complete_text" not in src


def test_bothq_is_a_team_of_real_hermes_agents_then_the_lead(hub_state):
    calls = []

    def fake_hermes(task, *, system_prompt="", model="", session_id="", note=None, workdir=""):
        calls.append((system_prompt, session_id))
        return {"text": f"work of {system_prompt}", "model": "m"}

    posted = []
    with mock.patch.object(agent_runtimes, "run_hermes_agent", side_effect=fake_hermes):
        res = agent_runtimes.run_bothq("ship it", run_id="hub_0123456789ab", roles=["Coder", "Reviewer"],
                                       post=lambda who, t: posted.append(who), board=lambda: "the board")
    roles = sorted(c[0] for c in calls[:2])
    assert roles == ["You are the Coder of an Assimilis Bot HQ team.", "You are the Reviewer of an Assimilis Bot HQ team."]
    assert "Lead" in calls[-1][0] and calls[-1][1] == "hub-hub_0123456789ab-lead"
    assert sorted(posted) == ["bothq/Coder", "bothq/Reviewer"] and res["via"] == "bothq-team"


# ── the MCP server and the Hermes plugin ──────────────────────────────────────────────────────────────────────

def test_mcp_server_speaks_mcp_and_hands_work_through_the_hub_door():
    seen = []

    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            seen.append((body, self.headers.get("Authorization"), self.headers.get("X-Assimilis-Hub-Agent")))
            out = json.dumps({"ok": True, "run": {"id": "hub_aaaaaaaaaaaa", "status": "done", "text": "done"}}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    env = dict(os.environ, ASSIMILIS_HUB_URL=f"http://127.0.0.1:{srv.server_address[1]}/api/public/agents/hub",
               ASSIMILIS_PROVIDER_KEY="asim_test", ASSIMILIS_HUB_AGENT="opencode", ASSIMILIS_HUB_PARENT_RUN="hub_0123456789ab")
    msgs = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "delegate", "arguments": {"agent": "hermes", "task": "research X", "wait_seconds": 1}}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "post_note", "arguments": {"text": "found Y"}}},
    ]
    try:
        p = subprocess.run([sys.executable, str(SERVER / "mcp" / "assimilis_hub_mcp.py")], input="\n".join(json.dumps(m) for m in msgs) + "\n",
                           capture_output=True, text=True, env=env, timeout=30)
    finally:
        srv.shutdown()
    out = [json.loads(line) for line in p.stdout.splitlines()]
    assert [o["id"] for o in out] == [1, 2, 3, 4]  # no answer to the notification
    assert out[0]["result"]["serverInfo"]["name"] == "assimilis-hub"
    assert {t["name"] for t in out[1]["result"]["tools"]} == {"list_agents", "delegate", "check_run", "post_note", "read_notes", "recall", "remember", "list_keys", "get_key",
                                                         "vault_list", "vault_read", "vault_write", "vault_search", "vault_resolve_uri"}
    sub, auth, who = seen[0]
    assert sub["op"] == "submit" and sub["agent"] == "hermes" and sub["parent_run"] == "hub_0123456789ab"
    assert sub["from_agent"] == "opencode" and auth == "Bearer asim_test" and who == "opencode"
    assert seen[1][0] == {"op": "note", "run_id": "hub_0123456789ab", "text": "found Y", "to": "", "from_agent": "opencode"}


def test_hermes_plugin_submits_to_the_hub_once_and_knows_its_own_run(hub_state):
    sys.path.insert(0, str(SERVER / "hermes-plugins"))
    from agent_delegation import tools

    posted = []
    with mock.patch.object(tools, "_post_loopback", side_effect=lambda path, payload, timeout=120: posted.append((path, payload)) or None):
        with mock.patch.object(agent_runtimes, "run", return_value={"text": "ok"}):
            parent = agent_hub.submit("hermes", "job", from_agent="owner")
            raw = tools.delegate_to_agent({"agent": "opencode", "task": "code it", "wait_seconds": 5},
                                          session_id=f"hub-{parent['id']}")
    res = json.loads(raw)
    # loopback unreachable -> one direct call in-process; never a second submit
    assert [p[0] for p in posted] == ["/api/public/agents/hub"]
    assert res["ok"] is True and res["run"]["parent"] == parent["id"] and res["run"]["from"] == "hermes"
    assert len(agent_hub.list_runs(root=parent["id"])) == 2


def test_hermes_runs_as_a_real_unattended_agent_with_its_tools(hub_state, monkeypatch):
    from api import routes as routes_api

    seen = {}

    class FakeAgent:
        def __init__(self, **kw):
            seen["kw"] = kw

        def run_conversation(self, user_message, system_message=None, conversation_history=None, task_id=None):
            from gateway.session_context import get_session_env
            seen["platform"] = get_session_env("HERMES_SESSION_PLATFORM")
            seen["task_id"] = task_id
            return {"final_response": "Hermes did the work with its tools"}

    monkeypatch.setattr(routes_api, "require_ai_agent_class", lambda: FakeAgent)
    monkeypatch.setattr(routes_api, "ensure_agent_runtime_current", lambda: None)
    monkeypatch.setattr(routes_api, "_resolve_agent_connection_bundle",
                        lambda *a, **k: {"provider": "openrouter", "base_url": "https://x", "api_key": "k"})
    monkeypatch.setattr(routes_api, "_agent_bundle_kwargs", lambda cls, b: {})
    res = agent_runtimes.run("hermes", "audit the server", run_id="hub_0123456789ab", workdir=str(hub_state))
    assert res["text"] == "Hermes did the work with its tools" and res["via"] == "hermes-agent"
    kw = seen["kw"]
    assert kw["session_id"] == "hub-hub_0123456789ab" == seen["task_id"]
    assert kw.get("enabled_toolsets") != []          # real tools, not the old tool-less completion
    assert kw["platform"] == "api_server" and seen["platform"] == "api_server"  # unattended: approvals refused, never hang


def test_the_loopback_hub_door_needs_the_server_key_and_names_the_calling_agent(hub_state, monkeypatch):
    import io
    from urllib.parse import urlparse

    from api import assimilis_provider, routes

    class FakeHandler:
        def __init__(self, body, headers, ip="127.0.0.1"):
            raw = json.dumps(body).encode()
            self.rfile, self.wfile = io.BytesIO(raw), io.BytesIO()
            self.headers = {"Content-Length": str(len(raw)), **headers}
            self.client_address = (ip, 0)
            self.status = None

        def send_response(self, code):
            self.status = code

        def send_header(self, *a):
            pass

        def end_headers(self):
            pass

        def answer(self):
            return json.loads(self.wfile.getvalue().decode() or "{}")

    key = assimilis_provider.key()
    with mock.patch.object(agent_runtimes, "run", return_value={"text": "door ok"}):
        h = FakeHandler({"op": "submit", "agent": "hermes", "task": "x", "wait_seconds": 5},
                        {"Authorization": f"Bearer {key}", "X-Assimilis-Hub-Agent": "OpenCode"})
        routes.handle_post(h, urlparse("/api/public/agents/hub"))
        assert h.status == 200 and h.answer()["run"]["status"] == "done"
        assert h.answer()["run"]["from"] == "opencode" and h.answer()["run"]["source"] == "opencode"
    bad = FakeHandler({"op": "agents"}, {"Authorization": "Bearer wrong"})
    routes.handle_post(bad, urlparse("/api/public/agents/hub"))
    assert bad.status == 401
    remote = FakeHandler({"op": "agents"}, {"Authorization": f"Bearer {key}"}, ip="203.0.113.5")
    routes.handle_post(remote, urlparse("/api/public/agents/hub"))
    assert remote.status == 403


def test_opencode_gets_the_hub_as_an_mcp_server(tmp_path, monkeypatch):
    from api import opencode_proxy

    cfg = tmp_path / "opencode.json"
    monkeypatch.setattr(opencode_proxy, "_runtime_config_path", lambda: cfg)
    opencode_proxy.write_runtime_opencode_config(providers={})
    hub = json.loads(cfg.read_text())["mcp"]["assimilis-hub"]
    assert hub["type"] == "local" and hub["enabled"] is True
    assert hub["command"][1].endswith("server/mcp/assimilis_hub_mcp.py")
    assert hub["environment"]["ASSIMILIS_HUB_AGENT"] == "opencode"
    assert hub["environment"]["ASSIMILIS_HUB_URL"].endswith("/api/public/agents/hub")
    assert oct(cfg.stat().st_mode & 0o777) == "0o600"  # it carries the server key


def test_opencode_runs_unattended_in_the_job_folder_and_waits_for_the_whole_turn(tmp_path, monkeypatch):
    from api import opencode_proxy

    calls, statuses = [], [{"s1": {"type": "busy"}}, {"s1": {"type": "busy"}}, {}]
    monkeypatch.setattr(opencode_proxy, "write_runtime_opencode_config", lambda *a, **k: "")
    monkeypatch.setattr(opencode_proxy, "core_model_ref", lambda model="", provider="": {"opencode": "assimilis-hermes/glm-5"})
    monkeypatch.setattr(agent_runtimes.time, "sleep", lambda s: None)

    def fake_call(method, path, body=None, query=None):
        calls.append((method, path, body, query))
        if (method, path) == ("POST", "/session"):
            return 200, {"id": "s1"}
        if path.endswith("/prompt_async"):
            return 204, None
        if path == "/session/status":
            return 200, statuses.pop(0) if statuses else {}
        if path.endswith("/message"):
            return 200, [{"info": {"role": "user"}, "parts": [{"type": "text", "text": "do it"}]},
                         {"info": {"role": "assistant"}, "parts": [{"type": "text", "text": "Done: 3 files changed"}]}]
        return 404, {}

    monkeypatch.setattr(opencode_proxy, "call", fake_call)
    res = agent_runtimes.run_opencode("do it", workdir=str(tmp_path))
    assert res["text"] == "Done: 3 files changed" and res["session_id"] == "s1"
    prompt = next(c for c in calls if c[1].endswith("/prompt_async"))
    assert prompt[2]["agent"] == "assimilis-hub" and prompt[2]["model"] == {"providerID": "assimilis-hermes", "modelID": "glm-5"}
    assert all(c[3] == {"directory": str(tmp_path)} for c in calls)
    # the hub agent never stops on "ask"; the owner's own sessions still ask first
    cfg = tmp_path / "opencode.json"
    monkeypatch.undo()
    monkeypatch.setattr(opencode_proxy, "_runtime_config_path", lambda: cfg)
    opencode_proxy.write_runtime_opencode_config(providers={})
    doc = json.loads(cfg.read_text())
    assert doc["permission"]["edit"] == "ask" and doc["permission"]["bash"] == "ask"
    hub_agent = doc["agent"]["assimilis-hub"]
    assert hub_agent["permission"]["edit"] == "allow" and hub_agent["permission"]["bash"] == "allow"
    assert hub_agent["permission"]["external_directory"] == "deny"


def test_openmausbot_waits_for_the_new_reply_not_an_old_one_and_gets_the_hub(tmp_path, monkeypatch):
    from api import openmausbot_proxy

    busy = [True, True, False, False]
    monkeypatch.setattr(openmausbot_proxy, "ensure_local_server", lambda: (True, ""))
    monkeypatch.setattr(openmausbot_proxy.time, "sleep", lambda s: None)

    def fake_call(method, path, body=None, *, timeout=15.0):
        if (method, path) == ("GET", "/api/bots"):
            return 200, {"bots": [{"id": "b1", "name": "Scout"}]}
        if path == "/api/bots/b1/tasks":
            return 201, {"task": {"threadId": "t1"}}
        if path == "/api/bots/b1/messages":
            return 202, {"ok": True, "threadId": "t1", "message": {"id": "m2", "role": "user"}}
        if path == "/api/bots/b1?messages=0":
            return 200, {"bot": {"id": "b1", "tasks": [{"threadId": "t1", "busy": busy.pop(0) if busy else False}]}}
        if path.startswith("/api/threads/t1/messages"):
            return 200, {"messages": [
                {"id": "m0", "role": "bot", "kind": "text", "text": "an OLD answer"},
                {"id": "m2", "role": "user", "kind": "text", "text": "research X"},
                {"id": "m3", "role": "bot", "kind": "activity", "text": "searching…"},
                {"id": "m4", "role": "bot", "kind": "text", "text": "X is a thing."}]}
        if path == "/api/bots":
            return 200, {"bots": []}
        return 404, {}

    monkeypatch.setattr(openmausbot_proxy, "internal_call", fake_call)
    monkeypatch.setattr(openmausbot_proxy, "list_bots", lambda: [{"id": "b1", "name": "Scout"}])
    res = openmausbot_proxy.delegate_to_bot("research X", wait_seconds=60)
    assert res["text"] == "X is a thing." and res["pending"] is False and res["thread_id"] == "t1"

    monkeypatch.setattr(openmausbot_proxy, "data_dir", lambda: tmp_path)
    monkeypatch.setattr(openmausbot_proxy, "_read_assimilis_env_keys", lambda: {})
    openmausbot_proxy._seed_config_before_boot()
    hub = json.loads((tmp_path / "config.json").read_text())["mcpServers"]["assimilis-hub"]
    assert hub["enabled"] is True and hub["args"][0].endswith("assimilis_hub_mcp.py")
    assert hub["env"]["ASSIMILIS_HUB_AGENT"] == "openmausbot"


def test_t3code_runs_local_ollama_models_through_codex_local_mode(tmp_path, monkeypatch):
    log = tmp_path / "codex.json"
    codex = _fake_cli(tmp_path, "codex", f"""
import json, os, sys
json.dump({{"argv": sys.argv, "oss": os.environ.get("CODEX_OSS_BASE_URL")}}, open({str(log)!r}, "w"))
open(sys.argv[sys.argv.index('--output-last-message') + 1], 'w').write('local answer')
""")
    monkeypatch.setenv("ASSIMILIS_CODEX_BIN", codex)
    monkeypatch.setenv("ASSIMILIS_CLAUDE_BIN", str(tmp_path / "missing-claude"))
    monkeypatch.setattr(agent_runtimes, "_local_base_url", lambda p: "http://10.0.0.5:11434/v1")
    res = agent_runtimes.run_t3code("fix it", run_id="hub_0123456789ab", workdir=str(tmp_path), model="@ollama:qwen2.5-coder:7b")
    assert res["text"] == "local answer" and res["via"] == "codex" and res["local"] is True
    seen = json.loads(log.read_text())
    argv = seen["argv"]
    assert argv[argv.index("--local-provider") + 1] == "ollama" and "--oss" in argv
    assert argv[argv.index("-m") + 1] == "qwen2.5-coder:7b" and seen["oss"] == "http://10.0.0.5:11434/v1"
    assert agent_runtimes.local_model("lmstudio:phi-4") == ("lmstudio", "phi-4")
    assert agent_runtimes.local_model("@openrouter:x") == ("", "")
