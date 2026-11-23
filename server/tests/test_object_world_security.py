"""Security fixes for Assimilis Object World (Notes canvas).

Covers: the native code runner sandbox and its fail-closed refusal, the HTTP
proxy's private-address block, the removed CSRF exemptions, the status nodes
that used to report checks never run, the PPU's made-up success on errors, the
approval gate for AI-requested native runs, and one Notes asset version.
"""
import ipaddress
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from api import asci_sandbox, outbound_guard  # noqa: E402

ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
NOTES_JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
NOTES_HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
SERVICE_WORKER = (REPO / "static" / "service_worker.js").read_text(encoding="utf-8")
SW = (REPO / "static" / "sw.js").read_text(encoding="utf-8")


def _function_source(src: str, name: str) -> str:
    start = src.index(f"def {name}(")
    nxt = src.find("\ndef ", start + 10)
    return src[start:nxt if nxt != -1 else len(src)]


# --- native code runner -----------------------------------------------------

def test_native_runs_refused_when_not_switched_on(monkeypatch):
    monkeypatch.delenv(asci_sandbox.NATIVE_FLAG, raising=False)
    reason = asci_sandbox.refusal()
    assert reason
    assert asci_sandbox.NATIVE_FLAG in reason


def test_sandbox_run_refuses_before_starting_anything(monkeypatch):
    monkeypatch.delenv(asci_sandbox.NATIVE_FLAG, raising=False)
    with pytest.raises(PermissionError):
        asci_sandbox.run(["/bin/true"])


def test_native_refused_when_sandbox_unavailable(monkeypatch):
    monkeypatch.setenv(asci_sandbox.NATIVE_FLAG, "1")
    monkeypatch.setattr(asci_sandbox, "sandbox_problem", lambda: "no isolation tools")
    reason = asci_sandbox.refusal()
    assert "sandbox is not available" in reason and "no isolation tools" in reason


def test_handler_checks_refusal_first_and_never_runs_unsandboxed():
    handler = _function_source(ROUTES, "_handle_asci_run")
    assert "subprocess.run(" not in handler
    assert "TemporaryDirectory" not in handler
    assert handler.index("asci_sandbox.refusal()") < handler.index("asci_sandbox.run(")
    assert '"status": "disabled"' in handler


def _sandbox_usable() -> bool:
    if os.geteuid() != 0:
        return False
    if not all(shutil.which(t) for t in ("unshare", "setpriv", "prlimit", "python3")):
        return False
    try:
        return asci_sandbox._probe() == ""
    except Exception:
        return False


needs_sandbox = pytest.mark.skipif(not _sandbox_usable(), reason="sandbox tools or root not available here")


@needs_sandbox
def test_sandboxed_run_works_as_unprivileged_user_without_network(monkeypatch):
    monkeypatch.setenv(asci_sandbox.NATIVE_FLAG, "1")
    script = (
        "import os, socket\n"
        "print('uid', os.getuid())\n"
        "s = socket.socket(); s.settimeout(2)\n"
        "try:\n"
        "    s.connect(('1.1.1.1', 80)); print('net open')\n"
        "except OSError:\n"
        "    print('net blocked')\n"
        "try:\n"
        "    open('/root/.profile').read(); print('root readable')\n"
        "except OSError:\n"
        "    print('root blocked')\n"
    )
    with asci_sandbox.workdir("asci_test_") as d:
        src = os.path.join(d, "main.py")
        with open(src, "w", encoding="utf-8") as f:
            f.write(script)
        result = asci_sandbox.run(["python3", "-u", src], timeout=20)
    assert result.returncode == 0, result.stderr
    assert "uid 0" not in result.stdout
    assert "net blocked" in result.stdout
    assert "root blocked" in result.stdout


@needs_sandbox
def test_sandboxed_run_timeout_kills_the_whole_process_group(monkeypatch, tmp_path):
    monkeypatch.setenv(asci_sandbox.NATIVE_FLAG, "1")
    with asci_sandbox.workdir("asci_test_") as d:
        src = os.path.join(d, "spin.sh")
        with open(src, "w", encoding="utf-8") as f:
            f.write("sleep 300 &\nsleep 300\n")
        with pytest.raises(subprocess.TimeoutExpired):
            asci_sandbox.run(["bash", src], timeout=1.5)
    left = subprocess.run(["pgrep", "-f", "sleep 300"], capture_output=True, text=True)
    assert left.stdout.strip() == ""


# --- HTTP proxy --------------------------------------------------------------

def _resolver(mapping):
    return lambda host, port: mapping[host]


@pytest.mark.parametrize("addr", [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254",
    "0.0.0.0", "::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1",
])
def test_proxy_refuses_private_and_local_addresses(monkeypatch, addr):
    monkeypatch.delenv(outbound_guard.ALLOW_PRIVATE_FLAG, raising=False)
    reason = outbound_guard.check_url("http://inside.example/", resolver=_resolver({"inside.example": [addr]}))
    assert reason and "private or local" in reason


