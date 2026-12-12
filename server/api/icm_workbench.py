"""Assimilis 3 — ICM Workbench, Git CLI Repo, ZIP Import/Export, Team Share & Profile Backup Engine.

Turns Interpretable Context Methodology (RinDig/icm-architect + RinDig/Interpretable-Context-Methodology)
and EdubaWare-style shared AI folders into a first-class, vendor-neutral Assimilis capability:

- Register any local folder, clone any Git repo, import a .zip, or scaffold a fresh ICM workspace
  (pipeline, record-library, knowledge-bundle, context-map, system-map).
- Run the bundled `icm-architect` scripts (`index.py`, `links.py`, `quotes.py`, `viz.py`) directly
  from the API/UI for walk-tests, link validation, quote auditing, and stage graphs.
- Deterministically inject `AGENTS.md` + `CONTEXT.md` + `OPINION.md` into EVERY Assimilis agent
  (Hermes, Antigravity, Codex, Claude Code, Bot HQ).
- Full Git CLI repo controls (`status`, `branches`, `diff`, isolated per-agent `worktree`, `commit`, `push`).
- Shareable workbench links (Shared Workbench vs Per-User Clone, read/write, expiry) + 1-click Profile Backup (.zip).
"""
from __future__ import annotations

import io
import json
import logging
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_LOCK = threading.RLock()
_REPO_ROOT = Path(__file__).resolve().parents[2]
_ICM_SCRIPTS_CANDIDATES = (
    _REPO_ROOT / "hermes-agent" / "skills" / "autonomous-ai-agents" / "icm-architect" / "scripts",
    _REPO_ROOT / "data" / "home" / "skills" / "autonomous-ai-agents" / "icm-architect" / "scripts",
)
_SKIP_EXPORT_PARTS = frozenset({
    ".git", "node_modules", ".venv", "venv", "__pycache__", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".assimilis-worktrees", ".DS_Store",
    "dist", "build", ".next", ".turbo", ".tools", "target",
})
_SECRET_FILENAMES = frozenset({".env", "auth.json", "credentials.json", ".credentials.json"})

ICM_FORMS: dict[str, dict[str, Any]] = {
    "pipeline": {
        "label": "Sequential Pipeline",
        "description": "Numbered stage folders (01_research → 02_build → 03_review) with explicit checks between stages.",
        "stages": [
            ("01_research", "Gather inputs, evidence, constraints, and references.", "Human or small-model check: inputs complete and grounded."),
            ("02_build", "Produce the primary artifact or implementation from 01_research/output/.", "Script/test check: builds cleanly and meets contract."),
            ("03_review", "Audit outputs against OPINION.md, verify edge cases, and package deliverables.", "Human check: approve before shipping."),
        ],
    },
    "record-library": {
        "label": "Record Library",
        "description": "Shared process rules (_shared/) plus one isolated ICM folder per client, project, or record.",
        "stages": [
            ("_shared", "Reusable SOPs, style rules, templates, and pricing/brand standards.", "Keep lean and versioned."),
            ("records", "Shelf of per-record folders (each with its own CONTEXT.md and status.md).", "Each record tracks its own stage."),
        ],
    },
    "knowledge-bundle": {
        "label": "Knowledge Bundle",
        "description": "Structured research vault with sources/, claims/, concepts/, and quote-verified synthesis.",
        "stages": [
            ("01_sources", "Raw transcripts, articles, specs, and notes with stable source IDs.", "Every file has a source header."),
            ("02_claims", "Atomic extracted claims quoting exact lines from 01_sources/.", "Run quotes.py check: 100% verbatim match."),
            ("03_synthesis", "Decision briefs and specs built strictly from verified claims.", "Run links.py walk-test."),
        ],
    },
    "context-map": {
        "label": "Context Map",
        "description": "High-level catalog routing any cold agent across multiple repos, domains, or workflows.",
        "stages": [
            ("domains", "One markdown brief per business or technical domain.", "Pointers stay valid via links.py."),
            ("playbooks", "Repeatable runbooks and checklists referenced by agents.", "Each playbook ends with a check."),
        ],
    },
    "system-map": {
        "label": "System Map",
        "description": "Full engineering workspace mapping architecture, decisions, active worktrees, and verification.",
        "stages": [
            ("01_architecture", "System topology, contracts, APIs, and constraints.", "Reviewed before major edits."),
            ("02_execution", "Active tasks, diffs, and per-agent worktree notes.", "Tests & lint checks pass."),
            ("03_verification", "Audit logs, release checklists, and rollback plans.", "Walk-test passes cleanly."),
        ],
    },
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _state_dir() -> Path:
    from api import agent_delegation
    d = agent_delegation._state_dir()
    d.mkdir(parents=True, exist_ok=True)
    return d


def _registry_path() -> Path:
    return _state_dir() / "workbenches.json"


def _shares_path() -> Path:
    return _state_dir() / "workbench_shares.json"


def _workbenches_root() -> Path:
    p = _state_dir() / "workbenches"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _icm_scripts_dir() -> Path | None:
    for c in _ICM_SCRIPTS_CANDIDATES:
        if c.is_dir():
            return c
    return None


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)[:48] or ("wb-" + uuid.uuid4().hex[:6])


