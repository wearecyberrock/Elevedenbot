"""ICM stage runs: one stage, one job, only the files that stage declares.

Interpretable Context Methodology (Van Clief & McDermott, arXiv:2603.16021; the icm-architect skill) puts the
architecture in the folder: numbered stage folders, each with a ``CONTEXT.md`` contract (``## Inputs``, ``## Process``,
``## Outputs``, ``## Check``), plain files as state, and a check (a person or a script) between stages. This module is
the small amount of code the method leaves to the platform. The Delegation Board uses it for any card whose folder has
stage folders (pack records such as client delivery, and ICM workbenches):

* **Declared inputs only.** A run gets the root ``CONTEXT.md``, the stage's contract and the files its ``## Inputs``
  list names, nothing else. Each input's size and estimated tokens is logged with the run (``.icm/runs.jsonl``).
* **One stage per run, no planner.** The stage's own agent runs it (``Agent: <id>`` in its contract), else the agent
  whose outputs the owner has had to edit least on that stage (``pick_agent``), else Hermes. The Manager does not plan
  stage runs: the folder already is the plan.
* **Skip what has not changed.** A stage whose check passed and whose inputs have not changed since is skipped; a stage
  whose inputs changed after it passed (the owner edited an earlier output) runs again, and only from there.
* **Re-run only the failed stage.** A script check that fails sends the same stage back once with the reason.
* **Human edits are a signal.** When an agent's output changed on disk before the next run, the edit is recorded
  (``.icm/edits.jsonl``), remembered in Assimilis memory, and counted per stage and agent (``edit_rates``).

State lives in the workspace's own hidden ``.icm/`` folder, so the folder still carries everything (ICM's walk test);
only the edit counts are kept in Assimilis's state folder, because they span workspaces.
"""
from __future__ import annotations

import difflib
import hashlib
import json
import logging
import re
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

STAGE_DIR = re.compile(r"^\d{2}[_-]")
MAX_INPUT_CHARS = 20_000          # one input file
MAX_PROMPT_INPUT_CHARS = 60_000   # all inputs of one stage run
MAX_DIR_FILES = 20
SNAPSHOT_MAX_BYTES = 64_000       # outputs bigger than this are hashed, not kept for diffs
MIN_RUNS_TO_ROUTE = 3
SCRIPT_RETRIES = 1
CHECK_TIMEOUT_S = 120
TEXT_SUFFIXES = {".md", ".txt", ".json", ".yaml", ".yml", ".csv", ".tsv", ".py", ".js", ".ts", ".tsx", ".html",
                 ".css", ".toml", ".ini", ".xml", ".sql", ".sh", ".rst", ""}
_SECTION_NAMES = {"input": "inputs", "inputs": "inputs", "process": "process", "do": "process", "output": "outputs",
                  "outputs": "outputs", "check": "check", "tools": "tools", "agent": "agent"}
_LOCK = threading.RLock()


# ── Reading the folder ───────────────────────────────────────────────────────

def stages(root: str | Path) -> list[Path]:
    """The stage folders, in order: ``NN_name/`` (or ``NN-name/``) with a ``CONTEXT.md``."""
    root = Path(root)
    if not root.is_dir():
        return []
    return sorted(p for p in root.iterdir() if p.is_dir() and STAGE_DIR.match(p.name) and (p / "CONTEXT.md").is_file())


def is_staged(root: str | Path) -> bool:
    return bool(stages(root))


def parse_contract(text: str) -> dict[str, str]:
    """The contract's sections by name (inputs, process, outputs, check, tools, agent), plus ``agent`` from an
    ``agent:`` front-matter key or an ``Agent: <id>`` line."""
    out: dict[str, str] = {}
    current = ""
    buf: list[str] = []
    for line in str(text or "").splitlines():
        m = re.match(r"^#{2,3}\s+(.+?)\s*$", line)
        if m:
            if current:
                out[current] = "\n".join(buf).strip()
            current = _SECTION_NAMES.get(m.group(1).strip().lower().split(" ")[0].rstrip(":"), "")
            buf = []
            continue
        if current:
            buf.append(line)
    if current:
        out[current] = "\n".join(buf).strip()
    agent = ""
    m = re.search(r"^(?:agent|Agent)\s*:\s*[\"']?([A-Za-z0-9_-]+)", str(text or ""), re.M)
    if m:
        agent = m.group(1)
    elif out.get("agent"):
        agent = out["agent"].split()[0].strip("`*")
    out["agent"] = agent.lower()
    return out


