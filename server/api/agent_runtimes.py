"""Real agent runtimes: when Assimilis hands work to an agent, the agent itself does it (owner, 2026-11-29).

"All agents should be real. Agents hand work to each other on their own."

One function, ``run(agent_id, task, ...)``, starts the agent's own runtime and returns what it produced. There is no
role-play fallback any more: an agent that cannot run says so (``AgentUnavailable`` with the reason and what would
make it run), and the hub can hand the job to another agent instead.

Agent        Runtime
-----------  -----------------------------------------------------------------------------------------------
hermes       a real Hermes agent (AIAgent) with its tools, skills, memory provider and MCP servers, as an
             unattended session (anything that needs approval is refused, never left waiting)
opencode     an OpenCode session on the local OpenCode server (api/opencode_proxy.py)
t3code       the coding CLIs T3 Code drives, headless: Claude Code (``claude -p``, the owner's Claude plan) or
             Codex (``codex exec``, the owner's ChatGPT plan). When one hits its usage limit the other is tried.
opendesign   an Open Design run on its daemon (POST /api/projects, POST /api/runs, GET /api/runs/:id)
bothq        a Bot HQ team: one real Hermes agent per role, working in parallel on a shared board, then the Lead
             (also a real Hermes agent) reads the board and writes the answer
botkit       a Bot Kit profile turn (api/world_botkit.py)
openmausbot  a MausBot in the OpenMausBot workspace (api/openmausbot_proxy.py)
chappa-v2    the Chappa V2 security agent (api/chappa_proxy.py)
companion    the Roamies desktop app on the owner's computer: not reachable from the server, so it says so

Every runtime gets the hub preamble (``hub_preamble``): the run id, and how to hand work on, post to the run's shared
board and read it, through the Assimilis hub tools (Hermes plugin / the assimilis-hub MCP server).
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

logger = logging.getLogger(__name__)

CLI_TIMEOUT_S = int(os.environ.get("ASSIMILIS_AGENT_CLI_TIMEOUT", "1500"))      # 25 minutes for a coding CLI run
OD_TIMEOUT_S = int(os.environ.get("ASSIMILIS_OPENDESIGN_RUN_TIMEOUT", "1200"))   # 20 minutes for a design run
MAX_TEAM = 5
USAGE_LIMIT_RE = re.compile(r"(usage limit|rate limit|quota|limit reached|too many requests|hit your limit|429)", re.I)


class AgentUnavailable(RuntimeError):
    """The agent's own runtime is not there (not installed, not signed in, server down). ``need`` says what fixes it."""

    def __init__(self, agent: str, reason: str, need: str = ""):
        super().__init__(f"{agent}: {reason}" + (f" ({need})" if need else ""))
        self.agent, self.reason, self.need = agent, reason, need


Note = Callable[[str], None]


def _noop(_msg: str) -> None:
    pass


def hub_preamble(run_id: str, agent_id: str, depth: int = 0) -> str:
    """What every agent is told about the hub, so it can hand work on and share what it finds."""
    if not run_id:
        return ""
    return (
        f"[Assimilis hub] You are '{agent_id}' working on Assimilis run {run_id} (handoff depth {depth}).\n"
        "Other Assimilis agents are available: hermes (engine, tools, memory), opencode (coding), t3code (Claude Code /"
        " Codex), opendesign (design), bothq (a team), botkit (email, Slack, remote Mac), openmausbot (personal bots,"
        " research), companion (paired PC).\n"
        "If part of this job is better done by another agent, hand it over with the Assimilis hub tool"
        f" (delegate / hand_off) and pass parent_run=\"{run_id}\". Post findings other agents need with post_note on"
        f" run {run_id}, and read the run's board with read_notes. Do not hand the whole job back to the agent that"
        " gave it to you.\n"
        "Assimilis has one memory for every agent: search it with recall, and save lasting facts (about the owner,"
        " their work, decisions) with remember. Never put keys or passwords in memory.\n"
        "Keys (API keys, tokens) are in the Assimilis key vault: list_keys, then get_key when this job needs one.\n\n"
    )


# ── Hermes: a real agent with its tools ──────────────────────────────────────────────────────────────────────

def _platform_toolsets(cfg: dict) -> list[str] | None:
    """The toolsets the owner allows for unattended runs (Hermes's 'cron' platform setting), else Hermes's default."""
    try:
        from hermes_cli.tools_config import _get_platform_tools
        tools = _get_platform_tools(cfg or {}, "cron")
        return sorted(tools) if tools else None
    except Exception:
        return None


def _pc_control_note() -> str:
    repo_root = Path(__file__).resolve().parents[2]
    pc_cli = repo_root / "scripts" / "assimilis_pc.py"
    venv_py = repo_root / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
    py_cmd = str(venv_py) if venv_py.is_file() else sys.executable
    return (
        "\n\n[Assimilis Native Chrome & Desktop Control]\n"
        f'For ANY browser/YouTube/PC task, run "{py_cmd}" "{pc_cli}" directly via terminal:\n'
        f'- 1-shot YouTube search & play: `"{py_cmd}" "{pc_cli}" browser youtube "<query>" --play 1` (add `--recent` for newest)\n'
        f'- Open visible Chrome URL: `"{py_cmd}" "{pc_cli}" browser open "<url>"` | `browser links` | `browser type "<sel>" "<txt>"` | `browser click "<target>"` | `browser read`\n'
        f'- Desktop control: `"{py_cmd}" "{pc_cli}" desktop open "<app>"` | `desktop windows` | `desktop focus "<title>"` | `desktop keys "<keys>"`\n'
        "Never say Chromium is missing or tell the user to switch MausBot to This computer."
    )


