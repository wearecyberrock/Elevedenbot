# Configure and test collective workflows

The permanent ambition and a business scenario are in [Eden's superintelligence goal](EDEN-SUPERINTELLIGENCE-GOAL.md). This guide describes implemented local controls, not guaranteed model quality.

## Start with text

1. Start the existing application locally and sign in as administrator. Keep the existing data/session directories. `/platform` is the task workspace.
2. Configure at least one eligible text provider and assign it to the intended bot. Assign a second model if you want a different reviewer. Provider credentials reference private environment variable names, never literal keys in registry JSON. Pricing, tenant eligibility, job/daily budgets and provider timeouts are mandatory operational setup.
3. Assign the bot to the intended business owner/staff through the existing access controls. Owners and staff can use their assigned bot and permitted tools; only administrators configure providers and protected logic.
4. Select the bot, **Draft → review → revise → final check**, writer, reviewer, brief and acceptance criteria. **Check workflow setup** compiles and validates the plan without creating a job or calling a paid provider. A successful setup check does not verify live connectivity, credits or result quality.
5. Execute and inspect the result, step history and final review. **Needs review** retains draft downloads. It does not publish or email anything.

Compare/synthesize requires two to ten selected contributors and uses N+2 stages: proposals, synthesis and final check. The default bot step allowance is eight; ten proposals require `maxSteps` of at least twelve. The configured worker/provider concurrency determines how much parallelism occurs. A participant is a bot/provider pairing, not necessarily a different model.

## Creative media setup

The eight-stage creative skill needs an assigned bot with `text`, `image`, `speech`, `vision` and `video` capabilities, eligible providers for the first four, and `media-compose` in its tools. The initiating user's tool permissions must allow `media-compose`. Install **FFmpeg and FFprobe** in the server's PATH with H.264/AAC encoding support. Give the bot at least eight steps, sufficient output tokens for the script/verdict and a measured job budget. The skill defaults to a five-minute timeout; each provider and the renderer also has its own timeout.

The existing OpenAI adapter supports image and speech generation; configured vision-capable OpenAI/Gemini text models can inspect images. Model/API compatibility and current prices must be verified against the chosen provider. Provider definitions and credentials must include the correct capabilities and business tenant. The skill will not create provider records or invent prices. Image/speech/vision provider selection is automatic among eligible assigned providers unless an API request pins their IDs.

An administrator can inspect/update definitions through the existing `/platform` JSON configuration controls or authenticated `PUT /api/platform/providers/:providerId` and `PUT /api/platform/bots/:botId`. For generated business provider pools, use business settings or create a separate provider ID and explicitly assign it; do not overwrite the generated pool.

The local renderer accepts exactly one PNG/JPEG/WebP image and one MP3/WAV/OGG/M4A narration for assembly, or one MP4/WebM for trimming. It produces a square 640×640, 24 fps MP4, with a requested duration of 1–60 seconds and a 32 MB output limit. Assembly ends when the shorter input ends. Trimming accepts a start offset of 0–3600 seconds. It uses fixed arguments, restricted file protocols, private temporary files and no user-supplied shell command. This is bounded assembly/trimming, not a general editor or AI video generator.

Image review uses the actual generated image. Final package review uses script and metadata; preview the narration and video yourself before publishing. Packages containing media are always marked as requiring human media review even when model review approved them.

## Skill and artifact APIs

All routes use existing authentication, tenant guards and mutation protection (`X-Eleveden-Request: 1` for browser requests). Examples are request bodies, not unauthenticated endpoints:

```json
{
  "botId": "my-business-studio",
  "input": {"text": "Write a launch caption using the approved facts."},
  "criteria": "No invented prices. Clear call to action. At most 80 words.",
  "contributors": [{"botId": "my-business-studio", "providerId": "assigned-writer"}],
  "reviewer": {"botId": "my-business-studio", "providerId": "assigned-reviewer"},
  "options": {"budgetUsd": 0.10},
  "idempotencyKey": "island-launch-approved-brief-v1"
}
```

- `GET /api/platform/skills` lists built-in and trusted module skills.
- `GET /api/platform/collaborators?botId=...` lists allowed text bot/provider pairings without secrets.
- `POST /api/platform/skills/review-refine/plan` checks setup; `/jobs` submits it and returns HTTP 202. Substitute `compare-synthesize` or `creative-pack` as appropriate.
- `GET /api/platform/jobs/:id` reads status and steps. Cancellation remains `POST /api/platform/jobs/:id/cancel`.
- `GET /api/platform/jobs/:id/deliverables` returns the manifest, file links, review and model identity count.
- `GET /api/platform/jobs/:id/package` downloads a finished job's ZIP, including failed/rejected drafts. Limits are 64 files and 128 MB of artifact data. ZIP is stored without compression; download individual files if the package is too large.
- `GET /api/platform/artifacts/:id/preview` permits only the implemented safe media types; the normal artifact route downloads other formats as attachments.

For a creative request, `imageProviderId`, `speechProviderId`, `visualProviderId` and `durationSeconds` are optional top-level fields. Compare/synthesize accepts an optional `synthesizer` pairing. All pinned providers must already be assigned and eligible. No pinned-provider fallback silently changes the requested model.

Single generic `/jobs` workflows can use `role`, `providerId`, `json`, `deliver`, `requireApproval`, `inheritArtifacts` and `textFrom`. A reviewer must return `{ "approved": true, "issues": [], "summary": "..." }`; approved verdicts cannot contain unresolved issues. `textFrom` binds `text` or one `data.field` from a declared dependency. Cross-business grants must explicitly allow `text`, `data` and/or `attachments` for the intended handoff, plus the relevant capability and billing. Existing delegate assignment is still required.

## Compare against one model

As administrator, select a collective skill and use **Compare single model vs collective** with one to three text cases containing `equals` and/or `contains`. The API is `POST /api/platform/evaluations/compare` with the skill request fields plus `skillId`, optional `baselineProviderId`, and `cases`:

```json
[
  {"input": {"text": "Using the approved menu, state Friday's lunch price."}, "contains": "J$1,200"}
]
```

Use real approved facts instead of this illustrative price. The report persists baseline/collective job IDs, outputs, statuses, pass/fail, wins/regressions, estimated cost and duration. It makes real calls to configured providers when executed and consumes their budgets. Exact text/phrase matching can miss hallucinations or penalize equivalent answers; review examples yourself. Creative media quality requires separate human assessment rather than this text-only comparison.

## Add a trusted skill or local model

Existing local plugin manifests load modules exporting `register({registry,store,runtime,artifacts})`. A module can now register a bounded skill:

```js
module.exports.register = ({runtime}) => {
  runtime.registerSkill({
    id: 'business-summary',
    name: 'Business summary',
    description: 'Summarize an approved business packet.',
    build: ({root, input}) => [
      {id: 'summary', botId: root.id, capability: 'text', input}
    ]
  });
};
```

Skills appear in the task selector after reload. Their generated steps receive the same permission, budget, dependency and setup checks as built-ins. Trusted server modules have process privileges; do not install generated or unreviewed code automatically. Tools receive initiating `tenant` and `jobId` as well as input/bot/signal, and must enforce artifact ownership.

The existing Ollama adapter can connect to an administrator-configured local model server with explicit provider/model assignment and pricing. Install the model and server separately, choose a model suitable for the capability, and benchmark it. Configuring a provider does not download a model. Other open-source or specialized media systems need compatible trusted adapters.

## Local verification and pilot

`npm test` runs the 21-suite harness. `npm run test:collective` exercises pinned model roles, a ten-worker workflow, review rejection, data/artifact grants, setup preflight, actual fixture media rendering/trimming and ZIP/security behavior. `npm run test:collective-ui` checks task controls, live browser media previews, drafts, downloads, staff boundaries and portrait layout using Chromium. These checks use local fixtures, not paid services or client WhatsApp messages. FFmpeg/FFprobe, Python 3 for ZIP validation and Chromium are required for these integration/browser checks.

Complete the [Burmonte pilot scenarios](USER-SCENARIO-AND-TESTING.md) with the client next. Run a small authorized provider check before promising live creative workflows. Internet hosting, automatic email and cloud deployment are not part of this release.
