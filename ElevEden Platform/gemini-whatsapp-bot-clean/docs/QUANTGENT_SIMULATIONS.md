# Repeatable Quantgent simulation results

Run: `npm run quant:simulate` (seed 42, 6,000 ticks/scenario, 70/30 chronological split, starting balance 1,000, net win payout 0.95, entry delayed by one tick, default risk limits).

These are generated engineering fixtures. The smooth sine-wave scenario is highly predictable and can produce unrealistic profits; it is not a market benchmark. No parameters were optimized. Most samples are too small to support statistical claims. Losses are retained in this report.

| Generated scenario | Strategy | Holdout trades | Holdout P&L | Max drawdown (%) |
| --- | --- | ---: | ---: | ---: |
| random_walk | trend_follow | 4 | -2.75 | 3.96 |
| random_walk | mean_reversion | 46 | 224.27 | 8.39 |
| random_walk | donchian_breakout | 58 | 38.72 | 9.86 |
| random_walk | digit_differ | 70 | 15.14 | 14.14 |
| drifting_market | trend_follow | 5 | -60.11 | 6.01 |
| drifting_market | mean_reversion | 19 | -100.00 | 11.43 |
| drifting_market | donchian_breakout | 68 | 523.90 | 9.61 |
| drifting_market | digit_differ | 15 | -100.00 | 11.68 |
| ranging_market | trend_follow | 13 | 277.16 | 0.00 |
| ranging_market | mean_reversion | 6 | -100.00 | 10.00 |
| ranging_market | donchian_breakout | 100 | 4195.81 | 2.00 |
| ranging_market | digit_differ | 13 | -100.00 | 10.00 |
| sudden_drop | trend_follow | 5 | -22.69 | 5.88 |
| sudden_drop | mean_reversion | 22 | -89.00 | 13.42 |
| sudden_drop | donchian_breakout | 35 | -42.74 | 12.87 |
| sudden_drop | digit_differ | 25 | -100.00 | 11.43 |

Interpretation: the methods behave differently across constructed regimes and can lose money. These figures do not establish improvement in future returns. Engineering checks separately verify causal decisions, loss caps, restart persistence, stop/kill races and concurrency. See [research notes](QUANTGENT_RESEARCH.md) for sources, assumptions and limitations.
