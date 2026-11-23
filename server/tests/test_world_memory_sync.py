"""Memory sync, first slice (DAOP 6.2 and Phase 7): the rule for two copies of a memory store, and the API they need.

Two stand-in copies (a laptop and a server: two folders) add, edit, pin and forget apart, then exchange what
changed and merge, through the real `world_memory.handle`. Every test ends with both copies holding the same
memories. The transport between two real copies isn't built (docs/SYNC.md).
"""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api import role_scopes, world_memory as wm  # noqa: E402

STORE = "mpu-sync"


class Clock:
    def __init__(self):
        self.now = 1_800_000_000.0

    def time(self):
        self.now += 1
        return self.now


class Copy:
    """One copy of the store: its own folder, and the time it last heard from the other copy."""

    def __init__(self, root, monkeypatch):
        self.root, self.mp, self.heard = root, monkeypatch, 0

    def op(self, **body):
        self.mp.setattr(wm, "_root", lambda: self.root)
        out, status = wm.handle(dict(body, store=STORE))
        assert status == 200, out
        return out

    def add(self, text, **kw):
        return self.op(op="add", text=text, **kw)["entry"]["id"]

    def texts(self):
        return sorted(e["text"] for e in self.op(op="search", query="", limit=200)["entries"])

    def view(self):
        return sorted((e["id"], e["text"], e["kind"], tuple(e["tags"]), e["pinned"])
                      for e in self.op(op="search", query="", limit=200)["entries"])

    def pull(self, other):
        """Take what the other copy changed since this one last heard from it."""
        ch = other.op(op="changes", since=self.heard)
        merged = self.op(op="merge", entries=ch["entries"], forgotten=ch["forgotten"])["merged"]
        self.heard = ch["now"]
        return merged