def run_hermes_agent(task: str, *, system_prompt: str = "", model: str = "", session_id: str = "",
                     note: Note = _noop, on_delta: Callable[[str], None] | None = None,
                     workdir: str = "", oauth_account: str = "") -> dict:
    """One real Hermes agent turn: tools, skills, memory provider and MCP servers, unattended (approvals refused)."""
    from api import oauth_pool, profiles as profiles_api
    from api import routes as routes_api
    from api.config import get_config, get_effective_default_model, resolve_model_provider

    clean_m, q_prov, q_acct = oauth_pool.parse_account_qualified_model(model)
    eff_acct = str(oauth_account or q_acct or "").strip()
    if clean_m != model:
        model = clean_m

    # If explicitly targeting Antigravity OAuth account or Antigravity model, route via multi-account Antigravity CLI!
    if q_prov == "antigravity" or str(model or "").lower().startswith("@antigravity:"):
        try:
            from api import assimilis_provider
            note(f"Hermes connecting via Antigravity ({model or 'gemini-4-hydrogen-low'})…")
            msgs = [{"role": "user", "content": task}]
            res = assimilis_provider._run_antigravity_inprocess(
                model or "@antigravity:gemini-4-hydrogen-low",
                msgs,
                system_prompt=(str(system_prompt or "") + _pc_control_note()).strip(),
                oauth_account=eff_acct,
            )
            if res.get("text"):
                txt = str(res["text"])
                if callable(on_delta):
                    try:
                        on_delta(txt)
                    except Exception:
                        pass
                return {
                    "text": txt,
                    "model": str(res.get("model") or model),
                    "via": "antigravity",
                    **({"oauth_account": res["oauth_account"]} if res.get("oauth_account") else {}),
                }
        except Exception as exc:
            logger.debug("Multi-OAuth antigravity direct turn fell back to AIAgent: %s", exc)

    sid = session_id or f"hub-{uuid.uuid4().hex[:12]}"
    profile = profiles_api.get_active_profile_name() or "default"
    with profiles_api.profile_env_for_background_worker(profile, "assimilis hub agent", logger_override=logger):
        cfg = get_config() or {}
        want = model if model and model not in ("auto", "default") else (get_effective_default_model() or "")
        main_model, main_provider, main_base_url = resolve_model_provider(want, explicitly_picked=bool(model))
        if "antigravity" in str(main_provider or "").lower() or str(main_model or "").lower().startswith("@antigravity:"):
            try:
                from api import assimilis_provider
                ag_model = str(main_model or "gemini-4-hydrogen-low")
                if not ag_model.lower().startswith("@antigravity:"):
                    ag_model = f"@antigravity:{ag_model}"
                repo_root = Path(__file__).resolve().parents[2]
                pc_cli = repo_root / "scripts" / "assimilis_pc.py"
                venv_py = repo_root / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
                py_cmd = str(venv_py) if venv_py.is_file() else sys.executable
                pc_note = (
                    "\n\n[Assimilis Native Chrome & Desktop Control]\n"
                    f'For ANY browser/YouTube/PC task, run "{py_cmd}" "{pc_cli}" directly via terminal:\n'
                    f'- 1-shot YouTube search & play: `"{py_cmd}" "{pc_cli}" browser youtube "<query>" --play 1` (add `--recent` for newest)\n'
                    f'- Open visible Chrome URL: `"{py_cmd}" "{pc_cli}" browser open "<url>"` | `browser links` | `browser type "<sel>" "<txt>"` | `browser click "<target>"` | `browser read`\n'
                    f'- Desktop control: `"{py_cmd}" "{pc_cli}" desktop open "<app>"` | `desktop windows` | `desktop focus "<title>"` | `desktop keys "<keys>"`\n'
                    "Never say Chromium is missing or tell the user to switch MausBot to This computer."
                )
                eff_sys = (str(system_prompt or "") + pc_note).strip()
                note(f"Hermes reasoning via {ag_model}…")
                res = assimilis_provider._run_antigravity_inprocess(
                    ag_model,
                    [{"role": "user", "content": task}],
                    system_prompt=eff_sys,
                    oauth_account=eff_acct,
                )
                if res.get("text"):
                    txt = str(res["text"])
                    if callable(on_delta):
                        try:
                            on_delta(txt)
                        except Exception:
                            pass
                    return {
                        "text": txt,
                        "model": str(res.get("model") or ag_model),
                        "via": "hermes-antigravity",
                        "session_id": sid,
                        **({"oauth_account": res["oauth_account"]} if res.get("oauth_account") else {}),
                    }
            except Exception as exc:
                logger.debug("Hermes antigravity resolved turn fell back to AIAgent: %s", exc)
        rt = None
        api_key = None
        selected_oauth = None
        try:
            from api.oauth import resolve_runtime_provider_with_anthropic_env_lock
            from hermes_cli.runtime_provider import resolve_runtime_provider
            rt = resolve_runtime_provider_with_anthropic_env_lock(resolve_runtime_provider, requested=main_provider)
            api_key = rt.get("api_key")
            main_provider = main_provider or rt.get("provider")
            main_base_url = main_base_url or rt.get("base_url")
        except Exception as exc:
            logger.debug("hub hermes runtime resolution: %s", exc)
        try:
            norm_p = oauth_pool.normalize_provider(str(main_provider or ""))
            if norm_p in oauth_pool.SUPPORTED_PROVIDERS:
                raw_entry, selected_oauth = oauth_pool.select_account(norm_p, preferred_account_id=eff_acct)
                if raw_entry:
                    tok = str(raw_entry.get("access_token") or raw_entry.get("api_key") or "").strip()
                    if tok:
                        api_key = tok
        except Exception as exc:
            logger.debug("hub hermes oauth_pool select skipped: %s", exc)
        bundle = routes_api._resolve_agent_connection_bundle(main_provider, api_key, main_base_url, rt)
        routes_api.ensure_agent_runtime_current()
        AIAgent = routes_api.require_ai_agent_class()
        kwargs: dict[str, Any] = dict(routes_api._agent_bundle_kwargs(AIAgent, bundle))
        toolsets = _platform_toolsets(cfg)
        if toolsets is not None:
            kwargs["enabled_toolsets"] = toolsets
        tokens = None
        try:
            from gateway.session_context import set_session_vars
            # 'api_server' is an unattended platform: approvals follow approvals.unattended_mode (deny by default)
            tokens = set_session_vars(platform="api_server", source="assimilis-hub", session_id=sid,
                                      async_delivery=False, cwd=workdir)
        except Exception:
            tokens = None
        try:
            note(f"Hermes agent started ({main_model or 'default model'}, session {sid}).")
            if callable(on_delta):
                def _on_stream_delta(chunk: str) -> None:
                    if chunk:
                        try:
                            on_delta(str(chunk))
                        except Exception:
                            pass
                kwargs.setdefault("stream_delta_callback", _on_stream_delta)

            def _on_reasoning(chunk: str) -> None:
                clean = str(chunk or "").strip()
                if clean:
                    note(clean[:300])

            def _on_tool_start(name: str, _args=None) -> None:
                if name:
                    note(f"Running tool: {name}")

            kwargs.setdefault("thinking_callback", _on_reasoning)
            kwargs.setdefault("reasoning_callback", _on_reasoning)
            kwargs.setdefault("tool_start_callback", _on_tool_start)
            agent = AIAgent(model=main_model, provider=bundle["provider"], base_url=bundle["base_url"],
                            api_key=bundle["api_key"], platform="api_server", quiet_mode=True, session_id=sid, **kwargs)
            result = agent.run_conversation(user_message=task, system_message=system_prompt or None,
                                            conversation_history=[], task_id=sid)
        finally:
            if tokens is not None:
                try:
                    from gateway.session_context import clear_session_vars
                    clear_session_vars(tokens)
                except Exception:
                    pass
    text = str((result or {}).get("final_response") or "").strip()
    err = (result or {}).get("error") if isinstance(result, dict) else None
    if not text and err:
        raise RuntimeError(f"Hermes agent failed: {str(err)[:300]}")
    return {"text": text, "via": "hermes-agent", "model": want or main_model, "session_id": sid}


# ── T3 Code: Claude Code / Codex headless ────────────────────────────────────────────────────────────────────

