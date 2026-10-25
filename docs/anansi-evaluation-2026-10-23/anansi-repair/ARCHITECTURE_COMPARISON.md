# ANANSI versus baseline Hermes — architecture and evidence

## Verdict

ANANSI is a capability/context layer **on the same Hermes execution engine**, not a new LLM and not a substitute for Hermes. Its demonstrated advantage is a smaller skill-routing payload on this offline corpus, particularly after supervised repeated-task training. Better task completion, safer operation, lower provider bills and lower end-to-end latency remain unproved. Keep Hermes's normal engine, safety boundaries and compressor; evaluate ANANSI retrieval separately before enabling other parts.

This evaluation read the exact review at `/root/.local/state/eden-orchestrator/anansi-review-83750d96/review.md`, README.md, ANANSI.md, AGENT_PARTS.md, harnessDNA.md and implementation. The review concerns commit `83750d96b0c1c6e2e6557916c8b7cc91bcdd2e0d`. Corpus reconstruction reads that exact git object from `/opt/Elevedenbot`, not current HEAD. Host lifecycle inspection is of the installed **working-tree** source under `/opt/Elevedenbot/ElevEden Platform/eden-agent`; `bench/evidence/host-source.json` records its HEAD and exact file hashes/excerpts. These are separate provenance scopes, not a claim of universal compatibility with every upstream Hermes version.

Scope: only existing source repair is `bench/run.mjs`, plus new bench artifacts/tests and this file. No security source files were edited by this evaluator. Other agents are repairing them concurrently; neither this report nor a passing benchmark certifies those changes. No profile, service, provider or LLM was started or modified. An attempted official-docs extraction returned a backend-capability error without document contents; host feature statements below are grounded in local source, not an assumed latest-documentation snapshot.

## Shared engine; incremental architecture

| Layer | Baseline Hermes, inspected source | ANANSI contribution / limitations |
|---|---|---|
| Reasoning, tool loop, models | Hermes supplies provider clients, conversation loop, tools, message hygiene, approvals, retries and persistence. | Unchanged engine and underlying model. A `model:` loadout is a proposal in AGENT_PARTS.md, not measured model routing. |
| Skill discovery | `agent/prompt_builder.py#build_skills_system_prompt` resolves visible compatible installed/project/external/plugin skills, disabled sets and tool compatibility; `_render_skills_index` supports names-only compact categories and prompt caching. Whole files are loaded on demand. | `lib/anansi.mjs#recall` uses TF-IDF, hot list, successful-case overlap, group-biased shortlist and broader reference search. Avoids showing the full catalog on each request, but introduces retrieval misses and process overhead. |
| Learning | `tools/skill_usage.py` tracks usage/lifecycle; `agent/curator.py` provides pin/archive/consolidate/patch maintenance; `agent/learning_graph.py` links related skills/memories. | Adds compact task→skill-chain cases, cost-weighted decayed ranking, group indexes and composite candidates. It reads `.usage.json`; this is not proof that the existing curator/ledger are actually invoked by ANANSI sleep. `sleep` flags long skills and creates candidate files; it does not implement all automatic rewriting/semantic consolidation described in the design. |
| Memory/continuity | Hermes has notes/session search, persistence, context compaction and pluggable context engines. | Addressable verbatim disk pages plus code-written digests, topic-role context, checkpoint/job helpers. Archival recoverability is not equivalent to preserving useful active context or task quality. The review identifies serious isolation/fallback defects; repairs are outside this evaluator's certification. |
| Capability intake | `tools/skills_guard.py` already scans external skills and applies trust policy; `tools/skill_ledger.py` already audits mutations/rollback. Hermes has extension/plugin/MCP mechanisms. | Consumer generalizes quarantine, licensing, provenance, staging, owner approval and update proposals across skill/CLI/MCP/plugin/vendor formats. Useful integration, not evidence static scans make code safe. Reviewed artifact binding and scan-coverage defects must be resolved independently. |
| Code map | Hermes source and existing skill/learning metadata already provide structure. | harnessDNA maps tagged capabilities to symbols and reverse links. Helpful for targeted maintenance; generated hashes alone do not enforce execution integrity or authorize changes. Staleness/tag parser issues can break the map. |
| Automation/telemetry | Hermes already supplies cron/hooks, gateway adapters and API usage events. | Adds cheap event gates, budget/debounce/digest/job helpers and task feature reports. They are not a proven autonomous production scheduler. Request feature correlations and repeat-request heuristics are not causal quality measurements. |

