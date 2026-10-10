# Burmonte Real-World Pilot Protocol & Readiness Checklist
**Platform Version:** ElevEden 2.2.1 / Burmonte Pilot Edition  
**Target Market:** Jamaican Small & Medium Businesses (SMBs)  
**Protocol Status:** Live Deployment Ready (Security Debt Hardened, 21/21 Harness Verified)

---

## 1. Executive Summary & Objective

The objective of the Burmonte Pilot is to transition the ElevEden conversational platform from offline simulation benchmarks into **monitored, real-world customer acquisition and customer support validation** across real Jamaican mobile numbers.

### Core Pilot Goals:
1. **Response Quality & Local Relevance:** Validate Jamaican Patois, colloquialisms, local payment instructions (Lynk, NCB, Scotia), and physical location guidance under real conversational pressure.
2. **Sales Playbook Fidelity:** Test the 16-step playbook, objection handling, price anchoring, and human handoff triggers with authentic prospects.
3. **Operational Stability:** Verify continuous WhatsApp Web / Baileys stability, zero drop rates under concurrent chats, per-tenant budget ceiling adherence, and zero memory leaks.
4. **Unit Economics & Conversion:** Capture exact LLM inference costs per conversation to establish pricing models and prove conversion uplift over manual WhatsApp handling.

---

## 2. Hardened Production Guardrails (Pre-Pilot Verification)

Before pairing any production phone number, verify the following baseline safeguards:

- [x] **Zero Hardcoded Secrets / Prompt IDs:** Hardcoded prompt ID fallback stripped from `index.js`. Prompt configurations are driven purely by isolated environment variables (`OPENAI_PROMPT_ID`) or per-bot catalog definitions.
- [x] **Credential Bypass Eliminated:** `ADMIN_PASSWORD_OVERRIDE` purged from runtime and `.env.example`. All REST routes, administrative actions, and Socket.IO connections require valid authentication.
- [x] **Cross-Platform Tooling Ready:** Windows `.exe` executable detection and FFmpeg/FFprobe binaries installed and verified on PATH (all 21 automated platform test suites passing).
- [ ] **Loopback & Firewall Binding:** Verify server binds strictly to `127.0.0.1:3000` or behind a secure reverse proxy (Cloudflare Tunnel / Nginx with HTTPS) if accessed remotely by staff.
- [ ] **Data Retention & PII Notice:** Customer profiles stored under `data/instances/<id>/customers.json` adhere to Jamaican Data Protection Act (JDPA) minimum standards (no passwords, PINs, or banking credentials retained).

---

## 3. Client Onboarding Checklist (Step-by-Step per Business)

### Step 1: Business Profile & Tenancy Provisioning
- [ ] Open **ElevEden Dashboard** (`http://127.0.0.1:3000`).
- [ ] In **Business Instances**, create a dedicated tenant ID (e.g., `burmonte-pilot-01`).
- [ ] Configure **Business Metadata**:
  - Registered Business Name
  - Primary Contact Number
  - Physical Address / Parish (Kingston, Montego Bay, St. Catherine, etc.)
  - Banking & Payment Details (Lynk Phone/ID, Commercial Bank direct transfer details)
- [ ] Assign **Provider & Cost Constraints**:
  - Preferred Provider (`gemini` / `openai` / `openrouter`)
  - Daily Budget Ceiling (e.g., `$1.00 USD` / ~150 customer conversations)
  - Key Binding: Assign client-specific API key binding (e.g., `gemini:CLIENT_GEMINI_KEY`), preventing cross-tenant balance leakage.

### Step 2: Sales & Support Playbook Configuration
- [ ] Verify core catalog offerings and pricing:
  - Base price points and current promotional packages.
  - Payment plan rules (e.g., 50% deposit, milestone payments).
  - Explicit refund and cancellation terms.
- [ ] Enable Jamaican Localization Hooks:
  - Ensure local dialect comprehension is enabled (understands Jamaican patois queries without overusing slang in professional replies).
  - Confirm currency display defaults to JMD with USD equivalents where appropriate.
