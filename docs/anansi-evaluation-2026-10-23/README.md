# ANANSI evaluation results (23 Oct 2026)

These are the results and run records from the ANANSI-versus-native-Hermes evaluation runs. The originals lived in `/root/.local/state/eden-orchestrator/` on the VPS.

**Kept:** reports, summaries, CSV/JSON results and suite logs. For each run: the question (`query.txt`), the transcript (`run.jsonl`), the spawn ledger, the config (API key is a placeholder) and stderr. Also the `anansi-repair` notes and benchmark results.

**Removed from the VPS on 25 Oct 2026 (about 13 GB):** the copied Hermes agent folders each run used (tools, caches, installs, state databases), plus the duplicate skills corpus. Notification scripts and logs were left out because they contain real phone numbers. Logs were renamed from `*.log` to `*.log.txt` because the repo ignores `*.log`.

All task data is synthetic (made-up invoices, customers, policies). No real customer data.

## Results

| Run | Folder | Result |
|---|---|---|
| Expanded live comparison | `anansi-expanded-evaluation-v2/` | 12 runs per side. ANANSI passed **8/12**, baseline **7/12**. ANANSI took 134.5 s total vs 151.7 s, and produced more output tokens (4600 vs 3105). Per-task results are in `comparison.csv`. Status: `completed-with-test-failures` (the Hermes native suite stage exited 3). |
| First expanded run | `anansi-expanded-evaluation/` | Earlier attempt, superseded by v2. |
| Admitted pilot | `anansi-pilot-admitted/` | 2 tasks per side, both sides 2/2. No answer-quality winner. Used a free fallback model because the paid model had no credits. |
| Pilots `anansi-pilot/`, `anansi-pilot-free/` | | Earlier unadmitted pilots. ANANSI recall didn't activate there, so these are excluded from the comparison (see the admitted pilot's `REPORT.txt`). |

**Caveats:** the samples are tiny (1 to 2 runs per task), the providers and model varied, and long-term memory and learning weren't tested. Treat these results as directional only. The per-task results are mixed, with wins and losses on both sides.