def _run_subprocess(cmd: list[str], *, cwd: str | Path | None = None, timeout: int = 90) -> tuple[int, str, str]:
    kwargs: dict[str, Any] = {
        "cwd": str(cwd) if cwd else None,
        "capture_output": True,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "timeout": timeout,
        "stdin": subprocess.DEVNULL,
    }
    if os.name == "nt":
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        proc = subprocess.run(cmd, **kwargs)
        return proc.returncode, proc.stdout or "", proc.stderr or ""
    except FileNotFoundError as exc:
        return 127, "", f"Command not found: {cmd[0]} ({exc})"
    except subprocess.TimeoutExpired:
        return 124, "", f"Command timed out after {timeout}s"


def _git_bin() -> str:
    return shutil.which("git") or ("git.exe" if os.name == "nt" else "git")


def _git_read(git: str | None = None) -> list[str]:
    """Git argv prefix for read-only probes (status, diff) that never takes .git/index.lock.

    Plain ``git status`` / ``git diff`` refresh the index and hold the lock while
    they do; if the probe is killed at its timeout the 0-byte lock stays and the
    owner's next ``git add``/``commit`` fails. ``--no-optional-locks`` covers
    status; ``diff`` ignores it, so its auto-refresh is switched off too.
    """
    return [git or _git_bin(), "--no-optional-locks", "-c", "diff.autoRefreshIndex=false"]


def _load_state() -> dict[str, Any]:
    with _LOCK:
        try:
            data = json.loads(_registry_path().read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault("workbenches", [])
                data.setdefault("active_id", "")
                return data
        except (OSError, ValueError):
            pass
        return {"workbenches": [], "active_id": ""}


def _save_state(data: dict[str, Any]) -> None:
    with _LOCK:
        p = _registry_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, p)


def _ensure_default_workbenches(state: dict[str, Any]) -> bool:
    """Seed the Assimilis repo itself (and default workspace if present) on first run so the UI is immediately useful."""
    existing_paths = {str(Path(w.get("path", "")).resolve()).lower() for w in state.get("workbenches") or [] if w.get("path")}
    changed = False
    defaults: list[tuple[str, str, Path, str]] = [
        ("wb-assimilis-repo", "Assimilis OS (This Repo)", _REPO_ROOT, "system-map"),
    ]
    user_ws = Path.home() / "workspace"
    if user_ws.is_dir():
        defaults.append(("wb-user-workspace", "Local Workspace", user_ws, "pipeline"))
    for wid, name, path, form in defaults:
        if not path.is_dir():
            continue
        norm = str(path.resolve()).lower()
        if norm in existing_paths:
            continue
        state["workbenches"].append({
            "id": wid,
            "name": name,
            "path": str(path.resolve()),
            "form": form,
            "description": "Registered local workbench",
            "created_at": _utc_now(),
            "updated_at": _utc_now(),
        })
        existing_paths.add(norm)
        changed = True
    if not state.get("active_id") and state["workbenches"]:
        state["active_id"] = state["workbenches"][0]["id"]
        changed = True
    return changed


def _inspect_workbench_meta(wb: dict[str, Any]) -> dict[str, Any]:
    root = Path(str(wb.get("path") or ""))
    exists = root.is_dir()
    is_git = exists and (root / ".git").exists()
    has_agents_md = exists and (root / "AGENTS.md").is_file()
    has_context_md = exists and (root / "CONTEXT.md").is_file()
    has_opinion_md = exists and (root / "OPINION.md").is_file()
    stages: list[dict[str, Any]] = []
    if exists:
        for child in sorted(root.iterdir()):
            if not child.is_dir() or child.name.startswith(".") or child.name in _SKIP_EXPORT_PARTS:
                continue
            if re.match(r"^\d{2}[_-]", child.name) or (child / "CONTEXT.md").is_file():
                st_line = ""
                st_file = child / "status.md"
                if st_file.is_file():
                    try:
                        st_line = st_file.read_text(encoding="utf-8", errors="replace").splitlines()[0].strip()[:80]
                    except Exception:
                        pass
                check = ""
                try:  # ICM stage check (api/icm_runner.py): output/check.md's first line, "pass" or "fail: why"
                    check = (child / "output" / "check.md").read_text(encoding="utf-8", errors="replace").splitlines()[0].strip()[:80]
                except (OSError, IndexError):
                    pass
                stages.append({
                    "name": child.name,
                    "has_context": (child / "CONTEXT.md").is_file(),
                    "has_output": (child / "output").is_dir(),
                    "status": st_line or "ready",
                    "check": check,
                })
    branch = ""
    dirty_count = 0
    if is_git:
        rc, out, _ = _run_subprocess([_git_bin(), "rev-parse", "--abbrev-ref", "HEAD"], cwd=root, timeout=5)
        if rc == 0:
            branch = out.strip()
        rc2, out2, _ = _run_subprocess([*_git_read(), "status", "--porcelain"], cwd=root, timeout=5)
        if rc2 == 0:
            dirty_count = len([ln for ln in out2.splitlines() if ln.strip()])
    return {
        **wb,
        "exists": exists,
        "is_git": is_git,
        "branch": branch,
        "dirty_count": dirty_count,
        "icm_ready": has_agents_md and has_context_md,
        "has_agents_md": has_agents_md,
        "has_context_md": has_context_md,
        "has_opinion_md": has_opinion_md,
        "stages": stages,
    }


