"""Phase J pilot (docs/PILOT-ONE-EPISODE.md): one episode, four decisions by Darnell's Mac, jobs over the device link,
numbers only on the server, and the report that compares it with Claude Code alone and the $75 editor."""
import json
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_DEVICE_LINK_DIR", str(tmp_path / "link"))
    monkeypatch.setenv("ASSIMILIS_EPISODE_PILOT_DIR", str(tmp_path / "pilot"))
    monkeypatch.delenv("ASSIMILIS_VPS_MONTHLY_USD", raising=False)
    from api import device_link, episode_pilot
    raw = device_link.handle({"op": "token_create", "name": "Darnell Mac"})[0]["token"]
    tok = device_link.verify_token(raw)
    assert device_link.handle({"op": "register", "device": "mac-darnell", "platform": "mac", "can": ["pipeline"]},
                              token_auth=True, token=tok)[1] == 200
    return device_link, episode_pilot, device_link.verify_token(raw)


def mac(env, expect_job, numbers=None, state="done"):
    """The Mac takes the one waiting job and answers it with numbers."""
    dl, _, tok = env
    msgs = dl.handle({"op": "poll", "device": "mac-darnell"}, token_auth=True, token=tok)[0]["messages"]
    assert [(m["kind"], m["payload"]["job"]) for m in msgs] == [("pipeline", expect_job)]
    out = json.dumps(numbers or {})
    assert dl.handle({"op": "result", "id": msgs[0]["id"], "state": state, "output": out}, token_auth=True, token=tok)[1] == 200
    return msgs[0]["payload"]


def call(env, op, **body):
    _, ep, tok = env
    return ep.handle({"op": op, **body}, token=tok)


def test_a_whole_episode_with_four_decisions_and_one_revision(env):
    dl, ep, tok = env
    res, st = call(env, "start")
    assert st == 200 and res["episode"]["stage"] == "TOPIC" and res["episode"]["job"] == "scout"
    eid = res["episode"]["id"]
    assert call(env, "start")[1] == 409                                     # one open episode per Mac

    payload = mac(env, "scout", {"picks": 3, "seconds": 300, "cost_usd": 1.5, "turns": 20,
                                 "title": "should never reach the server", "picks_text": ["no"]})
    assert payload == {"job": "scout", "episode": eid}                       # job name and id, nothing else
    view = call(env, "tick")[0]["episodes"][0]
    assert view["status"] == "waiting" and view["gate"] == "topic"
    stored = json.loads((Path(ep._dir()) / f"{eid}.json").read_text())
    assert "title" not in json.dumps(stored["jobs"]) and "picks_text" not in json.dumps(stored["jobs"])

    assert call(env, "decide", episode=eid, gate="topic", pick=4)[1] == 400   # only 3 picks
    assert call(env, "decide", episode=eid, gate="cut", choice="approve")[1] == 409   # not that gate now
    assert call(env, "decide", episode=eid, gate="topic", pick=2, minutes=4)[1] == 200
    assert mac(env, "prep", {"seconds": 200, "cost_usd": 1.0}) == {"job": "prep", "episode": eid, "pick": 2}
    assert call(env, "status", episode=eid)[0]["episode"]["gate"] == "recorded"

    assert call(env, "decide", episode=eid, gate="recorded", minutes=35)[1] == 200
    mac(env, "post", {"seconds": 1200, "cost_usd": 3.0})
    call(env, "tick")
    assert mac(env, "edit", {"version": 1, "qa": "pass", "seconds": 2400, "cost_usd": 8.0})["version"] == 1
    assert call(env, "status", episode=eid)[0]["episode"]["gate"] == "cut"

    assert call(env, "decide", episode=eid, gate="cut", choice="notes", minutes=15)[1] == 200
    assert mac(env, "revise", {"version": 2, "qa": "pass", "cost_usd": 2.0})["version"] == 2
    assert call(env, "decide", episode=eid, gate="cut", choice="approve", minutes=10)[1] == 200
    assert mac(env, "final", {"titles": 5, "qa": "pass", "cost_usd": 2.5})["version"] == 2

    assert call(env, "decide", episode=eid, gate="publish", title=6)[1] == 400
    assert call(env, "decide", episode=eid, gate="publish", title=3, when="tomorrow")[1] == 400
    assert call(env, "decide", episode=eid, gate="publish", title=3, minutes=20)[1] == 200
    assert mac(env, "publish", {"upload": "private"})["title"] == 3
    call(env, "tick")
    mac(env, "clips", {"shorts": 4, "posts": 6, "cost_usd": 2.0})
    done = call(env, "status", episode=eid)[0]["episode"]
    assert done["status"] == "done" and done["stage"] == "RESULTS"

    assert call(env, "meter", episode=eid, kind="baseline", human_turns=60, attention_minutes=180, cost_usd=25)[1] == 200
    assert call(env, "meter", episode=eid, kind="pilot", human_turns=3, attention_minutes=6, cost_usd=0.5)[1] == 200
    assert call(env, "quality", episode=eid, pilot=4.1, editor=3.8, claude_code=3.9, raters=2)[1] == 200
    rep = call(env, "report", episode=eid)[0]["report"]
    assert rep["decisions"]["count"] == 5 and rep["decisions"]["target"] == 4      # 4 gates + one more cut decision
    assert rep["revisions"] == 1
    assert rep["hands_on"] == {"decision_minutes": 84.0, "claude_code_minutes": 6.0, "total_minutes": 90.0}
    assert rep["ai"]["mac_jobs_usd"] == 20.0 and rep["ai"]["total_usd"] == 20.5 and rep["ai"]["vps_model_usd"] == 0.0
    assert rep["vs_claude_code"]["hands_on_ratio"] == 0.5 and rep["vs_claude_code"]["cost_ratio"] == 0.82
    assert rep["vs_editor"] == {"editor_usd": 75.0, "pilot_usd": 20.5, "saving_usd": 54.5}
    assert rep["touches"] == 5 + 3
    assert all(rep["wins"].values()) and rep["complete"]