@pytest.fixture
def copies(tmp_path, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(wm.time, "time", clock.time)
    a, b = Copy(tmp_path / "laptop", monkeypatch), Copy(tmp_path / "server", monkeypatch)
    a.first = a.add("The shop opens at nine")
    b.pull(a)
    assert a.view() == b.view()
    return a, b


def settle(a, b):
    for x, y in ((a, b), (b, a), (a, b), (b, a)):
        x.pull(y)
    assert a.view() == b.view()


def test_memories_added_on_each_copy_reach_the_other(copies):
    a, b = copies
    a.add("Jane prefers delivery on Fridays")
    b.add("The supplier's invoice is due on the 12th", kind="episodic", tags=["supplier"])
    settle(a, b)
    assert len(a.texts()) == 3


def test_an_edit_on_one_copy_replaces_the_text_on_the_other_without_a_second_memory(copies):
    a, b = copies
    a.op(op="edit", id=a.first, text="The shop opens at ten")
    a.op(op="edit", id=a.first, text="The shop opens at ten on weekdays", tags=["hours"])   # edited twice before a sync
    settle(a, b)
    assert b.texts() == ["The shop opens at ten on weekdays"]
    assert b.view()[0][3] == ("hours",)


def test_two_copies_editing_one_memory_keep_the_later_text_and_the_other_as_a_second_memory(copies):
    a, b = copies
    a.op(op="edit", id=a.first, text="The shop opens at ten")          # earlier
    b.op(op="edit", id=a.first, text="The shop opens at eight")        # later
    merged = a.pull(b)
    assert merged["kept_both"] == 1
    settle(a, b)
    by_id = {v[0]: v[1] for v in a.view()}
    assert by_id[a.first] == "The shop opens at eight"                 # the later edit stays in place
    assert sorted(by_id.values()) == ["The shop opens at eight", "The shop opens at ten"]   # nothing lost, once
    second = next(e for e in a.op(op="search", query="ten")["entries"])
    assert second["source"].endswith("(other version)") and second["id"] != a.first


def test_forgetting_beats_an_edit_even_a_later_one_and_stays_forgotten(copies):
    a, b = copies
    b.op(op="forget", id=a.first)
    a.op(op="edit", id=a.first, text="The shop opens at ten")          # edited after the forget, on the other copy
    settle(a, b)
    assert a.texts() == [] and b.texts() == []
    assert a.op(op="merge", entries=[{"id": a.first, "text": "Back again", "created": 1, "updated": 9e12}])["merged"] == {
        "added": 0, "updated": 0, "forgotten": 0, "kept_both": 0, "refused": 0}            # it never comes back
    assert a.texts() == []


def test_a_forget_reaches_a_copy_that_was_away(copies):
    a, b = copies
    keep = a.add("Order more paper")
    settle(a, b)
    a.op(op="forget", id=keep)
    for _ in range(5):
        b.add("A note made while away")                                 # b carries on without hearing from a
    settle(a, b)
    assert "Order more paper" not in b.texts() and len(b.texts()) == 6


def test_a_copy_in_the_middle_passes_changes_on_however_old_they_are(copies, tmp_path):
    laptop, server = copies
    phone = Copy(tmp_path / "phone", laptop.mp)
    phone.pull(server)
    made = laptop.add("Made on the laptop while it was offline")         # an old change by the time it travels
    laptop.op(op="forget", id=laptop.first)
    for _ in range(3):
        server.add("Made on the server meanwhile")
    phone.pull(server)                                                   # the phone is now ahead of the laptop's changes
    server.pull(laptop)                                                  # ... and only then does the server hear them
    phone.pull(server)
    assert "Made on the laptop while it was offline" in phone.texts()
    assert "The shop opens at nine" not in phone.texts()                 # the relayed forget arrived too
    laptop.pull(server)
    assert laptop.view() == server.view() == phone.view()
    assert made in {v[0] for v in phone.view()}


def test_a_pin_is_a_change_and_the_later_one_wins(copies):
    a, b = copies
    a.op(op="pin", id=a.first, pinned=True)
    settle(a, b)
    assert b.view()[0][4] is True
    b.op(op="pin", id=a.first, pinned=False)
    settle(a, b)
    assert a.view()[0][4] is False


def test_changes_lists_only_what_changed_since(copies):
    a, b = copies
    mark = a.op(op="changes")["now"]
    assert a.op(op="changes", since=mark) | {"now": 0} == {"entries": [], "forgotten": {}, "now": 0}
    new = a.add("Jane prefers delivery on Fridays")
    a.op(op="forget", id=a.first)
    ch = a.op(op="changes", since=mark)
    assert [e["id"] for e in ch["entries"]] == [new] and list(ch["forgotten"]) == [a.first]


def test_merging_the_same_changes_twice_changes_nothing(copies):
    a, b = copies
    a.add("Jane prefers delivery on Fridays")
    ch = a.op(op="changes")
    b.op(op="merge", **{k: ch[k] for k in ("entries", "forgotten")})
    before = b.view()
    again = b.op(op="merge", **{k: ch[k] for k in ("entries", "forgotten")})["merged"]
    assert again == {"added": 0, "updated": 0, "forgotten": 0, "kept_both": 0, "refused": 0} and b.view() == before


def test_a_merge_refuses_what_a_new_memory_would_be_refused_for(copies):
    a, _ = copies
    out = a.op(op="merge", entries=[
        {"id": "mem-0123456789ab", "text": "password: hunter2!"},                 # a credential
        {"id": "../../etc/passwd", "text": "A bad id"},
        {"id": "mem-0123456789ac", "text": ""},
        {"id": "mem-0123456789ad", "text": "x" * (wm.MAX_TEXT + 1)},
        "not an entry",
        {"id": "mem-0123456789ae", "text": "A fine memory", "kind": "nonsense", "tags": "oops"}])["merged"]
    assert (out["refused"], out["added"]) == (5, 1)
    assert a.texts() == ["A fine memory", "The shop opens at nine"]
    kept = a.op(op="search", query="fine")["entries"][0]
    assert (kept["kind"], kept["tags"]) == ("project", [])
    for bad in ({"entries": "x"}, {"forgotten": []}, {"entries": [{}] * (wm.MAX_ENTRIES + 1)}):
        a.mp.setattr(wm, "_root", lambda: a.root)
        assert wm.handle(dict(bad, op="merge", store=STORE))[1] == 400


def test_an_edit_keeps_the_credentials_check_and_reports_a_missing_memory(copies):
    a, _ = copies
    a.mp.setattr(wm, "_root", lambda: a.root)
    assert wm.handle({"op": "edit", "store": STORE, "id": a.first, "text": "token ghp_abcdefghijklmnopqrstuvwxyz0123"})[1] == 400
    assert wm.handle({"op": "edit", "store": STORE, "id": "mem-000000000000", "text": "x"})[1] == 404
    assert a.texts() == ["The shop opens at nine"]


def test_a_store_saved_before_sync_still_loads_and_syncs(copies, tmp_path):
    a, b = copies
    old = tmp_path / "old"
    old.mkdir()
    (old / f"{STORE}.json").write_text(
        '{"entries": [{"id": "mem-aaaaaaaaaaaa", "text": "An old memory", "kind": "project", "tags": [], '
        '"source": "", "created": 1700000000.0, "expires": null, "pinned": false}]}', encoding="utf-8")
    c = Copy(old, a.mp)
    assert c.texts() == ["An old memory"]
    assert [e["id"] for e in c.op(op="changes")["entries"]] == ["mem-aaaaaaaaaaaa"]      # its created time stands in
    settle(a, c)
    assert "An old memory" in a.texts()


def test_a_roles_memory_scope_covers_the_sync_calls_too(copies):
    a, _ = copies
    a.mp.setattr(wm, "_root", lambda: a.root)
    a.mp.setattr(role_scopes, "policy", lambda *args, **kw: {"tier": "staff", "closed": False,
                 "scopes": {"memory": ["mpu-other"], "files": [], "connections": []}})
    for body in ({"op": "changes"}, {"op": "merge", "entries": []}, {"op": "edit", "id": a.first, "text": "x"}):
        out, status = wm.handle(dict(body, store=STORE))
        assert status == 403, body
