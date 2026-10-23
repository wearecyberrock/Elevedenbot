"""ANANSI for Hermes: recall before the model thinks, record when the turn ends, one private memory per user.

Uses Hermes's own plugin hooks only (the engine is not changed):
  pre_llm_call       who is talking (platform:sender_id), identity switch when the topic changes, recall for the task,
                     and a survive warning when the context is filling up; Hermes adds all of it to the user message,
                     not the system prompt, so the prompt cache stays intact
  post_api_request   tokens, model and time per call (observability) and the heartbeat (survive)
  on_skill_lifecycle which skills the turn used
  post_tool_call     counts tool errors (an outcome signal)
  on_session_end     records task, skills, outcome, tokens and model; marks the session as cleanly ended
Optional (ANANSI_RAM=1): registers the RAM context engine, which pages old messages out instantly instead of stopping
to summarise them with the model.
Fail-open: if node or the Consumer is missing or slow, Hermes runs exactly as it did before.
Install: copy this folder to ~/.hermes/plugins/anansi/, add "anansi" to plugins.enabled, set ANANSI_CONSUMER to the
path of consumer.mjs (and ANANSI_CONTEXT to your model's context size if it is not 200000).
"""
import json
import os
import re
import shutil
import subprocess
import threading
import time

CONSUMER = os.environ.get("ANANSI_CONSUMER", os.path.expanduser("~/consumer/consumer.mjs"))
NODE = os.environ.get("ANANSI_NODE") or shutil.which("node") or "node"
CONTEXT = int(os.environ.get("ANANSI_CONTEXT", "200000"))
LINK = re.compile(r"^\s*/link\s+(\d{6})\s*$")
SKIP_ACTIONS = ("patch", "archiv", "creat", "delet", "restor", "pin", "unpin")
_state, _lock = {}, threading.Lock()  # session_id -> per-turn state


# @skill plugin.run: Call the Consumer CLI with a short timeout; None on any failure, so the agent never waits or breaks.
def _run(*args, timeout=8, stdin=None):
    try:
        out = subprocess.run([NODE, CONSUMER, *args], input=stdin, capture_output=True, text=True, timeout=timeout)
        return out.stdout.strip() if out.returncode == 0 else None
    except Exception:
        return None


def _session(sid):
    with _lock:
        return _state.setdefault(sid or "default", {"user": None, "task": None, "skills": [], "errors": 0, "group": None,
                                                    "tok_in": 0, "tok_out": 0, "prompt": 0, "model": "", "ms": 0, "beat": 0})


def _usage(response):
    u = (response or {}).get("usage") if isinstance(response, dict) else getattr(response, "usage", None)
    u = u if isinstance(u, dict) else getattr(u, "__dict__", {}) or {}
    return int(u.get("prompt_tokens") or u.get("input_tokens") or 0), int(u.get("completion_tokens") or u.get("output_tokens") or 0)


# @skill plugin.pre-llm: Before the model's first call in a turn: /link codes, who is talking, identity switch, recall, and a survive warning when the context is filling up. | uses: plugin.run, cmd.recall, cmd.user, cmd.survive
def pre_llm_call(session_id="", user_message="", platform="", sender_id="", parent_session_id="", **_):
    if parent_session_id:  # subagents work for the parent's task; don't recall or record twice
        return None
    s, channel = _session(session_id), f"{platform}:{sender_id}" if platform and sender_id else ""
    m = LINK.match(user_message or "")
    if m and channel:
        name = _run("user", "claim", m.group(1), channel)
        return {"context": f"(ANANSI: this chat is now linked to user {name}; tell them it worked.)" if name
                else "(ANANSI: that link code is wrong or expired; ask them to run `user link <name>` again.)"}
    if s["user"] is None:
        s["user"] = (_run("user", "whois", channel) or "") if channel else ""
    parts = []
    if s["prompt"]:  # survive: how full is the context?
        lv = _run("survive", "level", "--used", str(s["prompt"]), "--limit", str(CONTEXT))
        if lv and not lv.startswith("green"):
            parts.append(f"ANANSI survive ({lv.splitlines()[0]}):\n" + "\n".join(lv.splitlines()[1:]))
    if s["task"] is None and (user_message or "").strip():
        s["task"] = user_message.strip()[:300]
        out = _run("recall", s["task"], "--prev-group", s["group"] or "", *(["--user", s["user"]] if s["user"] else []))
        if out:
            g = re.search(r"\| group (\S+) \|", out)
            s["group"] = g.group(1) if g else s["group"]
            parts.append(f"ANANSI recall{' for ' + s['user'] if s['user'] else ''} (load only what you need):\n{out}")
    return {"context": "\n\n".join(parts)} if parts else None