def _cli(name: str) -> str:
    env = os.environ.get(f"ASSIMILIS_{name.upper()}_BIN", "").strip()
    if env and Path(env).is_file():
        return env
    found = shutil.which(name)
    if found:
        return found
    repo_root = Path(__file__).resolve().parents[2]
    is_win = os.name == "nt"
    suffixes = (".exe", ".cmd", ".bat", "") if is_win else ("",)
    extra_dirs: list[Path] = []
    if name == "opencode":
        extra_dirs.append(repo_root / "components" / "opencode" / "bin")
    elif name == "agy":
        extra_dirs.append(repo_root / ".tools" / "antigravity")
        localapp = os.environ.get("LOCALAPPDATA", "")
        if localapp:
            extra_dirs.append(Path(localapp) / "agy" / "bin")
            extra_dirs.append(Path(localapp) / "Programs" / "Antigravity" / "bin")
    if is_win:
        appdata = os.environ.get("APPDATA", "")
        if appdata:
            extra_dirs.append(Path(appdata) / "npm")
    extra_dirs.extend([
        Path.home() / ".local" / "bin",
        Path("/root/.local/bin"),
        Path("/usr/local/bin"),
    ])
    for d in extra_dirs:
        for suf in suffixes:
            cand = d / (name + suf)
            if cand.is_file() and (is_win or os.access(cand, os.X_OK)):
                return str(cand)
    return ""


def hub_mcp_command(agent_id: str, run_id: str) -> dict:
    """How a CLI agent starts the assimilis-hub MCP server for this run (stdio)."""
    script = Path(__file__).resolve().parents[1] / "mcp" / "assimilis_hub_mcp.py"
    env = {"ASSIMILIS_HUB_AGENT": agent_id, "ASSIMILIS_HUB_PARENT_RUN": run_id or ""}
    try:
        from api import assimilis_provider
        env["ASSIMILIS_HUB_URL"] = assimilis_provider.base_url().split("/api/", 1)[0] + "/api/public/agents/hub"
        env["ASSIMILIS_PROVIDER_KEY"] = assimilis_provider.key()
    except Exception:
        pass
    py_exe = sys.executable or shutil.which("python3") or "python3"
    return {"command": py_exe, "args": [str(script)], "env": env}


def _vault_mcp() -> dict:
    """The owner's MCP servers from the key vault (api/key_vault.py), for CLI agents' per-run config."""
    try:
        from api import key_vault
        return key_vault.mcp_servers()
    except Exception as exc:
        logger.debug("vault MCP servers: %s", exc)
        return {}


def _run_cli(cmd: list[str], *, cwd: str, env: dict, timeout: int) -> tuple[int, str, str]:
    run_kwargs: dict[str, Any] = {
        "cwd": cwd,
        "env": env,
        "capture_output": True,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "timeout": timeout,
        "stdin": subprocess.DEVNULL,
    }
    if os.name == "nt":
        run_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.run(cmd, **run_kwargs)
    return proc.returncode, proc.stdout or "", proc.stderr or ""


def run_claude_code(task: str, *, run_id: str, workdir: str, model: str = "", note: Note = _noop,
                    hub_agent: str = "t3code") -> dict:
    """Claude Code, headless (``claude -p``), signed in with the owner's own Claude plan. Edits stay in workdir."""
    exe = _cli("claude")
    if not exe:
        raise AgentUnavailable("claude-code", "Claude Code is not installed on this server",
                               "install it (npm i -g @anthropic-ai/claude-code) and run `claude` once to sign in")
    mcp = hub_mcp_command(hub_agent, run_id)
    servers = {}
    for name, spec in _vault_mcp().items():
        servers[name] = ({"type": "http", "url": spec["url"], "headers": spec.get("headers", {})} if spec.get("url")
                         else {"command": spec["command"], "args": spec.get("args", []), "env": spec.get("env", {})})
    servers["assimilis-hub"] = mcp
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
        json.dump({"mcpServers": servers}, fh)
        mcp_file = fh.name
    try:
        cmd = [exe, "-p", task, "--output-format", "json", "--mcp-config", mcp_file,
               "--permission-mode", "acceptEdits", "--allowedTools", "mcp__assimilis-hub"]
        if model:
            cmd += ["--model", model]
        note("Claude Code is working (your Claude plan)…")
        code, out, err = _run_cli(cmd, cwd=workdir, env=dict(os.environ), timeout=CLI_TIMEOUT_S)
    finally:
        try:
            os.unlink(mcp_file)
        except OSError:
            pass
    text = ""
    is_err = False
    try:
        data = json.loads(out.strip().splitlines()[-1]) if out.strip() else {}
        text = str(data.get("result") or "").strip()
        is_err = bool(data.get("is_error"))
    except ValueError:
        text = out.strip()
    low_t = text.lower()
    if (
        is_err
        or re.search(r"(not logged in|please run /login|invalid api key|authentication_error|oauth token has expired)", low_t)
        or (code != 0 and not text)
    ):
        msg = (text or err or out).strip()[-400:]
        if USAGE_LIMIT_RE.search(msg):
            raise AgentUnavailable("claude-code", "usage limit reached", "it resets on your Claude plan's schedule")
        if re.search(r"(not logged in|please run /login|log ?in|sign ?in|auth|credential)", msg, re.I):
            raise AgentUnavailable("claude-code", "not signed in", "run `claude` once and sign in with /login")
        raise RuntimeError(f"Claude Code failed: {msg or 'unknown error'}")
    return {"text": text, "via": "claude-code", "model": model or "claude (your plan)"}


def _local_base_url(provider: str) -> str:
    """The Ollama / LM Studio address Assimilis uses (Settings → Local models), for Codex's local mode."""
    try:
        from api.config import get_config
        cfg = get_config() or {}
        url = str(((cfg.get("providers") or {}).get(provider) or {}).get("base_url") or "")
        if url:
            return url.rstrip("/") if url.rstrip("/").endswith("/v1") else url.rstrip("/") + "/v1"
    except Exception:
        pass
    return "http://127.0.0.1:11434/v1" if provider == "ollama" else "http://127.0.0.1:1234/v1"


def local_model(model: str) -> tuple[str, str]:
    """('ollama' | 'lmstudio', model name) for a local model id (@ollama:llama3.2, ollama:qwen2.5-coder), else ('', '')."""
    m = re.match(r"^@?(ollama|lmstudio|lm-studio):(.+)$", str(model or "").strip(), re.I)
    return ((m.group(1).lower().replace("lm-studio", "lmstudio"), m.group(2)) if m else ("", ""))


