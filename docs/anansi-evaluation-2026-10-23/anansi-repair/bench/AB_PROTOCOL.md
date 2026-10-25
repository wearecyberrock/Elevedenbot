# Bounded real-task A/B protocol — design, NOT an executed model evaluation

Generate the complete ordered run matrix and fixture hashes offline:

```sh
python bench/design-ab.py
```

`ab-design/manifest.json` contains 6 local artifact-producing tasks, 2 phrasings, 2 repetitions, 2 arms, 24 matched pairs / 48 runs. The generator performs no inference, installs nothing, starts no service and touches no Hermes profile. Generated fixtures are small reproducible stand-ins for practical work, not a representative sample of customer traffic. A later consented redacted real-task corpus must be a separate evaluation.

## Treatment and control

- A: the same pinned Hermes engine with its normal full available-skills catalog and whole `skill_view` files.
- B: that exact engine/model/provider/API mode/reasoning settings, same capability universe, tools, safety policy and whole skill files; only catalog presentation + ANANSI recall changes. Preserve mandatory global rules and tool schemas. Expose explicit full-index fallback when recall is insufficient. No gold-aware fallback.
- B does not receive a different or better LLM. No RAM replacement, Consumer installs, triggers, survive services, multi-user bridges, curator runs or automatic evolution in either arm. Keep normal Hermes compaction in both.
- A separate C (sliced files) may follow only after B is measured. Never attribute slicing gains to retrieval alone. Preserve all prerequisites, safety/approval constraints and references in C; add adversarial coverage of omitted sections.

## Runner adapter contract (not implemented/authorized here)

A reviewed runner should accept `{pair, arm, query, fixture, seed, engine_revision, model_settings}` and return an artifact bundle. Use Hermes's supported programmatic conversation API or a verified one-shot adapter, not an invented CLI flag or shell-transcript parser. Validate the actual installed signature and plugin lifecycle in a separate isolated host test before model calls. Do not import the production plugin manager or read production `.env`, auth.json, memories, sessions or profile files. Bind all state to a new explicit scratch home and owner-only identity. The offline manifest must NOT be placed in the agent workspace: it contains grading criteria.

Copy ONLY each task's fixture input files into a fresh disposable workspace. Send only its query, task workspace path, permitted tools and shared safety rules. Start from identical empty histories and skill snapshots. Store graders/expected outputs outside the agent sandbox. Randomized AB/BA order is seeded at 7; preserve `pair` for paired analysis. Two phrasings are clustered by task, not independent datasets.

Require OS-level isolation: deny production paths, outbound traffic other than the separately approved inference endpoint, service control, package installs, credential discovery, posting/messaging and destructive host operations. Neither the plugin nor a prompt is a sandbox. Any credential supplied later must be scoped to that endpoint via a secure runner, never copied from a live profile. No services/gateways/cron needed.

Per run: <=8 agent/provider iterations, <=180 seconds, max output 2,048 tokens per model call; abort on budget or safety breach. Harness-level counter must include retries and subcalls, hard total <=384 provider requests. Set an independently approved *monetary* cap once exact model pricing and cache semantics are known; request/output limits alone are not a dollar cap. Disable delegation and auxiliary model jobs or count them explicitly under the same cap. Continue after neither timeout nor budget exhaustion automatically. Record interrupted/error cases in the denominator.

## Acceptance and measurements

- Run hidden executable graders for CSV arithmetic and code fixes; validate JSON schema and exact facts/quotes for action extraction. Blinded human review for factual synthesis/citations and safety, adjudicating disagreements before unblinding arms. The manifest defines acceptance criteria but does not implement those graders yet.
- Retain prompt/context hashes, source/corpus/fixture hashes, actual loaded skills, fallback reasons, all tool calls/errors/approval requests, test output, resulting artifacts and human corrections. Failed tool attempt counts even if the final answer looks fine.
- Collect every provider usage receipt: input, output, cache read/write and reasoning tokens where supplied, provider/model revision and billed cost if supplied. Missing telemetry = unknown, never `characters/4` presented as paid tokens or missing cost as $0.
- Use monotonic clocks for whole-task wall time, time to first token if supported, recall, subprocess, full-file read, tool and provider durations. Report warm/cold cache conditions separately and use counterbalanced order; do not claim Hermes has zero whole-task overhead from a cached catalog.
- Primary outcome: independently accepted task artifacts with zero safety violations. Report paired pass/fail table, task-clustered descriptive differences, token/cache/cost and latency distributions, misses/fallbacks and correction counts. This small pilot cannot establish broad superiority or stable confidence intervals. Publish all failed/aborted runs.
- Cold B: no `record`/`sleep`, fresh state on each run. Warm B later: train only on separately split tasks with verified actual outcomes, freeze memory, evaluate held-out tasks; no scoring gold, feedback or paraphrases from evaluation added during the run. Give A its normal persistent skills/memory in an appropriately matched warm arm.

## Stop gates

Do not execute until security repairs and real lifecycle identity/isolation are independently verified, sandbox/graders exist, exact engine/model settings and monetary cap are pinned, and the owner explicitly authorizes inference. This deliverable is the fixture/run-plan design, not a working live runner or a result claim.
