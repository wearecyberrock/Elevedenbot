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
  - Dedicated to their specific business console (`/burmonte`).
  - Authorized to manage business WhatsApp session, prompt rules, and view assigned customer conversations.
- **Staff Members:**
  - Strictly assigned per business in `/business`.
  - Blocked from administrative controls, bot duplication, and platform configuration.

## 2. Startup Safety & Anti-Repetition
- The bot must **never** send unprompted broadcast messages to existing clients upon booting.
- Anti-repetition checks must inspect conversation history to avoid repeating introductory greetings or Deriv registration links.

## 3. Modular Bot Duplication ("Dry Copy")
- Creating new client bots must be done without code generation via the `/instances` portal (`POST /api/instances/:id/duplicate`).
- Duplication clones playbook, SOP, prompt instructions, and tool configs.
- Duplication **strictly resets** customer conversation history, phone sessions, and attention flags so each client bot starts completely isolated and clean.

## 4. Diagnostics & Continuous Evolution
- Full multi-subsystem diagnostics (`POST /api/system/run-diagnostics`) runs an active check across providers, primary WhatsApp, multi-tenant businesses, storage consistency, Chappa security tools, and Quantgent risk engine.
- Transcripts are evaluated against the playbook, and new candidate lessons are staged in `knowledge/pending_lessons.md` for human or owner approval.
