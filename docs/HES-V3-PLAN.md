# HES V3 Plan — Phone-Standalone HES & Thin Assimilis Sync

**Status:** Future Plan (Do **not** start until HES V2 has been battle-tested in daily use)  
**Owner (Shakir):** Move the entire HES brain, database, quests, popups, and AI loop onto the Android app (`wearecyberrock/hes-mobile`) so HES runs **100% locally on the phone with zero VPS or Desktop dependency**.

---

## Core Architecture Shift (V2 → V3)

In **HES V2**, the phone (`hes-mobile`) is a sensor + overlay shell and Assimilis (VPS/Desktop) runs the HES database, quests, and AI.

In **HES V3**, that flips:

1. **HES lives natively on the phone (`hes-mobile`, Kotlin + SQLite/Room):**
   - Stats, XP, Level, Rank, dynamic real-life Class, Daily/Weekly/Hidden Quests, Money, Living Journal, Self-Mirror, Auto-Evolution, Reflex Rules, and Over-App Popups all execute locally on Android with zero server required.
2. **Direct AI & Voice on the phone:**
   - **Offline / instant:** On-device local model (e.g., `llama.cpp` / MediaPipe / MLC LLM) for journal parsing, reflex coaching, and offline replies.
   - **Online / subscription:** Direct phone connection to ChatGPT/Codex, Claude, Antigravity/Gemini, and Fish Audio JARVIS voice.
3. **Assimilis becomes a synced copy + heavy brain (only when needed):**
   - Once HES V3 is live and verified on Android, the full HES engine (`organelle/hes/` and `/hes` dashboard) is **removed from Assimilis**.
   - Assimilis keeps only a **lightweight synced copy** of HES state/summaries (for memory, study/work context, and Desktop PC sensor telemetry) and acts as an optional heavy-compute brain when the phone delegates complex analysis.

---

## Why Wait Before Starting V3

- **HES V2 is already live today** with `dev-7edd261e2167` paired, real Android telemetry flowing, Fish Audio JARVIS + `gpt-6-luna` talk-back, and the V2 questionnaire.
- Running V2 for a few weeks reveals which quests, popups, rules, and voice flows actually work in real life so V3 only ports what is proven.