def test_decisions_belong_to_the_mac_and_the_owner_only_reads(env, tmp_path):
    dl, ep, tok = env
    eid = call(env, "start")[0]["episode"]["id"]
    mac(env, "scout", {"picks": 3})
    call(env, "tick")
    # The owner's session (no token): can read and stop, never decide or start.
    assert ep.handle({"op": "decide", "episode": eid, "gate": "topic", "pick": 1})[1] == 403
    assert ep.handle({"op": "start"})[1] == 403
    assert ep.handle({"op": "status", "episode": eid})[0]["episode"]["gate"] == "topic"
    assert ep.handle({"op": "list"})[0]["episodes"][0]["id"] == eid
    # Another bound device can't touch this episode; an unbound (old) token can't use the pilot at all.
    raw2 = dl.handle({"op": "token_create", "name": "Other"})[0]["token"]
    t2 = dl.verify_token(raw2)
    dl.handle({"op": "register", "device": "pc-other", "platform": "windows"}, token_auth=True, token=t2)
    t2 = dl.verify_token(raw2)
    assert ep.handle({"op": "decide", "episode": eid, "gate": "topic", "pick": 1}, token=t2)[1] == 403
    assert ep.handle({"op": "status", "episode": eid}, token=t2)[1] == 403
    assert ep.handle({"op": "list"}, token={"id": "tok-old", "device": None})[1] == 403
    assert ep.handle({"op": "stop", "episode": eid})[0]["episode"]["status"] == "stopped"
    assert call(env, "decide", episode=eid, gate="topic", pick=1)[1] == 409


