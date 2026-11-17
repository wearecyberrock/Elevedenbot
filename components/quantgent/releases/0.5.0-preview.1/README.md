# Quantgent VPS candidate

## 0.4.0-preview.1: gold first, any Deriv market, the bots and the research in one Quantgent

* **One system.** The trading plan's research layer now lives in `research/` (Python, standard library only):
  * history stores, features and history matching;
  * walk-forward validation;
  * the Deriv bot-repository reader and rewritten strategies.
  The service reads the research results (`research/reports/*.json`) through `GET /api/quant/research-gates`,
  and shows them next to the bot.
* **Markets.** Gold (frxXAUUSD) is the primary market and opens first. Each market trades a different way:
  * **Synthetic indices** (R_10-R_100, 1HZ*) trade Rise/Fall on ticks, as before.
  * **Every other market** trades **Multipliers on closed candles**. That covers metals, forex, stock indices,
    crypto and anything else listed by Deriv's live `active_symbols` (`GET /api/quant/markets`).
  * Rise/Fall on gold pays 17.40 per 10 staked (break-even 57.5%) with a 5-minute minimum, so it is not offered.
* **Multipliers.**
  * **Stop-loss and take-profit:** every position carries a broker-side stop-loss and take-profit, and the client
    refuses to price a Multiplier without a stop-loss.
  * **Sizing:** the stop-loss amount is the risk budget (the stake cap you set, inside the 1-2% per-trade limit).
    The multiplier is chosen so the strategy's stop costs no more than that amount.
  * **Gap risk:** the stake (Deriv minimum $1) is what a gap straight through the stop could lose. It is capped
    at 10% of the balance.
  * **Exits:** a position still open after the maximum hold (default 24 candles) is sold at the market.
* **Strategies (24).** In the Automated tab, the strategy list follows the selected market.
  * the four existing ones;
  * **Gold Zone Bounce**, the plan's structure setup (JS port of `research/structure.py`; a parity test checks
    it against the Python on real gold candles);
  * **19 entry rules from the Deriv bot repositories**, rewritten from scratch with every martingale or
    loss-recovery stake removed.
* **What stays locked.**
  * **Real money:** Multiplier markets (gold included) are refused on a real account. No gold setup has passed
    the research gates (`research/reports/GOLD_REPORT.md`: 8 walk-forward runs, none positive with confidence).
    None of the bot rules beats break-even on Volatility 10/25 (`research/reports/SYNTHETIC_REPORT.md`).
  * **Demo runs:** demo trading on gold is enabled at the owner's request, to collect broker evidence.
  * **Broker checks:** the Multiplier buy/sell path is fixture-tested only. It still needs the authenticated demo
    run to confirm Deriv's live `buy`, `proposal_open_contract` and `sell` behaviour for Multipliers.

### Added in the same release: drawing, explanations, reviews, real-money option, every safe bot

* **Chart drawing:** on candles, the chart draws the bot's own structure:
  * support/resistance zones with touch counts, and swing trendlines;
  * the open position's entry, stop-loss and take-profit;
  * markers for settled trades.
* **What is happening:** this panel explains the structure, the bot's decision on each candle and any open position.
* **Professional review** (computed, not AI):
  * stats with 95% ranges, break-even and drawdown;
  * risk state and the research gates.
* **AI review:** the owner's Assimilis model explains that review in plain English. It never decides trades.
* **Real money (option for every market and bot, gold and Multipliers included).** The existing gates still apply:
  24 hours of demo evidence, the review receipt, the verified account and explicit caps. It also needs:
  * a reconciled demo trade for that strategy on that market;
  * an explicit tick-box when the research has not validated the strategy;
  * a separate cap on the Multiplier stake.
* **116 bots from the three repositories run with their own logic** (`bots/`, `modules/quantgent/xmlBot.js`).
  * Risky files are excluded: 18 download code from a URL, 13 message Telegram.
  * Their stakes, martingale and loss recovery are ignored.
  * `node tools/bots-replay.js` replays all of them on the recorded ticks (`research/reports/BOTS_REPLAY.md`):
    across 222 bot-and-index tests, none shows evidence of making money.

### Also in this release: gold London breakout, buy and sell on every market, organised bots

* **Gold London breakout (H1), the lead gold bot.** It is a research candidate:
  * positive in all six out-of-sample folds: +0.32R a trade, 95% range +0.05 to +0.60R, 68 trades;
  * still positive at double costs;
  * it misses only the strict multiple-testing gate, so the demo run must confirm it
    (`research/reports/GOLD_SETUPS.md`).
