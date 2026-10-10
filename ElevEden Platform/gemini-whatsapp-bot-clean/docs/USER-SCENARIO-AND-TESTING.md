# How Eden works: Burmonte and Island Kitchen

This story explains the local 2.1.0 release through a second business joining Eden. The names and customer dialogue are illustrative, not evidence of real messages sent. Dashboard access currently happens on the local test computer. Internet access from other devices and cloud hosting remain deferred.

## The administrator creates a second business

Burmonte is running successfully, and Island Kitchen, a food company, wants its own WhatsApp assistant.

The administrator opens `/catalog`, selects Burmonte, and chooses Duplicate. They name the copy **Island Kitchen** and give it the ID `island-kitchen`.

The copy keeps the reusable playbook structure, tool assignments, workflow limits and voice settings. It starts stopped, with empty credentials, customer conversations, staff assignments and phone sessions. Burmonte's customers and phone connection remain separate.

Duplication creates the foundation; it does not automatically turn Burmonte's instructions into restaurant instructions. The administrator replaces the copied playbook with Island Kitchen's approved information in `/instances`:

> You are Mango, Island Kitchen's friendly WhatsApp assistant. Speak warmly and clearly. Use the approved menu and prices. Never invent availability, confirm payment without evidence, or promise delivery times that staff have not approved. Offer a staff handoff when necessary.

The administrator supplies approved menu items, prices, opening hours, contact details and escalation rules. Personality comes from these instructions; accurate business answers depend on the supplied information.

Next, the administrator configures Island Kitchen's own provider environment bindings, sets a small test budget, and pairs its intended WhatsApp account. Missing resources show **Needs setup**. An entry without an implementation shows **Not implemented**.

Island Kitchen appears automatically on the hub. Its generated views are:

- Owner: `/bots/business%3Aisland-kitchen/owner`
- Staff: `/bots/business%3Aisland-kitchen/staff`
- Customer desk: `/business?business=island-kitchen`

## The owner prepares the team

The administrator creates an owner account assigned to `island-kitchen` through `/access`.

The owner signs in and sees the full registry, including Burmonte, Chappa and Quantgent. Discovery does not grant access: the server checks their permissions when they open a dashboard or execute a tool.

In Island Kitchen's Owner Dashboard, the owner manages operational allowances, enables or disables new tasks, starts or stops the phone, reviews recent tasks, and adds staff.

The owner adds Alicia and Devon. Each receives access to Island Kitchen's operations; neither automatically receives access to Burmonte. Removing a staff member revokes their sessions. Removing their last assignment disables their account; the owner can restore that retained membership.

The owner reviews customer information and can export their business data. Changes to playbooks, personality, provider bindings, evolution approvals or code require the administrator. The owner supplies an approved new menu; the administrator applies it to the bot's business instructions.

## A customer talks with Mango

A customer sends Island Kitchen a WhatsApp message:

> Hi, what lunch options do you have?

If these items are in the approved menu, Mango can respond:

> Hi! Welcome to Island Kitchen. Our menu includes jerk chicken and vegetable rice. Which would you like to hear more about?

Burmonte continues operating with its own personality, information and customer history. Mango does not borrow Burmonte's customer conversations or sales pitch.

The customer then asks:

> Can you guarantee delivery by 12:30? I have a serious food allergy.

If those details are unverified, the expected response avoids guessing:

> Let me bring in our team to confirm delivery timing and whether we can safely accommodate your allergy.

This is a handoff scenario for human staff. The pilot must verify that the configured assistant and handoff flow behave this way on the real phone.

## Staff handle the conversation

Alicia opens the Staff Dashboard and customer desk. She reviews available history, claims the handoff and replies to the customer.

The automated conversation remains paused while staff handle the handoff. Alicia checks with the kitchen, supplies confirmed information, and resolves the handoff when appropriate. Devon can handle other assigned conversations through the same business desk.

Staff cannot enter the owner dashboard, change operational allowances, edit playbooks, create bots, export business backups or administer the system. They do not gain access to another business's conversations, jobs or artifacts.

Talking about an order does not automatically charge a card, reserve stock or create a restaurant checkout record. Those actions require implemented integrations. Until then, staff complete them through the company's existing process.

## Tools and downloads support the work

If an arithmetic tool is assigned to the bot and permitted for Alicia, she can use it to calculate quantities or totals. Tool execution checks her business scope, bot assignment and any per-user tool restrictions.

