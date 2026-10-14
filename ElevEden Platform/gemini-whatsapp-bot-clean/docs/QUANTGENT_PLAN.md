# Quantgent build plan

*Updated 14 Oct 2026 · trimmed to what is unique, Jamaican or earns money*

Quantgent is a hub, built like the main ElevEden dashboard, with **three products**:

```
Quantgent  (hub · Eden prompt on top · same look as the main dashboard)
├── Trader    trading bot: Deriv → TradingView signals → MT5 · JSE + Barita · strategy lab · honest stats
└── Steward   three sharp tools: buy-or-borrow decisions · portfolio & net worth · true delivered price
Pardna        separate phone app for savings circles (trust layer now, licensed partner later)
```

All three share one data engine, one risk engine and Eden. **Tools before AI:** anything a script can compute is computed for free; the AI explains and advises.

### What we cut, and why
| Cut | Reason |
|---|---|
| Bills calculator, subscriptions, budgets, spending categories | Every AI, bank and phone already does it |
| Business accounting | QuickBooks/Wave already exist; we'd build a worse copy |
| Legal paperwork module | Eden writes letters and receipts on request; no module needed |
| Warranty/renewal tracking | Phone reminders do it |
| General spending forecasts | Low value; prediction stays in trading and portfolio |
| Coupons | Few Jamaican coupons exist |
| Find a home | Not finance; needs property-site partnerships; possible separate product later |
| Crypto trading | Crowded market; parked until Deriv and JSE work |

### Money rule
We **never hold customers' money and never issue our own virtual money** — that needs a Bank of Jamaica licence, ID checks and anti-money-laundering reporting, and makes us liable for any loss or hack. Money moves through already-licensed banks, wallets and brokers. Jamaican banks don't offer open connections for apps yet, so Steward reads uploaded statements and broker exports.

### Scope rule
One sellable piece at a time, on the shared engine. Limits are data access, legal checks and real-user testing, not the coding.

---

## 1. Trader (trading bot)

**What we beat:** TME AI (tmeai.xyz) — Deriv-only, 7+ rule-based strategies on synthetic indices, ~JMD 10k for access, a "71% win rate" next to a daily loss, anonymous reviews.

### Connectors
| Order | Connector | Trades | How | Automation |
|---|---|---|---|---|
| 1 | **Deriv** | Synthetics, forex, commodities | Deriv API (WebSocket) + **OAuth login** | Full |
| 2 | **TradingView** | — (charts, signals) | Alert **webhooks** into our engine (`tradingview_webhook.js` exists) | Signals |
| 3 | **Jamaica Stock Exchange + Barita** | JSE equities, funds | End-of-day data vendor first (JSE real-time feed costs US$2k–4k/yr); Barita holdings imported from statements — **no public Barita trading API found** | Analysis + prepared order tickets; you place the order |
| 4 | **MetaTrader 5 brokers** | Forex, gold, indices | Bridge service such as MetaApi | Full |

**Deriv specifics:** register an app (Admin-scope token), OAuth redirect URL, request read + trade scopes only — **never payments/withdrawals**. Apps earn **up to 3% markup** per contract on real accounts. Users need a trading (CR) account, not a wallet account.

### Features
1. **Strategy library** — trend, mean-reversion, breakout; Deriv digit/accumulator strategies with honest explanations.
2. **Strategy lab** — backtest on real history (Deriv `ticks_history`, JSE daily prices), walk-forward, Monte-Carlo worst case → demo → live. Nothing goes live without backtest + demo.
3. **Live engine** — server-side, reconnects, never double-sends an order, audit log, one-tap **kill switch**.
4. **Risk engine** (on by default) — % per trade cap, daily loss limit, max open positions, cooling-off after losses, **no martingale** unless deliberately enabled.
5. **Honest stats** — net profit after payouts, expectancy, max drawdown, win rate *with* average win/loss; public read-only track record from real trade history.
6. **Eden explains** every trade and the day; flags when a strategy drifts from its backtest.
7. **WhatsApp alerts** — trade closed, limit reached, connection lost.
8. **Earning** — free demo; paid live plan; Deriv markup.

**Honest limits, said in the product:** Deriv synthetic indices come from a random number generator — automation controls risk and removes emotion; it doesn't create a lasting edge there. Selling a trading tool may need **FSC** approval — confirm before charging.

---

## 2. Steward (three tools)

| Tool | What it does | Why it's ours |
|---|---|---|
| **Buy or borrow?** | "Should I buy X / take this loan / pay cash?" → total cost, monthly impact, break-even, best/worst case, a clear answer with the maths | Uses **current Jamaican bank and credit-union offers** (refreshed on a schedule, dated) |
| **Portfolio & net worth** | One view of JSE shares (Barita statements), Deriv balance, savings, property and vehicles; allocation, gains, risk | Fed live by Trader; no other app combines JSE + Deriv |
| **True delivered price** | Cheapest place to buy an item **plus** shipping, courier, customs duty and GCT to Jamaica; "buy now or wait" price watch | Jamaica-specific landed cost; **affiliate commission** on purchases (official store/affiliate feeds, no scraping) |

