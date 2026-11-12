"""Object World run gate and journal: canvas-started runs need approval, every
run is journaled, and the journal never holds arguments, bodies or queries."""
import gzip
import io
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api import world_runs  # noqa: E402


@pytest.fixture(autouse=True)
def journal(tmp_path, monkeypatch):
    path = tmp_path / "world_runs.jsonl"
    monkeypatch.setattr(world_runs, "_journal_path", lambda: path)
    return path


class FakeHandler:
    def __init__(self, gzip_ok=False):
        self.wfile = io.BytesIO()
        self.status = None
        self.headers_sent = []
        self.headers = {"Accept-Encoding": "gzip"} if gzip_ok else {}

    def send_response(self, code, message=None):
        self.status = code

    def send_header(self, k, v):
        self.headers_sent.append((k, v))

    def end_headers(self):
        pass


def send(h, payload, status=200, gz=False):
    raw = json.dumps(payload).encode()
    h.send_response(status)
    if gz:
        raw = gzip.compress(raw)
        h.send_header("Content-Encoding", "gzip")
    h.end_headers()
    h.wfile.write(raw)


# --- gate -------------------------------------------------------------------

def test_click_runs_need_no_approval():
    assert world_runs.gate({"tool": "x"}) is None
    assert world_runs.gate({"world_cause": "manual"}) is None


@pytest.mark.parametrize("cause", ["trigger", "flow", "ai"])
def test_canvas_started_runs_need_approval(cause):
    refused = world_runs.gate({"world_cause": cause})
    assert refused["status"] == "needs_approval"
    assert world_runs.gate({"world_cause": cause, "world_approved": "yes"})["status"] == "needs_approval"
    assert world_runs.gate({"world_cause": cause, "world_approved": True}) is None


def test_unknown_cause_is_refused():
    assert world_runs.gate({"world_cause": "cron"})["status"] == "refused"


# --- journal ----------------------------------------------------------------

def test_journal_records_outcome_without_secrets(journal):
    body = {
        "url": "https://api.example.com/v1/items?token=SECRET123",
        "method": "post",
        "headers": {"Authorization": "Bearer SECRET456"},
        "body": '{"password": "SECRET789"}',
        "world_cause": "flow",
        "world_approved": True,
        "world_object_id": "node-abc",
        "world_object_title": "Fetch items",
    }
    h = FakeHandler()
    world_runs.journaled(h, "http", body, lambda t: send(t, {"status": 201, "data": "ok"}))
    assert h.status == 200 and json.loads(h.wfile.getvalue())["status"] == 201
    text = journal.read_text()
    assert "SECRET" not in text
    entry = world_runs.recent(1)[0]
    assert entry["target"] == "POST api.example.com/v1/items"
    assert entry["cause"] == "flow" and entry["approved"] is True
    assert entry["object_id"] == "node-abc" and entry["outcome"] == "ok"


def test_journal_reads_gzip_responses_and_errors():
    h = FakeHandler(gzip_ok=True)
    world_runs.journaled(h, "mcp", {"server": "github", "tool": "create_issue"},
                         lambda t: send(t, {"status": "error", "error": "boom"}, gz=True))
    entry = world_runs.recent(1)[0]
    assert entry["outcome"] == "error" and entry["error"] == "boom"
    assert entry["target"] == "github · create_issue"


def test_refusals_are_journaled_too():
    body = {"world_cause": "trigger", "tool": "x"}

    def gated(t):
        refusal = world_runs.gate(body)
        return send(t, refusal, status=409) if refusal else send(t, {"status": "success"})

    h = FakeHandler()
    world_runs.journaled(h, "mcp", body, gated)
    assert h.status == 409
    assert world_runs.recent(1)[0]["outcome"] == "needs_approval"


def test_tap_passes_attribute_writes_to_the_real_handler():
    h = FakeHandler()
    tap = world_runs.ResponseTap(h)
    tap._pending_set_cookies = []
    assert h._pending_set_cookies == []


def test_recent_is_newest_first_and_journal_rotates(monkeypatch, journal):
    monkeypatch.setattr(world_runs, "MAX_BYTES", 2000)
    monkeypatch.setattr(world_runs, "KEEP_LINES", 5)
    for i in range(40):
        world_runs.record({"n": i})
    runs = world_runs.recent(3)
    assert [r["n"] for r in runs] == [39, 38, 37]
    assert len(journal.read_text().splitlines()) <= 40
    assert journal.stat().st_size < 4000


def test_routes_gate_and_journal_the_three_run_endpoints():
    src = (REPO / "api" / "routes.py").read_text()
    block = src[src.index('if parsed.path in ("/api/asci/run", "/api/mcp/execute", "/api/http/proxy")'):]
    block = block[:block.index("return world_runs.journaled")]
    assert "world_runs.gate(body)" in block and "status=409" in block
    assert '"/api/world/runs"' in src


def test_run_history_route_does_not_shadow_module_imports():
    # A local "from urllib.parse import parse_qs" inside handle_get made
    # parse_qs a local name for the whole function and broke other routes.
    src = (REPO / "api" / "routes.py").read_text()
    block = src[src.index('if parsed.path == "/api/world/runs":'):]
    block = block[:block.index("return True")]
    assert "import parse_qs" not in block