def _boundary(root: Path) -> Path:
    """The highest folder (up to four levels up) that is itself an ICM entry point (has AGENTS.md), so a pack record's
    inputs may point into the pack (``../../../_shared/``) but never outside it."""
    best = root
    p = root
    for _ in range(4):
        p = p.parent
        if (p / "AGENTS.md").is_file():
            best = p
    return best.resolve()


def _inside(path: Path, base: Path) -> bool:
    try:
        path.resolve().relative_to(base)
        return True
    except ValueError:
        return False


def _is_text(path: Path) -> bool:
    if path.suffix.lower() not in TEXT_SUFFIXES:
        return False
    try:
        return b"\0" not in path.read_bytes()[:2048]
    except OSError:
        return False


def declared_inputs(stage_dir: Path, contract: dict[str, str], root: Path) -> list[dict[str, Any]]:
    """The files the stage's ``## Inputs`` bullets name (backticked paths, relative to the stage folder)."""
    base = _boundary(root)
    found: list[dict[str, Any]] = []
    seen: set[str] = set()
    for line in contract.get("inputs", "").splitlines():
        if not line.lstrip().startswith(("-", "*")):
            continue  # "Do NOT load: ..." and other prose are not inputs
        optional = "optional" in line.lower()
        for rel in re.findall(r"`([^`]+)`", line):
            rel = rel.strip()
            if not rel or "<" in rel or "{" in rel or " " in rel:
                continue  # a placeholder or a command, not a path
            p = (stage_dir / rel)
            if not _inside(p, base):
                found.append({"path": rel, "loaded": False, "why": "outside the workspace"})
                continue
            files = [p] if p.is_file() else (sorted(x for x in p.rglob("*") if x.is_file())[:MAX_DIR_FILES] if p.is_dir() else [])
            if not files:
                found.append({"path": rel, "loaded": False, "why": "missing" if not p.exists() else "empty"})
                continue
            for f in files:
                key = str(f.resolve())
                if key in seen:
                    continue
                seen.add(key)
                found.append({"path": str(Path(rel) / f.relative_to(p)) if p.is_dir() else rel, "file": f,
                              "optional": optional})
    return found


def _read(path: Path, limit: int) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")[:limit]
    except OSError:
        return ""


def tokens_estimate(chars: int) -> int:
    return (int(chars) + 3) // 4


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def _file_sha(path: Path) -> str:
    try:
        return _sha(path.read_bytes())
    except OSError:
        return ""


def inputs_hash(stage_dir: Path, inputs: list[dict[str, Any]]) -> str:
    h = hashlib.sha256()
    h.update(_file_sha(stage_dir / "CONTEXT.md").encode())
    for item in inputs:
        if item.get("file"):
            h.update(str(item["path"]).encode() + b"\0" + _file_sha(item["file"]).encode())
    return h.hexdigest()[:16]


def check_line(stage_dir: Path) -> str:
    """First line of ``output/check.md``: ``pass``, ``fail: <why>``, or "" when nobody has checked yet."""
    try:
        return (stage_dir / "output" / "check.md").read_text(encoding="utf-8").splitlines()[0].strip()
    except (OSError, IndexError):
        return ""


def _outputs(stage_dir: Path) -> dict[str, str]:
    out_dir = stage_dir / "output"
    if not out_dir.is_dir():
        return {}
    # Forward slashes on every OS, so a run recorded on Windows compares cleanly with the files on disk.
    return {p.relative_to(stage_dir).as_posix(): _file_sha(p) for p in sorted(out_dir.rglob("*"))
            if p.is_file() and p.name != "check.md"}


