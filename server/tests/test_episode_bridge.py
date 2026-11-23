"""The episode bridge on Darnell's Mac (components/episode-bridge): it runs only its eight jobs, takes nothing but
numbers and fixed words from the server, keeps topic text and logs on the Mac, publishes only on a decision typed
there, and meters Claude Code turns the same way for the pilot and the baseline. The last test walks a whole dry-run
episode over HTTP against the real device-link and episode-pilot modules."""
import importlib.util
import json
import os
import stat
import sys
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
BRIDGE_PATH = REPO.parent / "components" / "episode-bridge" / "episode_bridge.py"
# The VPS uses a sparse checkout that may leave out components/episode-bridge (the bridge only runs on the Mac).
pytestmark = pytest.mark.skipif(not BRIDGE_PATH.exists(), reason="components/episode-bridge isn't checked out here")


@pytest.fixture
def br(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_BRIDGE_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_BRIDGE_QUIET", "1")
    monkeypatch.delenv("ASSIMILIS_SERVER", raising=False)
    spec = importlib.util.spec_from_file_location("episode_bridge_under_test", BRIDGE_PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def started(br, eid="ep-20261115-abcd", **extra):
    br.save_local(eid, {"episode": eid, "created": 0, **extra})
    return eid


def test_only_its_own_jobs_from_the_server_for_episodes_it_started(br):
    eid = started(br)
    ok = {"from": "server", "kind": "pipeline", "payload": {"job": "prep", "episode": eid, "pick": 2}}
    assert br.check_job(ok) == ("prep", eid, {"dry_run": False, "pick": 2})
    bad = [
        {**ok, "from": "pc-other"},
        {**ok, "payload": {"job": "shell", "episode": eid}},
        {**ok, "payload": {"job": "prep", "episode": "ep-20261115-ffff"}},          # not started here
        {**ok, "payload": {"job": "prep", "episode": "../../etc"}},
        {**ok, "payload": {"job": "prep", "episode": eid, "pick": "2; rm -rf ~"}},
        {**ok, "payload": {"job": "prep", "episode": eid, "pick": 0}},
        {**ok, "payload": {"job": "publish", "episode": eid, "title": 1, "when": "now please"}},
    ]
    for msg in bad:
        with pytest.raises(ValueError):
            br.check_job(msg)


def test_publish_needs_the_decision_typed_on_this_mac(br, tmp_path):
    eid = started(br)
    with pytest.raises(ValueError, match="decided on this Mac"):
        br.publish_gate(eid, {"title": 1, "when": "private"})
    thumb = tmp_path / "thumb.png"
    thumb.write_bytes(b"png")
    br.write_json(br.ep_dir(eid) / "publish.json", {"title": 2, "when": "private", "thumbnail": str(thumb)})
    with pytest.raises(ValueError, match="does not match"):
        br.publish_gate(eid, {"title": 1, "when": "private"})
    assert br.publish_gate(eid, {"title": 2})["title"] == 2
    thumb.unlink()
    with pytest.raises(ValueError, match="thumbnail"):
        br.publish_gate(eid, {"title": 2})


def test_claude_runs_with_accept_edits_and_only_publish_may_upload(br, tmp_path):
    cfg = br.load_jobs()
    cmd, timeout, stage = br.claude_command("edit", cfg, tmp_path / "ep")
    assert "bypassPermissions" not in cmd and cmd[cmd.index("--permission-mode") + 1] == "acceptEdits"
    assert cmd[-2:] == ["--output-format", "json"] and cmd[1] == "-p"
    assert cmd[cmd.index("--max-budget-usd") + 1] == "25" and timeout == 180 * 60 and stage == "REVIEW"
    allowed = cmd[cmd.index("--allowedTools") + 1:cmd.index("--disallowedTools")]
    denied = cmd[cmd.index("--disallowedTools") + 1:cmd.index("--output-format")]
    dirs = cmd[cmd.index("--add-dir") + 1:cmd.index("--allowedTools")]
    assert str(tmp_path / "ep") in dirs and "mcp__DaVinci_Resolve_Studio" in allowed
    assert "Bash(python3 scripts/youtube_publish.py*)" in denied and "Bash(rm *)" in denied
    pub = br.claude_command("publish", cfg, tmp_path / "ep")[0]
    pub_denied = pub[pub.index("--disallowedTools") + 1:pub.index("--output-format")]
    assert "Bash(python3 scripts/youtube_publish.py*)" not in pub_denied and "Bash(rm *)" in pub_denied
    assert "Bash(python3 scripts/youtube_publish.py *)" in pub[pub.index("--allowedTools") + 1:]
    assert all(cfg["jobs"][j].get("max_budget_usd") for j in br.JOBS)
    # vidIQ: the scout may use its research tools (Darnell, 2026-11-15); only publish may upload. The CLI names
    # claude.ai connectors mcp__claude_ai_<name>__..., which is what a headless `claude -p` matches against.
    vq = "mcp__claude_ai_vidIQ_for_Claude__vidiq_"
    scout = br.claude_command("scout", cfg, tmp_path / "ep")[0]
    scout_allowed = scout[scout.index("--allowedTools") + 1:scout.index("--disallowedTools")]
    scout_denied = scout[scout.index("--disallowedTools") + 1:scout.index("--output-format")]
    assert {vq + "balance", vq + "outliers", vq + "instagram_tiktok_outlier_search"} <= set(scout_allowed)
    assert vq + "video_upload" in scout_denied and vq + "video_upload" in denied
    assert vq + "video_upload" not in pub_denied and vq + "video_upload" in pub


def test_prompts_use_only_this_macs_files(br):
    eid = started(br, picks=[{"title": "Pick one", "url": "https://a"}, {"title": "Navy wig story", "url": "https://b"}],
                  packet="2026-11-20-navy-wig")
    cfg = br.load_jobs()
    prompt = br.fill_prompt("prep", eid, {"pick": 2}, cfg["jobs"]["prep"])
    assert prompt.startswith(br.PREAMBLE) and "Navy wig story" in prompt and "https://b" in prompt
    assert "never appears on screen" in prompt and prompt.rstrip().endswith("result fields.")
    assert "{" + "pick_title}" not in prompt


def test_parse_claude_and_what_goes_to_the_server(br):
    eid = started(br)
    stdout = json.dumps({"type": "result", "is_error": False, "num_turns": 12, "total_cost_usd": 1.25,
                         "session_id": "sess-1", "result": 'Done.\nPILOT_RESULT {"picks": [{"title": "Secret topic", '
                                                           '"url": "u", "why": "w"}], "extra": 1}',
                         "usage": {"input_tokens": 10, "output_tokens": 20}})
    out, facts = br.parse_claude(stdout)
    assert out["num_turns"] == 12 and facts["picks"][0]["title"] == "Secret topic"
    numbers = br.keep_locally(eid, "scout", facts, {"seconds": 30.0, "cost_usd": 1.25, "turns": 12, "session_id": "sess-1"})
    assert numbers == {"seconds": 30.0, "cost_usd": 1.25, "turns": 12, "picks": 1}
    assert "Secret topic" not in json.dumps(numbers)
    st = br.local_state(eid)
    assert st["picks"][0]["title"] == "Secret topic" and st["sessions"] == ["sess-1"]
    assert br.server_reason("the job needs Darnell: the Navy wig clip is 40 minutes") == \
        "the job needs Darnell; the details are on the Mac (episode_bridge.py status)"


def test_a_real_job_goes_through_the_claude_command(br, tmp_path, monkeypatch):
    """A stand-in for `claude` checks what it is given and answers like Claude Code's JSON output."""
    pipeline = tmp_path / "pipeline"
    pipeline.mkdir()
    (pipeline / "CLAUDE.md").write_text("rules")
    seen = tmp_path / "seen.json"
    fake = tmp_path / "claude"
    fake.write_text(f"""#!{sys.executable}
import json, sys
json.dump({{"argv": sys.argv[1:], "stdin": sys.stdin.read()}}, open({str(seen)!r}, "w"))
print(json.dumps({{"type": "result", "is_error": False, "num_turns": 7, "total_cost_usd": 0.5, "session_id": "s-9",
                   "result": 'PILOT_RESULT {{"packet": "2026-11-20-x", "free_gb": 120}}'}}))
""")
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("ASSIMILIS_BRIDGE_CLAUDE", str(fake))
    eid = started(br, picks=[{"title": "T", "url": "U"}])
    state, numbers, reason = br.run_job("prep", eid, {"pick": 1}, br.load_jobs(), pipeline, dry_run=False)
    assert (state, reason) == ("done", "") and numbers["cost_usd"] == 0.5 and numbers["turns"] == 7
    got = json.loads(seen.read_text())
    assert "acceptEdits" in got["argv"] and "Stage 2 (Prep)" in got["stdin"] and '"T"' in got["stdin"]
    assert br.local_state(eid)["packet"] == "2026-11-20-x"
    assert list((br.ep_dir(eid) / "jobs").glob("prep-*.json"))


def _line(**kw):
    return json.dumps(kw) + "\n"


def _iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace("+00:00", "Z")


def test_session_meter_counts_his_messages_attention_and_cost(br, tmp_path):
    t0 = 1_763_200_000.0
    log = tmp_path / "logs"
    log.mkdir()
    usage = {"input_tokens": 1000, "output_tokens": 2000, "cache_read_input_tokens": 1_000_000}
    rows = [
        _line(type="user", sessionId="A", timestamp=_iso(t0), message={"role": "user", "content": "new episode"}),
        _line(type="assistant", sessionId="A", timestamp=_iso(t0 + 60), message={"id": "m1", "model": "claude-opus-5-5", "usage": usage}),
        _line(type="assistant", sessionId="A", timestamp=_iso(t0 + 61), message={"id": "m1", "model": "claude-opus-5-5", "usage": usage}),
        _line(type="user", sessionId="A", timestamp=_iso(t0 + 70), message={"content": [{"type": "tool_result", "content": "ok"}]}),
        _line(type="assistant", sessionId="A", timestamp=_iso(t0 + 120), message={"id": "m2", "model": "claude-opus-5-5", "usage": usage}),
        _line(type="user", sessionId="A", timestamp=_iso(t0 + 420), message={"content": [{"type": "text", "text": "make it shorter"}]}),
        _line(type="assistant", sessionId="A", timestamp=_iso(t0 + 500), message={"id": "m3", "model": "claude-sonnet-5-5", "usage": {"output_tokens": 1_000_000}}),
        _line(type="user", sessionId="A", timestamp=_iso(t0 + 4100), message={"content": "approved"}),
        _line(type="user", sessionId="A", timestamp=_iso(t0 + 4200), isMeta=True, message={"content": "caveat"}),
        _line(type="user", sessionId="A", timestamp=_iso(t0 + 999999), message={"content": "outside the window"}),
    ]
    (log / "A.jsonl").write_text("".join(rows) + "not json\n")
    (log / "BRIDGE.jsonl").write_text(_line(type="user", sessionId="BRIDGE", timestamp=_iso(t0 + 5), message={"content": "job prompt"}))
    m = br.session_meter(log, t0 - 1, t0 + 5000, exclude={"BRIDGE"})
    assert m == {"human_turns": 3, "attention_minutes": 16.0, "cost_usd": 10.488}
    assert br.session_meter(log, t0 - 1, t0 + 5000)["human_turns"] == 4
    assert br.project_log_dir(Path("/Users/x/HQ/video-pipeline")).name == "-Users-x-HQ-video-pipeline"


# ---------- a whole dry-run episode over HTTP against the real server modules ----------
@pytest.fixture
def server(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_DEVICE_LINK_DIR", str(tmp_path / "link"))
    monkeypatch.setenv("ASSIMILIS_EPISODE_PILOT_DIR", str(tmp_path / "pilot"))
    from api import device_link, episode_pilot

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])) or b"{}")
            tok = device_link.verify_token(device_link.bearer_token_from_headers(self.headers))
            if not tok:
                payload, status = {"error": "Invalid device token"}, 401
            elif self.path == "/api/device-link":
                payload, status = device_link.handle(body, token_auth=True, token=tok)
            elif self.path == "/api/episode-pilot":
                payload, status = episode_pilot.handle(body, token=tok)
            else:
                payload, status = {"error": "not found"}, 404
            data = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *_):
            pass

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    raw = device_link.handle({"op": "token_create", "name": "Darnell Mac"})[0]["token"]
    monkeypatch.setenv("ASSIMILIS_SERVER", f"http://127.0.0.1:{httpd.server_address[1]}")
    monkeypatch.setenv("ASSIMILIS_DEVICE_TOKEN", raw)
    yield episode_pilot, tmp_path
    httpd.shutdown()


