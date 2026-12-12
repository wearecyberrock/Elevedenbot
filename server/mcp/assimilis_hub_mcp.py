#!/usr/bin/env python3
"""assimilis-hub: the MCP server that lets any agent hand work to any other Assimilis agent.

Stdio MCP (JSON-RPC 2.0, one message per line), standard library only, so every MCP-capable agent can start it:
Claude Code (--mcp-config), Codex (mcp_servers), Hermes.

Tools: list_agents, delegate, check_run, post_note, read_notes, recall, remember (one memory for every agent),
list_keys, get_key (the key vault). They call the Assimilis server's loopback hub door
(POST /api/public/agents/hub, api/agent_hub.py) with the server's own key.

Environment:
  ASSIMILIS_HUB_URL          the door (default http://127.0.0.1:${HERMES_WEBUI_PORT:-8780}/api/public/agents/hub)
  ASSIMILIS_PROVIDER_KEY     the server-local key (or ASSIMILIS_PROVIDER_KEY_FILE)
  ASSIMILIS_HUB_AGENT        which agent this server speaks for (claude, codex, coder, ...)
  ASSIMILIS_HUB_PARENT_RUN   the run this agent is working on (set per run for the CLI agents), used when a call
                             gives no parent_run, so handoffs stay inside the job and its limits
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PC_CLI = REPO_ROOT / "scripts" / "assimilis_pc.py"

PROTOCOL = "2024-11-05"
AGENT = os.environ.get("ASSIMILIS_HUB_AGENT", "agent").strip() or "agent"
PARENT = os.environ.get("ASSIMILIS_HUB_PARENT_RUN", "").strip()


def _url() -> str:
    u = os.environ.get("ASSIMILIS_HUB_URL", "").strip()
    if u:
        return u
    # 8780 is the port the Assimilis launcher (start.ps1 / start.bat) always uses; outside MCP clients such as
    # Claude Code start this server with no port set, and the old 8787 default made them dial a closed port.
    port = os.environ.get("HERMES_WEBUI_PORT") or os.environ.get("PORT") or "8780"
    return f"http://127.0.0.1:{port}/api/public/agents/hub"


def _key() -> str:
    k = os.environ.get("ASSIMILIS_PROVIDER_KEY", "").strip()
    if k:
        return k
    # Outside clients (Claude Code, Codex) start this server with no key in the environment: fall back to the
    # key file Assimilis itself writes in its state folder, the same file the local provider checks.
    root = Path(__file__).resolve().parents[2]
    candidates = [os.environ.get("ASSIMILIS_PROVIDER_KEY_FILE", "").strip()]
    if os.environ.get("HERMES_WEBUI_STATE_DIR", "").strip():
        candidates.append(str(Path(os.environ["HERMES_WEBUI_STATE_DIR"].strip()) / "assimilis-provider-key.json"))
    candidates.append(str(root / "data" / "home" / "webui" / "assimilis-provider-key.json"))
    for f in candidates:
        if not f:
            continue
        try:
            raw = open(f, encoding="utf-8").read().strip()
            k = json.loads(raw).get("key", "") if raw.startswith("{") else raw
        except (OSError, ValueError):
            continue
        if k:
            return k
    return ""


def hub(payload: dict, timeout: float = 150.0) -> dict:
    req = urllib.request.Request(_url(), data=json.dumps(payload).encode(), method="POST", headers={
        "Content-Type": "application/json", "Authorization": f"Bearer {_key()}", "X-Assimilis-Hub-Agent": AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read().decode() or "{}") | {"ok": False, "status": e.code}
        except ValueError:
            return {"ok": False, "error": f"HTTP {e.code}"}
    except Exception as e:  # server down: say so, never pretend
        return {"ok": False, "error": f"Assimilis hub unreachable: {e}"}


TOOLS = [
    {"name": "list_agents", "description": "List the Assimilis agents you can hand work to and what each is for.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "delegate",
     "description": ("Hand a task to another Assimilis agent (hermes, coder, bothq, companion, "
                     "chappa-v2, or 'auto'). It runs as that agent's real runtime. Returns the run; if it "
                     "has not finished within wait_seconds, call check_run later. Pass parent_run (the run you are "
                     "working on) so the handoff belongs to the same job."),
     "inputSchema": {"type": "object", "properties": {
         "agent": {"type": "string"}, "task": {"type": "string", "description": "A clear, self-contained task"},
         "context": {"type": "string"}, "parent_run": {"type": "string"},
         "wait_seconds": {"type": "number", "description": "Wait up to this long for the result (max 120, default 60)"}},
         "required": ["agent", "task"]}},
    {"name": "check_run", "description": "Status and result of a run, plus its job's shared board. Can wait up to 120 s.",
     "inputSchema": {"type": "object", "properties": {"run_id": {"type": "string"}, "wait_seconds": {"type": "number"}},
                     "required": ["run_id"]}},
    {"name": "post_note", "description": "Post a note on the job's shared board (findings, file paths, a question for a named agent).",
     "inputSchema": {"type": "object", "properties": {"run_id": {"type": "string"}, "text": {"type": "string"},
                                                     "to": {"type": "string", "description": "Optional agent id it is for"}},
                     "required": ["text"]}},
    {"name": "recall", "description": "Search Assimilis's one memory (facts about the owner and their work, their notes, "
                                      "and what agents did before) for anything about a topic.",
     "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
    {"name": "remember", "description": ("Save a lasting fact to Assimilis's memory (about the owner, their business, "
                                        "people, decisions or standing instructions), with why it matters. Never keys or passwords."),
     "inputSchema": {"type": "object", "properties": {"text": {"type": "string"}, "why": {"type": "string"},
                                                     "tags": {"type": "array", "items": {"type": "string"}}},
                     "required": ["text"]}},
    {"name": "list_keys", "description": "List the keys in Assimilis's key vault (names and masked previews; every agent may use them).",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "get_key", "description": "Read one key from Assimilis's key vault by name (e.g. GITHUB_TOKEN) to use it for this job. Reads are logged.",
     "inputSchema": {"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]}},
    {"name": "read_notes", "description": "Read the job's shared board (what the other agents found and handed back).",
     "inputSchema": {"type": "object", "properties": {"run_id": {"type": "string"}}}},
    {"name": "vault_list", "description": "List Markdown notes and attachments in Assimilis's local Obsidian vault (works on both Desktop and headless VPS).",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "vault_read", "description": "Read a note from Assimilis's Obsidian vault by path or assimilis://memory/local/<path> URI.",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}},
    {"name": "vault_write", "description": "Create or update a Markdown note in Assimilis's Obsidian vault (credentials are rejected).",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}, "content": {"type": "string"}},
                     "required": ["path", "content"]}},
    {"name": "vault_search", "description": "Full-text search across notes in Assimilis's Obsidian vault.",
     "inputSchema": {"type": "object", "properties": {"q": {"type": "string"}, "limit": {"type": "number"}},
                     "required": ["q"]}},
    {"name": "vault_resolve_uri", "description": "Resolve an assimilis://memory/local/..., assimilis://memory/cloud/..., or obsidian://open?... URI.",
     "inputSchema": {"type": "object", "properties": {"uri": {"type": "string"}}, "required": ["uri"]}},
    {"name": "browser_action",
     "description": ("Control the user's real installed Chrome/Edge browser VISIBLY on their desktop (zero Chromium download). "
                     "Supports fast 1-shot actions: action='youtube' (query, recent, play=1 opens top video in ~4s!), "
                     "'open' (url), 'links' (filter, limit), 'type' (selector, text, submit), 'click' (target), 'read' (selector), "
                     "'eval' (expr), 'screenshot' (out), 'close'. Always prefer this over downloading Chromium or asking the user to switch browser modes."),
     "inputSchema": {"type": "object", "properties": {
         "action": {"type": "string", "enum": ["open", "youtube", "links", "type", "click", "read", "eval", "screenshot", "close"]},
         "url": {"type": "string"}, "query": {"type": "string"}, "recent": {"type": "boolean"}, "play": {"type": "integer"},
         "selector": {"type": "string"}, "text": {"type": "string"}, "submit": {"type": "boolean"},
         "target": {"type": "string"}, "filter": {"type": "string"}, "limit": {"type": "integer"},
         "expr": {"type": "string"}, "out": {"type": "string"}, "headless": {"type": "boolean"}},
         "required": ["action"]}},
    {"name": "desktop_action",
     "description": "Control native Windows desktop apps, windows, keystrokes, and desktop screenshots directly on this computer.",
     "inputSchema": {"type": "object", "properties": {
         "action": {"type": "string", "enum": ["open", "windows", "focus", "keys", "screenshot"]},
         "target": {"type": "string"}, "title": {"type": "string"}, "keys": {"type": "string"}, "out": {"type": "string"}},
         "required": ["action"]}},
]


def call_tool(name: str, args: dict) -> dict:
    args = args or {}
    run_id = str(args.get("run_id") or PARENT)
    if name == "list_agents":
        return hub({"op": "agents"})
    if name == "delegate":
        wait = max(0.0, min(float(args.get("wait_seconds") if args.get("wait_seconds") is not None else 60), 120))
        return hub({"op": "submit", "agent": args.get("agent") or "auto", "task": args.get("task") or "",
                    "context": args.get("context") or "", "parent_run": args.get("parent_run") or PARENT,
                    "from_agent": AGENT, "wait_seconds": wait, "source": f"mcp:{AGENT}"}, timeout=wait + 30)
    if name == "check_run":
        wait = max(0.0, min(float(args.get("wait_seconds") or 0), 120))
        return hub({"op": "get", "run_id": run_id, "wait_seconds": wait, "board": True}, timeout=wait + 30)
    if name == "post_note":
        if not run_id:
            return {"ok": False, "error": "run_id is required (the run you are working on)"}
        return hub({"op": "note", "run_id": run_id, "text": args.get("text") or "", "to": args.get("to") or "", "from_agent": AGENT})
    if name == "read_notes":
        if not run_id:
            return {"ok": False, "error": "run_id is required"}
        return hub({"op": "notes", "run_id": run_id, "for_agent": ""})
    if name == "recall":
        return hub({"op": "recall", "query": args.get("query") or ""})
    if name == "remember":
        return hub({"op": "remember", "text": args.get("text") or "", "why": args.get("why") or "",
                    "tags": args.get("tags") if isinstance(args.get("tags"), list) else [], "source": AGENT})
    if name == "list_keys":
        return hub({"op": "list_keys"})
    if name == "get_key":
        return hub({"op": "get_key", "name": args.get("name") or ""})
    if name == "vault_list":
        return hub({"op": "vault_list", "from_agent": AGENT})
    if name == "vault_read":
        raw_p = str(args.get("path") or "")
        if raw_p.startswith(("assimilis://", "obsidian://")):
            resolved = hub({"op": "vault_resolve_uri", "uri": raw_p, "from_agent": AGENT})
            if resolved.get("ok") and resolved.get("path"):
                raw_p = str(resolved["path"])
        return hub({"op": "vault_read", "path": raw_p, "from_agent": AGENT})
    if name == "vault_write":
        return hub({"op": "vault_write", "path": args.get("path") or "", "content": args.get("content") or "", "from_agent": AGENT})
    if name == "vault_search":
        return hub({"op": "vault_search", "q": args.get("q") or "", "limit": int(args.get("limit") or 30), "from_agent": AGENT})
    if name == "vault_resolve_uri":
        return hub({"op": "vault_resolve_uri", "uri": args.get("uri") or "", "from_agent": AGENT})
    if name == "browser_action":
        act = str(args.get("action") or "").strip()
        cmd = [sys.executable, str(PC_CLI), "browser"]
        if args.get("headless"):
            cmd.append("--headless")
        cmd.append(act)
        if act == "open":
            cmd.append(str(args.get("url") or "about:blank"))
        elif act == "youtube":
            cmd.append(str(args.get("query") or ""))
            if args.get("recent"):
                cmd.append("--recent")
            if args.get("play"):
                cmd.extend(["--play", str(int(args["play"]))])
        elif act == "links":
            if args.get("filter"):
                cmd.append(str(args["filter"]))
            if args.get("limit"):
                cmd.extend(["--limit", str(int(args["limit"]))])
        elif act == "type":
            cmd.extend([str(args.get("selector") or "input"), str(args.get("text") or "")])
            if args.get("submit"):
                cmd.append("--submit")
        elif act == "click":
            cmd.append(str(args.get("target") or ""))
        elif act == "read":
            if args.get("selector"):
                cmd.extend(["--selector", str(args["selector"])])
        elif act == "eval":
            cmd.append(str(args.get("expr") or ""))
        elif act == "screenshot":
            cmd.append(str(args.get("out") or str(REPO_ROOT / "data" / "pc-control" / "browser_shot.png")))
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45, check=False)
            raw = (proc.stdout or "").strip() or (proc.stderr or "").strip()
            return json.loads(raw) if raw.startswith("{") else {"ok": proc.returncode == 0, "output": raw}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    if name == "desktop_action":
        act = str(args.get("action") or "").strip()
        cmd = [sys.executable, str(PC_CLI), "desktop", act]
        if act == "open":
            cmd.append(str(args.get("target") or ""))
        elif act == "focus":
            cmd.append(str(args.get("title") or ""))
        elif act == "keys":
            cmd.append(str(args.get("keys") or ""))
        elif act == "screenshot":
            cmd.append(str(args.get("out") or str(REPO_ROOT / "data" / "pc-control" / "desktop_shot.png")))
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
            raw = (proc.stdout or "").strip() or (proc.stderr or "").strip()
            return json.loads(raw) if raw.startswith("{") else {"ok": proc.returncode == 0, "output": raw}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": f"unknown tool {name}"}


def respond(msg: dict) -> dict | None:
    mid, method = msg.get("id"), msg.get("method")
    if method == "initialize":
        result = {"protocolVersion": (msg.get("params") or {}).get("protocolVersion") or PROTOCOL,
                  "capabilities": {"tools": {}}, "serverInfo": {"name": "assimilis-hub", "version": "1.0.0"}}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        p = msg.get("params") or {}
        out = call_tool(str(p.get("name") or ""), p.get("arguments") or {})
        result = {"content": [{"type": "text", "text": json.dumps(out, indent=1)[:60000]}], "isError": out.get("ok") is False}
    elif method == "ping":
        result = {}
    elif mid is None:  # a notification (initialized, cancelled): no answer
        return None
    else:
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"method not found: {method}"}}
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            out = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
        else:
            out = respond(msg)
        if out is not None:
            sys.stdout.write(json.dumps(out) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
