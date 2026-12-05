"""The Assimilis Link: linked devices borrow this install's models over an OpenAI-compatible API (api/assimilis_link.py)."""
import io
import json
from unittest.mock import patch

import pytest

from api import assimilis_link as link
from api import config as cfgmod
from api import desktop_gateway

TOKEN = "hes_" + "a" * 43


class _FakeHandler:
    def __init__(self, headers=None, body=b""):
        self.headers = dict(headers or {})
        if body:
            self.headers.setdefault("Content-Length", str(len(body)))
        self.client_address = ("127.0.0.1", 12345)
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status = None
        self.resp_headers = []

    def send_response(self, status):
        self.status = status

    def send_header(self, k, v):
        self.resp_headers.append((k, v))

    def end_headers(self):
        pass

    def json(self):
        return json.loads(self.wfile.getvalue().decode())


def _accounts(status=200):
    calls = []

    def fake(handler, method, sub, body=None):
        calls.append((dict(handler.headers), method, sub))
        return status, [], b'{"subject":{}}' if status == 200 else b'{"error":"authentication_required"}'
    fake.calls = calls
    return fake


def _call(method, path, *, headers=None, body=None, accounts=None, pol=None, run=None):
    raw = json.dumps(body).encode() if isinstance(body, (dict, list)) else (body or b"")
    h = _FakeHandler(headers=headers, body=raw)
    accounts = accounts or _accounts()
    pol = pol or {"lend": True, "models": ["ollama/llama3"]}
    with patch.object(desktop_gateway, "_accounts_request", accounts), \
         patch.object(link, "policy", return_value=pol), \
         patch.object(link, "run_turn", run or (lambda model, system, history, last: ("Hello from the VPS", model or "gpt-x"))):
        assert desktop_gateway.forward(h, method, path) is True
    return h


AUTH = {"Authorization": "Bearer " + TOKEN, "Host": "elevedenbot.tech"}


def test_a_cookie_alone_never_borrows():
    acc = _accounts()
    h = _call("GET", "/assimilis-api/v1/link/v1/models", headers={"Cookie": "assimilis_session=x"}, accounts=acc)
    assert h.status == 401
    assert acc.calls == []  # not even asked: only a linked device's token counts


def test_only_the_bearer_goes_to_the_accounts_check():
    acc = _accounts()
    h = _call("GET", "/assimilis-api/v1/link/v1/models", headers=dict(AUTH, Cookie="assimilis_session=x", Origin="https://evil.example"), accounts=acc)
    assert h.status == 200
    sent, method, sub = acc.calls[0]
    assert (method, sub) == ("GET", "/v1/hes/status")
    assert sent["Authorization"] == "Bearer " + TOKEN
    assert "Cookie" not in sent and "Origin" not in sent


def test_a_revoked_link_is_refused():
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"messages": [{"role": "user", "content": "hi"}]}, accounts=_accounts(401))
    assert h.status == 401
    assert h.json()["error"]["type"] == "authentication_error"


def test_models_lists_what_the_owner_lends():
    h = _call("GET", "/assimilis-api/v1/link/v1/models", headers=AUTH)
    assert h.status == 200
    assert [m["id"] for m in h.json()["data"]] == ["assimilis", "ollama/llama3"]
    h = _call("GET", "/assimilis-api/v1/link/v1/models", headers=AUTH, pol={"lend": False, "models": ["x"]})
    assert h.json()["data"] == []


def test_info_describes_the_link():
    h = _call("GET", "/assimilis-api/v1/link/info", headers=AUTH)
    assert h.json() == {"link": 1, "api": "openai", "api_path": "/assimilis-api/v1/link/v1", "lend": True,
                        "models": ["assimilis", "ollama/llama3"]}


def test_chat_runs_on_this_install():
    seen = {}

    def run(model, system, history, last):
        seen.update(model=model, system=system, history=history, last=last)
        return "Hello from the VPS", "gpt-x"
    body = {"model": "assimilis", "messages": [
        {"role": "system", "content": "You are HES."},
        {"role": "user", "content": "first"}, {"role": "assistant", "content": "ok"},
        {"role": "user", "content": [{"type": "text", "text": "how did I sleep?"}]}]}
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH, body=body, run=run)
    assert h.status == 200, h.wfile.getvalue()
    out = h.json()
    assert out["object"] == "chat.completion"
    assert out["choices"][0]["message"] == {"role": "assistant", "content": "Hello from the VPS"}
    assert seen == {"model": None, "system": "You are HES.", "last": "how did I sleep?",
                    "history": [{"role": "user", "content": "first"}, {"role": "assistant", "content": "ok"}]}


