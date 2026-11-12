"""Sandbox for Assimilis Object World native code runs (ASCI "native" mode).

Native runs compile and execute code sent from the canvas, including code an AI
wrote. They are refused unless all of these hold (fail closed):

* the operator switched them on with ``ASSIMILIS_ASCI_NATIVE=1``;
* the server can start each run in an empty network namespace (``unshare``);
* the server can drop each run to a separate unprivileged account (``setpriv``),
  by default ``nobody``, or the account named in ``ASSIMILIS_ASCI_USER``.

Each run also gets resource limits (``prlimit``), a minimal environment, a
private working folder owned by the sandbox account, and its whole process
group is killed on timeout.

What this does not do: hide world-readable files on the host, or replace a
container or VM. It narrows what a run can reach; it is not a full jail.
"""
from __future__ import annotations

import contextlib
import os
import pwd
import shutil
import signal
import subprocess
import tempfile
import threading
from typing import Iterator, Optional, Sequence

NATIVE_FLAG = "ASSIMILIS_ASCI_NATIVE"
USER_ENV = "ASSIMILIS_ASCI_USER"
DEFAULT_USER = "nobody"

CPU_SECONDS = 10
DATA_BYTES = 1024 * 1024 * 1024  # 1 GiB heap: enough for gcc, python and node
FILE_BYTES = 16 * 1024 * 1024
OPEN_FILES = 64
PROCESSES = 64

SAFE_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

_probe_lock = threading.Lock()
_probe_result: Optional[str] = None  # "" = sandbox works; otherwise the reason it does not
_probe_done = False

_active_lock = threading.Lock()
_active_dirs: set[str] = set()


def native_enabled() -> bool:
    return os.environ.get(NATIVE_FLAG, "").strip().lower() in {"1", "true", "yes", "on"}


def _sandbox_ids() -> tuple[int, int]:
    name = os.environ.get(USER_ENV, "").strip() or DEFAULT_USER
    entry = pwd.getpwnam(name)
    if entry.pw_uid == 0:
        raise KeyError(f"sandbox account {name!r} is root")
    return entry.pw_uid, entry.pw_gid


def _prefix(uid: int, gid: int) -> list[str]:
    return [
        "unshare", "--net", "--",
        "setpriv", f"--reuid={uid}", f"--regid={gid}", "--clear-groups", "--",
        "prlimit",
        f"--cpu={CPU_SECONDS}",
        f"--data={DATA_BYTES}",
        f"--fsize={FILE_BYTES}",
        f"--nofile={OPEN_FILES}",
        f"--nproc={PROCESSES}",
        "--core=0",
        "--",
    ]


def _probe() -> str:
    """Return "" when a sandboxed run works here, else a plain reason."""
    for tool in ("unshare", "setpriv", "prlimit"):
        if not shutil.which(tool):
            return f"the '{tool}' program is not installed on this server"
    if os.geteuid() != 0:
        return "the web server is not running with the rights needed to switch runs to a separate account"
    try:
        uid, gid = _sandbox_ids()
    except KeyError as exc:
        return f"no usable sandbox account ({exc})"
    try:
        proc = subprocess.run(
            _prefix(uid, gid) + ["id", "-u"],
            capture_output=True, text=True, timeout=10, env={"PATH": SAFE_PATH},
            start_new_session=True,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return f"the sandbox could not start ({exc})"
    if proc.returncode != 0 or proc.stdout.strip() != str(uid):
        return "the sandbox could not start (network isolation or account switch failed)"
    return ""


def sandbox_problem() -> str:
    """Cached probe result: "" when sandboxed runs work, else why not."""
    global _probe_result, _probe_done
    with _probe_lock:
        if not _probe_done:
            _probe_result = _probe()
            _probe_done = True
        return _probe_result or ""


def refusal() -> str:
    """Why a native run must be refused right now, or "" when it may proceed."""
    if not native_enabled():
        return (
            "Native code runs are switched off on this server. They run real code on the "
            f"server, so an operator must turn them on with {NATIVE_FLAG}=1. "
            "Use AI mode, which only predicts the output."
        )
    problem = sandbox_problem()
    if problem:
        return f"Native code runs are refused because the sandbox is not available: {problem}."
    return ""


@contextlib.contextmanager
def workdir(prefix: str = "asci_") -> Iterator[str]:
    """A private folder for one run, owned by the sandbox account."""
    path = tempfile.mkdtemp(prefix=prefix)
    try:
        uid, gid = _sandbox_ids()
        os.chown(path, uid, gid)
        os.chmod(path, 0o700)
        with _active_lock:
            _active_dirs.add(path)
        yield path
    finally:
        with _active_lock:
            _active_dirs.discard(path)
        shutil.rmtree(path, ignore_errors=True)


def _run_dir(cmd: Sequence[str]) -> str:
    with _active_lock:
        dirs = list(_active_dirs)
    for arg in cmd:
        for d in dirs:
            if isinstance(arg, str) and (arg == d or arg.startswith(d + os.sep)):
                return d
    raise RuntimeError("sandboxed run outside a sandbox working folder")


def _prepare(dir_path: str, uid: int, gid: int) -> None:
    """Make files the server wrote readable by the sandbox account."""
    for root, dirs, files in os.walk(dir_path):
        for name in dirs + files:
            full = os.path.join(root, name)
            with contextlib.suppress(OSError):
                os.chown(full, uid, gid)


def run(cmd: Sequence[str], *, input: Optional[str] = None, timeout: float = 6.0,
        capture_output: bool = True, text: bool = True) -> subprocess.CompletedProcess:
    """Run one command inside the sandbox. Raises subprocess.TimeoutExpired on timeout."""
    reason = refusal()
    if reason:
        raise PermissionError(reason)
    uid, gid = _sandbox_ids()
    cwd = _run_dir(cmd)
    _prepare(cwd, uid, gid)
    env = {"PATH": SAFE_PATH, "HOME": cwd, "TMPDIR": cwd, "LANG": "C.UTF-8"}
    proc = subprocess.Popen(
        _prefix(uid, gid) + list(cmd),
        cwd=cwd, env=env, text=text,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE if capture_output else None,
        stderr=subprocess.PIPE if capture_output else None,
        start_new_session=True,
    )
    try:
        out, err = proc.communicate(input=input, timeout=timeout)
    except subprocess.TimeoutExpired:
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proc.pid, signal.SIGKILL)
        proc.communicate()
        raise
    finally:
        if proc.poll() is None:
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.killpg(proc.pid, signal.SIGKILL)
    # Kill anything the run left behind in its process group.
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(proc.pid, signal.SIGKILL)
    return subprocess.CompletedProcess(list(cmd), proc.returncode, out, err)
