# ElevEden Cloud Architecture: Antigravity Self-Healing & Autonomous Maintenance Plan

## 1. Executive Summary

This specification outlines the **Cloud Stage Autonomous Guardian & Maintenance System** for ElevEden. In production, ElevEden operates as a headless Node.js service running 24/7 across multi-tenant WhatsApp lines, API gateways, and client tools. 

To ensure zero-downtime reliability without requiring a human developer on standby, Antigravity is integrated as a **Self-Healing Sentinel Agent** that boots up on scheduled maintenance windows or reactive emergency triggers (e.g., customer frustration spikes, API disconnects, or unhandled exceptions).

---

## 2. Architecture Overview

```mermaid
flowchart TD
    subgraph CloudProduction["ElevEden Cloud Production (Headless Node.js)"]
        Core["Headless ElevEden Core & Multi-Tenant Bots"]
        Gateway["API Gateway & Model Routing (OpenAI, Gemini, OpenRouter)"]
        Sentinel["Platform Watchdog & Sentiment Sentinel"]
        LogStream["Structured Logs & Failure Registry (.jsonl / sqlite)"]
    end

    subgraph TriggerLayer["Trigger & Activation Layer"]
        CronSchedule["Scheduled Maintenance Cron (e.g. Daily 03:00 UTC)"]
        EmergencyHook["Reactive Emergency Hook (Spike in Frustration / Crashes)"]
    end

    subgraph AutonomousGuardian["Antigravity Self-Healing Agent"]
        AGY["Antigravity Autonomous Runner (agy CLI / SDK)"]
        Diagnose["Log & Trace Analysis Engine"]
        Patch["Codebase Auto-Patching & Regression Testing"]
        Deploy["Git Commit, Push & Hot-Reload Service"]
    end

    Core --> LogStream
    Core --> Gateway
    LogStream --> Sentinel
    Sentinel --> EmergencyHook
    CronSchedule --> AGY
    EmergencyHook --> AGY
    AGY --> Diagnose
    Diagnose --> Patch
    Patch --> Deploy
    Deploy --> Core
```

---

## 3. Operating Modes

### A. Scheduled Maintenance Mode (Proactive Health & Evolution)
* **Frequency:** Daily or weekly off-peak windows (e.g. 03:00 UTC).
* **Workflow:**
  1. Boot up isolated Antigravity container/process.
  2. Audit recent token usage, API circuit breaker trip rates, and error logs.
  3. Prune outdated session backup rotations and optimize sqlite/json storage.
  4. Run end-to-end regression suites (`npm test` — all 21 test suites).
  5. Check third-party API model deprecations or schema changes.
  6. Generate an executive health digest and shut down until the next window.

### B. Reactive Self-Healing Mode (Emergency Triggered)
* **Trigger Conditions:**
  1. **Unhandled Crashes / Restart Loops:** Process restarts more than 3 times within 5 minutes.
  2. **Severe Disconnects:** WhatsApp session disconnects unrecoverable via normal backoff.
  3. **High-Escalation Frustration:** Context sentiment analyzer scores multiple consecutive negative customer interactions or unhandled edge cases.
  4. **API Provider Outage:** Primary providers failing simultaneously without clean fallback.
* **Workflow:**
  1. Sentinel script launches Antigravity CLI passing the specific incident ID and logs.
  2. Antigravity inspects `logs/transcript.jsonl`, failure diagnosis, and stack traces.
  3. Antigravity formulates a patch, edits the relevant module, and executes `npm test`.
  4. If all tests pass (100%), Antigravity commits the fix to git (`fix(auto-heal): ...`), triggers a zero-downtime process reload, and logs the incident resolution.

---

## 4. Safety Guardrails & Human-in-the-Loop Controls

* **Test Suite Verification:** No automated patch is ever applied or committed without 100% pass on all master test suites.
* **Git Trail & Rollback:** Every autonomous fix generates a distinct git commit on a designated branch (`main` or `auto-heal-staging`) with a complete diff and rationale.
* **Master Killswitch:** An environment variable flag (`DISABLE_AUTONOMOUS_HEALING=true`) immediately suspends self-healing operations if manual developer maintenance is preferred.

---

## 5. Implementation Roadmap for Cloud Stage

1. **Phase 1 (Watchdog & Health Endpoint):** Implement a background health sentinel script monitoring process memory, crash counts, and sentiment tags.
2. **Phase 2 (Headless Antigravity Invoker):** Add a lightweight launcher script (`scripts/cloud_guardian.js`) capable of spawning Antigravity with sandboxed diagnostic permissions.
3. **Phase 3 (Auto-Patch & Hot-Reload Protocol):** Integrate PM2 / Docker zero-downtime cluster reloads upon successful test completion after a patch.
