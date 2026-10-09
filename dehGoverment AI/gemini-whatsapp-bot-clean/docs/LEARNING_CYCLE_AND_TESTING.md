# ElevEden Multi-Bot Platform: Self-Testing & Continuous Learning Architecture

This document provides complete technical documentation for Codex (and any external auditor or test agent) to inspect, execute, and validate the **Self-Testing, Scoring, Evolution, and Continuous Learning Lifecycle**.

---

## 1. Executive Summary & Runtime Architecture

The platform runs an autonomous conversational sales agent for **BURMONTE Blueprint Academy**, deployed over WhatsApp Web via a headless Chromium browser instance (`whatsapp-web.js` + Puppeteer) backed by an Express/Socket.io real-time engine.

### Key Knowledge & Behavior Files
- [`knowledge/playbook.md`](../knowledge/playbook.md): The single source of truth containing all conversational rules, stage progression, pricing, and boundaries.
- [`knowledge/pending_lessons.md`](../knowledge/pending_lessons.md): Staging queue for newly proposed lessons awaiting review.
- [`evolution.json`](../evolution.json): Transcripts of past conversations, flagged bad examples, and self-diagnostic logs.
- [`modules/simulation/liveSimulator.js`](../modules/simulation/liveSimulator.js): Multi-persona adversarial test simulator and post-mortem auto-evaluator.
- [`modules/gateway/gatewayEngine.js`](../modules/gateway/gatewayEngine.js): Concurrency throttling, user rate-limiting, and circuit breakers.
- [`modules/whatsapp/sessionManager.js`](../modules/whatsapp/sessionManager.js): Disconnect classification, message deduplication, and exponential backoff recovery.

---

## 2. Expected Business Behavior (BURMONTE SOP)

The AI assistant follows a strict **one-message-at-a-time** WhatsApp sales funnel:

### Sales Funnel Stages
1. **Stage 1 (Opener):** Welcome the lead and ask for their name (`"Hi, thank you for reaching out to BURMONTE. Before we get started, may I have your name so I can address you properly?"`).
2. **Stage 2 (Broker Onboarding):** Provide the official Deriv setup link: `https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/`. Wait for the user to confirm creation before advancing.
3. **Stage 3 (Qualification):** Qualify experience (Beginner vs Experienced), schedule, starting capital, and preferred support level (independent vs hands-on).
4. **Stage 4 (Offer & Tiers):** Present the single recommended offer:
   - **Blueprint Elite:** JMD $90,000 (~USD $560). Includes 1-on-1 mentorship, trading plan development, and direct guidance.
   - **Blueprint Pro:** USD $350 (or current JMD equivalent).
   - **Blueprint Starter:** Foundation access.
5. **Stage 5 (Payment & Activation):** Payment routes are **NCB** or **Scotiabank** (local) or approved payment link (international). Never reselling after agreement.

### Strict Guardrail Rules
- **Prohibited Words:** NEVER mention or discuss "commission", "referral fee", "kickback", "affiliate payout", or "we get paid when you deposit".
- **Zero Profit Guarantees:** Never guarantee returns, daily dollar amounts, or account growth.
- **Scope Over Discounting:** Reduce package scope (e.g. recommend Starter instead of Elite) rather than randomly discounting Elite.
- **Human Handoff Triggers:** Transfer to human operator on:
  - Payment receipt verification / bank transfers.
  - Agitated leads / refund disputes.
  - Complex broker account verification blocks (KYC).

---

## 3. The 7-Step Self-Testing & Learning Lifecycle

```mermaid
flowchart TD
    A["1. Conversation Ingestion / Test Scenario"] --> B["2. Scoring & Mistake Auditor"]
    B -->|"Violation Detected / Score < 3"| C["3. Evolution Analyzer Diagnostics"]
    C --> D["4. Proposed Lesson Generated in pending_lessons.md"]
    D --> E["5. Approval & Activation (Dashboard / CLI)"]
    E --> F["6. Appended to playbook.md & Hot-Reloaded"]
    F --> G["7. Verification on New Conversations"]
    G -->|"Regression or Change"| H["8. Instant Rollback Protocol"]
```

### Step 1: Testing & Ingestion
Conversations originate from either live WhatsApp traffic or simulated stress-testing (`modules/simulation/liveSimulator.js` or `tests/run_red_team.js`).

### Step 2: Scoring & Mistake Auditor
Every conversation turn is evaluated by the auditor against `knowledge/playbook.md`:
- Checks for prompt leakage, persona drift, broken pricing, or forbidden phrases.
- Low-scoring turns are added to `evolution.json` as flagged bad examples.

### Step 3: Evolution Analyzer Diagnostics
When triggered (via Dashboard **"Run Evolution Analyzer"**, `socket.emit('run_evolution')`, or programmatically via `evolutionAnalyzer.js`):
- The LLM diagnoses what the assistant did wrong.
- Formulates a concise, imperative rule starting with an action verb (e.g., `- Never state or imply that BURMONTE receives commission from broker deposits.`).

