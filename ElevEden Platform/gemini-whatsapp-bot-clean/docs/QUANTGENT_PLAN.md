# Quantgent build plan

*Written 14 Oct 2026 · for the next Quantgent sessions*

Quantgent becomes a hub, built like the main ElevEden dashboard, with two tools inside it:

1. **Quantgent Trader** — the trading bot (Deriv, TradingView, MetaTrader 5, crypto, Jamaica Stock Exchange).
2. **Steward** — the all-in-one money manager: finance, accounting, assets, legal paperwork, predictions, data analysis, smart buying and tracking, and "should I do X?" decisions.

Both share one data engine, one risk engine, one AI analyst (Eden) and one reports system. **Tools before AI**: anything a script can compute (prices, P&L, loan maths, landed cost) is computed by a tool for free; the AI only explains, compares and advises.

> **Name for the finance manager: Steward.** A steward looks after someone's money and household and advises them — exactly the job. Alternatives: **Treasury** (formal), **Compass** (decisions). ("Pardna" is now its own product — see section 3.)

```
Quantgent  (hub · Eden prompt on top · same look as the main dashboard)
├── Trader      trading bot · strategy lab · live engine · honest stats
├── Steward     money · accounting · assets · decisions · buying · legal · tracking
└── Shared      data engine · risk engine · AI analyst · reports · alerts (WhatsApp/Eden)

Pardna  (separate installable phone app for everyday members · Eden + WhatsApp behind it)
```

---

## 1. Quantgent Trader (the trading bot)

### What we beat
TME AI (tmeai.xyz) sells access for ~JMD 10k: Deriv login, 7+ rule-based strategies on synthetic indices, a dashboard, anonymous reviews, and a "71% win rate" that sits next to a loss for the day. One broker, one market, no analysis, no reports, no honest stats.

### Connectors (one engine, swappable brokers)

| Connector | Trades | How we connect | Automation | Order |
|---|---|---|---|---|
| **Deriv** | Synthetics, forex, crypto, commodities | Deriv API (WebSocket) + **OAuth login** | Full | **1st** |
| **TradingView** | — (signals, charts) | Alert **webhooks** → our engine (listener already exists: `tradingview_webhook.js`) | Signals only | 2nd |
| **MetaTrader 5 brokers** | Forex, gold, indices | Via a bridge service such as MetaApi | Full | 3rd |
| **Crypto exchanges** | Crypto | `ccxt` (one library, dozens of exchanges) | Full | 4th |
| **Jamaica Stock Exchange + Barita** | JSE equities, funds | JSE data feed or end-of-day vendor; **Barita has no public trading API we could find** | **Analysis + prepared order tickets; you place the order** | 5th |

**JSE details.** The JSE sells an official real-time Market Data API (listed at US$4,000/yr; Ticker Web Service US$2,000/yr). For a start, end-of-day data from a vendor (Twelve Data, FinFeedAPI) is much cheaper. Barita: import holdings from statements/CSV exports; ask Barita whether they offer an API or data export for clients. Main-market hours are 9:00–13:00 Jamaica time.

**Deriv details.** Register an app (needs an Admin-scope token), set the OAuth redirect URL, request only the scopes we need (read + trade, **never payments/withdrawals**). Apps can earn **up to 3% markup** per contract on real accounts — a revenue stream on top of subscriptions. Wallet-type accounts (CRW/VRW) can't trade via API; users need a trading (CR) account.

### Features
1. **Strategy library** — rule-based strategies (trend, mean-reversion, breakout, digit/accumulator for Deriv synthetics) with plain-English descriptions.
2. **Strategy lab** — backtest on real history (Deriv `ticks_history`, JSE daily prices), walk-forward test, Monte-Carlo "how bad could it get", then **demo**, then live. No strategy goes live without a backtest + demo period.
3. **Live engine** — runs on the server (not in the browser): reconnects, never double-sends an order, audit log of every decision, one-tap **kill switch**.
4. **Risk engine** (on by default) — max % of balance per trade, daily loss limit, max open positions, cooling-off after a losing streak, **no martingale** unless the user turns it on knowingly.
5. **Honest stats** — net profit after payouts, expectancy per trade, max drawdown, win rate *and* average win/loss; a public, read-only track record pulled from real trade history. Marketing rule: never show a win rate without profit next to it.
6. **AI analyst** — Eden explains each trade ("bought because…, exited because…"), summarises the day, and flags when a strategy stops behaving like its backtest.
7. **Alerts** — WhatsApp (through our bot platform) and Eden: trade closed, limit reached, connection lost.
8. **Plans** — free demo; paid tiers for live trading and more strategies; Deriv markup on real trades.

### Honest limits (say them in the product)
- Deriv synthetic indices come from a random number generator: automation controls risk and removes emotion; it does not create a lasting edge there.
- Selling a tool that trades or advises may need **FSC** (Financial Services Commission) approval in Jamaica — the CEO should confirm before charging.

---

## 2. Steward (the all-in-one money manager)

