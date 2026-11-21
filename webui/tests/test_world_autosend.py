"""Auto mode limits and log on the server (owner, 2026-11-21): webui/api/world_autosend.py.

Browser check (with the Wha Gwan hub faked): tests/browser_comms_auto_e2e.mjs.
"""
from datetime import datetime
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")

WED_NOON = datetime(2026, 11, 18, 12, 0).timestamp()      # a Wednesday
WED_NIGHT = datetime(2026, 11, 18, 23, 0).timestamp()
SUNDAY = datetime(2026, 11, 22, 12, 0).timestamp()


@pytest.fixture
def ws(tmp_path, monkeypatch):
    from api import config, world_autosend
    monkeypatch.setattr(config, "STATE_DIR", tmp_path)
    return world_autosend


def claim(ws, now=WED_NOON, **kw):
    body = {"op": "claim", "id": "inbox1", "conv": "c1", "to": "Ana", "address": "+1876", "by": "Brain", "text": "Hi",
            "new_contact": False, "chat_on": True}
    body.update(kw)
    return ws.handle(body, now=now)[0]


def test_a_send_is_claimed_logged_and_counted_once_done(ws):
    c = claim(ws)
    assert c["ok"] and c["claim"] and c["hand_back"] is True                 # handing back is the default
    st = ws.handle({"op": "status", "id": "inbox1"}, now=WED_NOON)[0]
    assert st["today"] == 1 and st["log"][0]["state"] == "claimed" and st["log"][0]["to"] == "Ana"
    assert ws.handle({"op": "done", "claim": c["claim"], "ok": True})[0] == {"ok": True}
    assert ws.handle({"op": "status", "id": "inbox1"}, now=WED_NOON)[0]["log"][0]["state"] == "sent"


def test_a_failed_send_does_not_count(ws):
    ws.handle({"op": "set_limits", "id": "inbox1", "limits": {"daily_max": 1}})
    c = claim(ws)
    ws.handle({"op": "done", "claim": c["claim"], "ok": False, "error": "hub down"})
    assert claim(ws)["ok"]                                                    # the failed one freed its slot


def test_stop_all_stops_every_inbox(ws):
    ws.handle({"op": "stop_all", "on": True})
    assert not claim(ws)["ok"] and "Stop all Auto" in claim(ws)["reason"]
    assert not claim(ws, id="inbox2")["ok"]
    ws.handle({"op": "stop_all", "on": False})
    assert claim(ws)["ok"]


def test_daily_limit_business_hours_new_contacts_and_blocked(ws):
    ws.handle({"op": "set_limits", "id": "inbox1", "limits": {"daily_max": 2}})
    assert claim(ws)["ok"] and claim(ws)["ok"]
    assert "Today's Auto limit for this inbox (2)" in claim(ws)["reason"]
    assert claim(ws, id="inbox2")["ok"]                                       # limits are per inbox
    ws.handle({"op": "set_limits", "id": "inbox3", "limits": {"hours": {"on": True, "start": "09:00", "end": "17:00", "days": [1, 2, 3, 4, 5]}}})
    assert claim(ws, id="inbox3", now=WED_NOON)["ok"]
    assert "Outside business hours" in claim(ws, id="inbox3", now=WED_NIGHT)["reason"]
    assert "Outside business hours" in claim(ws, id="inbox3", now=SUNDAY)["reason"]
    # A first message to a new contact: only if the owner turned Auto on for that chat, unless they allow it.
    assert "needs your OK" in claim(ws, id="inbox4", new_contact=True, chat_on=False)["reason"]
    assert claim(ws, id="inbox4", new_contact=True, chat_on=True)["ok"]
    ws.handle({"op": "set_limits", "id": "inbox4", "limits": {"new_contacts": "allow"}})
    assert claim(ws, id="inbox4", new_contact=True, chat_on=False)["ok"]
    ws.handle({"op": "set_limits", "id": "inbox5", "limits": {"blocked": ["+1876"]}})
    assert "do-not-contact" in claim(ws, id="inbox5")["reason"]


def test_limits_are_cleaned(ws):
    lim = ws.handle({"op": "set_limits", "id": "inbox1", "limits": {"daily_max": "9999", "hours": {"start": "25:00", "days": [0, 3, 9]},
                                                                     "new_contacts": "always", "tz": "Bad Zone!", "hand_back": False}})[0]["limits"]
    assert lim["daily_max"] == 1000 and lim["hours"]["start"] == "09:00" and lim["hours"]["days"] == [3]
    assert lim["new_contacts"] == "ask" and lim["tz"] == "" and lim["hand_back"] is False
    assert ws.handle({"op": "status", "id": "../x"})[1] == 400
    assert ws.handle({"op": "nope", "id": "inbox1"})[1] == 400


def test_the_inbox_asks_the_server_before_every_auto_send_and_hands_back():
    op = JS[JS.index("  async function commAgentOp(obj, mut, agent) {"):JS.index("  // Education: the Quiz object.")]
    assert op.index("op: 'claim'") < op.index("acctFetch('wahgwan/handoff-replies'")
    assert "return keep('The Auto limits could not be checked on the server, so this was saved as a draft.');" in op   # fail closed
    assert "if (!claim || !claim.ok) return keep(" in op
    assert "{ op: 'done', claim: claim.claim, ok: false, error:" in op
    assert "if (claim.hand_back !== false) {" in op and "commTakeOver(obj, commData(obj).chat || chat, false)" in op
    assert "AssimilisWorld.commAutoStopAll(" in JS and "AssimilisWorld.commAutoLimits(" in JS