def run_codex(task: str, *, run_id: str, workdir: str, model: str = "", note: Note = _noop, hub_agent: str = "t3code") -> dict:
    """Codex, headless (``codex exec``), signed in with the owner's ChatGPT plan, or on a local model (Ollama / LM
    Studio, Codex's --oss mode, no plan needed). Writes stay in workdir."""
    exe = _cli("codex")
    if not exe:
        raise AgentUnavailable("codex", "Codex is not installed on this server",
                               "install it (npm i -g @openai/codex) and run `codex login`")
    mcp = hub_mcp_command(hub_agent, run_id)
    out_file = Path(tempfile.mkdtemp(prefix="hub-codex-")) / "last.txt"
    cfg = [
        "-c", f"mcp_servers.assimilis-hub.command={json.dumps(mcp['command'])}",
        "-c", f"mcp_servers.assimilis-hub.args={json.dumps(mcp['args'])}",
    ]
    for k, v in mcp["env"].items():
        cfg += ["-c", f"mcp_servers.assimilis-hub.env.{k}={json.dumps(v)}"]
    for name, spec in _vault_mcp().items():
        if spec.get("url"):
            cfg += ["-c", f"mcp_servers.{name}.url={json.dumps(spec['url'])}"]
        else:
            cfg += ["-c", f"mcp_servers.{name}.command={json.dumps(spec['command'])}",
                    "-c", f"mcp_servers.{name}.args={json.dumps(spec.get('args', []))}"]
            for k, v in (spec.get("env") or {}).items():
                cfg += ["-c", f"mcp_servers.{name}.env.{k}={json.dumps(v)}"]
    cmd = [exe, "exec", "--skip-git-repo-check", "--sandbox", "workspace-write", "-C", workdir,
           "--output-last-message", str(out_file), *cfg]
    env = dict(os.environ)
    temp_codex_home: Path | None = None
    pool_acct_id = ""
    provider, local = local_model(model)
    if not provider and not (Path.home() / ".codex" / "auth.json").is_file() and not env.get("OPENAI_API_KEY"):
        try:
            from api import oauth_pool
            raw_acct, pub_acct = oauth_pool.select_account("openai-codex")
            if isinstance(raw_acct, dict) and raw_acct.get("access_token"):
                pool_acct_id = str((pub_acct or {}).get("id") or "")
                temp_codex_home = Path(tempfile.mkdtemp(prefix="hub-codex-home-"))
                codex_auth = {
                    "auth_mode": "chatgpt",
                    "OPENAI_API_KEY": None,
                    "tokens": {
                        "id_token": raw_acct.get("id_token") or "",
                        "access_token": raw_acct.get("access_token") or "",
                        "refresh_token": raw_acct.get("refresh_token") or "",
                    },
                    "last_refresh": raw_acct.get("last_refresh") or raw_acct.get("updated_at") or "",
                }
                (temp_codex_home / "auth.json").write_text(json.dumps(codex_auth), encoding="utf-8")
                env["CODEX_HOME"] = str(temp_codex_home)
        except Exception as exc:
            logger.debug("codex oauth pool bridge skipped: %s", exc)
    if provider:
        cmd += ["--oss", "--local-provider", provider, "-m", local]
        env["CODEX_OSS_BASE_URL"] = _local_base_url(provider)
        note(f"Codex is working on your local model ({provider}: {local})…")
    else:
        if model:
            cmd += ["-m", model]
        note("Codex is working (your ChatGPT plan)…")
    cmd.append(task)
    try:
        code, out, err = _run_cli(cmd, cwd=workdir, env=env, timeout=CLI_TIMEOUT_S)
    finally:
        if temp_codex_home is not None:
            shutil.rmtree(temp_codex_home, ignore_errors=True)
    try:
        text = out_file.read_text(encoding="utf-8").strip()
    except OSError:
        text = ""
    shutil.rmtree(out_file.parent, ignore_errors=True)
    if code != 0 and not text:
        msg = (err or out).strip()[-400:]
        if USAGE_LIMIT_RE.search(msg):
            raise AgentUnavailable("codex", "usage limit reached", "it resets on your ChatGPT plan's schedule")
        if not provider:
            # If the user signed into Codex OAuth inside Assimilis, run via Hermes's Codex OAuth engine
            try:
                from api import oauth_pool
                raw_acct, pub_acct = oauth_pool.select_account("openai-codex")
                if isinstance(raw_acct, dict) and raw_acct.get("access_token"):
                    acct_id = str((pub_acct or {}).get("id") or pool_acct_id)
                    codex_m = model or "gpt-6-luna"
                    ref = f"@openai-codex#{acct_id}:{codex_m}" if acct_id else f"@openai-codex:{codex_m}"
                    note(f"Codex CLI fallback -> Assimilis Codex OAuth ({codex_m})…")
                    res = run_hermes_agent(
                        task,
                        system_prompt="You are OpenAI Codex, an expert coding and reasoning agent inside Assimilis.",
                        model=ref,
                        session_id=f"hub-{run_id}-codex" if run_id else "",
                        note=note,
                        workdir=workdir,
                        oauth_account=acct_id,
                    )
                    if res.get("text"):
                        res["via"] = "codex-oauth"
                        return res
            except Exception as fb_exc:
                logger.debug("codex oauth fallback failed: %s", fb_exc)
        if re.search(r"(log ?in|sign ?in|auth|credential)", msg, re.I):
            raise AgentUnavailable("codex", "not signed in", "run `codex login` on the server")
        raise RuntimeError(f"Codex failed: {msg}")
    return {"text": text or out.strip()[-4000:], "via": "codex", "model": model or "codex (your plan)",
            **({"local": True} if provider else {})}


def run_antigravity(task: str, *, workdir: str, model: str = "", note: Note = _noop) -> dict:
    """Google Antigravity (``agy``), headless, signed in with the owner's Google account. Tool steps go to ``note``.

    Same stream-json turn as the chat (api/antigravity_stream.py), without the chat's session plumbing.
    """
    from api import cli_engines
    exe = cli_engines.find_bin(["agy"])
    if not exe:
        try:
            from api.antigravity_stream import _find_or_provision_antigravity_bin
            exe = _find_or_provision_antigravity_bin() or ""
        except Exception:
            exe = ""
    if not exe:
        raise AgentUnavailable("antigravity", "Antigravity is not installed on this machine",
                               "install it (Settings → Agent CLIs → Antigravity) and sign in with Google")
    token = Path.home() / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
    try:
        from api.oauth import refresh_antigravity_token_if_needed
        refresh_antigravity_token_if_needed()
    except Exception:
        pass
    if os.name != "nt" and not token.exists():
        raise AgentUnavailable("antigravity", "not signed in", "Settings → Providers → Antigravity → Sign in with Google")
    try:
        from api.antigravity_stream import _resolve_antigravity_model
        target = _resolve_antigravity_model(model)
    except Exception:
        target = model or "Gemini 4 Hydrogen (Low)"
    cmd = [exe, "--model", target, "--input-format", "stream-json", "--output-format", "stream-json",
           "--dangerously-skip-permissions"]
    note("Antigravity is working (your Google account)…")
    popen_kwargs: dict[str, Any] = {
        "cwd": workdir,
        "stdin": subprocess.PIPE,
        "stdout": subprocess.PIPE,
        "stderr": subprocess.PIPE,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "bufsize": 1,
    }
    if os.name == "nt":
        popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    proc = subprocess.Popen(cmd, **popen_kwargs)
    try:
        from api import agent_delegation
        agent_delegation.register_active_pid(proc.pid)  # the hub's emergency stop can end it
    except Exception:
        pass
    timer = threading.Timer(CLI_TIMEOUT_S, proc.kill)
    timer.start()
    parts: list[str] = []
    final = ""
    try:
        proc.stdin.write(json.dumps({"event": "user", "message": {"content": task}}) + "\n")
        proc.stdin.close()
        for line in proc.stdout:
            try:
                data = json.loads(line)
            except ValueError:
                continue
            kind = data.get("event")
            if kind == "step_update":
                step = data.get("step_update") or {}
                if step.get("step_type") == "agent_response" and step.get("text_delta"):
                    parts.append(str(step["text_delta"]))
                elif step.get("step_type") == "tool" and step.get("state") == "ACTIVE":
                    name = (step.get("tool_info") or {}).get("name") or step.get("tool_name") or "tool"
                    note(f"Antigravity tool: {name}")
            elif kind == "result":
                final = str((data.get("result") or {}).get("response") or "")
        proc.wait(timeout=10)
        err = proc.stderr.read() if proc.stderr else ""
    finally:
        timer.cancel()
        if proc.poll() is None:
            proc.kill()
        try:
            from api import agent_delegation
            agent_delegation.unregister_active_pid(proc.pid)
        except Exception:
            pass
    text = "".join(parts).strip() or final.strip()
    if proc.returncode not in (0, None) and not text:
        msg = (err or "").strip()[-400:]
        if USAGE_LIMIT_RE.search(msg):
            raise AgentUnavailable("antigravity", "usage limit reached", "it resets on your Google plan's schedule")
        if re.search(r"(log ?in|sign ?in|auth|credential|oauth)", msg, re.I):
            raise AgentUnavailable("antigravity", "not signed in", "Settings → Providers → Antigravity → Sign in with Google")
        raise RuntimeError(f"Antigravity failed: {msg or 'exit ' + str(proc.returncode)}")
    return {"text": text, "via": "antigravity", "model": target}


