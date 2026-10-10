# ElevEden 2.0 — architecture and understanding sheet

This describes the original shared runtime. The 2.2 additions are [bounded collective workflows and organized media delivery](COLLECTIVE-WORKFLOWS.md), guided by [Eden's long-term collective superintelligence goal](EDEN-SUPERINTELLIGENCE-GOAL.md). `collaboration.js` compiles reusable skills, `mediaTools.js` renders bounded local video, and `deliverables.js` builds authorized manifests/ZIP downloads over the existing runtime and artifact store.

## What you are building

You want a collection of specialised bots that can keep gaining abilities as technology changes. A bot might serve a business on WhatsApp, write software, analyse markets, work with documents, generate images or speak. It can use one provider, several providers, local tools, or an explicitly configured team of other bots. A team can contain another team.

Eden coordinates this collection. Burmonte is one business in it, rather than the identity or memory of the whole platform. People, business facts, phone sessions, provider credentials and bot personalities have distinct ownership. Collaboration is a choice with a defined data packet and budget.

Your economic hypothesis is that a small suitable worker, plus selected specialists when useful, can outperform an expensive general bot for less money. This release implements the mechanism to test that hypothesis. It does not assume that adding more models automatically improves intelligence or reduces cost.

## Implemented boundaries

```mermaid
flowchart TD
    Hub[Sign-in and workspace hub] --> Eden[Eden platform console]
    Hub --> Burmonte[Burmonte business console]
    Hub --> Specialists[Chappa and Quantgent]
    Eden --> Jobs[Scoped jobs and explicit workflows]
    Burmonte --> Primary[Burmonte response module]
    Phones[Business phone instances] --> Pools[Business provider bridge]
    Primary --> Jobs
    Pools --> Jobs
    Specialists --> Helpers[Shared AI helpers]
    Helpers --> Jobs
    Jobs --> Local[Assigned local tools]
    Jobs --> Routing[Provider routing and budget reservations]
    Jobs --> Delegates[Opt-in bots and nested teams]
    Delegates --> Routing
    Routing --> Adapters[OpenAI-compatible, Gemini, Ollama, extension adapters]
    Jobs --> Persistence[Jobs, events, artifacts, configuration revisions]
```

| Component                | Responsibility                                                                                                  | Source                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Bot registry             | Identity, tenant, instructions, capabilities, tools, providers, delegates and limits                            | `modules/platform/registry.js`, `contracts.js`     |
| Job runtime              | Access checks, idempotency, queues, dependencies, nested teams, cancellation and results                        | `modules/platform/runtime.js`                      |
| Provider router          | Assigned credentials, capability/pricing checks, cost ordering, cooldowns, shared-account concurrency and cache | `modules/platform/providerRouter.js`               |
| Budgets                  | Reserve before a call; settle usage; account for uncertain outcomes and restart recovery                        | `modules/platform/budget.js`                       |
| Adapters                 | Translate one request/result contract into each provider’s API                                                  | `modules/platform/adapters.js`                     |
| Tools                    | Run explicitly assigned local operations without an AI call                                                     | `modules/platform/tools.js` and trusted extensions |
| Storage                  | Atomic per-record files and private artifact files; replaceable interfaces                                      | `modules/platform/fileStore.js`                    |
| Burmonte module          | Business instructions, returning-customer history and reply formatting                                          | `modules/business/primaryBot.js`                   |
| Existing-business bridge | Preserve instance playbooks, profiles, history and prompt IDs                                                   | `modules/instances/providerPool.js`                |
| Task/admin workspace     | Jobs, outputs, limits, bot/provider definitions, grants, evaluations and restore                                | `modules/platform/public/index.html`, `routes.js`  |

`index.js` remains the application composition root. The established primary WhatsApp transport, history import, delivery deduplication, handoffs and Socket.IO controls remain there while the response service is extracted. This preserves the working delivery path. The primary transport is a compatibility bridge, not a completed rewrite into independently deployed services.

## Eden and Burmonte separation

`/hub` shows all bots/tools to authenticated users. `/` opens the admin-only Eden platform workspace. `/burmonte` opens the original administrator business console with its own heading and tab preference. Both reuse the existing visual shell, light/dark theme and cinematic assets. Burmonte’s business tabs and customer KPIs stay in its console; Eden defaults to jobs and platform controls.

Owner/staff dashboards use guarded `/bots/<bot-id>/owner` and `/bots/<bot-id>/staff` routes. Chappa and Quantgent use independent tenants `chappa` and `quantgent`. Eden uses tenant `system`. Burmonte uses bot `business:primary`, tenant `primary`. Each additional phone business gets `business:<business-id>` with its own assigned credential bindings and playbook. Ordinary business jobs receive no other business’s history or keys. Owners can access only their assigned tenant jobs and artifacts; provider configuration and grants require an administrator.

The existing history import still loads available prior WhatsApp messages before the reply path. This release passes recent context and the customer-stated profile through the business bridge. Burmonte sends the latest 40 messages to the worker while preserving the stored archive and profile, so a long conversation does not fail the runtime's bounded history check. It does not fabricate missing history or reset existing customers. WhatsApp availability still determines which old messages can be imported.

## How a task executes

1. Resolve a registered bot and verify the person’s business access.
2. Validate capabilities, assigned tools/delegates, dependency cycles, step count, nesting and input limits.
3. Persist the job. A caller-supplied idempotency key returns the existing job for identical work; changed work under the same key is rejected.
4. Use an assigned local tool if it can handle the capability. Simple arithmetic uses the local calculator.
5. Otherwise select a configured, permitted and priced provider. Honour an explicit provider preference; without one, order by estimated cost and the configured quality threshold.
6. Reserve the call’s estimated cost against global, business, bot and shared workflow limits before sending it. Rotate eligible credentials or configured model/provider fallbacks on failure, with at most three attempts.
7. Persist step results and events. Dependent workers receive prior step outputs as reference data. Independent steps execute sequentially by default; explicit fan-out allows up to four together and joins them before the root job closes.
8. Return text, structured data and/or private artifact links. Generated code is an output file; the workflow does not execute it as a shell command.

The optional AI planner makes one paid planning call, inside the same workflow allowance, then returns a small constrained plan. The runtime validates the plan before executing workers. Direct execution is the default, so ordinary work does not buy an organiser call.

## Collaboration and recursion

A source bot must have `collaboration: true` and explicitly list a target in `delegates`. For a target in another tenant, an administrator must also enable a grant with allowed capabilities, shared fields and `allowBilling: true`.

Cross-business packets allow only selected `text`, `expression`, `attachments` and `durationSeconds` fields. Customer history is not a grantable field. Restrictions carry through nested teams, including a team delegating to itself internally. Results and artifacts remain scoped to the initiating business’s job. The target provider’s credentials fund its calls; the internal ledger charges the initiating workflow/business and counts the target bot’s daily usage. The billing grant makes this explicit.

Teams can declare nested `steps`, subject to depth and total-step limits. They cannot run unbounded conversations or recursively create unlimited work. Registered tools with external side effects are rejected by automatic workflows; existing administrator terminal and action controls remain explicit.

## Cost reduction that actually ships

- Local arithmetic makes zero provider calls. Local market observations use an assigned feed tool rather than asking an AI to invent a price.
- Routine customer persona/move tagging now uses conservative local rules. It extracts explicit statements and leaves missing facts unknown. `CONTEXT_TAGGING_MODE=ai` restores the paid extraction when needed.
- The first routine learning judge waits for three bot replies by default instead of immediately auditing every new conversation. Explicit forced reviews still run. `JUDGE_EVERY_BOT_REPLIES` changes the interval.
- Suitable registered bots can opt into a scoped result cache. Identical in-flight cacheable requests coalesce; a test with four simultaneous requests makes one provider call. Business conversations keep caching disabled by default.
- Cache identity includes tenant, bot definition, instructions, history/input and provider definitions. A definition change invalidates reuse. Media outputs are not cached by this router.
- SDK retries are disabled; the router owns the bounded attempts. Keys sharing an account share concurrency and quota/credit cooldowns. Automatically bound duplicate key values share an account identifier; configure a common account ID for different keys on the same account.
- Missing capability pricing blocks routing rather than treating an unknown API as free. Input reservations include instructions and output limits, plus a margin and declared media allowances. Unknown failures retain estimated charges; known rejected authentication/quota/rate/model requests settle at zero.

Default new-platform limits are $10/day globally, $5/day per business, $5/day per bot, $0.05/job, 1,024 output tokens, eight steps, depth three and four active root jobs. A caller can lower a job limit but cannot raise its bot allowance. Configure limits in the platform controls. Platform accounting uses UTC days.

Prices come from configured provider definitions or the existing price table. Legacy model-prefix fallbacks remain estimates. Gemini audio uses a declared conservative allowance of $0.03/minute plus $0.005/request by default, configurable with `PLATFORM_GEMINI_AUDIO_PRICE_PER_MINUTE`; this is not a verified provider tariff. Image/vision and speech providers need appropriate explicit prices. Actual provider billing can differ from token estimates, media allowances and reported usage. Provider-side spending limits remain the billing authority.

## Durability, privacy and scale

Jobs, idempotency records, definitions, grants, revisions, provider health, estimated ledgers and artifact metadata live under ignored `data/platform/`. File writes use temporary files, fsync and replacement. This implementation is for one Node application process; reservations are synchronous inside that process.

On restart, active jobs become `interrupted` and outstanding reservations are charged conservatively. Jobs are not automatically replayed, preventing duplicate paid requests and delivery. Completed jobs stay reviewable. Cancellation stops queued work and sends abort signals to active adapters.

Existing WhatsApp image/PDF/voice analysis uses transient input artifacts held in memory and released when the job ends. In particular, ID image analysis does not add an on-disk copy to the new platform store. General task uploads and generated output files remain private stored artifacts. The WhatsApp pipeline’s own approved receipt storage remains unchanged.

File-backed reads and startup recovery scan stored records. This is not an unlimited multi-host database or distributed queue. Before high-volume or multi-worker deployment, replace the storage/queue with transactional shared services and define retention, backup and deletion policies for job inputs, results and media. The factory accepts `storage` and `artifactStorage` replacements; current storage calls are synchronous.

More phone instances can be enabled with `MAX_ACTIVE_BUSINESS_PHONES` (default three, validated 1–32). Each phone still needs its own session, browser resources and actual connection. Increasing a limit does not create hosting capacity or authenticate a phone.

## Evolution and validation

Bot and provider edits save previous definitions. Administrators can restore a configuration in the platform workspace. Business playbooks and generated business pools are owned by the business settings and re-synchronised from that source; edit them there rather than trying to replace their generated definitions.

Evaluations run up to eight cases under one job budget, record the bot version, outputs and estimated spend, and compare `equals`/`contains` without a paid judge. This is a regression check, not a proof of general intelligence. Compare candidate models with representative tasks, human quality ratings, provider charges and latency before switching valuable workloads.

The release includes 18 passing automated suites plus separate Chromium checks for the original GUI, console separation, both themes, owner permissions, dynamic bot registration, mobile layout and zero-call tasks. Real SDKs are tested against local HTTP fixtures for text, stored-prompt vision/PDF, speech, transcription, image output, Gemini audio and Ollama. No paid live comparison or general intelligence benchmark was performed.

## Upgrade and rollback

Stop the server, back up the existing ignored runtime/session data, update the source, install the lockfile dependencies if needed, and start normally. No destructive history migration is part of this release. The platform store is added alongside existing business data. New credential values stay in private environment settings.

To roll back application code, stop the server and restore the previous release. Preserve the backup and new `data/platform/` for review; the older application does not depend on that new store. Configuration history restores definitions, not WhatsApp messages, provider charges, delivered replies or external actions.

Remaining live checks: reconnect the actual phones, exercise the intended APIs with working credit, verify market-feed availability in the deployment location, and measure costs/quality on realistic traffic. Publication to Git is separate from deploying and restarting your running server.

The current RBAC changes and specialist scope upgrade are documented in [the refactor review](EDEN-RBAC-REFACTOR.md).
