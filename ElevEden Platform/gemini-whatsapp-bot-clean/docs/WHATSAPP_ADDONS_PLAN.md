# WhatsApp add-ons plan

*14 Oct 2026 · for the developer improving the WhatsApp bot*

Three add-ons a business turns on inside its WhatsApp bot (WhatsApp Studio). They build on what exists: per-bot playbooks, the customer ledger, staff handoff, reminders and the official WhatsApp API connection. Sell them as packages on top of the bot (e.g. Starter = bot · Pro = bot + one add-on · Business = all add-ons).

| Add-on | For | What it does | Builds on |
|---|---|---|---|
| **Booking** | Salons, barbers, nail techs, clinics, mechanics | Customer books on WhatsApp → bot offers free slots from the business calendar → confirms → reminders the day before and an hour before → handles reschedule/cancel → owner sees the day's bookings | Playbook (services, durations, hours), customer ledger, reminder scheduler, staff handoff for special requests |
| **Orders** | Cookshops, restaurants, bakeries, small shops | Menu/catalogue on WhatsApp → bot takes the order, confirms items and total, asks pickup or delivery and address → sends the order to the kitchen/owner (WhatsApp or dashboard) → status updates to the customer → daily sales summary to the owner | Playbook (menu, prices), customer ledger, staff handoff, owner WhatsApp number |
| **Win-back campaigns** | Any business with past customers | Finds customers who haven't bought in N days → sends an approved offer ("We miss you, 10% off this week") → tracks who replied and who came back | Customer ledger, official WhatsApp API **template messages** (marketing messages outside the 24-hour window must use approved templates and respect opt-outs) |

**Rules:** payments stay outside the bot (cash, transfer, the business's own payment link); the bot never holds money. Every campaign message includes a way to opt out, and opted-out customers are never messaged again. Prices and menus come only from the business's playbook, never invented.

**Done when:** a real salon fills a week of bookings through the bot with reminders sent; a real cookshop takes a full day of orders with no missed order; a win-back campaign brings back at least one customer it can count.
