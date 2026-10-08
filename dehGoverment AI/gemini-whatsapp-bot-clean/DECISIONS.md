# ARCHITECTURE DECISIONS LOG (DECISIONS.md)

**Document Date**: October 8, 2026  
**Project**: ElevEden Multi-Bot Platform (BURMONTE / CHAPPA / QUANTGENT)  
**Author**: Antigravity (Builder Agent)  

---

### DECISION 001: Runtime Manager vs Builder Agent Roles
* **Context**: The Master Plan asks whether Antigravity can be invoked programmatically as the runtime manager at WhatsApp message execution time.
* **Evaluation**: Antigravity is an agentic IDE pair programmer equipped with development tool hooks (`view_file`, `replace_file_content`, `run_command`, subagent orchestration). It does not provide a public HTTP endpoint or daemon suitable for continuous unauthenticated runtime inference by external WhatsApp clients.
* **Decision**: 
  1. **Antigravity** remains strictly the **BUILDER AGENT** (coding, auditing, testing, deploying, refactoring).
  2. For the **Runtime Manager**, we use OpenRouter free models (`meta-llama/llama-3.3-70b-instruct:free`, `deepseek/deepseek-r1:free`, `google/gemini-2.0-flash-exp:free`) with local rule classification and fallback to Gemini/Ollama.

---

### DECISION 002: In-Process Gateway Queue for Stage 1 (Laptop)
* **Context**: Running Redis and BullMQ on Windows adds background service overhead to a laptop with limited memory.
* **Decision**: Implement an in-process priority queue with token budget limits and concurrency throttle for Stage 1. Interface is identical to BullMQ so swapping to Redis in Docker Compose for Stage 2 requires zero changes to bot handlers.

---

### DECISION 003: WhatsApp Session Engine Architecture
* **Context**: Unofficial WhatsApp Web connections can drop due to sleep/wake cycles, network drops, or WhatsApp server timeouts.
* **Decision**: Implemented `WhatsAppSessionManager` with:
  1. Classified disconnect handling (Stop on Logout/Ban to protect phone numbers; exponential backoff on network drop).
  2. Heartbeat watchdog (pings presence every 45s).
  3. Automatic rolling disk backups to `sessions_backup/` every 4 hours (keeping last 5).
  4. Humanized randomized typing delays (1.2s - 2.8s) and outbound offline queueing (5-minute TTL).
