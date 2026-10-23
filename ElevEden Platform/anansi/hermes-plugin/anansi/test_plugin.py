"""Checks the plugin against Hermes's hook contract with a fake Hermes, then real calls into the Consumer CLI
(in a temporary workspace). Run: python -I test_plugin.py (or py -I on Windows)."""
import importlib.util
import json
import os
import tempfile
import time

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("anansi_plugin", os.path.join(here, "__init__.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class FakeCtx:  # what Hermes hands register()
    def __init__(self):
        self.hooks, self.engine = {}, None

    def register_hook(self, name, fn):
        self.hooks[name] = fn

    def register_context_engine(self, engine):
        self.engine = engine


ctx = FakeCtx()
p.register(ctx)
assert set(ctx.hooks) == {"pre_llm_call", "post_api_request", "on_skill_lifecycle", "post_tool_call", "on_session_end"} and ctx.engine is None
os.environ["ANANSI_RAM"] = "1"; p.register(FakeCtx()); os.environ.pop("ANANSI_RAM")  # opt-in engine
c2 = FakeCtx(); os.environ["ANANSI_RAM"] = "1"; p.register(c2); os.environ.pop("ANANSI_RAM")
assert c2.engine and c2.engine.name == "anansi-ram"

calls = []
answers = {("user", "whois"): "bob", ("user", "claim"): None, ("recall",): "[Identity switch -> media]\nRole: editor\n\nL2 group | group media | load: terminal\n- video-cutter: Cut silences",
           ("survive", "level"): "amber 75%\n- Write a handoff now (survive checkpoint): goal, done, doing, next."}
real_run = p._run
p._run = lambda *a, **k: (calls.append(a), answers.get(a[:2] if a[0] in ("user", "survive") else a[:1]))[1]

# 1. /link code -> claim, and the model is told
r = ctx.hooks["pre_llm_call"](session_id="s1", user_message="/link 123456", platform="whatsapp", sender_id="+100")
assert calls[-1] == ("user", "claim", "123456", "whatsapp:+100") and "wrong or expired" in r["context"]

# 2. a task: whois -> recall (with the previous topic, for identity) -> context; the topic is remembered
calls.clear()
r = ctx.hooks["pre_llm_call"](session_id="s2", user_message="cut the silent bits from my video", platform="whatsapp", sender_id="+100")
assert calls[0] == ("user", "whois", "whatsapp:+100") and calls[1] == ("recall", "cut the silent bits from my video", "--prev-group", "", "--user", "bob"), calls
assert "Identity switch" in r["context"] and p._state["s2"]["group"] == "media"
assert ctx.hooks["pre_llm_call"](session_id="s2", user_message="cut the silent bits from my video") is None  # once per turn

# 3. model calls add up tokens; a full context brings a survive warning on the next turn
ctx.hooks["post_api_request"](session_id="s2", model="m-1", api_duration=1.5, response={"usage": {"prompt_tokens": 150000, "completion_tokens": 400}})
ctx.hooks["post_api_request"](session_id="s2", model="m-1", api_duration=0.5, response={"usage": {"input_tokens": 152000, "output_tokens": 100}})
s = p._state["s2"]; assert (s["tok_in"], s["tok_out"], s["ms"], s["prompt"]) == (302000, 500, 2000, 152000)
assert any(c[:2] == ("survive", "heartbeat") for c in calls)

# 4. skills used + a tool error, then the turn ends -> survive end + one record with tokens, model and time
ctx.hooks["on_skill_lifecycle"](session_id="s2", skill_name="video-cutter", action="viewed")
ctx.hooks["on_skill_lifecycle"](session_id="s2", skill_name="other", action="patched")
ctx.hooks["post_tool_call"](session_id="s2", result="Error: ffmpeg not found")
calls.clear()
ctx.hooks["on_session_end"](session_id="s2", completed=True, failed=False)
assert calls[0] == ("survive", "end", "s2") and calls[1] == ("record", "cut the silent bits from my video", "--used", "video-cutter", "--tok-in", "302000", "--tok-out", "500", "--ms", "2000", "--model", "m-1", "--user", "bob"), calls
calls.clear()
r = ctx.hooks["pre_llm_call"](session_id="s2", user_message="and the second video too", platform="whatsapp", sender_id="+100")
assert calls[0][:2] == ("survive", "level") and "ANANSI survive (amber 75%)" in r["context"] and calls[1][:4] == ("recall", "and the second video too", "--prev-group", "media")

# 5. failed turn -> recorded as a failure; subagents ignored
ctx.hooks["pre_llm_call"](session_id="s3", user_message="triage my inbox", platform="telegram", sender_id="9")
ctx.hooks["on_skill_lifecycle"](session_id="s3", skill_name="inbox-triage", action="used")
calls.clear(); ctx.hooks["on_session_end"](session_id="s3", completed=False, failed=True)
assert calls[-1][-1] == "--fail", calls
assert ctx.hooks["pre_llm_call"](session_id="s4", user_message="x", parent_session_id="s3") is None

# 6. fail-open, including the RAM engine's fallback (never invalid messages)
p._run = real_run
p.CONSUMER = os.path.join(here, "does-not-exist.mjs")
assert ctx.hooks["pre_llm_call"](session_id="s5", user_message="anything", platform="cli", sender_id="me") is None
msgs = [{"role": "system", "content": "sys"}] + [m for i in range(10) for m in ({"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": f"a{i}"})]
fb = c2.engine.compress(msgs)
assert fb[0]["role"] == "system" and fb[1]["role"] == "user" and len(fb) < len(msgs)

# 7. real CLI in a temporary workspace: recall answers fast; the RAM engine pages out for real, instantly
os.environ["CONSUMER_HOME"] = tempfile.mkdtemp(prefix="anansi-plugin-")
p.CONSUMER = os.path.abspath(os.path.join(here, "..", "..", "consumer.mjs"))
t = time.time(); out = p._run("recall", "find recent papers about agent memory"); t_recall = time.time() - t
assert out and out.startswith("L"), out
big = [{"role": "system", "content": "You are Eden."}] + [m for i in range(40) for m in ({"role": "user", "content": f"step {i}: edit file{i}.js " + "detail " * 60}, {"role": "assistant", "content": f"done {i}"})]
t = time.time(); paged = c2.engine.compress(big); t_page = time.time() - t
assert paged[0]["role"] == "system" and "[ANANSI RAM, page 2]" in paged[1]["content"] and len(json.dumps(paged)) < len(json.dumps(big)) / 3
print(f"plugin ok: 7 checks passed; real recall {t_recall:.2f}s; real RAM page switch {t_page:.2f}s ({len(big)} -> {len(paged)} messages, no model call)")