def test_proxy_refuses_when_any_resolved_address_is_private(monkeypatch):
    monkeypatch.delenv(outbound_guard.ALLOW_PRIVATE_FLAG, raising=False)
    reason = outbound_guard.check_url(
        "https://mixed.example/", resolver=_resolver({"mixed.example": ["93.184.216.34", "127.0.0.1"]}))
    assert reason


def test_proxy_allows_public_addresses(monkeypatch):
    monkeypatch.delenv(outbound_guard.ALLOW_PRIVATE_FLAG, raising=False)
    assert outbound_guard.check_url(
        "https://public.example/x", resolver=_resolver({"public.example": ["93.184.216.34"]})) == ""


@pytest.mark.parametrize("url", ["ftp://example.com/", "file:///etc/passwd", "http://user:pw@example.com/", "http:///nohost"])
def test_proxy_refuses_bad_urls(url):
    assert outbound_guard.check_url(url, resolver=_resolver({"example.com": ["93.184.216.34"]}))


def test_operator_can_allow_private_hosts(monkeypatch):
    monkeypatch.setenv(outbound_guard.ALLOW_PRIVATE_FLAG, "1")
    assert outbound_guard.check_url("http://localhost:8080/", resolver=_resolver({"localhost": ["127.0.0.1"]})) == ""


def test_proxy_handler_uses_the_guard_and_never_follows_redirects():
    handler = _function_source(ROUTES, "_handle_http_proxy")
    assert "outbound_guard.check_url(url)" in handler
    assert "outbound_guard.opener().open(" in handler
    assert "urllib.request.urlopen(" not in handler


def test_code_tool_and_proxy_routes_require_csrf():
    exempt = _function_source(ROUTES, "_csrf_exempt_path")
    for path in ("/api/asci/run", "/api/mcp/execute", "/api/http/proxy"):
        assert f'"{path}"' not in exempt


# --- Notes canvas honesty and approvals -------------------------------------

@pytest.mark.parametrize("claim", [
    "PASS — Boundaries Verified",
    "PASS — All 4 Boundaries Isolated",
    "100% PASSED",
    "PASS — Zero Cross-Tenant Bleed",
    "[Neural Output]: Synthesized",
    "cpu: '12%'",
    "Memory: 2.0GB / 8.0GB",
])
def test_notes_no_longer_reports_results_it_never_measured(claim):
    assert claim not in NOTES_JS


def test_process_bus_reads_live_health():
    assert "assimilisApi('/api/system/health')" in NOTES_JS


def test_ppu_reports_model_failures_as_errors():
    assert "[PPU_ERROR]: The model call failed" in NOTES_JS


def test_ai_requested_native_run_waits_for_a_person():
    block = NOTES_JS[NOTES_JS.index("case 'edit_asci': {"):]
    block = block[:block.index("break;")]
    assert "obj.engineMode === 'native'" in block
    assert "obj.pendingAiRun = true" in block
    assert block.index("obj.pendingAiRun = true") < block.index("runObject(obj.id, { cause: 'ai' })")
    # The AI never starts the runner directly; the flow engine asks the person first.
    assert "runAsciCompiler(obj.id)" not in block
    assert "asciObj.pendingAiRun = false" in NOTES_JS


def test_canvas_started_runs_ask_and_tell_the_server():
    engine = NOTES_JS[NOTES_JS.index("async function runObject(objId, ctx)"):]
    engine = engine[:engine.index("async function openRunHistory")]
    assert "let approved = cause === 'manual';" in engine
    assert "requestApproval(obj, flow, runner)" in engine
    assert "flow.visited.has(objId)" in engine and "FLOW_MAX_STEPS" in engine
    fields = NOTES_JS[NOTES_JS.index("function worldRunFields(obj, ctx)"):]
    fields = fields[:fields.index("\n  }\n")]
    assert "world_cause" in fields and "world_approved" in fields
    for call in ("'/api/mcp/execute', Object.assign(", "'/api/http/proxy', Object.assign(", "'/api/asci/run', Object.assign("):
        assert call in NOTES_JS
    assert NOTES_JS.count("worldRunFields(") >= 4


def test_refused_native_run_is_shown_not_simulated():
    assert "nativeRes.status === 'disabled'" in NOTES_JS
    assert "REFUSED BY SERVER" in NOTES_JS


def test_notes_asset_version_is_the_same_everywhere():
    versions = set()
    for text in (NOTES_HTML, SERVICE_WORKER, SW):
        versions.update(re.findall(r"assimilis-notes\.(?:js|css)\?v=([0-9A-Za-z.\-]+)", text))
    assert len(versions) == 1, versions
