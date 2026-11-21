"""Assimilis Memory (owner, 2026-11-21): "the vault and notes don't take us to the actual memory files... coordination
doesn't do anything. Rename it and make it actually have functions."

The server side (api/world_vault.py) works on the real vault the agent recalls from, and on Angel's real board."""
import json
import shutil
from pathlib import Path

import pytest

from api import world_vault as v

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
SHELL = (REPO / "static" / "assimilis-shell.js").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")


@pytest.fixture
def vault(tmp_path, monkeypatch):
    root = tmp_path / "assimilis-memory"
    (root / "system").mkdir(parents=True)
    (root / ".obsidian").mkdir()
    (root / ".obsidian" / "app.json").write_text("{}")
    (root / "Home.md").write_text("# Home\nSee [[Agents]] and [[system/Server|the server]].\n")
    (root / "system" / "Agents.md").write_text("# Agents\nThey use COMP2140 notes.\n")
    (root / "system" / "Server.md").write_text("# Server\n")
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(root))
    return root


def test_it_is_the_vault_the_agent_recalls_from(vault):
    info = v.info()
    assert info["path"] == str(vault) and info["source"] == "env" and info["notes"] == 3
    # notes_recall.py reads the same variable, so a note written here is one the agent can use.
    recall = (REPO.parent / "controlplane" / "notes_recall.py").read_text(encoding="utf-8")
    assert "os.environ.get('ASSIMILIS_NOTES_VAULT') or Path.home() / 'workspace' / 'assimilis-memory'" in recall
    assert 'Path.home() / "workspace" / VAULT_NAME' in (REPO / "api" / "world_vault.py").read_text(encoding="utf-8")


def test_tree_read_backlinks_search(vault):
    paths = [f["path"] for f in v.tree()["files"]]
    assert paths == ["Home.md", "system/Agents.md", "system/Server.md"]          # Obsidian's settings are not listed
    note = v.read("system/Agents")
    assert note["content"].startswith("# Agents") and note["backlinks"] == ["Home.md"]
    assert v.read("system/Server.md")["backlinks"] == ["Home.md"]              # [[system/Server|label]] counts
    hits = v.search("comp2140")["hits"]
    assert hits[0]["path"] == "system/Agents.md" and hits[0]["lines"][0]["line"] == 2


def test_write_create_rename_and_trash(vault):
    made = v.write("Inbox/Idea", "# Idea\n", create=True)
    assert made["path"] == "Inbox/Idea.md" and (vault / "Inbox" / "Idea.md").read_text() == "# Idea\n"
    with pytest.raises(FileExistsError):
        v.write("Inbox/Idea", "again", create=True)
    v.write("Inbox/Idea", "# Idea\nmore\n", base_mtime=made["mtime"])
    moved = v.rename("Inbox/Idea", "Ideas/Better idea")
    assert moved["path"] == "Ideas/Better idea.md" and not (vault / "Inbox" / "Idea.md").exists()
    assert v.delete("Ideas/Better idea") == {"trashed": "Ideas/Better idea.md"}
    assert list((vault / ".trash").iterdir())                                 # Obsidian's trash, not gone at once


def test_a_note_changed_elsewhere_is_not_overwritten(vault):
    old = v.read("Home")["mtime"]
    payload, status = v.handle({"op": "write", "path": "Home", "content": "mine", "base_mtime": old - 10})
    assert status == 409 and payload["current"]["content"].startswith("# Home")
    assert (vault / "Home.md").read_text().startswith("# Home")


@pytest.mark.parametrize("bad", ["../secret", "/etc/passwd", ".obsidian/app.json", "a/../../b", "x\\..\\y", ""])
def test_paths_stay_inside_the_vault(vault, bad):
    payload, status = v.handle({"op": "read", "path": bad})
    assert status == 400


def test_a_symlink_out_of_the_vault_is_refused(vault, tmp_path):
    outside = tmp_path / "outside.md"
    outside.write_text("secret")
    (vault / "link.md").symlink_to(outside)
    assert "link.md" not in [f["path"] for f in v.tree()["files"]]
    assert v.handle({"op": "read", "path": "link.md"})[1] == 400


def test_credentials_are_refused(vault):
    payload, status = v.handle({"op": "write", "path": "Keys", "content": "api_key = sk-live-abcdefghijklmnopqrstuv"})
    assert status == 400 and "secrets vault" in payload["error"]


def test_a_clients_workspace_never_gets_the_owners_notes(tmp_path, monkeypatch):
    monkeypatch.delenv("ASSIMILIS_NOTES_VAULT", raising=False)
    monkeypatch.setenv("HERMES_WEBUI_TRUSTED_AUTH_HEADER", "X-Assimilis-Client")
    monkeypatch.setattr(v, "_state_dir", lambda: tmp_path / "state")
    info = v.info()
    assert info["source"] == "workspace-own" and info["notes"] == 1 and not info["angel"] and not info["obsidian"]
    assert [f["path"] for f in v.tree()["files"]] == ["Welcome.md"]          # not the repo's school/ or system/
    assert v.handle({"op": "angel", "action": "view"})[1] == 400


def test_the_owners_first_vault_is_seeded_from_the_repo(tmp_path, monkeypatch):
    monkeypatch.delenv("ASSIMILIS_NOTES_VAULT", raising=False)
    monkeypatch.delenv("HERMES_WEBUI_TRUSTED_AUTH_HEADER", raising=False)
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    monkeypatch.setattr(v, "_state_dir", lambda: tmp_path / "state")
    info = v.info()
    assert info["source"] == "seeded" and info["name"] == "assimilis-memory" and info["notes"] > 30
    assert (tmp_path / "state" / "assimilis-memory" / ".obsidian").is_dir()   # Obsidian can open the same folder


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_coordination_is_angels_real_board(tmp_path, monkeypatch, vault):
    monkeypatch.setenv("ANGEL_BOARD", str(tmp_path / "board.json"))
    out, status = v.handle({"op": "angel", "action": "goal", "args": {"text": "Make memory searchable"}})
    assert status == 200 and out["result"]["title"] == "Goal: Make memory searchable"
    v.handle({"op": "angel", "action": "remember", "args": {"text": "Tests need Chrome"}})
    board = v.handle({"op": "angel", "action": "view"})[0]["board"]
    assert board["tasks"][0]["kind"] == "goal" and board["memory"][-1]["text"] == "Tests need Chrome"
    assert json.loads((tmp_path / "board.json").read_text())["tasks"][0]["id"] == "T-001"      # Angel's own file
    assert v.handle({"op": "angel", "action": "remove", "args": {"task": "T-001"}})[1] == 400   # owner-only actions stay in Angel


def test_routes_object_and_tab():
    assert 'if parsed.path == "/api/world/vault":' in ROUTES and 'if parsed.path == "/api/world/vault/file":' in ROUTES
    assert "case 'memory':      return buildMemoryBodyHtml(obj);" in JS
    for tab in ("['notes', 'Notes']", "['agent', 'Agent memory']", "['stores', 'Memory stores']", "['coord', 'Coordination']"):
        assert tab in JS
    assert "'obsidian://open?vault='" in JS                                        # the same note in Obsidian
    assert "await assimilisApi('/api/memory/write', { section: key" in JS          # MEMORY.md / USER.md / SOUL.md
    assert "{ id: 'memory',     label: 'Memory',       icon: 'memory', solo: 'memory' }" in SHELL
    assert "memory:     { type: 'memory' }," in JS
