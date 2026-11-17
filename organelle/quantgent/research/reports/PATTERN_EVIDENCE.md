# Pattern evidence (offline event study)

Made by `node tools/pattern-evidence.js` from the recorded public candles in `research/data/` (no network).
Method: `modules/quantgent/patternEvidence.js`. Read-only: nothing here changes a strategy, a weight or a gate.

## Gold H1: 5792 bars, 2025-11-13 to 2026-11-13 (hold-out from 2026-07-29)

* 42385 first confirmations from 207 pattern and direction pairs (3.2 s).
* 768 pattern and horizon pairs had 20+ separate events to test; 0 survived Benjamini–Hochberg at q = 0.1; **0 held out of sample**, 0 failed the hold-out.
* Volume in the data: **none**, so the volume detectors ran on zeros (flagged).
* Plot: `pattern_evidence_H1.svg` (6 bars ahead).

| Pattern | Dir | Events | Mean excess, 6 bars (ATR) | 95% interval | Hit rate | q (discovery) | Verdict |
|---|---|---|---|---|---|---|---|
| Descending Triangle | ▼ | 15 | 0.824 | -0.566 to 2.139 | 67% | · | too few events |
| Bullish Order Block | ▲ | 77 | 0.547 | 0.111 to 1.003 | 56% | 0.993 | no evidence |
| Dow Primary Reversal | ▲ | 68 | 0.477 | 0.006 to 0.868 | 65% | 0.993 | no evidence |
| Triple Top | ▼ | 18 | 0.465 | -0.489 to 1.432 | 61% | · | too few events |
| Supply Zone (RBD / DBD) | ▼ | 104 | 0.448 | 0.115 to 0.786 | 61% | 0.993 | no evidence |
| Trendline Break & Retest | ▼ | 45 | 0.422 | -0.015 to 0.861 | 62% | 0.831 | no evidence |
| Fresh Zone Bounce | ▼ | 80 | 0.392 | 0.044 to 0.745 | 57% | 0.993 | no evidence |
| Broadening Bottom | ▲ | 56 | 0.375 | -0.109 to 0.934 | 63% | 0.993 | no evidence |
| Stopping Volume Proxy (no volume) | ▲ | 32 | 0.366 | -0.369 to 1.221 | 59% | 0.993 | no evidence |
| BOS (Break of Structure) | ▼ | 87 | 0.359 | -0.067 to 0.790 | 49% | 0.993 | no evidence |
| Inverted Cup & Handle | ▼ | 58 | 0.349 | -0.073 to 0.806 | 55% | 0.993 | no evidence |
| Elliott Wave 3 Extension | ▲ | 12 | 0.289 | -0.864 to 1.481 | 58% | · | too few events |
| Displacement | ▼ | 57 | 0.288 | -0.103 to 0.687 | 54% | 0.993 | no evidence |
| Stop-Hunt Wick + Delta Reclaim (no volume) | ▲ | 63 | -0.326 | -0.760 to 0.085 | 57% | 0.993 | no evidence |
| ABCD | ▲ | 61 | -0.327 | -0.682 to 0.062 | 41% | 0.993 | no evidence |
| Wyckoff Spring | ▲ | 132 | -0.348 | -0.687 to -0.013 | 42% | 0.993 | no evidence |
| Bearish Wolfe Wave | ▼ | 83 | -0.360 | -0.702 to -0.055 | 46% | 0.993 | no evidence |
| ABCD | ▼ | 54 | -0.363 | -0.825 to 0.101 | 44% | 0.993 | no evidence |
| Breaker Block | ▼ | 45 | -0.376 | -0.829 to 0.069 | 36% | 0.993 | no evidence |
| Descending Channel | ▲ | 30 | -0.403 | -0.898 to 0.186 | 27% | · | too few events |
| Triple Bottom | ▲ | 20 | -0.422 | -1.273 to 0.355 | 40% | · | too few events |
| Hanging Man | ▼ | 35 | -0.428 | -0.957 to 0.095 | 46% | 0.993 | no evidence |
| Elliott Wave 3 Extension | ▼ | 12 | -0.457 | -1.068 to 0.103 | 42% | · | too few events |
| Ascending Triangle | ▲ | 16 | -0.612 | -1.934 to 0.517 | 50% | · | too few events |
| Ascending Triangle | ▼ | 13 | -0.625 | -1.422 to 0.203 | 31% | · | too few events |

**Nothing held out of sample** at any horizon.

