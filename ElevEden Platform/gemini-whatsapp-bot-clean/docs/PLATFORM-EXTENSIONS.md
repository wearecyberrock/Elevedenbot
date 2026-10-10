# Extend ElevEden without editing the application core

Version 2.2 adds [reusable collective skills, pinned models, review gates, media handoffs and ZIP delivery](COLLECTIVE-WORKFLOWS.md). Trusted modules can call `runtime.registerSkill(...)` in addition to registering tools/adapters/bots. The permanent direction is [Eden's collective superintelligence goal](EDEN-SUPERINTELLIGENCE-GOAL.md).

## Local catalog lifecycle

Use `/catalog` for normal creation and duplication. Categories are Business bots (`business_bot`), Software tools (`software_tool`, including Chappa/Quantgent and reusable functions), and Downloads (`download`). Open-source status and license are metadata rather than a fourth execution category.

Business creation uses the existing instance service. Configure its provider environment bindings and phone in `/instances`. Owner and staff views are generated automatically. Duplicates copy playbooks, tools, capability/workflow limits and voice settings; they reset credentials, stored prompt IDs, customer evidence, histories, phone sessions, teams, provider extras and cross-tenant delegates/grants. Selected templates persist under `business-templates` so assignments survive restarts. Never reuse an existing tenant ID for a new business.

Software application copies reuse the task workflow definition with a new tenant. Provider assignments, delegates and application workspace paths start empty. They do not clone a process-global Chappa terminal or Quantgent paper account; those remain administrator consoles. Existing functions can be copied by referencing their original `implementationId`; the code stays in the trusted module. Capability escalation, alias chains and weaker security flags are rejected. Missing implementations remain discoverable and cannot execute.

Downloads support streamed local packages up to 512 MB with SHA-256, version, OS, license, role and tenant permissions. No packages are fetched or run automatically. Upload replaces the published immutable blob; duplicate entries share its contents, with administrator-only access until assigned. Keep `data/platform/download-files` together with metadata during backups. Old unreferenced blobs can be removed during local maintenance after checking every download reference.

The hub discovers changes every five seconds while visible and on focus. Readiness is independent of permissions: Ready, Needs setup, Unavailable, Disabled or Not implemented. Configured provider credentials are not evidence of successful live connectivity.

## Register a bot

Open `/platform` as an administrator, expand **Bots and teams**, and use **New bot template**. A definition declares what the bot can do and which resources it can use:

```json
{
  "id": "research-assistant",
  "name": "Research Assistant",
  "tenant": "system",
  "version": "1",
  "capabilities": ["text", "math", "planning"],
  "instructions": "Use supplied evidence. State missing information.",
  "providers": ["shared-gemini", "shared-gemini-latest"],
  "tools": ["calculator"],
  "delegates": [],
  "collaboration": false,
  "dailyBudgetUsd": 1,
  "jobBudgetUsd": 0.02,
  "maxOutputTokens": 512,
  "maxSteps": 4,
  "maxDepth": 2,
  "cacheTtlMs": 60000
}
```

New bots appear in the hub and voice navigation after loading the page again. Say “open Research Assistant” after enabling Voice, or open its task workspace at `/platform?botId=research-assistant`. A local `workspace` path can point to a dedicated GUI instead. Names and aliases need to be distinct to avoid ambiguous voice matches.

Use the actual business ID as `tenant` for a business-owned specialist. Assign that business to the owner in Manage access. Credential bindings must permit that tenant, and the bot must explicitly list the provider. System credentials are not automatically granted to a new business.

Business bots are generated as `business:<id>`. Their playbook and identity come from administrator-managed business settings. Owner operational overrides are applied after synchronization. You can append capabilities, custom provider IDs, tools, delegates, voice metadata and workflow limits in the platform editor. Generated pools under `business:<id>:...` are read-only in that editor; create a separate custom provider ID instead.

## Add an API or rotate credentials

Set actual credentials in private environment settings. Provider definitions contain variable names only. Then register the provider in **Providers and credential pools**:

```json
{
  "id": "my-text-provider",
  "adapter": "openai",
  "model": "your-provider-model-id",
  "baseURL": "https://your-compatible-provider.example/v1",
  "capabilities": ["text", "code", "planning"],
  "credentials": [
    {
      "id": "key-a",
      "variable": "MY_AI_KEY_A",
      "account": "my-ai-account",
      "tenants": ["system"]
    },
    {
      "id": "key-b",
      "variable": "MY_AI_KEY_B",
      "account": "my-ai-account",
      "tenants": ["system"]
    }
  ],
  "pricing": {
    "text": { "inputPerMillion": 0.15, "outputPerMillion": 0.6 },
    "code": { "inputPerMillion": 0.15, "outputPerMillion": 0.6 },
    "planning": { "inputPerMillion": 0.15, "outputPerMillion": 0.6 }
  },
  "quality": 1,
  "maxConcurrent": 2,
  "timeoutMs": 30000,
  "version": "1"
}
```

The example prices are illustrative; replace them with the chosen provider’s current rates. Quality is an administrator’s routing threshold, not a measured benchmark. Add `my-text-provider` to the chosen bot’s `providers`. Restart after changing environment settings. Existing generated primary bindings still update when keys are entered through the legacy authenticated key controls; those controls do not grant a key to every new bot.

Different keys sharing quota or billing must share `account`. The router rotates eligible credentials and honours shared-account cooldowns, rather than treating a second key as a way around an account limit. No secrets belong in playbooks, bot instructions, provider JSON, logs or Git.

Built-in adapters are `openai` (native or compatible with `baseURL`), `gemini`, and `ollama`. An API with a different protocol needs an adapter module. Merely adding its URL does not make its request/response protocol compatible.

For an Ollama text model, use the `ollama` adapter, a reachable local `baseURL`, no credentials, and explicit zero token prices. API billing is zero for this adapter; hosting and hardware still have costs. The local adapter currently supports text/JSON, not image or audio input.

## Add media capabilities

The native OpenAI adapter supports text/code/math/planning, vision with image/PDF input, image output, speech output and transcription. Gemini supports text/JSON and supplied media, including transcription. Compatibility depends on the particular remote endpoint and model.

For speech, register a speech-capable model with `pricing.speech.perCharacter` or a suitable explicit `perRequest`, then add `speech` and its provider to the bot. `input.voice` selects a supported voice ID. Image generation needs an image-capable model and an explicit per-request allowance; it returns stored image bytes rather than a fabricated URL. Transcription needs an audio attachment, duration and priced transcription capability. Media inputs require a declared `perRequest` allowance.

Existing recorded Eden, Chappa and Quantgent intros and voice profile metadata remain under the original voice/boot system. A reference such as `voice: {"profile":"chappa"}` records identity; it does not clone the recorded voice or make an arbitrary provider reproduce it. Configure a supported matching voice through that provider’s adapter. The task runtime saves new speech/image output as scoped artifacts.

## Declare an economical workflow

For a local calculation followed by an explanation, submit this job from the explicit workflow editor or the authenticated API:

```json
{
  "botId": "eden",
  "steps": [
    {
      "id": "calculate",
      "botId": "eden",
      "capability": "math",
      "input": { "expression": "(12+8)*3" }
    },
    {
      "id": "explain",
      "botId": "eden",
      "capability": "text",
      "dependsOn": ["calculate"],
      "input": { "text": "Explain the result briefly." }
    }
  ],
  "options": { "budgetUsd": 0.02, "maxOutputTokens": 256, "parallelSteps": 1 },
  "idempotencyKey": "my-unique-request-id"
}
```

The calculator costs zero AI calls. The explanation uses a provider if configured. Both share the root allowance. Reuse the idempotency key only to retry exactly the same request.

To delegate, first set the source bot’s `collaboration` and `delegates`. Then a step can select a different `botId`. A nested `steps` array runs a team within that step, with the same root budget and inherited sharing limits:

```json
[
  {
    "id": "engineering",
    "botId": "chappa",
    "capability": "math",
    "steps": [
      {
        "id": "capacity",
        "botId": "chappa",
        "capability": "math",
        "input": { "expression": "12*4" }
      }
    ]
  },
  {
    "id": "assemble",
    "botId": "eden",
    "capability": "text",
    "dependsOn": ["engineering"],
    "input": { "text": "Describe the calculated capacity." }
  }
]
```

This requires Eden to enable and assign Chappa. Both are system bots, so no cross-tenant grant is needed. Cross-business delegation needs a separate grant:

```json
{
  "from": "eden",
  "to": "business:primary",
  "capabilities": ["text"],
  "fields": ["text"],
  "enabled": true,
  "allowBilling": true
}
```

Grant only the intended business packet. The example permits text and target-provider billing, not private customer history. Turn off the grant or remove the delegate to stop future sharing. Queued/running jobs revalidate steps, but already sent provider requests cannot be recalled.

## Install a trusted tool or adapter module

`plugins/platform/wordcount.js` is an included local-tool example. To enable it, set `config/platform/modules.json` to `["wordcount"]` and restart. Its Document Helper bot then appears in the hub and performs a document count without an AI provider. The release ships an empty manifest so existing behaviour does not change automatically.

A module exports `register({registry,store,runtime,artifacts})`. It can register a tool, adapter and bot without changing `index.js`. Only trusted server code should be installed: modules have server process privileges and must obey cancellation, output and cost contracts.

An adapter implements:

```js
registry.registerAdapter("my-api", {
  async execute({ provider, credential, apiKey, request, signal, artifacts }) {
    // Translate request.capability/input/instructions into the remote protocol.
    // Pass signal to network calls. Disable hidden SDK retries.
    // Return text/data, real usage, and optional actual output bytes.
    return {
      text: "Actual provider response",
      data: null,
      usage: { inputTokens: 20, outputTokens: 10 },
      artifacts: [],
    };
  },
});
```

Artifact output entries are `{name,mime,data:Buffer}`; the runtime stores them under the initiating tenant. Read input attachments through `artifacts.read(artifactId)` and enforce `request.tenant` ownership. Declare accurate pricing in the provider definition. Returning an unjustified `costUsd:0` defeats accounting; it is intended for known local/free operations, not missing usage.

Tools declare `id`, `capabilities`, `sideEffects` and `execute({input,bot,signal})`. A tool must be assigned in the bot’s `tools`. Automatic workflows accept tools without external side effects; generated commands are not executed. The sample uses deterministic text operations.

## Check, compare and restore

In **Check a bot and restore configuration**, select a bot and run cases such as:

```json
[
  { "capability": "math", "input": { "text": "2+2" }, "equals": "4" },
  { "capability": "math", "input": { "text": "(12+8)*3" }, "equals": "60" }
]
```

Those cases use no AI calls. Provider cases use one shared budget and record the bot version. Use `contains` for a simple text assertion. This checks specified outcomes; assess real answer quality separately.

Bot/provider updates save previous definitions. The same controls restore a selected revision. Restore is itself recorded, allowing reversal. Business settings remain the source of generated business facts and pools. Configuration restore does not undo provider charges or external messages.

## API surface and storage replacement

Authenticated routes are under `/api/platform`: `GET catalogue/status/jobs`, `POST jobs`, `GET jobs/:id`, `POST jobs/:id/cancel`, and `GET artifacts/:id`. Job submission returns HTTP 202; poll the saved job for completion. Results include structured step output and estimated cost. Administrator routes include bot/provider `PUT`, settings, pause, grants, evaluations and revision restore. Mutations use the existing session authentication and `X-Eleveden-Request: 1` protection.

To embed the runtime, use `createPlatform({root,env})`, then `runtime.run(actor,request)` or the trusted internal `runtime.complete(botId,input,options)`. Internal completion is not an unauthenticated HTTP endpoint. `initialize:false` permits isolated tests or custom registrations.

The factory also accepts synchronous `storage` (`get`, `put`, `list`, `remove`) and `artifactStorage` (`save`, `read`, optional `releaseJob`). The stock artifact store needs a file-store root; supply both replacements for another backend. Multi-process transactional reservations, distributed queues, retention and outbound delivery are additional infrastructure work, not enabled by swapping an interface alone.
