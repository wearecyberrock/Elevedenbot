# Quantgent on Deriv: a working trading bot and partner income

Written 2026-11-03 at Shakir's request ("the most profitable next step"). Status: **plan, not started.**
Shakir is a Deriv partner; he plans to trade with a bot and to earn from affiliate marketing (his WhatsApp
agent already does the marketing). The trading tool is what needs the work. Deriv's own assistant sent the
API notes this plan follows (developers.deriv.com/llms/*).

## Facts checked 2026-11-03
- Code: `ElevEden Platform/gemini-whatsapp-bot-clean/modules/quantgent/` (Node, about 5,100 lines): Deriv client,
  trader and quant engines, 5 strategies, risk engine with adaptive risk and diagnostics, backtest, Monte Carlo
  and sequence stress, chart analysis, reconciliation, workstation UI. Docs: `docs/QUANTGENT_*.md`.
- Tests: `test_quant_engine.js`, `test_quantgent_trader.js`, `test_quantgent_research.js` all pass.
- **Not running:** Quantgent lives inside the old Eden app, and `eleveden.service` has been stopped and disabled
  since 2026-10-26 (BURMONTE moved to Wha Gwan).
- **Deriv API changed:** `derivClient.js` uses the legacy API (`wss://ws.derivws.com/websockets/v3?app_id=` plus an
  `authorize` message with an OAuth token). The current API:
  - public data with no login at `wss://api.derivws.com/trading/v1/options/ws/public` (ticks, active symbols,
    proposals, trading times);
  - trading: `POST https://api.derivws.com/trading/v1/options/accounts/{accountId}/otp` with
    `Authorization: Bearer <PAT or OAuth token>` (+ `Deriv-App-ID` for a PAT) returns a one-time
    `wss://.../ws/demo` or `/ws/real` URL; connect to it, no auth message after connecting;
  - the symbol field is `underlying_symbol`; scopes: `trade` for trading, `application_read` for markup stats,
    `payment` for wallets (never needed here).
- Money levers already identified in `docs/QUANTGENT_PLAN.md`: Deriv app **markup** (up to 3% per contract on real
  accounts trading through the app), Deriv **affiliate** commission, and a paid plan later.
- Honest limit, kept in the product: Deriv synthetic indices come from a random number generator. A bot controls
  risk and discipline; it does not create a lasting edge on them.

## Secrets (Shakir does this; never in chat, git or the browser)
1. In Deriv: create a Personal Access Token with the `trade` scope (demo account first) and register or pick the
   Deriv app to get its **App ID**.
2. Put them on the server in a root-only file (path decided in Phase 1, e.g. `/etc/assimilis/quantgent.env`,
   mode 0600): `DERIV_PAT`, `DERIV_APP_ID`, `DERIV_ACCOUNT_ID`. Agents read them from there, never print them.

## Phases
### Phase 0: Give Quantgent a home in Assimilis (Size: M)
- Move `modules/quantgent` and its tests out of the old Eden app into the Assimilis repo (e.g.
  `organelle/quantgent/`), running as its own small service, with its page under `/assimilis/` behind the
  owner gate. Keep the Node code (tested) unless the language question says otherwise.
- Verified when: the existing Quantgent tests pass from the new home; the page opens for the owner only.
- Blocked by: none.

### Phase 1: New Deriv connector, demo account (Size: M)
- Replace only the connection layer in `derivClient.js`, keeping its interface so the engines do not change:
  public WebSocket for ticks, `active_symbols`, `contracts_for`, `proposal`; OTP flow with PAT + App ID for the
  demo trading socket; `buy`, `proposal_open_contract`, `balance`, `portfolio`; reconnection, a fresh OTP on every
  reconnect, and Deriv's error and retry rules (`errors.md`).
- Tests: the fake WebSocket and fake REST updated to the new message shapes (`underlying_symbol`, OTP URL).
- Verified when: on the demo account, a live tick stream runs, a proposal is priced, one small demo contract is
  bought, tracked to settlement and its profit/loss matches Deriv's statement.
- Blocked by: 0, and the PAT + App ID in the server file.

### Phase 2: Bot on demo for 24 hours (Size: M)
- One chosen strategy runs unattended on demo with the risk engine on (stake cap, daily loss limit, cooling-off,
  no martingale), the kill switch, an audit log of every request and fill, and reconciliation against Deriv.
- WhatsApp alerts through Assimilis (Shakir's self chat): each close, a limit hit, a disconnect, the daily summary.
- Verified when: 24 hours on demo with limits enforced, no duplicate or missed orders, every trade logged and
  reconciled; a written report of results.
- Blocked by: 1.

### Phase 3: Honest strategy report (Size: S)
- Every strategy gets its backtest on real history, Monte Carlo worst case and sequence stress (code exists),
  plus its demo results, in plain words: net profit after payouts, win rate next to drawdown, worst streak.
- Verified when: one report per strategy that Shakir can read in two minutes.
- Blocked by: 2.

### Phase 4: Real account, small and gated (Size: S)
- Only after Phase 2 and 3 evidence and Shakir's explicit go-ahead: switch to the real account with a real-scoped
  PAT, tiny stakes and a hard daily loss limit; every real trade needs the confirmation gate until Shakir turns on
  full auto.
- Verified when: a week of real trading within limits, reconciled daily against Deriv's statement.
- Blocked by: 3 and Shakir's approval.

### Phase 5: Partner income (Size: S)
- Set the markup on the registered Deriv app so contracts traded through Quantgent earn the partner commission;
  show markup statistics (`application_read` scope) and affiliate earnings in HES money.
- The WhatsApp marketing agent links the Deriv affiliate sign-up and the Quantgent page; claims stay honest
  (no promised win rates).
- Verified when: markup and affiliate income appear in HES with the figures matching Deriv's partner dashboard.
- Blocked by: 1 (markup applies once real accounts trade through the app).

### Later (from QUANTGENT_PLAN.md, not scheduled)
Market scanner with WhatsApp alerts, JSE investor desk, signal copier, MT5 bridge, selling Trader to other people.

## Decision log
| Decision | Chosen | Why |
|---|---|---|
| Rebuild scope | Replace the Deriv connector only; keep engines, strategies, risk and backtests | They are tested and API-independent; Deriv's guidance says adapt, not copy templates |
| Order | Demo first; real money only after 24h demo + reports + Shakir's go-ahead | Real money; reconciliation and limits must be proven first |
| Secrets | PAT + App ID in a root-only server file; never in chat, git or browser | Deriv's guidance and Shakir's standing rules |

## Questions to answer at pickup (one batch)
1. **Where it runs:** a trading bot must run 24/7. Keep it on the server for now (recommended), even with the
   desktop-first direction, or run it on your computer only while it is on?
2. **Language:** keep Quantgent in Node (recommended: tested, fastest) or port it to Python with the rest of
   Assimilis?
3. **Markets and contracts:** synthetic indices, forex or both; which contract types (Multipliers,
   Accumulators, Rise/Fall)?
4. **Starting limits:** demo stake, and for later real trading the stake per trade and daily loss limit.
5. **Strategy to start with:** which of the existing five (or your own rules)?
6. **Selling to others:** does trading or selling the bot for other people need FSC approval in Jamaica? (Open
   since October; only matters for the "Later" items.)

## Always / Never
- Always: demo before real; risk engine on; kill switch; every order logged and reconciled; honest numbers.
- Never: martingale unless Shakir deliberately enables it; payment scope; secrets in logs, chat or git; real-money
  trades without Shakir's go-ahead; promising win rates in marketing.

## Progress
| Phase | Status |
|---|---|
| 0 Home in Assimilis | not started |
| 1 New Deriv connector | not started (needs PAT + App ID) |
| 2 Demo 24h | not started |
| 3 Strategy report | not started |
| 4 Real, gated | not started |
| 5 Partner income | not started |