def list_workbenches() -> dict[str, Any]:
    with _LOCK:
        state = _load_state()
        if _ensure_default_workbenches(state):
            _save_state(state)
        items = [_inspect_workbench_meta(w) for w in state.get("workbenches") or []]
        active_id = str(state.get("active_id") or (items[0]["id"] if items else ""))
    return {
        "ok": True,
        "active_id": active_id,
        "workbenches": items,
        "forms": ICM_FORMS,
        "icm_scripts_available": _icm_scripts_dir() is not None,
    }


def get_workbench(wb_id: str) -> dict[str, Any] | None:
    state = _load_state()
    if _ensure_default_workbenches(state):
        _save_state(state)
    for w in state.get("workbenches") or []:
        if w.get("id") == wb_id:
            return _inspect_workbench_meta(w)
    return None


def set_active_workbench(wb_id: str) -> tuple[dict[str, Any], int]:
    with _LOCK:
        state = _load_state()
        if not any(w.get("id") == wb_id for w in state.get("workbenches") or []):
            return {"ok": False, "error": f"Workbench '{wb_id}' not found"}, 404
        state["active_id"] = wb_id
        _save_state(state)
    return {"ok": True, "active_id": wb_id, "workbench": get_workbench(wb_id)}, 200


def get_active_workbench() -> dict[str, Any] | None:
    state = _load_state()
    if _ensure_default_workbenches(state):
        _save_state(state)
    aid = str(state.get("active_id") or "")
    for w in state.get("workbenches") or []:
        if w.get("id") == aid:
            return _inspect_workbench_meta(w)
    return _inspect_workbench_meta(state["workbenches"][0]) if state.get("workbenches") else None


def _write_icm_scaffold(root: Path, name: str, form: str, description: str, opinion: str = "") -> list[str]:
    """Create canonical ICM files (AGENTS.md, CLAUDE.md pointer, CONTEXT.md, OPINION.md, status.md, stages)."""
    spec = ICM_FORMS.get(form) or ICM_FORMS["pipeline"]
    root.mkdir(parents=True, exist_ok=True)
    created: list[str] = []

    stage_rows = "\n".join(f"| `{s}/` | {desc} | {chk} |" for s, desc, chk in spec["stages"])
    files: dict[str, str] = {
        "AGENTS.md": (
            f"# {name}\n\n"
            f"> ICM Workspace ({spec['label']}) — folder structure as agent architecture.\n"
            f"> Cold-start rule: read `AGENTS.md` → `CONTEXT.md` → `OPINION.md` → `status.md`, then enter only the active stage folder.\n\n"
            f"## Workspace Map\n\n"
            f"| Path | Purpose | Stage Check |\n"
            f"|---|---|---|\n"
            f"| `CONTEXT.md` | Mission, scope, constraints, and Definition of Done | Contract |\n"
            f"| `OPINION.md` | Taste, standards, non-negotiables, and human voice | Quality bar |\n"
            f"| `status.md` | Current stage, active owner/agent, and blockers | Live state |\n"
            f"{stage_rows}\n\n"
            f"## Operating Rules\n"
            f"1. **One stage, one job.** Do not skip ahead before the current stage check passes.\n"
            f"2. **Plain text is state.** Write artifacts into the active stage's `output/` folder and update `status.md`.\n"
            f"3. **Walk test.** Any fresh agent (Hermes, Antigravity, Codex, Claude Code) must be able to pick up from disk alone.\n"
        ),
        "CLAUDE.md": "Read `AGENTS.md` first — it is the single entry point for this ICM workspace.\n",
        "CONTEXT.md": (
            f"---\n"
            f"name: \"{name}\"\n"
            f"form: \"{form}\"\n"
            f"description: \"{description or spec['description']}\"\n"
            f"created: \"{_utc_now()}\"\n"
            f"---\n\n"
            f"# Context & Contract — {name}\n\n"
            f"## Mission\n{description or 'Describe what this workspace produces and who it serves.'}\n\n"
            f"## Inputs\n- Reference files, user notes, and prior stage outputs.\n\n"
            f"## Deliverables\n- Verified files inside each stage's `output/` folder.\n\n"
            f"## Verification (Walk Test)\n"
            f"- All markdown pointers resolve cleanly (`links.py`).\n"
            f"- `status.md` reflects real on-disk state.\n"
        ),
        "OPINION.md": (
            f"# Opinion & Taste — {name}\n\n"
            f"{opinion or '- Prefer clarity, real verification, and plain files over bloated abstractions.\n- Never fabricate test results, links, or metrics.\n- Keep human-in-the-loop checkpoints explicit before external actions.'}\n"
        ),
        "status.md": (
            f"active_stage: {spec['stages'][0][0]}\n"
            f"state: ready\n"
            f"updated: {_utc_now()}\n\n"
            f"## Next Action\nStart `{spec['stages'][0][0]}/` by reading `{spec['stages'][0][0]}/CONTEXT.md`.\n"
        ),
    }

    for fname, content in files.items():
        fpath = root / fname
        if not fpath.exists():
            fpath.write_text(content, encoding="utf-8")
            created.append(fname)

    for sname, sdesc, schk in spec["stages"]:
        sdir = root / sname
        (sdir / "output").mkdir(parents=True, exist_ok=True)
        sctx = sdir / "CONTEXT.md"
        if not sctx.exists():
            sctx.write_text(
                f"# Stage: {sname}\n\n"
                f"## Job\n{sdesc}\n\n"
                f"## Inputs\n- Root `../CONTEXT.md`, `../OPINION.md`, and prior stage outputs.\n\n"
                f"## Output\n- Write stage deliverables into `output/`.\n\n"
                f"## Check\n{schk}\n",
                encoding="utf-8",
            )
            created.append(f"{sname}/CONTEXT.md")
        sst = sdir / "status.md"
        if not sst.exists():
            sst.write_text("pending\n", encoding="utf-8")
            created.append(f"{sname}/status.md")

    return created


