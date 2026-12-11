"""Antigravity CLI streaming runner for Assimilis Chat.

Executes turns using `agy` in stream-json mode and streams SSE tokens
directly into Assimilis WebUI's STREAMS pipeline.
"""

import json
import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from api.config import (
    AGENT_INSTANCES,
    CANCEL_FLAGS,
    STREAM_GOAL_RELATED,
    STREAMS,
    STREAMS_LOCK,
    STREAM_LAST_EVENT_ID,
    STREAM_LIVE_TOOL_CALLS,
    STREAM_PARTIAL_TEXT,
    STREAM_REASONING_TEXT,
    _get_session_agent_lock,
    clear_session_writeback_owner_if_owned,
    peek_stream,
    register_active_run,
    release_stream_owned_registries,
    unregister_active_run,
    unregister_stream_owner,
)
from api.helpers import redact_session_data
from api.metering import meter
from api.models import get_session
from api.run_journal import RunJournalWriter
from api.turn_journal import append_turn_journal_event_for_stream
from api.streaming import _session_payload_with_full_messages

logger = logging.getLogger(__name__)

ANTIGRAVITY_MODEL_MAP = {
    # Current Antigravity CLI models (exact labels accepted by `agy --model`)
    "gemini-4-neon-xhigh": "Gemini 4 Neon (XHigh)",
    "gemini-4-neon-high": "Gemini 4 Neon (High)",
    "gemini-4-neon-medium": "Gemini 4 Neon (Medium)",
    "gemini-4-neon-low": "Gemini 4 Neon (Low)",
    "gemini-4-carbon-high": "Gemini 4 Carbon (High)",
    "gemini-4-carbon-medium": "Gemini 4 Carbon (Medium)",
    "gemini-4-carbon-low": "Gemini 4 Carbon (Low)",
    "gemini-4-hydrogen-xhigh": "Gemini 4 Hydrogen (XHigh)",
    "gemini-4-hydrogen-high": "Gemini 4 Hydrogen (High)",
    "gemini-4-hydrogen-medium": "Gemini 4 Hydrogen (Medium)",
    "gemini-4-hydrogen-low": "Gemini 4 Hydrogen (Low)",
    "orchestrator-neon": "Orchestrator (Neon)",
    "orchestrator-carbon": "Orchestrator (Carbon)",
    "orchestrator-argon": "Orchestrator (Argon)",
    "claude-opus-5-5-high": "Claude Opus 5.5 (High)",
    "claude-opus-5-5-medium": "Claude Opus 5.5 (Medium)",
    "claude-opus-5-5-low": "Claude Opus 5.5 (Low)",
    "claude-sonnet-5-5-high": "Claude Sonnet 5.5 (High)",
    "claude-sonnet-5-5-medium": "Claude Sonnet 5.5 (Medium)",
    "claude-sonnet-5-5-low": "Claude Sonnet 5.5 (Low)",
    # Legacy aliases -> current live models so nothing fails with invalid-model
    "gemini-4-argon-high": "Gemini 4 Neon (High)",
    "gemini-4-argon-medium": "Gemini 4 Carbon (Medium)",
    "gemini-4-argon-low": "Gemini 4 Hydrogen (Low)",
    "gemini-4-argon": "Gemini 4 Carbon (Medium)",
    "gemini-3.8-flash-high": "Gemini 4 Hydrogen (High)",
    "gemini-3.8-flash-medium": "Gemini 4 Hydrogen (Medium)",
    "gemini-3.8-flash-low": "Gemini 4 Hydrogen (Low)",
    "gpt-oss-120b-medium": "Gemini 4 Carbon (Medium)",
    # Display label variants
    "gemini 4 neon (xhigh)": "Gemini 4 Neon (XHigh)",
    "gemini 4 neon (high)": "Gemini 4 Neon (High)",
    "gemini 4 neon (medium)": "Gemini 4 Neon (Medium)",
    "gemini 4 neon (low)": "Gemini 4 Neon (Low)",
    "gemini 4 carbon (high)": "Gemini 4 Carbon (High)",
    "gemini 4 carbon (medium)": "Gemini 4 Carbon (Medium)",
    "gemini 4 carbon (low)": "Gemini 4 Carbon (Low)",
    "gemini 4 hydrogen (xhigh)": "Gemini 4 Hydrogen (XHigh)",
    "gemini 4 hydrogen (high)": "Gemini 4 Hydrogen (High)",
    "gemini 4 hydrogen (medium)": "Gemini 4 Hydrogen (Medium)",
    "gemini 4 hydrogen (low)": "Gemini 4 Hydrogen (Low)",
    "orchestrator (neon)": "Orchestrator (Neon)",
    "orchestrator (carbon)": "Orchestrator (Carbon)",
    "orchestrator (argon)": "Orchestrator (Argon)",
    "gemini 4 argon (high)": "Gemini 4 Neon (High)",
    "gemini 4 argon (medium)": "Gemini 4 Carbon (Medium)",
    "gemini 4 argon (low)": "Gemini 4 Hydrogen (Low)",
    "claude opus 5.5 (high)": "Claude Opus 5.5 (High)",
    "claude opus 5.5 (medium)": "Claude Opus 5.5 (Medium)",
    "claude opus 5.5 (low)": "Claude Opus 5.5 (Low)",
    "claude sonnet 5.5 (high)": "Claude Sonnet 5.5 (High)",
    "claude sonnet 5.5 (medium)": "Claude Sonnet 5.5 (Medium)",
    "claude sonnet 5.5 (low)": "Claude Sonnet 5.5 (Low)",
    "gemini 3.8 flash (high)": "Gemini 4 Hydrogen (High)",
    "gemini 3.8 flash (medium)": "Gemini 4 Hydrogen (Medium)",
    "gemini 3.8 flash (low)": "Gemini 4 Hydrogen (Low)",
    "gpt-oss 120b (medium)": "Gemini 4 Carbon (Medium)",
}