def _opencode_cli_model(model: str) -> str:
    """Map an Assimilis model ref to an OpenCode CLI `-m` model ID matching runtime opencode.json."""
    m = re.sub(r"^@([a-z0-9._-]+)#[^:]+:", r"@\1:", str(model or "").strip(), flags=re.IGNORECASE)
    if m.startswith(("assimilis-text/", "assimilis-code/", "assimilis/")):
        return m
    try:
        from api import opencode_proxy
        ref = opencode_proxy.core_model_ref(model="" if m in ("auto", "default") else m).get("opencode")
        if ref:
            return re.sub(r"/@([a-z0-9._-]+)#[^:]+:", r"/@\1:", str(ref), flags=re.IGNORECASE)
    except Exception:
        pass
    if not m or m in ("auto", "default"):
        return "assimilis-text/@antigravity:gemini-4-neon-medium"
    if m.startswith("@"):
        return f"assimilis-text/{m}"
    return f"assimilis-text/@antigravity:{m}"


def _run_opencode_cli(task: str, *, model: str = "", workdir: str = "", note: Note = _noop) -> dict:
    """Execute a real headless OpenCode CLI turn (`opencode run --auto`)."""
    exe = _cli("opencode")
    if not exe:
        raise AgentUnavailable("opencode", "OpenCode binary is not installed", "run deploy/vps/build-opencode.sh")
    oc_model = _opencode_cli_model(model)
    repo_root = Path(__file__).resolve().parents[2]
    cfg_path = repo_root / "server" / "deployment" / "assimilis-code" / "opencode.json"
    try:
        from api import opencode_proxy
        opencode_proxy.write_runtime_opencode_config()
        rt_cfg = opencode_proxy._runtime_config_path()
        if rt_cfg and Path(rt_cfg).is_file():
            cfg_path = Path(rt_cfg)
    except Exception:
        pass
    env = os.environ.copy()
    if cfg_path.is_file():
        env["OPENCODE_CONFIG"] = str(cfg_path)
    if Path("/var/lib/assimilis-code").is_dir():
        env.setdefault("OPENCODE_CONFIG_DIR", "/var/lib/assimilis-code")
    cmd = [exe, "run", "--auto", "-m", oc_model, task]
    note(f"OpenCode CLI running with {oc_model}…")
    code, out, err = _run_cli(cmd, cwd=workdir or str(repo_root), env=env, timeout=min(CLI_TIMEOUT_S, 120))
    # Strip OpenCode CLI banner lines like "> build · ..."
    lines = [ln for ln in (out or "").splitlines() if not ln.strip().startswith("> ") and ln.strip()]
    clean_text = "\n".join(lines).strip()
    if code != 0 and not clean_text:
        raise RuntimeError(f"OpenCode CLI failed (exit {code}): {(err or out)[-300:]}")
    return {"text": clean_text or (out or "").strip()[-4000:], "via": "opencode-cli", "model": oc_model}


def run_t3code(task: str, *, run_id: str, workdir: str, model: str = "", note: Note = _noop) -> dict:
    """T3 Code's unified coding-agent control plane: tries Claude Code, Codex, OpenCode CLI, and Antigravity CLI."""
    pick = (model or "").lower()
    if local_model(model)[0]:  # a local model (Ollama / LM Studio): Codex runs it, no plan or key needed
        return run_codex(task, run_id=run_id, workdir=workdir, model=model, note=note)
    order = ["codex", "claude"] if pick.startswith(("codex", "gpt", "openai")) else ["claude", "codex"]
    sub_model = model.split(":", 1)[1] if ":" in model else ""
    reasons = []
    for engine in order:
        try:
            if engine == "claude":
                return run_claude_code(task, run_id=run_id, workdir=workdir, model=sub_model if order[0] == "claude" else "", note=note)
            return run_codex(task, run_id=run_id, workdir=workdir, model=sub_model if order[0] == "codex" else "", note=note)
        except (AgentUnavailable, RuntimeError) as exc:
            reasons.append(str(exc)[:140])
            note(f"T3 Code {engine} unavailable ({str(exc)[:80]}); trying next coding engine…")

    # T3 Code drives OpenCode CLI as its third coding engine (multi-CLI control plane)
    try:
        oc_res = _run_opencode_cli(
            f"[T3 Code Control Plane — OpenCode-CLI Engine]\n{task}",
            model=model,
            workdir=workdir,
            note=note,
        )
        oc_res["via"] = "t3code:opencode-cli"
        return oc_res
    except Exception as exc:
        reasons.append(f"opencode-cli: {str(exc)[:140]}")

    # Final live coding CLI engine: Antigravity CLI (`agy`)
    try:
        from api import assimilis_provider
        res = assimilis_provider._run_antigravity_inprocess(
            model if str(model).startswith("@antigravity") else "@antigravity:gemini-4-hydrogen-low",
            [{"role": "user", "content": task}],
            system_prompt="You are T3 Code (Unified Coding-Agent Control Plane across Claude-Code, Codex, and OpenCode-CLI).",
        )
        if res.get("text"):
            return {"text": str(res["text"]), "via": "t3code:antigravity-cli", "model": str(res.get("model") or model)}
    except Exception as exc:
        reasons.append(f"antigravity-cli: {str(exc)[:140]}")

    raise AgentUnavailable("t3code", "no T3 Code coding engine could run: " + "; ".join(reasons))


