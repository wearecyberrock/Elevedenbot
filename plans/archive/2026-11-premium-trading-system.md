# FINAL Premium Quantitative Trading System Plan
**Institutional-Grade Real Market Engine + Mathematically Honest Synthetic Engine**  
**Platform:** Deriv  
**Version:** Final 1.0  
**Date:** 2026-11-09  

**Core Aim:**  
Build a high-level, research-grade trading system that combines advanced quantitative mathematics, rigorous statistical validation, and institutional risk management — while delivering powerful auto-drawing, explanation, and teaching capabilities. This is a premium system, not a basic retail bot.

**Architecture Principle:**  
All critical signal generation, feature construction, statistical testing, optimisation, and risk decisions are pure deterministic code and mathematical libraries.  
AI + Vision is used only for explanation, visual validation commentary, pattern review assistance, and teaching.

---

## Overall Philosophy

- Real markets and synthetic indices are completely isolated systems with different mathematical foundations.
- Real markets: Seek statistically validated edges using advanced feature engineering, regime detection, and rigorous out-of-sample testing.
- Synthetics: Accept zero directional edge. Optimise purely for capital survival, variance harvesting, and risk of ruin minimisation.
- Every numerical decision must be reproducible, unit-testable, and free of look-ahead bias.
- The system must produce research-quality reports (Sharpe, Sortino, Calmar, expectancy distributions, regime performance, etc.).

---

# PART A — REAL MARKETS (Premium Phase 1)

**Goal:** Construct a research-grade, multi-factor, regime-aware structure + quantitative signal engine with institutional testing standards and a professional teaching layer.

### Recommended Instruments on Deriv (Critical)

**Primary instrument (start here):**  
**Gold (XAU/USD)**

**Why Gold is optimal for this system on Deriv:**
- Clean, well-respected swings, support/resistance, and trendlines
- Strong human-behaviour and confluence effects
- High liquidity and acceptable spreads on Deriv
- Excellent for multi-timeframe structure and statistical history matching
- Sufficient volatility for good risk-reward while remaining manageable

**Secondary instrument:**  
**EUR/USD** (for robustness testing and diversification)

**Later candidates (only after Gold is proven):**  
GBP/USD, US 500, Wall Street 30

**Avoid early:** Exotic pairs, most individual stocks, cryptocurrencies (too noisy for clean structure + quant validation).

**Recommended timeframes:**  
- Primary working timeframe: H1 or H4  
- Context: Daily + H4  
- Avoid relying on M1–M15 for the core engine

### Phase 1.1 — Research-Grade Data Foundation
- Clean multi-timeframe OHLC + volume data for Gold (and later EUR/USD)
- Point-in-time integrity and gap handling
- Feature store with versioned, timestamp-aligned features
- Session and calendar awareness

### Phase 1.2 — Advanced Structure & Geometry Engine (Pure Code)
- Multi-scale swing detection with adaptive prominence
- Hierarchical support/resistance zones using clustering (DBSCAN or Gaussian Mixture)
- Automated trendline and channel fitting with statistical significance (R², residuals, angle filters)
- Order-block / imbalance detection where mathematically definable
- Geometric pattern recognition with confidence scores
- All structure objects carry formation timestamps and strength metrics

### Phase 1.3 — High-Level Feature Engineering (Pure Code)
Rich research-oriented feature set including:

- ATR-normalised distance to multi-timeframe structure
- Zone strength (touches, volume, rejection intensity, age)
- Trendline slope, acceleration, and statistical quality
- Multiple volatility estimators (Parkinson, Garman-Klass, Yang-Zhang, realised vol)
- Volatility regime classification (Hidden Markov Model or Gaussian Mixture)
- Volume and effort-vs-result proxies
- Multi-horizon momentum and residual features
- Higher moments (skew, kurtosis)
- Temporal / session features
- Explicit confluence scores

### Phase 1.4 — Statistical Validation & History Engine (Pure Code)
- Similarity search in feature space (Mahalanobis distance or equivalent)
- Minimum sample size + bootstrap confidence intervals
- Regime-conditioned historical performance
- Expectancy, profit factor, and R-multiple distributions
- Walk-forward and combinatorial purged cross-validation design

Only setups that pass strict statistical gates proceed.

### Phase 1.5 — Trade Construction & Sizing (Pure Code)
- Structure + volatility-based stops
- Multi-target or non-repainting trailing logic
- Volatility targeting or conservative fractional Kelly sizing
- Explicit expectancy and reward-to-risk filters