* **Buy and sell.** The manual ticket buys gold Up/Down Multipliers, with:
  * risk set at the stop-loss;
  * a stop 1.5 ATR away;
  * a 2R take-profit.

  **Close position now** sells the open contract at the market, on demo or real. Closing is never blocked.
* **Bots organised** into these groups:
  * gold candidate;
  * Quantgent strategies;
  * rewritten rules;
  * synthetic Rise/Fall bots;
  * synthetic digit bots.

  Each bot shows its replay result and is sorted by it. Bots that lose clearly more than the house edge, and every
  Digit Matches bot (that contract keeps 10.7% of each stake), are retired and cannot start.
* **Synthetic indices are random**, so no bot can have an edge there. The list says so, and ranks the bots that lose least.

### Switching the server to this release (owner, on the server)

This is a new release directory: pulling `main` does not change the running service. As root on the VPS:

```bash
cd /opt/assimilis/components/quantgent/releases/0.4.0-preview.1 && npm ci --omit=dev --no-audit --no-fund
```

```bash
cp /opt/assimilis/components/quantgent/releases/0.4.0-preview.1/deployment/assimilis-quantgent*.service /etc/systemd/system/ && systemctl daemon-reload && systemctl restart assimilis-quantgent.service
```

Rollback: copy the 0.3.1-preview.2 unit files back, run `systemctl daemon-reload`, and restart. Trading state in
`/var/lib/assimilis-quantgent` and credentials in `/etc/assimilis/quantgent.env` are shared and untouched.

## Scope

Standalone owner-only, demo-first Node service with explicitly gated real-trading controls. Source snapshot is under `organelle/quantgent/` in the `assimilis/quantgent-deriv` worktree, based on plan commit `2074d940`. Existing serving `/opt/assimilis` branch is deliberately unchanged. The old Eden application and its trading data were not removed or imported; it remains a rollback reference, not a second active trader.

Owner entry: https://elevedenbot.tech/assimilis/quantgent/

Release candidate: `/opt/assimilis/components/quantgent/releases/0.4.0-preview.1` (see the switch-over steps above). 0.3.1-preview.2 and older releases are preserved for rollback.
Service: `assimilis-quantgent.service`; credential watcher: `assimilis-quantgent-credentials.path`.
Runtime identity is non-root `assimilis-quantgent`. Nginx accesses a group-restricted Unix socket, runs the existing owner auth gate, and replaces any supplied owner header. This is not a customer-facing signup service.

## Credentials

Use Quantgent → Settings → Deriv connection settings to enter PAT, App ID and demo account ID. The write-only form persists to root-owned mode-0600 `/etc/assimilis/quantgent.env` through a fixed-target, peer-UID-checked Unix writer; it never returns the PAT. A blank PAT retains an existing saved token. The browser waits for the persisted revision to reload before enabling verification. Direct server editing remains an advanced fallback; file values are unquoted `NAME=value` lines. Only trade permission is needed. No payment/wallet scope. Never put secrets in chat, Git, screenshots or logs; the explicitly authorized HTTPS credential form is the owner entry surface.

Systemd LoadCredential passes a private credential copy to the service. The file watcher restarts the service after a save; every restart leaves trading stopped. Changing credentials during a purchase can interrupt tracking; stop and let contracts settle before editing. Open Settings and click Verify saved connection; then choose a strategy and Start bot on Trade. The selected demo/real account type, official OTP path and broker account/currency identity are checked. Real buys additionally require the separate permission flow in [LIVE_TRADING.md](LIVE_TRADING.md).

## Small-bankroll demo setup

See [DEMO_ALLOCATION.md](DEMO_ALLOCATION.md) for the explicitly selected $20 allocation, $0.35 stake, 2% demo-only trade cap and $0.40 initial daily net-loss limit. The Deriv practice balance remains separate; no real-risk setting or permission is changed.

## Workstation restoration

The original Quantgent charting, structure/drawing tools, strategy lab, research reports, equity-data import, journal and guide are restored through an owner-only adapter. The page opens on Trade, with live public Deriv candles/ticks before credentials are entered, left navigation, an execution ticket, real account/status fields, bounded scrolling and a red/slate terminal palette. Manual and automated controls remain disabled until saved-account verification; real execution also requires explicit reviewed permission. The old disconnected Full Auto ON behavior is removed. No fake balances, live prices or results fill empty states. Browser workflows tested desktop/mobile navigation, chart, live price, timeframes, recorded-history load and six-strategy research comparison; the live public browser check used no credentials or orders. Positive production owner-login remains a separate gate.