def create_workbench(
    *,
    name: str,
    path: str = "",
    form: str = "pipeline",
    description: str = "",
    opinion: str = "",
    scaffold_icm: bool = True,
    git_init: bool = False,
    git_url: str = "",
) -> tuple[dict[str, Any], int]:
    """Create a new ICM workbench, register an existing local folder, or clone a Git repository."""
    clean_name = " ".join(str(name or "").split())[:100]
    if not clean_name and git_url:
        clean_name = Path(git_url.rstrip("/").split("/")[-1]).stem
    if not clean_name and path:
        clean_name = Path(path).name or "Workspace"
    if not clean_name:
        return {"ok": False, "error": "Workbench name, folder path, or Git URL is required"}, 400

    slug = _slug(clean_name)
    wid = f"wb-{slug}-{uuid.uuid4().hex[:5]}"

    if git_url:
        target = Path(path).expanduser() if path else (_workbenches_root() / slug)
        if target.exists() and any(target.iterdir()):
            target = _workbenches_root() / f"{slug}-{uuid.uuid4().hex[:4]}"
        target.parent.mkdir(parents=True, exist_ok=True)
        rc, out, err = _run_subprocess([_git_bin(), "clone", "--depth", "50", git_url.strip(), str(target)], timeout=180)
        if rc != 0:
            return {"ok": False, "error": f"git clone failed: {(err or out).strip()[-400:]}"}, 400
    elif path:
        target = Path(path).expanduser().resolve()
        if not target.exists():
            target.mkdir(parents=True, exist_ok=True)
    else:
        target = _workbenches_root() / slug
        if target.exists() and any(target.iterdir()):
            target = _workbenches_root() / f"{slug}-{uuid.uuid4().hex[:4]}"
        target.mkdir(parents=True, exist_ok=True)

    created_files: list[str] = []
    if scaffold_icm:
        created_files = _write_icm_scaffold(target, clean_name, form, description, opinion=opinion)

    if git_init and not (target / ".git").exists():
        _run_subprocess([_git_bin(), "init"], cwd=target, timeout=15)

    entry = {
        "id": wid,
        "name": clean_name,
        "path": str(target.resolve()),
        "form": form if form in ICM_FORMS else "pipeline",
        "description": description or "",
        "git_url": git_url or "",
        "created_at": _utc_now(),
        "updated_at": _utc_now(),
    }
    with _LOCK:
        state = _load_state()
        _ensure_default_workbenches(state)
        state["workbenches"].append(entry)
        state["active_id"] = wid
        _save_state(state)

    return {
        "ok": True,
        "workbench": _inspect_workbench_meta(entry),
        "created_files": created_files,
    }, 200


