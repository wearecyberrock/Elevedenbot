#!/usr/bin/env python3
"""The episode bridge: Darnell's Mac side of the Phase J pilot (docs/PILOT-ONE-EPISODE.md).

It links this Mac to Assimilis over the device link, runs the pipeline's eight named jobs with Claude Code here,
and is where Darnell makes his four decisions. Footage, drafts, topic text and job logs stay on this Mac
(~/.assimilis/episodes/<episode>/); the server gets job names, numbers and his choices only.

    episode_bridge.py selftest                       check the server, the token, claude, the pipeline, disk space
    episode_bridge.py run [--dry-run]                keep this running: it fetches jobs and runs them
    episode_bridge.py start [--dry-run]              start an episode (the server sends the scout job)
    episode_bridge.py status                         where the episode stands
    episode_bridge.py picks | titles                 what the scout found / the titles for the final
    episode_bridge.py review                         open the newest draft in draft_review.py
    episode_bridge.py decide topic 2 [--minutes 5]
    episode_bridge.py decide recorded --minutes 35
    episode_bridge.py decide cut approve|notes [--minutes 20]
    episode_bridge.py decide publish --title 3 --thumbnail ~/Desktop/thumb.png [--when 2026-11-20T18:00]
    episode_bridge.py decide retry | stop
    episode_bridge.py baseline --since 2026-11-07T09:00 --until 2026-11-09T23:00   meter Claude Code alone
    episode_bridge.py meter                          meter this episode's window (your own Claude Code turns)
    episode_bridge.py quality --pilot 4.1 --editor 3.8 --claude-code 3.9 [--raters 2]
    episode_bridge.py report

The device token lives in the macOS Keychain (service "assimilis-device-token"); add it with
    security add-generic-password -a "$USER" -s assimilis-device-token -w
Standard library only; Python 3.9 or newer.
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

VERSION = "0.1.0"
HERE = Path(__file__).resolve().parent
JOBS = ("scout", "prep", "post", "edit", "revise", "final", "publish", "clips")
EP_RE = re.compile(r"^ep-\d{8}-[0-9a-f]{4,8}$")
WHEN_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")
RESULT_LINE = re.compile(r"^\s*PILOT_RESULT\s+(\{.*\})\s*$", re.M)
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
DEFAULT_SERVER = "https://elevedenbot.tech/assimilis-link"
DEFAULT_PIPELINE = "~/HQ/40-DailyCritic/projects/video-pipeline/video-pipeline"
KEYCHAIN_SERVICE = "assimilis-device-token"
POLL_SECONDS = 10
ATTENTION_CAP_MIN = 10.0
# Per million tokens, API list prices (claude-api skill, cached 2026-11-03). The pilot runs on the Max plan, so these
# are API-equivalent figures for comparing runs, not a bill. Cache writes: 1.25x input (5 min), 2x input (1 h).
PRICES = {"opus-5-5": (4.0, 20.0, 0.20), "sonnet-5-5": (2.0, 10.0, 0.10), "haiku-5-5": (0.10, 0.50, 0.01),
          "fable-5-2": (8.0, 40.0, 0.20), "opus-5": (5.0, 25.0, 0.50), "opus-4": (5.0, 25.0, 0.50),
          "sonnet-5": (2.0, 10.0, 0.20), "sonnet-4": (3.0, 15.0, 0.30), "haiku-4": (1.0, 5.0, 0.10)}
GATE_NOTES = {
    "topic": "Topic picks are ready. Run: episode_bridge.py picks",
    "recorded": "The shooting map is ready. Record, then: episode_bridge.py decide recorded",
    "cut": "A draft is ready to review. Run: episode_bridge.py review",
    "publish": "The final is ready. Run: episode_bridge.py titles",
    "retry": "A job stopped. Run: episode_bridge.py status",
}
# Hard rules prepended to every job prompt (from the pipeline's CLAUDE.md).
PREAMBLE = """You are running ONE stage of the Daily Critic episode pilot for Darnell, headless, started by the Assimilis
episode bridge on his Mac. Follow the dc-episode skill and this project's CLAUDE.md. Hard rules:
- The Shooting Map never appears on screen: image-match every map page before any render, and run scripts/qa_render.py
  after every render and look at every hit.
- Review drafts render at 640x360 only; full resolution only for the final after Darnell approved the cut.
- Raw media is never modified; work on copies and version everything. Protected spans are never cut; ambiguous cases
  are REVIEW, never REMOVE. No invented timestamps, quotes, numbers or sources.