Answers "where is my money, what is it doing, and what should I do next?" for a person or a small business.

| Module | What it does | Built from |
|---|---|---|
| **Money** | All accounts in one view, cash flow, budget, spending categories | Import bank statements (CSV/PDF from NCB, Scotiabank, JN, Sagicor…); OCR for PDFs; auto-categorise |
| **Accounting** | Bookkeeping, invoices, expenses, profit & loss, balance sheet, GCT/income-tax helpers | Plain-text accounting engine (e.g. `hledger`/`beancount` ideas) + our UI; tax rates are settings you confirm |
| **Assets & investments** | Net worth: JSE shares (Barita statements), Deriv/crypto balances, property, vehicles, savings | Pulls from Trader connectors; manual entries; open-source reference: Ghostfolio |
| **Decisions** ("should I buy X?") | Total cost of ownership, cash vs loan, monthly impact, break-even, best/worst case, a clear recommendation with the numbers | Calculators (tools) + Eden explains; always shows the maths |
| **Bank & offers** | Compare loan rates, savings rates, fees, cards across Jamaican banks; "which offer is best for me?" | A tool that refreshes published rates on a schedule, with the date checked |
| **Smart buying** | Price tracking of items you want, **landed-cost calculator** (price + shipping + courier + customs duty + GCT), "buy now or wait" | Price-watch tool + duty/GCT tables you confirm with Jamaica Customs |
| **Bills & subscriptions** | Bills calculator (split bills, utilities estimate, "what's left after bills"), subscriptions spotted from statements, renewal alerts, "you spend $X a month" | Pure calculation tools; reminders through Eden and WhatsApp |
| **Tracking** | Warranties, renewals, deadlines, packages | Reminders through Eden and WhatsApp |
| **Legal paperwork** | Receipts, simple agreements, letters, document checklist (business registration, tax filings), plain-English explanations | Templates + Eden; **not legal advice** — flags when to see an attorney |
| **Predictions & data analysis** | Cash-flow forecast, spending trends, unusual-transaction alerts, price forecasts with confidence ranges | Open-source forecasting (`statsforecast`/Prophet), anomaly detection |

**Safety:** Steward gives information and maths, not licensed financial or legal advice; every recommendation shows its numbers and assumptions. Bank logins are never stored — statements are uploaded by the user.

---

## 3b. Finders (later, inside Steward)

| Finder | What it does | How we get the data | Earns |
|---|---|---|---|
| **Cheap items** | Compares prices for an item and shows the **true landed cost** in Jamaica (shipping + courier + duty + GCT) | Store affiliate programs / official product APIs, not scraping | Affiliate commission |
| **Coupons & deals** | Coupons for online stores; local deals posted directly by Jamaican businesses | Coupon/affiliate feeds; businesses submit their own deals | Affiliate + paid listings for businesses |
| **Find a home** | Rentals and homes by area, budget and commute; alerts for new listings | Partnerships or permission from property sites; agents and owners post listings | Paid featured listings |

Rule: no scraping of sites that forbid it — it breaks their terms and breaks whenever they change their pages. Use official feeds, partnerships or user-posted listings.

---

## 3. Pardna (savings-circle app)

### How pardna works
A group agrees a fixed **hand** (e.g. JMD 5,000) and a schedule (e.g. every Friday). A trusted **banker** collects every hand each round, and each round **one member draws the whole pot** (10 members × 5,000 = 50,000). The draw order is agreed up front; the pardna ends when everyone has drawn once. Everyone pays the same total and receives it once — no interest; drawing early works like an interest-free loan, drawing late like forced savings. Members can hold more than one hand; bankers sometimes get a small thank-you.

**What goes wrong today:** members stop paying after they've drawn, the banker loses track, disputes over who paid, or the banker disappears with the money. The app exists to fix exactly that.

### Product decision
- **Members get an installable phone app** (a web app with its own home-screen icon; Google Play later from the same code). Members are everyday people and never need an ElevEden login or dashboard.
- **Eden and WhatsApp work behind it:** the banker asks Eden "who hasn't paid this week?"; the WhatsApp bot sends reminders ("Your hand of $5,000 is due Friday"); Eden flags risky members.
- Listed in the catalog under **Downloads**; feeds into **Steward** (your pardna shows in savings and the cash-flow forecast).

### The app never holds the money
Holding other people's money can count as deposit-taking or money transmission, which needs Bank of Jamaica / FSC approval and makes us liable for losses. So money keeps moving the way it does today (bank transfer, mobile wallet, cash), and the app is the **trust layer**:

| Feature | What it does |
|---|---|
| Groups & schedule | Hand amount, frequency, number of hands, draw order (fixed, random draw on camera, or bid) |
| Payments ledger | Member marks "paid" + uploads receipt; banker confirms "received ✓"; both see the same record |
| Reminders | WhatsApp + in-app before each due date; late notices to member and banker |
| Draw day | Shows who draws, the pot total, and confirms payout received |
| Reliability score | On-time history across all pardnas, so members can trust new groups and bankers can screen people |
| Group history | A shared, tamper-evident log every member can see; printable statement |
| Banker tools | Several groups in one place, who's late, totals, export |

