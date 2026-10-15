# Quantgent build plan

*Final version · 14 Oct 2026 · only tools a chatbot can't replace; no partnerships; one FSC question*

```
Quantgent  (hub · Eden prompt on top · same look as the main dashboard)
├── Trader       trading bot: Deriv → TradingView signals → JSE + Barita → MT5
└── Smart Spend  two small affiliate earners: Send Money Home (incl. USD/JMD rates) · True Delivered Price
Pardna           separate phone app for savings circles (small, viral)
```

**How we make money without partnerships:** subscriptions, Deriv's app markup, and **free affiliate programs anyone can join online** (no deals, no contracts to negotiate). We never hold customers' money, never lend, never issue virtual money.

**Tools before AI:** anything a script can compute is computed for free; Eden only explains.

**The test every tool must pass — does it do something a normal chatbot can't?**
1. **Acts** (places trades, sends WhatsApp messages, runs 24/7)
2. **Holds live data** a chatbot doesn't have (live prices, quotes, your portfolio)
3. **Remembers your stuff** (your trades, your pardna records)
4. **Earns money while it works** (markup, affiliates, subscriptions)

If a tool only gives information, a chatbot already does it for free, so we don't build it. That cut bank/loan comparison, the loan application pack, bills and subscription calculators, budgets, accounting, legal templates, coupons and the home finder.

---

## 1. Trader (trading bot)

**What we beat:** TME AI (tmeai.xyz): Deriv-only, rule-based strategies on synthetic indices, ~JMD 10k for access, a "71% win rate" next to a daily loss, anonymous reviews.

### Connectors
| Order | Connector | How | Automation |
|---|---|---|---|
| 1 | **Deriv** (synthetics, forex, commodities) | Deriv API (WebSocket) + **OAuth login**; read + trade scopes only, never payments | Full |
| 2 | **TradingView** | Alert **webhooks** into our engine (`tradingview_webhook.js` exists) | Signals |
| 3 | **Jamaica Stock Exchange + Barita** | End-of-day data vendor first (JSE real-time feed is US$2k–4k/yr); Barita holdings from statements — no public Barita trading API found | Analysis + prepared order tickets; you place the order |
| 4 | **MetaTrader 5 brokers** | Bridge service such as MetaApi | Full |

### Features
1. **Strategy library** with honest plain-English explanations.
2. **Strategy lab:** backtest on real history → Monte-Carlo worst case → demo → live. Nothing goes live without backtest + demo.
3. **Live engine:** server-side, reconnects, never double-sends, audit log, **kill switch**.
4. **Risk engine** (on by default): % per trade cap, daily loss limit, cooling-off, **no martingale** unless deliberately enabled.
5. **Honest stats:** net profit after payouts, expectancy, drawdown; public read-only track record.
6. **Eden explains** every trade; **WhatsApp alerts** for closes, limits, disconnects.

### Money
| Source | How |
|---|---|
| Subscription | Free demo; paid plan for live trading |
| Deriv markup | Up to 3% per contract on real accounts traded through our app |
| Deriv affiliate | Commission when a new user opens a Deriv account through our link |
| TradingView affiliate | Commission when users upgrade through our link |

**Honest limits, said in the product:** Deriv synthetic indices come from a random number generator; automation controls risk, it doesn't create a lasting edge there.

---

## 2. Smart Spend (two small affiliate earners)

Not a flagship. Two cheap tools that earn affiliate money in the background, inside Eden and on WhatsApp.

| Tool | What it does that a chatbot can't | Money |
|---|---|---|
| **Send Money Home** | Live quotes for the exact amount: family abroad types "send US$200 to Kingston" and sees **how many JMD actually arrive** with each remittance service today, after fees and the exchange rate. Includes today's USD/JMD buy/sell rates and rate alerts. | Affiliate commission from remittance services with free programs (e.g. Wise, Remitly; confirm which serve Jamaica) |
| **True Delivered Price** | Live prices for an item **plus** shipping, courier, customs duty and GCT to Jamaica; price-drop alerts | Shopping affiliates (e.g. Amazon Associates, eBay Partner Network, AliExpress) |

