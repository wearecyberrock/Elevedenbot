"""Entry Point for Assimilis Large-Enterprise Autonomous Simulation & Scoring (`webui/simulation/run_enterprise_sim.py`).

Usage:
  PYTHONDONTWRITEBYTECODE=1 python3 -B -m webui.simulation.run_enterprise_sim
"""
from __future__ import annotations

import argparse
import contextlib
import json
import os
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_REPO_ROOT = Path(__file__).resolve().parents[2]
_WEBUI_ROOT = _REPO_ROOT / "webui"
_AGENT_ROOT = _REPO_ROOT / "ElevEden Platform" / "eden-agent"
for _p in (_WEBUI_ROOT, _AGENT_ROOT):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

from webui.simulation.scenarios import run_enterprise_scenarios
from webui.simulation.scorer import score_simulation_run


@contextlib.contextmanager
def _isolated_enterprise_sandbox(base_dir: Path):
    """Enter all at_root() context managers and isolate environment variables for a clean simulation run."""
    import api.config as api_config
    from api import (
        world_booking,
        world_canvas,
        world_chatwoot,
        world_erp,
        world_hrms,
        world_memory,
        world_messaging,
        world_notebook,
        world_poster,
        world_projects,
        world_promises,
        world_records,
        world_seo,
        world_studio,
        world_superset,
        world_workspace,
    )

    env_keys = {
        "HERMES_WEBUI_STATE_DIR": str(base_dir),
        "ASSIMILIS_ERP_DIR": str(base_dir / "erp"),
        "ASSIMILIS_HRMS_DIR": str(base_dir / "hrms"),
        "ASSIMILIS_SUPERSET_DIR": str(base_dir / "superset"),
        "ASSIMILIS_CHATWOOT_DIR": str(base_dir / "chatwoot"),
        "ASSIMILIS_MESSAGING_DIR": str(base_dir / "messaging"),
        "ASSIMILIS_POSTER_DIR": str(base_dir / "poster"),
        "ASSIMILIS_PROJECTS_DIR": str(base_dir / "projects"),
        "ASSIMILIS_BOOKING_DIR": str(base_dir / "booking"),
        "ASSIMILIS_PROMISES_DIR": str(base_dir / "promises"),
        "ASSIMILIS_SEO_DIR": str(base_dir / "seo"),
        "ASSIMILIS_STUDIO_DIR": str(base_dir / "studio"),
        "ASSIMILIS_WORKSPACE_DIR": str(base_dir / "workspace"),
        "ASSIMILIS_NOTEBOOK_DIR": str(base_dir / "notebook"),
        "ASSIMILIS_WORLD_CANVAS_DIR": str(base_dir / "canvas"),
    }
    for sub in env_keys.values():
        Path(sub).mkdir(parents=True, exist_ok=True)
    (base_dir / "records").mkdir(parents=True, exist_ok=True)
    (base_dir / "memory").mkdir(parents=True, exist_ok=True)

    saved_env = {k: os.environ.get(k) for k in env_keys}
    saved_state_dir = getattr(api_config, "STATE_DIR", None)
    saved_mem_root = getattr(world_memory, "_root", None)

    with contextlib.ExitStack() as stack:
        for k, v in env_keys.items():
            os.environ[k] = v
        api_config.STATE_DIR = base_dir
        world_memory._root = lambda: base_dir / "memory"

        for mod, sub in (
            (world_records, base_dir / "records"),
            (world_erp, base_dir / "erp"),
            (world_hrms, base_dir / "hrms"),
            (world_superset, base_dir / "superset"),
            (world_chatwoot, base_dir / "chatwoot"),
            (world_messaging, base_dir / "messaging"),
            (world_poster, base_dir / "poster"),
            (world_projects, base_dir / "projects"),
            (world_booking, base_dir / "booking"),
            (world_promises, base_dir / "promises"),
        ):
            if hasattr(mod, "at_root"):
                stack.enter_context(mod.at_root(sub))
        try:
            yield
        finally:
            for k, old_v in saved_env.items():
                if old_v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = old_v
            if saved_state_dir is not None:
                api_config.STATE_DIR = saved_state_dir
            if saved_mem_root is not None:
                world_memory._root = saved_mem_root


def run_simulation(output_dir: str | Path | None = None, cycle: int = 1) -> dict[str, Any]:
    """Run one complete cycle of the Apex Global Ventures enterprise simulation and return the scored report."""
    t0 = time.perf_counter()

    def _execute_in_dir(sdir: Path) -> dict[str, Any]:
        with _isolated_enterprise_sandbox(sdir):
            sim_out = run_enterprise_scenarios(sdir)
            score_out = score_simulation_run(sim_out)
            elapsed = round(time.perf_counter() - t0, 3)
            report = {
                "cycle": int(cycle),
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "company": sim_out["company"],
                "overall_score": score_out["overall_score"],
                "human_baseline_score": score_out["human_baseline_score"],
                "beats_human": score_out["beats_human"],
                "meets_target_90_100": score_out["meets_target_90_100"],
                "dimensions": score_out["dimensions"],
                "tools_exercised": sim_out["tools_exercised"],
                "objects_exercised": sim_out["objects_exercised"],
                "artifacts_generated": score_out["artifacts_generated"],
                "events_count": sim_out["events_count"],
                "elapsed_seconds": elapsed,
            }
            return report

    if output_dir is not None:
        out_path = Path(output_dir)
        out_path.mkdir(parents=True, exist_ok=True)
        report = _execute_in_dir(out_path)
        (out_path / f"simulation_report_cycle_{cycle}.json").write_text(
            json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        return report

    with tempfile.TemporaryDirectory(prefix="assimilis_enterprise_sim_") as tmp:
        return _execute_in_dir(Path(tmp))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Run Assimilis Large-Enterprise Autonomous Simulation & Scorer")
    ap.add_argument("--cycle", type=int, default=1, help="Simulation cycle number")
    ap.add_argument("--output-dir", type=str, default="", help="Optional directory to persist simulation state & report JSON")
    args = ap.parse_args(argv)

    report = run_simulation(output_dir=args.output_dir or None, cycle=args.cycle)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report.get("meets_target_90_100") and report.get("beats_human") else 1


if __name__ == "__main__":
    sys.exit(main())
