# Assimilis digestion pipeline

Owner's design (2026-10). Engineering metaphor: foreign code becomes an internal "organelle"
behind a stable socket. Nothing here grants permission to self-modify without owner approval.

1. INGESTION & TRIAGE   – pin source/commit, licence, dependency tree, AST/static scan. Never run
                          the foreign code in the privileged runtime. Conflicting deps → isolate
                          in its own process/container instead of in-process binding.
2. DECONSTRUCTION       – map exports/state/entry points to a socket: MemoryOrganelle,
                          ToolOrganelle, PlannerOrganelle, ChannelOrganelle (messaging).
3. ADAPTER SYNTHESIS    – bridge class to the Assimilis contract; error boundaries so foreign
                          exceptions cannot crash the kernel; adapter tests.
4. QUARANTINE LAB       – sandbox with restricted creds/network/resources; contract tests,
                          deterministic + holdout benchmarks, resource profile.
5. SHADOW RUN           – duplicate real inputs to the candidate; score vs current organelle.
6. FUSION & MIGRATION   – owner-approved promotion at a safe boundary; tested state migration;
                          old organelle kept as rollback; auto-rollback on regression.

Blockers: unknown licence, incomplete scan, changed artifact hash, failed tests.
A passing scan is not proof code is harmless.
Existing implementation of steps 1–3 (partial): /opt/assimilis-engine (REA + Consumer).