- Footage that has not been published never goes to a cloud engine (the watch skill uses --engine local only).
- Nothing is published, uploaded or posted unless this stage says so. No paid generation, no purchases, no installs,
  no deletes, no account changes.
- If something needs Darnell, stop and put {"blocked": "<why>"} in the result.
Do only this stage:
"""
RESULT_ASK = "\nEnd your reply with exactly one line: PILOT_RESULT followed by one JSON object with the result fields."


# ---------- places and settings ----------
def state_root() -> Path:
    return Path(os.environ.get("ASSIMILIS_BRIDGE_STATE") or Path.home() / ".assimilis" / "episodes").expanduser()


def ep_dir(eid: str) -> Path:
    if not EP_RE.match(str(eid or "")):
        raise ValueError("bad episode id")
    return state_root() / eid


def read_json(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path: Path, data) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def local_state(eid: str) -> dict:
    return read_json(ep_dir(eid) / "state.json", {}) or {}


def save_local(eid: str, st: dict) -> None:
    write_json(ep_dir(eid) / "state.json", st)


def config() -> dict:
    return read_json(state_root() / "config.json", {}) or {}


def server_url(args=None) -> str:
    return (getattr(args, "server", None) or os.environ.get("ASSIMILIS_SERVER") or config().get("server")
            or DEFAULT_SERVER).rstrip("/")


def pipeline_dir(args=None) -> Path:
    return Path(getattr(args, "pipeline", None) or os.environ.get("DC_PIPELINE") or config().get("pipeline")
                or DEFAULT_PIPELINE).expanduser()


def device_id() -> str:
    cfg = config()
    if not cfg.get("device"):
        slug = re.sub(r"[^a-z0-9]+", "-", socket.gethostname().lower()).strip("-")[:24] or "mac"
        cfg["device"] = f"mac-{slug}-{secrets.token_hex(3)}"
        write_json(state_root() / "config.json", cfg)
    return cfg["device"]


def load_jobs(path: Path | None = None) -> dict:
    data = json.loads(Path(path or HERE / "jobs.json").read_text(encoding="utf-8"))
    jobs = data.get("jobs") or {}
    if sorted(jobs) != sorted(JOBS):
        raise ValueError("jobs.json must define exactly: " + ", ".join(JOBS))
    return data


def token() -> str:
    env = os.environ.get("ASSIMILIS_DEVICE_TOKEN")
    if env:
        return env.strip()
    if sys.platform == "darwin" and shutil.which("security"):
        try:
            out = subprocess.run(["security", "find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"],
                                 capture_output=True, text=True, timeout=10)
            if out.returncode == 0 and out.stdout.strip():
                return out.stdout.strip()
        except (OSError, subprocess.SubprocessError):
            pass
    path = config().get("token_file")
    if path:
        p = Path(path).expanduser()
        if p.exists() and (p.stat().st_mode & 0o077) == 0:
            return p.read_text(encoding="utf-8").strip()
    return ""


# ---------- talking to Assimilis ----------
class ApiError(Exception):
    def __init__(self, status: int, data: dict):
        super().__init__(data.get("error") or f"HTTP {status}")
        self.status, self.data = status, data


def api(path: str, body: dict, server: str | None = None, tok: str | None = None) -> dict:
    url = (server or server_url()) + "/api/" + path
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), method="POST",
                                 headers={"Content-Type": "application/json",
                                          "Authorization": "Bearer " + (tok or token())})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            data = json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            data = {}
        raise ApiError(e.code, data if isinstance(data, dict) else {})


def link(op: str, **body) -> dict:
    return api("device-link", {"op": op, **body})


def pilot(op: str, **body) -> dict:
    return api("episode-pilot", {"op": op, **body})


def register() -> dict:
    return link("register", device=device_id(), name=socket.gethostname()[:40] + " (episode bridge)", platform="mac",
                can=["pipeline", "status"], version=VERSION)


def notify(text: str) -> None:
    """A macOS notification with fixed wording (no data from the server goes into it)."""
    print("·", text, flush=True)
    if sys.platform == "darwin" and shutil.which("osascript") and not os.environ.get("ASSIMILIS_BRIDGE_QUIET"):
        safe = text.replace("\\", "").replace('"', "'")
        subprocess.run(["osascript", "-e", f'display notification "{safe}" with title "Assimilis episode"'],
                       capture_output=True, timeout=10)


# ---------- jobs ----------
def check_job(msg: dict) -> tuple[str, str, dict]:
    """Return (job, episode, args) or raise ValueError. Only numbers and fixed words are taken from the server."""
    if msg.get("from") != "server":
        raise ValueError("pipeline jobs are taken only from the server")
    p = msg.get("payload") if isinstance(msg.get("payload"), dict) else {}
    job, eid = p.get("job"), p.get("episode")
    if job not in JOBS:
        raise ValueError("not one of this Mac's jobs")
    if not EP_RE.match(str(eid or "")) or not (state_root() / eid / "state.json").exists():
        raise ValueError("this Mac did not start that episode")
    args = {"dry_run": p.get("dry_run") is True}
    for key, hi in (("pick", 10), ("version", 100), ("title", 10)):
        if key in p:
            v = p[key]
            if isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= hi:
                raise ValueError(f"bad {key}")
            args[key] = v
    if "when" in p:
        if p["when"] != "private" and not WHEN_RE.match(str(p["when"])):
            raise ValueError("bad when")
        args["when"] = p["when"]
    return job, eid, args


def publish_gate(eid: str, args: dict) -> dict:
    """Publishing needs the decision typed on this Mac, matching what the server asks for."""
    gate = read_json(ep_dir(eid) / "publish.json")
    if not gate:
        raise ValueError("publish must be decided on this Mac (episode_bridge.py decide publish)")
    if gate.get("title") != args.get("title") or gate.get("when") != args.get("when", "private"):
        raise ValueError("the publish request does not match the decision made on this Mac")
    if not Path(gate.get("thumbnail") or "").is_file():
        raise ValueError("the thumbnail file is missing")
    return gate


def fill_prompt(job: str, eid: str, args: dict, spec: dict) -> str:
    st = local_state(eid)
    picks = st.get("picks") or []
    titles = st.get("titles") or []
    pick = picks[args["pick"] - 1] if args.get("pick") and len(picks) >= args["pick"] else {}
    gate = read_json(ep_dir(eid) / "publish.json", {}) or {}
    version = args.get("version") or st.get("version") or 1
    when = gate.get("when") or args.get("when") or "private"
    values = {
        "episode": eid, "state_dir": str(ep_dir(eid)), "pick": args.get("pick", ""),
        "pick_title": str(pick.get("title", ""))[:200], "pick_url": str(pick.get("url", ""))[:400],
        "packet": st.get("packet", ""), "outputs_dir": st.get("outputs_dir", ""), "version": version,
        "prev_version": max(int(version) - 1, 1), "final": st.get("final", ""), "description": st.get("description", ""),
        "title_text": str(titles[gate["title"] - 1])[:200] if gate.get("title") and len(titles) >= gate["title"] else "",
        "thumbnail": gate.get("thumbnail", ""), "when_words": "Private" if when == "private" else f"Scheduled for {when} (Private until then)",
    }
    body = spec["prompt"]
    for key, value in values.items():
        body = body.replace("{" + key + "}", str(value))
    return PREAMBLE + body + RESULT_ASK


def claude_command(job: str, jobs_cfg: dict, state_dir: Path | str | None = None) -> tuple[list, int, str]:
    d, spec = jobs_cfg.get("defaults", {}), jobs_cfg["jobs"][job]
    allowed = list(d.get("allowed_tools", [])) + list(spec.get("extra_tools", []))
    denied = [t for t in d.get("denied_tools", [])
              if not (spec.get("allow_upload") and t in spec.get("extra_tools", []) + ["Bash(python3 scripts/youtube_publish.py*)"])]
    claude = os.environ.get("ASSIMILIS_BRIDGE_CLAUDE") or shutil.which("claude") or "claude"
    budget = float(spec.get("max_budget_usd") or d.get("max_budget_usd") or 10)
    dirs = [str(Path(x.replace("{state_dir}", str(state_dir or ""))).expanduser())
            for x in list(d.get("add_dirs", [])) + list(spec.get("add_dirs", [])) if x and (state_dir or "{state_dir}" not in x)]
    # Variadic options (--add-dir, --allowedTools, --disallowedTools) are each closed by the option after them;
    # the prompt goes in on stdin. acceptEdits only: never bypassPermissions.
    cmd = [claude, "-p", "--model", str(spec.get("model") or d.get("model") or "claude-opus-5-5"),
           "--permission-mode", "acceptEdits", "--max-budget-usd", f"{budget:g}"]
    if dirs:
        cmd += ["--add-dir", *dirs]
    cmd += ["--allowedTools", *allowed, "--disallowedTools", *denied, "--output-format", "json"]
    timeout = int(spec.get("timeout_minutes") or d.get("timeout_minutes") or 90) * 60
    return cmd, timeout, spec.get("stage", "")


def parse_claude(stdout: str) -> tuple[dict, dict]:
    """Claude Code's --output-format json, then the PILOT_RESULT line inside its reply."""
    try:
        out = json.loads(stdout.strip().splitlines()[-1]) if stdout.strip() else {}
    except (ValueError, IndexError):
        out = {}
    if isinstance(out, list):           # some versions print a list of events; the last one is the result
        out = next((e for e in reversed(out) if isinstance(e, dict) and e.get("type") == "result"), {})
    text = str(out.get("result") or "")
    found = RESULT_LINE.findall(text)
    facts = {}
    if found:
        try:
            facts = json.loads(found[-1])
        except ValueError:
            facts = {}
    return out, facts if isinstance(facts, dict) else {}


