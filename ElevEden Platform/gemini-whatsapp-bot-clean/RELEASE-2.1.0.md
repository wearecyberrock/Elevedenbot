# ElevEden 2.1.0 — local client-test release

This release closes the local platform workflows needed to begin a controlled Burmonte client pilot. Freeze new feature work now; use the pilot to find and fix defects. Internet access, mobile access from another device, public endpoints, cloud hosting and multi-host workers remain a separate future deployment phase.

## Delivered

- One Burmonte business entity with guarded owner and staff dashboards; independent Chappa and Quantgent records.
- Shared registry discovery for every authenticated user; server-side tenant, role and per-user tool gates. Global APIs, provider administration, playbooks, evolution approvals, shell controls and code changes require administrator access.
- Administrator creation and duplication through `/catalog` and `/instances`; business provider/phone configuration, scoped owners, staff assignments and customer operations.
- Business copies retain playbooks, tool assignments, capability/workflow limits and voice settings. They start stopped without credentials, customer evidence, stored prompt IDs, conversations, phone sessions, teams or cross-bot sharing. Copies retain their tool assignments after restart.
- Business bots, Software tools and Downloads categories. Chappa/Quantgent are software tools even when they use AI. Open-source status and license are metadata.
- Existing function implementations can be reused through tool copies. Future entries stay visible as **Not implemented**. No form invents or executes arbitrary software code.
- Download library: local streaming upload, 512 MB limit, immutable package storage, checksums, version/OS/license information, enabled state, and role/business download permissions. Packages download as attachments; installation remains an explicit user action.
- Automatic dashboard discovery within five seconds while visible; category filters, search and manual refresh. Readiness distinguishes missing implementation, missing setup, temporarily unavailable providers/files, disabled entries and configured capabilities.
- Loopback-only server binding: `http://127.0.0.1:3000` by default. External integration clients may still make outbound connections, as required for WhatsApp and AI; the GUI is not publicly exposed.

## Evidence and practical limits

The 20-suite master harness covers local lifecycle and security, adapter protocols using local HTTP fixtures, cold application startup, concurrency, WhatsApp session/delivery handling, access isolation and existing Chappa/Quantgent behavior. Chromium checks cover the existing task/dashboard/boot flows plus catalog forms, package upload, duplication, automatic discovery, category filters, staff restrictions and portrait layout.

No real WhatsApp messages, paid provider requests or deployment were performed in this implementation session. A **Ready** provider capability means its implementation, pricing and eligible credential configuration are present; live account validity, credits, connectivity and answer quality must be confirmed during the pilot. **Needs setup** is expected on new copies until their own resources are configured. Required command executables and external feeds also depend on the installation.

The file-backed service runs as one process. Keep existing data and session directories; duplicates are separate records, not new application processes. The configured limit defaults to three active additional business phone clients; the primary phone is separate. The administrator-only Chappa terminal and Quantgent paper account retain their existing process-wide storage. Assigned users run their scoped workflows through the corresponding bot dashboards. Quantgent remains paper trading.

## Burmonte pilot: definition of done

1. Start locally with the administrator's private credentials. Change local test account passwords before giving them to people. Confirm the primary playbook contains the client's approved prices, contact details and escalation policy; apply the client's small test budget and keep controlled test mode.
2. Sign in as Burmonte owner and assigned staff. Confirm conversations and operational settings work, staff cannot enter the owner view, and neither account can edit playbooks or system configuration.
3. Pair the intended test phone. Ask the client to send representative questions: price/service questions, repeated greetings, unclear requests, unsupported claims and a request for a person. Confirm safe responses and staff handoff without invented facts or unwanted broadcasts.
4. Restart locally and reconnect. Confirm histories, handoff ownership and permissions survive; a repeated incoming event must not generate a duplicate reply. Test provider exhaustion/outage and verify visible failure instead of fabricated results.
5. Duplicate a business. Assign a new owner/staff team, configure its own credential bindings and test phone, and verify that neither business can read the other's conversations, jobs or artifacts. Verify budget enforcement.
6. Log defects with the scenario, expected result, actual result and sanitized evidence. Repeat the affected scenario after fixing it. Client approval of these checks ends the pilot; only then plan internet/mobile/cloud delivery.

Administrator workflow: `/catalog` → create/duplicate → `/instances` for business setup or `/platform` for software workflow resources → `/access` for owner assignment → bot owner dashboard for staff. The client starts at `/hub`.

Optional development plugin: **Codex Security** was discovered and suggested for repository scanning. It was not installed or used as a substitute for this release's tests.
