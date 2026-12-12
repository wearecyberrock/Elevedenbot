"""Stage 2.4 tests for Bot HQ (All Agents in One): world_bothq CRUD, optimistic locking, HTML base injection & source."""
from __future__ import annotations

import io
import urllib.parse
from pathlib import Path

import pytest

from api import agent_registry, routes, world_bothq


class _FakeHandler:
    def __init__(self, path: str, method: str = "GET") -> None:
        self.path = path
        self.command = method
        self.headers: dict[str, str] = {}
        self.wfile = io.BytesIO()
        self.status: int | None = None
        self.resp_headers: list[tuple[str, str]] = []

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status = code

    def send_header(self, k: str, v: str) -> None:
        self.resp_headers.append((k, v))

    def end_headers(self) -> None:
        pass


def test_world_bothq_crud_and_optimistic_lock(monkeypatch, tmp_path):
    monkeypatch.setattr(world_bothq, "_dir", lambda: tmp_path)

    # Empty get
    res, st = world_bothq.handle({"op": "get", "id": "tab"})
    assert st == 200
    assert res["team"] is None
    assert res["rev"] == 0

    # Put rev 1
    team1 = {"name": "Squad Alpha", "bots": [{"id": "lead", "name": "Lead"}]}
    res, st = world_bothq.handle({"op": "put", "id": "tab", "team": team1, "rev": 0})
    assert st == 200
    assert res["rev"] == 1

    # Read back
    res, st = world_bothq.handle({"op": "get", "id": "tab"})
    assert st == 200
    assert res["rev"] == 1
    assert res["team"]["name"] == "Squad Alpha"

    # Put rev 2
    team2 = {"name": "Squad Beta", "bots": [{"id": "lead", "name": "Lead"}, {"id": "coder", "name": "Coder"}]}
    res, st = world_bothq.handle({"op": "put", "id": "tab", "team": team2, "rev": 1})
    assert st == 200
    assert res["rev"] == 2

    # Stale rev 1 rejected with 409 and returns current team
    res, st = world_bothq.handle({"op": "put", "id": "tab", "team": team1, "rev": 1})
    assert st == 409
    assert res["error"] == "stale"
    assert res["rev"] == 2
    assert res["team"]["name"] == "Squad Beta"

    # Invalid instance id rejected with 400
    _, st = world_bothq.handle({"op": "get", "id": "../escape"})
    assert st == 400

    # Forget cleans up
    res, st = world_bothq.handle({"op": "forget", "id": "tab"})
    assert st == 200
    assert res["forgotten"] is True
    res, st = world_bothq.handle({"op": "get", "id": "tab"})
    assert res["team"] is None


def test_bothq_html_server_side_base_injection():
    h1 = _FakeHandler("/bothq")
    routes.handle_get(h1, urllib.parse.urlparse("/bothq"))
    assert h1.status == 200
    html1 = h1.wfile.getvalue().decode("utf-8")
    assert '<base href="static/">' in html1

    h2 = _FakeHandler("/bothq/")
    routes.handle_get(h2, urllib.parse.urlparse("/bothq/"))
    assert h2.status == 200
    html2 = h2.wfile.getvalue().decode("utf-8")
    assert '<base href="../static/">' in html2


def test_bothq_full_source_license_and_registry():
    repo_root = Path(__file__).resolve().parents[2]
    assert (repo_root / "server" / "static" / "third_party" / "ALL-AGENTS-IN-ONE-LICENSE").is_file()
    assert (repo_root / "server" / "static" / "vendor" / "all-agents-in-one" / "all-agents-in-one.js").is_file()
    assert (repo_root / "server" / "static" / "vendor" / "all-agents-in-one" / "bothq.css").is_file()
    assert (repo_root / "server" / "static" / "bothq.html").is_file()
    assert (repo_root / "server" / "static" / "bothq-app.js").is_file()

    spec = agent_registry.AGENT_BY_ID["bothq"]
    assert spec["engine"] is True
    assert spec["url"] == "../bothq"
    assert spec["multi_agent"] is True
    assert spec["delegatable"] is True