def test_a_whole_dry_run_episode_over_http(br, server, tmp_path, capsys):
    episode_pilot, root = server
    assert br.main(["start", "--dry-run"]) == 0
    eid = br.config()["current"]
    bridge = br.Bridge(tmp_path / "no-pipeline-needed", dry_run=False)

    def spin(until):
        for _ in range(12):
            bridge.tick()
            if bridge.worker:
                bridge.worker.join(10)
            view = br.pilot("status", episode=eid)["episode"]
            if until(view):
                return view
        raise AssertionError(f"stuck at {view}")

    assert spin(lambda v: v["gate"] == "topic")["stage"] == "TOPIC"
    assert br.main(["picks"]) == 0 and "(dry run) pick 2" in capsys.readouterr().out
    assert br.main(["decide", "topic", "2", "--minutes", "3"]) == 0
    assert spin(lambda v: v["gate"] == "recorded")["stage"] == "RECORD"
    assert br.main(["decide", "recorded", "--minutes", "30"]) == 0
    assert spin(lambda v: v["gate"] == "cut")["version"] == 1
    assert br.main(["decide", "cut", "notes", "--minutes", "12"]) == 0
    assert spin(lambda v: v["gate"] == "cut" and v["version"] == 2)["revisions"] == 1
    assert br.main(["decide", "cut", "approve", "--minutes", "8"]) == 0
    assert spin(lambda v: v["gate"] == "publish")["stage"] == "PUBLISH"
    thumb = tmp_path / "thumb.png"
    thumb.write_bytes(b"png")
    assert br.main(["decide", "publish", "--title", "1", "--thumbnail", str(thumb), "--minutes", "15"]) == 0
    view = spin(lambda v: v["status"] == "done")
    assert view["stage"] == "RESULTS" and view["dry_run"]

    rep = br.pilot("report", episode=eid)["report"]
    assert rep["decisions"]["count"] == 5 and rep["hands_on"]["decision_minutes"] == 68.0 and rep["revisions"] == 1
    assert [j["job"] for j in rep["jobs"]] == ["scout", "prep", "post", "edit", "revise", "final", "publish", "clips"]
    assert rep["wins"]["published_only_on_his_word"] and rep["wins"]["final_qa_passed"]
    # Topic text and titles stayed on the Mac; the server holds numbers.
    server_state = (root / "pilot" / f"{eid}.json").read_text()
    assert "(dry run) pick" not in server_state and "(dry run) title" not in server_state
    assert br.local_state(eid)["titles"][0] == "(dry run) title 1"


