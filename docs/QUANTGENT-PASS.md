# Quantgent pass (2026-11-16)

Darnell's task: "improve quangent". The task file limits this to the software (UI/UX, speed, tests and security):
* no broker sign-in, no trades (demo included), and no broker token read or entered;
* no change to strategies, stakes, risk limits or promotion gates, which are Shakir's and decide real money.

This pass worked from the code and recorded data only.

## Fixed: the World's Quantgent card
**What was wrong:**
* **It polled about 140 KB every 4 seconds,** whatever was on screen.
  * The service's status carries all 142 strategies (128 KB) and 86 markets (11 KB), measured with the real
    modules. The card shows none of them.
  * One open card moved roughly 125 MB an hour, and it kept polling while the tab was hidden.
* **A real account could read "Demo".** Before the broker verified an account, the card assumed a demo account.
* **Every amount had a `$`,** whatever the account's currency (Deriv accounts can be EUR, GBP, AUD or crypto).
* **It showed "STOPPED" with $0.00, 0.0% and 0W/0L when it couldn't reach the service at all.**
* **The kill switch and an order waiting to be reconciled never showed on the card.** Start then failed with a
  server error.
* **What Start runs wasn't said anywhere.**

**Now:**
* **Speed:** the card asks for `GET /api/assimilis/quantgent/status?view=card`, a slim view built by the proxy
  (`webui/api/quantgent_proxy.py`, `card_view`). In the test with realistic data it's more than 50 times smaller:
  under 2 KB instead of about 140 KB.
  * The full status is still the default, for the Quantgent HUD.
  * The tool card's health check uses the slim view too.
  * Polling pauses while the tab is hidden and catches up when it's shown.
  * The card only redraws when something changed, so a focused button keeps its focus.
* **One honest badge:** Checking…, Not connected, Kill switch on, Needs reconciling, In trade, Running or Stopped.
* **The mode comes from the verified account,** or else the saved environment. A real account reads **Real money**.
* **Amounts are in the account's currency.**
* **Values it doesn't have show as `·`.**
* **The risk state is shown read-only,** from the service's own numbers: ACTIVE, COOLDOWN, HARD STOP and so on, the
  loss budget left today, and trades today out of the day's maximum.
* **Start:**
  * it's disabled, with the reason, while the service can't be reached, the kill switch is on, an order needs
    reconciling, or the quick strategy is retired;
  * the card says what it runs: Trend Follow on R_100, automatically, on the demo or real account.
* **Unchanged:** Start runs the same bot with the same request as before (`QG_QUICK`, and a test pins it). Every
  limit and gate stays on the server. Kill still asks first, as the productivity pass decided.

## Checked, nothing to change
* **The service** listens only on a Unix socket (mode 0660) behind nginx's owner check:
  * it refuses requests without the owner header;
  * it needs the same origin for anything but GET;
  * it caps request bodies at 4 KB;
  * it redacts the token and WebSocket URLs from errors and the audit log.
* **The real-money path** needs all of these:
  * a verified real account;
  * demo evidence;
  * an independent review;
  * a reconciled demo trade for that strategy and market;
  * the owner's explicit permission with caps.

  None of it was touched.

## Tests run (MacBook Air, 2026-11-16)
* `test_world_quantgent_card.py`: 8 new, passed. They cover:
  * the slim view, its size, and the default staying full;
  * the route;
  * the card in every state, including a real account before it's verified, EUR, crypto and hostile names;
  * Start's request pinned;
  * polling while hidden;
  * styles.
* With the proxy, tools, plugins, colours and handler-string tests: 43 passed.
* **Quantgent's own offline tests:** these ran with `node --test` and touch no network:
  * `deriv-modern.test.js`: 9 passed;
  * `live-readiness.test.js`: 4 passed;
  * `test_quant_engine.js`: passed.
* **In the browser pane,** with the service unreachable: the card reads **Not connected**, shows `·` for every
  figure, and Start is disabled.
