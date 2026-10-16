"use strict";
const assert = require("assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const {
  createPlatform,
  syncBusiness,
} = require("../modules/platform/createPlatform");
const { digest } = require("../modules/platform/contracts");
const { calculate } = require("../modules/platform/tools");
const { estimate } = require("../modules/platform/providerRouter");
const { PrimaryBusinessBot } = require("../modules/business/primaryBot");
const { ProviderPool } = require("../modules/instances/providerPool");
const { installPlatformRoutes } = require("../modules/platform/routes");
const { AccessService } = require("../modules/access/accessService");
const express = require("express");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "platform-"));
let runtime;
const env = {
  SIM_A_KEY: "secret-a",
  SIM_B_KEY: "secret-b",
  SIM_C_KEY: "secret-c",
};
function boot(options = {}) {
  return createPlatform({ root, env, initialize: false, ...options });
}
function provider(
  id,
  price,
  capabilities = ["text", "code", "planning", "vision"],
) {
  return {
    id,
    adapter: "fake",
    model: id,
    capabilities,
    credentials: [
      {
        id: id + "-key",
        variable: "SIM_A_KEY",
        account: id + "-account",
        tenants: ["alpha", "beta", "system"],
      },
    ],
    pricing: Object.fromEntries(
      capabilities.map((c) => [c, { perRequest: price }]),
    ),
    version: "1",
  };
}
function bot(id, tenant = "alpha", extra = {}) {
  return {
    id,
    name: id,
    tenant,
    capabilities: ["text", "code", "math", "planning", "vision"],
    providers: ["cheap", "expensive"],
    tools: ["calculator"],
    jobBudgetUsd: 1,
    dailyBudgetUsd: 10,
    ...extra,
  };
}
const admin = { role: "admin", username: "admin" },
  owner = { role: "owner", username: "owner", instances: ["alpha"] };
