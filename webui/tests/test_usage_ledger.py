"""Token usage tracking (owner, 2026-11-15): by day, month, model and source, with limits and warnings."""
import time
from datetime import datetime
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent


@pytest.fixture
def ul(tmp_path, monkeypatch):
    from api import config, usage_ledger
    monkeypatch.setattr(config, "STATE_DIR", tmp_path)
    return usage_ledger


def test_turns_add_up_by_day_month_model_and_source(ul):
    now = time.time()
    ul.record("claude-opus-5-5", "anthropic", 1000, 200, 50, 0.01, "chat", now)
    ul.record("claude-opus-5-5", "anthropic", 500, 100, 0, 0.005, "desktop", now)
    ul.record("gpt-4.1", "openai", 300, 30, 0, None, "agent", now)
    ul.record("x", "y", 0, 0)                                                     # nothing used: not recorded
    s = ul.summary(now)
    assert s["today"]["tokens"] == 2130 and s["today"]["calls"] == 3 and abs(s["today"]["cost"] - 0.015) < 1e-9
    assert s["month"]["tokens"] == 2130
    assert [m["model"] for m in s["models"]] == ["claude-opus-5-5", "gpt-4.1"]
    assert s["sources"]["desktop"]["tokens"] == 600 and s["last_model"] == "gpt-4.1"
    assert s["days"][-1]["day"] == datetime.fromtimestamp(now).strftime("%Y-%m-%d")
    assert s["level"] == "ok"


def test_limits_warn_at_80_and_over_at_100(ul):
    now = time.time()
    ul.record("m", "p", 800, 0, 0, None, "chat", now)
    ul.handle("POST", {"op": "limits", "daily_tokens": 1000, "monthly_usd": -5, "daily_usd": "abc"})
    s = ul.summary(now)
    assert s["limits"]["daily_tokens"] == 1000 and s["limits"]["monthly_usd"] == 0 and s["limits"]["daily_usd"] == 0
    assert s["level"] == "warn" and "80%" in s["notes"][0]
    ul.record("m", "p", 300, 0, 0, None, "chat", now)
    assert ul.summary(now)["level"] == "over"


def test_other_assimilis_copies_report_their_usage(ul):
    now = time.time()
    res, st = ul.handle("POST", {"op": "record", "items": [{"model": "local", "in": 10, "out": 5, "source": "desktop", "ts": now}, {"model": "z", "in": 1, "out": 1, "source": "evil"}]})
    assert st == 200
    s = ul.summary(now)
    assert s["sources"]["desktop"]["tokens"] == 17                              # an unknown source counts as desktop
    assert ul.handle("POST", {"op": "nope"})[1] == 400


def test_wired_into_turns_and_routes():
    assert "from api.usage_ledger import record as _usage_record" in (REPO / "api" / "streaming.py").read_text(encoding="utf-8")
    assert (REPO / "api" / "routes.py").read_text(encoding="utf-8").count('if parsed.path == "/api/usage":') == 2


def test_spend_is_tracked_per_agent_session_and_reported_agent(ul):
    """DAOP 6.5/8.7: each AI brain has its own chat session, so the World can show spend per agent."""
    now = time.time()
    ul.record("claude-opus-5-5", "anthropic", 1000, 100, 0, 0.02, "chat", now, session="sess_brain_a")
    ul.record("claude-sonnet-5-5", "anthropic", 400, 50, 0, 0.004, "chat", now, session="sess_brain_a")
    ul.record("gpt-4.1", "openai", 200, 20, 0, None, "chat", now - 40 * 86400, session="sess_old")   # last month: not counted
    ul.record("m", "p", 300, 30, 0, None, "chat", now, session="sess_brain_b")
    ul.record("m", "p", 70, 0, 0, None, "chat", now)                                                   # an older turn: no session
    ul.handle("POST", {"op": "record", "items": [{"model": "local", "in": 9, "out": 1, "source": "desktop", "agent": "Desk <b>helper</b>", "ts": now}]})
    agents = ul.summary(now)["agents"]
    by = {(a["kind"], a["id"]): a for a in agents}
    a = by[("session", "sess_brain_a")]
    assert a["tokens"] == 1550 and a["calls"] == 2 and abs(a["cost"] - 0.024) < 1e-9
    assert a["today_tokens"] == 1550 and a["model"] == "claude-sonnet-5-5" and a["source"] == "chat"
    assert [x["id"] for x in agents][:2] == ["sess_brain_a", "sess_brain_b"]            # most tokens first
    assert ("session", "sess_old") not in by
    assert by[("source", "chat")]["tokens"] == 70
    assert by[("agent", "Desk bhelper/b")]["source"] == "desktop"                        # markup and quotes are dropped


def test_turns_record_their_chat_session():
    for f in ("streaming.py", "antigravity_stream.py"):
        text = (REPO / "api" / f).read_text(encoding="utf-8")
        assert "session=getattr(s, " in text, f
