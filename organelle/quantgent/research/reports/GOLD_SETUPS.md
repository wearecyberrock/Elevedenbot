# Gold: four more setups, pre-registered and tested once

Generated from `gold_setups.py` (parameters fixed before any result was seen). Walk-forward on one year of Deriv
gold candles: the first 40% is warm-up, the rest is six out-of-sample folds. Entry at the next open; stop first when a
bar hits both; gap fills; 0.60 USD/oz costs, repeated at 2x. Gates as in GOLD_REPORT.md, plus a strict multiple-testing
gate: the expectancy interval at 99.3% (Bonferroni over the 7 tests) must also clear zero.

| Setup | TF | OOS trades | Win rate | Expectancy (95%) | PF | Max DD | Folds (R) | 2x costs | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| trend_pullback | H1 | 127 | 35% | -0.061R (-0.29 to +0.19) | 0.91 | 17.6R | -3.4, +3.7, -9.9, +8.4, -5.5, -1.1 | -0.096R | fail |
| squeeze_breakout | H1 | 100 | 32% | -0.090R (-0.36 to +0.19) | 0.87 | 26.1R | +7.3, -4.7, -4.7, -4.9, -6.6, +4.4 | -0.128R | fail |
| london_breakout | H1 | 68 | 57% | +0.322R (+0.05 to +0.60) | 1.98 | 4.1R | +3.2, +5.5, +0.9, +6.2, +2.3, +3.8 | +0.301R | **candidate** |
| rsi2_trend | H1 | 133 | 52% | -0.004R (-0.14 to +0.14) | 0.99 | 10.0R | -2.1, -0.5, -2.2, +2.6, +1.2, +0.5 | -0.022R | fail |
| trend_pullback | H4 | 45 | 42% | +0.198R (-0.23 to +0.63) | 1.33 | 7.4R | +0.9, +3.8, +0.5, -3.0, +3.8, +2.9 | +0.180R | fail |
| squeeze_breakout | H4 | 30 | 47% | +0.374R (-0.13 to +0.88) | 1.68 | 3.1R | +4.6, +4.0, -1.1, +1.9, -0.1, +1.9 | +0.355R | fail |
| rsi2_trend | H4 | 42 | 57% | +0.045R (-0.21 to +0.30) | 1.12 | 4.7R | -3.2, +3.9, +2.7, -3.6, +0.9, +1.1 | +0.036R | fail |

## Result

**London breakout (H1) is the first gold setup with a real out-of-sample edge in this data:** +0.32R a trade over 68 trades,
95% range +0.05 to +0.60R, profit factor 1.98, max drawdown 4.1R, positive in all six folds and still +0.30R at double costs.
It passes every standard gate and misses only the strict multiple-testing gate (99.3% range -0.04 to +0.72R). It is therefore
a **candidate**: Quantgent offers it first on gold, and the demo run must confirm it before calling it validated.
The session effect it uses (London open breaking the Asian range) is a well-known gold pattern, which makes it less likely
to be a data-mining accident, but one year is still a small sample.

The other three (trend pullback, volatility squeeze breakout, RSI(2) in the trend) show no reliable edge on H1. On H4 the trend
pullback and squeeze breakout look positive but have only 30-45 trades and intervals that include zero.

