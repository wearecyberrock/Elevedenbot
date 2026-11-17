"""Promises (the helper's abilities in the Core): what the owner said they would do, found in their own words, kept on
the server, and due as a reminder once. Times are read on the owner's clock (the browser's timezone offset)."""
from datetime import datetime, timedelta, timezone

import pytest

from api import world_promises as P

# Monday 2026-11-16 10:00 in London (UTC+0 in November): getTimezoneOffset() is 0.
NOW = datetime(2026, 11, 16, 10, 0, tzinfo=timezone.utc).timestamp()


@pytest.fixture()
def store(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_PROMISES_DIR", str(tmp_path))
    return tmp_path


def call(op, now=NOW, **kw):
    out, status = P.handle({"op": op, **kw}, now=now)
    assert status == 200, out
    return out


def at(days=0, hour=0, minute=0, tz=timezone.utc):
    base = datetime(2026, 11, 16, tzinfo=tz) + timedelta(days=days)
    return round(base.replace(hour=hour, minute=minute).timestamp())


def found(text, tz=0):
    return [(p["text"], p["due"]) for p in P.find_promises(text, NOW, tz)]


def test_the_owner_s_own_words_become_promises_with_a_time():
    assert found("Remind me to call Sam at 5.") == [("Call Sam", at(0, 17))]
    assert found("Can you remind me tomorrow to send the invoice to Dana?") == [("Send the invoice to Dana", at(1, 9))]
    assert found("remind me in 20 minutes to check the oven") == [("Check the oven", round(NOW + 1200))]
    assert found("I'll email the contract to Priya tomorrow morning.") == [("Email the contract to Priya", at(1, 9))]
    assert found("I need to pay the VAT bill by Friday") == [("Pay the VAT bill", at(4, 9))]
    assert found("OK, I'm going to book the venue next week") == [("Book the venue", at(7, 9))]
    assert found("Don't let me forget to renew the domain tonight") == [("Renew the domain", at(0, 20))]
    assert found("Note to self: chase the printer quote") == [("Chase the printer quote", None)]
    assert found("I will call the bank in half an hour.") == [("Call the bank", round(NOW + 1800))]


def test_talk_that_is_not_a_promise_is_left_alone():
    assert found("I'll think about it.") == []
    assert found("Should I call Sam tomorrow?") == []
    assert found("What did I say I would do today?") == []
    assert found("I need to fix this bug, can you help?") == []
    assert found("The meeting is at 5.") == []


def test_several_promises_in_one_message_and_no_repeats():
    text = "I'll call Sam at 3pm. Also remind me to post the video on Thursday. I'll call Sam at 3pm."
    assert found(text) == [("Call Sam", at(0, 15)), ("Post the video", at(3, 9))]


def test_the_owner_s_clock_is_used():
    new_york = 300          # getTimezoneOffset() in New York in November: UTC-5 is +300
    tz = timezone(timedelta(hours=-5))
    # 10:00 UTC is 05:00 in New York, so "at 9" is 9 in the morning there, the same day.
    assert found("remind me to call Sam at 9am", new_york) == [("Call Sam", at(0, 9, tz=tz))]


def test_scan_keeps_them_and_lists_soonest_first(store):
    out = call("scan", text="I'll call Sam at 5. Note to self: buy stamps. Remind me in 10 minutes to stretch.", conv="c1", tz=0)
    assert [p["text"] for p in out["added"]] == ["Call Sam", "Buy stamps", "Stretch"]
    assert all(p["source"] == "said" and p["conv"] == "c1" for p in out["added"])
    listed = call("list")["promises"]
    assert [p["text"] for p in listed] == ["Stretch", "Call Sam", "Buy stamps"]       # no time comes last
    again = call("scan", text="I'll call Sam at 5.")
    assert again["added"] == [] and len(again["promises"]) == 3                        # said twice, kept once


def test_a_reminder_is_due_once_and_snooze_brings_it_back(store):
    call("scan", text="remind me in 10 minutes to stretch")
    assert call("due")["due"] == []
    later = NOW + 601
    due = call("due", now=later)["due"]
    assert [p["text"] for p in due] == ["Stretch"]
    assert call("due", now=later + 5)["due"] == []                                     # reminded once
    pid = due[0]["id"]
    call("snooze", id=pid, minutes=15, now=later)
    assert call("due", now=later + 14 * 60)["due"] == []
    assert [p["text"] for p in call("due", now=later + 15 * 60 + 1)["due"]] == ["Stretch"]


def test_done_undo_forget_and_add(store):
    p = call("add", text="Water the plants tomorrow", tz=0)["promise"]
    assert p["text"] == "Water the plants" and p["due"] == at(1, 9) and p["source"] == "added"
    call("done", id=p["id"])
    listed = call("list")["promises"]
    assert listed[0]["done"] is True
    call("undo", id=p["id"])
    assert call("list")["promises"][0]["done"] is False
    call("forget", id=p["id"])
    assert call("list")["promises"] == []
    out, status = P.handle({"op": "done", "id": "nope"}, now=NOW)
    assert status == 400 and "not here" in out["error"]
    out, status = P.handle({"op": "add", "text": " "}, now=NOW)
    assert status == 400


def test_done_promises_are_dropped_after_a_day(store):
    p = call("add", text="Send the deck")["promise"]
    call("done", id=p["id"])
    call("add", text="Another thing", now=NOW + 86400 + 5)
    assert [x["text"] for x in call("list", now=NOW + 86400 + 6)["promises"]] == ["Another thing"]