**What the implementation actually does:** `recall` indexes the corpus on open, searches the same TF-IDF index, then selects a hot hit, successful case, group-biased candidates or wider reference candidates. “Go deeper until done_when is met” is an architectural aspiration: the router does not execute and verify arbitrary `done_when` conditions. Typed `uses`/`parts`/`see` links are stored, while only particular paths such as low-success `else` expansion are traversed. A printed loadout lists toolsets/role; returning that text is not host-level tool activation or model switching. Keeping engine and tool schemas stable is preferable for a controlled trial.

A practical strength is dependency-light, inspectable code retrieval without embedding services. A weakness is lexical overlap: semantically correct but differently phrased requests can miss. Case replay can also amplify mislabeled outcomes or stale procedures. Benchmark thresholds are explicitly described as calibrated in bench, so the generated task set is not an independent holdout.

## Actual Hermes lifecycle support (read-only inspection)

No blanket “plugin API incompatible” conclusion is warranted:

- `agent/turn_context.py:798–852` invokes `pre_llm_call` with session/task/turn IDs, original user message, history, platform, sender and parent session. It accepts `{'context': ...}` **or text**, then appends ephemeral user context, not a rewritten system prompt. That matches ANANSI's returned shape; oversized context may be spilled by the host.
- `agent/turn_response_intake.py:58–100` invokes `post_api_request` with duration, response, canonical `usage`, model/provider and context length. A future evaluator should collect these real usage buckets, not trust a plugin's simplified token parser to capture cache/reasoning/billing correctly.
- `tools/skill_usage.py:470–508` emits `on_skill_lifecycle` with session/task, skill name and action `loaded`; ANANSI can observe actual loads rather than only its own recommendations.
- `agent/turn_finalizer.py:793–807` emits the plugin hook named `on_session_end` after a conversation turn with completed/failed/interrupted flags. **That hook name is not the same lifecycle as ContextEngine.on_session_end**, whose contract explicitly says real session boundaries only.
- `agent/context_engine.py` defines `on_session_start`, `on_session_end`, `compress`, `update_from_response`, `clone_for_agent`, and request-only `select_context`/`on_turn_complete` seams. `agent/agent_init.py:1905–1942` selects and clones plugin engines, falling back on copy failure. Deepcopy does not by itself establish distinct durable storage identity. The ANANSI default session-key defect in the exact review remains a separate issue.

This proves extension seams exist and the pre-LLM return contract fits. It does **not** prove installation, real gateway sender binding, concurrent account isolation, successful end-to-end delivery, corrected plugin behavior, or preserved safety rules under sliced skill/context replacement. No live-host integration was run here.

## Path bug: minimal RED/GREEN repair

`bench/run.mjs` previously used URL.pathname, leaving percent-encoded directory characters in an OS path. It now imports `fileURLToPath` and calls `path.dirname(fileURLToPath(import.meta.url))`. No benchmark semantics were changed.

`bench/path.test.mjs` copies the entry point and libraries into a real scratch directory whose name contains spaces, a literal percent and Unicode, supplies a tiny local skill/task corpus, executes the complete entry point and asserts valid results. It uses an isolated home and cleans its fixture.

- RED: one failed test, expected ENOENT on `anansi%20path%20%25%20%C3%BC-.../bench/tasks.json`.
- GREEN: same test passed after only the path fix.
- Evidence: `bench/evidence/path-red.log`, `path-green.log`, `path-fix.diff`.
- Linux execution verified. `fileURLToPath` supplies the platform-correct conversion, but this is not a Windows CI run.

The broader current-workspace suite was also attempted: **14/15 Node tests passed**, with the harnessDNA test failing because the concurrently edited plugin's `plugin.pre-llm` tag was no longer immediately above a recognized declaration. `npm test` therefore did not reach its Python stage. An explicit Python plugin-check run failed an assertion at test_plugin.py:65. Logs are `bench/evidence/suite.log` and `plugin-checks.log`. These are real failures in a shared, changing repair tree, not reasons to expand this benchmark-only repair. Security/plugin owners must rerun and adjudicate them after their work stabilizes.