def delete_workbench(wb_id: str, *, delete_files: bool = False) -> tuple[dict[str, Any], int]:
    with _LOCK:
        state = _load_state()
        target = next((w for w in state.get("workbenches") or [] if w.get("id") == wb_id), None)
        if not target:
            return {"ok": False, "error": "Workbench not found"}, 404
        state["workbenches"] = [w for w in state["workbenches"] if w.get("id") != wb_id]
        if state.get("active_id") == wb_id:
            state["active_id"] = state["workbenches"][0]["id"] if state["workbenches"] else ""
        _save_state(state)
    # Never delete files outside managed _workbenches_root()
    if delete_files and target.get("path"):
        p = Path(target["path"]).resolve()
        try:
            p.relative_to(_workbenches_root().resolve())
            shutil.rmtree(p, ignore_errors=True)
        except ValueError:
            pass
    return {"ok": True, "deleted": wb_id, "active_id": state.get("active_id", "")}, 200


def _resolve_wb_root(wb_id: str) -> tuple[Path | None, dict[str, Any] | None]:
    wb = get_workbench(wb_id)
    if not wb:
        return None, None
    root = Path(str(wb.get("path") or "")).resolve()
    if not root.is_dir():
        return None, wb
    return root, wb


def _safe_rel_path(root: Path, rel_path: str) -> Path | None:
    clean = str(rel_path or "").strip().replace("\\", "/").lstrip("/")
    if not clean or ".." in Path(clean).parts:
        return None
    full = (root / clean).resolve()
    try:
        full.relative_to(root)
    except ValueError:
        return None
    return full


def list_files(wb_id: str, *, max_files: int = 250) -> tuple[dict[str, Any], int]:
    root, wb = _resolve_wb_root(wb_id)
    if not root:
        return {"ok": False, "error": "Workbench not found"}, 404
    entries: list[dict[str, Any]] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in _SKIP_EXPORT_PARTS and not d.startswith(".git"))
        rel_dir = Path(dirpath).relative_to(root)
        depth = len(rel_dir.parts)
        if depth > 4:
            dirnames[:] = []
            continue
        if depth > 0:
            entries.append({"path": rel_dir.as_posix(), "type": "dir", "depth": depth})
        for fn in sorted(filenames):
            if fn in _SECRET_FILENAMES:
                continue
            fp = Path(dirpath) / fn
            rel = fp.relative_to(root).as_posix()
            try:
                sz = fp.stat().st_size
            except OSError:
                sz = 0
            entries.append({"path": rel, "type": "file", "size": sz, "depth": depth})
            if len(entries) >= max_files:
                break
        if len(entries) >= max_files:
            break
    return {"ok": True, "workbench": wb, "files": entries, "truncated": len(entries) >= max_files}, 200


def read_file_content(wb_id: str, rel_path: str) -> tuple[dict[str, Any], int]:
    root, _ = _resolve_wb_root(wb_id)
    if not root:
        return {"ok": False, "error": "Workbench not found"}, 404
    fp = _safe_rel_path(root, rel_path)
    if not fp or not fp.is_file() or fp.name in _SECRET_FILENAMES:
        return {"ok": False, "error": "File not found or restricted"}, 404
    try:
        raw = fp.read_bytes()[:200_000]
        text = raw.decode("utf-8", errors="replace")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}, 500
    return {"ok": True, "path": rel_path, "content": text, "size": fp.stat().st_size}, 200


def write_file_content(wb_id: str, rel_path: str, content: str) -> tuple[dict[str, Any], int]:
    root, _ = _resolve_wb_root(wb_id)
    if not root:
        return {"ok": False, "error": "Workbench not found"}, 404
    fp = _safe_rel_path(root, rel_path)
    if not fp or fp.name in _SECRET_FILENAMES:
        return {"ok": False, "error": "Invalid or restricted path"}, 400
    try:
        fp.parent.mkdir(parents=True, exist_ok=True)
        fp.write_text(str(content or ""), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}, 500
    return {"ok": True, "path": rel_path, "bytes": len(str(content or "").encode("utf-8"))}, 200


