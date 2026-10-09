# Eleveden product validation

These changes are in the working checkout. They have not been pushed, deployed, or validated with multiple real phones. Offline simulations establish software behavior, not AI answer quality or superiority to iZap.

## Business instances

Open **Business instances** in the main dashboard. Create a unique ID, business name, verified playbook, phone number, provider preference, model names, daily estimate limit, and credential bindings. For example, `openai:CLIENT_A_OPENAI_KEY`. Save actual keys in environment settings, never in a playbook or Git. Missing bindings are shown explicitly. No default/global key is automatically assigned to a business.

Press **Start / reconnect saved phone**. Wait for the pairing state, then choose **Refresh QR** or **Get phone pairing code**. Both authenticate that instance's own browser session. WhatsApp must reach `connected` before messaging works. Saved sessions remain under `data/instances/<id>/session`; restarting the server requires pressing Start again. Preserve and back up this ignored data directory securely, including histories and configuration. Do not copy one phone's session into a different business.

Three phone instances may run simultaneously by default. Each launches a browser; this is a resource limit, not a claim of unlimited hosting capacity. For deployments using only Business instances, start with `SKIP_PRIMARY_WHATSAPP=true` to avoid also launching the legacy primary phone. Existing primary-phone profiles remain separate and are not automatically migrated.

The primary phone and new instances each use bounded queues: up to four concurrent conversations, 200 waiting tasks, and a two-minute waiting deadline. Messages for the same customer execute in order; different customers proceed concurrently. Each gateway has its own four-call limit, so running the primary alongside instances can produce eight total calls. Excess traffic is rejected and flagged for review. Uncertain deliveries and interrupted tasks are not blindly replayed. Retained deduplication records are bounded to 5,000 per instance; this is not a permanent archive.

**History & conversations needing attention** shows messages, delivery records and paused conversations. Human requests, payment problems, media and provider failures require staff review. Resume affects new messages only. It does not resend failed messages. Staff must independently verify receipts and actual WhatsApp delivery. Text replies are supported; automated voice/image extraction for new instances is not implemented.

## Credits, rotation and manager

Businesses rotate only their assigned keys, preferring their selected provider. Failed credentials enter a cooldown: exhausted credits or authentication failure one hour, rate limit one minute, other failures 15 seconds. The legacy primary phone also tries configured backups and cools down failed providers. Provider health reflects actual request outcomes; `unknown` means no request has checked it yet. Health cooldowns are in memory and reset when the process restarts.

Costs are estimates from `usage_prices.json`, including a fallback rate for unknown models. Local daily limits stop new calls once accumulated estimates reach the threshold. Concurrent calls can cross that threshold; this is not a strict provider spending limit. Set real billing limits at the provider. Manually entered dashboard balances are not verified account credit. Estimated instance usage is available in each instance's health panel; provider SDK hooks may also contribute to the dashboard aggregate.

The manager classifier and fallback tests pass. `/api/manager/status` reports the actual primary and business queues and primary provider failures; `/api/manager/classify` previews classification. New instances use their own playbook/provider pool. Customer messages do not automatically execute Chappa shell commands or real trades. The dashboard gateway pause now controls both actual reply queues, rather than an unused engine alone.

## Simulations and learning

Global learning remains available for the primary bot. Each business also has its own **Test and review this business** panel, simulation transcript file and proposed lessons. These tests use that business's API bindings and daily estimate budget and send no WhatsApp messages. The built-in personas focus on sales/service and may not fit every business.

Audits must complete with valid structured results; provider outages or invalid audits are reported `UNVERIFIED`, without a score or active lesson. Generated rules remain proposals. Stop the phone and finish pending work before approving a specific lesson. Approval updates only that business's playbook; repeat approval does not duplicate the rule. Simulated audit scores are not evidence of real-world customer improvement. Review financial claims, prices and privacy before approving any generated lesson.

## Chappa

The requested red/black theme is implemented. Interactive PTY, structured catalog commands and saved command chains work natively on Linux; Windows retains its WSL adapter. Command history, audit records, presets and chains persist even when the optional SQLite driver is unavailable, using JSON under `data/`. The 19 loaded tool definitions are a catalog, not proof every external binary is installed. Missing binaries must be installed separately for their relevant use; optional God's Eye tooling still needs its own installation.

HTTP routes, Socket.IO polling and WebSocket upgrades share dashboard authentication. Configure a strong `DASHBOARD_USER`/`DASHBOARD_PASS`, use HTTPS and keep `ADMIN_PASSWORD_OVERRIDE=false` before exposing the app. Existing defaults are `admin/admin`. WhatsApp administrative commands now require a matching configured `ADMIN_PHONE`; an ordinary customer cannot wipe global memory or turn off authentication/guardrails. The terminal is an administrator tool, not an isolated shell for each business.

## Quantgent

Synthetic fallback prices, fabricated bullish scans, fixed confidence percentages and the hardcoded chart helper result were removed. Failed, unsupported or stale feeds report unavailable and do not generate fake observations or trigger paid confluence analysis. Binance candle-window highs/lows are labelled by window, not falsely described as 24-hour prices. Forex/Deriv feeds are not connected.

The paper desk supports USDT spot pairs with asset quantities, mandatory valid stops, maximum 2% risk, one position, daily loss halts and drawdown halts. Positions, account state and pauses survive restarts. Price gaps past a stop can incur more than planned risk. The paper desk checks observed prices only when Refresh is pressed; it is not continuous execution, includes no broker connectivity, and excludes fees/slippage. USDT is treated as a USD-equivalent unit for these calculations. No real orders are sent.

TradingView alerts require configured `TV_SECRET` plus the dashboard's HTTP authentication. Ordinary TradingView webhooks cannot send HTTP Basic Auth directly; use an authenticated adapter or a separate reviewed webhook ingress for production integration. A missing/wrong secret is rejected and the secret is excluded from alert records.

## Validation evidence and rollout blockers

- All 11 `npm test` suites passed in a disposable app copy with production provider credentials removed.
- 20 simulated customers / 40 messages passed on the isolated-instance pipeline; the actual primary queue/send pipeline also passed with an injected provider. Four-call limits, same-chat order, duplicates, budgets, queue overflow/deadline, handoff, persistence and provider cooldown/fallback were checked.
- Separate-business simulation proposals and explicit approval were checked for isolation and idempotence.
- Market-feed outage/staleness, paper risk/persistence/day rollover, and persistent Chappa history/native command execution were checked.
- Chromium browser checks exercised business creation/reload, mobile layout, simulation failure/review rendering, paper orders/pause/resume, Chappa theme and the dashboard tab. Authentication was checked on HTTP and Socket.IO. No browser JavaScript errors occurred.
- The original `sanitizeOutput` formatter remains unchanged.

Remaining live requirements: a funded API credential; reconciling missing/conflicting prices, bank placeholders and verified testimonials in the primary knowledge; authenticating multiple real phones and performing final sent-output reviews; HTTPS and non-default dashboard credentials for deployment. The previously supplied OpenAI project returned `credit_balance_exhausted`. Binance returned HTTP 451 from this cloud location during the public-feed check, so this deployment needs a reachable licensed feed or suitable supported hosting location for live market observations. No competitor benchmark or real conversion uplift has been measured.