## Offline benchmark reproduction

`python bench/prepare-corpus.py` reconstructs all **211** skill files from the exact reviewed commit, preserving the original benchmark grouping. `bench/evidence/corpus-manifest.json` records each source path and SHA-256. The stock `make-corpus.sh` reads HEAD, so the new preparer deliberately pins the reviewed corpus without changing that script.

`node bench/run.mjs` reproduced the published numbers:

| Workload | n | Routing estimate | Total whole-file estimate | Total sliced estimate | Initial correct-skill inclusion / top-1 | Full fallback count |
|---|---:|---:|---:|---:|---:|---:|
| Full-catalog comparator | 50 | 4,094 | 6,934 | — | all gold available; choice assumed | — |
| Original wording, initially empty memory | 50 | 269 | 3,109 | 1,342 | 96% / 78% | 2 |
| Paraphrase, reset before sequence | 50 | 572 | 3,412 | 1,649 | 82% / 58% | 5 |
| Simulated week four | 70 | 73 | 2,967 | 1,210 | 100% / 99% | 0 |

**Every “token” number above is a character-based estimate**: `ceil(JavaScript string length / 4)`, not tokenizer output, provider input, billed tokens, money or measured context attention. No model was called; there are no answer-quality, provider-cost or model-latency results. The claimed ±15% estimate error in the old RESULTS.md was not calibrated here and should not be treated as a validated bound. Raw output: `bench/results.json`, `bench/evidence/published-benchmark.log`.

### Why the apparent learning result needs qualification

1. `run` reads gold and **always records the gold skill with `ok:true`, including retrieval misses**. This is oracle-labelled supervised retrieval/memoization, not autonomous outcome learning.
2. Gold also decides whether to widen, when to fall back and which whole/sliced skill to charge. The code does not show an agent detecting its own miss; gold-aware recovery is an evaluation assumption.
3. A “cold” sequence starts empty but learns after each example. It is not a frozen untrained retriever throughout. A separate no-record audit below removes this ambiguity.
4. The month begins with the preceding paraphrase training still in memory, and repeats the same 50 tasks/two phrasings under a seeded popularity distribution. It is not a held-out generalization test or actual elapsed month of use.
5. Widening charges `25 × number of candidates`, not actual rendered candidates. Routing counts omit CLI wrapper/loadout/identity context, process startup, tool schema overhead, tool-result envelopes and outcome recording. Gold whole-file/sliced reads omit the cost of choosing/repairing a wrong candidate.
6. The comparator makes **all 211 bundled plus optional skills available**. It is a useful matched-capability stress test, not proof every default Hermes profile installs all optional skills or spends 4,094 tokens. Current Hermes also supports compact categories, filtering and cached indexes. A live comparison must render the same actual available corpus through the real host.
7. Full catalog inclusion is effectively guaranteed; model choice and task success are not. “Assumed 100%” must never become a measured Hermes success rate. Conversely, missing a selected gold label need not make a task impossible: equivalent skills or direct tools can work.
8. Stable catalog tokens can be provider-cache hits; short changing retrieval blocks can be uncached. Raw context reduction does not translate proportionally to dollars. Slicing can remove prerequisites, security constraints or needed sections and must be measured separately.
9. Duplicate-gate output was empty here because no quarantined Anthropic corpus was provided. This run does not reproduce the earlier 14-skill duplication experiment.

## Independent strictly cold retrieval and local overhead

`node bench/cold-audit.mjs` opens an isolated corpus with **no scores, hot list or cases**, never calls `record` or `sleep`, queries each wording and verifies the state stayed empty. It evaluates gold only after retrieval. All 100 per-query candidate lists, misses and timings are retained in `bench/evidence/cold-audit.json`; queries were not sent to a provider.

