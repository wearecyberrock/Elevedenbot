"""Read-only git probes must never take .git/index.lock.

Seen on 2026-12-12: test runs left a 0-byte ``.git/index.lock`` in the real
checkout, so the owner's next ``git add``/``commit`` failed. The cause:
``api.updates._dirty_suffix`` (run at import, in pytest and in the test server)
ran ``git --no-optional-locks diff --binary HEAD`` with a 1s timeout.
``git diff`` ignores ``--no-optional-locks``: when files are stat-dirty its
auto-refresh takes index.lock, and a timeout kill leaves the lock behind.
The ICM workbench status/diff probes had the same problem.

These tests use a throwaway repo with a stat-dirty file. If a probe refreshed
the index, git rewrites ``.git/index``; a read-only probe leaves it byte-for-byte
the same and leaves no lock.
"""
import os
import shutil
import subprocess
import time

import pytest

import api.updates as updates
from api import icm_workbench

pytestmark = pytest.mark.skipif(shutil.which("git") is None, reason="git not installed")


def _git(repo, *args):
    subprocess.run(
        ["git", *args], cwd=str(repo), check=True,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def _stat_dirty_repo(path):
    """A repo whose one file has new stat data but unchanged content."""
    path.mkdir()
    _git(path, "init", "-q")
    _git(path, "config", "user.email", "t@t.co")
    _git(path, "config", "user.name", "Test")
    _git(path, "config", "core.autocrlf", "false")
    f = path / "a.txt"
    f.write_bytes(b"hello\n")
    _git(path, "add", "a.txt")
    _git(path, "commit", "-q", "-m", "init")
    f.write_bytes(b"hello\n")
    future = time.time() + 120
    os.utime(f, (future, future))
    return path


def _index(repo):
    return (repo / ".git" / "index").read_bytes()


def _assert_untouched(repo, before):
    assert not (repo / ".git" / "index.lock").exists()
    assert _index(repo) == before, "probe refreshed (and so locked) the index"


def test_plain_git_diff_does_refresh_the_index(tmp_path):
    """Control: proves the setup really triggers git's locking auto-refresh."""
    repo = _stat_dirty_repo(tmp_path / "repo")
    before = _index(repo)
    subprocess.run(
        ["git", "--no-optional-locks", "diff", "--binary", "HEAD", "--"],
        cwd=str(repo), check=True, capture_output=True,
    )
    assert _index(repo) != before


def test_updates_readonly_git_probes_never_touch_the_index(tmp_path):
    repo = _stat_dirty_repo(tmp_path / "repo")
    before = _index(repo)
    for args in (
        ["diff", "--binary", "HEAD", "--"],
        ["diff-index", "--quiet", "HEAD", "--"],
        ["describe", "--tags", "--always"],
        ["status", "--porcelain"],
    ):
        updates._run_git(args, repo, timeout=30)
        _assert_untouched(repo, before)
    assert updates._dirty_suffix(repo, timeout=30) == "-dirty"
    _assert_untouched(repo, before)


def test_workbench_status_and_diff_probes_never_touch_the_index(tmp_path, monkeypatch):
    repo = _stat_dirty_repo(tmp_path / "repo")
    before = _index(repo)
    monkeypatch.setattr(
        icm_workbench, "_resolve_wb_root",
        lambda wid: (repo, {"id": wid, "path": str(repo)}),
    )
    for body in ({"op": "status"}, {"op": "diff"}, {"op": "diff", "stat": True}):
        res, code = icm_workbench.git_action("wb", body)
        assert code == 200, res
        _assert_untouched(repo, before)
    icm_workbench._inspect_workbench_meta({"id": "wb", "path": str(repo)})
    _assert_untouched(repo, before)