### Phase 1.6 — Institutional Risk Engine (Pure Code)
- Per-trade and portfolio risk budgets
- Drawdown-based adaptive risk reduction
- Correlation-aware limits
- Risk of ruin monitoring
- Hard daily/weekly loss limits and kill switches

### Phase 1.7 — AI + Vision Layer
AI receives structured research objects + chart images and provides:
- High-quality research notes explaining the mathematics and structure
- Vision-based commentary on chart quality and confluence
- Historical analogue review assistance
- Professional post-trade lessons
- Advanced Watch / Coach / Auto teaching modes

AI never overrides quantitative decisions.

### Phase 1.8 — Validation Standard
- Strict walk-forward or combinatorial purged CV
- Realistic costs and slippage
- No look-ahead bias
- Extended demo period required before any live capital

---

# PART B — SYNTHETIC INDICES (Mathematically Optimal Risk Engine)

**Goal:** Apply advanced betting and risk-of-ruin mathematics to a zero-edge environment.

- Primary: Volatility 10 (standard)
- Secondary: Volatility 25
- Contract: Rise/Fall (chosen for lowest relative edge)
- Stake: Conservative fractional (0.25–0.5%) with dynamic reduction
- Session and streak stopping rules based on risk-of-ruin and optimal harvesting of positive variance
- Mandatory rest periods
- Full Monte-Carlo stress testing capability

AI explains the mathematical rationale for session decisions and produces risk reports. It has no role in directional decisions.

---

# PART C — SHARED ARCHITECTURE & DEVELOPMENT RESOURCES

### Strict Code vs AI Boundary
**Must be pure code / mathematical libraries:**
- Structure detection and geometric fitting
- Entire feature engineering pipeline
- Statistical testing and history matching
- Trade construction and sizing
- Risk and bankroll mathematics
- Backtesting and cross-validation engines

**AI + Vision only:**
- Research notes and explanations
- Visual validation commentary
- Teaching and lesson generation
- Historical pattern review assistance

### Recommended Technology Stack & Open-Source Resources

**Core Language & Environment**
- Python 3.11+
- Poetry or uv for dependency management
- Jupyter / VS Code for research

**Essential Quantitative Libraries**
- `numpy`, `scipy`, `pandas` — foundation
- `statsmodels` — statistical testing, regime models
- `scikit-learn` — clustering, distance metrics, basic ML utilities
- `arch` or `hmmlearn` — volatility and Hidden Markov Models
- `vectorbt` or `backtesting.py` — fast vectorised backtesting
- `empyrical` or `quantstats` — performance metrics and tear sheets
- `ta-lib` or `pandas-ta` — technical building blocks (use selectively)
- `numba` — speed-critical loops

**Structure & Geometry**
- `scipy.signal.find_peaks` + custom adaptive logic
- `sklearn.cluster.DBSCAN` or GaussianMixture for zone clustering
- Custom trendline fitting with residual analysis

**Data & Broker Integration (Deriv)**
- Official Deriv API (Python WebSocket)
- Community wrappers (search current maintained Deriv Python clients)
- Store historical data locally (Parquet or DuckDB recommended)

**Useful Open-Source Repositories & Projects**
- `vectorbt` — high-performance backtesting and portfolio analysis
- `quantstats` — beautiful performance reports
- `finmarketpy` / `marketdata` style libraries for feature ideas
- `mlfinlab` (Hudson & Thames) — advanced financial machine learning techniques (purged CV, etc.)
- `TA-Lib` Python wrapper
- Community Deriv API examples on GitHub (keep updated)

**Research & Experiment Tracking**
- `mlflow` or simple custom experiment logging
- Versioned feature store (even a well-organised Parquet + metadata system is fine at the start)

**AI / Vision Layer**
- Structured JSON SetupCards passed to the LLM
- Chart images (generated via mplfinance or plotly) for vision models
- Clear separation so the LLM only comments, never decides

### Development Order (Recommended)
1. Data pipeline + Gold H1/H4 historical store
2. Advanced structure & geometry engine
3. High-level feature engineering
4. Statistical history matching and validation framework
5. Trade construction + institutional risk engine
6. Backtesting engine with proper costs and walk-forward
7. AI explanation + vision commentary layer
8. Synthetic risk engine (separate module)
9. Teaching / research interface
10. Extended demo validation