def run_icm_action(wb_id: str, action: str, *, form: str = "pipeline") -> tuple[dict[str, Any], int]:
    """Run real bundled `icm-architect` scripts (`index`, `links`, `quotes`, `viz`, `walk_test`, `scaffold`)."""
    root, wb = _resolve_wb_root(wb_id)
    if not root or not wb:
        return {"ok": False, "error": "Workbench not found"}, 404
    act = str(action or "walk_test").strip().lower()

    if act == "scaffold":
        created = _write_icm_scaffold(root, wb["name"], form or wb.get("form") or "pipeline", wb.get("description") or "")
        return {"ok": True, "action": "scaffold", "created_files": created, "workbench": get_workbench(wb_id)}, 200

    scripts_dir = _icm_scripts_dir()
    script_map = {
        "index": "index.py",
        "links": "links.py",
        "quotes": "quotes.py",
        "viz": "viz.py",
    }

    if act in script_map:
        if not scripts_dir or not (scripts_dir / script_map[act]).is_file():
            return {"ok": False, "error": f"Bundled icm-architect script {script_map[act]} not found"}, 404
        rc, out, err = _run_subprocess([sys.executable, str(scripts_dir / script_map[act]), str(root)], cwd=root, timeout=60)
        return {
            "ok": rc == 0,
            "action": act,
            "returncode": rc,
            "stdout": out[:16000],
            "stderr": err[:4000],
        }, 200

    if act == "walk_test":
        checks: list[dict[str, Any]] = []
        for fname in ("AGENTS.md", "CONTEXT.md", "OPINION.md", "status.md"):
            ok_f = (root / fname).is_file()
            checks.append({"check": fname, "ok": ok_f, "detail": "present" if ok_f else "missing"})
        links_res = {"ok": True, "stdout": "", "stderr": ""}
        if scripts_dir and (scripts_dir / "links.py").is_file():
            rc, out, err = _run_subprocess([sys.executable, str(scripts_dir / "links.py"), str(root)], cwd=root, timeout=60)
            links_res = {"ok": rc == 0, "stdout": out[:8000], "stderr": err[:2000]}
            checks.append({"check": "links.py (pointer audit)", "ok": rc == 0, "detail": (out or err or "checked").strip()[:240]})
        viz_out = ""
        if scripts_dir and (scripts_dir / "viz.py").is_file():
            rc_v, out_v, _ = _run_subprocess([sys.executable, str(scripts_dir / "viz.py"), str(root)], cwd=root, timeout=45)
            if rc_v == 0:
                viz_out = out_v[:10000]
        passed = sum(1 for c in checks if c["ok"])
        return {
            "ok": passed == len(checks),
            "action": "walk_test",
            "score": f"{passed}/{len(checks)}",
            "checks": checks,
            "links": links_res,
            "viz": viz_out,
        }, 200

    return {"ok": False, "error": f"Unknown ICM action: {act}"}, 400


def workbench_context_block(wb_id: str = "", *, max_chars: int = 3800) -> str:
    """Deterministic `AGENTS.md` + `CONTEXT.md` + `OPINION.md` + `status.md` context injection
    for cold-start execution across ANY Assimilis agent or model."""
    wb = get_workbench(wb_id) if wb_id else get_active_workbench()
    if not wb or not wb.get("exists"):
        return ""
    root = Path(str(wb["path"]))
    parts: list[str] = [
        f"[Active ICM Workbench: {wb['name']} ({root}) | Branch: {wb.get('branch') or 'local'}]"
    ]
    budget = max_chars
    for fname, limit in (("AGENTS.md", 1200), ("CONTEXT.md", 1000), ("OPINION.md", 800), ("status.md", 500)):
        fp = root / fname
        if not fp.is_file() or budget <= 120:
            continue
        try:
            txt = fp.read_text(encoding="utf-8", errors="replace").strip()
        except OSError:
            continue
        if not txt:
            continue
        snippet = txt[: min(limit, budget)]
        parts.append(f"### {fname}\n{snippet}")
        budget -= len(snippet)
    if len(parts) == 1:
        return ""
    return "\n\n".join(parts) + "\n\n"


# ── Git CLI Repo Operations ──────────────────────────────────────────────────