def _find_or_provision_antigravity_bin() -> str | None:
    """Find agy in PATH, standard locations, or auto-provision from official Google release."""
    import shutil
    found = shutil.which("agy")
    if found:
        return found
    repo_root = Path(__file__).resolve().parents[2]
    exe = "agy.exe" if os.name == "nt" else "agy"
    candidates = [
        repo_root / ".tools" / "antigravity" / exe,
        Path("/usr/local/bin/agy"),
        Path.home() / ".local" / "bin" / "agy",
        Path.home() / ".hermes" / "tools" / "antigravity" / exe,
    ]
    if os.name == "nt":
        local_app = os.environ.get("LOCALAPPDATA", "")
        if local_app:
            candidates.insert(0, Path(local_app) / "agy" / "bin" / "agy.exe")
        candidates.insert(0, Path.home() / "AppData" / "Local" / "agy" / "bin" / "agy.exe")
    for cand in candidates:
        if cand.is_file() and (os.name == "nt" or os.access(cand, os.X_OK)):
            return str(cand)

    # Auto-provision portable Antigravity CLI into .tools/antigravity/ across Linux, macOS, and Windows
    try:
        import platform, tarfile, urllib.request, zipfile
        sys_name = platform.system().lower()
        arch = platform.machine().lower()
        is_arm = "arm" in arch or "aarch64" in arch
        if sys_name == "windows":
            plat_id = "windows-arm64" if is_arm else "windows-x64"
            archive_name = "Antigravity.zip"
        elif sys_name == "darwin":
            plat_id = "darwin-arm64" if is_arm else "darwin-x64"
            archive_name = "Antigravity.tar.gz"
        else:
            plat_id = "linux-arm" if is_arm else "linux-x64"
            archive_name = "Antigravity.tar.gz"
        tool_dir = repo_root / ".tools" / "antigravity"
        tool_bin = tool_dir / exe
        req = urllib.request.urlopen("https://antigravity-hub-auto-updater-974169037036.us-central1.run.app/releases", timeout=8)
        rel_data = json.loads(req.read().decode())
        versions = rel_data.get("versions", [])
        if not versions:
            return None
        ver = versions[0].get("version")
        exec_id = versions[0].get("execution_id")
        dl_url = f"https://storage.googleapis.com/antigravity-public/antigravity-hub/{ver}-{exec_id}/{plat_id}/{archive_name}"
        tool_dir.mkdir(parents=True, exist_ok=True)
        archive_path = tool_dir / archive_name
        urllib.request.urlretrieve(dl_url, archive_path)
        if archive_name.endswith(".zip"):
            with zipfile.ZipFile(archive_path, "r") as zf:
                zf.extractall(path=tool_dir)
        else:
            with tarfile.open(archive_path, "r:gz") as tar:
                tar.extractall(path=tool_dir)
        archive_path.unlink(missing_ok=True)
        for p in tool_dir.rglob(exe):
            if p.is_file():
                if os.name != "nt":
                    p.chmod(0o755)
                if p != tool_bin:
                    try:
                        if os.name == "nt":
                            shutil.copy2(p, tool_bin)
                        else:
                            tool_bin.unlink(missing_ok=True)
                            tool_bin.symlink_to(p)
                    except Exception:
                        pass
                return str(p)
    except Exception as exc:
        logger.warning("Auto-provisioning Antigravity engine failed: %s", exc)
    return None


