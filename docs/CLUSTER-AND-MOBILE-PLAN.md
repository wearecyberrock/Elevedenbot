# Future Plan — Wireless RAM Pool, Room-Scale Compute, Phone Control & Client Source Pipeline

**Status:** Future Plan (Do **not** start until HES V2 is battle-tested in daily use)  
**Owner (Shakir):** Capture the wireless cluster, Android phone control, and commercial source-delivery architecture discussed on 2026-12-03.

---

## 1. Wireless RAM Pool & Room-Scale Compute (from `wearecyberrock/Assimilis-mobile`)

- **LLM RAM Pooling (`llama.cpp` RPC):**
  - Integrate `Assimilis-mobile`'s `ClusterService` and `node/assimilis-node.ps1` / `node/assimilis-node.sh` RPC workers with Assimilis Desktop (`ollama_local` / model catalog).
  - Allow phones, laptops, and PCs over Wi-Fi / Tailscale to pool memory for large GGUF models with an OpenAI-compatible local endpoint.
- **Video, Image & Parallel Job Sharding (A2A Mesh):**
  - Use the A2A mesh (`_assimilis-a2a._tcp`, port `47800`) + `agent_hub` to shard whole jobs (video shots, ComfyUI renders, FFmpeg, TTS, browser agents) across a room of PCs so each node executes in parallel on its own GPU/RAM.

## 2. Android Phone Control in Assimilis Desktop

- Connect Android phones via **USB (`adb`)**, Wireless ADB, or `Assimilis-mobile`'s A2A / `PrivateAgent` (`AgentAccessibilityService` + `SafetyGate.kt`).
- Expose safe read-screen, tap, swipe, type, and app-launch tools inside Assimilis Desktop while keeping `Ask me` / `Full allow` safety boundaries intact.

## 3. Source-First Operation & Client Delivery Pipeline

- **Source Mode First:** Keep Assimilis running from git-backed source files (with an optional thin Electron launcher that pulls updates rather than bundling a frozen `.asar`/`.exe`), preserving the two-layer model:
  - *Instant layer:* skills, HES Auto-Evolution domains/trackers, reflex rules, canvas objects, live popups.
  - *Git-guarded core layer:* `server/`, `controlplane/`, `organelle/` edited, tested, and committed via git.
- **Commercial Client Release Pipeline (for selling custom agents + AI brain + hardware):**
  - Automated `client-build` export stamping `LICENSE` / `PROPRIETARY-NOTICE.txt` + Ed25519-signed `MANIFEST.sig` (client ID, commit, allowed org/hardware provenance), separating client-editable customizations from proprietary core / hardware appliances.