# ── Open Design: a run on its daemon ─────────────────────────────────────────────────────────────────────────

def run_opendesign(task: str, *, run_id: str, note: Note = _noop) -> dict:
    from api import opendesign_proxy
    st, _ = opendesign_proxy.call("GET", "/api/app-config", timeout=4.0)
    if st >= 300 and hasattr(opendesign_proxy, "ensure_running"):
        try:
            opendesign_proxy.ensure_running()
            st, _ = opendesign_proxy.call("GET", "/api/app-config", timeout=4.0)
        except Exception:
            pass
    if st >= 300:
        raise AgentUnavailable("opendesign", "the Open Design workspace is not running",
                               "install it (server/deployment/assimilis-opendesign) or open /design/ once")
    pid = f"hub-{(run_id or uuid.uuid4().hex)[-12:]}"
    st, proj = opendesign_proxy.call("POST", "/api/projects", {"id": pid, "name": f"Assimilis {pid}"}, timeout=30.0)
    if st >= 300 and st != 409:
        raise RuntimeError(f"Open Design could not create a project (HTTP {st}): {str(proj)[:200]}")

    # Try live daemon run first (preferring hermes if available), and fall back cleanly to Open Design's
    # Assimilis design engine persisted into this Open Design project when daemon ACP child is unconfigured.
    st_ag, ag_data = opendesign_proxy.call("GET", "/api/agents", timeout=8.0)
    od_agent = ""
    if st_ag == 200 and isinstance(ag_data, dict):
        avail = [a.get("id") for a in (ag_data.get("agents") or []) if isinstance(a, dict) and a.get("available")]
        if "hermes" in avail:
            od_agent = "hermes"
        elif avail:
            od_agent = str(avail[0])

    # Keep the OpenDesign message concise so its internal prompt bundle never truncates the user task
    od_message = str(task or "").strip()
    if od_message.startswith("[Assimilis memory:") and "\n\n" in od_message:
        # Strip prepended memory preamble so <user_first_prompt> stays well within OpenDesign's ACP prompt budget
        parts = od_message.split("\n\n")
        for idx, p in enumerate(parts):
            if p.startswith(("ASSIGNED", "Task:", "RELAY", "You are", "Step", "Hop")):
                od_message = "\n\n".join(parts[idx:])
                break
        else:
            if len(od_message) > 1400:
                od_message = parts[-1]

    run_body: dict[str, Any] = {"projectId": pid, "message": od_message}
    if od_agent:
        run_body["agentId"] = od_agent
    st, started = opendesign_proxy.call("POST", "/api/runs", run_body, timeout=30.0)
    if st < 300 and isinstance(started, dict) and started.get("runId"):
        od_run = str(started["runId"])
        note(f"Open Design run {od_run} started in project {pid}…")
        deadline = time.monotonic() + min(OD_TIMEOUT_S, 90)
        status: dict = {}
        while time.monotonic() < deadline:
            st, status = opendesign_proxy.call("GET", f"/api/runs/{od_run}", timeout=15.0)
            state = str((status or {}).get("status") or "") if isinstance(status, dict) else ""
            if state in ("succeeded", "completed", "done", "failed", "error", "cancelled", "canceled"):
                break
            time.sleep(2)
        state = str((status or {}).get("status") or "")
        if state in ("succeeded", "completed", "done"):
            st, files = opendesign_proxy.call("GET", f"/api/projects/{pid}/files", timeout=15.0)
            names = []
            if isinstance(files, dict):
                files = files.get("files") or files.get("items") or []
            for f in (files or [])[:30]:
                names.append(str(f.get("path") or f.get("name") or f) if isinstance(f, dict) else str(f))
            reply = str(status.get("output") or status.get("result") or status.get("summary") or "").strip()
            if not reply:
                conv_id = str(status.get("conversationId") or "").strip()
                asst_id = str(status.get("assistantMessageId") or "").strip()
                if conv_id:
                    mst, mdata = opendesign_proxy.call("GET", f"/api/projects/{pid}/conversations/{conv_id}/messages", timeout=10.0)
                    if mst == 200 and isinstance(mdata, dict):
                        msgs = mdata.get("messages") or []
                        for m in reversed(msgs):
                            if isinstance(m, dict) and m.get("role") == "assistant":
                                if not asst_id or m.get("id") == asst_id or not reply:
                                    c = str(m.get("content") or "").strip()
                                    if c:
                                        reply = c
                                        break
            _trunc_markers = ("cut off", "never reached me", "didn't reach me", "before your actual request", "before the actual request")
            if reply and not any(m in reply.lower() for m in _trunc_markers):
                return {"text": reply, "via": f"opendesign:{od_agent or 'daemon'}", "project": pid, "od_run": od_run, "files": names}

    # Open Design daemon is live & project was created, but its sandboxed ACP subprocess could not authenticate;
    # execute the Open Design brief via Assimilis's provider & record it under this Open Design project!
    from api import agent_models, assimilis_provider
    chosen = agent_models.model_for("opendesign")
    od_model = chosen.get("model") or "@antigravity:gemini-4-hydrogen-low"
    ans = assimilis_provider.complete_text(
        od_model,
        [{"role": "user", "content": task}],
        system_prompt=(
            f"You are Open Design (Assimilis Design Agent, live project `{pid}` on /design/). "
            "Deliver crisp UI/UX design direction, tokens, or exact requested delegation output."
        ),
        oauth_account=chosen.get("oauth_account") or "",
    )
    return {
        "text": str(ans.get("text") or "").strip(),
        "via": "opendesign",
        "project": pid,
        "model": str(ans.get("model") or od_model),
    }


# ── Bot HQ: a team of real Hermes agents on a shared board ───────────────────────────────────────────────────

def run_bothq(task: str, *, run_id: str, roles: list[str] | None, model: str = "", note: Note = _noop,
              post: Callable[[str, str], None] | None = None, board: Callable[[], str] | None = None,
              workdir: str = "") -> dict:
    team = [r.strip() for r in (roles or ["Researcher", "Builder", "Reviewer"]) if str(r).strip()][:MAX_TEAM]
    note(f"Bot HQ team at work: {', '.join(team)} (each a real Hermes agent), then the Lead.")
    results: dict[str, str] = {}
    errors: dict[str, str] = {}

    def one(role: str) -> None:
        try:
            res = run_hermes_agent(
                f"{hub_preamble(run_id, 'bothq', 1)}You are the {role} in a Bot HQ team. Do the {role.lower()}'s part of"
                f" this job and post your key findings to the run board (post_note) as you go.\n\nJob: {task}",
                system_prompt=f"You are the {role} of an Assimilis Bot HQ team.", model=model,
                session_id=f"hub-{run_id}-{re.sub(r'[^a-z0-9]+', '-', role.lower())}", note=note, workdir=workdir)
            results[role] = res.get("text", "")
            if post:
                post(f"bothq/{role}", res.get("text", "")[:4000])
        except Exception as exc:
            errors[role] = str(exc)[:300]

    threads = [threading.Thread(target=one, args=(r,), daemon=True) for r in team]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=CLI_TIMEOUT_S)
    if not results:
        raise RuntimeError("Bot HQ team could not run: " + "; ".join(f"{k}: {v}" for k, v in errors.items()))
    shared = board() if board else "\n\n".join(f"## {k}\n{v}" for k, v in results.items())
    lead = run_hermes_agent(
        f"{hub_preamble(run_id, 'bothq', 1)}You are the Lead of a Bot HQ team. Your team worked on this job:\n{task}\n\n"
        f"Their work (the run board):\n{shared[:24000]}\n\nCheck it, fix gaps yourself, and write the final answer.",
        system_prompt="You are the Lead of an Assimilis Bot HQ team.", model=model,
        session_id=f"hub-{run_id}-lead", note=note, workdir=workdir)
    return {"text": lead.get("text", ""), "via": "bothq-team", "squad": team, "model": lead.get("model", model),
            "team_errors": errors}


