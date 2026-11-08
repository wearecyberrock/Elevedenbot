# Assimilis Agentic OS: System Architecture & Learning Guide

> **Author:** Shakir Russell & Assimilis Engineering  
> **Milestone:** v1.0.0-foundation (Vibe Coding Milestone & Architecture Pause)  
> **Target Audience:** Shakir Russell (Creator Review, Deep Understanding & System Mastery)

---

## 🧭 Introduction: Why This Document Exists

You've built an incredible, fully functional, multi-daemon Agentic Operating System across rapid vibe-coding iterations. Before adding more features, this guide provides the plain-language and architectural depth so you can **understand every moving part, every data structure, every socket, and every database**.

You are the creator of the **Assimilis Product and Integration**. The underlying foundation models (Hermes by Nous Research, Gemini, Claude, OpenAI) provide inference; Assimilis provides the **operational body, sovereign memory, transport bridges, and execution discipline**.

---

## 🏛️ 1. The High-Level Architecture Map

Assimilis is not a monolithic script. It is an ensemble of coordinated, privilege-separated daemons communicating over low-latency UNIX domain sockets and local HTTP loops.

```
                  ┌──────────────────────────────────────────────────────────┐
                  │                 SHAKIR'S TOUCHPOINTS                     │
                  │  WhatsApp (+18763293677)  │  WebUI (elevedenbot.tech)    │
                  └─────────────┬──────────────────────────┬─────────────────┘
                                │                          │
                                ▼                          ▼
                  ┌────────────────────────┐    ┌────────────────────────────┐
                  │  Puppeteer / Chromium  │    │  Assimilis WebUI (8790)    │
                  │  (link.cjs headless)   │    │  Gate Proxy (8792)         │
                  └─────────────┬──────────┘    └──────────┬─────────────────┘
                                │                          │
                                ▼                          ▼
          ┌──────────────────────────────────────────────────────────────────┐
          │                    WAH GWAN LINK SERVICE                         │
          │                   (/opt/assimilis/controlplane)                   │
          │  • SQLite Hub: /var/lib/assimilis-controlplane/wahgwan/hub.sqlite3│
          │  • Unix Sockets: accounts.sock, owner.sock, memory.sock          │
          └─────────────┬──────────────────────────┬─────────────────────────┘
                        │                          │
                        ▼                          ▼
          ┌───────────────────────────┐  ┌───────────────────────────────────┐
          │     EDEN MEMORY STACK     │  │       OWNER AGENT ENGINE          │
          │  • memory_registry.json   │  │       (owner_agent.py)            │
          │  • trace.jsonl (stages)   │  │  1. Hermes (gemini-3.8-flash)     │
          │  • Meaning model (8M)     │  │  2. AGY DirectSDK adapter         │
          │  • GRAPHIFY AST Engine    │  │  3. Claude Code CLI fallback      │
          └───────────────────────────┘  └─────────────────┬─────────────────┘
                                                           │
                                                           ▼
                                         ┌───────────────────────────────────┐
                                         │       OUTBOUND TRANSPORT          │
                                         │  assimilis-send -> WhatsApp Web   │
                                         └───────────────────────────────────┘
```

---

## ⚙️ 2. The Core Daemons & What They Do

| Service Name | Working Directory & Entry Point | Role & Responsibility |
| :--- | :--- | :--- |
| **`assimilis-wahgwan-link.service`** | `/opt/assimilis/controlplane/wahgwan_link.py` | Central link broker. Manages WhatsApp Web sessions via Puppeteer, routes incoming owner and client messages, enforces access policies. |
| **`assimilis-owner-agent.service`** | `/opt/assimilis/controlplane/owner_agent.py` | Spawns and manages reasoning engines (Hermes CLI, AGY CLI, Claude Code). Injects memory and HES health stats into turns. |
| **`assimilis-webui.service`** | `/opt/assimilis/webui/server.py` (Port 8790) | The Object World, infinite 2D canvas, media studio, and web chat frontend. Runs in Hermes's managed runtime. |
| **`assimilis-webui-gate.service`** | `/opt/assimilis/webui/deployment/owner-gate.mjs` (Port 8792) | Session authentication gate. Ensures only Shakir's authenticated cookies can reach administrative routes. |
| **`assimilis-notes-sync.service`** | Syncthing daemon (Port 8384) | Bi-directional synchronization for the markdown vault so notes on your laptop Obsidian match the VPS memory vault. |

---

## 🧠 3. Eden Memory & Graphify: How Assimilis Remembers

Unlike naive AI products that dump entire chat transcripts into vector databases (burning tokens and losing context), Assimilis uses a **multi-tiered cognitive memory pipeline**:

### Tier 1: Fact Registry (`memory_registry.json`)
- Each workspace (e.g. `p-c9ee05f0c17ba422a8a3`) maintains a list of confirmed facts.
- **Trust Scoring:**
  - Direct owner directives (`remember(office is in Portmore)`) receive **0.9 Trust** (immediately kept).
  - Model-proposed facts (from ````remember```` blocks) receive **0.5 Trust** (staged as candidate) or **0.9** if auto-learn is enabled.
