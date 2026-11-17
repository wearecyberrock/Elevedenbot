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
