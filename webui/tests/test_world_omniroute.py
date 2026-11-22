"""The routing card (OmniRoute · assimilated), 2026-11-17.

OmniRoute's own gateway, routing engine, price table and Caveman compression (webui/api/omniroute, made from
components/omniroute, diegosouzapw/OmniRoute, MIT) are run for real here: its own tests against the build, and the card
against two small providers served on this machine, one that fails and one that answers, with the server's own model
as a stub. No request leaves this machine. The Node checks are skipped when Node isn't installed.
"""
import re
import json
import shutil
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
OMNI = ROOT / "api" / "omniroute"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed: OmniRoute's gateway runs in Node")
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))


class Provider:
    """An OpenAI-compatible provider on 127.0.0.1: it fails while `fail` is set, and notes what it was sent."""

    def __init__(self):
        self.fail = False
        self.seen = []
        me = self

        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                me.seen.append({"path": self.path, "auth": self.headers.get("Authorization"), "body": body})
                if me.fail:
                    out, status = {"error": {"message": "overloaded, key sk-abcdefghijklmnop leaked"}}, 503
                else:
                    out, status = {"id": "x", "object": "chat.completion", "model": body.get("model"),
                                   "choices": [{"index": 0, "message": {"role": "assistant", "content": "from the fake provider"},
                                                "finish_reason": "stop"}],
                                   "usage": {"prompt_tokens": 1_000_000, "completion_tokens": 500_000}}, 200
                data = json.dumps(out).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *a):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}/v1"

    def close(self):
        self.server.shutdown()


def stub_llm(system, user):
    return "from the server's own model"


