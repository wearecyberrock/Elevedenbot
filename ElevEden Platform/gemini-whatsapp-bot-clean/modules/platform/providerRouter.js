"use strict";
const { PlatformError, assert, digest, integer } = require("./contracts");
const { classifyError } = require("../instances/providerPool");
function estimate(provider, request, outputTokens) {
  const rates = provider.pricing[request.capability];
  assert(
    rates,
    "pricing_missing",
    "No price is configured for this capability.",
  );
  const inputTokens =
    Math.ceil(
      Buffer.byteLength(
        JSON.stringify(request.input || {}) + (request.instructions || ""),
        "utf8",
      ) / 2,
    ) + 128;
  if (request.capability === "transcription")
    assert(
      Number.isFinite(request.input.durationSeconds) &&
        request.input.durationSeconds > 0,
      "duration_required",
      "Audio duration is required for cost estimation.",
    );
  const cost =
    (rates.perRequest || 0) +
    ((rates.inputPerMillion || 0) * inputTokens) / 1e6 +
    ((rates.outputPerMillion || 0) * outputTokens) / 1e6 +
    (rates.perCharacter || 0) * String(request.input.text || "").length +
    ((rates.perMinute || 0) * (request.input.durationSeconds || 0)) / 60;
  // Media token counts vary by provider. Reserve an explicit per-request allowance.
  if (request.input.attachments?.length)
    assert(
      Number.isFinite(rates.perRequest),
      "pricing_missing",
      "Media input requires a per-request allowance.",
    );
  return Math.ceil(cost * 1.25 * 1e8) / 1e8;
}
function actualCost(provider, result, request) {
  if (Number.isFinite(result.costUsd) && result.costUsd >= 0)
    return result.costUsd;
  const rates = provider.pricing[request.capability];
  const u = result.usage;
  if (!u || !Number.isFinite(u.inputTokens) || !Number.isFinite(u.outputTokens))
    return undefined;
  return (
    (rates.perRequest || 0) +
    ((rates.inputPerMillion || 0) * u.inputTokens) / 1e6 +
    ((rates.outputPerMillion || 0) * u.outputTokens) / 1e6 +
    (rates.perCharacter || 0) * String(request.input.text || "").length +
    ((rates.perMinute || 0) * (request.input.durationSeconds || 0)) / 60
  );
}
class ProviderRouter {
  constructor({
    registry,
    store,
    budget,
    artifacts,
    clock = Date.now,
    env = process.env,
  }) {
    Object.assign(this, { registry, store, budget, artifacts, clock, env });
    this.active = new Map();
    this.roundRobin = new Map();
    this.pending = new Map();
  }
  health(key) {
    return this.store.get("health", digest(key), {
      state: "unknown",
      retryAt: 0,
    });
  }
  healthy(key) {
    return this.health(key).retryAt <= this.clock();
  }
  failure(provider, credential, error) {
    const state = classifyError(error),
      group = ["credit_exhausted", "rate_limited"].includes(state)
        ? "account:" + credential.account
        : "credential:" + credential.id + ":" + provider.id;
    const delay =
      state === "credit_exhausted" || state === "authentication_failed"
        ? 3600000
        : state === "rate_limited"
          ? 60000
          : 15000;
    this.store.put("health", digest(group), {
      state,
      retryAt: this.clock() + delay,
      checkedAt: this.clock(),
    });
  }
  candidates(bot, request) {
    const candidates = [];
    for (const providerId of bot.providers) {
      const p = this.registry.providers.get(providerId);
      if (
        !p?.enabled ||
        (request.providerId && p.id !== request.providerId) ||
        !p.capabilities.includes(request.capability) ||
        !this.registry.adapters.has(p.adapter) ||
        p.quality < (request.minQuality || 0)
      )
        continue;
      const credentials = p.credentials.filter(
        (c) =>
          c.tenants.includes(bot.tenant) &&
          this.env[c.variable] &&
          this.healthy("credential:" + c.id + ":" + p.id) &&
          this.healthy("account:" + c.account),
      );
      if (p.adapter === "ollama" && p.credentials.length === 0)
        credentials.push({
          id: "local",
          account: "local",
          tenants: [bot.tenant],
        });
      if (!credentials.length) continue;
      const rotation = this.roundRobin.get(p.id) || 0;
      this.roundRobin.set(p.id, rotation + 1);
      const ordered = [
        ...credentials.slice(rotation % credentials.length),
        ...credentials.slice(0, rotation % credentials.length),
      ];
      let cost;
      try {
        cost = estimate(p, request, request.maxOutputTokens);
      } catch (error) {
        if (error.code === "pricing_missing") continue;
        throw error;
      }
      for (const credential of ordered)
        candidates.push({ provider: p, credential, cost });
    }
    candidates.sort(
      (a, b) =>
        Number(b.provider.adapter === request.prefer) -
          Number(a.provider.adapter === request.prefer) ||
        a.cost - b.cost ||
        b.provider.quality - a.provider.quality,
    );
    return candidates;
  }
  async acquire(account, limit, signal, timeoutMs) {
    const deadline = this.clock() + timeoutMs;
    while ((this.active.get(account) || 0) >= limit) {
      assert(!signal?.aborted, "cancelled", "Task cancelled.", 409);
      assert(
        this.clock() < deadline,
        "provider_busy",
        "Provider concurrency wait expired.",
        503,
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert(!signal?.aborted, "cancelled", "Task cancelled.", 409);
    this.active.set(account, (this.active.get(account) || 0) + 1);
  }
  async complete(bot, request, job) {
    request = {
      ...request,
      maxOutputTokens: Math.min(
        integer(request.maxOutputTokens, bot.maxOutputTokens, 16, 8192),
        bot.maxOutputTokens,
      ),
    };
    const inputSize = Buffer.byteLength(JSON.stringify(request.input || {}));
    assert(
      inputSize <= 256000,
      "input_size",
      "Task input exceeds 256 KB; use artifacts for media.",
    );
    const candidates = this.candidates(bot, request);
    const revisions = [
      ...new Map(
        bot.providers
          .map((name) => this.registry.providers.get(name))
          .filter(Boolean)
          .map((provider) => [
            provider.id,
            [provider.id, provider.version, digest(provider)],
          ]),
      ).values(),
    ].sort((a, b) => a[0].localeCompare(b[0]));
    const key = digest({
      tenant: job.tenant,
      bot: bot.id,
      definition: bot,
      request,
      revisions,
    });
    const ttl = Math.min(request.cacheTtlMs ?? bot.cacheTtlMs, bot.cacheTtlMs);
    const cached = ttl > 0 ? this.store.get("cache", key) : null;
    if (cached && cached.expiresAt > this.clock()) {
      this.budget.cacheHit(cached.estimatedCostUsd);
      return { ...cached.result, cacheHit: true, costUsd: 0 };
    }
    // Only opted-in cacheable requests coalesce, and only inside the same tenant/bot/context.
    if (ttl > 0 && this.pending.has(key)) {
      const result = await this.pending.get(key);
      this.budget.cacheHit(result.costUsd);
      return { ...result, cacheHit: true, costUsd: 0 };
    }
    // Say why there is no provider: "cooling down after an error" reads very differently from "not configured".
    const cooling = !candidates.length && bot.providers.some((id) => {
      const p = this.registry.providers.get(id);
      return p?.enabled && p.credentials.some((c) => c.tenants.includes(bot.tenant) && this.env[c.variable] &&
        (!this.healthy("credential:" + c.id + ":" + p.id) || !this.healthy("account:" + c.account)));
    });
    assert(
      candidates.length,
      "providers_unavailable",
      cooling
        ? "AI provider is cooling down after an error (rate limit, credit or key problem) and will retry automatically. Add a backup key or provider so this bot never goes quiet."
        : "No permitted, priced provider supports this task.",
      503,
    );
    const execute = async () => {
      const errors = [];
      const maxAttempts = Math.min(request.maxAttempts || 3, candidates.length);
      let attempts = 0;
      for (const candidate of candidates) {
        if (attempts >= maxAttempts) break;
        const { provider, credential, cost } = candidate;
        if (
          !this.healthy("account:" + credential.account) ||
          !this.healthy("credential:" + credential.id + ":" + provider.id)
        )
          continue;
        const account = "account:" + credential.account;
        await this.acquire(
          account,
          provider.maxConcurrent,
          job.signal,
          provider.timeoutMs,
        );
        let reservation, result;
        try {
          if (job.signal?.aborted)
            throw new PlatformError("cancelled", "Task cancelled.", 409);
          reservation = this.budget.reserve({
            tenant: job.tenant,
            bot: bot.id,
            rootJobId: job.rootJobId,
            amount: cost,
            jobLimit: job.budgetUsd,
            botLimit: bot.dailyBudgetUsd,
            tenantLimit: job.tenantBudgetUsd,
          });
          attempts++;
          const signal = job.signal
            ? AbortSignal.any([
                job.signal,
                AbortSignal.timeout(provider.timeoutMs),
              ])
            : AbortSignal.timeout(provider.timeoutMs);
          result = await this.registry.adapters.get(provider.adapter).execute({
            provider,
            credential,
            apiKey: credential.variable ? this.env[credential.variable] : null,
            request,
            signal,
            artifacts: this.artifacts,
          });
          assert(
            result &&
              ((typeof result.text === "string" && result.text.trim()) ||
                result.artifacts?.length ||
                result.data != null),
            "empty_result",
            "Provider returned no result.",
            503,
          );
          const actual = actualCost(provider, result, request);
          this.budget.settle(reservation, actual);
          const output = {
            text: result.text || "",
            data: result.data ?? null,
            artifacts: result.artifacts || [],
            usage: result.usage || null,
            provider: provider.id,
            adapter: provider.adapter,
            model: provider.model,
            costUsd: actual ?? cost,
            costIsEstimate: true,
            cacheHit: false,
          };
          this.store.put(
            "health",
            digest("credential:" + credential.id + ":" + provider.id),
            { state: "available", retryAt: 0, checkedAt: this.clock() },
          );
          if (ttl > 0 && !output.artifacts.length)
            this.store.put("cache", key, {
              expiresAt: this.clock() + ttl,
              estimatedCostUsd: output.costUsd,
              result: output,
            });
          return output;
        } catch (error) {
          if (result) {
            this.budget.settle(
              reservation,
              actualCost(provider, result, request),
              { failed: true },
            );
            throw error;
          }
          if (!reservation) throw error;
          // Unknown outcomes may have incurred charges. Retain their reservation as estimated spend.
          const knownFree = [
            "authentication_failed",
            "credit_exhausted",
            "rate_limited",
            "model_unavailable",
          ].includes(classifyError(error));
          this.budget.settle(reservation, knownFree ? 0 : undefined, {
            failed: true,
          });
          if (error.code === "cancelled" || job.signal?.aborted)
            throw new PlatformError("cancelled", "Task cancelled.", 409);
          this.failure(provider, credential, error);
          errors.push({ provider: provider.id, state: classifyError(error) });
        } finally {
          this.active.set(
            account,
            Math.max(0, (this.active.get(account) || 1) - 1),
          );
        }
      }
      const error = new PlatformError(
        "providers_unavailable",
        "All eligible providers failed or are busy. Check provider status.",
        503,
      );
      error.attempts = errors;
      throw error;
    };
    const promise = execute();
    if (ttl > 0) this.pending.set(key, promise);
    try {
      return await promise;
    } finally {
      if (ttl > 0) this.pending.delete(key);
    }
  }
  status() {
    return [...this.registry.providers.values()].map((p) => ({
      id: p.id,
      adapter: p.adapter,
      model: p.model,
      enabled: p.enabled,
      capabilities: p.capabilities,
      credentials: p.credentials.map((c) => ({
        id: c.id,
        variable: c.variable,
        account: c.account,
        configured: !!this.env[c.variable],
        health: this.health("credential:" + c.id + ":" + p.id),
        accountHealth: this.health("account:" + c.account),
      })),
    }));
  }
}
module.exports = { ProviderRouter, estimate, actualCost };
