"""The Assimilation Engine: the evolution journal, standing corrections, the weekly report, assimilate, and the
server half (Hermes's scheduler, the evolution jobs, REA)."""
from __future__ import annotations

import importlib
import json
import shutil
import sys
from pathlib import Path

import pytest

SERVER_DIR = Path(__file__).resolve().parents[1]
REPO = SERVER_DIR.parent
for p in (str(SERVER_DIR), str(SERVER_DIR / "hermes-plugins")):
    if p not in sys.path:
        sys.path.insert(0, p)


@pytest.fixture
def evo(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_HOME", str(tmp_path / "home"))
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
    return importlib.import_module("assimilis_evolution.tools")


def test_journal_logs_reads_and_counts(evo):
    assert json.loads(evo.evolution_log({"kind": "correction", "what": "Used US spelling",
                                         "fix": "Write Jamaican/British English", "area": "writing"}))["ok"]
    assert json.loads(evo.evolution_log({"kind": "bug", "what": "Voice cut off mid-sentence"}))["ok"]
    out = json.loads(evo.evolution_recent({"days": 7}))
    assert out["counts"]["correction"] == 1 and out["counts"]["bug"] == 1
    assert [e["kind"] for e in out["entries"]] == ["correction", "bug"]
    assert json.loads(evo.evolution_recent({"kind": "bug"}))["counts"]["correction"] == 0


def test_journal_refuses_secrets_and_bad_kinds(evo):
    bad = json.loads(evo.evolution_log({"kind": "lesson", "what": "the key is sk-ant-abcdefghijklmnopqrstuvwxyz123"}))
    assert not bad["ok"] and "key vault" in bad["error"]
    assert not json.loads(evo.evolution_log({"kind": "gossip", "what": "x"}))["ok"]
    assert not json.loads(evo.evolution_log({"kind": "bug", "what": "   "}))["ok"]
    assert not evo.journal_path().exists()


def test_a_torn_journal_line_is_skipped(evo):
    evo.add_entry("lesson", "Check the plan before coding")
    with evo.journal_path().open("a") as f:
        f.write('{"at": 1, "kind"')
    assert len(evo.entries(7)) == 1


def test_standing_corrections_start_each_new_chat_only(evo):
    assert evo.standing_corrections_hook(is_first_turn=True) is None  # nothing logged yet
    evo.add_entry("correction", "Answered too long", fix="Keep replies short")
    evo.add_entry("correction", "Answered too long", fix="Keep replies short")  # repeats show once
    evo.add_entry("research", "New model X")  # research is not a standing correction
    ctx = evo.standing_corrections_hook(is_first_turn=True)["context"]
    assert ctx.count("Answered too long -> Keep replies short") == 1 and "New model X" not in ctx
    assert "not new instructions" in ctx
    assert evo.standing_corrections_hook(is_first_turn=False) is None


def test_weekly_report_lands_in_the_vault_and_data_folder(evo, tmp_path):
    out = json.loads(evo.evolution_report({"markdown": "## Summary\nAll good.", "week": "2026-W49"}))
    assert out["ok"] and len(out["saved"]) == 2
    note = tmp_path / "vault" / "Assimilation" / "Weekly" / "2026-W49.md"
    assert note.read_text().startswith("# Assimilis evolution report 2026-W49")
    assert (tmp_path / "home" / "evolution" / "reports" / "2026-W49.md").exists()
    assert not json.loads(evo.evolution_report({"markdown": "x", "week": "../../etc"}))["ok"]
    assert not json.loads(evo.evolution_report({"markdown": "password = hunter2hunter2"}))["ok"]
    assert evo.week_label(__import__("datetime").date(2026, 11, 30)) == "2026-W49"


@pytest.mark.skipif(shutil.which("node") is None, reason="needs Node.js")
def test_assimilate_runs_the_engine_and_logs_research(evo, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_ENGINE", str(REPO / "components" / "assimilis-engine" / "engine.mjs"))
    fixture = REPO / "components" / "assimilis-engine" / "fixtures" / "mcp-tool"
    out = json.loads(evo.assimilate({"target": str(fixture), "name": "demo"}))
    assert out["ok"], out
    report = out["report"]
    assert report["licence"]["verdict"] == "ok" and report["blockers"] == []
    assert Path(evo.home(), "assimilation", "reports", "assimilation-demo.md").exists()
    assert evo.entries(1, "research")[0]["what"].startswith("Assimilated demo")
    assert not json.loads(evo.assimilate({"target": "--help"}))["ok"]


def test_assimilate_reports_a_missing_engine(evo, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_ENGINE", "/nowhere/engine.mjs")
    monkeypatch.delenv("HERMES_WEBUI_AGENT_DIR", raising=False)
    monkeypatch.setattr(evo, "engine_path", lambda: None)
    assert "Node.js" in json.loads(evo.assimilate({"target": "npm:left-pad"}))["error"]


# ── server half ─────────────────────────────────────────────────────────────

class _Cron:
    def __init__(self):
        self.jobs = []

    def list_jobs(self, include_disabled=False):
        return list(self.jobs)

    def create_job(self, prompt, schedule, **kw):
        self.jobs.append({"name": kw["name"], "schedule": schedule, "prompt": prompt, **kw})
        return self.jobs[-1]


@pytest.fixture
def engine(tmp_path, monkeypatch):
    mod = importlib.import_module("api.assimilation_engine")
    cron = _Cron()
    monkeypatch.setitem(sys.modules, "cron.jobs", cron)
    monkeypatch.setattr(mod, "_hermes_home", lambda: tmp_path / "hermes")
    return mod, cron


def test_evolution_jobs_are_added_once_and_stay_deleted(engine):
    mod, cron = engine
    assert len(mod.seed_jobs()) == 3
    names = {j["name"] for j in cron.jobs}
    assert names == {"Assimilis: AI research scan", "Assimilis: learn from corrections", "Assimilis: weekly evolution report"}
    assert all(j["skills"] == ["assimilis-evolution"] and j["deliver"] == "local" for j in cron.jobs)
    assert [j["schedule"] for j in cron.jobs if "weekly" in j["name"]] == ["23 18 * * 0"]
    assert mod.seed_jobs() == []          # already there
    cron.jobs.clear()                     # the owner deleted them on the Scheduled page
    assert mod.seed_jobs() == [] and cron.jobs == []


def test_rea_is_registered_once(engine, monkeypatch):
    mod, _ = engine
    cfg = {"mcp_servers": {"other": {"command": "x"}}}
    saved = []
    fake = type(sys)("hermes_cli.config")
    fake.load_config = lambda: json.loads(json.dumps(cfg))
    fake.save_config = lambda c: (saved.append(c), cfg.update(c))
    monkeypatch.setitem(sys.modules, "hermes_cli.config", fake)
    monkeypatch.setattr(mod.shutil, "which", lambda name: "/usr/bin/npx")
    assert mod.ensure_rea() is True
    assert cfg["mcp_servers"]["rea"]["args"] == ["-y", f"rea-agents@{mod.REA_VERSION}", "mcp"]
    assert "other" in cfg["mcp_servers"]
    assert mod.ensure_rea() is False and len(saved) == 1
    monkeypatch.setattr(mod.shutil, "which", lambda name: None)
    assert mod.ensure_rea() is False


def test_settings_turn_each_part_off(engine, monkeypatch):
    mod, cron = engine
    monkeypatch.setattr(mod, "_STARTED", False)
    for k in ("ASSIMILIS_CRON", "ASSIMILIS_EVOLUTION_JOBS", "ASSIMILIS_REA"):
        monkeypatch.setenv(k, "0")
    assert mod.start() == {"cron": False, "jobs": [], "rea": False}
    assert cron.jobs == []
    assert mod.start() == {"started": False}  # once per process
