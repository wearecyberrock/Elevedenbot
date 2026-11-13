"""MPU memory stores: ranking, kinds, expiry, caps, and refusing credentials."""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api import world_memory as wm  # noqa: E402


@pytest.fixture(autouse=True)
def root(tmp_path, monkeypatch):
    monkeypatch.setattr(wm, "_root", lambda: tmp_path)
    return tmp_path


def test_search_ranks_by_overlap_then_pin_then_recency():
    wm.add("mpu-a", "Customer Jane prefers delivery on Fridays", tags=["customer"])
    wm.add("mpu-a", "Store opens at 9am")
    pinned = wm.add("mpu-a", "Jane owes 2 invoices", pinned=True)
    hits = wm.search("mpu-a", "jane delivery")
    assert hits[0]["text"].startswith("Customer Jane")   # two words match
    assert hits[1]["id"] == pinned["id"]                  # one word, pinned
    assert all("Store opens" not in h["text"] for h in hits)


def test_kind_filter_and_stats():
    wm.add("mpu-b", "Weekly VLE check: open courses, read deadlines", kind="procedural")
    wm.add("mpu-b", "Ran the VLE check on Monday", kind="episodic")
    assert [e["kind"] for e in wm.search("mpu-b", "", kind="procedural")] == ["procedural"]
    st = wm.stats("mpu-b")
    assert st["count"] == 2 and st["by_kind"]["episodic"] == 1


@pytest.mark.parametrize("secret", [
    "the key is sk-or-v1-abcdefghijklmnopqrstuvwx",
    "token ghp_abcdefghijklmnopqrstuvwxyz0123",
    "password: hunter2!",
    "-----BEGIN RSA PRIVATE KEY-----",
])
def test_credentials_are_refused(secret):
    with pytest.raises(wm.MemoryError_):
        wm.add("mpu-c", secret)


def test_business_data_is_kept():
    e = wm.add("mpu-c", "Call Marcus on +1 876 555 0134 about the order")
    assert e["text"].endswith("about the order")


def test_store_ids_cannot_escape_the_folder():
    for bad in ("../etc", "a/b", "", "x" * 81, "..", "a b"):
        with pytest.raises(wm.MemoryError_):
            wm.add(bad, "hello")


def test_expired_entries_disappear(monkeypatch):
    e = wm.add("mpu-d", "temporary note", kind="working", ttl_seconds=10)
    assert wm.search("mpu-d", "temporary")
    real = wm.time.time
    monkeypatch.setattr(wm.time, "time", lambda: real() + 60)
    assert wm.search("mpu-d", "temporary") == []
    assert e["kind"] == "working"


def test_cap_drops_oldest_unpinned(monkeypatch):
    monkeypatch.setattr(wm, "MAX_ENTRIES", 3)
    keep = wm.add("mpu-e", "keep me", pinned=True)
    for i in range(5):
        wm.add("mpu-e", f"note {i}")
    ids = [e["id"] for e in wm.search("mpu-e", "", limit=10)]
    assert keep["id"] in ids and len(ids) == 3


def test_forget_and_pin_through_handle():
    payload, status = wm.handle({"op": "add", "store": "mpu-f", "text": "remember this"})
    assert status == 200
    eid = payload["entry"]["id"]
    assert wm.handle({"op": "pin", "store": "mpu-f", "id": eid})[0]["entry"]["pinned"] is True
    assert wm.handle({"op": "forget", "store": "mpu-f", "id": eid})[0]["forgotten"] is True
    assert wm.handle({"op": "nope", "store": "mpu-f"})[1] == 400
    assert wm.handle({"op": "add", "store": "mpu-f", "text": "api_key = abcd1234"})[1] == 400


def test_search_ignores_common_words_and_merges_word_forms():
    wm.add("mpu-g", "Deliveries run Monday to Friday")
    wm.add("mpu-g", "The fridge is cleaned on Thursdays")
    hits = [h["text"] for h in wm.search("mpu-g", "when can we deliver")]
    assert hits == ["Deliveries run Monday to Friday"]


def test_stores_are_listed_named_and_recalled_for_chats():
    wm.add("shop", "Jane prefers delivery on Fridays")
    wm.add("private-notes", "Jane delivery code word is mango")
    wm.add(wm.MAIN_STORE, "Delivery van is the blue one")
    wm.describe("shop", name="  Shop   memory ", recall=True)
    listed = {s["store"]: s for s in wm.list_stores()}
    assert set(listed) == {"shop", "private-notes", wm.MAIN_STORE}          # sidecar meta files are not stores
    assert listed["shop"]["name"] == "Shop memory" and listed["shop"]["recall"] is True
    assert listed[wm.MAIN_STORE]["recall"] is True                          # the main store is on by default
    assert listed["private-notes"]["recall"] is False
    wm.describe("empty-store", name="Not used yet")                          # named, nothing stored yet
    assert any(s["store"] == "empty-store" and s["count"] == 0 for s in wm.list_stores())
    hits = wm.recall("when does jane get her delivery")
    assert [h["store"] for h in hits][0] == "shop"                         # two words match
    assert all(h["store"] != "private-notes" for h in hits)                # not marked for chats
    assert any(h["store"] == wm.MAIN_STORE for h in hits)
    assert wm.recall("") == []
    # a store named in the request is searched too
    assert any(h["store"] == "private-notes" for h in wm.recall("jane delivery", stores=["private-notes"]))


def test_describe_and_recall_through_handle_fail_closed():
    assert wm.handle({"op": "describe", "store": "../x", "name": "a"})[1] == 400
    assert wm.handle({"op": "describe", "store": "s1", "name": "sk-or-v1-abcdefghijklmnopqrstuvwx"})[1] == 400
    payload, status = wm.handle({"op": "recall", "query": "anything", "stores": ["../etc", 5]})
    assert status == 200 and payload["entries"] == []
    assert wm.handle({"op": "list"})[0]["stores"] == []