# ── Run state (``.icm/`` in the workspace) ───────────────────────────────────

def _icm_dir(root: Path) -> Path:
    d = root / ".icm"
    d.mkdir(exist_ok=True)
    return d


def _state(root: Path) -> dict[str, Any]:
    try:
        data = json.loads((root / ".icm" / "state.json").read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(root: Path, data: dict[str, Any]) -> None:
    p = _icm_dir(root) / "state.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1, sort_keys=True), encoding="utf-8")
    tmp.replace(p)


def _append(root: Path, name: str, row: dict[str, Any]) -> None:
    with (_icm_dir(root) / name).open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def _snapshot(root: Path, stage_dir: Path) -> None:
    """Keep a copy of the agent's text outputs so a later human edit can be shown as a diff."""
    snap = _icm_dir(root) / "snap" / stage_dir.name
    if snap.exists():
        for old in sorted(snap.rglob("*"), reverse=True):
            old.unlink() if old.is_file() else old.rmdir()
    for rel in _outputs(stage_dir):
        src = stage_dir / rel
        try:
            if src.stat().st_size <= SNAPSHOT_MAX_BYTES and _is_text(src):
                dst = snap / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes(src.read_bytes())
        except OSError:
            continue


# ── Edit counts (Assimilis state, across workspaces) ─────────────────────────

def _stats_path() -> Path:
    from api import icm_workbench
    return icm_workbench._state_dir() / "icm_edit_stats.json"


def _load_stats() -> dict[str, Any]:
    try:
        data = json.loads(_stats_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _bump(stage: str, agent: str, *, run: int = 0, edited: int = 0) -> None:
    if not stage or not agent:
        return
    with _LOCK:
        stats = _load_stats()
        row = stats.setdefault(stage, {}).setdefault(agent, {"runs": 0, "edited": 0})
        row["runs"] = int(row.get("runs") or 0) + run
        row["edited"] = int(row.get("edited") or 0) + edited
        p = _stats_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(stats, indent=1, sort_keys=True), encoding="utf-8")
        tmp.replace(p)


def edit_rates(stage: str = "") -> dict[str, Any]:
    """How often the owner had to change each agent's output, per stage name: ``{stage: {agent: {runs, edited, rate}}}``."""
    stats = _load_stats()
    out: dict[str, Any] = {}
    for st, agents in stats.items():
        if stage and st != stage:
            continue
        out[st] = {a: {**v, "rate": round(int(v.get("edited") or 0) / max(1, int(v.get("runs") or 0)), 3)}
                   for a, v in (agents or {}).items()}
    return out


def pick_agent(stage: str, candidates: list[str] | None = None) -> str:
    """The agent the owner edits least on this stage, once it has ``MIN_RUNS_TO_ROUTE`` runs; "" with no evidence."""
    rows = edit_rates(stage).get(stage) or {}
    best, best_rate = "", 2.0
    for agent, row in sorted(rows.items()):
        if candidates is not None and agent not in candidates:
            continue
        if int(row.get("runs") or 0) < MIN_RUNS_TO_ROUTE:
            continue
        if row["rate"] < best_rate:
            best, best_rate = agent, row["rate"]
    return best


def detect_human_edits(root: str | Path) -> list[dict[str, Any]]:
    """Outputs that changed on disk since the agent wrote them: each change is recorded once per run, counted against
    that stage and agent, and remembered (so every agent learns what the owner corrects)."""
    root = Path(root)
    state = _state(root)
    events: list[dict[str, Any]] = []
    changed_state = False
    for name, rec in (state.get("stages") or {}).items():
        if rec.get("edited") or not rec.get("outputs"):
            continue
        stage_dir = root / name
        now = _outputs(stage_dir)
        before = {str(k).replace("\\", "/"): v for k, v in rec["outputs"].items()}  # older Windows runs used "\\"
        files = sorted(k for k in set(now) | set(before) if now.get(k) != before.get(k))
        if not files:
            continue
        diff_lines: list[str] = []
        for rel in files[:5]:
            old = _read(root / ".icm" / "snap" / name / rel, SNAPSHOT_MAX_BYTES).splitlines()
            new = _read(stage_dir / rel, SNAPSHOT_MAX_BYTES).splitlines()
            diff_lines += list(difflib.unified_diff(old, new, f"agent/{rel}", f"owner/{rel}", n=0, lineterm=""))[:40]
        ev = {"at": time.time(), "stage": name, "agent": rec.get("agent") or "", "files": files,
              "diff": "\n".join(diff_lines)[:4000]}
        events.append(ev)
        _append(root, "edits.jsonl", ev)
        _bump(name, ev["agent"], edited=1)
        rec["edited"] = True
        changed_state = True
        _remember_edit(root, ev)
    if changed_state:
        _save_state(root, state)
    return events


def _remember_edit(root: Path, ev: dict[str, Any]) -> None:
    added = [ln[1:].strip() for ln in ev["diff"].splitlines() if ln.startswith("+") and not ln.startswith("+++")]
    if not added:
        return
    text = (f"In ICM stage {ev['stage']} ({root.name}), the owner corrected {ev['agent'] or 'the agent'}'s output "
            f"({', '.join(ev['files'][:3])}): " + " / ".join(a for a in added if a)[:500])
    try:
        from api import memory_hub
        memory_hub.remember(text, why="owner edit to an agent's ICM stage output", tags=["icm", "owner-edit", ev["stage"]],
                            source="icm-edit")
    except Exception as exc:  # memory is best effort: the edit is already on disk in .icm/edits.jsonl
        logger.debug("remember icm edit: %s", exc)


# ── Choosing and preparing the next stage ────────────────────────────────────

def next_stage(root: str | Path) -> tuple[Path | None, str, list[str]]:
    """The stage to run, why, and the stages skipped because they passed with unchanged inputs."""
    root = Path(root)
    recorded = (_state(root).get("stages") or {})
    skipped: list[str] = []
    for sd in stages(root):
        contract = parse_contract(_read(sd / "CONTEXT.md", 40_000))
        line = check_line(sd)
        if not line.lower().startswith("pass"):
            return sd, (line or "not checked yet"), skipped
        rec = recorded.get(sd.name) or {}
        if rec.get("inputs_hash") and rec["inputs_hash"] != inputs_hash(sd, declared_inputs(sd, contract, root)):
            return sd, "its inputs changed after it passed", skipped
        skipped.append(sd.name)
    return None, "every stage passed its check", skipped


def stage_prompt(root: str | Path, *, task: str = "", agent: str = "") -> dict[str, Any] | None:
    """The prompt for the next stage, built only from what that stage declares; None when every stage has passed."""
    root = Path(root)
    edits = detect_human_edits(root)
    sd, reason, skipped = next_stage(root)
    if sd is None:
        return None
    contract = parse_contract(_read(sd / "CONTEXT.md", 40_000))
    inputs = declared_inputs(sd, contract, root)
    ledger: list[dict[str, Any]] = []
    blocks: list[str] = []
    budget = MAX_PROMPT_INPUT_CHARS
    for item in sorted(inputs, key=lambda i: bool(i.get("optional"))):  # required inputs first
        if not item.get("file"):
            ledger.append({"path": item["path"], "chars": 0, "tokens_est": 0, "loaded": False, "why": item.get("why", "")})
            continue
        f = item["file"]
        if not _is_text(f):
            ledger.append({"path": item["path"], "chars": 0, "tokens_est": 0, "loaded": False, "why": "not text: listed only"})
            blocks.append(f"### {item['path']}\n(binary file, at {f})")
            continue
        text = _read(f, min(MAX_INPUT_CHARS, budget))
        if not text and budget <= 0:
            ledger.append({"path": item["path"], "chars": 0, "tokens_est": 0, "loaded": False, "why": "input budget spent"})
            continue
        budget -= len(text)
        ledger.append({"path": item["path"], "chars": len(text), "tokens_est": tokens_estimate(len(text)), "loaded": True,
                       **({"optional": True} if item.get("optional") else {})})
        blocks.append(f"### {item['path']}\n{text}")
    root_ctx = _read(root / "CONTEXT.md", 6000)
    stage_ctx = _read(sd / "CONTEXT.md", 12_000)
    rec = (_state(root).get("stages") or {}).get(sd.name) or {}
    retry = ""
    if reason.lower().startswith("fail"):
        retry = f"\nThe last check of this stage said: {reason}\nFix only that; keep what already passed.\n"
    tools = f"\nTools for this stage: {contract['tools']}\n" if contract.get("tools") else ""
    prompt = (
        f"ICM stage run. Workspace: {root}\n"
        f"Run ONE stage: {sd.name} ({reason}). Everything this stage needs is below. Do not open other stages' folders "
        f"or files the stage does not list; write what you make into {sd.name}/output/.\n"
        + (f"Board card: {task.strip()[:600]}\n" if task.strip() else "")
        + retry + tools
        + (f"\n## Workspace contract (CONTEXT.md)\n{root_ctx}\n" if root_ctx else "")
        + f"\n## Stage contract ({sd.name}/CONTEXT.md)\n{stage_ctx}\n"
        + ("\n## Declared inputs\n" + "\n\n".join(blocks) + "\n" if blocks else "")
        + "\nStop at the stage's check. If the check is a script, run it. End by saying what the check needs.\n"
    )
    return {
        "stage": sd.name,
        "reason": reason,
        "skipped": skipped,
        "agent": contract.get("agent") or "",
        "learned_agent": "" if contract.get("agent") else pick_agent(sd.name),
        "inputs_hash": inputs_hash(sd, inputs),
        "ledger": ledger,
        "tokens_est": sum(e["tokens_est"] for e in ledger) + tokens_estimate(len(root_ctx) + len(stage_ctx)),
        "attempt": int(rec.get("attempt") or 0) + 1 if reason.lower().startswith("fail") else 1,
        "edits": [{k: e[k] for k in ("stage", "agent", "files")} for e in edits],
        "prompt": prompt,
    }


# ── After a run ──────────────────────────────────────────────────────────────

def script_check(stage_dir: Path, contract: dict[str, str], root: Path) -> list[str] | None:
    """The command a script check runs, when the ``## Check`` names a script: the matching backticked command from the
    contract (so its arguments come along), else the script alone. ``<slug>`` is this workspace's folder name."""
    check = contract.get("check", "")
    script = next((s for s in re.findall(r"`([^`\s]+\.(?:py|sh|js|mjs))`", check)), "")
    if not script:
        script = next((c.split()[1] for c in re.findall(r"`((?:python3?|py|node|bash|sh) [^`]+)`", check)), "")
    if not script:
        return None
    command = ""
    for c in re.findall(r"`((?:python3?|py|node|bash|sh) [^`]+)`", check + "\n" + contract.get("process", "")):
        if script in c and "--" not in c:
            command = c
            break
    parts = (command or f"python {script}").replace("<slug>", root.name).split()
    if parts[0] in ("python", "python3", "py"):
        parts[0] = sys.executable
    return parts


def run_script_check(stage_dir: Path, contract: dict[str, str], root: Path) -> tuple[str, str] | None:
    """Run the stage's script check. Returns (``pass`` or ``fail: why``, output) or None when the check is a person."""
    cmd = script_check(stage_dir, contract, root)
    if not cmd:
        return None
    base = _boundary(root)
    script = next((Path(p) for p in cmd[1:] if p.endswith((".py", ".sh", ".js", ".mjs"))), None)
    cwd = base
    for c in (base, root, stage_dir):
        if script and (c / script).is_file():
            cwd = c
            break
    if script and not (cwd / script).is_file():
        return f"fail: the check script {script} is not in the workspace", ""
    if script and not _inside(cwd / script, base):
        return "fail: the check script is outside the workspace", ""
    check_md = stage_dir / "output" / "check.md"
    before = check_md.stat().st_mtime_ns if check_md.is_file() else 0
    try:
        r = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, timeout=CHECK_TIMEOUT_S)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return f"fail: the check could not run ({exc})", ""
    out = (r.stdout + r.stderr).strip()[-2000:]
    line = check_line(stage_dir)
    if line and check_md.stat().st_mtime_ns != before:
        return line, out  # the script wrote check.md itself
    verdict = "pass" if r.returncode == 0 else f"fail: {(out.splitlines() or ['the check failed'])[-1][:200]}"
    (stage_dir / "output").mkdir(exist_ok=True)
    (stage_dir / "output" / "check.md").write_text(f"{verdict}\n\nChecked by: script {' '.join(cmd[1:])}\n", encoding="utf-8")
    return verdict, out


