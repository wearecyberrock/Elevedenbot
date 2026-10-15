# Quantgent build plan

*Final version · 14 Oct 2026 · only tools a chatbot can't replace; no partnerships; one FSC question*

```
Quantgent  (hub · Eden prompt on top · same look as the main dashboard)
└── Trader   trading bot: Deriv → TradingView signals → JSE + Barita → MT5
```

**How we make money without partnerships:** subscriptions, Deriv's app markup, and the free Deriv and TradingView affiliate programs (no deals, no contracts to negotiate). We never hold customers' money, never lend, never issue virtual money.

**Tools before AI:** anything a script can compute is computed for free; Eden only explains.

**The test every tool must pass — does it do something a normal chatbot can't?**
1. **Acts** (places trades, sends WhatsApp messages, runs 24/7)
2. **Holds live data** a chatbot doesn't have (live prices, quotes, your portfolio)
3. **Remembers your stuff** (your trades, your portfolio)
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

### Add-on tools (chosen 14 Oct 2026)
| Tool | What it does | Why a chatbot can't | Money | Trades for others? |
|---|---|---|---|---|
| **Signal copier** | Reads signals from Telegram groups or TradingView alerts and places the trade on Deriv/MT5 instantly, with the user's risk limits applied (skips signals that break them) | Executes 24/7 in seconds | Subscription | **Yes — depends on the FSC answer** |
| **Market scanner + WhatsApp alerts** | Watches Deriv markets, forex and the JSE nonstop for the user's setups; WhatsApp message the moment one appears | Live data, never sleeps, messages first | Free plan with a few alerts; paid for more | No — safe to sell first |
| **JSE investor desk** | JSE **IPO alerts**, dividend calendar and payout alerts, Barita portfolio with projected dividend income | Holds live JSE data and the user's holdings; alerts on time | Subscription | No — safe to sell first |

### Money
| Source | How |
|---|---|
| Subscription | Free demo; paid plan for live trading |
| Deriv markup | Up to 3% per contract on real accounts traded through our app |
| Deriv affiliate | Commission when a new user opens a Deriv account through our link |
| TradingView affiliate | Commission when users upgrade through our link |

**Honest limits, said in the product:** Deriv synthetic indices come from a random number generator; automation controls risk, it doesn't create a lasting edge there.

---

## Dropped ideas
Smart Spend (True Delivered Price), Send Money Home, Pardna, bank/loan comparison, bills and subscription calculators, budgets, accounting, legal templates, coupons, home finder and crypto trading were all cut: a normal AI already answers them, they're too easy to copy, or the problem isn't big enough. Quantgent focuses on one product that acts, holds live data and earns while it works: **Trader**.

---

## 2. The few legal items left (all simple)
1. **Affiliate disclosure:** one line on every link: "We may earn a commission."
2. **Not financial advice:** every comparison and trade explanation says it is information.
3. **Trader:** CEO asks the **FSC** whether selling a trading tool needs approval. The only real legal question.
4. **Affiliate programs:** confirm each one accepts members in Jamaica and how commissions are paid.
5. **Privacy:** uploaded statements and documents stay private and encrypted; never sold.

---

## 3. Shared engine
- **Data store** (prices, rates, trades, holdings; sensitive data encrypted) · **Python quant worker** (backtests, statistics, statement parsing) · **Risk engine** · **Reports** · **Eden** (tool first, AI to explain) · **Affiliate link manager** (tracks clicks and earnings per tool).
- **Open-source blocks** (avoid AGPL inside the paid service): TradingView `lightweight-charts` · `technicalindicators` / TA-Lib · `vectorbt` or `backtrader` · `pdfplumber` + Tesseract.

---

## 4. Build order
| Phase | Deliverable | Done when |
|---|---|---|
| **1. Hub + Trader on Deriv demo** | Hub; Deriv OAuth; live ticks; 3 strategies; risk engine; kill switch; Deriv affiliate link | A strategy runs 24h on demo with limits enforced and every trade logged |
| **2. Strategy lab + honest stats** | Backtests, Monte Carlo, stats page, Eden explanations, WhatsApp alerts | Every strategy has a backtest report |
| **3. Trader live** | Real-account trading behind a confirmation gate, markup, paid plan | FSC question answered; first paying users |
| **4. Scanner + WhatsApp alerts** | Setup scanner on Deriv/forex, alert rules, WhatsApp delivery, free/paid tiers | First paid alert subscriber |
| **5. JSE investor desk** | JSE end-of-day data, IPO alerts, dividend calendar, Barita statement import | IPO alert sent before an IPO opens; portfolio with dividend projection |
| **6. Signal copier** | Telegram/TradingView signal reader → Deriv/MT5 execution with risk limits | FSC answer; copier runs 1 week on demo with no missed or duplicate trades |
| **7. MT5 bridge** | MetaTrader 5 connector for forex brokers | One account trading on Deriv and MT5 |

## Questions for the CEO
- Does selling Trader need FSC approval in Jamaica?
- JSE real-time data (US$2k–4k/yr) later, or end-of-day only for now?

## Sources
- [TME AI](https://tmeai.xyz/index.html), competitor site, read 14 Oct 2026
- [Deriv: markup commission](https://developers.deriv.com/docs/intro/markup/) · [Deriv: create an application](https://developers.deriv.com/docs/setting-up-a-deriv-application)
- [JSE: Market Data Feed (MDF)](https://jamstockex.com/?p=1150337)
- [Twelve Data: Jamaica Stock Exchange (end-of-day)](https://twelvedata.com/exchanges/XJAM) · [FinFeedAPI adds JSE](https://www.finfeedapi.com/blog/finfeedapi-adds-jamaica-stock-exchange)
- [JSE: Barita Investments (licensed JSE member broker)](https://www.jamstockex.com/jse-congratulates-barita-investments-limited-on-its-35th-anniversary/)
