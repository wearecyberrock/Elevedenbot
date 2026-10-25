# Wha Gwan: roles, clearance and UI spec (owner-approved direction, 2026-10-25)

This is the product direction Shakir gave, not an implementation report. Nothing here is built yet unless the checklist says so.

## 1. What Wha Gwan is
Wha Gwan Bot is the **single communication front for all of Hermes/Assimilis**. Every channel the Hermes gateway serves (WhatsApp, Gmail/email, Telegram, Discord, Slack, Signal, Matrix, Teams, webchat) is managed, monitored and answered from Wha Gwan. Today only WhatsApp Cloud and Gmail have real connectors; the other channels are metadata only until their connectors pass review. The UI must label them truthfully as "not connected".

## 2. Clearance levels (server-enforced; UI only reflects them)

| Level | Own bots | Terminal / system code changes | Client data |
|---|---|---|---|
| Creator / Prime | Unlimited | Yes, everything | May open any client's workspace. **The client is told afterwards** (notification + audit row). |
| Developer | Unlimited | Yes: may prompt Assimilis to change system code and use the terminal | Only with the client's grant or an open support request |
| Admin | Unlimited | **No.** A prompt asking for code or terminal changes is **rejected** | Only with the client's grant or an open support request |
| Client: business | Many bots, many phones and mailboxes, staff | No | Own business only |
| Client: personal | **2 bots, 2 phones** (see §4) | No | Own only |
| Staff | None | No | Only the bots they were granted (inbox and handoffs) |

Rules:
- The tier is checked **where Assimilis acts on the prompt**, against the canonical session identity. Prompt wording, display names and badges never grant clearance.
- Reasons to open client data: fixing something, making requested changes, or setting the client up. Every open is audited (who, when, why, what was viewed). Creator access triggers an after-the-fact notice to the client.
- Staff of a business client never see the system dashboard.

## 3. Screens
1. **Wha Gwan System** (Creator, Developer, Admin)
   - All client accounts with their type, connected phones and mailboxes, bots, playbook versions and health (connected, handoffs waiting, failed or uncertain sends).
   - Charts for messages per day, first-response time, handoffs and overdue, sends by outcome, and spend against allowance.
   - Can set up or change any client's bot. Client chats open only under the §2 rules.
   - Own bots for Creator, Developer and Admin are unlimited, managed the same way.
2. **Client workspace**
   - Native WhatsApp look, including the doodle canvas background, carried over from the original Wha Gwan UI (`ElevEden Platform/.../public/eden/wa-theme.*`).
   - Inbox: chat list plus thread, composer at the bottom, handoff bar at the top. Gmail threads appear in the same inbox with a channel badge.
   - Bots: Studio-style cards; settings and playbook behind each card.
   - Customers, Phones & mailboxes, Settings (setup wizard; shorter for personal clients).
   - The client sees and can change anything set up for them from the System view.
3. **Staff desk:** inbox and handoffs only.

LangBot is a structural reference only (separate pages for bots, platforms and pipelines). Do not copy its code; its licence is not cleared for this tree.

## 4. Suggested personal-tier limits (owner to confirm)
- 2 bots and 2 WhatsApp phones; 1 Gmail mailbox.
- No staff seats (or 1 helper seat).
- Lower inbound and outbound rate caps and a smaller media quota than business.
- Retention capped (for example 1 year), with export and deletion always available.
- A daily AI spend allowance required before inference starts.

## 5. Build order
1. Roles: separate developer and admin permissions; client `account_type` (business or personal) with per-type limits enforced in `HubStore` capacity.
2. Access grants: client grant or support request; Creator override with after-notice; audit trail; System view reads only through these.
3. Prompt-tier enforcement in the Assimilis runtime (coordinate with Hermes).
4. UI: client inbox (WhatsApp look) first, then the System dashboard and charts, then the staff desk. HTML/CSS/JS only, reusing the existing API contracts.