def test_a_lent_model_is_used_and_others_are_refused():
    seen = []
    run = lambda model, *a: (seen.append(model) or "hi", model)  # noqa: E731
    msgs = [{"role": "user", "content": "hi"}]
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH, body={"model": "ollama/llama3", "messages": msgs}, run=run)
    assert h.status == 200 and seen == ["ollama/llama3"]
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH, body={"model": "claude-secret", "messages": msgs}, run=run)
    assert h.status == 404 and h.json()["error"]["type"] == "model_not_found"
    assert seen == ["ollama/llama3"]


def test_lending_off_refuses_chat():
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"messages": [{"role": "user", "content": "hi"}]}, pol={"lend": False, "models": []})
    assert h.status == 403


def test_stream_answers_as_server_sent_events():
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"stream": True, "messages": [{"role": "user", "content": "hi"}]})
    assert h.status == 200
    assert ("Content-Type", "text/event-stream") in h.resp_headers
    events = [e[len("data: "):] for e in h.wfile.getvalue().decode().split("\n\n") if e]
    assert events[-1] == "[DONE]"
    first = json.loads(events[0])
    assert first["choices"][0]["delta"]["content"] == "Hello from the VPS"
    assert json.loads(events[1])["choices"][0]["finish_reason"] == "stop"


@pytest.mark.parametrize("body,why", [
    ({"messages": []}, "messages"),
    ({"messages": [{"role": "assistant", "content": "x"}]}, "last message"),
    ({"messages": [{"role": "wizard", "content": "x"}]}, "role"),
    ([1, 2], "object"),
])
def test_bad_requests_are_400(body, why):
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH, body=body)
    assert h.status == 400 and why in h.json()["error"]["message"]


def test_wrong_method_and_unknown_path():
    assert _call("GET", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH).status == 405
    assert _call("POST", "/assimilis-api/v1/link/v1/models", headers=AUTH, body={"x": 1}).status == 405
    assert _call("GET", "/assimilis-api/v1/link/v1/embeddings", headers=AUTH).status == 404


def test_an_engine_failure_is_a_502_without_details():
    def boom(*a):
        raise RuntimeError("sk-secret-key leaked?")
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"messages": [{"role": "user", "content": "hi"}]}, run=boom)
    assert h.status == 502 and "sk-secret" not in h.wfile.getvalue().decode()


def test_policy_defaults_and_cleaning():
    assert link.policy({}) == {"lend": True, "models": []}
    assert link.policy({"assimilis_link": {"lend": False, "models": ["a", "a", "", "assimilis", 3]}}) == \
        {"lend": False, "models": ["a", "3"]}


# ---- borrowing --------------------------------------------------------------------------------------------------------

CODE = {"server_url": "http://192.168.1.20:8787", "fallback_url": "https://elevedenbot.tech", "device_id": "dev-abc",
        "token": TOKEN, "hmac_secret": "f" * 64}


@pytest.fixture
def tmp_config(tmp_path):
    path = tmp_path / "config.yaml"
    path.write_text("model:\n  default: gpt-x\ncustom_providers:\n- name: Mine\n  base_url: http://127.0.0.1:1/v1\n")
    with patch.object(cfgmod, "_get_config_path", return_value=path), patch.object(cfgmod, "reload_config"):
        yield path


def test_parse_code():
    assert link.parse_code(json.dumps(CODE)) == {"urls": ["http://192.168.1.20:8787", "https://elevedenbot.tech"],
                                                  "token": TOKEN, "device_id": "dev-abc"}
    for bad in ("not json", {"server_url": "http://x"}, dict(CODE, token="sk-123"),
                dict(CODE, server_url="ftp://x", fallback_url="")):
        with pytest.raises(ValueError):
            link.parse_code(bad)


