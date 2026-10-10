---
title: ElevEden Platform Invariant Rules
description: Core operational guidelines, authority hierarchy, bot dry copy behavior, startup safety, and diagnostics.
---

# ElevEden Platform Operational Guidelines

## 1. Phone Identity & Authority Hierarchy
- **Creator / Developer (`18768090451` - Shakir):**
  - Universal administrative authority across all bot instances (present and duplicated).
  - Strictly exempt from the Canary Test Mode rollout cap (`TEST_MAX_PEOPLE`).
  - Identified as lead developer in system prompts for natural diagnostic testing.
- **Business Owner (`18764094380` - Burmonte):**
  - Assigned bot owner dashboard; `/burmonte` is the administrator engineering console.
  - Authorized to manage business WhatsApp session, operational settings, staff assignments, and assigned conversations.
  - Playbooks, stored prompts, evolution approvals, and code changes require Creator / Admin; owners and staff cannot activate logic changes.
- **Staff Members:**
  - Strictly assigned per business in `/business`.
  - Blocked from administrative controls, bot duplication, and platform configuration.

## 2. Startup Safety & Anti-Repetition
- The bot must **never** send unprompted broadcast messages to existing clients upon booting.
- Anti-repetition checks must inspect conversation history to avoid repeating introductory greetings or Deriv registration links.

## 3. Modular Bot Duplication ("Dry Copy")
- Creating new client bots must be done without code generation via the `/instances` portal (`POST /api/instances/:id/duplicate`).
- Duplication clones playbook, SOP, prompt instructions, and tool configs.
- Duplication **strictly resets** customer conversation history, phone sessions, attention flags, credential bindings, stored prompt IDs, verified customer evidence, sharing grants and team assignments so each client bot starts isolated and clean. Credentials are reused only by an explicit administrator API option.

## 4. Diagnostics & Continuous Evolution
- Full multi-subsystem diagnostics (`POST /api/system/run-diagnostics`) runs an active check across providers, primary WhatsApp, multi-tenant businesses, storage consistency, Chappa security tools, and Quantgent risk engine.
- Transcripts are evaluated against the playbook, and new candidate lessons are staged in `knowledge/pending_lessons.md` for Creator / Admin approval.

## 5. Collective Intelligence North Star
- Preserve the founder's long-term goal in [EDEN-SUPERINTELLIGENCE-GOAL.md](../../docs/EDEN-SUPERINTELLIGENCE-GOAL.md): models, APIs, tools, skills and local/open-source models working together toward demonstrated gains over a single participant.
- Do not claim achieved superintelligence from agent count, agreement or configured model count. Compare quality, regressions, cost and latency on approved held-out tasks; media requires human preview.
- Maintain bounded steps, cancellation, budgets, assigned providers/tools, tenant-scoped artifacts and explicit data-sharing grants. Rejecting a final review must retain draft status; protected logic changes require Admin / Creator approval.
- Trusted module registration must not become automatic generated-code installation. Missing implementations remain visible as **Not implemented**.
- The current scope is local client testing. Public internet, remote-device access and cloud deployment remain deferred; no email/publishing delivery is implied by a generation request.
