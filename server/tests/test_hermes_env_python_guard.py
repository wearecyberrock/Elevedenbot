"""Hermes never puts a dependency tree built for another Python on this interpreter's path.

The World server imports Hermes in-process. When Hermes's committed environment was built with another Python (e.g.
3.14 while the server runs 3.13), loading it broke compiled modules (cryptography's _cffi_backend): /api/phone-link
answered 500. The interpreter now keeps its own packages in that case.

Each check runs in its own Python process: activation rewrites sys.path, PYTHONPATH and PATH for the whole process.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

AGENT = Path(__file__).resolve().parents[2] / "hermes-agent"

PROBE = r"""
import json, os, sys
from pathlib import Path
tmp, major, minor = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
venv = tmp / "venv"
site = venv / f"lib/python{major}.{minor}/site-packages"
site.mkdir(parents=True)
(venv / "pyvenv.cfg").write_text(f"home = /nowhere\nversion = {major}.{minor}.0\n", encoding="utf-8")
from pm import environments
environments.install_state_dir = lambda root: tmp / "no-state"
environments.payload_venv = lambda root: venv
before = list(sys.path)
environments.activate_dependencies(tmp)
print(json.dumps({"changed": sys.path != before, "site_on_path": str(site) in sys.path}))
"""


def _activate_with_tree_for(tmp_path: Path, major: int, minor: int) -> dict:
    out = subprocess.run([sys.executable, "-c", PROBE, str(tmp_path), str(major), str(minor)], cwd=AGENT,
                         capture_output=True, text=True, timeout=60, env={**os.environ, "PYTHONPATH": str(AGENT)})
    assert out.returncode == 0, out.stderr[-2000:]
    return json.loads(out.stdout.strip().splitlines()[-1])


pytestmark = pytest.mark.skipif(os.name == "nt" or not (AGENT / "pm" / "environments.py").is_file(),
                                reason="POSIX venv layout, needs hermes-agent/")


def test_a_tree_for_another_python_is_not_activated(tmp_path):
    result = _activate_with_tree_for(tmp_path, sys.version_info.major, sys.version_info.minor + 1)
    assert result == {"changed": False, "site_on_path": False}


def test_a_tree_for_this_python_is_still_activated(tmp_path):
    result = _activate_with_tree_for(tmp_path, sys.version_info.major, sys.version_info.minor)
    assert result["site_on_path"] is True
