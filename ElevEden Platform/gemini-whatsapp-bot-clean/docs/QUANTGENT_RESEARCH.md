# Quantgent quantitative research and execution controls

For the current UI, broker setup, execution flow and reconciliation, use [Quantgent Workstation 2.4](QUANTGENT_WORKSTATION.md). The sections below document the original research-module release; see [2.4 evidence](QUANTGENT_2_4_EVIDENCE.md) for the latest additions.

Quantgent now has shared quantitative indicators, four explicit trading hypotheses, a recorded-tick research workflow, durable account risk state, and execution cancellation checks. This is an engineering improvement; profitability has not been established on real market data.

## Reference projects reviewed

Research was pinned to these revisions. The original 2.3 release used independently implemented formulas and architectural ideas. **Version 2.4 imports Vibe-Trading code with its MIT licence:** two original Python function excerpts, their production JavaScript ports and numerical parity fixtures. See [the import manifest and evidence](QUANTGENT_2_4_EVIDENCE.md). No Freqtrade/NOFX implementation, Free-Dbots XML, credentials or model prompts are imported.

| Project and revision | Relevant material | Quantgent application |
| --- | --- | --- |
| [Freqtrade, `183351d`](https://github.com/freqtrade/freqtrade/tree/183351d57b26b006659bc9ed390a046bd47809fc) | `docs/lookahead-analysis.md`, `docs/includes/protections.md`, sample strategy; GPL-3.0 | Observed-prefix decisions, delayed entries, non-overlapping positions, cooldown and drawdown gates. |
| [NOFX, `9d60a78`](https://github.com/NoFxAiOS/nofx/tree/9d60a7848855dc8f34886860294321e04a1ad12b) | `trader/auto_trader_risk.go`, `market/data_indicators.go`, strategy architecture; AGPL-3.0 | Separate strategy/risk/execution layers, EMA/RSI context, peak-balance drawdown protection. Its leveraged-position exit formulas were not applied to binary contracts. |
| [Vibe-Trading, `d7f1b9e`](https://github.com/HKUDS/Vibe-Trading/tree/d7f1b9e22b42c10197497a8e2cac4f0e2cc9ca1e) | `agent/backtest/metrics.py`, `validation.py`, `factor_costs.py`, `regime.py`; MIT | Chronological evaluation, explicit payout and execution assumptions, drawdown/expectancy reporting and uncertainty. No annualized Sharpe is fabricated from un-timestamped ticks. |
| [Free-Dbots, `93cc4f0`](https://github.com/DerivBots/Free-Dbots/tree/93cc4f0f0f9dc5b2a604bc2351e9d91b75712c50) | XML files `1 tick DIgit Over 2.xml`, `24-MKZ RF PREMIUM BOT.xml`, `420-High-Digits.xml.xml`, `7-UP-DIGIT-BOT.XML.xml`; no declared repository license found | Reviewed stake/profit/loss controls and contract configuration. No XML imported. Loss-based stake escalation was excluded. |
| [Official Deriv DBot, `7a0bdd7`](https://github.com/deriv-com/bot/tree/7a0bdd777874cc74031f029d4a7f6d8b6b61075c) | RSI/Bollinger indicators and money-management examples; MIT | Cross-checked standard indicator definitions and tick precision. No bot XML is executed. |

| [QuantMind, `6da144f`](https://github.com/qusong0627/QuantMind/tree/6da144f6ef19759d9cef114451356e1b97dd91ef) | Qlib risk analysis, order risk gate, signal-quality checks and report persistence; AGPL-3.0 | Reviewed research/risk separation and downside reporting. Independently written Deriv-specific tail, streak, recovery and payout diagnostics, with dataset fingerprints. No QuantMind code, models, stock execution adapter or deployments are bundled. [Detailed review](QUANTMIND_REVIEW.md). |

## Methods

- **EMA:** alpha = 2 / (period + 1), seeded with a simple average.
- **Wilder RSI:** the first period averages gains/losses; subsequent averages use Wilder smoothing. Flat prices give 50; insufficient history gives null.
- **Bollinger bands:** rolling mean ± two population standard deviations.
- **Trend efficiency:** absolute net price change / sum of absolute tick changes (Kaufman efficiency ratio).
- **Donchian channel:** previous 20 ticks, excluding the decision tick.
- **Payout break-even:** ask / total payout. An ask of 1 with total payout 1.95 requires 51.2821% wins. At 50% win probability its expected profit is -0.025 per unit staked.
- **Wilson interval:** historical two-sided 95% binomial interval. Serial dependence and regime changes violate its independent-outcome assumption; it is not calibrated forecast confidence.

The strategies are EMA/RSI crossover with a trend filter, Bollinger/RSI re-entry with a ranging filter, Donchian breakout with confirmation, and an explicitly demo-only parity-streak baseline. Tick periods are not candle periods. Four even digits do not make the next independent random digit more likely to be even. No indicator value is converted into a claimed probability of winning.

## Use in the dashboard

Open `/quantgent/trader`, sign in, and use **Strategy research · recorded ticks**. A broker connection is not required for research. Upload a JSON array containing 100–10,000 chronological positive numeric prices, for example:

```json
[100.12, 100.15, 100.09, 100.10]
```

The example shows the format only; a real input needs at least 100 values. Preserve the provider's decimal precision and tick ordering. Do not upload OHLC candle closes as if they were consecutive ticks. Specify the net payout (95 means a winning stake of 1 earns 0.95 profit), tick decimal places, entry delay and tick interval. Risk settings above the research panel also apply to the simulation.

The first 70% is development data; the last 30% is held out. Parameters are fixed: there is no automatic optimizer or strategy promotion. Only the observed prefix enters each signal. Entry occurs at least one tick later and settlement occurs after the configured contract duration. Contracts cannot overlap or settle past the evaluated split. Prior development prices can warm indicators at the start of holdout, but development positions and risk state do not cross the split. Both segments start with a fresh simulated balance of 1,000. Results show holdout profit, drawdown, expectancy, profit factor, break-even rate, trade count and the historical win-rate interval. No trades means unknown win rate, not a 0% or 100% estimate. Fewer than 100 holdout trades is explicitly flagged.

The fixed-payout simulator does not reproduce broker quote changes, minimum stakes, order rejections, exact tick-entry semantics, variable tick arrival times or the full execution latency distribution. CALL/PUT ties are scored as losses. It does not implement early resale, leverage or martingale. Repeatedly tuning on holdout contaminates the evaluation. Use a new untouched dataset after strategy changes.

CLI from the application directory:

```sh
npm run quant:backtest -- --file /path/to/ticks.json --strategy trend_follow --payout 0.95 --pips 2 --delay 1 --interval 1000
npm run quant:simulate
npm run test:quant-research
```

The CLI loads neither `.env` nor the application and has no broker or AI connection. It also accepts `--balance`. JSON reports go to standard output. Generated scenarios are repeatable engineering fixtures, not historical data or evidence of profit.

## Execution and risk behavior

Stake is the smaller of the percentage cap, available balance, remaining daily net-loss budget and remaining peak-drawdown budget, rounded **down** to cents. No minimum-stake rounding up is performed. A proposal above that budget is rejected; broker minimum-stake errors do not trigger a larger purchase. The API exposes drawdown, daily trade count, between-trade cooldown and loss-streak cooldown controls.

Stop and kill are checked again immediately after pricing, before submitting a buy. They cancel an unsubmitted entry. They cannot reverse a buy already submitted to the broker. Stop retains the account slot and connection until the submitted contract resolves; a second start cannot overlap it. Concurrent starts reserve the slot before connection I/O. Socket failures stop entries. The first tick's provider precision is retained for digit contracts, and proposals use the account's currency.

Daily P&L, trade count, peak balance, cooldowns, kill-switch state and aggregate statistics persist per tenant and broker account under `data/quantgent/trading-state/`. Changing strategy or restarting does not reset the same account's daily history. UTC midnight resets daily counters; it does not clear a kill switch or lifetime peak-drawdown protection. Counts use Quantgent-observed settlements, not imported external account history. Multiple separate VPS processes or tenants trading the same broker account are not coordinated; use one running process per account.

Before submitting a buy, an uncertainty marker is persisted. A timeout, invalid settlement or crash can leave a contract's outcome unknown. That marker blocks restart and engages the kill switch on detected submission/settlement failure. **Workstation 2.3 adds broker-verified reconciliation in Journal:** follow [the current reconciliation procedure](QUANTGENT_WORKSTATION.md#reconcile-a-lost-settlement). A missing or unverifiable purchase still requires administrator/broker investigation. Do not delete state to bypass this guard. Explicitly clearing the kill switch does not clear the uncertainty marker or start trading. A normal kill/stop before submission creates no unresolved contract.

The existing free-plan demo gate remains. The parity baseline is demo-only even for Pro. Other strategies retain the existing Pro/account live gate; no new credentials are needed for offline research. Demo/live profitability and broker integration after these changes have not been verified against Deriv. No VPS deployment is performed by these scripts.
