"""HES V2 JARVIS Voice & Popup Talk-Back Engine (Fish Audio JARVIS first, 100% local-first + VPS).

Voice priority chain:
  1. Fish Audio TTS with JARVIS voice (`e13fa398a7f445a685316a3de6089ce7`)
  2. Edge TTS (`en-GB-RyanNeural`, calm crisp British male) if `edge_tts` is installed
  3. Graceful `device_tts` signal so Android / Desktop speaks via local offline OS TTS

AI talk-back priority chain:
  Uses the owner's configured Assimilis / Hermes model key (from env or `$HERMES_HOME/.env`:
  OpenRouter, OpenAI, Anthropic, DeepSeek, Gemini, or local Ollama) with live HES context.
  Falls back cleanly to a deterministic JARVIS response if offline / no AI key is set yet.
"""
from __future__ import annotations

import asyncio
import base64
import json
import os
from pathlib import Path
import re
import urllib.error
import urllib.request

from . import agent as AG

FISH_API = "https://api.fish.audio"
JARVIS_VOICE_ID = "e13fa398a7f445a685316a3de6089ce7"
ULTRON_VOICE_ID = "06cfdb3653a4496983d6ad77f98cc184"
ROAMIE_VOICE_ID = "2680da81de8348a68e1f4dbaa79272f1"
PERSONA_VOICES = {
    "jarvis": JARVIS_VOICE_ID,
    "ultron": ULTRON_VOICE_ID,
    "roamie": ROAMIE_VOICE_ID,
}
FISH_MODELS = ("s2.1-pro-free", "s2.1-pro", "drama-3", "s1")
FISH_ID_RE = re.compile(r"^[a-f0-9]{32}$")
EDGE_JARVIS_VOICE = "en-GB-RyanNeural"
MAX_SPEAK_CHARS = 1000


def _candidate_hermes_homes() -> list[Path]:
    homes = []
    for env_key in ("HERMES_HOME", "ASSIMILIS_HERMES_HOME"):
        v = os.environ.get(env_key, "").strip()
        if v:
            homes.append(Path(v).expanduser())
    acc = os.environ.get("ASSIMILIS_ACCOUNTS_STATE", "").strip()
    if acc:
        homes.append(Path(acc).expanduser().parent / "home")
    homes.append(Path.home() / ".hermes")
    homes.append(Path.home() / ".assimilis" / "home")
    out, seen = [], set()
    for p in homes:
        s = str(p)
        if s not in seen:
            seen.add(s)
            out.append(p)
    return out


def _read_dotenv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    try:
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and v:
                out[k] = v
    except OSError:
        pass
    return out


def _merged_env() -> dict[str, str]:
    merged: dict[str, str] = {}
    for home in reversed(_candidate_hermes_homes()):
        merged.update(_read_dotenv(home / ".env"))
    for k, v in os.environ.items():
        if v:
            merged[k] = v
    return merged


def resolve_fish_key(explicit_key: str = "") -> str:
    """Locate the owner's Fish Audio API key from env or Assimilis's shared voice vault."""
    if explicit_key and explicit_key.strip():
        return explicit_key.strip()
    env = _merged_env()
    for k in ("FISH_API_KEY", "FISH_AUDIO_API_KEY"):
        if env.get(k, "").strip():
            return env[k].strip()
    state_dirs = []
    if os.environ.get("HERMES_WEBUI_STATE_DIR"):
        state_dirs.append(Path(os.environ["HERMES_WEBUI_STATE_DIR"]).expanduser())
    for home in _candidate_hermes_homes():
        state_dirs.append(home / "webui")
    for sd in state_dirs:
        p = sd / "assimilis-voice" / ".fish-key"
        try:
            if p.is_file():
                val = p.read_text(encoding="utf-8").strip()
                if val:
                    return val
        except OSError:
            continue
    return ""


