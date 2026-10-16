"use strict";
const crypto = require("crypto");
class PlatformError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
const assert = (condition, code, message, status) => {
  if (!condition) throw new PlatformError(code, message, status);
};
const id = (value) => {
  assert(
    typeof value === "string" && /^[a-z0-9][a-z0-9_.:-]{0,95}$/.test(value),
    "invalid_id",
    "Use an ID of 1–96 lowercase letters, digits, dots, colons, hyphens or underscores.",
  );
  return value;
};
const finite = (value, fallback, min = 0, max = 100000) => {
  const n = value === undefined ? fallback : Number(value);
  assert(
    Number.isFinite(n) && n >= min && n <= max,
    "invalid_number",
    "Invalid numeric limit.",
  );
  return n;
};
const integer = (value, fallback, min, max) => {
  const n = finite(value, fallback, min, max);
  assert(
    Number.isInteger(n),
    "invalid_number",
    "Use a whole number for this limit.",
  );
  return n;
};
const clone = (value) => JSON.parse(JSON.stringify(value));
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
const digest = (value) =>
  crypto.createHash("sha256").update(canonical(value)).digest("hex");
function capabilities(value) {
  assert(
    Array.isArray(value) && value.length > 0 && value.length <= 64,
    "invalid_capabilities",
    "Declare 1–64 capabilities.",
  );
  return [...new Set(value.map(id))];
}
function botDefinition(input) {
  const b = {
    id: id(input.id),
    name: String(input.name || input.id).slice(0, 120),
    tenant: id(input.tenant || "system"),
    category: input.category || (input.id.startsWith("business:") ? "business_bot" : "software_tool"),
    implemented: input.implemented !== false,
    description: String(input.description || "").slice(0, 1000),
    license: String(input.license || "").slice(0, 100),
    openSource: input.openSource === true,
    version: String(input.version || "1"),
    capabilities: capabilities(input.capabilities),
    instructions: String(input.instructions || "").slice(0, MAX_INSTRUCTIONS),
    providers: (input.providers || []).map(id),
    tools: (input.tools || []).map(id),
    delegates: (input.delegates || []).map(id),
    collaboration: input.collaboration === true,
    enabled: input.enabled !== false,
    workspace: input.workspace || null,
    owner_view: "/bots/" + encodeURIComponent(input.id) + "/owner",
    staff_view: "/bots/" + encodeURIComponent(input.id) + "/staff",
    dailyBudgetUsd: finite(input.dailyBudgetUsd, 5),
    jobBudgetUsd: finite(input.jobBudgetUsd, 0.05),
    maxSteps: integer(input.maxSteps, 8, 1, 64),
    maxDepth: integer(input.maxDepth, 3, 0, 8),
    maxOutputTokens: integer(input.maxOutputTokens, 1024, 16, 8192),
    cacheTtlMs: finite(input.cacheTtlMs, 0, 0, 86400000),
    voice: input.voice ? clone(input.voice) : null,
  };
  assert(["business_bot", "software_tool"].includes(b.category), "invalid_category", "Choose business_bot or software_tool");
  assert(
    !b.workspace || /^\/(?!\/)[a-zA-Z0-9_/?=&%.-]*$/.test(b.workspace),
    "invalid_workspace",
    "Workspace must be a local path.",
  );
  return b;
}
function providerDefinition(input) {
  const p = {
    id: id(input.id),
    adapter: id(input.adapter),
    model: String(input.model || "").slice(0, 150),
    capabilities: capabilities(input.capabilities),
    credentials: (input.credentials || []).map((c) => ({
      id: id(c.id),
      variable: String(c.variable || ""),
      account: id(c.account || c.id),
      tenants: (c.tenants || ["system"]).map(id),
    })),
    pricing: clone(input.pricing || {}),
    quality: finite(input.quality, 1, 0, 10),
    maxConcurrent: integer(input.maxConcurrent, 2, 1, 64),
    timeoutMs: integer(input.timeoutMs, 30000, 1000, 120000),
    enabled: input.enabled !== false,
    baseURL: input.baseURL || null,
    version: String(input.version || "1"),
  };
  for (const c of p.credentials)
    assert(
      /^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(c.variable),
      "invalid_credential",
      "Credentials must reference environment variable names.",
    );
  assert(
    new Set(p.credentials.map((c) => c.id)).size === p.credentials.length,
    "duplicate_credential",
    "Credential IDs must be unique within a provider.",
  );
  for (const [cap, rates] of Object.entries(p.pricing)) {
    id(cap);
    assert(
      rates &&
        typeof rates === "object" &&
        !Array.isArray(rates) &&
        Object.keys(rates).length > 0,
      "invalid_price",
      "Declare prices for each paid capability.",
    );
    for (const [key, n] of Object.entries(rates)) {
      assert(
        [
          "inputPerMillion",
          "outputPerMillion",
          "perRequest",
          "perMinute",
          "perCharacter",
        ].includes(key),
        "invalid_price",
        "Unknown pricing unit.",
      );
      rates[key] = finite(n, 0);
    }
  }
  if (p.baseURL) {
    let u;
    try {
      u = new URL(p.baseURL);
    } catch {
      throw new PlatformError("invalid_url", "Invalid provider URL.");
    }
    assert(
      ["http:", "https:"].includes(u.protocol) &&
        !u.username &&
        !u.password &&
        !u.search,
      "invalid_url",
      "Provider URL must not contain credentials or query strings.",
    );
  }
  return p;
}
// Characters of bot instructions kept per request. A business playbook (Burmonte: about 36,000 with its system
// prompt) must fit whole with room for the customer context, so callers put the playbook first.
const MAX_INSTRUCTIONS = 60000;
module.exports = {
  MAX_INSTRUCTIONS,
  PlatformError,
  assert,
  id,
  finite,
  integer,
  clone,
  digest,
  canonical,
  capabilities,
  botDefinition,
  providerDefinition,
};
