# Quantgent research: the trading plan's research layer

Pure, deterministic Python (standard library only) for `plans/archive/2026-11-premium-trading-system.md`.
It is part of Quantgent (`organelle/quantgent/`): the Node service executes and enforces risk; this layer
decides, with evidence, whether anything is worth giving it. The AI never decides; it may only explain
these results.

| Module | Plan part | What it does |
|---|---|---|
| `deriv_ws.py` | 1.1 | Read-only client for Deriv's public WebSocket (`ticks_history` candles and ticks). No login, no buy. |
| `history_store.py` | 1.1 | SQLite/CSV store, paged backfill, gap classes (weekend, daily break, holiday, unexpected), point-in-time loads. |
| `structure.py` | 1.2 | ATR, swings confirmed without look-ahead, zones, trendlines. |
| `features.py` | 1.3 | Realised, Parkinson, Garman-Klass and Yang-Zhang volatility, regime, skew/kurtosis, ATR distances to structure, confluence. |
| `history_match.py` | 1.4 | Mahalanobis nearest setups, minimum sample, bootstrap and Wilson intervals, R distribution, drawdown. |
| `walkforward.py` | 1.4-1.8 | Zone-bounce setups with costs and conservative fills, walk-forward, 2x cost stress, promotion gates. |
| `synthetic_risk.py` | B | Expected value, Kelly, fractional stakes, Monte Carlo sessions, risk of ruin. |
| `dbot_xml.py` | B | Reads Deriv Bot XML as untrusted data: market, contract, entry, stake and recovery (martingale detection). |
| `dbot_strategies.py` | B | The usable entry rules from the bot repositories, rewritten as pure functions, tested on recorded ticks. |
| `research.py` | - | `fetch` (network), then offline `bots`, `gold` and `synthetic` reports into `reports/`. |

```bash
cd organelle/quantgent/research && python -B -m unittest discover -s tests -p 'test_*.py'
```

```bash
cd organelle/quantgent/research && python -B research.py synthetic && python -B research.py gold
```

`data/` holds the recorded public data the reports were made from, so they reproduce offline. See `NOTICE.md`.