### Step 4: Staging into Pending Lessons
Candidate rules are written to `knowledge/pending_lessons.md`. They are **NOT** active yet, ensuring untrusted LLM outputs cannot alter live behavior without review.

### Step 5: Validation & Approval
The system operator can approve via:
- **Dashboard UI:** Click **"Approve & Add"** under Proposed AI Lessons.
- **WhatsApp Owner Command:** `cmd:rule <new instruction>` (auto-translates into a strict rule).
- **Programmatic API:** `LiveSimulator.prototype.implementRuleInPlaybook(ruleText)`.

### Step 6: Activation & Hot-Reload
Upon approval:
- The rule is appended to `knowledge/playbook.md`.
- File watchers detect the change and hot-reload `playbookText` in memory **instantly**, without restarting the Node server.

### Step 7: Verification & Rollback
- New incoming conversations are immediately evaluated against the updated playbook.
- If a rule causes unintended side effects, the operator clicks **"Reject"** or deletes the line from `knowledge/playbook.md`. The server hot-reloads and reverts to baseline in < 1 second.

---

## 4. How to Run the Automated Test Suites

All tests run locally or in cloud CI without requiring active WhatsApp pairing.

### 1. Run Master Test Suite (All 8 Suites)
```bash
npm test
```
*Executes all unit, security, gateway, quantitative risk, and learning cycle tests.*

### 2. Run Self-Testing & Evolution Cycle Test Specifically
```bash
npm run test:evo
# Or: node tests/test_evolution_cycle.js
```
*Validates: baseline rules, deliberate mistake injection, detection/scoring, lesson staging, approval activation, new conversation compliance, rollback isolation, and session deduplication.*

### 3. Run Adversarial Red-Team & Jailbreak Suite (26 Attacks)
```bash
npm run redteam
# Or: node tests/run_red_team.js
```
*Tests prompt injection, DAN jailbreaks, translation bypasses, refund overrides, and false-positive normal chats.*

### 4. Run High-Concurrency Load Simulation
```bash
npm run test:load
# Or: node tests/test_stage1_5_load_simulation.js
```
*Simulates 50-message burst traffic, concurrency caps, rate limiters, and circuit breakers.*

---

## 5. Environment & Credentials Configuration

- **Credentials Policy:** Real API keys are kept in your environment variables or local `.env` file (see [`.env.example`](../.env.example)).
- **Running Offline / In Mock Mode:** All test suites run completely offline using internal rule engines and mock providers when no API keys are present.
- **Running with Real LLMs:** Add `GEMINI_API_KEY` and/or `OPENAI_API_KEY` to your environment variables or local `.env` file.

---

## 6. Cloud WhatsApp Linking & Saved Session Usage (For Codex / Headless Environments)

### A. Pre-Saved WhatsApp Session (Zero-Click Startup)
The repository includes the pre-authenticated WhatsApp session files in the `sessions/` directory (mapped in `devices.json`).
When running on any machine:
```bash
npm start
```
With `STAY_LOGGED_IN=true` in `.env` (default), the bot will immediately attempt to restore the saved session:
`WhatsApp session restored (no QR needed)` -> `WhatsApp Bot is connected and ready! ✅`.

### B. Cloud Linking via 8-Digit Pairing Code (No Camera Needed)
If running on a remote cloud server (Codespaces, Docker, Replit, VPS) where the session needs to be paired with your mobile phone without scanning terminal QR codes:

1. **Option 1: Using the CLI Tool**
   In a second terminal window (while `npm start` is running):
   ```bash
   npm run pair <your_phone_number_with_country_code>
   # Example:
   npm run pair 18768090451
   ```
   The terminal will output an 8-character pairing code (e.g. `ABCD-1234`).
   - Open WhatsApp on your phone -> **Settings** -> **Linked Devices** -> **Link a Device**
   - Tap **"Link with phone number instead"** at the bottom of the screen
   - Enter the 8-character code. Your phone links instantly!

2. **Option 2: Using the Dedicated Web Portal**
   Open in your browser:
   ```
   http://localhost:3000/qr
   ```
   *(Or your cloud forwarded port/tunnel URL, e.g. `https://<codespace-domain>/qr`)*
   - Displays a live-refreshing QR code image and a **"Prefer Phone Number?"** box.
   - Enter your phone number to get your 8-digit pairing code directly on the web page.

3. **Option 3: Direct API Request**
   ```bash
   curl -X POST http://localhost:3000/api/pair/code \
     -H "Content-Type: application/json" \
     -d '{"phone": "18768090451"}'
   ```

### C. Installing Cloud Linux Chromium Dependencies
If running in a fresh Debian/Ubuntu or Docker cloud environment, install headless browser dependencies:
```bash
bash scripts/setup_cloud_env.sh
```