def fake_facts(job: str, args: dict) -> dict:
    """--dry-run: no Claude, no footage, no usage; just enough to walk every gate."""
    return {"scout": {"picks": [{"title": f"(dry run) pick {i}", "url": "https://example.com", "why": "dry run"} for i in (1, 2, 3)]},
            "prep": {"packet": "dry-run-packet", "free_gb": 0},
            "post": {"outputs_dir": "outputs/DRY_RUN", "raw_minutes": 0},
            "edit": {"version": args.get("version", 1), "draft": "DRY_RUN_V1.mp4", "qa": "pass", "qa_issues": 0},
            "revise": {"version": args.get("version", 2), "draft": f"DRY_RUN_V{args.get('version', 2)}.mp4", "qa": "pass", "qa_issues": 0},
            "final": {"final": "DRY_RUN_FINAL.mp4", "qa": "pass", "qa_issues": 0,
                      "titles": [f"(dry run) title {i}" for i in range(1, 6)], "description": "dry-run-description.md"},
            "publish": {"upload": "private", "video_id": "dry-run"},
            "clips": {"shorts": 3, "posts": 4}}[job]


def keep_locally(eid: str, job: str, facts: dict, run: dict) -> dict:
    """Store what the job made in this Mac's episode state; return the numbers that may go to the server."""
    st = local_state(eid)
    if job == "scout" and isinstance(facts.get("picks"), list):
        st["picks"] = [p for p in facts["picks"] if isinstance(p, dict)][:10]
    for key in ("packet", "outputs_dir", "final", "description", "video_id"):
        if isinstance(facts.get(key), str):
            st[key] = facts[key]
    if job in ("edit", "revise") and isinstance(facts.get("draft"), str):
        st.setdefault("drafts", {})[str(facts.get("version") or run.get("version") or 1)] = facts["draft"]
        st["version"] = int(facts.get("version") or run.get("version") or 1)
    if job == "final" and isinstance(facts.get("titles"), list):
        st["titles"] = [str(t) for t in facts["titles"]][:10]
    if run.get("session_id"):
        st.setdefault("sessions", []).append(run["session_id"])
    st.setdefault("runs", []).append({"job": job, "at": time.time(), **{k: run[k] for k in ("seconds", "cost_usd", "turns") if k in run}})
    save_local(eid, st)
    numbers = {k: run[k] for k in ("seconds", "cost_usd", "turns", "in_tokens", "out_tokens", "cache_read_tokens",
                                   "cache_write_tokens") if isinstance(run.get(k), (int, float))}
    if job == "scout":
        numbers["picks"] = len(st.get("picks") or [])
    if job in ("edit", "revise"):
        numbers["version"] = st.get("version", 1)
    if job == "final":
        numbers["titles"] = len(st.get("titles") or [])
    for key in ("qa_issues", "shorts", "posts"):
        if isinstance(facts.get(key), int) and not isinstance(facts.get(key), bool):
            numbers[key] = facts[key]
    if facts.get("qa") in ("pass", "fail"):
        numbers["qa"] = facts["qa"]
    if facts.get("upload") in ("private", "scheduled"):
        numbers["upload"] = facts["upload"]
    return numbers