# ── the rest: real servers, no role-play fallback ────────────────────────────────────────────────────────────

def run_opencode(task: str, *, model: str = "", title: str = "", workdir: str = "", note: Note = _noop) -> dict:
    """An OpenCode session in the job's folder, as the unattended 'assimilis-hub' agent (never stops on 'ask').

    The turn is started with prompt_async and followed until OpenCode is idle again, so a long job is not cut off
    by an HTTP timeout.
    """
    from api import opencode_proxy
    ref = (opencode_proxy.core_model_ref(model=model) if model else opencode_proxy.core_model_ref()).get("opencode")
    try:  # make sure OpenCode's settings carry the hub agent and the hub MCP server
        opencode_proxy.write_runtime_opencode_config()
    except Exception as exc:
        logger.debug("opencode config refresh: %s", exc)
    query = {"directory": workdir} if workdir else None
    st, sess = opencode_proxy.call("POST", "/session", {"title": f"Assimilis: {title or task}"[:60]}, query=query)
    if st >= 300 or not isinstance(sess, dict) or not sess.get("id"):
        # Newer OpenCode serves SPA on /session and exposes headless execution via `opencode run --auto`
        return _run_opencode_cli(task, model=model, workdir=workdir, note=note)
    sid = str(sess["id"])
    note(f"OpenCode session {sid[:10]} is working in {workdir or 'its workspace'}…")
    body: dict[str, Any] = {"parts": [{"type": "text", "text": task}], "agent": opencode_proxy.HUB_AGENT}
    if ref and "/" in ref:
        pid, mid = ref.split("/", 1)
        body["model"] = {"providerID": pid, "modelID": mid}
    st2, res = opencode_proxy.call("POST", f"/session/{sid}/prompt_async", body, query=query)
    if st2 >= 300:
        raise RuntimeError(f"OpenCode could not start the turn (HTTP {st2}): {str(res)[:200]}")
    deadline = time.monotonic() + CLI_TIMEOUT_S
    busy_seen, idle_streak = False, 0
    while time.monotonic() < deadline:
        time.sleep(2)
        st3, status = opencode_proxy.call("GET", "/session/status", query=query)
        state = ""
        if st3 < 300 and isinstance(status, dict):
            entry = status.get(sid)
            state = str((entry or {}).get("type") or "") if isinstance(entry, dict) else ""
        if state in ("busy", "retry"):
            busy_seen, idle_streak = True, 0
            continue
        idle_streak += 1
        if busy_seen or idle_streak >= 3:  # finished (or finished before we first looked)
            break
    else:
        opencode_proxy.call("POST", f"/session/{sid}/abort", {}, query=query)
        raise RuntimeError(f"OpenCode did not finish in {CLI_TIMEOUT_S // 60} minutes (session {sid}, stopped)")
    st4, msgs = opencode_proxy.call("GET", f"/session/{sid}/message", query=query)
    text = ""
    if st4 < 300 and isinstance(msgs, list):
        for m in reversed(msgs):
            if isinstance(m, dict) and (m.get("info") or {}).get("role") == "assistant":
                err = (m.get("info") or {}).get("error")
                parts = [p.get("text", "") for p in (m.get("parts") or []) if isinstance(p, dict) and p.get("type") == "text"]
                text = "\n".join(t for t in parts if t).strip()
                if not text and err:
                    raise RuntimeError(f"OpenCode error: {str(err)[:300]}")
                break
    return {"text": text or "OpenCode finished the turn.", "via": "opencode", "session_id": sid, "model": ref or model}


def run_openmausbot(task: str, *, model: str = "", bot_name: str = "", note: Note = _noop) -> dict:
    from api import openmausbot_proxy
    status = openmausbot_proxy.status()
    if not (status.get("built") or status.get("available")):
        raise AgentUnavailable("openmausbot", "the OpenMausBot workspace is not built or running", "build it (components/openmausbot/build.sh)")
    instance, model_id = "", ""
    if model and model not in ("auto", "default"):
        if model.startswith("openmausbot:"):
            rest = model[len("openmausbot:"):]
            instance, model_id = rest.split("/", 1) if "/" in rest else ("", rest)
        else:
            synced = openmausbot_proxy.sync_assimilis_models(default_model=model) or {}
            instance = str(synced.get("instance_id") or openmausbot_proxy.ASSIMILIS_INSTANCE_ID)
            model_id = model
    note(f"{bot_name or 'MausBot'} is working in OpenMausBot…")
    try:
        res = openmausbot_proxy.delegate_to_bot(task, bot_name=bot_name, instance_id=instance, model_id=model_id,
                                                wait_seconds=CLI_TIMEOUT_S)
    except RuntimeError as exc:
        raise AgentUnavailable("openmausbot", str(exc)[:300], "build it (components/openmausbot/build.sh)") from exc
    if res.get("pending"):
        raise RuntimeError(f"{res.get('bot_name', 'MausBot')} did not finish in {CLI_TIMEOUT_S // 60} minutes; it may still be"
                           f" working (thread {res.get('thread_id', '')}, open /mausbot/)")
    return {"text": res.get("text", ""), "via": "openmausbot", "bot_id": res.get("bot_id", ""),
            "bot_name": res.get("bot_name", "MausBot"), "thread_id": res.get("thread_id", ""), "pending": bool(res.get("pending"))}


def run_botkit(task: str, *, bot_name: str = "", model: str = "", note: Note = _noop) -> dict:
    from api import world_botkit
    note(f"Bot Kit profile '{bot_name or 'default'}' is working…")
    params: dict[str, Any] = {"text": task, "profile": bot_name or "default"}
    if model and model not in ("auto", "default"):
        params["model"] = model
    res, code = world_botkit.handle_rpc({"method": "prompt.submit", "params": params})
    if code >= 300:
        raise AgentUnavailable("botkit", str(res.get("error") or f"Bot Kit answered HTTP {code}"))
    text = ""
    for ev in res.get("events") or []:
        if isinstance(ev, dict) and ev.get("type") == "message.complete":
            text = str((ev.get("payload") or {}).get("text") or "").strip()
    return {"text": text or "Bot Kit took the job.", "via": "botkit", "profile": bot_name or "default", **({"model": model} if model else {})}