**How it earns:** free for members; a small monthly plan for bankers running several groups; premium reliability checks and statements. **Check with the FSC / Bank of Jamaica before charging** (same question as Trader).

---

### Money rule for all of Quantgent
We **never hold customers' money and never issue our own virtual money**. Holding money or issuing e-money needs a Bank of Jamaica licence, ID checks and anti-money-laundering reporting, and makes us liable for any loss or hack. Money keeps moving through banks, wallets and brokers that are already licensed; later, payments inside Pardna or Steward go through a **licensed wallet or payment partner** who holds the money and the licence. Jamaican banks don't offer open connections for apps yet, so Steward reads uploaded statements instead of logging into bank accounts.

### Scope: one sellable piece at a time
Everything here is buildable, but not all at once. Each piece ships on its own, on the shared engine, before the next starts. The limits are data access, legal checks and real-user testing — not the coding.

## 4. Shared engine

- **Data store** — prices, trades, statements, assets; per-user and encrypted where sensitive.
- **Quant worker (Python)** — backtests, statistics, forecasting and statement parsing run in a small Python service the Node app calls (Python has the best open-source tools for this).
- **Risk engine** — one place for limits, used by Trader and by Steward's "can I afford this?" checks.
- **Reports** — PDF/CSV: daily trading report, monthly P&L, net worth, tax summary.
- **Eden** — "how did my bots do today?", "can I afford a car at JMD 3M?", "show my JSE portfolio" → tool first, AI to explain.

### Open-source building blocks (check each licence; avoid AGPL code inside the paid service unless we open-source it)
`ccxt` (crypto) · TradingView `lightweight-charts` (charts, Apache-2.0) · `technicalindicators` / TA-Lib (indicators) · `vectorbt` or `backtrader` (backtests) · `statsforecast` / Prophet (forecasting) · `pdfplumber` + Tesseract (statement parsing) · `hledger`/`beancount` (accounting ideas) · Ghostfolio (portfolio tracker reference).

---

## 5. Build order

| Phase | Deliverable | Done when |
|---|---|---|
| **1. Hub + Trader on Deriv demo** | Quantgent hub page; Deriv OAuth login; live tick stream; 3 strategies; risk engine; kill switch | A strategy runs 24h on a demo account with limits enforced and every trade logged |
| **2. Strategy lab + honest stats** | Backtests on real history, Monte Carlo, stats page, AI trade explanations, WhatsApp alerts | Every strategy has a backtest report; stats show profit, expectancy, drawdown |
| **3. Go live (Deriv real)** | Real-account trading behind a confirmation gate, Deriv markup, paid plan | FSC question answered; first paying users on live |
| **4. Steward MVP** | Statement import, budget, **bills calculator, subscriptions**, net worth, Decisions calculator, landed-cost calculator | A user imports 3 months of statements and gets a correct budget + one "should I buy" answer |
| **5. More markets** | TradingView signals, MT5 bridge, crypto (`ccxt`), JSE end-of-day data + Barita portfolio import | One portfolio view across Deriv, JSE and crypto |
| **6. Steward full** | Accounting reports, bank-offer comparison, bill/deadline tracking, legal templates, forecasts | A small business closes a month's books in Steward |
| **7. Finders** | Cheap items + landed cost, then coupons/local deals, then homes — via affiliate programs and partnerships | First affiliate commission earned |
| **Pardna (can run in parallel)** | Installable app: groups, schedule, payments ledger with receipts + banker confirmation, WhatsApp reminders, draw day, reliability score | One real pardna runs a full cycle in the app with no payment disputes |

## Questions for the CEO
- Does selling Trader need FSC approval in Jamaica?
- Name: **Steward**, Treasury or Compass?
- Pardna: confirm with FSC / Bank of Jamaica that a record-keeping app (no money held) needs no licence; first pilot group?
- Budget for JSE real-time data (US$2k–4k/yr) now, or start with end-of-day?
- Will Barita share an API or regular data export for clients?

## Sources
- [TME AI](https://tmeai.xyz/index.html) — competitor site, read 14 Oct 2026
- [Deriv: markup commission](https://developers.deriv.com/docs/intro/markup/) · [Deriv: create an application](https://developers.deriv.com/docs/setting-up-a-deriv-application)
- [JSE: Market Data Feed (MDF)](https://jamstockex.com/?p=1150337)
- [Twelve Data: Jamaica Stock Exchange (end-of-day)](https://twelvedata.com/exchanges/XJAM) · [FinFeedAPI adds JSE](https://www.finfeedapi.com/blog/finfeedapi-adds-jamaica-stock-exchange)
- [JSE: Barita Investments 35th anniversary (licensed JSE member broker)](https://www.jamstockex.com/jse-congratulates-barita-investments-limited-on-its-35th-anniversary/)
