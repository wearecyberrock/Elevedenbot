# ElevEden 2.0.0 — modular foundation

Eden and Burmonte previously shared one console identity and inline response/provider logic. Eden now opens the platform workspace at `/`, while Burmonte opens its business console at `/burmonte`. The original visual shell, light/dark theme, business controls, customer history, owner Business desk, voice profiles and three cinematic intros remain available.

This release adds a shared runtime that organises specialised bots, APIs and local tools under explicit tenant permissions and estimated cost limits. Bots can be independent workers or opt-in nested teams. Existing WhatsApp delivery, handoffs and deduplication continue through compatibility bridges.

## Delivered

- Registered bot, provider, credential, adapter and tool contracts; new bots appear in the hub and voice navigation.
- Persistent jobs, event histories, scoped artifacts, idempotent submission, cancellation and restart interruption without automatic paid replay.
- Capability/price-aware routing, credential rotation, model/provider fallbacks, persisted cooldowns and shared-account concurrency. Automatically grouped accounts are distinct per API service.
- Local calculator and live-feed tool; text/code/vision, speech, transcription and image-output adapter paths, with explicit provider/model/pricing configuration.
- Opt-in result caching and identical-request coalescing. Business conversations keep caching disabled by default.
- Global, business, bot and root-workflow budget reservations before requests; bounded retries and output tokens; workflow limits preserved across midnight.
- Explicit collaboration grants, inherited packet restrictions through nested teams, dependencies and bounded parallel execution.
- Administrator bot/provider editors, limits, pause/resume, sharing grants, expected-output evaluations and configuration restore.
- Burmonte response extraction, primary/instance/AI-helper bridges and an optional trusted local Document Helper module.
- Local routine context tagging and less frequent routine learning audits, removing unnecessary paid calls while keeping explicit review controls.

Read the [architecture and understanding sheet](docs/PLATFORM-ARCHITECTURE.md) and [extension guide](docs/PLATFORM-EXTENSIONS.md) for the exact boundaries, defaults, setup and remaining work.

## Verified

All **18 master suites passed** with external API keys removed. Coverage includes existing customers and prior-history import, selected WhatsApp admin numbers, staff handoffs, business isolation, ordered/deduplicated sends, queues, learning approval, guardrails, Chappa and paper trading.

New checks verify budgets before calls, concurrent reservations, uncertain charges/recovery, cross-business and nested sharing, provider/service cooldown separation, model fallback, restart key discovery, cache isolation/outage reuse, zero-call arithmetic, code/media artifacts, cancellation, configuration revisions, optional planning and local extensions. A complete cold start exercises the actual application, authenticated platform API, distinct Eden/Burmonte entries and a real zero-cost calculation.

Real SDKs are exercised against local HTTP fixtures for native/compatible text, stored-prompt vision/PDF, speech bytes, multipart transcription, image generation, Gemini audio JSON and Ollama. These protocol checks send no external provider requests.

Three separate Chromium suites passed: the platform/console GUI, pre-credential sign-in/hub/voice navigation, and all three existing intros. Both themes, mobile overflow, separate tab preferences, owner access, dynamic bot registration and local task/evaluation forms were checked. Screenshots use isolated fixtures, with phones disconnected; they are appearance evidence, not a live connection report.

## Cost evidence and rating

The arithmetic and local document examples use **zero AI calls**. Four simultaneous identical cacheable requests use **one call instead of four** in the controlled test. Routine tagging now uses **zero calls** instead of a paid extraction on each reply. These are measured mechanisms, not an estimate of total monthly savings.

My design assessment is **8/10 for a modular single-server foundation**. The meaningful improvement is that bot identity, provider selection, job organisation and business context now have explicit contracts and tests. Distributed scaling, long-term retention and representative live cost/quality benchmarking remain work before calling this a mature multi-host platform. No claim of general superintelligence or provider quality superiority is made.

## Review the GUI

- [Eden platform — light](docs/previews/eden-platform-2-light.png) / [dark](docs/previews/eden-platform-2-dark.png)
- [Burmonte original console — light](docs/previews/burmonte-console-2-light.png) / [dark](docs/previews/burmonte-console-2-dark.png)
- [Workspace hub](docs/previews/workspace-hub-2.png)
- [Task result](docs/previews/platform-result-2.png) / [mobile task workspace](docs/previews/platform-mobile-2.png)

## Rollout boundary

The code is versioned **2.0.0**. Publishing it to GitHub does not restart or update the running server. Preserve existing ignored business/session data when updating. The new `data/platform/` is additional runtime storage; existing histories are not destructively migrated.

The stock store and queue support one application process. Before multi-host deployment, add transactional shared storage/queue services and retention policies. Prices and spend remain estimates; check real provider tariffs and billing controls. Live validation still needs working provider credit, actual phone connections, deployment-location feed availability and representative workload comparisons. The primary WhatsApp transport remains in the application composition root behind the extracted response module.