def test_borrow_tries_lan_then_public_and_adds_a_provider(tmp_config):
    tried = []

    def fetch(base, token):
        tried.append(base)
        if "192.168" in base:
            raise OSError("no route")
        assert token == TOKEN
        return ["assimilis", "ollama/llama3"]
    with patch.object(link, "fetch_models", fetch):
        out = link.borrow(json.dumps(CODE), "VPS")
    assert tried == ["http://192.168.1.20:8787/assimilis-api/v1/link/v1", "https://elevedenbot.tech/assimilis-api/v1/link/v1"]
    assert out == {"name": "VPS", "provider": "Assimilis Link: VPS",
                   "base_url": "https://elevedenbot.tech/assimilis-api/v1/link/v1", "models": ["assimilis", "ollama/llama3"]}
    data = cfgmod._load_yaml_config_file(tmp_config)
    names = [e["name"] for e in data["custom_providers"]]
    assert names == ["Mine", "Assimilis Link: VPS"]
    entry = data["custom_providers"][1]
    assert entry["api_key"] == TOKEN and entry["model"] == "assimilis"
    assert link.borrowed(data) == [out]
    with patch.object(link, "fetch_models", lambda b, t: ["assimilis"]):  # linking again replaces, never duplicates
        link.borrow(CODE, "VPS")
    assert [e["name"] for e in cfgmod._load_yaml_config_file(tmp_config)["custom_providers"]] == ["Mine", "Assimilis Link: VPS"]
    assert link.unborrow("VPS") == {"removed": "Assimilis Link: VPS"}
    assert [e["name"] for e in cfgmod._load_yaml_config_file(tmp_config)["custom_providers"]] == ["Mine"]
    with pytest.raises(LookupError):
        link.unborrow("VPS")


def test_borrow_unreachable_changes_nothing(tmp_config):
    before = tmp_config.read_text()
    with patch.object(link, "fetch_models", side_effect=OSError("refused")):
        with pytest.raises(ValueError, match="Could not reach"):
            link.borrow(CODE, "VPS")
    assert tmp_config.read_text() == before


def test_owner_api_lend_and_status(tmp_config):
    out, st = link.owner_api({"op": "lend", "lend": False, "models": ["ollama/llama3", "ollama/llama3"]})
    assert st == 200 and out == {"lend": False, "models": ["ollama/llama3"], "lent": []}
    assert cfgmod._load_yaml_config_file(tmp_config)["assimilis_link"] == {"lend": False, "models": ["ollama/llama3"]}
    assert link.owner_api({"op": "lend", "lend": "yes"})[1] == 400
    assert link.owner_api({"op": "borrow", "code": "x", "name": "VPS"})[1] == 400
    assert link.owner_api({"op": "unborrow", "name": "Nope"})[1] == 404
    assert link.owner_api({"op": "explode"})[1] == 400
    assert link.owner_api([])[1] == 400


def test_a_failed_engine_turn_is_an_error_not_an_answer():
    def failed(*a):
        raise link.ModelFailed("provider_unavailable", "boto3 missing")
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"messages": [{"role": "user", "content": "hi"}]}, run=failed)
    assert h.status == 502
    assert h.json()["error"]["message"] == "The model on this Assimilis did not answer (provider_unavailable)."
    h = _call("POST", "/assimilis-api/v1/link/v1/chat/completions", headers=AUTH,
              body={"messages": [{"role": "user", "content": "hi"}]},
              run=lambda *a: (_ for _ in ()).throw(link.ModelFailed("rate_limit")))
    assert h.status == 429


# ---- a desktop on the LAN: other machines reach only what checks its own caller ------------------------------------

def _gate(path, addr, *, desktop=True, require_login=False, password=False, method="GET"):
    from urllib.parse import urlparse
    h = _FakeHandler(headers={"Host": "192.168.1.10:8787"})
    h.client_address = (addr, 50000)
    env = {"ASSIMILIS_DESKTOP_LOCAL": "1" if desktop else "", "ASSIMILIS_REQUIRE_LOGIN": "1" if require_login else ""}
    import api.auth as auth
    with patch.dict("os.environ", env), patch.object(auth, "is_auth_enabled", return_value=password):
        ok = desktop_gateway.owner_ok(h, method, urlparse(path))
    return ok, h


def test_desktop_own_screen_passes():
    assert _gate("/api/vault", "127.0.0.1")[0] is True


def test_desktop_lan_without_password_reaches_only_self_checked_paths():
    ok, h = _gate("/api/vault", "192.168.1.44", method="POST")
    assert ok is False and h.status == 401 and h.json()["error"] == "lan_needs_password"
    for path in ("/assimilis-api/v1/link/v1/models", "/assimilis-api/v1/hes/status", "/hes", "/assimilis-login", "/health"):
        assert _gate(path, "192.168.1.44")[0] is True, path
    assert _gate("/api/assimilis-link", "100.64.0.7", method="POST")[0] is False  # Tailscale too


def test_desktop_lan_with_an_app_password_leaves_it_to_the_engine():
    assert _gate("/api/vault", "192.168.1.44", password=True)[0] is True


def test_a_server_without_the_desktop_flag_is_unchanged():
    assert _gate("/api/vault", "192.168.1.44", desktop=False)[0] is True