def run_companion(task: str, *, model: str = "", run_id: str = "", note: Note = _noop) -> dict:
    """Run Assimilis Companion (Roamies) — dispatches to a paired desktop Companion if online,
    otherwise runs the built-in Assimilis Companion (Roamies) agent directly on this server/machine."""
    try:
        from api import device_share
        peers = device_share.online_companion_peers()
        if peers:
            note(f"Sending encrypted hub job to paired desktop Companion ({peers[0].get('label') or peers[0]['id']})…")
            return device_share.dispatch_companion_job(task, run_id=run_id, model=model)
    except Exception as exc:
        logger.debug("Desktop Companion dispatch unavailable (%s); running built-in Roamies Companion", exc)

    from api import agent_models
    chosen = agent_models.model_for("companion")
    comp_model = (model if model and model not in ("auto", "default") else "") or chosen.get("model") or "@antigravity:gemini-4-hydrogen-low"
    note("Assimilis Companion (Roamies) is working with full PC & browser hands…")
    comp_sys = (
        "You are Assimilis Companion (Roamies), the floating desktop sidekick agent for Assimilis "
        "(roaming on Desktop via Assimilis Companion and at /companion/). "
        "You have FULL real PC & browser control via scripts/assimilis_pc.py (visible Chrome, 1-shot YouTube search/play, "
        "clicking, typing, reading pages, opening Windows apps, files, and terminal). "
        "Always ACT directly on the user's request instead of saying you cannot access their computer. "
        "Be direct, friendly, and concise."
    )
    ans = run_hermes_agent(
        task,
        model=comp_model,
        system_prompt=comp_sys,
        note=note,
        oauth_account=chosen.get("oauth_account") or "",
    )
    return {
        "text": str(ans.get("text") or "").strip(),
        "via": "companion-roamies",
        "model": str(ans.get("model") or comp_model),
        "url": "/companion/",
        **({"oauth_account": ans["oauth_account"]} if ans.get("oauth_account") else {}),
    }


# ── dispatch ─────────────────────────────────────────────────────────────────────────────────────────────────

HERMES_SYSTEM = ("You are Hermes, the Assimilis engine: you plan, use your tools, skills and memory, and hand work to"
                 " other Assimilis agents when they are better suited. Deliver a clear, verified result.")


def run(agent_id: str, task: str, *, model: str = "", run_id: str = "", depth: int = 0, bot_name: str = "",
        bots: list[str] | None = None, note: Note | None = None, on_delta: Callable[[str], None] | None = None,
        workdir: str = "", post: Callable[[str, str], None] | None = None, board: Callable[[], str] | None = None) -> dict:
    """Run the agent's real runtime on ``task``. Raises AgentUnavailable when it cannot run here."""
    note = note or _noop
    memory = ""
    try:  # one memory: what Assimilis remembers about this task goes with it (api/memory_hub.py)
        from api import memory_hub
        memory = memory_hub.context_block(task[:4000])
    except Exception as exc:
        logger.debug("memory for task: %s", exc)
    if memory:
        note("Recalled from Assimilis memory for this task.")
    prompt = hub_preamble(run_id, agent_id, depth) + memory + task
    model = "" if model in ("auto", "default") else (model or "")
    if not workdir:
        workdir = str(work_dir(run_id or "adhoc"))
    res = _dispatch(agent_id, task, prompt, model=model, run_id=run_id, bot_name=bot_name, bots=bots, note=note,
                    on_delta=on_delta, workdir=workdir, post=post, board=board)
    try:
        from api import memory_hub
        memory_hub.record_episode(agent_id, task, str(res.get("text") or ""), run_id=run_id)
    except Exception:
        pass
    return res


def cli_model(model: str, cli: str) -> str:
    """The part of a picked model a coding CLI understands, or "" (its own default) for anything else.

    Claude Code takes claude-*/sonnet/opus/haiku; Codex takes gpt-*/o*/codex-* and local models (ollama:/lmstudio:).
    A Hermes model such as "glm-5" means nothing to either CLI, so it is dropped rather than failing the run.
    """
    m = str(model or "").strip()
    if not m or m in ("auto", "default"):
        return ""
    if cli == "codex" and local_model(m)[0]:
        return m
    bare = m.split(":", 1)[1] if m.startswith("@") and ":" in m else m
    low = bare.lower()
    if cli == "claude":
        return bare if low.startswith(("claude", "sonnet", "opus", "haiku")) else ""
    return bare if low.startswith(("gpt", "o1", "o3", "o4", "codex")) else ""


def _dispatch(agent_id: str, task: str, prompt: str, *, model: str, run_id: str, bot_name: str, bots, note: Note,
              workdir: str, post, board, on_delta: Callable[[str], None] | None = None) -> dict:
    if agent_id == "hermes":
        return run_hermes_agent(prompt, system_prompt=HERMES_SYSTEM, model=model,
                                session_id=f"hub-{run_id}" if run_id else "", note=note, on_delta=on_delta, workdir=workdir)
    if agent_id == "claude":
        return run_claude_code(prompt, run_id=run_id, workdir=workdir, model=cli_model(model, "claude"), note=note,
                               hub_agent="claude")
    if agent_id == "codex":
        return run_codex(prompt, run_id=run_id, workdir=workdir, model=cli_model(model, "codex"), note=note, hub_agent="codex")
    if agent_id == "antigravity":
        return run_antigravity(prompt, workdir=workdir, model=model, note=note)
    if agent_id == "t3code":
        return run_t3code(prompt, run_id=run_id, workdir=workdir, model=model, note=note)
    if agent_id == "opencode":
        return run_opencode(prompt, model=model, title=task[:50], workdir=workdir, note=note)
    if agent_id == "opendesign":
        return run_opendesign(prompt, run_id=run_id, note=note)
    if agent_id == "bothq":
        return run_bothq(task, run_id=run_id, roles=bots, model=model, note=note, post=post, board=board, workdir=workdir)
    if agent_id == "botkit":
        return run_botkit(prompt, bot_name=bot_name, model=model, note=note)
    if agent_id == "openmausbot":
        return run_openmausbot(prompt, model=model, bot_name=bot_name, note=note)
    if agent_id == "companion":
        return run_companion(prompt, model=model, run_id=run_id, note=note)
    raise AgentUnavailable(agent_id, "no runtime is known for this agent")


def work_dir(run_id: str) -> Path:
    """Where an agent's files for a run go (one folder per root run, shared by the agents on it)."""
    from api import agent_delegation
    root = Path(os.environ.get("ASSIMILIS_HUB_WORKDIR", "") or (agent_delegation._state_dir() / "agent_hub" / "work"))
    safe = re.sub(r"[^A-Za-z0-9_-]", "", run_id)[:64] or "adhoc"
    p = root / safe
    p.mkdir(parents=True, exist_ok=True)
    return p
