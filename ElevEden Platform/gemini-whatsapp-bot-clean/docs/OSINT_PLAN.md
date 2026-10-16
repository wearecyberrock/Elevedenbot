# Nose — current OSINT plan

The current product and implementation specification is [CHAPPA_NOSE_PLAN.md](CHAPPA_NOSE_PLAN.md). The machine-readable work list is [CHAPPA_TASK_PLAN.json](CHAPPA_TASK_PLAN.json).

The visible skill is **Nose**, inside Chappa. Keep `super_osint` as the compatible backend identifier. Its dashboard presents structured findings, evidence, relationships and optional maps, with raw stdout only in Technical details.

The earlier God's Red Eye draft listed standalone Sherlock, Maigret, Holehe, theHarvester and httpx wrappers. T-001 removed those redundant catalog entries; they are not the current implementation inventory. The existing Python scanner has narrower capabilities and several placeholders, documented in the new plan's capability table.

Build the normalized result contract and actor-scoped job lifecycle first. Then render Nose's Overview, Findings, Relationships, Map and Sources from one stored case. The scanner's phone fallback, false MX label and empty threat fields must be fixed or marked unavailable. Candidate profile links, search references and approximate network locations must not become verified facts.

God's Eye fusion is a separate implementation dependency: see [GODS_RED_EYE_FUSION_PLAN.md](GODS_RED_EYE_FUSION_PLAN.md). This remains a plan; a working map has not been established by the current catalog/status tests.
