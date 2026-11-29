"""Hermes never puts a dependency tree built for another Python on this interpreter's path.

The World server imports Hermes in-process. When Hermes's committed environment was built with another Python (e.g.
3.14 while the server runs 3.13), loading it broke compiled modules (cryptography's _cffi_backend): /api/phone-link
answered 500. The interpreter now keeps its own packages in that case.
"""
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "hermes-agent"))

environments = pytest.importorskip("pm.environments")


def _fake_tree(tmp_path: Path, version: tuple[int, int]) -> Path:
    venv = tmp_path / "venv"
    site = venv / f"lib/python{version[0]}.{version[1]}/site-packages"
    site.mkdir(parents=True)
    (venv / "pyvenv.cfg").write_text(f"home = /nowhere\nversion = {version[0]}.{version[1]}.0\n", encoding="utf-8")
    return venv


@pytest.mark.skipif(os.name == "nt", reason="POSIX venv layout")
def test_a_tree_for_another_python_is_not_activated(tmp_path, monkeypatch):
    other = (sys.version_info.major, sys.version_info.minor + 1)
    venv = _fake_tree(tmp_path, other)
    monkeypatch.setattr(environments, "install_state_dir", lambda root: tmp_path / "no-state")
    monkeypatch.setattr(environments, "payload_venv", lambda root: venv)
    before = list(sys.path)
    before_pp = os.environ.get("PYTHONPATH")
    environments.activate_dependencies(tmp_path)
    assert sys.path == before
    assert os.environ.get("PYTHONPATH") == before_pp


@pytest.mark.skipif(os.name == "nt", reason="POSIX venv layout")
def test_a_tree_for_this_python_is_still_activated(tmp_path, monkeypatch):
    venv = _fake_tree(tmp_path, (sys.version_info.major, sys.version_info.minor))
    monkeypatch.setattr(environments, "install_state_dir", lambda root: tmp_path / "no-state")
    monkeypatch.setattr(environments, "payload_venv", lambda root: venv)
    saved_path, saved_pp = list(sys.path), os.environ.get("PYTHONPATH")
    try:
        environments.activate_dependencies(tmp_path)
        assert str(environments.site_packages(venv)) in sys.path
    finally:
        sys.path[:] = saved_path
        if saved_pp is None:
            os.environ.pop("PYTHONPATH", None)
        else:
            os.environ["PYTHONPATH"] = saved_pp
