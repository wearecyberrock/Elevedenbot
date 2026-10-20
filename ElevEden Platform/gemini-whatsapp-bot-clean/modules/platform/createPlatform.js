"use strict";
const path = require("path"),
  fs = require("fs");
const { FileStore, ArtifactStore } = require("./fileStore");
const { Registry } = require("./registry");
const { BudgetService } = require("./budget");
const { ProviderRouter } = require("./providerRouter");
const { PlatformRuntime } = require("./runtime");
const { registerAdapters } = require("./adapters");
const { registerLocalTools } = require("./tools");
const { applyOperations } = require("./botOperations");
const { assert, digest, finite, integer } = require("./contracts");
function credentialAccount(env, variable, family) {
  return (
    "account-" +
    digest({ family, key: String(env[variable] || variable) }).slice(0, 16)
  );
}
function createPlatform({
  root = path.join(__dirname, "../../data/platform"),
  env = process.env,
  clock = Date.now,
  maxConcurrent = 4,
  initialize = true,
  storage,
  artifactStorage,
} = {}) {
  const store = storage || new FileStore(root),
    artifacts = artifactStorage || new ArtifactStore(store),
    registry = new Registry(store);
  registerAdapters(registry);
  registerLocalTools(registry);
  // Discover every Chappa tool without exposing command templates or executing it.
  const toolsDir = path.join(__dirname, "../chappa-bot/tools");
  const { validateToolDefinition } = require("../chappa-bot/loader");
  for (const filename of fs.readdirSync(toolsDir).filter(f => f.endsWith(".json"))) {
    const tool = JSON.parse(fs.readFileSync(path.join(toolsDir, filename), "utf8"));
    if (validateToolDefinition(tool).valid) registry.registerTool({
      id: "chappa:" + tool.id, name: tool.name, description: tool.description,
      capabilities: ["code"], sideEffects: true, adminOnly: true,
      workspace: "/chappa/", binary:tool.binary, category:"software_tool", implemented:true, execute: async () => { throw new Error("Use Chappa's explicit execution controls"); },
    });
  }
  const settings = store.get("settings", "platform", {
    dailyBudgetUsd: Number(env.PLATFORM_DAILY_BUDGET_USD || 10),
    tenantBudgetUsd: Number(env.PLATFORM_TENANT_BUDGET_USD || 5),
    maxConcurrent: Number(env.PLATFORM_MAX_CONCURRENT || maxConcurrent),
  });
  const budget = new BudgetService(store, { ...settings, clock }),
    router = new ProviderRouter({
      registry,
      store,
      budget,
      artifacts,
      clock,
      env,
    });
  const runtime = new PlatformRuntime({
    registry,
    store,
    budget,
    router,
    artifacts,
    maxConcurrent: settings.maxConcurrent,
  });
  runtime.env = env;
  require("./collaboration").initializeSkills(runtime);
  require("./mediaTools").registerMediaTools(runtime);
  runtime.configure = settings;
  runtime.paused = settings.paused === true;
  runtime.maxConcurrent = integer(settings.maxConcurrent, 4, 1, 32);
  runtime.complete = async (botId, input, options = {}) => {
    const job = await runtime.run(
      { role: "admin", username: "internal" },
      {
        botId,
        capability: options.capability || "text",
        input,
        contextInstructions: options.instructions,
        options,
      },
    );
    if (job.status !== "completed") {
      const { PlatformError } = require("./contracts");
      const error = new PlatformError(
        job.error?.code || "failed",
        job.error?.message || "Task failed.",
        503,
      );
      // Attribute fallback accounting to the actual workflow, never caller input
      // or provider-supplied error metadata. Consumers can verify the stored job.
      error.jobId = job.id;
      error.rootJobId = job.rootJobId;
      throw error;
    }
    const result = Object.values(job.output.steps).at(-1);
    return {
      ...result,
      jobId: job.id,
      estimatedCostUsd: job.estimatedCostUsd,
      tokens:
        (result.usage?.inputTokens || 0) + (result.usage?.outputTokens || 0),
    };
  };
  runtime.addModule = (module) => {
    assert(
      module && typeof module.register === "function",
      "invalid_module",
      "A platform module must export register.",
    );
    module.register({ registry, store, runtime, artifacts });
  };
  if (initialize) installDefaults(runtime);
  require("../catalog/catalogService").loadTools(runtime);
  for (const bot of registry.bots.values()) applyOperations(runtime, bot);
  return runtime;
}
function installDefaults(runtime) {
  const { registry, env } = runtime;
  const prices = require("../../usage_prices.json");
  const keyNames = Object.keys(env).filter(
    (n) =>
      /^(?:GEMINI_API_KEY(?:_\d+)?|BOT_OPENAI_API_KE(?:Y)?|OPENAI_API_KEY|OPENROUTER_API_KEY)$/.test(
        n,
      ) && env[n],
  );
  const bindings = keyNames.map((variable) => ({
    id: "credential-" + digest(variable).slice(0, 16),
    variable,
    account: credentialAccount(
      env,
      variable,
      /GEMINI/.test(variable)
        ? "gemini"
        : variable === "OPENROUTER_API_KEY" ||
            String(env[variable]).startsWith("sk-or-")
          ? "openrouter"
          : "openai",
    ),
    tenants: ["system", "primary", "chappa", "quantgent"],
  }));
  const openai = bindings.filter(
    (b) =>
      /OPENAI/.test(b.variable) &&
      !String(env[b.variable]).startsWith("sk-or-"),
  );
  const gemini = bindings.filter((b) => /GEMINI/.test(b.variable));
  const define = (id, adapter, model, credentials) => {
    const table = prices[adapter] || {},
      prefix = Object.keys(table)
        .filter((k) => !k.startsWith("_") && model.startsWith(k))
        .sort((a, b) => b.length - a.length)[0],
      rates = table[prefix || "_default"];
    if (!rates || !Number.isFinite(rates.in) || !Number.isFinite(rates.out))
      return;
    const unit = { inputPerMillion: rates.in, outputPerMillion: rates.out };
    const existing = registry.providers.get(id);
    if (existing?.adapter === adapter) {
      const merged = [
        ...existing.credentials,
        ...credentials.filter(
          (c) =>
            !existing.credentials.some((old) => old.variable === c.variable),
        ),
      ];
      registry.registerProvider(
        { ...existing, credentials: merged },
        { persist: false },
      );
    } else if (!existing)
      registry.registerProvider({
        id,
        adapter,
        model,
        credentials,
        capabilities: [
          "text",
          "code",
          "math",
          "planning",
          "vision",
          ...(adapter === "gemini" ? ["transcription"] : []),
        ],
        pricing: {
          text: unit,
          code: unit,
          math: unit,
          planning: unit,
          vision: { ...unit, perRequest: 0.005 },
          ...(adapter === "gemini"
            ? {
                transcription: {
                  perRequest: 0.005,
                  perMinute: finite(
                    env.PLATFORM_GEMINI_AUDIO_PRICE_PER_MINUTE,
                    0.03,
                  ),
                },
              }
            : {}),
        },
      });
  };
  define("shared-openai", "openai", env.SCORING_MODEL || "gpt-4o-mini", openai);
  define(
    "shared-gemini",
    "gemini",
    env.GEMINI_MODEL || "gemini-3.8-flash",
    gemini,
  );
  define("shared-gemini-latest", "gemini", "gemini-flash-latest", gemini);
  const transcriptionModel = env.TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe";
  const transcriptionPrice = prices.openai[transcriptionModel]?.perMinute;
  if (transcriptionPrice && !registry.providers.has("shared-transcription"))
    registry.registerProvider({
      id: "shared-transcription",
      adapter: "openai",
      model: transcriptionModel,
      credentials: openai,
      capabilities: ["transcription"],
      pricing: {
        transcription: { perMinute: transcriptionPrice, perRequest: 0 },
      },
    });
  else if (registry.providers.has("shared-transcription")) {
    const current = registry.providers.get("shared-transcription");
    if (current.adapter === "openai")
      registry.registerProvider(
        {
          ...current,
          credentials: [
            ...current.credentials,
            ...openai.filter(
              (c) =>
                !current.credentials.some((old) => old.variable === c.variable),
            ),
          ],
        },
        { persist: false },
      );
  }
  const openrouter = bindings.filter(
    (b) =>
      b.variable === "OPENROUTER_API_KEY" ||
      String(env[b.variable]).startsWith("sk-or-"),
  );
  if (
    openrouter.length &&
    env.PLATFORM_OPENROUTER_MODEL &&
    !registry.providers.has("shared-openrouter")
  ) {
    const rate = {
      inputPerMillion: Number(env.PLATFORM_OPENROUTER_INPUT_PRICE),
      outputPerMillion: Number(env.PLATFORM_OPENROUTER_OUTPUT_PRICE),
    };
    if (Object.values(rate).every(Number.isFinite))
      registry.registerProvider({
        id: "shared-openrouter",
        adapter: "openai",
        baseURL: "https://openrouter.ai/api/v1",
        model: env.PLATFORM_OPENROUTER_MODEL,
        credentials: openrouter,
        capabilities: ["text", "code", "math", "planning"],
        pricing: { text: rate, code: rate, math: rate, planning: rate },
      });
  }
  registry.registerTool({
    id: "market-data",
    name: "Market observations",
    capabilities: ["market"],
    sideEffects: false,
    execute: async ({ input }) => {
      const tokens = String(input.text || "")
        .trim()
        .split(/\s+/);
      const data =
        await require("../quantgent/quantgentEngine").fetchMarketData(
          input.symbol || tokens[0],
          input.timeframe || tokens[1] || "1h",
        );
      return {
        text: data.available ? JSON.stringify(data, null, 2) : data.reason,
        data,
        costUsd: 0,
      };
    },
  });
  const definitions = [
    {
      id: "eden",
      name: "Eden",
      tenant: "system",
      capabilities: [
        "text",
        "code",
        "math",
        "planning",
        "vision",
        "transcription",
      ],
      providers: [
        "shared-openai",
        "shared-gemini",
        "shared-gemini-latest",
        "shared-openrouter",
        "shared-transcription",
      ],
      tools: ["calculator"],
      delegates: [],
      collaboration: false,
      workspace: "/",
      instructions:
        "You are Eden, an AI orchestrator. Complete work economically. State missing information and do not claim actions were executed without tool evidence.",
      cacheTtlMs: 300000,
    },
    {
      id: "chappa",
      name: "Chappa",
      tenant: "chappa",
      capabilities: ["text", "code", "math", "planning", "vision"],
      providers: ["shared-gemini", "shared-gemini-latest"],
      tools: ["calculator"],
      workspace: "/chappa/",
      instructions:
        "You are Chappa, a software and security engineering specialist. Explain commands and evidence accurately. Generated code is an artifact, not automatically executed.",
      cacheTtlMs: 300000,
      voice: { profile: "chappa" },
    },
    {
      id: "quantgent",
      name: "Quantgent",
      tenant: "quantgent",
      capabilities: ["text", "math", "planning", "vision", "market"],
      providers: ["shared-gemini", "shared-gemini-latest"],
      tools: ["calculator", "market-data"],
      workspace: "/quantgent/",
      instructions:
        "You are Quantgent. Analyse supplied market evidence and distinguish observations from assumptions. Do not invent live prices, calibrated probabilities or executed trades. Keep execution in the existing paper desk.",
      voice: { profile: "quantgent" },
    },
  ];
  // Idempotently detach legacy specialist records, preserving their custom settings.
  for (const bot of definitions) {
    const old = registry.bots.get(bot.id);
    if (!old) registry.registerBot(bot);
    else if (["chappa", "quantgent"].includes(bot.id) && old.tenant === "system")
      registry.registerBot({ ...old, tenant: bot.id });
  }
  // Existing shared pools retain their account identity and quota; only the two
  // extracted specialists receive the scopes they previously had through system.
  if (!runtime.store.get("settings", "specialist-scopes-v1")) {
    for (const p of registry.providers.values()) if (p.id.startsWith("shared-"))
      registry.registerProvider({ ...p, credentials: p.credentials.map(c => ({
        ...c, tenants: c.tenants.includes("system")
          ? [...new Set([...c.tenants, "chappa", "quantgent"])] : c.tenants,
      })) });
    runtime.store.put("settings", "specialist-scopes-v1", { completed: true });
  }
  const manifest = path.join(__dirname, "../../config/platform/modules.json");
  if (fs.existsSync(manifest)) {
    const modules = JSON.parse(fs.readFileSync(manifest));
    assert(
      Array.isArray(modules),
      "invalid_modules",
      "Module manifest must be an array.",
    );
    for (const name of modules) {
      assert(
        /^[a-z0-9_-]+$/.test(name),
        "invalid_module",
        "Use a module filename under plugins/platform.",
      );
      runtime.addModule(
        require(path.join(__dirname, "../../plugins/platform", name + ".js")),
      );
    }
  }
}
function syncBusiness(runtime, config) {
  const { registry } = runtime;
  const botId = "business:" + config.id;
  const providers = [];
  const prices = require("../../usage_prices.json");
  for (const adapter of ["openai", "gemini", "openrouter"]) {
    const credentials = (config.credentials || [])
      .filter((b) =>
        adapter === "gemini"
          ? b.provider === "gemini"
          : b.provider === "openai" &&
            String(runtime.env[b.variable] || "").startsWith("sk-or-") ===
              (adapter === "openrouter"),
      )
      .map((b, i) => ({
        id: adapter + "-" + i,
        variable: b.variable,
        account: credentialAccount(runtime.env, b.variable, adapter),
        tenants: [config.id],
      }));
    const model =
      adapter === "openrouter"
        ? runtime.env.PLATFORM_OPENROUTER_MODEL || "openai/gpt-4o-mini"
        : config.models?.[adapter] ||
          (adapter === "openai" ? "gpt-4o-mini" : "gemini-3.8-flash");
    const table = prices[adapter === "openrouter" ? "openai" : adapter],
      prefix = Object.keys(table)
        .filter((k) => !k.startsWith("_") && model.startsWith(k))
        .sort((a, b) => b.length - a.length)[0],
      rates = table[prefix || "_default"];
    const unit = { inputPerMillion: rates.in, outputPerMillion: rates.out },
      providerId = "business:" + config.id + ":" + adapter;
    registry.registerProvider(
      {
        id: providerId,
        adapter: adapter === "openrouter" ? "openai" : adapter,
        ...(adapter === "openrouter"
          ? { baseURL: "https://openrouter.ai/api/v1" }
          : adapter === "openai" && config.openaiBaseURL
            ? { baseURL: config.openaiBaseURL }
            : {}),
        model,
        credentials,
        capabilities: [
          "text",
          "code",
          "math",
          "planning",
          "vision",
          ...(adapter === "gemini" ? ["transcription"] : []),
        ],
        pricing: {
          text: unit,
          code: unit,
          math: unit,
          planning: unit,
          vision: { ...unit, perRequest: 0.005 },
          ...(adapter === "gemini"
            ? {
                transcription: {
                  perRequest: 0.005,
                  perMinute: finite(
                    runtime.env.PLATFORM_GEMINI_AUDIO_PRICE_PER_MINUTE,
                    0.03,
                  ),
                },
              }
            : {}),
        },
        version: digest({ model, credentials }),
      },
      { persist: false },
    );
    providers.push(providerId);
    if (adapter === "gemini" && model !== "gemini-flash-latest") {
      const fallbackId = providerId + "-fallback";
      const fallback = registry.providers.get(providerId);
      const rates = prices.gemini._default;
      const unit = { inputPerMillion: rates.in, outputPerMillion: rates.out };
      registry.registerProvider(
        {
          ...fallback,
          id: fallbackId,
          model: "gemini-flash-latest",
          pricing: {
            text: unit,
            code: unit,
            math: unit,
            planning: unit,
            vision: { ...unit, perRequest: 0.005 },
            transcription: fallback.pricing.transcription,
          },
          version: digest(credentials),
        },
        { persist: false },
      );
      providers.push(fallbackId);
    }
  }
  const transcriptionId = "business:" + config.id + ":transcription";
  const audioCredentials = (config.credentials || [])
    .filter(
      (b) =>
        b.provider === "openai" &&
        !String(runtime.env[b.variable] || "").startsWith("sk-or-"),
    )
    .map((b, i) => ({
      id: "audio-" + i,
      variable: b.variable,
      account: credentialAccount(runtime.env, b.variable, "openai"),
      tenants: [config.id],
    }));
  registry.registerProvider(
    {
      id: transcriptionId,
      adapter: "openai",
      model: runtime.env.TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe",
      credentials: audioCredentials,
      capabilities: ["transcription"],
      pricing: prices.openai[
        runtime.env.TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe"
      ]?.perMinute
        ? {
            transcription: {
              perMinute:
                prices.openai[
                  runtime.env.TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe"
                ].perMinute,
              perRequest: 0,
            },
          }
        : {},
      version: digest(audioCredentials),
    },
    { persist: false },
  );
  providers.push(transcriptionId);
  const saved = config.platform || runtime.store?.get("business-templates", config.id, {});
  const old = registry.bots.get(botId) || saved;
  const bot = registry.registerBot(
    {
      id: botId,
      name: config.label || config.id,
      tenant: config.id,
      category:"business_bot",
      implemented:true,
      capabilities: [
        "text",
        "code",
        "math",
        "planning",
        "vision",
        "transcription",
        ...(old?.capabilities || []),
      ],
      providers: [
        ...providers,
        ...(old?.providers || []).filter(
          (p) => !p.startsWith("business:" + config.id + ":"),
        ),
      ],
      tools: old?.tools || ["calculator"],
      enabled: old?.enabled !== false,
      voice: old?.voice || null,
      instructions: config.playbook || "",
      dailyBudgetUsd: config.dailyBudgetUsd ?? 5,
      jobBudgetUsd: Math.min(
        config.dailyBudgetUsd ?? 5,
        old?.jobBudgetUsd ?? 0.05,
      ),
      workspace: "/business?business=" + encodeURIComponent(config.id),
      ...(old
        ? {
            delegates: old.delegates,
            collaboration: old.collaboration,
            maxSteps: old.maxSteps,
            maxDepth: old.maxDepth,
            maxOutputTokens: old.maxOutputTokens,
          }
        : {}),
      version: digest(config),
      cacheTtlMs: 0,
    },
    { persist: false },
  );
  return applyOperations(runtime, bot);
}
module.exports = { createPlatform, syncBusiness };