An administrator can create another function entry that reuses a registered implementation. A copy preserves the original function's capabilities and security restrictions. A new entry without a handler stays discoverable as Not implemented and cannot execute.

Chappa and Quantgent are independent software tools that can use AI. Their existing terminal and paper-trading consoles remain administrator-only; assigned users use the corresponding scoped bot workflows. Quantgent remains paper trading.

For existing software, the administrator uploads an installer or archive to Downloads, adds its version, operating system and license, and sets role/business permissions. Eden publishes the package with a SHA-256 checksum and serves it as an attachment. It does not automatically install or run the package.

The hub groups entries into Business bots, Software tools and Downloads. Open-source status and license are metadata. Search, category filters, voice navigation in a supported browser, manual refresh and automatic discovery help people find entries; none bypass permission checks.

## The administrator maintains Eden

The administrator reviews global jobs, budgets, provider health and system diagnostics. Owners review their own operations; staff handle assigned customer work.

The runtime can try eligible provider alternatives within configured limits. If none works, the failure must remain visible; multiple API connections do not guarantee uninterrupted delivery. Readiness distinguishes Ready, Needs setup, Unavailable, Disabled and Not implemented. A configured provider is not proof of live connectivity or available credit.

When testing reveals a poor answer, the team records the scenario. The administrator reviews proposed instruction improvements before activating them. Saving a proposed lesson is different from approving it.

After a local restart, saved business configuration and histories remain available, while dashboard users sign in again. Real phone reconnection and duplicate-message protection must be verified during the pilot. The default limit is three additional active business phone clients, with the primary phone separate.

The administrator builds and maintains the platform, the owner manages the business operation, and staff handle customers.

## Similar software and future AI models

This software family already exists: Botpress and Rasa support conversational applications, n8n supports automation workflows, and customer-service platforms combine messaging, AI and human handoffs. Eden combines these established patterns with this project's businesses, tools, permissions and local setup.

Over time, Eden can improve through better integrations, approved knowledge, specialist workflows, evaluations and local/open-source models. The runtime already has an Ollama adapter as a starting point. Models still need installation, resource configuration and testing; an adapter alone does not mean a model is running.

Connecting many APIs does not itself create superintelligence. Models can divide work, check answers and provide alternatives, but they can also repeat the same mistakes. Judge improvement through evidence: fewer incorrect answers, reliable handoffs, lower costs, stronger isolation and successful client outcomes.

The immediate goal is a dependable Burmonte pilot, followed by evidence that Island Kitchen can operate independently. Freeze new features while those tests establish what works.

## Run the local test release

From the repository root:

```sh
git pull origin main
cd "ElevEden Platform/gemini-whatsapp-bot-clean"
npm ci
npm start
```

Use Node.js 22 or newer. Stop the previous application process before starting another. Preserve the private `.env`, ignored data directories and existing phone sessions when updating; these are local runtime files, not repository deliverables.

For a manual primary-phone start, set `AUTO_START_PRIMARY=false` in the private environment before launching. Configure the administrator through `DASHBOARD_USER` and `DASHBOARD_PASS` (or the supported admin aliases), and use the approved provider bindings. New business copies require their own configuration.

Open `http://127.0.0.1:3000` (or the configured port). Start at `/hub`; administrators use `/catalog`, `/instances`, `/access` and `/platform` for setup. Change local test account passwords before giving them to the client.

For offline automated checks:

```sh
npm test
```

Browser checks are available through `npm run test:catalog-ui`, `npm run test:platform-ui`, `npm run test:dashboard` and `npm run test:boot`. Their current test fixtures use `/usr/bin/chromium`; adapt that executable path for a different test machine.

Read [the local release report](../RELEASE-2.1.0.md) for the Burmonte pilot checklist and verification limits. Test real WhatsApp delivery, reconnections, representative replies, human handoffs, provider outages, budgets and cross-business isolation before considering internet/mobile/cloud deployment.

## Collective intelligence addition

For the final 2.2 foundation, read [Eden's long-term superintelligence goal and the Island Kitchen media-package story](EDEN-SUPERINTELLIGENCE-GOAL.md), with [workflow setup instructions](COLLECTIVE-WORKFLOWS.md). The existing role/duplication/pilot scenario below remains the client-testing checklist. The long-term goal does not imply achieved superintelligence; feature work now pauses for local client testing.