Nginx permits bounded 1 MiB research/import bodies and disables proxy buffering for the authenticated public-data SSE route. Production-served HTML/CSS/JS hashes were compared against the worktree; installed candle and SSE endpoints were exercised.

## Behavior and limits

Four built-in strategy implementations, not four complete upstream bots: trend_follow, mean_reversion, donchian_breakout, demo-only digit_differ. Selection is manual while stopped. Volatility adaptation only reduces stake; it does not select a proven profitable strategy. R_10/25/50/75/100 Rise/Fall and the existing demo digit baseline are the currently bounded surface. Forex, Multipliers and Accumulators are not implemented by this service.

Without an allocation, demo defaults: maximum 1 account-currency unit per contract and 10 units daily net loss; also 1% of balance per contract, 2% daily net loss, 5% drawdown, 50 trades/day, 60-second cooldown, and 30-minute cooling after 3 losses. Tighter constraints win. Same-day restarts/switching do not loosen absolute caps or reset risk history. State is separated by the configured broker account. Demo defaults are not real-money recommendations. Real authorization requires explicit account-currency stake/loss limits within the same fixed risk ceiling.

Stop/kill stops entries, not an already-purchased contract. Disconnects stop entries; there is no unattended auto-resume in this candidate. An uncertain purchase persists and blocks restart. Journal now mounts the original broker reconciliation workflow, updated for underlying_symbol. Clearing the kill switch is explicit and blocked while a contract is unresolved; reconciliation preserves the same-day policy and loss ledger. This recovery flow passed an uncertain-buy fixture, not a live broker account test.

## Verification and remaining gates

- Existing engine, trader, research, workstation and import/context tests exercised non-root in a network namespace with only loopback; fixtures generate simulated outcomes explicitly.
- Legacy workstation browser tests passed with existing installed Puppeteer as a test-only dependency. New owner page passed desktop/mobile DOM checks, disabled missing-credential start, locked real mode and no page errors.
- Modern connector/service test suite covers new proposal field, no authorize handshake, fresh OTP per connect, account/OTP demo rejection, missing credentials, owner and origin enforcement, secret redaction, strategy switching/risk persistence, and kill-during-connect cancellation.
- Public live probe received a tick and proposal from current Deriv endpoint; no credentials and no purchase used.
- Vibe-Trading pinned upstream source hashes and MIT license were retrieved and matched. The adapted code and notices remain under third_party. npm audit reported no known vulnerabilities for the installed lockfile. Dependency license fields are MIT/ISC/BSD-3-Clause/Apache-2.0. These checks are bounded, not a harmlessness guarantee.
- Production unauthorized page redirects to sign-in; forged-owner API request is rejected. Positive production owner-login flow has NOT been tested: the agent browser has no owner session. Local browser fixture success is separate evidence.
- Independent review remains unavailable: prior delegated review was budget-blocked; the available Antigravity backend now returned RESOURCE_EXHAUSTED / HTTP 429 without reviewing code. Production real permission stays blocked by a matching root-owned review-receipt gate. No receipt, independent approval, merge, push or stable release is claimed.

Phase 0 is installed as a candidate; owner-positive production access remains to exercise. Phase 1 is incomplete until demo credentials allow an authenticated connection, a small demo buy, settlement tracking and statement reconciliation. Fresh-OTP automatic reconnect/recovery still needs hardening before an unattended multi-day session. Reconciliation/unlock is mounted and fixture-tested, but requires authenticated broker verification. The code now collects observed demo runtime, verifies settlement/statement proof, generates broker-history comparison reports and implements scoped real permission with a separate Start action. The actual 24-hour demo run, authenticated results and reviewed production real activation are NOT complete. Alerts, automatic strategy selection and partner income are not implemented. A few demo wins are not a live-trading approval criterion.

## Rollback

Stop and disable `assimilis-quantgent.service` and `assimilis-quantgent-credentials.path`. Remove only the Quantgent include line from `/etc/nginx/sites-available/eleveden`, validate with `nginx -t`, then reload nginx. Preserve `/var/lib/assimilis-quantgent`, `/etc/assimilis/quantgent.env` and release evidence. `/etc/nginx/eleveden.before-quantgent` is the pre-change copy; do not restore it wholesale if unrelated configuration has changed since. Never restart the old trader against the same account while another trader is active.