### Final Notes for the Building Agent
- Prioritise reproducibility and auditability above everything.
- Every major parameter must be configurable.
- Gold (XAU/USD) is the primary real-market instrument until proven otherwise.
- Keep real-market and synthetic logic strictly separated.
- The AI layer is a powerful research assistant and teacher — treat it as such.

This is the complete final specification for a premium quantitative trading system on Deriv.

**End of Final Plan**

---

## Where this stands against Quantgent (added 2026-11-13)

Quantgent 0.3.1-preview.2 (`components/quantgent/`) is the base:
* **Already in place:**
  * the Deriv connector on the new API;
  * owner-only, demo-first, with real trading locked behind evidence and explicit owner permission;
  * a risk engine (stake caps, daily loss, drawdown, cooldown) and a kill switch;
  * four strategies, backtest, Monte Carlo and a workstation.
* **Markets:** synthetics only (R_10 to R_100). Gold (frxXAUUSD) is not allowed yet.

Built from this plan so far (pure Python, standard library only, unit tested: `organelle/quantgent/research/`):
* `synthetic_risk.py` (**Part B**):
  * the expected value and Kelly fraction of a binary contract (no edge means no Kelly bet);
  * fractional stakes with drawdown reduction;
  * seeded Monte Carlo sessions with stop rules (target, loss limit, losing streak, rest);
  * risk of ruin, median and 5% worst outcomes.
* `structure.py` (**Part A 1.2**):
  * ATR;
  * swings with an ATR-scaled minimum move (no look-ahead: a swing is confirmed only later);
  * support and resistance zones by clustering swing prices within k x ATR, with touches and age;
  * least-squares trendlines with R² and touch counts.

### Done on 2026-11-13 (second round, `organelle/quantgent/research/`, 30 more unit tests)

Reports are in `organelle/quantgent/research/reports/` and reproduce offline from `organelle/quantgent/research/data/`.

1. **Gold history (1.1).**
   * `deriv_ws.py` is a read-only client for the public WebSocket (`ticks_history`, no login, no buy).
   * `history_store.py` stores candles in SQLite/CSV, with point-in-time loads.
   * Deriv's public feed keeps about one year of gold: 5,792 H1 and 1,539 H4 candles (2025-11-13 to 2026-11-13).
   * It returns at most ~670 candles per request, so backfill pages, pauses and backs off on the rate limit.
   * A partial first candle comes back when a window starts mid-candle; backfill aligns windows and drops it.
   * Gaps are classed as weekend, daily break or US-holiday early close. None is unexplained on H1.
2. **Features (1.3)** in `features.py`:
   * realised, Parkinson, Garman-Klass and Yang-Zhang volatility;
   * a trailing-percentile volatility regime;
   * rolling skew and kurtosis;
   * ATR distances to zones and trendlines;
   * side-specific confluence scores (0-5).
   * A test proves there is no look-ahead (features on a prefix equal features on the full history).
3. **History matching (1.4)** in `history_match.py`:
   * Mahalanobis nearest neighbours, a minimum of 30 samples, bootstrap CI for expectancy, Wilson CI for win rate;
   * profit factor, drawdown in R and the R distribution.
4. **Walk-forward (1.4-1.8)** in `walkforward.py`:
   * zone-bounce setups;
   * entry at the next open, stop-first when a bar hits both, gap fills;
   * 0.60 USD/oz round-trip costs, and a 2x cost stress;
   * a library that only holds setups already exited (the purge);
   * six out-of-sample folds;
   * strict gates: at least 30 trades, CI above 0, PF >= 1.2, drawdown <= 10R, 60% of folds positive, positive at 2x costs.
   * **Result: no gold setup passes.** H1 primary: every setup -0.09R per trade; history-matched -0.17R (CI -0.41 to +0.08).
     H4 primary: every setup -0.15R; matched +0.01R (CI -0.37 to +0.45, only 36 trades).
     frxXAUUSD therefore stays out of Quantgent. One year is short; this is "no evidence of an edge".
5. **Deriv bot repositories (Part B).**
   * `dbot_xml.py` reads the 209 XML files in Free-Dbots, Deriv-Bots-XML and DDBOt as untrusted data.
   * Stake and recovery:
     * 147 are martingale (multiplied stake, lost amount added back, or stake ladders);
     * 5 use d'Alembert-style additive recovery;
     * 8 compound after wins;
     * 49 have a fixed stake.
   * All loss recovery is rejected.
   * 18 files download code from gists at load time; 13 message Telegram.
   * 48 have a usable Rise/Fall entry rule. `dbot_strategies.py` rewrites 21 entry families from scratch; no code is copied.
   * Licences are recorded in `NOTICE.md`: two repos are MIT, Free-Dbots has no licence.