- **Compaction:** When facts are injected into a prompt, `MemoryCompactor` shortens them into high-density one-liners.

### Tier 2: Semantic Meaning (`potion-base-8M`)
- Small, 8-million parameter local embedding model.
- Calculates cosine similarity between your message and stored facts.
- Allows Assimilis to recall "office is in Portmore" even if you ask "where is our physical workspace located?" without an exact keyword match.

### Tier 3: Graphify AST Knowledge Graph (`graphify-out/graph.json`)
- **Deterministic Code Structure:** Built using Tree-sitter parsers across 25+ programming languages.
- **Nodes & Edges:** Maps every file, class, method, function, and database query into a queryable graph.
- **Token Reduction:**
  - *Naive Approach:* Slurping 5 files into context burns **15,000–30,000 tokens**.
  - *Graphify Approach:* Querying the 1-hop subgraph extracts exact callers and callees in **180–300 tokens** (**95.2% token savings**).
- **Assimilis Integration:** Handled via `graphify_memory_adapter.py`. When you ask technical or codebase questions, Eden Memory queries the graph and injects the AST facts directly into your prompt.

### The 4 Stages You See in Chat:
1. `retrieval`: Scans memory registry by keywords and meaning model.
2. `compacting`: Trims long memories to fit within prompt token ceilings.
3. `verifying`: Filters out unconfirmed or unapproved candidate facts.
4. `assimilating`: Injects the confirmed facts and Graphify AST nodes into the reasoning turn.

---

## 📱 4. WhatsApp Ingress & Outbound Routing

### The Linked Line Architecture
- Assimilis connects to WhatsApp via **WhatsApp Web headless automation** in `link.cjs`.
- Chromium runs headless in `/var/lib/assimilis-wahgwan-link/sessions/`.
- Session cookies and IndexedDB store WhatsApp authentication keys, surviving VPS reboots without needing to re-scan the QR code.

### Preventing Infinite Message Loops
When Assimilis talks to itself or customers, it uses explicit message markers:
- `OWNER_MARK` (`Assimilis · `): Marks outbound messages to the owner.
- `CLIENT_MARK`: Marks messages to external clients or customers.
- When an inbound message starts with `OWNER_MARK`, `self_chat` discards it immediately so Assimilis never replies to its own automated replies.

### Sending Outbound Messages (`assimilis-send`)
Any script or agent can send a WhatsApp message using:
```bash
assimilis-send --to +18763293677 --text "System update ready for review."
```
This writes an atomic JSON request to `/var/lib/assimilis-owner-agent/outbox/`, which `wahgwan_link.py` picks up, signs, and dispatches through the connected WhatsApp Web session in under 1.5 seconds.

---

## 🔒 5. Security & Kernel-Level Privilege Separation

Assimilis does not rely on weak application-level passwords between internal processes. It uses **Linux Kernel Socket Credentials (`SO_PEERCRED`)**:

```python
uid = struct.unpack('3i', sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
if uid != self.owner_uid:
    log.warning('refused unauthorized connection from uid %d', uid)
    sock.close()
```

- When a process connects to `/run/assimilis-wahgwan-link/owner.sock`, the Linux kernel reports the actual OS User ID of the caller.
- Even if a compromised client bot attempts to connect to `owner.sock`, the kernel rejects the connection because the bot runs as a non-privileged user, not `root` or `assimilis-account`.

---

## 🧪 6. Hands-On Review Exercises for Shakir

To test and verify the system yourself from the terminal, try these commands:

### Exercise 1: Inspect System Health
```bash
assimilis-ctl status
assimilis-ctl doctor
```
*Observe how all 5 services report healthy and the SQLite database size is tracked.*

### Exercise 2: Test Graphify Codebase Understanding
```bash
graphify explain "agentmail_send" --graph /opt/assimilis/graphify-out/graph.json
```
*Notice how Graphify tells you the exact line number, callers, and callees in 20 milliseconds.*

### Exercise 3: Test Eden Memory Recall
```bash
/opt/assimilis-wahgwan-hermes/bin/python -c "
import sys
sys.path.insert(0, '/opt/assimilis/controlplane')
from assimilis_memory import WorkspaceMemory

mem = WorkspaceMemory('/var/lib/assimilis-controlplane/memory')
block, steps = mem.recall_steps('p-c9ee05f0c17ba422a8a3', 'what is Shakir favourite colour and code structure')
print('Steps:', steps)
print('Memory Block:\n', block)
"
```
*See how your preference (Red) and the Graphify AST nodes are recalled together.*

### Exercise 4: Check Sovereign Updates
```bash
assimilis-update status
```
*Inspect your current version, git commit hash, and available remote release tags.*
