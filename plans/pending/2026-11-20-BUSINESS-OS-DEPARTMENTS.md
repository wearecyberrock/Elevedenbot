# Assimilis Business OS — Built-In Departments, Scoped Memory & Model Cascade

**Date:** 2026-11-20  
**Owner Decision:** Shakir (`wearecyberrock`)  
**Status:** Active — Phase 1 Implementing

---

## 1. Core Architectural Shift: From "Sand-Grain Canvas" to Business OS

Instead of forcing users and LLMs to assemble and wire 50 separate low-level objects manually, Assimilis moves up one level of abstraction:

```text
Business / Workspace  (biz-*)          ← replaces raw "Canvas" as top-level unit
 ├── Assimilis Core (Executive Hub)    ← cross-department orchestration & live pulse
 └── Built-In Departments (dept-*)     ← hardcoded, zero-token deterministic plumbing
      ├── Department Manager (agent-*) ← own session + memory + capability brief
      ├── Specialist Workers (agent-*) ← own session + memory + native engine + Boot Swarm
      ├── Consolidated Native Tools    ← 1 tool per job, zero duplicates, inherits calling brain
      └── Hardcoded Cross-Dept Routes  ← direct Python/SQL bridges (0 relay tokens)
```

* **Zero wasted relay tokens:** Deterministic reads/writes (CRM lookup, ERP inventory/invoices, HRMS payroll, HES quest/XP logging, BI queries) run directly in Python/SQL at **0 tokens**. LLMs run only where real judgment, writing, coding, math/tutoring, or creative design is needed.
* **Escape hatch preserved:** Anything not built into a standard department still runs cleanly inside **Custom Lab** (MCP servers, REST APIs, Custom Objects, Freeform Wires, legacy canvases).

---

## 2. Complete 8 Built-In Departments (+ Custom Lab)

| # | Template ID | Department | Manager & Native Worker Engines | Consolidated Tools | Hardcoded Cross-Dept Handoffs |
| - | :--- | :--- | :--- | :--- | :--- |
| 1 | `personal_hes` | **Personal & HES** | Personal Assistant (`hermes`), HES Coach (`hermes`) | Normal Chat & Q&A, **HES** (`E → SSS+` stats, quests, abilities, trackers, Gmail money), Promises, Notes, Phone/Desktop Link | Receives zero-token XP/quest completions from *Research & Learning*, *IT*, *Sales*, *Finance* |
| 2 | `research_learning` | **Research & Learning (UWI & R&D)** | Study & Research Lead (`hermes`), Math & STEM Solver (`hermes`), Research Swarm (`swarm`) | **Algebraic Graph Plotter**, **Math Formula & Pipe**, **Logic Circuit Simulator**, **ASCI Code Tutor**, **Quiz Engine**, **Cartridge Notes**, **Book-to-Skill**, **Document Compiler** | Logs completed quizzes/study milestones to **Personal & HES**; feeds research briefs to **IT** / **Media** |
| 3 | `sales_comms` | **Sales & Comms** | Comms Manager (`hermes`), Support & Triage (`hermes`), Partnerships & Outreach (`hermes`) | **Unified Inbox** (Chatwoot + WhatsApp/Wha Gwan + SMS/Email as channels), **CRM Records**, **Cal.com Bookings** | Reads live stock/prices & creates invoices in **Finance**; opens delivery tasks in **Projects** |
| 4 | `finance_ops` | **Finance & Inventory** | Finance Controller (`hermes`), Bookkeeper (`hermes`) | **ERP** (GL, Invoices, Receivables, Payables, Inventory, Vendors), **PDF Financial Reports** | Pulls approved payroll/expenses from **People & HR**; exposes top sellers & stock to **Sales** and **Media** |
| 5 | `people_hr` | **People & HR** | HR Manager (`hermes`) | **HRMS** (Staff Directory, Payroll Runs, Leave, Expenses, Hiring) | Posts approved payroll & expense totals directly to **Finance** |
| 6 | `it_engineering` | **IT & Engineering** | Tech Lead (`hermes`), Lead Engineer (`opencode`), QA & Ops Swarm (`swarm`) | **OpenCode**, **ARCI Sandbox**, **Automations/Webhooks**, **Logs & Health** | Updates tasks in **Projects**; sends client/owner completion updates via **Sales & Comms** |
| 7 | `media_growth` | **Media & Growth** | Creative Director (`hermes`), Visual Producer (`opendesign` + `openhiggsfield`), Audio & SEO (`hermes`) | **Open Design**, **Poster Studio**, **Open Higgsfield** (Image/Video/Audio), **OpenSEO** | Pulls live products/KPIs from **Finance** / **Projects & BI**; distributes campaigns via **Sales & Comms** |
| 8 | `projects_bi` | **Projects & Analytics** | Operations Manager (`hermes`), Data Analyst (`hermes`) | **OpenProject** (Tasks/Sprints), **Superset BI** (Cross-dept SQL/Dashboards), **Office Suite** | Reads live metrics across all departments for executive dashboards |
| 9 | `custom_lab` | **Custom Lab** | Lab Lead (`swarm`) | **MCP Tools**, **REST APIs**, **Custom Objects**, **Freeform Canvas & Wires** | Attaches bespoke external workflows into any built-in department |