def record_run(root: str | Path, info: dict[str, Any], *, agent: str, ok: bool, output: str = "") -> dict[str, Any]:
    """Settle a stage run: snapshot its outputs, run a script check, and say what the Board does next.

    Returns ``{"stage", "check", "next"}`` where next is ``"continue"`` (script check passed: run the next stage),
    ``"retry"`` (script check failed: run this stage once more with the reason), ``"review"`` (a person checks) or
    ``"failed"``."""
    root = Path(root)
    sd = root / str(info.get("stage") or "")
    if not info.get("stage") or not sd.is_dir():
        return {"stage": info.get("stage"), "check": "", "next": "failed"}
    contract = parse_contract(_read(sd / "CONTEXT.md", 40_000))
    check: tuple[str, str] | None = run_script_check(sd, contract, root) if ok else None
    verdict = check[0] if check else ""
    attempt = int(info.get("attempt") or 1)
    if not ok:
        nxt = "failed"
    elif check is None:
        nxt = "review"
    elif verdict.lower().startswith("pass"):
        nxt = "continue"
    else:
        nxt = "retry" if attempt <= SCRIPT_RETRIES else "failed"
    with _LOCK:
        state = _state(root)
        state.setdefault("stages", {})[sd.name] = {
            "agent": agent, "at": time.time(), "attempt": attempt, "inputs_hash": info.get("inputs_hash") or "",
            "outputs": _outputs(sd), "edited": False, "check": verdict or ("person" if ok else "run failed"),
        }
        _save_state(root, state)
        _snapshot(root, sd)
    _bump(sd.name, agent, run=1)
    _append(root, "runs.jsonl", {
        "at": time.time(), "stage": sd.name, "agent": agent, "ok": ok, "attempt": attempt, "check": verdict,
        "next": nxt, "tokens_est": info.get("tokens_est", 0), "inputs": info.get("ledger", []),
        "skipped": info.get("skipped", []), "output_chars": len(output or ""),
    })
    return {"stage": sd.name, "check": verdict, "next": nxt, "check_output": check[1] if check else ""}