* **Not run:** Quantgent's other tests need `express`, `ws` or `puppeteer`, which aren't installed on this Mac
  (no installs without Darnell's yes). They're `service.test.js`, `markets-multiplier.test.js`,
  `ultimate-bot.test.js`, `test_quantgent_research.js` and the rest. The VPS can run them (step 42).
* **Not tested:** the card against a running Quantgent service. That's on the VPS (step 42).

## Not done, listed
* **The Desk** (`organelle/quantgent/modules/quantgent/public/workstation.js`, 1,860 lines) wasn't reworked here. Its
  30-second market refresh already stops while the tab is hidden. Moving it onto the design tokens is part of 8.2's
  remaining screens.
* **The kill switch** still asks before it fires. One tap would be faster in an emergency. Shakir's call.

# Quantgent pass 2 (2026-11-17): the maths, the pattern evidence and the plot
Darnell's order: bring the maths, the algorithms, the pattern plotting and the GUI to a professional level, offline,
with tests. Same limits as pass 1: no broker sign-in, no trades, no token. No strategy, stake, risk limit, weight or
promotion gate was changed, and nothing new feeds a trading decision.

## New: robust statistics (`modules/quantgent/robustStats.js`)
Our own code for published methods (references in the file):
* **Probabilistic Sharpe ratio:** the chance the true Sharpe ratio beats a benchmark, allowing for skew and fat tails.
* **Deflated Sharpe ratio:** the same, against the Sharpe ratio the best of N tries reaches by luck alone.
* **Probability of backtest overfitting** (CSCV): how often the in-sample winner ranks below the median out of sample.
* **Corrections and tests:**
  * Benjamini–Hochberg and Holm corrections;
  * a t-test with an exact Student t;
  * the Wald–Wolfowitz runs test;
  * Ljung–Box;
  * the Lo–MacKinlay variance ratio (heteroskedasticity-robust);
  * the rescaled-range Hurst exponent;
  * a drawdown profile (ulcer index, longest underwater run, recovery factor);
  * a seeded bootstrap.
* Special functions (incomplete gamma and beta, normal and inverse normal) checked against published table values.

## New: the Strategy lab deflates its winner
`compareStrategies` now returns a `selection` block, and the Desk's notes start with it:
* the best current strategy by Sharpe;
* its chance of being real alone, and after allowing for how many strategies were compared;
* the probability that the in-sample winner is overfitted.

Every existing field is unchanged. On a random walk, the best of 3 read 67% on its own, 33% deflated, and 63% overfitted.

## New: pattern evidence (`modules/quantgent/patternEvidence.js`, `tools/pattern-evidence.js`)
**The question:** do the 172 pattern detectors predict anything?

**How the event study works,** offline on the recorded gold candles in `research/data/`:
* The detector only sees bars up to the one it's judged on. A test proves it.
* A pattern counts on the first bar it is reported as confirmed.
* Entry is the next bar's open. The move is measured in ATR, signed by direction, and minus the move after any bar.
* Overlapping holds are thinned.
* Discovery uses the first 70% of bars, with Benjamini–Hochberg across every pattern and horizon. The last 30% must
  then agree on its own.

**Result** (`research/reports/PATTERN_EVIDENCE.md`, plots `pattern_evidence_H1.svg` and `pattern_evidence_H4.svg`):

| | Gold H1 | Gold H4 |
|---|---|---|
| Bars | 5,792 | 1,539 |
| First confirmations | 42,385 | 10,280 |
| Pattern-and-horizon tests | 768 | 276 |
| Survived the correction | **0** | **0** |
| Held out of sample | 0 | 0 |

**On a year of gold, no pattern shows an edge once hundreds of them are tested at once.** Some look good alone (Bullish
Order Block, Supply Zone, with intervals above zero), which is what testing hundreds of patterns produces by chance.

**Findings for Shakir** (nothing changed, his call):
* **The volume detectors (17 pattern and direction pairs on H1) fire on data that has no volume,** so they run on zeros.
  The study and the plot flag them.
* **The 5-0, Cypher and Shark harmonic detectors stamp `confirmedAt` 1 to 27 bars before the pattern could be seen.**
  A marker drawn at that time appears earlier than it was knowable.
* **Premium/Discount, ADX above 25, round numbers and pivot levels fire almost every bar.** They're states, not events.
* **`patternPerformance.js` calibrates confluence weights from as few as 6–8 trades,** with an assumed 1.5 R when none
  is recorded. Shrinking those weights toward 1 until there is evidence would be safer. That changes trading
  decisions, so it waits for Shakir and the gates.

## New: the pattern plot on the Desk
The Strategy lab has a **Pattern evidence** panel. It has:
* timeframe and horizon pickers;
* the summary;
* a forest plot: every pattern's mean excess move with its 95% interval, coloured by verdict, and pale where the data
  lacks what the detector needs.

When the list is capped, it keeps the 20 best and the 20 worst, so it never shows only winners. It's drawn with DOM
nodes from data, never from HTML. The route is `GET /api/quant/research/patterns` (owner only), which reads the
recorded report.

## Tests run (MacBook Air, 2026-11-17)
* `node --test` touches no network:
  * `robust-stats.test.js`: 10 passed;
  * `pattern-evidence.test.js`: 6 passed;
  * `deriv-modern.test.js`: 9 passed;
  * `live-readiness.test.js`: 4 passed;
  * `test_quant_engine.js`: passed.
* `node tools/pattern-evidence.js` ran in about 4 s.
* **In the browser pane,** on a localhost scratch server serving the Desk's files and the recorded report, the panel:
  * loaded both timeframes;
  * switched timeframe;
  * drew 40 rows with the gap row.

  The Desk's sign-in was bypassed in that page for the check.
* **Not run:** the tests that need `express`, `ws` or `puppeteer`, which aren't installed here. These include
  `test_quantgent_workstation.js`, which calls `compareStrategies`. The VPS can run them (step 42).
