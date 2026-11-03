"""Assimilis Sekki: Chappa's defence (Blue) side, a SOC agent built on the Vigil SOC engine.

The engine (../engine) is Vigil SOC imported unchanged. This package is the Assimilis layer around it:
Vigil's own findings, cases and MITRE models on a SQLite file instead of Postgres, Sekki's server check as
the first signal source, AI triage through Assimilis Engine (Hermes), Assimilis memory and Notes, and
fixes that run only after the owner approves them. Nothing here runs as a daemon; the timers and the
Chappa page call it when needed.
"""
import sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1] / 'engine'
if str(ENGINE) not in sys.path:
    sys.path.insert(0, str(ENGINE))
