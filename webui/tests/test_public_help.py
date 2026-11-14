"""The signed-out sign-in helper: a real AI limited to sign-in questions, with no tools, refusing secrets
before any model sees them, rate limited, reachable without a session, and same-origin only."""
import io
import json
import types
from pathlib import Path

from api import public_help

REPO = Path(__file__).resolve().parent.parent


def test_validates_the_conversation():
    for bad in ({}, {"messages": "hi"}, {"messages": [{"role": "system", "content": "x"}]},
                {"messages": [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "yo"}]}, {"messages": [], "x": 1}):
        assert public_help.answer(bad, "1.1.1.1", lambda s, p: "ok")[0] == 400
    long = {"messages": [{"role": "user", "content": str(i) + " x" * 400} for i in range(20)]}
    seen = {}
    public_help.answer(long, "1.1.1.2", lambda s, p: seen.setdefault("p", p) or "ok")
    assert seen["p"].count("Visitor:") == public_help.MAX_MESSAGES
    assert all(len(line) <= public_help.MAX_CHARS + 10 for line in seen["p"].splitlines())


def test_secrets_never_reach_the_model():
    called = []
    for text in ("my password is hunter2hunter2", "token: abc", "sk-abcdef0123456789", "eyJhbGciOiJIUzI1NiJ9.x"):
        status, payload = public_help.answer({"messages": [{"role": "user", "content": text}]}, "1.1.1.3", lambda s, p: called.append(p))
        assert status == 200 and payload.get("refused")
    assert called == []


def test_the_model_gets_the_guide_and_no_tools():
    got = {}
    def complete(system, prompt):
        got.update(system=system, prompt=prompt)
        return "Click Forgot password?"
    status, payload = public_help.answer({"messages": [{"role": "user", "content": "I forgot my password"}]}, "1.1.1.4", complete)
    assert (status, payload) == (200, {"reply": "Click Forgot password?"})
    assert "Forgot password" in got["system"] and "Only help with signing in" in got["system"]
    assert "untrusted" in got["prompt"] and got["prompt"].rstrip().endswith("Reply to the visitor's last message.")


def test_rate_limited_per_visitor_and_in_total():
    clock = [0.0]
    lim = public_help.Limiter(now=lambda: clock[0])
    assert all(lim.allow("a") for _ in range(public_help.PER_VISITOR))
    assert not lim.allow("a") and lim.allow("b")
    clock[0] += public_help.VISITOR_WINDOW + 1
    assert lim.allow("a")


def test_model_failure_is_a_clear_503():
    def boom(s, p):
        raise RuntimeError("no model")
    assert public_help.answer({"messages": [{"role": "user", "content": "help"}]}, "1.1.1.5", boom)[0] == 503


def test_route_is_public_same_origin_and_uses_the_visitor_address(monkeypatch):
    from api import auth, routes
    assert "/api/public/help-chat" in auth.PUBLIC_PATHS
    seen = {}
    monkeypatch.setattr(routes, "_llm_update_summary", lambda s, p: seen.setdefault("ok", "Hi"))
    monkeypatch.setattr(public_help, "LIMITER", types.SimpleNamespace(allow=lambda a: seen.setdefault("addr", a) or True))
    sent = {}
    monkeypatch.setattr(routes, "j", lambda h, payload, status=200, **k: sent.update(status=status, payload=payload) or True)

    def call(origin):
        raw = json.dumps({"messages": [{"role": "user", "content": "hello"}]}).encode()
        headers = {"Origin": origin, "Host": "elevedenbot.tech", "Content-Length": str(len(raw)), "X-Real-IP": "203.0.113.9"}
        handler = types.SimpleNamespace(headers=headers, client_address=("127.0.0.1", 1), rfile=io.BytesIO(raw))
        routes._handle_public_help_chat(handler)
        return sent["status"]

    assert call("https://evil.example") == 403
    assert call("https://elevedenbot.tech") == 200 and sent["payload"] == {"reply": "Hi"}
    assert seen["addr"] == "203.0.113.9"


def test_nginx_exposes_only_the_help_path_without_owner_or_cookies():
    for name in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        conf = (REPO / "deployment" / name).read_text()
        block = conf.split("location = /assimilis-help-chat {", 1)[1].split("\n    }\n", 1)[0]
        assert "proxy_pass http://127.0.0.1:8790/api/public/help-chat;" in block
        assert 'proxy_set_header X-Assimilis-Owner "";' in block and 'proxy_set_header Cookie "";' in block
        assert "limit_req zone=assimilis_help_chat" in block