# @skill plugin.api-usage: After each model call: add up tokens, model and time for observability, and write the heartbeat survive watches for crashes. | uses: cmd.survive
def post_api_request(session_id="", model="", api_duration=0, response=None, **_):
    s = _session(session_id)
    tin, tout = _usage(response)
    s["tok_in"] += tin; s["tok_out"] += tout; s["prompt"] = tin or s["prompt"]; s["model"] = model or s["model"]
    s["ms"] += int((api_duration or 0) * 1000)
    if time.time() - s["beat"] > 60:  # at most one heartbeat a minute
        s["beat"] = time.time()
        _run("survive", "heartbeat", session_id or "default", *(["--user", s["user"]] if s["user"] else []), timeout=4)


# @skill plugin.skill-used: Note each skill the turn actually used.
def on_skill_lifecycle(session_id="", skill_name="", action="", **_):
    s = _session(session_id)
    if skill_name and skill_name not in s["skills"] and not str(action).lower().startswith(SKIP_ACTIONS):
        s["skills"].append(skill_name)


# @skill plugin.tool-errors: Count failed tool calls as a signal that the task went badly.
def post_tool_call(session_id="", result=None, error=None, is_error=False, **_):
    if error or is_error or (isinstance(result, str) and result.lstrip().lower().startswith(("error", "traceback"))):
        _session(session_id)["errors"] += 1


# @skill plugin.session-end: When the turn ends: record task -> skills -> outcome with tokens, model and time; mark the session cleanly ended. | uses: plugin.run, cmd.record, cmd.survive
def on_session_end(session_id="", completed=None, failed=None, **_):
    with _lock:
        s = _state.get(session_id or "default")
        if s:  # keep who/which topic for the next turn; reset the per-turn parts
            done = dict(s)
            s.update({"task": None, "skills": [], "errors": 0, "tok_in": 0, "tok_out": 0, "ms": 0})
    if not s:
        return
    _run("survive", "end", session_id or "default", timeout=4)
    if not done["task"] or not done["skills"]:
        return
    ok = completed is not False and not failed and done["errors"] < 3
    _run("record", done["task"], "--used", ",".join(done["skills"]), "--tok-in", str(done["tok_in"]), "--tok-out", str(done["tok_out"]),
         "--ms", str(done["ms"]), *(["--model", done["model"]] if done["model"] else []),
         *(["--user", done["user"]] if done["user"] else []), *([] if ok else ["--fail"]))


try:  # inside Hermes; the stand-in only lets the tests import this file without Hermes
    from agent.context_engine import ContextEngine
except Exception:
    class ContextEngine:  # noqa: D401
        last_prompt_tokens = last_completion_tokens = last_total_tokens = threshold_tokens = context_length = 0
        threshold_percent = 0.75


# @skill plugin.ram-engine: Hermes ContextEngine that pages old messages out instantly (ram rollover) instead of a summarising model call; falls back to keeping the system prompt and the recent messages if the Consumer is unreachable. | uses: cmd.ram
class RamEngine(ContextEngine):
    def __init__(self, session="default"):
        self.session, self.context_length = session, CONTEXT
        self.threshold_tokens = int(CONTEXT * float(os.environ.get("ANANSI_RAM_AT", "0.7")))

    @property
    def name(self):
        return "anansi-ram"

    def update_from_response(self, usage):
        u = usage or {}
        self.last_prompt_tokens = int(u.get("prompt_tokens") or u.get("input_tokens") or 0)
        self.last_completion_tokens = int(u.get("completion_tokens") or u.get("output_tokens") or 0)
        self.last_total_tokens = self.last_prompt_tokens + self.last_completion_tokens

    def should_compress(self, prompt_tokens=None):
        return (prompt_tokens or self.last_prompt_tokens) >= self.threshold_tokens

    def compress(self, messages, current_tokens=None, focus_topic=None, force=False, memory_context=""):
        out = _run("ram", "rollover", self.session, "--keep", os.environ.get("ANANSI_RAM_KEEP", "8"), stdin=json.dumps(messages, default=str), timeout=15)
        try:
            return json.loads(out) if out else self._fallback(messages)
        except Exception:
            return self._fallback(messages)

    @staticmethod
    def _fallback(messages):  # never return something invalid: system prompt + the recent messages from a user turn on
        sys_msgs, rest = [m for m in messages if m.get("role") == "system"], [m for m in messages if m.get("role") != "system"]
        cut = max(0, len(rest) - 8)
        while cut > 0 and rest[cut].get("role") != "user":
            cut -= 1
        return sys_msgs + rest[cut:]


def register(ctx):
    for hook, fn in (("pre_llm_call", pre_llm_call), ("post_api_request", post_api_request), ("on_skill_lifecycle", on_skill_lifecycle),
                     ("post_tool_call", post_tool_call), ("on_session_end", on_session_end)):
        ctx.register_hook(hook, fn)
    if os.environ.get("ANANSI_RAM") == "1" and hasattr(ctx, "register_context_engine"):
        ctx.register_context_engine(RamEngine())
