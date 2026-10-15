# QuantMind review for Quantgent 2.4

Reviewed [qusong0627/QuantMind](https://github.com/qusong0627/QuantMind/tree/6da144f6ef19759d9cef114451356e1b97dd91ef) at `6da144f6ef19759d9cef114451356e1b97dd91ef` on 2026-10-15. The actual root licence is AGPL-3.0. [Reviewed file hashes](quantmind-source-review.json) identify the inspected source without copying its implementation. No upstream deployment scripts were run and no upstream secrets, model artifacts or user databases were used.

## What was useful

| Inspected component | Finding | Quantgent outcome |
| --- | --- | --- |
| `backend/services/trade/runner/risk_gate.py` | Drawdown and order/exposure caps precede execution; duplicate signal locks are scoped to user/strategy. Its stock-lot and notional rules are not Deriv contract rules. | Compared with existing one-session reservation, persistent uncertainty marker, broker-verified reconciliation, per-entry balance/open-contract checks and new broker availability gate. These are retained; no claim that QuantMind's Redis lock code was ported. |
| `backend/services/trade/routers/trading_orders.py` | Creates the order record, checks risk, then submits for execution. | Cross-checked Quantgent's existing persist-before-buy behavior and stop/kill races. No duplicate order engine added. |
| `backend/services/engine/qlib_app/services/basic_risk_service.py` | Separates risk metrics from strategy generation, including historical lower-tail returns. | Added independently implemented empirical worst-5% settled return reporting in `riskDiagnostics.js`, with fractional tail mass and no annualization. |
| `backend/services/engine/qlib_app/services/risk_analyzer.py` | Separates closed outcomes, equity/drawdown paths and trade distributions. Some missing-P&L fallbacks sample daily returns. | Added explicit loss streak, underwater duration and drawdown-recovery reporting. Missing settled outcomes remain unavailable; no synthetic substitute for missing P&L. |
| `backend/services/engine/qlib_app/services/backtest_service_runtime.py` | Enforces signal-source quality rather than silently treating fallback prices as model predictions. | Quantgent retains labelled deterministic indicators and weak-sample notices; no claim of an AI forecast or QuantMind model integration. |
| `backend/services/engine/qlib_app/services/backtest_persistence.py` | Saves configuration and results with user/tenant ownership. | Comparison exports now identify engine version, execution/risk assumptions and exact input SHA-256. This is a downloadable report, not a new persisted report-history service. |

## New implementation and limits

`modules/quantgent/riskDiagnostics.js` is independently written JavaScript using standard empirical statistics. It is not a translated excerpt of QuantMind. Payout sensitivity is a Deriv-specific addition: the same recorded win/loss/refund outcomes at lower assumed winning payouts, before cent rounding, without rerunning signals or risk budgets. It never controls live stakes or promotes strategies. The Strategy lab shows these diagnostics for each of the six compared strategies, including the two previous baselines.

The worst-tail loss is the negative average of the empirical lowest 5% probability mass of P&L/stake, floored at zero for an entirely nonnegative tail. For 25 observations the tail contains 1.25 observations; the second-lowest receives weight 0.25. It is unavailable below 20 outcomes and is a sample description, not a calibrated future loss probability. Loss streaks reset on a win or refund; underwater duration counts settled observations below the prior equity peak. Recovery is drawdown / (1 - drawdown), and is unavailable after a total account loss.

QuantMind's Qlib factor models, A-share stock execution, data warehouses, RSS intelligence and Electron GUI are not bundled. They need compatible training data, execution adapters and operational services. No evidence was found in the inspected components that its stock model supplies a verified edge for Deriv synthetic contracts. This integration does not claim to reproduce the whole QuantMind platform or outperform it financially. Vibe-Trading remains the actual licensed source-code import in this release; [third-party notices](../THIRD_PARTY_NOTICES.md) distinguish it from reviewed ideas.

## Validation

Known-answer checks cover exact fractional tail mass, no-trade/short-sample/all-win cases, loss/refund streaks, underwater duration, bankruptcy recovery, payout sensitivity and dataset fingerprint changes. Browser checks exercise changing the diagnostic strategy, unavailable results and payout rows alongside candle charts, drawing persistence, automation opt-in and equity imports. Local broker fixtures send no funded orders.
