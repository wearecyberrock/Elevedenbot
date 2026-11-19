"""Assimilis Large-Enterprise Autonomous Simulation & Objective 0-100% Scoring Engine."""
from __future__ import annotations


def run_simulation(*args, **kwargs):
    from webui.simulation.run_enterprise_sim import run_simulation as _run
    return _run(*args, **kwargs)


__all__ = ["run_simulation"]

