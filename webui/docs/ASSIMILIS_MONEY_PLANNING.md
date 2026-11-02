# HES Money planning candidate

Adds a confirmed-entry monthly report with original-currency income, spending, recorded savings transfers, remaining cash flow, subscriptions category totals and category lines. Decimal arithmetic preserves cents. USD and JMD are never combined in this new report; the existing converted JMD overview and budgets remain separately labelled by their existing UI.

`POST /v1/hes/money-goals` accepts exactly title, target, saved, currency and due. Targets and saved amounts are bounded two-decimal values, due dates range from today to ten years, and there are at most 20 goals per onboarded account. Goals live inside that account's existing HES subject state; no shared financial store or schema migration. `DELETE /v1/hes/money-goals/<id>` resolves only that account's goal. GET money returns goals with a deterministic remaining/monthly plan: one contribution this calendar month and each month through the due month, rounded up to cents. Saved is self-reported, not inferred from bank balances. No interest, investment returns or changing purchase prices are assumed. Expired goals are explicitly overdue.

The UI checks current server identity before goal mutations and then reads the exact saved/deleted goal list before announcing success. Failed saves retain form fields. Adviser interaction is explicitly a draft handoff into the person's existing HES Log, preserving any existing draft. It does not itself submit a model request or schedule/send a report. The person reviews and sends the request through the existing own-agent route. The accounts service makes no model calls.

Added after the first slice (2026-11-02):
- Accountant findings (`money.insights`, no model): recurring charges (same merchant, similar amount, two or more months), unusual spends (3x the category median, with enough history) and category trends (30%+ on last month).
- Adviser: `POST /v1/hes/money/advice` builds a brief from this month's totals, findings, budgets and goals (no individual purchases) and sends it to the person's own agent, which answers with recommendations and cheaper options (using its web tools when it has them). The last five answers are kept in `money.advice`. The accounts service still makes no model calls.
- Weekly report: every Monday from 08:00 a one-line summary of last week goes out through all alert channels (once a week).
- Goals by text: the agent can create a goal with the `money_goal` op when the person says they want to save for or buy something.

Still not implemented: editable saved progress on an existing goal and bank reconciliation.

Tests cover decimal currency separation, no-income rate, goal arithmetic, validation, persistence after later HES activity, actor isolation including HTTP routes, readback, save error drafts, and blocking stale-account submission. UI and native backend fixtures are separate from physical account delivery or real financial-adviser inference.