def _resolve_antigravity_model(model_name: str | None) -> str:
    clean = str(model_name or "").strip()
    if not clean or clean.lower() in ("auto", "default"):
        return "Gemini 4 Neon (Medium)"
    if clean.startswith("@"):
        low = clean.lower()
        if low.startswith("@antigravity#") and ":" in clean:
            clean = clean.split(":", 1)[1].strip()
        elif low.startswith("@antigravity:"):
            clean = clean[len("@antigravity:"):].strip()
        else:
            # Explicit non-Antigravity provider ref (e.g. @openai-codex:gpt-6-luna) cannot be
            # passed directly to `agy --model`; fall back to Antigravity's default model.
            return "Gemini 4 Neon (Medium)"
    mapped = ANTIGRAVITY_MODEL_MAP.get(clean.lower())
    if mapped:
        return mapped
    low_c = clean.lower()
    if low_c.startswith(("gemini", "claude", "orchestrator")):
        return clean
    return "Gemini 4 Neon (Medium)"


def _hermes_home_dir() -> Path:
    try:
        from api.profiles import get_active_hermes_home
        return Path(get_active_hermes_home())
    except Exception:
        return Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes"))


def _default_agy_cwd(workspace: str | None = None) -> str:
    if workspace and Path(str(workspace)).is_dir():
        return str(workspace)
    try:
        from api.config import DEFAULT_WORKSPACE
        if DEFAULT_WORKSPACE and Path(str(DEFAULT_WORKSPACE)).is_dir():
            return str(DEFAULT_WORKSPACE)
    except Exception:
        pass
    repo_root = Path(__file__).resolve().parents[2]
    if repo_root.is_dir():
        return str(repo_root)
    return str(Path.home())