@pytest.fixture
def card(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_OMNIROUTE_DIR", str(tmp_path))
    from api import omniroute, world_omniroute
    omniroute.WORKER.stop()          # a fresh worker: its breaker starts empty
    yield world_omniroute
    omniroute.WORKER.stop()


@pytest.fixture
def provider():
    p = Provider()
    yield p
    p.close()


def call(card, **body):
    out, status = card.handle(body, llm=stub_llm)
    assert status == 200, out
    return out


def refuse(card, **body):
    out, status = card.handle(body, llm=stub_llm)
    assert status == 400, out
    return out["error"]


@needs_node
def test_omniroutes_own_tests_pass(tmp_path):
    """OmniRoute's tests for the gateway (24), the routing engine (25), the adapters (2) and Caveman and its rules
    (124), against the build here."""
    gen = subprocess.run([NODE, str(ROOT / "scripts" / "gen_omniroute.mjs"), "--tests", str(tmp_path)],
                         capture_output=True, text=True, timeout=60)
    if gen.returncode and "stripTypeScriptTypes" in gen.stderr:
        pytest.skip("This Node can't erase TypeScript types (it needs 22.13 or later)")
    assert gen.returncode == 0, gen.stderr
    report = json.loads(gen.stdout)
    assert {"self-hosted-entry.test.mjs", "routing-strategies.test.mjs", "provider-adapters.test.mjs",
            "compression-caveman-engine.test.mjs", "compression-caveman-rules.test.mjs"} <= set(report["wrote"])
    done = subprocess.run([NODE, "--test", *sorted(str(p) for p in tmp_path.glob("*.mjs"))], capture_output=True,
                          text=True, timeout=300, cwd=str(OMNI / "engine"), env={"PATH": ""})
    assert done.returncode == 0, done.stdout[-3000:]
    assert re.search(r"^(?:ℹ|#) pass 175$", done.stdout, re.M) and re.search(r"^(?:ℹ|#) fail 0$", done.stdout, re.M)


@needs_node
def test_the_engine_is_what_the_original_gives():
    made = json.loads((OMNI / "GENERATED.json").read_text(encoding="utf-8"))
    major = subprocess.run([NODE, "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True).stdout.strip()
    if major != made["node"] or not (ROOT.parent / "components" / "omniroute" / "open-sse").is_dir():
        pytest.skip(f"Made with Node {made['node']} from components/omniroute; this is Node {major}")
    done = subprocess.run([NODE, str(ROOT / "scripts" / "gen_omniroute.mjs"), "--check"], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stdout
    source = json.loads((ROOT.parent / "components" / "omniroute" / "SOURCE.json").read_text(encoding="utf-8"))
    yaml_source = json.loads((ROOT.parent / "components" / "js-yaml" / "SOURCE.json").read_text(encoding="utf-8"))
    # The SOURCE.json records now say more than the licence's name ("MIT (original LICENSE ... preserved unchanged)").
    assert made["source"]["commit"] == source["commit"] and source["licence"].split(" (")[0] == "MIT"
    assert made["js_yaml"]["commit"] == yaml_source["commit"] and yaml_source["licence"].split(" (")[0] == "MIT"
    assert (OMNI / "engine" / "LICENSE").read_text() == (ROOT.parent / "components" / "omniroute" / "LICENSE").read_text()
    # What poses as another company's app was left out, as SOURCE.json says.
    files = " ".join(made["files"])
    for word in ("Turnstile", "Fingerprint", "TlsClient", "mitm", "WebSession", "chatgptWeb"):
        assert word.lower() not in files.lower()


@needs_node
def test_it_falls_back_and_rests_a_failing_provider(card, provider):
    provider.fail = True
    call(card, op="provider_add", id="flaky", kind="local", base_url=provider.base, model="m1")
    call(card, op="provider_move", id="flaky", dir="up")
    assert [p["id"] for p in call(card, op="state")["providers"]] == ["flaky", "assimilis"]
    trails = []
    for _ in range(3):
        out = call(card, op="send", message="hello")
        assert out["ok"] and out["reply"] == "from the server's own model" and out["entry"]["provider"] == "assimilis"
        trails.append([(a["provider"], a["status"]) for a in out["entry"]["attempts"]])
    assert trails[0] == trails[1] == [("flaky", 503), ("assimilis", 200)]
    assert trails[2] == [("assimilis", 200)]                       # two failures in a row: the breaker rests it
    assert "flaky excluded: cooldown" in out["entry"]["decision"]
    assert len(provider.seen) == 2 and provider.seen[0]["path"] == "/v1/chat/completions"
    assert provider.seen[0]["body"]["model"] == "m1" and provider.seen[0]["body"]["stream"] is False
    log = call(card, op="state")["log"]
    assert len(log) == 3 and log[0]["attempts"] == [{"provider": "assimilis", "status": 200, "ms": log[0]["attempts"][0]["ms"]}]


@needs_node
def test_a_pin_and_the_blacklist_and_whitelist(card, provider):
    call(card, op="provider_add", id="fake", kind="local", base_url=provider.base, model="m1")
    out = call(card, op="send", message="hi", pin="fake")
    assert out["entry"]["provider"] == "fake" and out["reply"] == "from the fake provider"
    call(card, op="strategy", blacklist=["fake"])
    out = call(card, op="send", message="hi")
    assert out["entry"]["provider"] == "assimilis" and "fake excluded: blacklist" in out["entry"]["decision"]
    out, status = card.handle({"op": "send", "message": "hi", "pin": "fake"}, llm=stub_llm)
    assert status == 200 and not out["ok"] and "not usable" in out["entry"]["error"]   # a pin isn't silently re-routed
    call(card, op="strategy", blacklist=[], whitelist=["fake"])
    out = call(card, op="send", message="hi")
    assert out["entry"]["provider"] == "fake" and "assimilis excluded" in out["entry"]["decision"]
    assert refuse(card, op="strategy", whitelist=["nobody"]) == "There's no provider called nobody"


@needs_node
def test_spend_is_counted_and_a_provider_over_its_cap_is_skipped(card, provider):
    call(card, op="provider_add", id="paid", kind="local", base_url=provider.base, model="gpt-4o", price_from="openai", cap="10")
    paid = next(p for p in call(card, op="state")["providers"] if p["id"] == "paid")
    assert (paid["cost_in"], paid["cost_out"]) == (2.5, 10.0)            # OmniRoute's table: gpt-4o
    call(card, op="provider_move", id="paid", dir="up")
    out = call(card, op="send", message="hi")
    assert out["entry"]["provider"] == "paid" and out["entry"]["cost"] == 2.5 + 5.0   # 1M in, 0.5M out
    out = call(card, op="send", message="hi")
    assert out["entry"]["provider"] == "paid" and out["state"]["spent"] == 15.0
    out = call(card, op="send", message="hi")                            # over its $10 cap: on the blacklist
    assert out["entry"]["provider"] == "assimilis" and "paid excluded: blacklist" in out["entry"]["decision"]
    call(card, op="settings", monthly_cap="15")
    assert "reached the cap" in refuse(card, op="send", message="hi")
    assert len(provider.seen) == 2


@needs_node
def test_a_key_comes_from_the_server_and_is_never_kept(card, provider, monkeypatch, tmp_path):
    monkeypatch.setenv("FAKE_PROVIDER_API_KEY", "fake-key-for-tests-only")
    call(card, op="provider_add", id="keyed", kind="local", base_url=provider.base, model="m1", key_env="fake_provider_api_key")
    st = call(card, op="state")
    keyed = next(p for p in st["providers"] if p["id"] == "keyed")
    assert keyed["key_env"] == "FAKE_PROVIDER_API_KEY" and keyed["key_set"] is True
    call(card, op="send", message="hi", pin="keyed")
    assert provider.seen[-1]["auth"] == "Bearer fake-key-for-tests-only"
    stored = (tmp_path / "assimilis-omniroute.json").read_text()
    assert "fake-key-for-tests-only" not in stored and "fake-key-for-tests-only" not in json.dumps(st)
    for name in ("HERMES_WEBUI_PASSWORD", "ASSIMILIS_DEVICE_TOKEN", "SESSION_SECRET", "lower case!"):
        refuse(card, op="provider_add", id="bad", kind="local", base_url=provider.base, model="m", key_env=name)
    provider.fail = True
    out = call(card, op="send", message="hi", pin="keyed")
    assert "sk-abcdefghijklmnop" not in json.dumps(out)                 # a provider's error is cleaned before it's shown


def test_addresses_are_checked(card):
    assert "https" in refuse(card, op="provider_add", id="a", kind="openai", base_url="http://api.example.com/v1", model="m")
    assert "private" in refuse(card, op="provider_add", id="a", kind="openai", base_url="https://10.0.0.5/v1", model="m")
    assert "local" in refuse(card, op="provider_add", id="a", kind="openai", base_url="https://localhost/v1", model="m")
    assert "key" in refuse(card, op="provider_add", id="a", kind="openai", base_url="https://u:p@api.example.com/v1", model="m")
    assert refuse(card, op="provider_add", id="a", kind="local", base_url="http://assimilis.model/v1", model="m")
    assert refuse(card, op="provider_add", id="Bad Name", kind="local", base_url="http://127.0.0.1:11434/v1", model="m")
    assert refuse(card, op="provider_delete", id="assimilis")
    out = call(card, op="provider_add", id="ollama", kind="local", base_url="http://127.0.0.1:11434/v1/", model="llama3")
    assert next(p for p in out["providers"] if p["id"] == "ollama")["base_url"] == "http://127.0.0.1:11434/v1"
    out = call(card, op="provider_add", id="router", kind="openai", base_url="https://openrouter.example.com/api/v1", model="m")
    assert [p["id"] for p in out["providers"]] == ["assimilis", "ollama", "router"]
    call(card, op="provider_delete", id="router")
    assert "router" not in [p["id"] for p in call(card, op="state")["providers"]]


@needs_node
def test_caveman_shortens_a_prompt_and_can_run_before_sending(card, provider):
    text = ("Hello there! I would like you to please make sure that you explain to me, in a very detailed way, how the "
            "HTTP caching headers actually work in practice, because I think that I don't really understand it. "
            "Keep `Cache-Control: max-age=60` and https://example.com/docs as they are.")
    out = call(card, op="compress", text=text)
    assert out["compressed"] and out["stats"]["savingsPercent"] > 10 and "polite_framing" in out["stats"]["rulesApplied"]
    assert "`Cache-Control: max-age=60`" in out["text"] and "https://example.com/docs" in out["text"]
    call(card, op="provider_add", id="fake", kind="local", base_url=provider.base, model="m1")
    call(card, op="settings", compress=True, intensity="full")
    out = call(card, op="send", message=text, pin="fake")
    sent = provider.seen[-1]["body"]["messages"][-1]["content"]
    assert len(sent) < len(text) and out["entry"]["compression"] > 0
    assert refuse(card, op="settings", intensity="extreme")


@needs_node
def test_the_price_table_is_omniroutes():
    from api import omniroute
    table = omniroute.prices()
    assert len(table) >= 30 and sum(len(v) for v in table.values()) > 900
    assert table["openai"]["gpt-4o"]["input"] == 2.5


def test_the_route_the_catalog_and_the_card():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/omniroute":' in routes and "world_omniroute.handle(body, llm=_llm_update_summary)" in routes
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "omniroute")
    assert spec["native"] == "omniroute" and spec["licence"] == "MIT"
    assert "PLUG_NATIVE.omniroute = {" in JS and "or(objId, act, a, b, c) { return orAct(objId, act, a, b, c); }," in JS
    assert "/* Routing (OmniRoute · assimilated) */" in CSS
    # The card never asks for a key, only for the name of the server setting that holds one.
    card = JS[JS.index("// Routing (OmniRoute · assimilated)"):JS.index("PLUG_NATIVE.omniroute = {")]
    assert 'type="password"' not in card and "apiKey" not in card and "key_env" in card
