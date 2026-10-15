# Quantgent Workstation 2.6.0

Version 2.6 opens on the large central Eden core. Trading, research, journal and connections unfold beside it; use Expand panel for more room and Return to Eden to close the panel. See [the central workspace notes](EDEN_CENTRAL_WORKSPACE.md). Version 2.5 added the interactive beginner guide, labelled practice data, Eden’s spoken welcome and interface sounds. See [the 2.5 guide and audio notes](EDEN_AUDIO_AND_QUANTGENT_GUIDE.md). Version 2.4 added imported Vibe-Trading algorithms, broker availability guards, optional volatility stake reduction, equity-path research, QuantMind-informed risk diagnostics and U.S. equity imports. See [the evidence and source notes](QUANTGENT_2_4_EVIDENCE.md).

This release implements a Deriv synthetic-index workstation and a separate research workspace for imported Jamaican and U.S. equity data. It includes broker credential setup, TradingView Lightweight Charts, mathematical chart annotations, manual quote/confirm execution, automated tick strategies, historical comparison, an account journal and broker-verified settlement reconciliation.

**Live profitability and a real Deriv-account execution cycle are not verified.** Automated and manual execution were tested against local broker fixtures. A public Deriv historical WebSocket attempt from this managed cloud environment failed during the handshake (HTTP 520), so no real Deriv results are claimed. The workstation is a release candidate for demo validation, not a claim of production readiness or outperformance of Freqtrade, NOFX, Vibe-Trading, DBot or QuantMind.

## Open your workspace

Install from the application's directory with Node 24 and its existing browser dependencies:

```sh
PUPPETEER_SKIP_DOWNLOAD=true npm ci
npm start
```

With the existing systemd deployment, install dependencies with the same service ownership as the current app, then restart `eleveden` after stopping strategies and verifying that no Quantgent contract is unresolved. Keep `.env`, `data/quantgent/`, the encryption key and all WhatsApp session folders. Do not run multiple Node processes against the same trading-state directory. No service restart or VPS deployment is performed by this release's tests.

Open the existing Quantgent tile or the dashboard host with the path `/quantgent/trader`. `/quantgent/` now redirects there. The original platform-protected study/paper screen remains at `/quantgent/study`. For the existing SSH tunnel, use that path on the forwarded dashboard address. This product has its own trader email/password signup; it is separate from the platform administrator's username/password. Account signup, connection, chart loading and historical research do not place orders.

## Learn the screens

Start at Eden. Choose a workspace below the core, or use the sidebar. The core moves and resizes as the panel opens. Closing or switching panels preserves their input fields and does not stop an active trading session; the account strip and Stop new entries control remain outside the panels.

Choose **Guide** in the header or sidebar, or **Start the guide** in the welcome banner. The guide is also available before signing in. Quick start covers the workspace, demo account connection, candles, Strategy lab, manual quote/confirm, automation/loss limits and Journal/recovery. **Explain the screen** searches definitions and troubleshooting topics.

**Load generated practice ticks** opens Research without a broker connection. The dataset and resulting evidence are labelled as practice, including in comparison exports. It does not place orders or start automation. Press **Compare all strategies** yourself to learn the lab. Import a new dataset when assessing an actual hypothesis; loading data clears old results, and late responses for an earlier dataset are discarded. Guide progress is saved locally for that trader login and does not alter risk settings.

Choose **Enable sound** for the local Eden welcome, navigation tones, volume and mute. **Say hello** replays the greeting. Browsers require a click before initial audio. No speech API key is needed.

## Connect Deriv