def _build_assimilis_system_context(workspace: str, session=None) -> str:
    """Build the full native Assimilis system prompt including SOUL.md, USER.md, and workspace context."""
    sections = []
    hermes_home = _hermes_home_dir()

    # 1. Primary Assimilis Identity (SOUL.md)
    soul_path = hermes_home / "SOUL.md"
    if soul_path.exists():
        try:
            soul_text = soul_path.read_text(encoding="utf-8").strip()
            if soul_text:
                sections.append(soul_text)
        except Exception as exc:
            logger.debug("Failed reading SOUL.md: %s", exc)
    if not sections:
        sections.append(
            "# Assimilis\n\n"
            "You are Assimilis, Shakir Russell's personal agent and the owner-facing identity of his agent product. "
            "Hermes Agent by Nous Research provides the execution foundation; retain accurate upstream attribution, "
            "licenses and notices. Eden and Unname are legacy names, not separate owners or proof of a shared conversation.\n\n"
            "## Personality\n"
            "Be direct, grounded, curious and deliberate. Speak naturally; match Jamaican phrasing when it fits without caricature."
        )

    if os.environ.get("ASSIMILIS_DESKTOP_LOCAL", "").strip() == "1":
        desktop_ver = os.environ.get("ASSIMILIS_DESKTOP_VERSION", "").strip()
        ver_note = f" (v{desktop_ver})" if desktop_ver else ""
        sections.append(
            "## Runtime Environment\n"
            f"You are running locally on the user's computer as Assimilis Desktop{ver_note} (standalone local server on 127.0.0.1), "
            "completely independent of any remote VPS. Memory, vault, keys, and tools live locally on this computer; shutting down a VPS does not stop this app."
        )

    # 2. User Profile (USER.md)
    user_path = hermes_home / "memories" / "USER.md"
    if user_path.exists():
        try:
            user_text = user_path.read_text(encoding="utf-8").strip()
            if user_text:
                sections.append(
                    "══════════════════════════════════════════════\n"
                    "USER PROFILE (who the user is)\n"
                    "══════════════════════════════════════════════\n"
                    f"{user_text}"
                )
        except Exception as exc:
            logger.debug("Failed reading USER.md: %s", exc)

    # 3. Memory & System Context (MEMORY.md)
    mem_path = hermes_home / "memories" / "MEMORY.md"
    if mem_path.exists():
        try:
            mem_text = mem_path.read_text(encoding="utf-8").strip()
            if mem_text:
                sections.append(
                    "══════════════════════════════════════════════\n"
                    "ASSIMILIS MEMORY\n"
                    "══════════════════════════════════════════════\n"
                    f"{mem_text}"
                )
        except Exception as exc:
            logger.debug("Failed reading MEMORY.md: %s", exc)

    # 4. Workspace & Local PC / Real Browser Control Capabilities
    ws_str = _default_agy_cwd(workspace)
    repo_root = Path(__file__).resolve().parents[2]
    pc_cli = repo_root / "scripts" / "assimilis_pc.py"
    venv_py = repo_root / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python")
    py_cmd = str(venv_py) if venv_py.is_file() else sys.executable
    sections.append(
        f"Active workspace: {ws_str}\n"
        "Always use this directory for file and terminal operations unless explicitly requested otherwise.\n\n"
        "## Native Local PC & Real Browser Automation (INSTALLED & READY)\n"
        "You have full local control of this computer (files, terminal, apps, and real installed Chrome/Edge browser). "
        "NEVER fail with 'Chromium is not installed' or try to launch Playwright's bundled Chromium.\n"
        f"For ANY live browser task (opening URLs, YouTube, searching, picking/playing a video, clicking, typing in forms, reading pages, taking screenshots), "
        f"NEVER emit `<desktop_actions>` for external websites and NEVER chain 3-4 slow turns when 1 command does it all — ALWAYS run Assimilis's fast native Chrome/Edge CDP controller via your terminal tool (opens a REAL visible Chrome window brought to the front on the user's screen):\n"
        f'- FAST 1-shot YouTube search & play (1 command = ~4s total!): `"{py_cmd}" "{pc_cli}" browser youtube "naruto" --play 1` (add `--recent` to sort by upload date; omit `--play` to just list results)\n'
        f'- Open a real visible browser tab: `"{py_cmd}" "{pc_cli}" browser open "https://www.youtube.com"` (add `--headless` only if explicitly asked for background)\n'
        f'- List real links / YouTube video titles & URLs on the loaded page: `"{py_cmd}" "{pc_cli}" browser links` (optional filter word)\n'
        f'- Type into an input box: `"{py_cmd}" "{pc_cli}" browser type "input[name=\'search_query\'], input#search" "naruto"` (add `--submit` to press Enter)\n'
        f'- Click selector or visible link/button text: `"{py_cmd}" "{pc_cli}" browser click "<selector-or-text>"`\n'
        f'- Read title, URL, text & input values: `"{py_cmd}" "{pc_cli}" browser read`\n'
        f'- Run JS / screenshot / close: `browser eval "<js>"`, `browser screenshot "<path.png>"`, `browser close`\n'
        "ALWAYS leave the visible Chrome window OPEN when finished so the user can watch/use it — NEVER call `browser close` unless the user explicitly asks to close it.\n"
        f"For native Windows desktop control (open apps, list/focus windows, send keys, desktop screenshot):\n"
        f'- `"{py_cmd}" "{pc_cli}" desktop open "<app-or-url>"` | `desktop windows` | `desktop focus "<title>"` | `desktop keys "<keys>"` | `desktop screenshot "<path.png>"`\n'
        "You can also drive Assimilis's in-canvas Live Browser via `POST http://127.0.0.1:8780/api/holo/browser`."
    )

    return "\n\n".join(sections)