**Confirmed late:** Shark bullish (stamped 1 bar before it could be seen), 5-0 bullish (stamped 23 bars before it could be seen), 5-0 bearish (stamped 11 bars before it could be seen), Cypher bearish (stamped 2 bars before it could be seen), Cypher bullish (stamped 27 bars before it could be seen). Markers drawn at their confirmation time appear earlier than they were knowable.

## Gold H4: 1539 bars, 2025-11-13 to 2026-11-13 (hold-out from 2026-07-29)

* 10280 first confirmations from 191 pattern and direction pairs (0.8 s).
* 276 pattern and horizon pairs had 20+ separate events to test; 0 survived Benjamini–Hochberg at q = 0.1; **0 held out of sample**, 0 failed the hold-out.
* Volume in the data: **none**, so the volume detectors ran on zeros (flagged).
* Plot: `pattern_evidence_H4.svg` (6 bars ahead).

| Pattern | Dir | Events | Mean excess, 6 bars (ATR) | 95% interval | Hit rate | q (discovery) | Verdict |
|---|---|---|---|---|---|---|---|
| BOS (Break of Structure) | ▲ | 15 | 0.996 | -0.022 to 2.195 | 53% | · | too few events |
| BOS (Break of Structure) | ▼ | 23 | 0.887 | 0.063 to 1.717 | 61% | · | too few events |
| Bollinger Squeeze & Breakout | ▲ | 14 | 0.820 | -0.232 to 1.976 | 57% | · | too few events |
| Symmetrical Triangle | ▼ | 12 | 0.778 | -0.036 to 1.482 | 75% | · | too few events |
| Head & Shoulders | ▼ | 13 | 0.685 | 0.024 to 1.357 | 69% | · | too few events |
| Broadening Bottom | ▲ | 19 | 0.620 | -0.053 to 1.335 | 58% | · | too few events |
| Bullish FVG | ▲ | 28 | 0.590 | -0.008 to 1.280 | 54% | · | too few events |
| Hanging Man | ▼ | 11 | 0.584 | -0.353 to 1.653 | 55% | · | too few events |
| S/R Flip (Role Reversal) | ▼ | 46 | 0.583 | 0.044 to 1.116 | 65% | 0.979 | no evidence |
| Wyckoff SOS / SOW | ▼ | 17 | 0.569 | -0.474 to 1.637 | 59% | · | too few events |
| Ichimoku Cloud & TK Cross | ▼ | 18 | 0.565 | -0.258 to 1.395 | 56% | · | too few events |
| Dow Primary Reversal | ▼ | 16 | 0.550 | -0.278 to 1.446 | 69% | · | too few events |
| Wyckoff SOS / SOW | ▲ | 15 | 0.536 | -0.469 to 1.622 | 47% | · | too few events |
| Rejection Block | ▲ | 47 | -0.426 | -0.983 to 0.068 | 47% | 0.979 | no evidence |
| Stop-Hunt Wick + Delta Reclaim (no volume) | ▲ | 14 | -0.433 | -1.056 to 0.167 | 43% | · | too few events |
| RSI Divergence (Regular / Hidden) | ▲ | 15 | -0.457 | -1.442 to 0.534 | 40% | · | too few events |
| Hammer | ▲ | 18 | -0.518 | -1.570 to 0.432 | 50% | · | too few events |
| Ichimoku Cloud & TK Cross | ▲ | 10 | -0.522 | -1.387 to 0.355 | 40% | · | too few events |
| Low-Volume Pullback (no volume) | ▼ | 31 | -0.522 | -0.996 to -0.045 | 32% | 0.979 | no evidence |
| Displacement | ▼ | 11 | -0.559 | -1.734 to 0.703 | 27% | · | too few events |
| Bullish Wolfe Wave | ▲ | 17 | -0.605 | -1.574 to 0.237 | 41% | · | too few events |
| Equal Highs (EQH) | ▲ | 11 | -0.610 | -1.991 to 0.705 | 36% | · | too few events |
| Dragonfly Doji | ▲ | 20 | -0.611 | -1.330 to 0.008 | 35% | · | too few events |
| Tested / Weakening Zone | ▼ | 17 | -0.640 | -1.345 to 0.056 | 47% | · | too few events |
| Harami Cross | ▼ | 15 | -1.005 | -2.123 to -0.073 | 40% | · | too few events |

**Nothing held out of sample** at any horizon.

## How to read this

* Excess is the move after the pattern minus the move after any bar, so a rising market alone earns nothing.
* These are gross moves; a trade also pays the spread. "Held out" means the sign agreed on bars the test never saw.
* It is still history: it supports a demo test, not a live stake. Promotion stays with the gates and Shakir.