def git_action(wb_id: str, body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    root, wb = _resolve_wb_root(wb_id)
    if not root or not wb:
        return {"ok": False, "error": "Workbench not found"}, 404
    op = str(body.get("op") or "status").strip().lower()
    git = _git_bin()

    if op == "init":
        rc, out, err = _run_subprocess([git, "init"], cwd=root, timeout=15)
        return {"ok": rc == 0, "op": op, "stdout": out, "stderr": err}, 200 if rc == 0 else 400

    if not (root / ".git").exists():
        if op == "status":  # reading status of a plain folder is a normal answer, not a client error
            return {"ok": True, "is_git": False}, 200
        return {"ok": False, "is_git": False, "error": "This folder is not a Git repository yet. Click 'git init' first."}, 400

    if op == "status":
        _, branch, _ = _run_subprocess([git, "rev-parse", "--abbrev-ref", "HEAD"], cwd=root, timeout=10)
        _, status_out, _ = _run_subprocess([*_git_read(git), "status", "--short"], cwd=root, timeout=10)
        _, log_out, _ = _run_subprocess([git, "log", "-n", "8", "--oneline", "--decorate"], cwd=root, timeout=10)
        _, br_out, _ = _run_subprocess([git, "branch", "--format=%(refname:short)"], cwd=root, timeout=10)
        _, wt_out, _ = _run_subprocess([git, "worktree", "list", "--porcelain"], cwd=root, timeout=10)
        worktrees = _parse_worktrees(wt_out)
        return {
            "ok": True,
            "is_git": True,
            "branch": branch.strip(),
            "branches": [b.strip() for b in br_out.splitlines() if b.strip()],
            "status_lines": [ln for ln in status_out.splitlines() if ln.strip()],
            "commits": [ln for ln in log_out.splitlines() if ln.strip()],
            "worktrees": worktrees,
        }, 200

    if op == "diff":
        rel = str(body.get("path") or "").strip()
        cmd = [*_git_read(git), "diff", "--stat"] if body.get("stat") else [*_git_read(git), "diff"]
        if rel:
            cmd += ["--", rel]
        rc, out, err = _run_subprocess(cmd, cwd=root, timeout=20)
        return {"ok": rc == 0, "op": op, "diff": out[:40000], "stderr": err[:2000]}, 200

    if op == "worktree_add":
        agent = _slug(str(body.get("agent") or "agent"))
        task_slug = _slug(str(body.get("branch_slug") or uuid.uuid4().hex[:6]))
        branch_name = f"agent/{agent}-{task_slug}"
        wt_dir = root / ".assimilis-worktrees" / f"{agent}-{task_slug}"
        wt_dir.parent.mkdir(parents=True, exist_ok=True)
        rc, out, err = _run_subprocess([git, "worktree", "add", "-b", branch_name, str(wt_dir)], cwd=root, timeout=30)
        if rc != 0:
            return {"ok": False, "error": (err or out).strip()[-400:]}, 400
        return {"ok": True, "op": op, "branch": branch_name, "path": str(wt_dir), "stdout": out}, 200

    if op == "worktree_remove":
        wt_path = str(body.get("path") or "").strip()
        if not wt_path:
            return {"ok": False, "error": "worktree path required"}, 400
        rc, out, err = _run_subprocess([git, "worktree", "remove", "--force", wt_path], cwd=root, timeout=20)
        return {"ok": rc == 0, "op": op, "stdout": out, "stderr": err}, 200 if rc == 0 else 400

    if op == "commit":
        msg = " ".join(str(body.get("message") or "").split())[:200]
        if not msg:
            return {"ok": False, "error": "Commit message is required"}, 400
        _run_subprocess([git, "add", "-A"], cwd=root, timeout=20)
        rc, out, err = _run_subprocess([git, "commit", "-m", msg], cwd=root, timeout=30)
        return {"ok": rc == 0, "op": op, "stdout": out[:4000], "stderr": err[:2000]}, 200 if rc == 0 else 400

    if op == "push":
        remote = str(body.get("remote") or "origin").strip()
        branch = str(body.get("branch") or "").strip()
        cmd = [git, "push", "-u", remote, branch] if branch else [git, "push"]
        rc, out, err = _run_subprocess(cmd, cwd=root, timeout=60)
        return {"ok": rc == 0, "op": op, "stdout": out[:4000], "stderr": err[:2000]}, 200 if rc == 0 else 400

    return {"ok": False, "error": f"Unknown git op: {op}"}, 400


def _parse_worktrees(porcelain: str) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    cur: dict[str, str] = {}
    for ln in porcelain.splitlines():
        if not ln.strip():
            if cur:
                out.append(cur)
                cur = {}
            continue
        if ln.startswith("worktree "):
            cur["path"] = ln[9:].strip()
        elif ln.startswith("HEAD "):
            cur["head"] = ln[5:].strip()[:10]
        elif ln.startswith("branch "):
            cur["branch"] = ln[7:].strip().replace("refs/heads/", "")
    if cur:
        out.append(cur)
    return out


# ── ZIP Import/Export & EdubaWare-Style Shared Links ─────────────────────────

def export_workbench_zip(wb_id: str) -> tuple[bytes | None, str, str]:
    root, wb = _resolve_wb_root(wb_id)
    if not root or not wb:
        return None, "", "Workbench not found"
    buf = io.BytesIO()
    count = 0
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in _SKIP_EXPORT_PARTS and not d.startswith(".git")]
            for fn in filenames:
                if fn in _SECRET_FILENAMES:
                    continue
                fp = Path(dirpath) / fn
                rel = fp.relative_to(root).as_posix()
                try:
                    if fp.stat().st_size > 15 * 1024 * 1024:
                        continue
                    zf.write(fp, arcname=rel)
                    count += 1
                except OSError:
                    continue
                if count >= 2000:
                    break
            if count >= 2000:
                break
    return buf.getvalue(), f"{_slug(wb['name'])}.zip", ""