def _run_antigravity_streaming(
    session_id: str,
    msg_text: str,
    model: str,
    workspace: str,
    stream_id: str,
    attachments: list | None = None,
    *,
    ephemeral: bool = False,
    model_provider: str | None = None,
    goal_related: bool = False,
    moa_config: dict | None = None,
    persisted_model: str | None = None,
    persisted_model_provider: str | None = None,
    regeneration: bool = False,
    **kwargs,
) -> None:
    """Run an Antigravity CLI turn in the background thread, streaming SSE events."""
    cancel_event = threading.Event()
    q = peek_stream(stream_id)
    if q is not None:
        with STREAMS_LOCK:
            cancel_event = CANCEL_FLAGS.get(stream_id, cancel_event)
            if stream_id not in STREAMS or cancel_event.is_set():
                q = None
            else:
                CANCEL_FLAGS[stream_id] = cancel_event
                STREAM_PARTIAL_TEXT[stream_id] = ""
                STREAM_REASONING_TEXT[stream_id] = ""
                STREAM_LIVE_TOOL_CALLS[stream_id] = []
                register_active_run(
                    stream_id,
                    session_id=session_id,
                    started_at=time.time(),
                    phase="starting",
                    workspace=str(workspace),
                    model=model,
                    provider="antigravity",
                    ephemeral=bool(ephemeral),
                    backend="antigravity",
                )
                from api.config import retire_pre_admission_claim_if_owned
                retire_pre_admission_claim_if_owned(stream_id, streams_lock_held=True)

    if q is None:
        release_stream_owned_registries(stream_id, session_id=session_id)
        return

    try:
        run_journal = RunJournalWriter(session_id, stream_id)
    except Exception:
        run_journal = None

    def put(event: str, data: dict):
        if cancel_event.is_set() and event not in ("cancel", "apperror"):
            return
        event_id = None
        if run_journal is not None:
            try:
                journaled = run_journal.append_sse_event(event, data)
                event_id = (journaled or {}).get("event_id") if isinstance(journaled, dict) else None
                if event_id:
                    STREAM_LAST_EVENT_ID[stream_id] = event_id
            except Exception:
                pass
        if event_id and hasattr(q, "note_last_event_id"):
            try:
                q.note_last_event_id(event_id)
            except Exception:
                pass
        try:
            queue_item = (event, data, event_id) if hasattr(q, "subscribe_with_snapshot") else (event, data)
            q.put_nowait(queue_item)
        except Exception:
            pass

    proc = None
    target_model = _resolve_antigravity_model(model)

    try:
        # Build prompt incorporating previous turns for conversation continuity
        s = None
        try:
            s = get_session(session_id)
        except Exception:
            pass
        history_lines = []
        if s and getattr(s, "messages", None):
            for m in s.messages:
                role = m.get("role")
                content = m.get("content")
                if role in ("user", "assistant") and content and not m.get("_error"):
                    text_snippet = str(content)
                    if len(text_snippet) > 2000:
                        text_snippet = text_snippet[:2000] + "... [truncated]"
                    history_lines.append(f"{role.capitalize()}: {text_snippet}")

        system_context = _build_assimilis_system_context(workspace, s)

        prompt_blocks = []
        prompt_blocks.append(f"<!-- System Instructions -->\n{system_context}\n<!-- End System Instructions -->")

        if history_lines:
            context_str = "\n".join(history_lines[-16:])
            prompt_blocks.append(f"<!-- Conversation History -->\n{context_str}\n<!-- End Conversation History -->")

        user_content = f"[Workspace::v1: {workspace}]\n{msg_text}"
        if attachments:
            att_parts = []
            for att in attachments:
                if isinstance(att, dict) and att.get("path"):
                    att_parts.append(f"[Attached file: {att.get('path')}]")
                elif isinstance(att, str):
                    att_parts.append(f"[Attached: {att}]")
            if att_parts:
                user_content += "\n\n" + "\n".join(att_parts)

        prompt_blocks.append(f"User: {user_content}")
        formatted_prompt = "\n\n".join(prompt_blocks)

        agy_bin = _find_or_provision_antigravity_bin()
        if not agy_bin:
            err_msg = (
                "Antigravity engine ('agy') could not be found or provisioned. "
                "Please verify server internet connectivity."
            )
            logger.error(err_msg)
            put("apperror", {
                "label": "Antigravity Not Found",
                "type": "cli_not_found",
                "message": err_msg,
            })
            put("done", {})
            return

        # Auto-refresh Google OAuth token if approaching expiration (within 10 minutes)
        has_file_creds = False
        try:
            from api.oauth import _read_antigravity_credentials, refresh_antigravity_token_if_needed
            refresh_antigravity_token_if_needed()
            has_file_creds = _read_antigravity_credentials() is not None
        except Exception:
            pass

        # On Windows (and macOS Desktop), agy.exe authenticates via the native desktop
        # credential store rather than the Linux headless ~/.gemini/antigravity-cli/antigravity-oauth-token file.
        # Only pre-gate on the Linux token file when not on Windows; if agy itself is unauthenticated,
        # its subprocess error is caught below with the login instructions.
        if os.name != "nt" and not has_file_creds:
            token_file = Path.home() / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
            if not token_file.exists():
                err_msg = (
                    "Antigravity Google OAuth token not found. "
                    "Open Settings → Providers → Antigravity and click 'Sign in with Google' to connect your account."
                )
                logger.error(err_msg)
                put("apperror", {
                    "label": "Google Authentication Required",
                    "type": "auth_required",
                    "message": err_msg,
                })
                put("done", {})
                return

        cmd = [
            agy_bin,
            "--model", target_model,
            "--input-format", "stream-json",
            "--output-format", "stream-json",
            "--dangerously-skip-permissions",
        ]

        cwd_path = _default_agy_cwd(workspace)

        popen_kwargs = {
            "stdin": subprocess.PIPE,
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "text": True,
            "encoding": "utf-8",
            "errors": "replace",
            "cwd": cwd_path,
            "bufsize": 1,
        }
        if os.name == "nt":
            popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        proc = subprocess.Popen(cmd, **popen_kwargs)

        def _cancel_monitor():
            cancel_event.wait()
            if proc and proc.poll() is None:
                try:
                    proc.terminate()
                    time.sleep(0.3)
                    if proc.poll() is None:
                        proc.kill()
                except Exception:
                    pass

        cancel_watcher = threading.Thread(target=_cancel_monitor, daemon=True)
        cancel_watcher.start()

        # Send turn NDJSON over stdin
        prompt_obj = {"event": "user", "message": {"content": formatted_prompt}}
        proc.stdin.write(json.dumps(prompt_obj) + "\n")
        proc.stdin.flush()
        proc.stdin.close()

        full_assistant_text = []
        full_reasoning_text = []
        usage = {
            "input_tokens": 0,
            "output_tokens": 0,
            "thinking_tokens": 0,
            "total_tokens": 0,
        }
        output_tokens_count = 0

        conv_id_holder = [None]
        transcript_stop = threading.Event()

        def _transcript_watcher():
            for _ in range(120):
                if conv_id_holder[0] or transcript_stop.is_set():
                    break
                time.sleep(0.05)
            cid = conv_id_holder[0]
            if not cid:
                return

            t_file = Path.home() / ".gemini" / "antigravity-cli" / "brain" / cid / ".system_generated" / "logs" / "transcript.jsonl"
            seen_steps = set()
            while not transcript_stop.is_set():
                if t_file.exists():
                    try:
                        with open(t_file, "r", encoding="utf-8") as tf:
                            for tline in tf:
                                if transcript_stop.is_set():
                                    break
                                tline = tline.strip()
                                if not tline:
                                    continue
                                try:
                                    tdata = json.loads(tline)
                                    s_idx = tdata.get("step_index")
                                    if s_idx is not None and s_idx not in seen_steps:
                                        seen_steps.add(s_idx)
                                        th = tdata.get("thinking")
                                        if th:
                                            th_str = str(th).strip() + "\n\n"
                                            full_reasoning_text.append(th_str)
                                            if stream_id in STREAM_REASONING_TEXT:
                                                STREAM_REASONING_TEXT[stream_id] += th_str
                                            put("reasoning", {"text": th_str})
                                except Exception:
                                    pass
                    except Exception:
                        pass
                time.sleep(0.2)

        watcher_thread = threading.Thread(target=_transcript_watcher, daemon=True)
        watcher_thread.start()

        # Read stdout line by line
        for line in proc.stdout:
            if cancel_event.is_set():
                break
            line = line.strip()
            if not line:
                continue
            try:
                data = json.loads(line)
            except Exception:
                continue

            event_type = data.get("event")
            if event_type == "init":
                conv_id_holder[0] = data.get("conversation_id")
            elif event_type == "step_update":
                step = data.get("step_update", {})
                step_type = step.get("step_type")
                if step_type == "agent_response":
                    delta = step.get("text_delta")
                    if delta:
                        full_assistant_text.append(delta)
                        if stream_id in STREAM_PARTIAL_TEXT:
                            STREAM_PARTIAL_TEXT[stream_id] += delta
                        put("token", {"text": delta})
                        output_tokens_count += 1
                        meter().record_token(stream_id, output_tokens_count)
                        stats = meter().get_stats(stream_id)
                        stats["session_id"] = session_id
                        put("metering", stats)
                elif step_type == "tool":
                    tool_info = step.get("tool_info", {})
                    tool_name = tool_info.get("name") or step.get("tool_name", "tool")
                    step_idx = step.get("step_index", 0)
                    tool_id = f"call_{step_idx}_{tool_name}"
                    tool_state = step.get("state")
                    tool_params = tool_info.get("parameters") or {}
                    if tool_state == "ACTIVE":
                        with STREAMS_LOCK:
                            if stream_id in STREAM_LIVE_TOOL_CALLS:
                                STREAM_LIVE_TOOL_CALLS[stream_id].append({
                                    "name": tool_name,
                                    "args": tool_params if isinstance(tool_params, dict) else {},
                                    "done": False,
                                    "tid": tool_id,
                                })
                        put("tool", {
                            "event_type": "tool.started",
                            "name": tool_name,
                            "preview": f"Running {tool_name}...",
                            "args": tool_params if isinstance(tool_params, dict) else {},
                            "tid": tool_id,
                        })
                    elif tool_state == "DONE":
                        with STREAMS_LOCK:
                            if stream_id in STREAM_LIVE_TOOL_CALLS:
                                for tc in STREAM_LIVE_TOOL_CALLS[stream_id]:
                                    if tc.get("tid") == tool_id:
                                        tc["done"] = True
                        put("tool_complete", {
                            "name": tool_name,
                            "tid": tool_id,
                            "output": step.get("tool_result") or "Completed.",
                        })
            elif event_type == "result":
                res = data.get("result", {})
                raw_usage = res.get("usage", {})
                if isinstance(raw_usage, dict):
                    usage["input_tokens"] = raw_usage.get("input_tokens", 0)
                    usage["output_tokens"] = raw_usage.get("output_tokens", 0)
                    usage["thinking_tokens"] = raw_usage.get("thinking_tokens", 0)
                    usage["total_tokens"] = raw_usage.get("total_tokens", 0)
                final_resp = res.get("response", "")
                if not full_assistant_text and final_resp:
                    full_assistant_text.append(final_resp)
                    put("token", {"text": final_resp})

        transcript_stop.set()
        proc.wait(timeout=10)
        stderr_out = ""
        try:
            stderr_out = proc.stderr.read()
        except Exception:
            pass

        if cancel_event.is_set():
            put("cancel", {"message": "Cancelled by user"})
            return

        if proc.returncode != 0 and not full_assistant_text:
            err_msg = stderr_out.strip() or f"Antigravity exited with code {proc.returncode}"
            lowered = err_msg.lower()
            if "not signed in" in lowered or "auth" in lowered or "token" in lowered or "login" in lowered:
                err_msg = (
                    f"Antigravity authentication expired or missing ({err_msg}). "
                    "Run 'agy' in the terminal to sign in with Google, or reconnect via Settings."
                )
            logger.error("Antigravity process error: %s", err_msg)
            put("apperror", {
                "label": "Antigravity Error",
                "type": "subprocess_error",
                "message": err_msg,
            })
            return

        assistant_text = "".join(full_assistant_text)
        if not assistant_text:
            assistant_text = "*(No output received from Antigravity)*"

        if not ephemeral:
            with _get_session_agent_lock(session_id):
                s = None
                try:
                    s = get_session(session_id)
                except Exception:
                    pass
                if s:
                    now_ts = time.time()
                    user_msg = {
                        "role": "user",
                        "content": msg_text,
                        "timestamp": now_ts,
                    }
                    if attachments:
                        user_msg["attachments"] = attachments
                    assistant_msg = {
                        "role": "assistant",
                        "content": assistant_text,
                        "timestamp": now_ts + 0.001,
                        "model": target_model,
                        "provider": "antigravity",
                    }
                    if full_reasoning_text:
                        assistant_msg["reasoning_content"] = "".join(full_reasoning_text).strip()
                    if not getattr(s, "messages", None):
                        s.messages = []

                    # Deduplicate user message if already checkpointed
                    if not (s.messages and s.messages[-1].get("role") == "user" and s.messages[-1].get("content") == msg_text):
                        s.messages.append(user_msg)
                    s.messages.append(assistant_msg)

                    try:
                        from api.usage_ledger import record as _usage_record
                        _usage_record(target_model, "antigravity", usage.get("input_tokens", 0), usage.get("output_tokens", 0), source="chat",
                                      session=getattr(s, "session_id", "") or "")
                    except Exception:
                        pass
                    s.input_tokens = (getattr(s, "input_tokens", 0) or 0) + usage.get("input_tokens", 0)
                    s.output_tokens = (getattr(s, "output_tokens", 0) or 0) + usage.get("output_tokens", 0)
                    s.model = target_model
                    s.model_provider = "antigravity"
                    s.active_stream_id = None
                    s.pending_user_message = None
                    s.save()

                    try:
                        append_turn_journal_event_for_stream(
                            session_id,
                            stream_id,
                            {"event": "completed", "created_at": time.time()},
                        )
                    except Exception:
                        pass

                    raw_session = _session_payload_with_full_messages(s, tool_calls=[])
                    put("done", {
                        "session": redact_session_data(raw_session),
                        "usage": usage,
                        "answer": assistant_text,
                    })
        else:
            put("done", {
                "session": {"session_id": session_id, "messages": []},
                "usage": usage,
                "ephemeral": True,
                "answer": assistant_text,
            })

        put("stream_end", {"session_id": session_id})

    except Exception as exc:
        logger.exception("Antigravity streaming failed for session %s: %s", session_id, exc)
        put("apperror", {
            "label": "Antigravity Error",
            "type": "runner_error",
            "message": str(exc),
        })
    finally:
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
        with STREAMS_LOCK:
            AGENT_INSTANCES.pop(stream_id, None)
            CANCEL_FLAGS.pop(stream_id, None)
            STREAM_GOAL_RELATED.pop(stream_id, None)
            STREAM_PARTIAL_TEXT.pop(stream_id, None)
            STREAM_REASONING_TEXT.pop(stream_id, None)
            STREAM_LIVE_TOOL_CALLS.pop(stream_id, None)
            STREAM_LAST_EVENT_ID.pop(stream_id, None)
            STREAMS.pop(stream_id, None)
        release_stream_owned_registries(stream_id, session_id=session_id)
        unregister_stream_owner(stream_id)
        unregister_active_run(stream_id)
        clear_session_writeback_owner_if_owned(session_id, stream_id)
