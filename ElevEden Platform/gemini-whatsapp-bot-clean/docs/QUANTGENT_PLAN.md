# Quantgent build plan

*Final version · 14 Oct 2026 · every tool earns money or brings users, with no partnerships and no licences beyond one FSC question*

```
Quantgent  (hub · Eden prompt on top · same look as the main dashboard)
├── Trader       trading bot: Deriv → TradingView signals → JSE + Barita → MT5
└── Smart Spend  Send Money Home · True Delivered Price · Best USD/JMD Rate · Bank & Loan Compare
Pardna           separate phone app for savings circles (small, viral)
```

**How we make money without partnerships:** subscriptions, Deriv's app markup, and **free affiliate programs anyone can join online** (no deals, no contracts to negotiate). We never hold customers' money, never lend, never issue virtual money.

**Tools before AI:** anything a script can compute is computed for free; Eden only explains.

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

## 2. Smart Spend (money tools that pay for themselves)

| Tool | What it does | Money |
|---|---|---|
| **Send Money Home** *(new — nobody in Jamaica does this)* | Family abroad types "send US$200 to Kingston" → compares remittance services and shows **how many JMD actually arrive** after fees and exchange rate | Affiliate commission from remittance services with free programs (e.g. Wise, Remitly) |
| **True Delivered Price** | Cheapest place to buy an item **plus** shipping, courier, customs duty and GCT to Jamaica; price-drop alerts | Shopping affiliates (e.g. Amazon Associates, eBay Partner Network, AliExpress) |
| **Best USD/JMD Rate** *(new)* | Today's buy/sell rates at cambios and banks, best place to change money, rate alerts | Free hook that brings daily users to the paid tools |
| **Bank & Loan Compare** | Knowledge base of Jamaican banks and credit unions: products, rates, fees, requirements, document checklists. "NCB car loan vs JN vs credit union for JMD 3M" → monthly payment, total interest, true cost, recommendation, with source and date | Free traffic magnet + paid **Loan Application Pack**: your document checklist, budget sheet and cover letter prepared for the bank you chose |

**How the data stays honest:** collector tools read **public** rate sheets, fee pages and published rates on a schedule (respecting each site's terms; official feeds where they exist); every answer shows its source and the date checked; if a rate isn't published, the tool says so instead of guessing.

**Later, only if it's easy:** sponsored listings from banks or cambios that come to us, always labelled "sponsored". Not needed to earn.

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
| **3. Send Money Home + Best USD/JMD Rate** | Remittance comparison with affiliate links; daily cambio/bank rates | First affiliate sign-up |
| **4. Trader live** | Real-account trading behind a confirmation gate, markup, paid plan | FSC question answered; first paying users |
| **5. True Delivered Price** | Price search + landed cost + shopping affiliates + price alerts | First shopping commission |
| **6. Bank & Loan Compare** | Top 5 banks first, comparisons with sources, paid Loan Application Pack | First paid pack sold |
| **7. Pardna** (can run in parallel any time) | Groups, ledger + banker confirmation, reminders, draw day, reliability score | One real pardna completes a full cycle with no disputes |
| **8. JSE + Barita, then MT5** | JSE end-of-day data, Barita statement import, MT5 bridge | JSE portfolio and Deriv trading in one view |

## Questions for the CEO
- Does selling Trader need FSC approval in Jamaica?
- JSE real-time data (US$2k–4k/yr) later, or end-of-day only for now?

## Sources
- [TME AI](https://tmeai.xyz/index.html), competitor site, read 14 Oct 2026
- [Deriv: markup commission](https://developers.deriv.com/docs/intro/markup/) · [Deriv: create an application](https://developers.deriv.com/docs/setting-up-a-deriv-application)
- [JSE: Market Data Feed (MDF)](https://jamstockex.com/?p=1150337)
- [Twelve Data: Jamaica Stock Exchange (end-of-day)](https://twelvedata.com/exchanges/XJAM) · [FinFeedAPI adds JSE](https://www.finfeedapi.com/blog/finfeedapi-adds-jamaica-stock-exchange)
- [JSE: Barita Investments (licensed JSE member broker)](https://www.jamstockex.com/jse-congratulates-barita-investments-limited-on-its-35th-anniversary/)