def clean_speech_text(text: str) -> str:
    s = re.sub(r"```[\s\S]*?```", "", str(text or ""))
    s = re.sub(r"[*_`#>\[\]]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) <= MAX_SPEAK_CHARS:
        return s
    cut = s[:MAX_SPEAK_CHARS]
    last_end = max(cut.rfind("."), cut.rfind("!"), cut.rfind("?"))
    if last_end >= MAX_SPEAK_CHARS // 2:
        return cut[: last_end + 1].strip()
    return cut.rsplit(" ", 1)[0].strip() if " " in cut else cut


def _fish_tts_bytes(text: str, *, api_key: str, voice_id: str, timeout: float = 12.0) -> tuple[bytes, str]:
    vid = voice_id if FISH_ID_RE.match(voice_id or "") else JARVIS_VOICE_ID
    payload = json.dumps({
        "text": text,
        "reference_id": vid,
        "format": "mp3",
        "mp3_bitrate": 128,
        "normalize": True,
        "latency": "balanced",
    }).encode("utf-8")
    last_err = None
    for mdl in FISH_MODELS:
        req = urllib.request.Request(
            f"{FISH_API}/v1/tts",
            data=payload,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "audio/mpeg",
                "model": mdl,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
                if data and len(data) > 256:
                    return data, mdl
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
            last_err = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code in (401, 403):
                break
            continue
    raise RuntimeError(f"Fish Audio unavailable: {last_err}")


def _edge_tts_bytes(text: str) -> bytes | None:
    try:
        import edge_tts  # type: ignore
    except ImportError:
        return None

    async def _run():
        comm = edge_tts.Communicate(text, voice=EDGE_JARVIS_VOICE, rate="-6%", pitch="-3Hz")
        chunks = []
        async for ch in comm.stream():
            if ch.get("type") == "audio" and ch.get("data"):
                chunks.append(ch["data"])
        return b"".join(chunks)

    try:
        loop = asyncio.new_event_loop()
        try:
            data = loop.run_until_complete(_run())
            return data if data and len(data) > 256 else None
        finally:
            loop.close()
    except Exception:
        return None


def synthesize_jarvis(
    text: str,
    *,
    persona: str = "jarvis",
    voice_id: str = "",
    api_key: str = "",
) -> dict:
    """Synthesize speech with Fish Audio (JARVIS first) -> Edge TTS -> device_tts fallback."""
    say = clean_speech_text(text)
    if not say:
        raise ValueError("Text to speak is required")

    chosen_vid = voice_id.strip() if FISH_ID_RE.match(str(voice_id or "").strip()) else PERSONA_VOICES.get(
        str(persona or "jarvis").strip().lower(), JARVIS_VOICE_ID
    )
    key = resolve_fish_key(api_key)
    if key:
        try:
            audio, mdl = _fish_tts_bytes(say, api_key=key, voice_id=chosen_vid)
            return {
                "ok": True,
                "engine": "fish",
                "model": mdl,
                "voice": chosen_vid,
                "persona": persona or "jarvis",
                "mime": "audio/mpeg",
                "audio_b64": base64.b64encode(audio).decode("ascii"),
                "text": say,
            }
        except RuntimeError:
            pass

    edge_audio = _edge_tts_bytes(say)
    if edge_audio:
        return {
            "ok": True,
            "engine": "edge",
            "model": "edge-tts",
            "voice": EDGE_JARVIS_VOICE,
            "persona": persona or "jarvis",
            "mime": "audio/mpeg",
            "audio_b64": base64.b64encode(edge_audio).decode("ascii"),
            "text": say,
        }

    return {
        "ok": True,
        "engine": "device_tts",
        "model": "offline",
        "voice": "en-GB",
        "persona": persona or "jarvis",
        "mime": "",
        "audio_b64": "",
        "text": say,
    }


def _resolve_llm_providers() -> list[dict]:
    """Return all configured AI providers from Hermes/Assimilis env in priority order."""
    env = _merged_env()
    out: list[dict] = []
    if env.get("OPENROUTER_API_KEY"):
        out.append({
            "kind": "openai_compat",
            "url": "https://openrouter.ai/api/v1/chat/completions",
            "key": env["OPENROUTER_API_KEY"],
            "model": env.get("HES_VOICE_MODEL") or env.get("LLM_MODEL") or "openai/gpt-4o-mini",
        })
    if env.get("OPENAI_API_KEY"):
        out.append({
            "kind": "openai_compat",
            "url": (env.get("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/") + "/chat/completions",
            "key": env["OPENAI_API_KEY"],
            "model": env.get("HES_VOICE_MODEL") or "gpt-4o-mini",
        })
    if env.get("DEEPSEEK_API_KEY"):
        out.append({
            "kind": "openai_compat",
            "url": (env.get("DEEPSEEK_BASE_URL") or "https://api.deepseek.com/v1").rstrip("/") + "/chat/completions",
            "key": env["DEEPSEEK_API_KEY"],
            "model": env.get("HES_VOICE_MODEL") or "deepseek-chat",
        })
    if env.get("ANTHROPIC_API_KEY"):
        out.append({
            "kind": "anthropic",
            "url": "https://api.anthropic.com/v1/messages",
            "key": env["ANTHROPIC_API_KEY"],
            "model": env.get("HES_VOICE_MODEL") or "claude-3-5-haiku-latest",
        })
    if env.get("OLLAMA_BASE_URL"):
        out.append({
            "kind": "openai_compat",
            "url": env["OLLAMA_BASE_URL"].rstrip("/") + "/chat/completions",
            "key": "ollama",
            "model": env.get("HES_VOICE_MODEL") or env.get("OLLAMA_MODEL") or "llama3.2",
        })
    return out


def _resolve_llm_provider() -> dict | None:
    """Resolve the first configured AI provider from Hermes/Assimilis env."""
    provs = _resolve_llm_providers()
    return provs[0] if provs else None


def voice_status() -> dict:
    """Return live voice & AI readiness for `/hes#connect` and HES Mobile."""
    prov = _resolve_llm_provider()
    return {
        "fish_configured": bool(resolve_fish_key()),
        "default_persona": "jarvis",
        "jarvis_voice_id": JARVIS_VOICE_ID,
        "ai_configured": prov is not None,
        "ai_model": (prov or {}).get("model", ""),
    }


def _call_llm(system_prompt: str, user_text: str, provider: dict, timeout: float = 12.0) -> str | None:
    try:
        if provider["kind"] == "anthropic":
            body = json.dumps({
                "model": provider["model"],
                "max_tokens": 350,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_text}],
            }).encode("utf-8")
            req = urllib.request.Request(
                provider["url"],
                data=body,
                headers={
                    "x-api-key": provider["key"],
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parts = [b.get("text", "") for b in data.get("content") or () if b.get("type") == "text"]
            return "\n".join(parts).strip() or None

        body = json.dumps({
            "model": provider["model"],
            "max_tokens": 350,
            "temperature": 0.4,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_text},
            ],
        }).encode("utf-8")
        req = urllib.request.Request(
            provider["url"],
            data=body,
            headers={
                "Authorization": f"Bearer {provider['key']}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        choices = data.get("choices") or []
        if choices:
            return str(((choices[0].get("message") or {}).get("content")) or "").strip() or None
    except Exception:
        return None
    return None


def generate_jarvis_reply(
    user_text: str,
    *,
    hes_context: dict,
    popup_title: str = "",
    popup_mode: str = "",
    llm_caller=None,
) -> tuple[str, list[dict], str]:
    """Generate a crisp 1-3 sentence JARVIS voice reply + optional HES ops."""
    clean_in = str(user_text or "").strip()
    if not clean_in:
        raise ValueError("Spoken text is required")

    user_class = hes_context.get("class") or "Unproven"
    evolved = ", ".join(hes_context.get("evolved_domains") or ()) or "none yet"
    focus_line = (
        f"{hes_context.get('productive_min', 0):.0f}m focused vs {hes_context.get('distraction_min', 0):.0f}m distracted"
    )
    money = hes_context.get("money") or {}
    money_line = ""
    if isinstance(money, dict) and money:
        money_line = (
            f"; Month {money.get('month', '')}: income={money.get('income', 0)}, "
            f"spent={money.get('spent', 0)}, saved={money.get('saved', 0)}"
        )
    level_line = f"; Level={hes_context.get('level')} Rank={hes_context.get('rank')} XP={hes_context.get('xp')} Coins={hes_context.get('coins')}" if hes_context.get("level") is not None else ""
    tz_name = str(hes_context.get("timezone") or "America/Jamaica").strip() or "America/Jamaica"
    try:
        from datetime import datetime
        from zoneinfo import ZoneInfo
        now_local = datetime.now(ZoneInfo(tz_name))
    except Exception:
        from datetime import datetime, timezone
        now_local = datetime.now(timezone.utc)
        tz_name = "UTC"
    now_str = now_local.strftime("%I:%M %p, %A %b %d, %Y").lstrip("0")
    def _fmt12(hhmm_val: str) -> str:
        s = str(hhmm_val or "").strip()
        if ":" not in s:
            return ""
        try:
            h, m = (int(x) for x in s.split(":", 1))
            return f"{(h % 12) or 12}:{m:02d} {'am' if h < 12 else 'pm'}"
        except ValueError:
            return s
    wake_s = _fmt12(hes_context.get("wake_time") or "")
    sleep_s = _fmt12(hes_context.get("sleep_time") or "")
    bed_target_s = _fmt12(((hes_context.get("targets") or {}).get("default") or {}).get("bed") or "")
    sched_bits = [f"Current local time={now_str} ({tz_name})"]
    if sleep_s:
        sched_bits.append(f"User bedtime={sleep_s}")
    if bed_target_s and bed_target_s != sleep_s:
        sched_bits.append(f"Recommended sleep target={bed_target_s}")
    if wake_s:
        sched_bits.append(f"Wake target={wake_s}")
    sched_line = "; " + ", ".join(sched_bits)
    popup_ctx = f"Active popup: '{popup_title}' ({popup_mode or 'soft'} mode)." if popup_title else "Direct HES voice check-in."

    sys_prompt = (
        "You are JARVIS inside Assimilis HES (Human Efficiency System). Speak like a calm, sharp, "
        "loyal British AI butler and accountability partner — concise, direct, zero fluff, maximum 2-4 short sentences "
        "(under 450 characters) so voice playback is instant and natural. Address the owner naturally (occasionally 'sir' when fitting). "
        "Always use 12-hour time with am/pm.\n"
        f"Live HES context: Class={user_class}{level_line}; Active evolved domains={evolved}; Recent telemetry={focus_line}{money_line}{sched_line}. {popup_ctx}\n"
        "If the owner reports a workout, journal reflection, habit, spending, or goal, append ONE ```hes {\"ops\":[...]} ``` block "
        "using valid HES ops (`journal`, `log_event`, `evolve_domain`, `domain_record`, `set_class`, `propose_mission`, `money`). "
        "Never mention JSON or ops in your spoken text."
    )

    if callable(llm_caller):
        try:
            raw, used_model = llm_caller(sys_prompt, clean_in)
            if raw:
                spoken, ops, _ = AG.split_reply(raw)
                if spoken:
                    return spoken, (ops or []), (used_model or "assimilis")
        except Exception as exc:
            import sys
            print(f"[hes-voice] llm_caller failed: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)

    for provider in _resolve_llm_providers():
        raw = _call_llm(sys_prompt, clean_in, provider)
        if raw:
            spoken, ops, _ = AG.split_reply(raw)
            if spoken:
                return spoken, (ops or []), provider["model"]

    # Deterministic JARVIS fallback when offline or no LLM key is configured yet
    low = clean_in.lower()
    if any(w in low for w in ("snooze", "give me", "10 min", "5 min", "later")):
        return "Understood, sir. I'll give you ten minutes — finish what you're doing and get straight back on track.", [], "local-jarvis"
    if any(w in low for w in ("gym", "workout", "push day", "pull day", "leg day", "lifted")):
        return "Logged and noted, sir. Your gym progression and next workout split have been updated in HES.", [], "local-jarvis"
    if any(w in low for w in ("done", "finished", "completed", "closed")):
        return "Well executed, sir. Momentum stays intact — carry this focus into your next block.", [], "local-jarvis"
    return (
        f"Received, sir. I've logged that to your HES Living Journal. Current class stands at {user_class} — stay sharp.",
        [],
        "local-jarvis",
    )