def run_job(job: str, eid: str, args: dict, jobs_cfg: dict, pipeline: Path, dry_run: bool) -> tuple[str, dict, str]:
    """Run one job here. Returns (state, numbers for the server, reason kept on this Mac)."""
    log_dir = ep_dir(eid) / "jobs"
    log_dir.mkdir(parents=True, exist_ok=True)
    if job == "publish":
        publish_gate(eid, args)
    started = time.time()
    if dry_run or args.get("dry_run"):
        facts, run = fake_facts(job, args), {"seconds": round(time.time() - started, 1), "cost_usd": 0.0, "turns": 0}
    else:
        if not (pipeline / "CLAUDE.md").exists():
            return "failed", {}, f"pipeline folder not found: {pipeline}"
        prompt = fill_prompt(job, eid, args, jobs_cfg["jobs"][job])
        cmd, timeout, _ = claude_command(job, jobs_cfg, ep_dir(eid))
        try:
            proc = subprocess.run(cmd, input=prompt, cwd=str(pipeline), capture_output=True, text=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            return "failed", {"seconds": round(time.time() - started)}, f"timed out after {timeout // 60} minutes"
        except OSError as e:
            return "failed", {}, f"could not start claude: {e}"
        out, facts = parse_claude(proc.stdout)
        write_json(log_dir / f"{job}-{int(started)}.json", {"exit": proc.returncode, "stderr": proc.stderr[-4000:], "claude": out})
        usage = out.get("usage") or {}
        run = {"seconds": round(time.time() - started, 1), "turns": out.get("num_turns"),
               "cost_usd": out.get("total_cost_usd"), "session_id": out.get("session_id"),
               "in_tokens": usage.get("input_tokens"), "out_tokens": usage.get("output_tokens"),
               "cache_read_tokens": usage.get("cache_read_input_tokens"),
               "cache_write_tokens": usage.get("cache_creation_input_tokens")}
        if proc.returncode != 0 or out.get("is_error"):
            keep_locally(eid, job, {}, run)
            return "failed", {k: v for k, v in run.items() if isinstance(v, (int, float))}, f"claude exited with code {proc.returncode}"
        if not facts:
            keep_locally(eid, job, {}, run)
            return "failed", {}, "the job gave no PILOT_RESULT line (see the job log on this Mac)"
        if facts.get("blocked"):
            keep_locally(eid, job, {}, run)
            st = local_state(eid)
            st["blocked"] = str(facts["blocked"])[:500]
            save_local(eid, st)
            return "failed", {}, "the job needs Darnell: " + str(facts["blocked"])[:300]
    numbers = keep_locally(eid, job, facts, run)
    return "done", numbers, ""


def server_reason(reason: str) -> str:
    """What the server may see of a failure: fixed wording only. The details stay in this Mac's episode state."""
    if reason.startswith("the job needs Darnell"):
        return "the job needs Darnell; the details are on the Mac (episode_bridge.py status)"
    if reason.startswith("pipeline folder not found"):
        return "pipeline folder not found on the Mac"
    if reason.startswith("could not start claude"):
        return "could not start claude on the Mac"
    return reason[:200]


class Bridge:
    """The run loop: poll, run one job at a time in a worker thread, move the episode on, tell Darnell."""

    def __init__(self, pipeline: Path, dry_run: bool = False, jobs_cfg: dict | None = None):
        self.pipeline, self.dry_run = pipeline, dry_run
        self.jobs_cfg = jobs_cfg or load_jobs()
        self.worker: threading.Thread | None = None
        self.registered = False
        self.seen_gates: dict = {}

    def handle(self, msg: dict) -> None:
        if msg.get("kind") == "status":
            busy = "busy" if self.worker and self.worker.is_alive() else "idle"
            link("result", id=msg["id"], state="done", output=f"episode bridge {VERSION}, {busy}")
            return
        if msg.get("kind") != "pipeline":
            link("result", id=msg["id"], state="declined", output="this device runs pipeline jobs only")
            return
        try:
            job, eid, args = check_job(msg)
        except ValueError as e:
            link("result", id=msg["id"], state="failed", output=str(e))
            return
        if self.worker and self.worker.is_alive():
            link("result", id=msg["id"], state="failed", output="another job is still running")
            return
        self.worker = threading.Thread(target=self._work, args=(msg["id"], job, eid, args), daemon=True)
        self.worker.start()

    def _work(self, mid: str, job: str, eid: str, args: dict) -> None:
        print(f"→ {job} for {eid}", flush=True)
        try:
            state, numbers, reason = run_job(job, eid, args, self.jobs_cfg, self.pipeline, self.dry_run)
        except ValueError as e:
            state, numbers, reason = "failed", {}, str(e)
        except Exception as e:          # never leave the server waiting on a crashed job
            state, numbers, reason = "failed", {}, f"bridge error: {type(e).__name__}"
        if state != "done":
            st = local_state(eid)
            st["last_failure"] = {"job": job, "reason": reason, "at": time.time()}
            save_local(eid, st)
            numbers = {**numbers, "reason": server_reason(reason)}
        print(f"← {job}: {state}" + (f" ({reason})" if reason else ""), flush=True)
        for _ in range(5):
            try:
                link("result", id=mid, state=state, output=json.dumps(numbers))
                return
            except (ApiError, OSError):
                time.sleep(5)

    def tick(self) -> None:
        if not self.registered:
            register()
            self.registered = True
        for msg in link("poll", device=device_id()).get("messages", []):
            self.handle(msg)
        for ep in pilot("tick").get("episodes", []):
            key = ep.get("gate") or ep.get("status")
            if self.seen_gates.get(ep["id"]) != key:
                self.seen_gates[ep["id"]] = key
                if ep.get("gate") in GATE_NOTES:
                    notify(GATE_NOTES[ep["gate"]])
                elif ep.get("status") == "done":
                    notify("The episode is done. Run: episode_bridge.py report")

    def run(self, once: bool = False) -> None:
        print(f"episode bridge {VERSION}: {device_id()} → {server_url()}" + (" (dry run)" if self.dry_run else ""), flush=True)
        while True:
            try:
                self.tick()
            except ApiError as e:
                if e.data.get("register"):
                    self.registered = False
                print("server:", e, flush=True)
            except OSError as e:
                print("network:", e, flush=True)
            if once:
                if self.worker:
                    self.worker.join()
                return
            time.sleep(POLL_SECONDS)


# ---------- the Claude Code session meter (the same instrument for the pilot and the baseline) ----------
def project_log_dir(pipeline: Path) -> Path:
    return Path.home() / ".claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(pipeline.resolve()))


def _ts(value) -> float | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return None


def price(model: str, usage: dict) -> float:
    name = str(model or "")
    rates = next((r for key, r in PRICES.items() if key in name), PRICES["opus-5-5"])
    inp, out, cread = rates
    cc = usage.get("cache_creation") if isinstance(usage.get("cache_creation"), dict) else None
    if cc:
        write = (cc.get("ephemeral_5m_input_tokens") or 0) * inp * 1.25 + (cc.get("ephemeral_1h_input_tokens") or 0) * inp * 2
    else:
        write = (usage.get("cache_creation_input_tokens") or 0) * inp * 1.25
    return ((usage.get("input_tokens") or 0) * inp + (usage.get("output_tokens") or 0) * out
            + (usage.get("cache_read_input_tokens") or 0) * cread + write) / 1_000_000


def _is_human(entry: dict) -> bool:
    if entry.get("type") != "user" or entry.get("isMeta") or entry.get("isSidechain"):
        return False
    content = (entry.get("message") or {}).get("content")
    if isinstance(content, str):
        return bool(content.strip())
    if isinstance(content, list):
        kinds = {b.get("type") for b in content if isinstance(b, dict)}
        return "text" in kinds and "tool_result" not in kinds
    return False


def session_meter(log_dir: Path, since: float, until: float, exclude: set | None = None) -> dict:
    """Darnell's own Claude Code turns in a window: messages he typed, attention minutes, API-equivalent cost.

    Attention minutes: for each message he typed, the time since the reply before it (reading it and writing back),
    capped at 10 minutes; a session's first message counts 1 minute.
    """
    exclude = exclude or set()
    turns, minutes, cost, seen = 0, 0.0, 0.0, set()
    for f in sorted(Path(log_dir).glob("*.jsonl")) if Path(log_dir).is_dir() else []:
        if f.stem in exclude:
            continue
        events = []
        for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if not isinstance(e, dict) or e.get("sessionId") in exclude:
                continue
            ts = _ts(e.get("timestamp"))
            if ts is None or not since <= ts <= until:
                continue
            if _is_human(e):
                events.append((ts, "human", None))
            elif e.get("type") == "assistant":
                m = e.get("message") or {}
                events.append((ts, "assistant", None))
                mid = m.get("id")
                if mid and mid not in seen and isinstance(m.get("usage"), dict):
                    seen.add(mid)
                    cost += price(m.get("model"), m["usage"])
        last_reply = None
        for ts, kind, _ in sorted(events, key=lambda x: x[0]):
            if kind == "assistant":
                last_reply = ts
            else:
                turns += 1
                minutes += min((ts - last_reply) / 60, ATTENTION_CAP_MIN) if last_reply else 1.0
    return {"human_turns": turns, "attention_minutes": round(minutes, 1), "cost_usd": round(cost, 4)}


def local_time(text: str) -> float:
    if not re.match(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$", text or ""):
        raise SystemExit("times look like 2026-11-07T09:00 (your local time)")
    return datetime.fromisoformat(text if "T" in text else text + "T00:00").timestamp()


# ---------- commands ----------
def current_episode(args) -> str:
    eid = getattr(args, "episode", None) or config().get("current")
    if not eid or not EP_RE.match(eid):
        raise SystemExit("no episode yet: run episode_bridge.py start")
    return eid


def cmd_selftest(args) -> int:
    checks = []
    tok = token()
    checks.append(("device token found (Keychain, ASSIMILIS_DEVICE_TOKEN or a 600 token file)", bool(tok)))
    linked = False
    if tok:
        try:
            register()
            pilot("list")
            linked = True
        except (ApiError, OSError) as e:
            checks.append((f"server {server_url()}: {e}", False))
    checks.append((f"linked to {server_url()} as {device_id()} with a bound token", linked))
    claude = os.environ.get("ASSIMILIS_BRIDGE_CLAUDE") or shutil.which("claude")
    checks.append(("claude command found: " + str(claude), bool(claude)))
    pipe = pipeline_dir(args)
    checks.append((f"pipeline folder: {pipe}", (pipe / "CLAUDE.md").exists() and (pipe / "scripts" / "qa_render.py").exists()))
    try:
        load_jobs()
        checks.append(("jobs.json is valid", True))
    except (OSError, ValueError) as e:
        checks.append((f"jobs.json: {e}", False))
    free = shutil.disk_usage(pipe if pipe.exists() else Path.home()).free / 1e9
    checks.append((f"free disk {free:.0f} GB (warns under 50)", free >= 50))
    for text, ok in checks:
        print(("PASS  " if ok else "FAIL  ") + text)
    return 0 if all(ok for _, ok in checks) else 1


def cmd_start(args) -> int:
    register()
    res = pilot("start", dry_run=bool(args.dry_run))
    eid = res["episode"]["id"]
    save_local(eid, {"episode": eid, "created": time.time(), "dry_run": bool(args.dry_run)})
    cfg = config()
    cfg["current"] = eid
    write_json(state_root() / "config.json", cfg)
    print(f"Started {eid}. The scout job is on its way; keep `episode_bridge.py run` going.")
    return 0


def cmd_status(args) -> int:
    eid = current_episode(args)
    ep = pilot("status", episode=eid)["episode"]
    st = local_state(eid)
    print(f"{eid}: {ep['status']} · stage {ep['stage']}" + (f" · waiting for: {ep['gate']}" if ep.get("gate") else "")
          + (f" · running: {ep['job']}" if ep.get("job") else "") + (" · DRY RUN" if ep.get("dry_run") else ""))
    if st.get("last_failure") and ep["status"] == "blocked":
        print("  last failure:", st["last_failure"]["job"], "-", st["last_failure"]["reason"])
    if ep.get("gate") in GATE_NOTES:
        print("  next:", GATE_NOTES[ep["gate"]])
    return 0


def cmd_picks(args) -> int:
    picks = local_state(current_episode(args)).get("picks") or []
    for i, p in enumerate(picks, 1):
        print(f"{i}. {p.get('title')}\n   {p.get('url')}\n   {p.get('why')}")
    print("Then: episode_bridge.py decide topic <number>" if picks else "No picks yet.")
    return 0


def cmd_titles(args) -> int:
    titles = local_state(current_episode(args)).get("titles") or []
    for i, t in enumerate(titles, 1):
        print(f"{i}. {t}")
    print("Then: episode_bridge.py decide publish --title <number> --thumbnail <file>" if titles else "No titles yet.")
    return 0


def cmd_review(args) -> int:
    st = local_state(current_episode(args))
    drafts = st.get("drafts") or {}
    if not drafts or not st.get("outputs_dir"):
        raise SystemExit("no draft yet")
    latest = drafts[max(drafts, key=int)]
    pipe = pipeline_dir(args)
    print(f"Opening {latest}. Press N to drop a note at the playhead; then decide cut approve or notes.")
    return subprocess.call([sys.executable, "scripts/draft_review.py", st["outputs_dir"], latest], cwd=str(pipe))


def cmd_decide(args) -> int:
    eid = current_episode(args)
    st = local_state(eid)
    body = {"episode": eid, "gate": args.gate}
    if args.minutes is not None:
        body["minutes"] = args.minutes
    if args.gate == "topic":
        n = int(args.value or 0)
        if not 1 <= n <= len(st.get("picks") or []):
            raise SystemExit(f"pick a number from 1 to {len(st.get('picks') or [])} (episode_bridge.py picks)")
        body["pick"] = n
    elif args.gate == "cut":
        if args.value not in ("approve", "notes"):
            raise SystemExit("decide cut approve, or decide cut notes")
        body["choice"] = args.value
    elif args.gate == "publish":
        titles = st.get("titles") or []
        if not args.title or not 1 <= args.title <= len(titles):
            raise SystemExit(f"--title: a number from 1 to {len(titles)} (episode_bridge.py titles)")
        thumb = Path(args.thumbnail or "").expanduser()
        if not thumb.is_file() or thumb.suffix.lower() not in IMAGE_EXT:
            raise SystemExit("--thumbnail: your thumbnail image (.png, .jpg or .webp)")
        when = args.when or "private"
        if when != "private" and not WHEN_RE.match(when):
            raise SystemExit("--when: a time like 2026-11-20T18:00")
        # The publish lock: the upload job runs only if this file, written here, matches the server's request.
        write_json(ep_dir(eid) / "publish.json", {"title": args.title, "when": when, "thumbnail": str(thumb.resolve()), "at": time.time()})
        body.update(title=args.title, when=when)
    res = pilot("decide", **body)
    print(f"{eid}: {res['episode']['status']} · stage {res['episode']['stage']}")
    return 0


def cmd_baseline(args) -> int:
    eid = current_episode(args)
    since, until = local_time(args.since), local_time(args.until)
    m = session_meter(project_log_dir(pipeline_dir(args)), since, until)
    pilot("meter", episode=eid, kind="baseline", since=args.since, until=args.until, **m)
    print(f"Claude Code alone, {args.since} to {args.until}: {m['human_turns']} messages, "
          f"{m['attention_minutes']} attention minutes, ${m['cost_usd']} API-equivalent. Sent.")
    return 0


def cmd_meter(args) -> int:
    eid = current_episode(args)
    st = local_state(eid)
    ep = pilot("status", episode=eid)["episode"]
    since = float(ep.get("created") or st.get("created") or 0)
    until = float(ep.get("finished") or time.time())
    m = session_meter(project_log_dir(pipeline_dir(args)), since, until, set(st.get("sessions") or []))
    pilot("meter", episode=eid, kind="pilot", since=datetime.fromtimestamp(since).isoformat(timespec="minutes"),
          until=datetime.fromtimestamp(until).isoformat(timespec="minutes"), **m)
    print(f"Your own Claude Code turns during the pilot: {m['human_turns']} messages, {m['attention_minutes']} attention "
          f"minutes, ${m['cost_usd']} API-equivalent (the bridge's own jobs are not counted here). Sent.")
    return 0


def cmd_quality(args) -> int:
    body = {"episode": current_episode(args), "pilot": args.pilot, "raters": args.raters}
    if args.editor is not None:
        body["editor"] = args.editor
    if args.claude_code is not None:
        body["claude_code"] = args.claude_code
    pilot("quality", **body)
    print("Sent.")
    return 0


def cmd_report(args) -> int:
    print(json.dumps(pilot("report", episode=current_episode(args))["report"], indent=2))
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="episode_bridge.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--server", help=f"Assimilis address (default {DEFAULT_SERVER})")
    ap.add_argument("--pipeline", help=f"the video-pipeline folder (default {DEFAULT_PIPELINE})")
    ap.add_argument("--episode", help="an episode id (default: the one started last)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("selftest")
    r = sub.add_parser("run")
    r.add_argument("--dry-run", action="store_true")
    r.add_argument("--once", action="store_true")
    s = sub.add_parser("start")
    s.add_argument("--dry-run", action="store_true")
    for name in ("status", "picks", "titles", "review", "meter", "report"):
        sub.add_parser(name)
    d = sub.add_parser("decide")
    d.add_argument("gate", choices=["topic", "recorded", "cut", "publish", "retry", "stop"])
    d.add_argument("value", nargs="?")
    d.add_argument("--minutes", type=float)
    d.add_argument("--title", type=int)
    d.add_argument("--thumbnail")
    d.add_argument("--when")
    b = sub.add_parser("baseline")
    b.add_argument("--since", required=True)
    b.add_argument("--until", required=True)
    q = sub.add_parser("quality")
    q.add_argument("--pilot", type=float, required=True)
    q.add_argument("--editor", type=float)
    q.add_argument("--claude-code", type=float)
    q.add_argument("--raters", type=int, default=1)
    args = ap.parse_args(argv)
    if args.server:
        os.environ["ASSIMILIS_SERVER"] = args.server
    try:
        if args.cmd == "run":
            Bridge(pipeline_dir(args), dry_run=args.dry_run).run(once=args.once)
            return 0
        return globals()["cmd_" + args.cmd](args)
    except ApiError as e:
        print("Assimilis says:", e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
