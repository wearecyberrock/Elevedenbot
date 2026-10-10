# Local testing: Eleveden 1.2.0

Pull `main`, open `dehGoverment AI/gemini-whatsapp-bot-clean`, run `npm ci`, then `npm start`. Keep your existing `.env`, `sessions` and ignored `data` folder. Stop the old process before starting this release. No new package is required beyond the existing lockfile.

Open the app in your browser and sign in:

- **Business owner:** username `burmonte`, password `123`, as requested for local testing. This account accesses the primary BURMONTE business and the prepared `burmonte-first-client` instance if present. The primary phone's existing session and API configuration continue to work.
- **Administrator:** your existing `DASHBOARD_USER` / `DASHBOARD_PASS` (or `ADMIN_USER` / `ADMIN_PASSWORD`). The existing fallback is `admin` / `admin`. The administrator manages all bots, creates phone instances and assigns accounts.

The initial business account is created only when `data/access/users.json` does not exist. Set `BURMONTE_USER` and `BURMONTE_PASSWORD` before the first start to override the local defaults; subsequent changes use **Manage access** or **Change my password**, not a restart. Passwords are salted and hashed with scrypt; the ignored access file contains hashes, never plaintext passwords. Preserve this file securely across restarts. Changing or disabling a business user revokes their active sessions. Login sessions expire after eight hours and restart signs users out. Change both test/default passwords before exposing the server; use HTTPS. `ADMIN_PASSWORD_OVERRIDE` no longer bypasses access control, and `cmd:adminpasswordoverride` cannot disable it.

## Roles and business isolation

The admin dashboard has links to **Manage access** and **Staff handoffs**. Create each additional business in **Business instances**, then assign its ID in Manage access. Owners can manage their assigned playbook, profiles, learning and phone controls. Only the administrator changes API bindings, phone numbers and owner-command phone numbers, preventing a business user from choosing another customer's credentials. Staff can review assigned-business conversations, claim handoffs, reply and resolve; they cannot change playbooks, run paid simulations, edit profiles, download backups or delete records.

Business logins land on **Business desk**, not the global bot dashboard. Customer search is filtered on the server. Other-business APIs, global settings, Chappa tools, Quantgent and global Socket.IO events are rejected. Existing direct API scripts may continue using administrator HTTP Basic Auth. Browser logins use HttpOnly, SameSite cookies; write requests require the app's request header and same-origin checks. Unauthenticated QR and phone-pair routes are no longer public. Pairing CLI already accepts dashboard credentials.

## Staff handoffs

The desk shows each customer’s conversation, flag reason, assigned staff member, waiting time and response state. Staff can claim a conversation; owners can assign another enabled member of their business. Red waiting times indicate more than eight minutes without a confirmed staff reply. A handoff does not silently expire and resume AI.

**Send WhatsApp reply** sends only through that business's connected phone. Only a successful send marks the staff response confirmed. A failed or uncertain delivery keeps the handoff paused; check WhatsApp before resending. Resolving archives the handoff and resumes future AI messages; it does not replay missed replies. Assignments and response/resolution records survive restarts. This is a local staff inbox, not push notifications or proof of customer reading a message.

Owners can download their business's **data backup** (chats, profiles, handoffs and playbook). It excludes browser sessions and API secrets; preserve ignored `data` and legacy `sessions` separately for a complete private operational backup. Customer deletion requires typing the chat ID and removes local conversation/profile/handoff records and per-instance delivery records. It records a deletion cutoff so earlier WhatsApp messages are not automatically imported again. It does not erase the customer's WhatsApp history, exported backups, older Git commits or legacy scoring/audit databases. Removing those separately may be necessary for a complete retention request. New messages can create a fresh profile. There is no automatic backup restore or scheduled backup in this release.

## Owner commands

Select allowed sender numbers under **WhatsApp admin numbers** in the Business desk. For an unconfigured primary phone, `ADMIN_PHONE` or comma-separated `ADMIN_PHONES` supplies the initial list. Existing instances initially use their legacy owner number. Business-dashboard commands use the authenticated owner role.

- `cmd: help`: lists available commands.
- `cmd: status`: phone state and staff attention count; no paid API call.
- `cmd: learn Our shop closes at 5 PM.`: saves this explicit owner instruction directly to that business's playbook without paid translation. Original case is preserved; repeated identical rules are not duplicated. Instructions containing credentials are rejected. Wait for any pending instance replies/simulation before changing its rules.
- `cmd: test` / `cmd: newtest`: on the primary WhatsApp owner chat, clears only that owner's test conversation so they can start again. This does **not** run an audited simulation.
- `cmd: selfcheck`: primary diagnostic using AI; needs a funded provider. API errors remain failures.
- `cmd: provider openai|gemini|auto|bermonte` and `cmd: guardrails on|off`: existing primary-owner controls, accepting spaces after the colon.

`cmdlearn:` and uppercase/spaced variants of the supported commands are normalized. Customer attempts cannot change rules. A direct instruction from the authenticated owner is deliberately saved immediately; model-generated simulation lessons still require review and approval. Per-instance WhatsApp supports help/status/learn; other changes use its authenticated controls rather than global commands.

This release adds access boundaries inside the app. All businesses still share one Node server and its administrator; separate hosts/containers are needed if customers require stronger operating-system isolation. A real multi-phone, paid-model and end-to-end WhatsApp pilot remains necessary.

### Select WhatsApp command administrators

Sign in as a dashboard administrator, open **Business desk**, select the business, and save **WhatsApp admin numbers** (one sender number per line, including country code). Changes apply immediately, including while connected. An empty list denies all WhatsApp CMD commands. Dashboard owners and staff cannot change this list. The list is scoped to the selected business and persists across restarts.

For the primary phone, the saved list replaces `ADMIN_PHONE` / `ADMIN_PHONES`; those environment variables seed the list only before the first save. Existing instances migrate their owner number into the list. The instance editor also exposes the list when the phone is stopped. WhatsApp LID senders are checked using the phone number resolved by WhatsApp, never by treating the LID as a phone number.

Earlier conversation context is imported automatically on the customer's first new message after enabling the AI (up to 40 messages available through WhatsApp). The bot saves explicit customer details and is instructed to continue the conversation without restarting introductions. This does not send replies to old messages, nor guarantee that WhatsApp exposes the entire chat archive. If history cannot be read, the AI is instructed to ask only for the context it needs.