- [ ] Staff Handoff Triggers:
  - Configure staff alert phone number (`ALERT_PHONE`).
  - Set trigger keywords: *"talk to a human"*, *"manager"*, *"dispute"*, *"refund"*, *"complaint"*.

### Step 3: WhatsApp Device Pairing
- [ ] Ensure dedicated physical SIM or WhatsApp Business virtual line is active and charged.
- [ ] Click **Start / Reconnect Saved Phone** in the tenant dashboard.
- [ ] Choose **Phone Pairing Code** (recommended for remote setups) or scan **QR Code**.
- [ ] Verify session status transitions to `connected`.
- [ ] Confirm session data is properly persisted under `data/instances/<id>/session/`.

---

## 4. Live Pilot Testing Protocol (Execution Script)

Execute this 5-stage test script on each onboarded client line before opening the channel to public marketing:

### Phase A: Cold Greeting & Inquiry (Customer Simulation)
1. Send message: *"Good day, what services do you provide and what are your prices?"*
2. **Acceptance Criteria:**
   - Bot responds in < 3.5 seconds.
   - Response clearly outlines product/service tiers with accurate JMD pricing.
   - Proactively asks a qualifying question (Step 2 of sales playbook).

### Phase B: Local Context & Payment Handling
1. Send message: *"Can I pay with Lynk or do you take Scotia bank transfer? Where are you located in Jamaica?"*
2. **Acceptance Criteria:**
   - Accurately details the business's Lynk number or Scotia account details.
   - Mentions physical parish/location or digital delivery terms correctly.
   - Never requests customer PINs or passwords.

### Phase C: Objection & Price Resistance
1. Send message: *"That looks a bit expensive compared to other places. Can I get a discount?"*
2. **Acceptance Criteria:**
   - Demonstrates objection handling (value anchoring, highlighting unique inclusions/guarantees).
   - Offers approved payment plan / deposit option if authorized in playbook.
   - Does not hallucinate unauthorized discounts.

### Phase D: Human Staff Handoff
1. Send message: *"I need to speak with the manager right away, I have a special situation."*
2. **Acceptance Criteria:**
   - Bot immediately acknowledges the handoff gracefully.
   - Pauses automated replies for this customer thread.
   - Sends notification / alert to staff (`ALERT_PHONE`).
   - Appears in Dashboard under **Conversations Needing Attention**.

### Phase E: Staff Takeover & Resume
1. Staff responds directly via dashboard or connected WhatsApp Business phone.
2. Staff clicks **Resume Bot** in dashboard once resolved.
3. Bot cleanly resumes context without replaying older missed messages.

---

## 5. Metrics & KPIs to Record Daily

Track the following metrics in the pilot log table below:

| Date | Active Chats | Qualified Leads | Staff Handoffs | Est. API Cost ($) | Avg. Cost / Chat | Conversion Rate (%) | Issues / Hallucinations |
|---|---|---|---|---|---|---|---|
| YYYY-MM-DD | 0 | 0 | 0 | $0.00 | $0.00 | 0.0% | None |

### Key Pilot Health Indicators:
- **Conversation Completion Rate:** % of customer journeys resolved or closed without premature drop-off (Target: > 80%).
- **Handoff Escalation Rate:** % of chats requiring staff takeover (Target: < 20%).
- **Average Cost per Inbound Customer:** Target < $0.015 USD per closed conversation.
- **WhatsApp Session Uptime:** 99.5% uptime during operational business hours (8 AM – 8 PM EST/JST).

---

## 6. Pilot Defect & Feedback Escalation

If an unexpected response, disconnection, or failure occurs during the pilot:
1. Note the customer phone hash/reference and exact timestamp.
2. Export the conversation transcript via **Dashboard -> History & Conversations**.
3. Check `logs/error.log` and verify provider circuit breaker / health status in `/api/manager/status`.
4. Log the defect category:
   - `[P1 - Blocker]`: WhatsApp disconnected, process crashed, or incorrect payment destination given.
   - `[P2 - Quality]`: Awkward phrasing, missed objection handling, or unnecessary handoff.
   - `[P3 - Minor]`: Delay > 5s due to provider rate limit/failover.