| Frozen-cold audit | Original | Paraphrase |
|---|---:|---:|
| Initial inclusion | 48/50 | 41/50 |
| Top-1 correct | 39/50 | 29/50 |
| Initial misses | 2 | 9 |
| Gold absent even from top 15 | 2 | 5 |
| Mean shortlist-only character-token estimate | 89.92 | 99.26 |
| Mean in-process recall, milliseconds | 0.252 | 0.170 |
| p95 in-process recall, milliseconds | 0.477 | 0.425 |

Original misses: own-site XSS/SQL-injection testing; reminder to call a client at 5pm. Paraphrase misses include inbox prioritization, bot mailbox, meeting actions, pixel sprite, PR/checks, repository structure, username account search, API tweet, and humanizing text; exact prompts/gold/candidates are in the audit artifact. These are **retrieval-label misses**, not observed task failures.

Local overhead on this shared host, single sample batch (not a stable performance guarantee):

- Opening/reading/indexing the 211 files: **100.33 ms** once in this audit process.
- In-process full-index string rendering: **0.204 ms mean / 0.432 ms p95**, 100 repetitions; this is the benchmark's renderer on an already-open corpus, **not full Hermes startup**. A cached index needs no extra retrieval process; model choice time remains unknown.
- Actual fresh Node CLI `consumer.mjs recall` for the first ten original tasks: **166.96 ms mean / 182.77 ms p95**, including process startup, rereading/indexing and CLI rendering. Mean rendered CLI output was **117.1 estimated tokens** for those ten queries, showing shortlist tokens are not the whole emitted context. This probe omits the plugin's `--prev-group` identity block and other lifecycle calls.
- These CPU/process timings cannot establish end-to-end provider latency, and the in-process and CLI batches differ in warmup/cache/queries. They are not a task-level speedup ratio. The real plugin can additionally invoke whois/identity/survive, read skills, heartbeat and record outcomes; their total overhead remains unmeasured here.

## Next experiment and deployment gates

`bench/AB_PROTOCOL.md` and the offline-generated `bench/ab-design/manifest.json` specify a counterbalanced **48-run / 24-pair** bounded pilot: six artifact-producing tasks, two wordings and two repetitions, same Hermes/model/settings/tools, retrieval+whole-file versus full-index+whole-file. Inputs/hashes and seeded run order exist; no model runs occurred. A separate sliced-file arm and separately trained held-out warm-memory evaluation are required to attribute benefits correctly.

The design specifies hidden independent acceptance tests, blinded review, actual provider/cache receipts, tool failures, corrections, whole-task and component timing, isolation, request/time caps and a separately approved monetary cap. **A live runner adapter, executable graders and reviewed sandbox are not implemented or verified here.** Do not mistake the manifest for a completed live evaluation. No production identity/profile/services are needed for the proposed later pilot.

Before activation: independently verify security repairs in the exact review, bind user/session identity from trusted host metadata, exercise real concurrent lifecycle tests, preserve original transcripts on RAM failure, enforce approval/artifact integrity, and ensure fallback can discover the full corpus without oracle labels. Leave automatic installs, multi-user switching, replacement RAM, live triggers and service changes disabled until those gates pass. Retrieval alone is the smallest reversible hypothesis worth testing.

## Reproduction / saved artifacts

From this isolated directory, with the exact git object locally available:

```sh
# Fresh corpus only; preparer deliberately refuses existing destinations.
python bench/prepare-corpus.py /opt/Elevedenbot
node --test bench/path.test.mjs
node bench/run.mjs
node bench/cold-audit.mjs
python bench/capture-host-evidence.py
python bench/design-ab.py
```

For this already-prepared workspace, skip the first command. Use a scratch `TMPDIR` (the execution environment already points at `/root/.hermes/cache/scratch`); never point HERMES_HOME at a production home for later live experiments. Existing benchmark script has its original temp-state lifecycle; this repair deliberately does not refactor it. Bench evidence and the generated corpus/fixtures are local evaluation artifacts, not installed skills.

Unanswered: real-task success and correction rate; instruction/safety retention after slicing or paging; cache-adjusted billed cost; end-to-end latency including all hooks; repeated-task improvements under honest verified outcomes and held-out tasks; realistic installed-corpus gains; adversarial memory/identity behavior after other agents' repairs. No invented model results fill those gaps.
