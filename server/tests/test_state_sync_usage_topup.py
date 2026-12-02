"""sync_session_usage mirrors the WebUI's absolute totals into Hermes's store without double counting.

Hermes's store only adds per-call usage deltas, and the agent queues its own usage every call. sync_session_usage
(opt-in: sync_to_insights) therefore tops the row up to the WebUI's totals: the same totals twice add nothing, and
usage the agent already recorded is not added again.
"""
import sqlite3

import pytest


def _row(home, sid):
    conn = sqlite3.connect(home / "state.db")
    conn.row_factory = sqlite3.Row
    try:
        return conn.execute("SELECT source, model, input_tokens, output_tokens, cache_read_tokens, api_call_count, "
                            "estimated_cost_usd, message_count FROM sessions WHERE id = ?", (sid,)).fetchone()
    finally:
        conn.close()


@pytest.fixture()
def store_home(tmp_path, monkeypatch):
    hermes_state = pytest.importorskip("hermes_state")
    from api import state_sync
    hermes_state.SessionDB(db_path=tmp_path / "state.db").close()
    monkeypatch.setattr(state_sync, "_get_state_db", lambda profile=None: state_sync.StateStore.open(tmp_path))
    return tmp_path


@pytest.mark.requires_agent_modules
def test_usage_is_topped_up_to_the_webui_totals_once(store_home):
    from api.state_sync import sync_session_usage

    kw = dict(model="m1", profile="default", cache_read_tokens=10, api_call_count=2, estimated_cost=0.01)
    sync_session_usage("s1", input_tokens=100, output_tokens=40, **kw)
    sync_session_usage("s1", input_tokens=100, output_tokens=40, **kw)        # the same totals again
    row = _row(store_home, "s1")
    assert (row["source"], row["model"]) == ("webui", "m1")
    assert (row["input_tokens"], row["output_tokens"], row["cache_read_tokens"], row["api_call_count"]) == (100, 40, 10, 2)
    assert row["estimated_cost_usd"] == pytest.approx(0.01)

    sync_session_usage("s1", input_tokens=150, output_tokens=60, model="m1", profile="default",
                       cache_read_tokens=10, api_call_count=3, estimated_cost=0.015)
    row = _row(store_home, "s1")
    assert (row["input_tokens"], row["output_tokens"], row["api_call_count"]) == (150, 60, 3)
    assert row["estimated_cost_usd"] == pytest.approx(0.015)


@pytest.mark.requires_agent_modules
def test_usage_the_agent_already_recorded_is_not_added_again(store_home):
    from api.state_sync import StateStore, sync_session_usage
    from persistence.conversation.usage import TokenCounts, UsageDelta

    agent = StateStore.open(store_home)   # the agent's own per-call accounting, through the same store
    try:
        agent.ensure_session("s2", source="webui", model="m1")
        agent._p.usage.queue_usage("s2", UsageDelta(tokens=TokenCounts(input_tokens=80, output_tokens=30),
                                                    api_call_count=1, source="webui"))
    finally:
        agent.close()

    sync_session_usage("s2", input_tokens=80, output_tokens=30, model="m1", profile="default", api_call_count=1)
    row = _row(store_home, "s2")
    assert (row["input_tokens"], row["output_tokens"], row["api_call_count"]) == (80, 30, 1)


@pytest.mark.requires_agent_modules
def test_message_count_stays_the_stores_own(store_home):
    from api.state_sync import sync_session_usage

    sync_session_usage("s3", input_tokens=1, output_tokens=1, model="m1", profile="default", message_count=99)
    assert _row(store_home, "s3")["message_count"] == 0
