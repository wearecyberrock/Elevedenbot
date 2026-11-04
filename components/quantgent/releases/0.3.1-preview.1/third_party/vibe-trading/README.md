# Vibe-Trading code imported into Quantgent

Upstream: https://github.com/HKUDS/Vibe-Trading/tree/d7f1b9e22b42c10197497a8e2cac4f0e2cc9ca1e

Copyright (c) 2026 Vibe-Trading Contributors. MIT licence retained in LICENSE.

`reference.py` contains verbatim `detect_regimes` and `_path_metrics` function excerpts. `SOURCE.json` records original files, line numbers and full-file hashes. `regime.js` ports their actual algorithms to JavaScript. Production uses JavaScript only; Python/numpy/pandas are optional tools for verifying parity with the upstream functions.

The regime function retains causal trailing smoothing, separate entry/exit thresholds, and carried state across missing observations. Quantgent labels volatility-pressure episodes with that state machine; upstream uses correlation density. The port also accepts an initial hysteresis state for bounded streaming updates. This is a declared change of input, not a claim to reproduce its multi-asset correlation model.

The path metric function retains initial capital, sequential account returns, population deviation and initial-capital drawdown. Quantgent uses barsPerYear=1 and labels Sharpe as per-contract, unannualized. It does not fabricate an annual return from ticks. Added sequence stress shuffles recorded P&L at fixed amounts; it measures ordering sensitivity, not probability of future profit.