def test_a_publish_job_without_the_macs_decision_fails(br, server, tmp_path):
    episode_pilot, _ = server
    from api import device_link
    br.main(["start", "--dry-run"])
    eid = br.config()["current"]
    bridge = br.Bridge(tmp_path, dry_run=True)
    bridge.tick()                                   # the scout job
    bridge.worker.join(10) if bridge.worker else None
    device_link.send({"from": "server", "to": br.device_id(), "kind": "pipeline",
                      "payload": {"job": "publish", "episode": eid, "title": 1, "when": "private", "dry_run": True}})
    bridge.tick()
    bridge.worker.join(10) if bridge.worker else None
    msgs = [m for m in device_link._read("messages.json", []) if m["payload"].get("job") == "publish"]
    assert msgs[0]["state"] == "failed" and "decided on this Mac" in msgs[0]["output"]
    # A job sent while another runs is turned away, not queued behind it.
    device_link.send({"from": "server", "to": br.device_id(), "kind": "pipeline", "payload": {"job": "scout", "episode": eid}})
    hold = threading.Event()
    bridge.worker = threading.Thread(target=hold.wait, daemon=True)
    bridge.worker.start()
    bridge.tick()
    hold.set()
    last = device_link._read("messages.json", [])[-1]
    assert last["state"] == "failed" and "another job is still running" in last["output"]