(async () => {
  try {
    runtime = boot();
    const calls = [];
    let busy = 0,
      peak = 0;
    runtime.registry.registerAdapter("fake", {
      execute: async ({ provider, request, signal }) => {
        calls.push({
          id: provider.id,
          text: request.input.text,
          tenant: request.tenant,
          history: request.input.history,
          instructions: request.instructions,
        });
        busy++;
        peak = Math.max(peak, busy);
        try {
          await new Promise((resolve, reject) => {
            const timer = setTimeout(resolve, 12);
            signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                reject(Error("aborted"));
              },
              { once: true },
            );
          });
          return {
            text: provider.id + " answer " + request.input.text,
            costUsd: provider.pricing[request.capability].perRequest,
          };
        } finally {
          busy--;
        }
      },
    });
    runtime.registry.registerProvider(provider("cheap", 0.001));
    runtime.registry.registerProvider(provider("expensive", 0.1));
    runtime.registry.registerBot(bot("alpha"));
    runtime.registry.registerBot(bot("beta", "beta"));
    runtime.registry.registerBot(bot("worker"));
    runtime.registry.registerBot(bot("other", "beta"));
    assert.equal(calculate("-2^2"), -4);
    assert.equal(calculate("2^3^2"), 512);
    assert.equal(calculate("(12+8)*3"), 60);
    assert.throws(() => calculate("process.exit()"));
    assert.throws(() => calculate("1/0"));
    assert(
      estimate(
        { pricing: { text: { inputPerMillion: 1 } } },
        {
          capability: "text",
          input: { text: "short" },
          instructions: "x".repeat(10000),
        },
        0,
      ) > 0.006,
      "Private instructions must be included in the cost reservation",
    );
    let j = await runtime.run(owner, {
      botId: "alpha",
      capability: "math",
      input: { text: "(12+8)*3" },
    });
    assert.equal(j.output.text, "60");
    assert.equal(calls.length, 0);
    assert.equal(j.estimatedCostUsd, 0);
    j = await runtime.run(owner, { botId: "alpha", input: { text: "hello" } });
    assert.equal(j.status, "completed");
    assert.equal(calls.at(-1).id, "cheap");
    assert.equal(j.estimatedCostUsd, 0.001);
    await assert.rejects(
      runtime.run(owner, { botId: "beta", input: { text: "secret" } }),
      (e) => e.code === "access_denied",
    );
    assert.throws(
      () =>
        runtime.getJob(
          { role: "owner", username: "beta", instances: ["beta"] },
          j.id,
        ),
      (e) => e.code === "not_found",
    );
    const before = calls.length;
    j = await runtime.run(owner, {
      botId: "alpha",
      input: { text: "over budget" },
      options: { budgetUsd: 0.0001 },
    });
    assert.equal(j.status, "failed");
    assert.equal(j.error.code, "budget_exceeded");
    assert.equal(calls.length, before);
    runtime.registry.registerBot(bot("alpha", "alpha", { cacheTtlMs: 60000 }));
    const cached = await runtime.run(owner, {
      botId: "alpha",
      input: { text: "cache this" },
    });
    const after = calls.length;
    const hit = await runtime.run(owner, {
      botId: "alpha",
      input: { text: "cache this" },
    });
    assert.equal(calls.length, after);
    assert.equal(hit.estimatedCostUsd, 0);
    assert.equal(hit.output.steps.answer.cacheHit, true);
    runtime.store.put("health", digest("account:cheap-account"), {
      state: "rate_limited",
      retryAt: Date.now() + 60000,
    });
    runtime.store.put("health", digest("account:expensive-account"), {
      state: "rate_limited",
      retryAt: Date.now() + 60000,
    });
    const offlineHit = await runtime.run(owner, {
      botId: "alpha",
      input: { text: "cache this" },
    });
    assert.equal(offlineHit.status, "completed");
    assert.equal(
      offlineHit.output.steps.answer.cacheHit,
      true,
      "A scoped valid cache should survive a temporary provider outage",
    );
    assert.equal(calls.length, after);
    runtime.store.remove("health", digest("account:cheap-account"));
    runtime.store.remove("health", digest("account:expensive-account"));
    const concurrent = await Promise.all(
      Array.from({ length: 4 }, () =>
        runtime.run(owner, {
          botId: "alpha",
          input: { text: "same simultaneous task" },
        }),
      ),
    );
    assert(concurrent.every((j) => j.status === "completed"));
    assert.equal(
      calls.filter((c) => c.text === "same simultaneous task").length,
      1,
    );
    runtime.registry.registerBot(bot("beta", "beta", { cacheTtlMs: 60000 }));
    await runtime.run(admin, { botId: "beta", input: { text: "cache this" } });
    assert.equal(calls.length, after + 2, "No shared cache between businesses");
    const idem = {
      botId: "alpha",
      input: { text: "idempotent" },
      idempotencyKey: "unique",
    };
    const first = runtime.submit(owner, idem);
    const second = runtime.submit(owner, idem);
    assert.equal(first.id, second.id);
    await runtime.wait(owner, first.id);
    assert.throws(
      () => runtime.submit(owner, { ...idem, input: { text: "different" } }),
      (e) => e.code === "idempotency_conflict",
    );
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "alpha",
          steps: [
            {
              id: "delegate",
              botId: "worker",
              capability: "text",
              input: { text: "private" },
            },
          ],
        }),
      (e) => e.code === "collaboration_disabled",
    );
    runtime.registry.registerBot(
      bot("alpha", "alpha", {
        collaboration: true,
        delegates: ["worker", "other"],
      }),
    );
    j = await runtime.run(owner, {
      botId: "alpha",
      steps: [
        {
          id: "sum",
          botId: "worker",
          capability: "math",
          input: { text: "2+2" },
        },
        {
          id: "explain",
          botId: "alpha",
          capability: "text",
          input: { text: "Explain the calculation" },
          dependsOn: ["sum"],
        },
      ],
    });
    assert.equal(j.status, "completed");
    assert.equal(j.output.steps.sum.text, "4");
    assert.match(calls.at(-1).text, /Previous task results/);
    assert(runtime.jobs(owner).some((c) => c.parentJobId === j.id));
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "alpha",
          steps: [
            {
              id: "foreign",
              botId: "other",
              capability: "text",
              input: {
                text: "shared",
                history: [{ role: "user", text: "private history" }],
              },
            },
          ],
        }),
      (e) => e.code === "collaboration_scope",
    );
    runtime.store.put("grants", digest({ from: "alpha", to: "other" }), {
      enabled: true,
      allowBilling: true,
      capabilities: ["text"],
      fields: ["text"],
    });
    j = await runtime.run(owner, {
      botId: "alpha",
      steps: [
        {
          id: "foreign",
          botId: "other",
          capability: "text",
          input: {
            text: "approved packet",
            history: [{ role: "user", text: "private history" }],
          },
        },
      ],
    });
    assert.equal(j.status, "completed");
    assert.equal(calls.at(-1).history, undefined);
    assert.equal(calls.at(-1).tenant, "alpha");
    j = await runtime.run(owner, {
      botId: "alpha",
      steps: [
        {
          id: "foreign-team",
          botId: "other",
          capability: "text",
          steps: [
            {
              id: "inner",
              botId: "other",
              capability: "text",
              input: {
                text: "nested approved packet",
                history: [{ role: "user", text: "private nested history" }],
                customerSecret: "do not share",
              },
            },
          ],
        },
      ],
    });
    assert.equal(j.status, "completed");
    assert.equal(
      calls.at(-1).history,
      undefined,
      "Nested teams must retain the ancestor sharing restriction",
    );
    runtime.registry.registerBot(
      bot("small-root", "alpha", {
        maxSteps: 3,
        collaboration: true,
        delegates: ["worker"],
      }),
    );
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "small-root",
          steps: [
            {
              id: "team",
              botId: "worker",
              capability: "math",
              steps: [
                {
                  id: "one",
                  capability: "math",
                  botId: "worker",
                  input: { text: "1+1" },
                },
                {
                  id: "two",
                  capability: "math",
                  botId: "worker",
                  input: { text: "2+2" },
                },
                {
                  id: "three",
                  capability: "math",
                  botId: "worker",
                  input: { text: "3+3" },
                },
              ],
            },
          ],
        }),
      (error) => error.code === "step_limit",
      "A nested team cannot raise its root step allowance",
    );
    runtime.registry.registerBot(
      bot("small-team", "alpha", { maxSteps: 2, maxDepth: 0 }),
    );
    runtime.registry.registerBot(
      bot("large-root", "alpha", {
        maxSteps: 8,
        collaboration: true,
        delegates: ["small-team"],
      }),
    );
    const boundedTeam = await runtime.run(owner, {
      botId: "large-root",
      steps: [
        { id: "first", capability: "math", input: { text: "1+1" } },
        { id: "second", capability: "math", input: { text: "2+2" } },
        {
          id: "team",
          botId: "small-team",
          capability: "math",
          steps: [
            {
              id: "one",
              capability: "math",
              input: { text: "3+3" },
            },
            {
              id: "two",
              capability: "math",
              input: { text: "4+4" },
            },
          ],
        },
      ],
    });
    assert.equal(
      boundedTeam.status,
      "completed",
      "Each child limit must be relative to its own subtree",
    );
    assert.equal(boundedTeam.output.steps.team.text, "8");
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "alpha",
          steps: [
            { id: "a", capability: "text", dependsOn: ["b"] },
            { id: "b", capability: "text", dependsOn: ["a"] },
          ],
        }),
      (e) => e.code === "dependency_cycle",
    );
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "alpha",
          steps: [{ id: "bad", capability: "unknown" }],
        }),
      (e) => e.code === "unsupported_capability",
    );
    runtime.registry.registerTool({
      id: "danger",
      capabilities: ["text"],
      sideEffects: true,
      execute: async () => ({ text: "should not run" }),
    });
    runtime.registry.registerBot(
      bot("alpha", "alpha", { tools: ["calculator", "danger"] }),
    );
    assert.throws(
      () =>
        runtime.submit(owner, {
          botId: "alpha",
          steps: [{ id: "bad", capability: "text", toolId: "danger" }],
        }),
      (e) => e.code === "side_effect_workflow",
    );
    j = await runtime.run(owner, {
      botId: "alpha",
      capability: "code",
      input: { text: "Write a small function" },
    });
    assert.equal(j.output.artifacts.length, 1);
    const artifact = runtime.artifacts.read(j.output.artifacts[0].id);
    assert.equal(artifact.meta.tenant, "alpha");
    assert.match(artifact.data.toString(), /Write a small function/);
    assert.throws(
      () =>
        runtime.submit(admin, {
          botId: "beta",
          input: {
            text: "read",
            attachments: [{ artifactId: artifact.meta.id }],
          },
        }),
      (e) => e.code === "artifact_scope",
    );
    const imageCalls = [];
    runtime.registry.registerAdapter("media", {
      execute: async ({ request, artifacts }) => {
        imageCalls.push(request.capability);
        if (request.capability === "vision") {
          const part = artifacts.read(request.input.attachments[0].artifactId);
          assert.equal(part.data.toString(), "image bytes");
          return { text: "Observed supplied image", costUsd: 0.001 };
        }
        return {
          text: "Generated audio",
          artifacts: [
            {
              name: "voice.mp3",
              mime: "audio/mpeg",
              data: Buffer.from("sample audio"),
            },
          ],
          costUsd: 0.002,
        };
      },
    });
    runtime.registry.registerProvider({
      ...provider("media", 0.001, ["vision", "speech"]),
      adapter: "media",
    });
    runtime.registry.registerBot(
      bot("media", "alpha", {
        capabilities: ["vision", "speech"],
        providers: ["media"],
      }),
    );
    j = await runtime.run(owner, {
      botId: "media",
      capability: "vision",
      input: {
        text: "Analyse",
        attachments: [
          {
            mime: "image/png",
            name: "chart.png",
            base64: Buffer.from("image bytes").toString("base64"),
          },
        ],
      },
    });
    assert.equal(j.status, "completed");
    const savedInputs = runtime.store.list("artifacts").length;
    j = await runtime.run(owner, {
      botId: "media",
      capability: "vision",
      input: {
        text: "Transient customer image",
        attachments: [
          {
            mime: "image/png",
            name: "private.png",
            base64: Buffer.from("image bytes").toString("base64"),
          },
        ],
      },
      options: { ephemeralInputs: true },
    });
    assert.equal(j.status, "completed");
    assert.equal(
      runtime.store.list("artifacts").length,
      savedInputs,
      "Temporary customer analysis must not persist input bytes",
    );
    assert.equal(runtime.artifacts.transient.size, 0);
    assert.throws(
      () => runtime.artifacts.read(j.steps[0].input.attachments[0].artifactId),
      (e) => e.code === "not_found",
    );
    j = await runtime.run(owner, {
      botId: "media",
      capability: "speech",
      input: { text: "Speak" },
    });
    assert.equal(
      runtime.artifacts.read(j.output.artifacts[0].id).data.toString(),
      "sample audio",
    );
    // Planning is an optional call inside the same workflow budget, never a separate allowance.
    let planned = 0;
    runtime.registry.registerAdapter("planner", {
      execute: async ({ request }) => {
        planned++;
        return request.capability === "planning"
          ? {
              text: "plan",
              data: {
                steps: [
                  {
                    id: "local",
                    botId: "planner-bot",
                    capability: "math",
                    input: { text: "10*2" },
                  },
                ],
              },
              costUsd: 0.001,
            }
          : { text: "answer", costUsd: 0.001 };
      },
    });
    runtime.registry.registerProvider({
      ...provider("planner", 0.001),
      adapter: "planner",
    });
    runtime.registry.registerBot(
      bot("planner-bot", "alpha", { providers: ["planner"] }),
    );
    j = await runtime.run(owner, {
      botId: "planner-bot",
      input: { text: "multiply ten by two" },
      options: { planning: "ai" },
    });
    assert.equal(j.status, "completed");
    assert.equal(j.output.text, "20");
    assert.equal(planned, 1);
    assert.equal(j.estimatedCostUsd, 0.001);
    const { localContext } = require("../contextEngine");
    const local = localContext(
      [
        {
          role: "user",
          parts: [{ text: "I'm a beginner. Keep replies brief." }],
        },
      ],
      "Here is https://example.test",
    );
    assert.equal(local.persona_profile.experience_level, "beginner");
    assert.equal(local.persona_profile.communication_style, "brief");
    assert.equal(local.bot_move, "send_link");
    const missing = localContext(
      [
        {
          role: "user",
          parts: [{ text: "Mi only have food money. I live in Kingston." }],
        },
      ],
      "Hello",
    );
    assert.equal(missing.persona_profile.budget_tier, "unknown");
    assert.equal(missing.persona_profile.experience_level, "unknown");
    // Explicit fan-out stays inside one budget and joins before returning.
    busy = 0;
    peak = 0;
    j = await runtime.run(owner, {
      botId: "alpha",
      steps: [
        { id: "left", capability: "text", input: { text: "left" } },
        { id: "right", capability: "text", input: { text: "right" } },
      ],
      options: { parallelSteps: 2 },
    });
    assert.equal(j.status, "completed");
    assert.equal(peak, 2);
    assert.equal(Object.keys(j.output.steps).length, 2);
    assert.match(
      j.output.text,
      /right$/,
      "Output order follows the workflow definition",
    );
    let joined = false;
    runtime.registry.registerTool({
      id: "quick-failure",
      capabilities: ["text"],
      execute: async () => {
        throw new Error("Failed step");
      },
    });
    runtime.registry.registerTool({
      id: "slow-success",
      capabilities: ["text"],
      execute: async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        joined = true;
        return { text: "joined" };
      },
    });
    const beforeTools = runtime.registry.bot("alpha");
    runtime.registry.registerBot({
      ...beforeTools,
      tools: [...beforeTools.tools, "quick-failure", "slow-success"],
    });
    j = await runtime.run(owner, {
      botId: "alpha",
      steps: [
        { id: "failure", capability: "text", toolId: "quick-failure" },
        { id: "slow", capability: "text", toolId: "slow-success" },
      ],
      options: { parallelSteps: 2 },
    });
    assert.equal(j.status, "failed");
    assert.equal(
      joined,
      true,
      "A failed parallel step must not leave an orphan paid worker",
    );
    assert.equal(j.results.slow.text, "joined");
    runtime.registry.registerBot(beforeTools);
    const original = runtime.registry.bot("worker");
    runtime.registry.registerBot({
      ...original,
      instructions: "Updated worker",
      version: "2",
    });
    const revision = runtime.store
      .list("revisions")
      .filter((r) => r.target === "worker")
      .at(-1);
    assert(revision);
    runtime.registry.restore(revision.id);
    assert.equal(
      runtime.registry.bot("worker").instructions,
      original.instructions,
    );
    // Unknown pricing cannot masquerade as free.
    runtime.registry.registerProvider({
      ...provider("unpriced", 0.1),
      pricing: {},
    });
    runtime.registry.registerBot(
      bot("unpriced", "alpha", { providers: ["unpriced"] }),
    );
    j = await runtime.run(owner, {
      botId: "unpriced",
      input: { text: "hello" },
    });
    assert.equal(j.status, "failed");
    assert.equal(j.error.code, "providers_unavailable");
    assert.throws(
      () =>
        runtime.registry.registerProvider({
          ...provider("empty-price", 0),
          pricing: { text: {} },
        }),
      (e) => e.code === "invalid_price",
    );
    assert.throws(
      () =>
        runtime.registry.registerBot(
          bot("fractional", "alpha", { maxSteps: 2.5 }),
        ),
      (error) => error.code === "invalid_number",
    );
    runtime.registry.registerAdapter("empty-response", {
      execute: async () => ({ text: "", data: null }),
    });
    runtime.registry.registerProvider({
      ...provider("empty-response", 0.001),
      adapter: "empty-response",
    });
    runtime.registry.registerBot(
      bot("empty-response", "alpha", { providers: ["empty-response"] }),
    );
    const empty = await runtime.run(owner, {
      botId: "empty-response",
      input: { text: "Return something" },
    });
    assert.equal(empty.status, "failed");
    assert.equal(empty.error.code, "empty_result");
    assert.equal(
      Object.keys(runtime.budget.ledger().reservations).length,
      0,
      "An invalid provider response must still settle its reservation",
    );
    const defaultsRoot = path.join(root, "fresh-defaults");
    createPlatform({ root: defaultsRoot, env: {} });
    const fresh = createPlatform({
      root: defaultsRoot,
      env: {
        GEMINI_API_KEY: "fake-shared-key",
        GEMINI_API_KEY_2: "fake-shared-key",
        OPENAI_API_KEY: "fake-shared-key",
      },
    });
    const keyPool = fresh.registry.providers.get("shared-gemini").credentials;
    assert.equal(
      keyPool.length,
      2,
      "New environment bindings must be picked up after restarting",
    );
    assert.notEqual(
      keyPool[0].account,
      fresh.registry.providers.get("shared-openai").credentials[0].account,
      "Independent API services must not share automatic cooldown groups",
    );
    assert.equal(
      keyPool[0].account,
      keyPool[1].account,
      "Duplicate actual keys share cooldowns and concurrency",
    );
    const zero = syncBusiness(fresh, {
      id: "zero-budget",
      credentials: [],
      dailyBudgetUsd: 0,
    });
    assert.equal(zero.dailyBudgetUsd, 0);
    assert.equal(zero.jobBudgetUsd, 0);
    syncBusiness(fresh, {
      id: "fallback",
      credentials: [{ provider: "gemini", variable: "GEMINI_API_KEY" }],
      models: { gemini: "unavailable-model" },
    });
    const models = [];
    fresh.registry.registerAdapter("gemini", {
      execute: async ({ provider }) => {
        models.push(provider.model);
        if (provider.model === "unavailable-model")
          throw Object.assign(Error("model missing"), { status: 404 });
        return { text: "Fallback works", costUsd: 0 };
      },
    });
    const fallback = await fresh.complete(
      "business:fallback",
      { text: "hello" },
      { prefer: "gemini" },
    );
    assert.equal(fallback.text, "Fallback works");
    assert.deepEqual(models, ["unavailable-model", "gemini-flash-latest"]);
    let midnight = Date.parse("2026-10-10T23:59:59Z");
    const midnightRuntime = createPlatform({
      root: path.join(root, "midnight"),
      initialize: false,
      env: {},
      clock: () => midnight,
    });
    const crossing = midnightRuntime.budget.reserve({
      tenant: "alpha",
      bot: "alpha",
      rootJobId: "job-midnight",
      amount: 0.008,
      jobLimit: 0.01,
      botLimit: 1,
    });
    midnightRuntime.budget.settle(crossing, 0.008);
    midnight += 2000;
    assert.throws(
      () =>
        midnightRuntime.budget.reserve({
          tenant: "alpha",
          bot: "alpha",
          rootJobId: "job-midnight",
          amount: 0.004,
          jobLimit: 0.01,
          botLimit: 1,
        }),
      (error) => error.code === "budget_exceeded",
      "A workflow allowance must not reset at UTC midnight",
    );
    assert.equal(midnightRuntime.budget.workflowSpend("job-midnight"), 0.008);
    // Shared accounts throttle every key, rather than dodging a provider's quota.
    const failed = [];
    runtime.registry.registerAdapter("failing", {
      execute: async ({ credential }) => {
        failed.push(credential.id);
        throw Object.assign(Error("rate limit"), { status: 429 });
      },
    });
    runtime.registry.registerProvider({
      ...provider("limited", 0.001),
      adapter: "failing",
      credentials: [
        {
          id: "key-one",
          variable: "SIM_A_KEY",
          account: "one-account",
          tenants: ["alpha"],
        },
        {
          id: "key-two",
          variable: "SIM_B_KEY",
          account: "one-account",
          tenants: ["alpha"],
        },
      ],
    });
    runtime.registry.registerBot(
      bot("limited", "alpha", { providers: ["limited"] }),
    );
    j = await runtime.run(owner, {
      botId: "limited",
      input: { text: "rate limit" },
    });
    assert.equal(failed.length, 1);
    assert.equal(j.estimatedCostUsd, 0);
    // Cancellation does not send another provider request.
    runtime.registry.registerBot(bot("cancel", "alpha", { cacheTtlMs: 0 }));
    const cancel = runtime.submit(owner, {
      botId: "cancel",
      input: { text: "cancel" },
    });
    await new Promise((r) => setTimeout(r, 2));
    runtime.cancel(owner, cancel.id);
    j = await runtime.wait(owner, cancel.id);
    assert.equal(j.status, "cancelled");
    // Reserve atomically across simultaneous jobs; unknown outcomes remain charged.
    const limitBefore = calls.length;
    runtime.budget.globalLimit = runtime.budget.ledger().spent + 0.0013;
    const limited = await Promise.all([
      runtime.run(owner, {
        botId: "cancel",
        input: { text: "budget race one" },
      }),
      runtime.run(owner, {
        botId: "cancel",
        input: { text: "budget race two" },
      }),
    ]);
    assert.equal(limited.filter((j) => j.status === "completed").length, 1);
    assert.equal(calls.length, limitBefore + 1);
    runtime.budget.globalLimit = 10;
    const held = runtime.budget.reserve({
      tenant: "alpha",
      bot: "alpha",
      rootJobId: "job-recovery",
      amount: 0.005,
      jobLimit: 1,
      botLimit: 10,
    });
    runtime.store.put("jobs", "job-interrupted", {
      id: "job-interrupted",
      tenant: "alpha",
      status: "running",
      botId: "alpha",
      createdAt: new Date().toISOString(),
    });
    const oldSpend = runtime.budget.ledger().spent;
    const recovered = boot();
    assert.equal(
      recovered.store.get("jobs", "job-interrupted").status,
      "interrupted",
    );
    assert.equal(Object.keys(recovered.budget.ledger().reservations).length, 0);
    assert(recovered.budget.ledger().spent >= oldSpend + 0.005);
    assert.equal(recovered.store.get("jobs", cached.id).status, "completed");
    // Business compatibility bridge preserves the correct instructions and customer context.
    const captured = [];
    const stub = {
      registry: runtime.registry,
      complete: async (id, input, options) => {
        captured.push({ id, input, options });
        return {
          text: "Existing customer reply",
          tokens: 8,
          estimatedCostUsd: 0.001,
          provider: "fake",
        };
      },
      env,
    };
    const config = {
      id: "primary",
      label: "BURMONTE",
      playbook: "Burmonte facts only",
      credentials: [{ provider: "openai", variable: "SIM_A_KEY" }],
      models: { openai: "gpt-4o-mini" },
      dailyBudgetUsd: 5,
    };
    const primary = new PrimaryBusinessBot({
      platform: stub,
      getConfig: () => config,
      getInstructions: (chat) => "Private instructions for " + chat,
    });
    const result = await primary.reply(
      "Hello again",
      [{ role: "model", parts: [{ text: "Prior reply" }] }],
      "customer",
    );
    assert.equal(result, "Existing customer reply");
    assert.equal(captured.at(-1).id, "business:primary");
    assert.equal(captured.at(-1).input.history[0].role, "assistant");
    assert.match(
      captured.at(-1).options.instructions,
      /Private instructions for customer/,
    );
    const longHistory = Array.from({ length: 150 }, (_, index) => ({
      role: index % 2 ? "model" : "user",
      parts: [{ text: "Message " + index }],
    }));
    await primary.reply("Hello again", longHistory, "returning-customer");
    assert.equal(captured.at(-1).input.history.length, 40);
    assert.equal(captured.at(-1).input.history.at(-1).text, "Message 149");
    assert.equal(
      longHistory.length,
      150,
      "The prompt window must not erase stored history",
    );
    runtime.addModule(require("../plugins/platform/wordcount"));
    const document = await runtime.run(admin, {
      botId: "document-helper",
      capability: "document",
      input: { text: "One two three" },
    });
    assert.equal(document.output.data.words, 3);
    assert.equal(document.estimatedCostUsd, 0);
    const pool = new ProviderPool({ platform: stub });
    await pool.complete(
      {
        ...config,
        id: "alpha",
        customerProfile: {},
        priorHistoryStatus: "imported",
      },
      [],
      "Hello",
    );
    assert.equal(captured.at(-1).id, "business:alpha");
    assert.match(captured.at(-1).options.instructions, /imported/);
    // HTTP permissions, secret-free status, artifact ownership and admin configuration.
    const app = express();
    const access = new AccessService({
      file: path.join(root, "http-users.json"),
      env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: "http-admin", DASHBOARD_PASS: "test" },
    });
    access.upsert({
      username: "alpha-owner",
      password: "test",
      role: "owner",
      instances: ["alpha"],
    });
    access.install(app);
    installPlatformRoutes(app, runtime);
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    try {
      const base = "http://127.0.0.1:" + server.address().port;
      const login = await fetch(base + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "alpha-owner", password: "test" }),
      });
      const cookie = login.headers.get("set-cookie").split(";")[0],
        headers = {
          Cookie: cookie,
          "Content-Type": "application/json",
          "X-Eleveden-Request": "1",
        };
      assert.equal((await fetch(base + "/api/platform/catalogue")).status, 401);
      const catalogue = await (
        await fetch(base + "/api/platform/catalogue", { headers })
      ).json();
      assert(catalogue.bots.some((b) => b.tenant === "beta" && !b.accessible));
      assert(catalogue.bots.filter(b => b.accessible).every((b) => b.tenant === "alpha"));
      assert(catalogue.bots.every(b => !Object.hasOwn(b, "instructions") && !Object.hasOwn(b, "providers")));
      assert.deepEqual(catalogue.providers, []);
      assert.equal(
        (
          await fetch(base + "/api/platform/settings", {
            method: "PUT",
            headers,
            body: "{}",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(base + "/api/platform/jobs", {
            method: "POST",
            headers,
            body: JSON.stringify({ botId: "beta", input: { text: "no" } }),
          })
        ).status,
        403,
      );
      const foreign = runtime.artifacts.save({
        tenant: "beta",
        jobId: "job-beta",
        mime: "text/plain",
        data: "private",
      });
      assert.equal(
        (
          await fetch(base + "/api/platform/artifacts/" + foreign.id, {
            headers,
          })
        ).status,
        404,
      );
      const adminLogin = await fetch(base + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "http-admin", password: "test" }),
      });
      const adminHeaders = {
        ...headers,
        Cookie: adminLogin.headers.get("set-cookie").split(";")[0],
      };
      const evaluation = await (
        await fetch(base + "/api/platform/evaluations", {
          method: "POST",
          headers: adminHeaders,
          body: JSON.stringify({
            botId: "alpha",
            cases: [
              { capability: "math", input: { text: "2+2" }, equals: "4" },
            ],
          }),
        })
      ).json();
      assert.equal(evaluation.passed, true);
      assert.equal(evaluation.estimatedCostUsd, 0);
      assert.equal(
        (await fetch(base + "/api/platform/revisions", { headers })).status,
        403,
      );
      const report = JSON.stringify(runtime.router.status());
      assert(!report.includes("secret-a"));
      assert(!report.includes("secret-b"));
      assert.equal((await fetch(base + "/platform", { headers })).status, 200);
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
    console.log(
      "PASS: modular platform — cost-first routing, zero-call maths, scoped cache/coalescing, durable idempotency, collaboration grants, recursive workflows, multimodal artifacts, AI planning budget, cancellation, restart recovery, shared-account cooldowns, business compatibility and HTTP isolation.",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