Steward gives information and maths, not licensed financial advice; every answer shows its numbers and assumptions. Duty and GCT rates are settings confirmed with Jamaica Customs.

---

## 3. Pardna (savings-circle app)

### How pardna works
A group agrees a fixed **hand** (e.g. JMD 5,000) and schedule (e.g. every Friday). A trusted **banker** — a person, not a bank — collects every hand each round, and each round **one member draws the whole pot** (10 × 5,000 = 50,000). Draw order is agreed up front; it ends when everyone has drawn once. No interest: drawing early is like an interest-free loan, drawing late like forced savings.

**What goes wrong:** members stop paying after drawing, the banker loses track, disputes over who paid, bankers who disappear with the money.

### Phase 1 — trust app (no money held)
Installable phone app (home-screen icon; Google Play later). Members never need an ElevEden login. Money moves the usual way (transfer, wallet, cash); the app records it:

| Feature | What it does |
|---|---|
| Groups & schedule | Hand, frequency, number of hands, draw order (fixed, random draw, bid) |
| Payments ledger | Member marks "paid" + receipt photo; banker confirms "received ✓"; everyone sees the same record |
| Reminders | WhatsApp + in-app before each due date; late notices |
| Draw day | Who draws, pot total, payout confirmed |
| Reliability score | On-time history across all pardnas — trust new groups, screen new members |
| Banker tools | Many groups in one place, who's late, totals, printable statement |

Earns: free for members; monthly plan for bankers running several groups.

### Phase 2 — "Pardna with ElevEden" at scale (with a licensed partner)
ElevEden running pardnas itself means **holding money** (deposit-taking) and **covering early drawers who stop paying** (lending) — that needs a licence, capital and collections. So we partner with a **credit union or licensed microfinance company**: they hold the funds, carry the licence and cover defaults; we provide the app, the members and the reliability scores, for a revenue share.

---

## 4. Shared engine
- **Data store** — prices, trades, statements, holdings; sensitive data encrypted.
- **Quant worker (Python)** — backtests, statistics, forecasting, statement parsing; called by the Node app.
- **Risk engine** — limits for Trader; "can I afford it?" checks for Steward.
- **Reports** — daily trading report, portfolio statement (PDF/CSV).
- **Eden** — "how did my bots do?", "should I buy a car at JMD 3M?", "show my JSE portfolio" → tool first, AI to explain.

**Open-source blocks** (check licences; avoid AGPL inside the paid service): TradingView `lightweight-charts` (Apache-2.0) · `technicalindicators` / TA-Lib · `vectorbt` or `backtrader` · `statsforecast` · `pdfplumber` + Tesseract · Ghostfolio (portfolio reference).

---

## 5. Build order
| Phase | Deliverable | Done when |
|---|---|---|
| **1. Hub + Trader on Deriv demo** | Quantgent hub; Deriv OAuth; live ticks; 3 strategies; risk engine; kill switch | A strategy runs 24h on demo with limits enforced and every trade logged |
| **2. Strategy lab + honest stats** | Backtests, Monte Carlo, stats page, Eden explanations, WhatsApp alerts | Every strategy has a backtest report |
| **3. Trader live** | Real-account trading behind a confirmation gate, Deriv markup, paid plan | FSC question answered; first paying users |
| **4. Pardna phase 1** (can run in parallel) | Groups, ledger with receipts + banker confirmation, reminders, draw day, reliability score | One real pardna completes a full cycle with no disputes |
| **5. Steward** | Buy-or-borrow with Jamaican offers; portfolio & net worth; true delivered price | First affiliate commission; one user's full net worth in one view |
| **6. JSE + Barita, then MT5** | JSE end-of-day data, Barita statement import, MT5 bridge | JSE portfolio and Deriv trading in one view |
| **7. Pardna phase 2** | Partnership with a credit union / microfinance company | Signed partner; pilot group at scale |

## Questions for the CEO
- Does selling Trader need FSC approval in Jamaica?
- Pardna: confirm a record-keeping app (no money held) needs no licence; which credit unions or microfinance companies could partner for phase 2?
- JSE real-time data (US$2k–4k/yr) now, or end-of-day first?
- Will Barita share an API or regular data export for clients?

## Sources
- [TME AI](https://tmeai.xyz/index.html) — competitor site, read 14 Oct 2026
- [Deriv: markup commission](https://developers.deriv.com/docs/intro/markup/) · [Deriv: create an application](https://developers.deriv.com/docs/setting-up-a-deriv-application)
- [JSE: Market Data Feed (MDF)](https://jamstockex.com/?p=1150337)
- [Twelve Data: Jamaica Stock Exchange (end-of-day)](https://twelvedata.com/exchanges/XJAM) · [FinFeedAPI adds JSE](https://www.finfeedapi.com/blog/finfeedapi-adds-jamaica-stock-exchange)
- [JSE: Barita Investments (licensed JSE member broker)](https://www.jamstockex.com/jse-congratulates-barita-investments-limited-on-its-35th-anniversary/)
