---
name: clawlink
description: "Assimilis ClawLink: the user's own apps (Slack, Notion, Stripe, HubSpot, QuickBooks, Calendar and 1,000+ more) through their ClawLink account. Use when clawlink_* tools are available, or when the user asks to use an app Assimilis has no other tool for."
version: 1.0.0
author: Assimilis
license: MIT
platforms: [linux]
metadata:
  hermes:
    tags: [ClawLink, Integrations, Slack, Notion, Stripe, HubSpot, CRM, Calendar, Assimilis]
---

# Assimilis ClawLink

ClawLink connects this workspace to the apps the user linked in their own ClawLink account. It works
through the `clawlink_*` tools. The user's app logins stay with ClawLink; never ask for app passwords
or API keys for an app ClawLink supports.

## Not connected

If no `clawlink_*` tools are available, ClawLink is not connected for this workspace. Tell the user:
"Open the Assimilis dashboard, go to Connect, and press Connect ClawLink." It needs their own
ClawLink account (claw-link.dev; a free 7-day trial, then a paid plan).

## Which tool first

- Gmail, Sheets, Docs, Slides, Drive and Calendar: prefer the Google Bridge skill when GOOGLE_BRIDGE_URL
  is set; it is free and runs in the user's own Google account. Use ClawLink for them only when the
  Bridge is not set up.
- Any other app (Slack, Notion, Stripe, HubSpot, QuickBooks, Trello, GitHub, Shopify, …): ClawLink first,
  before browser automation or hand-written API calls.
- Never decide an app is connected from memory: check with the live tools.

## Steps

1. `clawlink_list_integrations` (or `clawlink_search` when the app or action is unclear) to see what is
   available and connected. For a named app, `clawlink_get_connection` with its slug.
2. Not connected yet: `clawlink_connect_app` with the slug, give the user the link it returns, and after
   they say they finished, check again with `clawlink_get_connection`.
3. `clawlink_list_actions` for the app, then `clawlink_get_action` for the full schema before any
   unfamiliar action or any write. A summary without `input_schema` has not loaded the real parameters.
4. Read, list and search before writing when that removes doubt.
5. Writes, deletes, payments, sending messages, or anything marked `requires_confirmation`: say exactly
   what will change and wait for the user's yes. Then `clawlink_execute`, with `confirm: true` only after
   that yes.
6. A result marked `clawlink_result: "stored"` is large: read it in slices with `clawlink_get_execution`.
7. On failure, show the real error. If the same correct call keeps failing, `clawlink_report_issue` once,
   never with keys or tokens in it.
