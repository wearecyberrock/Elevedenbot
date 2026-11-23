"""Regression tests for Assimilis V2 monorepo agent revision tracking.

In Assimilis V2, ``hermes-agent/`` lives as a subdirectory inside the single
``/opt/assimilis`` repository. Committing UI, static, or documentation files
outside ``hermes-agent/`` must NOT change ``_read_agent_revision()`` or trip
``409 agent_runtime_stale`` on ``/api/chat/start``. Commits touching files
inside ``hermes-agent/`` must still update the tracked revision.
"""

from __future__ import annotations

from pathlib import Path
import subprocess

from api import agent_runtime


def _git(cwd: Path, *args: str) -> str:
    res = subprocess.run(
        ["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid", *args],
        cwd=cwd,
        check=True,
        capture_output=True,
        text=True,
    )
    return res.stdout.strip()


def test_monorepo_ignores_non_agent_commits_and_detects_agent_commits(tmp_path: Path):
    repo = tmp_path / "assimilis"
    agent_dir = repo / "hermes-agent"
    static_dir = repo / "server" / "static"
    agent_dir.mkdir(parents=True)
    static_dir.mkdir(parents=True)

    (agent_dir / "run_agent.py").write_text("class AIAgent:\n    v = 1\n", encoding="utf-8")
    (static_dir / "assimilis-notes.js").write_text("// v1\n", encoding="utf-8")

    _git(repo, "init", "-q")
    _git(repo, "add", ".")
    _git(repo, "commit", "-qm", "initial")

    module_path = (agent_dir / "run_agent.py").resolve()
    rev1 = agent_runtime._read_agent_revision(agent_dir, module_path=module_path)
    assert rev1 is not None

    # Commit a UI-only change outside hermes-agent/: tracked agent revision must stay identical.
    (static_dir / "assimilis-notes.js").write_text("// v2 ui polish\n", encoding="utf-8")
    _git(repo, "add", "server/static/assimilis-notes.js")
    _git(repo, "commit", "-qm", "ui polish")

    rev2 = agent_runtime._read_agent_revision(agent_dir, module_path=module_path)
    assert rev2 == rev1, "UI commit outside hermes-agent/ falsely changed agent revision"

    # Commit a change inside hermes-agent/: tracked agent revision must change.
    (agent_dir / "run_agent.py").write_text("class AIAgent:\n    v = 2\n", encoding="utf-8")
    _git(repo, "add", "hermes-agent/run_agent.py")
    _git(repo, "commit", "-qm", "agent update")

    rev3 = agent_runtime._read_agent_revision(agent_dir, module_path=module_path)
    assert rev3 is not None and rev3 != rev2, "commit inside hermes-agent/ was not detected"


def test_standalone_agent_repo_still_tracks_head(tmp_path: Path):
    agent_dir = tmp_path / "hermes-agent"
    agent_dir.mkdir()
    module_path = (agent_dir / "run_agent.py").resolve()
    module_path.write_text("class AIAgent:\n    v = 1\n", encoding="utf-8")
    _git(agent_dir, "init", "-q")
    _git(agent_dir, "add", "run_agent.py")
    _git(agent_dir, "commit", "-qm", "initial")

    rev = agent_runtime._read_agent_revision(agent_dir, module_path=module_path)
    assert rev == _git(agent_dir, "rev-parse", "HEAD")