6. **Synthetic results** on 24 h of recorded R_10 and R_25 ticks, with live payouts (0.953, break-even 51.2%, ties lose):
   * **no rule beats break-even** (every Holm-adjusted p = 1.00).
   * Every digit contract has a negative EV at its true probability.
   * With no edge, a $20 start at 0.5% (floored at the $0.35 minimum, really 1.75%) over 100 sessions has
     about a 1.4% risk of ruin and a median of about $17.
   * Staying within the plan's 0.5% needs at least $70.

### Done on 2026-11-13 (third round): one Quantgent, gold first (release 0.4.0-preview.1)

At the owner's request Quantgent and the research layer are one system, and Quantgent trades gold.
* `organelle/quantgent/research/` holds the Python research; the service reads its gate results.
* Market catalog: gold is primary; synthetics, metals, forex and any market in Deriv's `active_symbols`.
* Synthetics trade Rise/Fall on ticks; every other market trades **Multipliers on closed candles**:
  * a broker stop-loss and take-profit on every position;
  * the multiplier is sized so the stop costs at most the risk budget;
  * the stake is capped at 10% of the balance;
  * a time exit closes the position after the maximum hold.
* 24 strategies: the original four, the gold Zone Bounce (JS port with a Python parity test) and 19 bot-repo entry rules.
* **Real money on Multiplier markets (gold included) is refused** until a setup passes the gates and the owner approves.
* 10 new Node tests; Quantgent's Node suite (50 tests) now runs in CI.
* Switch-over steps are in `organelle/quantgent/README.md`; pulling `main` alone does not change the running service.

### Done on 2026-11-13 (fourth round, same release)

* **Chart and explanations:**
  * auto-drawing of the bot's zones, trendlines, position (entry, stop, target) and trade markers;
  * a plain-English "What is happening" panel.
* **Reviews:**
  * a professional review (deterministic stats, ranges, risk, research gates);
  * an AI review through the Assimilis model. It explains only.
* **Real money:** an option for every market and bot. It keeps the existing gates and adds:
  * per-scope demo proof;
  * an explicit "not validated" acknowledgement;
  * a Multiplier stake cap.
* **Bots:** all 116 non-risky, supported bot files run with their own logic through a safe interpreter.
  * Stakes and martingale are ignored.
  * A replay on 24 h of R_10/R_25 ticks finds no bot with evidence of profit (best Holm p = 1.00 over 222 tests).

### Done on 2026-11-13 (fifth round)

* **Gold research:** four more setups were pre-registered and tested once (`research/gold_setups.py`).
  * The London breakout (H1) is positive in all 6 out-of-sample folds (+0.32R, 95% range +0.05..+0.60, 68 trades).
  * It passes every standard gate but not the Bonferroni gate, so it is a **candidate**: the lead gold bot.
  * The demo run must confirm it.
* **Execution:** the manual ticket trades gold Multipliers, and an open position can be closed at the market
  (demo or real).
* **Bots:**
  * grouped and ranked by replay;
  * retired when they lose clearly more than the house edge, and all Digit Matches bots retired;
  * synthetic bots labelled as random-market, negative odds.

### Next

1. Owner: demo credentials (PAT, App ID, demo account ID) through Quantgent Settings, for the 24-hour
   demo run, settlement tracking and statement reconciliation. Without them nothing can be verified on
   a broker account.
2. Owner, on the server: switch the service to release 0.4.0-preview.1 (`npm ci`, copy the unit files,
   `systemctl daemon-reload`, restart), then run the gold demo. That run is also the first live test of
   Deriv's Multiplier buy, settle and sell messages, which are covered only by fixtures so far.
3. Gold research, only if wanted:
   * more setups (trend pullback, breakout-retest), pre-registered before testing;
   * EUR/USD for robustness;
   * a longer history source than Deriv's one-year public feed.
4. Trade construction and a portfolio risk engine (1.5-1.6) only once a setup passes the gates.
5. AI notes and teaching on the canvas: a Trading object showing Quantgent status, charts and research
   notes, with the AI never deciding.
6. Real-money gold only after a setup passes the gates, the demo run confirms it, and the owner explicitly approves.