**Honest note:** global remittance comparison sites already exist and some cover Jamaica, so Send Money Home isn't unique on its own; our edge is Jamaican marketing (TikTok, WhatsApp) and having it in Eden. Keep it cheap to build and run.

**Data:** collectors read live public quotes and rates on a schedule (official feeds where they exist, respecting each site's terms); every number shows its source and time.

---

## 3. Pardna (savings-circle app)

**How pardna works:** a group agrees a fixed **hand** (e.g. JMD 5,000) and schedule; a trusted **banker** (a person, not a bank) collects every hand each round; each round one member draws the whole pot; it ends when everyone has drawn once.

**The app is the trust record, never the money:** groups and draw order, a payments ledger (member marks paid + receipt photo, banker confirms ✓), WhatsApp reminders, draw day, a **reliability score** across pardnas, and banker tools. Money moves the usual way (transfer, wallet, cash).

**Money:** free for members (built to spread); small monthly plan for bankers running several groups. Its job is audience growth and TikTok reach more than revenue.

*"Pardna with ElevEden" at scale (us as banker) needs a licence because it means holding money and lending to early drawers — parked unless a licensed partner comes to us.*

---

## 4. The few legal items left (all simple)
1. **Affiliate disclosure:** one line on every link: "We may earn a commission."
2. **Not financial advice:** every comparison and trade explanation says it is information.
3. **Trader:** CEO asks the **FSC** whether selling a trading tool needs approval. The only real legal question.
4. **Affiliate programs:** confirm each one accepts members in Jamaica and how commissions are paid.
5. **Privacy:** uploaded statements and documents stay private and encrypted; never sold.

---

## 5. Shared engine
- **Data store** (prices, rates, trades, holdings; sensitive data encrypted) · **Python quant worker** (backtests, statistics, statement parsing) · **Risk engine** · **Reports** · **Eden** (tool first, AI to explain) · **Affiliate link manager** (tracks clicks and earnings per tool).
- **Open-source blocks** (avoid AGPL inside the paid service): TradingView `lightweight-charts` · `technicalindicators` / TA-Lib · `vectorbt` or `backtrader` · `pdfplumber` + Tesseract.

---

## 6. Build order
| Phase | Deliverable | Done when |
|---|---|---|
| **1. Hub + Trader on Deriv demo** | Hub; Deriv OAuth; live ticks; 3 strategies; risk engine; kill switch; Deriv affiliate link | A strategy runs 24h on demo with limits enforced and every trade logged |
| **2. Strategy lab + honest stats** | Backtests, Monte Carlo, stats page, Eden explanations, WhatsApp alerts | Every strategy has a backtest report |
| **3. Send Money Home** | Live remittance quotes with affiliate links; USD/JMD rates and alerts | First affiliate sign-up |
| **4. Trader live** | Real-account trading behind a confirmation gate, markup, paid plan | FSC question answered; first paying users |
| **5. True Delivered Price** | Price search + landed cost + shopping affiliates + price alerts | First shopping commission |
| **6. Pardna** (can run in parallel any time) | Groups, ledger + banker confirmation, reminders, draw day, reliability score | One real pardna completes a full cycle with no disputes |
| **7. JSE + Barita, then MT5** | JSE end-of-day data, Barita statement import, MT5 bridge | JSE portfolio and Deriv trading in one view |

## Questions for the CEO
- Does selling Trader need FSC approval in Jamaica?
- JSE real-time data (US$2k–4k/yr) later, or end-of-day only for now?

## Sources
- [TME AI](https://tmeai.xyz/index.html), competitor site, read 14 Oct 2026
- [Deriv: markup commission](https://developers.deriv.com/docs/intro/markup/) · [Deriv: create an application](https://developers.deriv.com/docs/setting-up-a-deriv-application)
- [JSE: Market Data Feed (MDF)](https://jamstockex.com/?p=1150337)
- [Twelve Data: Jamaica Stock Exchange (end-of-day)](https://twelvedata.com/exchanges/XJAM) · [FinFeedAPI adds JSE](https://www.finfeedapi.com/blog/finfeedapi-adds-jamaica-stock-exchange)
- [JSE: Barita Investments (licensed JSE member broker)](https://www.jamstockex.com/jse-congratulates-barita-investments-limited-on-its-35th-anniversary/)