def overview(root: str | Path) -> dict[str, Any]:
    """Every stage with its check, whether it is stale, its last run and its declared inputs' size."""
    root = Path(root)
    recorded = (_state(root).get("stages") or {})
    rows = []
    for sd in stages(root):
        contract = parse_contract(_read(sd / "CONTEXT.md", 40_000))
        inputs = declared_inputs(sd, contract, root)
        rec = recorded.get(sd.name) or {}
        chars = sum(len(_read(i["file"], MAX_INPUT_CHARS)) for i in inputs if i.get("file") and _is_text(i["file"]))
        rows.append({
            "stage": sd.name,
            "check": check_line(sd) or "not checked",
            "agent": contract.get("agent") or rec.get("agent") or "",
            "stale": bool(rec.get("inputs_hash")) and rec["inputs_hash"] != inputs_hash(sd, inputs),
            "inputs": len(inputs),
            "missing_inputs": [i["path"] for i in inputs if not i.get("file")],
            "tokens_est": tokens_estimate(chars),
            "script_check": bool(script_check(sd, contract, root)),
            "owner_edited": bool(rec.get("edited")),
        })
    nxt, reason, _ = next_stage(root)
    return {"ok": True, "staged": bool(rows), "stages": rows, "next": nxt.name if nxt else "", "reason": reason,
            "edit_rates": {r["stage"]: (edit_rates(r["stage"]).get(r["stage"]) or {}) for r in rows}}