---

## 3. 4-Tier Scoped Memory Architecture

Every agent owns an independent conversation `sessionId`, backed by 4 deterministic memory scopes (using `world_memory.py` stores):

1. **Agent Private (`mem-agent-<agentId>`):** Read/write only by that agent.
2. **Department Shared (`mem-dept-<bizId>-<deptId>`):** Read/write by Manager + all Workers in that department (with `by: agentId` provenance and per-agent `share_to_dept_memory` toggle).
3. **Business / Workspace (`mem-biz-<bizId>`):** Read by all departments in that business; writable by CEO/Managers. Strictly isolated per Business (`biz-A` never leaks into `biz-B`).
4. **Owner Global (`mem-owner-global`):** Opt-in per Business (`allow_global_memory: bool`).

Fast local top-k recall returns bounded snippets (`<= 3 private + <= 4 department + <= 2 business + <= 2 global`) per turn instead of copying raw transcripts across agents.

---

## 4. 3-Level Model Cascade & Tool Brain Inheritance

Every agent resolves its model cleanly in order:
1. **Agent Override** (plus native specialist engine: `opencode`, `opendesign`, `openhiggsfield`, `swarm`, `hermes`)
2. **Department Default Model**
3. **Business Default → Global Preferred Model + Backup / Local Fallback Chain**

Deterministic tools (Graph, Math, Quiz, ERP, CRM, Chatwoot, OpenSEO, Poster Studio, HES) execute at **0 tokens** and inherit the calling agent's resolved brain whenever an AI step is required.

---

## 5. Phased Rollout

* **Phase 1 (Now):** `webui/api/world_departments.py` backend + `/api/world/departments` route + MCP/Hermes tools + Business OS UI (`assimilis-departments.js`/`.css`) integrated into `notes.html` with Business Switcher, Visual Business Overview, live 0-token KPIs, all 8 Built-In Departments, Department Manager SSE chat, Worker Roster with per-agent Model Override / Memory Sharing / `Boot Swarm`, 4-Tier Memory Inspector, Consolidated Tools Launcher, Hardcoded Handoff runner, and Custom Lab switch.
* **Phase 2:** Automated cross-department trigger hooks (e.g., inbound Chatwoot/Wha Gwan auto-creating Finance quotes, IT OpenCode completion auto-triggering Swarm System Check + Comms notification, UWI Quiz completion auto-awarding HES XP).
* **Phase 3:** Live cross-department data-pulse canvas animations & multi-business executive dashboard.