1. Register your own application through [Deriv Developers](https://developers.deriv.com/). The implementation uses Deriv's legacy v3 WebSocket API at `wss://ws.derivws.com/websockets/v3` with numeric `app_id` and personal-token authorization. Newer API products may have different onboarding requirements; confirm your app supports this API.
2. In **Connections**, enter your numeric app ID. Saving the app ID enables public historical-data requests. There is no shared hard-coded production app ID.
3. Create a personal token for your own account with **Read** and **Trade** scopes using [Deriv's token settings](https://app.deriv.com/account/api-token). No withdrawal scope is needed. Enter it in Connections and choose **Verify & connect account**. Start with a virtual account.
4. Tokens are encrypted with AES-256-GCM and are never returned to the browser. `QUANT_SECRET`, when configured, must remain unchanged; otherwise preserve `data/quantgent/secret.key`. App IDs are public identifiers, not encryption keys. Serve the app over HTTPS or the existing encrypted SSH tunnel.
5. Verify account ID, account type, currency and balance. Use **Journal → Refresh from Deriv** to check portfolio and statement.

One broker account is assigned to one Quantgent login, including a record of previous assignments after disconnect. This prevents a second login from silently resetting the same account's risk history. Transfer requires administrator investigation; do not delete state to bypass a loss cap. A deployment with multiple separate VPS processes is not coordinated.

### Manual contracts

Select a supported Deriv market on the watchlist. Enter Rise/Fall, stake in whole cents and 5–10 tick duration. Set risk limits before requesting a quote. **Preview broker quote** verifies balance/risk and obtains an actual broker proposal. It shows price, total/net payout, account and payout break-even rate. A preview is not a purchase.

**Confirm purchase** consumes a quote once, within 20 seconds. The buy is constrained by the quoted maximum price, current risk budget, active session and exact account identity. Editing the order/risk fields or switching market invalidates the browser preview. An already submitted contract cannot be cancelled by stopping entries; it must settle.

Before quoting and buying, the engine refreshes the broker balance and portfolio. It blocks additional entries when other open contracts are reported. Risk uses the lower of its recorded balance and current broker balance; deposits do not silently reset drawdown. Execution supports USD, EUR, GBP and AUD accounts with whole-cent stakes. Other currencies are rejected rather than rounded incorrectly. An explicit broker purchase rejection clears its pending marker without recording a fictional loss; an ambiguous timeout requires reconciliation.

A manual ticket has no strategy-driven entries. Manual and automated sessions cannot overlap for the same user. Stop the current session before switching symbol/mode or credentials. Low balances or broker minimum-stake errors never trigger an increased stake.

### Automated strategies

Choose **Automated**, inspect the strategy description and risk settings, then choose **Start automated strategy**. This subscribes to broker ticks and evaluates fixed entry rules only after warmup. Automation runs on the server until stopped; closing a browser does not stop it. There is no LLM-generated buy decision.

Strategies are EMA/RSI trend, Bollinger/RSI re-entry, Donchian breakout, and a demo-only parity baseline. Their mathematical definitions and external research sources are recorded in [QUANTGENT_RESEARCH.md](QUANTGENT_RESEARCH.md). These are hypotheses, not established edges on synthetic indices.

Stop/kill is checked after asynchronous pricing. Old, future-dated or out-of-order broker ticks cannot create fresh signals; socket failures stop entries. Loss counters, daily P&L, peak drawdown, cooldowns and kill-switch state persist. Limits cover Quantgent-observed trades; trades made through other applications are not fully imported into these counters.

### Live-account permission

Virtual accounts are available by default. Live trading requires the existing Pro entitlement or explicit server administrator permission **and** typing the exact live account ID in the trading desk before starting/previewing/purchasing. Live permission does not start a strategy.

The administrator can grant or revoke permission on the VPS, running as the app's service user from the application directory:

```sh
runuser -u eleveden -- node scripts/quantgent-access.js --email YOUR_TRADER_EMAIL --live on
systemctl restart eleveden
```

Use `--live off` to revoke. First stop sessions and verify open contracts before a service restart. This CLI loads the app's `.env` quietly and never prints tokens. It assumes the existing single-process service; it is not a billing system or suitability approval. The demo-only digit baseline remains unavailable on live accounts even with permission.

Until a real demo cycle has verified the actual app ID, token scopes, broker contract availability, minimum stakes, quote semantics, disconnections and reconciliation, real-money use remains unvalidated. No account credentials were available or used for such a test in this task.

## Chart tools

Charts use **TradingView Lightweight Charts 5.2.1**, the open-source charting library. This is not the full TradingView product and does not include Pine Script or proprietary TradingView indicators. Assets are served locally from the pinned npm package. TradingView's attribution link, logo and copyright notice are retained.

The chart displays closed broker candles with source and timestamp. Refresh requests update every 30 seconds while the trade view is visible; these are not claimed to be tick-streaming TradingView candles. Research annotations use:

- Wilder RSI and ATR, EMA 20/50 and population-deviation Bollinger bands.
- Confirmed swing highs/lows with three closed bars on either side. A swing's historical location is not an earlier actionable signal.
- ATR-scaled clustering of swing prices into support/resistance levels.
- A 60-bar least-squares regression channel with residual-deviation boundaries.
- Fibonacci retracements between confirmed opposing swings.

Toggle **Auto structure**, toggle EMA traces, or select **Level** / **Trendline** and click chart points. Manual drawings persist for the signed-in user and market. Their placement does not create orders. These geometrical tools do not imply that price will turn at a drawn level. Volume is unavailable in the Deriv candle adapter and is not invented; VWAP remains unknown without volume.

## Research and before/after comparison

In **Research**, load a JSON tick export or request up to 5,000 Deriv historical ticks for the selected market, optionally ending at a chosen past time. Preserve provider precision. When recorded timestamps are available, risk cooldowns and UTC day boundaries use them. Otherwise an explicit assumed tick interval is used. Missing history or broker rejection is shown as an error; no replacement prices are generated.

The comparison evaluates the previous SMA-crossover and 2-SD reversion strategies against the current four strategies. All use the same ticks, payout, entry delay, capital and risk settings. No future data is supplied to a decision. The first 70% is reserved as development context; the final 30% is held out. Three later chronological windows report stability with independently restarted simulated balances. Nothing is automatically selected or promoted.

Inspect net P&L, expectancy, trade count, drawdown and variability across windows. Export reports include a circular block-bootstrap interval on returns per stake where there are enough trades. This interval describes the sample; it is not a calibrated promise about future markets. Fixed assumed payouts, execution latency, missing tick data and repeatedly reusing holdout can distort results. Broker contract outcomes may depend on precise entry rules not fully reproduced by the simulator. Under 100 holdout trades is weak evidence.

## Jamaican equities

JSE and U.S. share prices are separate asset classes. The import market selector supports `JSE:NCBFG` in JMD/USD and `US:AAPL` in USD. Both are analysis-only. Deriv contracts are the only connected execution route.

JSE prices are a separate asset class. The workstation accepts CSV/JSON OHLCV data for symbols such as `JSE:NCBFG`, with a stated source and JMD/USD currency. It validates OHLC ranges, chronological timestamps and volume, preserves source/as-of information, charts the data and applies the mathematical tools. Candle closes cannot be substituted for Deriv ticks in the binary-contract comparison. Equity order submission is not implemented.

Verified official starting points:

- [JSE broker/member-dealer list](https://www.jamstockex.com/investors/brokers/): includes NCB Capital Markets and JMMB Securities. These are a practical shortlist, not an evidence-based ranking of fees or service.
- [JTraderPro](https://www.jamstockex.com/services/jtraderpro/) and [official trading portal](https://jtraderpro.jamstockex.com/) for online trading through a participating broker.
- [JSE API Services](https://www.jamstockex.com/services/api-services/): the official Market Data Feed is a licensed JSON feed; the page inspected lists US$4,000 per annum. Confirm current price/terms directly. Its public page does not provide the authenticated feed schema or order API documentation needed to implement an adapter.
- [Historical data](https://www.jamstockex.com/trading/historical-data/) and [data subscriptions](https://www.jamstockex.com/services/data-subscription/).

Before adding live JSE integration, obtain broker/feed documentation, licensing terms and approved test access. Do not scrape a broker login, forward credentials to arbitrary URLs, or treat a market-data key as order authorization. The app does not ask users to supply a key for an unimplemented JSE adapter.

## Reconcile a lost settlement

A persisted uncertainty marker is written before a buy, and the broker contract ID is saved when the buy is acknowledged. A lost response or process restart can leave the outcome unknown; new entries then remain blocked.

Stop the session, open **Journal**, and use **Recover an unresolved contract**. With the same broker account connected, Quantgent fetches that exact contract from Deriv and verifies ID, symbol, type, stake and purchase time. It records only an actually sold contract with finite profit, clears the marker and leaves the kill switch engaged until you clear it. Open contracts remain blocked. Already recorded IDs cannot be applied again. If the buy acknowledgment was lost, enter the exact contract ID from your broker statement. If no purchase can be verified, there is no automatic reset or fabricated outcome; administrator/broker investigation is still required.

The notebook is separate from recorded settlements and cannot change account P&L. State and notes are tenant-scoped. The current authentication and rate limits are for the existing single-process deployment; this release is not a completed multi-node brokerage platform.

## Specialist interface

The trading screen keeps candles, overlays, orders and risk controls in view. A collapsible Eden core offers Trade / Research / Journal shortcuts and reflects trading state. Chappa uses the same renderer in red and remains usable locally as well as on the VPS; see [CHAPPA_LOCAL_AND_CLOUD.md](CHAPPA_LOCAL_AND_CLOUD.md). Burmonte no longer presents trading/security cards in its WhatsApp console.

## Validation

```sh
npm run test:quant-workstation
npm run test:quant-research
PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium npm run test:quant-ui
npm test
```

Fixtures exercise the WebSocket message adapter, market data, chart mathematics, credentials, tenant isolation, quote/confirmation, replay rejection, restart risk history, live-access gates, and broker-verified reconciliation. Browser checks exercise actual chart-library rendering, signup, connections, persistent drawing, six-strategy comparison, JSE CSV import and a 390 px mobile layout. UI screenshots, when included, use explicitly simulated broker fixtures, not a funded account. The release still requires real Deriv demo verification and documented/licensed JSE integration before those external capabilities can be called production-ready.

[Desktop preview](previews/quantgent-workstation-desktop.png) · [Research preview](previews/quantgent-workstation-research.png) · [Mobile preview](previews/quantgent-workstation-mobile.png). All three screenshots use local simulated broker fixtures.