def test_a_failed_job_blocks_and_retry_resends_it(env):
    eid = call(env, "start")[0]["episode"]["id"]
    mac(env, "scout", {"reason": "claude exited with code 1"}, state="failed")
    view = call(env, "status", episode=eid)[0]["episode"]
    assert view["status"] == "blocked" and view["gate"] == "retry" and "claude exited with code 1" in view["reason"]
    assert call(env, "decide", episode=eid, gate="retry")[1] == 200
    mac(env, "scout", {"picks": 2})
    assert call(env, "status", episode=eid)[0]["episode"]["gate"] == "topic"
    assert call(env, "decide", episode=eid, gate="stop")[0]["episode"]["status"] == "stopped"


def test_a_scout_with_no_picks_blocks(env):
    eid = call(env, "start")[0]["episode"]["id"]
    mac(env, "scout", {"picks": 0})
    assert call(env, "status", episode=eid)[0]["episode"]["status"] == "blocked"


def test_revisions_are_capped(env, monkeypatch):
    _, ep, _ = env
    monkeypatch.setattr(ep, "MAX_REVISIONS", 1)
    eid = call(env, "start")[0]["episode"]["id"]
    mac(env, "scout", {"picks": 1})
    call(env, "decide", episode=eid, gate="topic", pick=1)
    mac(env, "prep")
    call(env, "decide", episode=eid, gate="recorded")
    mac(env, "post")
    call(env, "tick")
    mac(env, "edit", {"version": 1})
    assert call(env, "decide", episode=eid, gate="cut", choice="notes")[1] == 200
    mac(env, "revise", {"version": 2})
    assert call(env, "decide", episode=eid, gate="cut", choice="notes")[1] == 409
    assert call(env, "decide", episode=eid, gate="cut", choice="approve")[1] == 200
    mac(env, "final", {"titles": 5, "qa": "fail"})
    view = call(env, "status", episode=eid)[0]["episode"]
    assert view["status"] == "blocked" and "QA failed" in view["reason"]


@pytest.mark.parametrize("raw,expected", [
    ('{"seconds": 12.5, "cost_usd": 0.1234567, "turns": 3, "qa": "pass", "upload": "public", "note": "x"}',
     {"seconds": 12.5, "cost_usd": 0.123457, "turns": 3, "qa": "pass"}),
    ('{"picks": 99, "cost_usd": -1, "version": true}', {}),
    ("not json", {}),
    ('["a list"]', {}),
])
def test_only_numbers_and_fixed_words_come_back_from_the_mac(env, raw, expected):
    _, ep, _ = env
    assert ep.clean_result(raw) == expected


def test_server_share_of_the_vps_bill(env, monkeypatch):
    _, ep, _ = env
    monkeypatch.setenv("ASSIMILIS_VPS_MONTHLY_USD", "30")
    eid = call(env, "start")[0]["episode"]["id"]
    stored = ep._load(eid)
    stored["created"] -= 2 * 86400
    ep._save(stored)
    rep = call(env, "report", episode=eid)[0]["report"]
    assert rep["server"]["vps_monthly_usd"] == 30 and rep["server"]["share_usd"] == 2.0


def test_wired_into_the_server_nginx_and_the_agent():
    routes = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/episode-pilot":' in routes and "episode_pilot.handle(body, token=token_info or None)" in routes
    assert "device_link.handle(body, token_auth=bool(token_info), token=token_info)" in routes
    assert "'/api/episode-pilot'" in (REPO / "api" / "auth.py").read_text(encoding="utf-8")
    nginx = (REPO / "deployment" / "nginx-site.conf").read_text(encoding="utf-8")
    text = nginx.split("location ~ ^/assimilis-link/api/(device-link|episode-pilot)$ {", 1)[1].split("    location ", 1)[0]
    assert 'proxy_set_header X-Assimilis-Owner "";' in text and 'proxy_set_header Cookie "";' in text
    assert '"^Bearer adlk_"' in text and "limit_except POST" in text
    skill = (REPO.parent / "controlplane" / "hermes_skills" / "dc-episode-pilot" / "SKILL.md").read_text(encoding="utf-8")
    assert "episode_pilot_cli.py" in skill and "never makes Darnell's decisions" in skill
