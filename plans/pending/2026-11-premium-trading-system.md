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

Built from this plan so far (pure Python, standard library only, unit tested: `organelle/quant/`):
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

Next in the plan's order:
1. A Gold H1/H4 history store from Deriv `ticks_history` candles (public).
2. Features: Parkinson, Garman-Klass and Yang-Zhang volatility, higher moments, confluence.
3. Similarity search with bootstrap confidence intervals.
4. Walk-forward validation.
5. Trade construction and a portfolio risk engine.
6. AI notes and teaching on the canvas: a Trading object showing Quantgent status, charts and research notes, with the AI never deciding.
7. Allow `frxXAUUSD` in Quantgent only after the validation gates pass on demo.