def import_workbench_zip(name: str, raw_zip: bytes, *, ensure_icm: bool = True) -> tuple[dict[str, Any], int]:
    if not raw_zip or len(raw_zip) > 50 * 1024 * 1024:
        return {"ok": False, "error": "ZIP must be between 1 byte and 50 MB"}, 400
    clean_name = " ".join(str(name or "Imported Workbench").split())[:100]
    slug = _slug(clean_name)
    target = _workbenches_root() / f"{slug}-{uuid.uuid4().hex[:4]}"
    target.mkdir(parents=True, exist_ok=True)
    extracted = 0
    try:
        with zipfile.ZipFile(io.BytesIO(raw_zip), "r") as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                rel = info.filename.replace("\\", "/").lstrip("/")
                if not rel or ".." in Path(rel).parts or Path(rel).name in _SECRET_FILENAMES:
                    continue
                dest = (target / rel).resolve()
                try:
                    dest.relative_to(target.resolve())
                except ValueError:
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, open(dest, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                extracted += 1
                if extracted >= 2000:
                    break
    except zipfile.BadZipFile:
        shutil.rmtree(target, ignore_errors=True)
        return {"ok": False, "error": "Invalid ZIP archive"}, 400

    res, st = create_workbench(
        name=clean_name,
        path=str(target),
        form="pipeline",
        description=f"Imported from ZIP ({extracted} files)",
        scaffold_icm=ensure_icm,
    )
    if st == 200:
        res["extracted_files"] = extracted
    return res, st


def create_share_link(
    wb_id: str,
    *,
    mode: str = "shared",
    permission: str = "read",
    expires_hours: int = 168,
) -> tuple[dict[str, Any], int]:
    wb = get_workbench(wb_id)
    if not wb:
        return {"ok": False, "error": "Workbench not found"}, 404
    token = "wb_" + secrets.token_hex(16)
    now = time.time()
    rec = {
        "token": token,
        "workbench_id": wb_id,
        "workbench_name": wb["name"],
        "mode": "clone" if mode == "clone" else "shared",
        "permission": "write" if permission == "write" else "read",
        "created_at": _utc_now(),
        "expires_at": now + max(1, min(int(expires_hours or 168), 24 * 365)) * 3600,
    }
    with _LOCK:
        shares: dict[str, Any] = {}
        try:
            shares = json.loads(_shares_path().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            shares = {}
        shares[token] = rec
        _shares_path().write_text(json.dumps(shares, indent=2), encoding="utf-8")
    return {"ok": True, "share": {**rec, "url_path": f"/delegation?share={token}"}}, 200


def resolve_share_link(token: str) -> tuple[dict[str, Any], int]:
    try:
        shares = json.loads(_shares_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        shares = {}
    rec = shares.get(str(token or "").strip())
    if not isinstance(rec, dict):
        return {"ok": False, "error": "Share link not found"}, 404
    if time.time() > float(rec.get("expires_at") or 0):
        return {"ok": False, "error": "Share link expired"}, 410
    wb = get_workbench(str(rec.get("workbench_id") or ""))
    if not wb:
        return {"ok": False, "error": "Shared workbench no longer exists"}, 404
    return {"ok": True, "share": rec, "workbench": wb}, 200


# ── Hermes 1.0 Portable Profile Backup (.zip) ────────────────────────────────

def export_profile_backup_zip() -> tuple[bytes, str]:
    """Package Assimilis config, skills, memories, routes, board, and workbench metadata into one portable .zip
    (automatically excluding secrets: .env, auth.json, credentials.json)."""
    hermes_home = Path(os.environ.get("HERMES_HOME") or (_REPO_ROOT / "data" / "home"))
    buf = io.BytesIO()
    include_items = [
        "config.yaml",
        "SOUL.md",
        "memories",
        "skills",
        "webui/agent_models.json",
        "webui/delegation_routes.json",
        "webui/delegation_board.json",
        "webui/workbenches.json",
    ]
    manifest: list[str] = []
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in include_items:
            p = hermes_home / rel
            if p.is_file() and p.name not in _SECRET_FILENAMES:
                zf.write(p, arcname=rel)
                manifest.append(rel)
            elif p.is_dir():
                for dirpath, dirnames, filenames in os.walk(p):
                    dirnames[:] = [d for d in dirnames if d not in _SKIP_EXPORT_PARTS]
                    for fn in filenames:
                        if fn in _SECRET_FILENAMES:
                            continue
                        fp = Path(dirpath) / fn
                        arc = fp.relative_to(hermes_home).as_posix()
                        try:
                            if fp.stat().st_size <= 5 * 1024 * 1024:
                                zf.write(fp, arcname=arc)
                                manifest.append(arc)
                        except OSError:
                            continue
        zf.writestr(
            "ASSIMILIS_BACKUP_MANIFEST.json",
            json.dumps({
                "version": "assimilis-3",
                "exported_at": _utc_now(),
                "file_count": len(manifest),
                "secrets_excluded": sorted(_SECRET_FILENAMES),
            }, indent=2),
        )
    ts = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    return buf.getvalue(), f"assimilis-profile-backup-{ts}.zip"
