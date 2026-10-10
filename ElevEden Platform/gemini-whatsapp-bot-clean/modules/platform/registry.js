"use strict";
const crypto = require("crypto");
const {
  digest,
  id,
  assert,
  clone,
  botDefinition,
  providerDefinition,
} = require("./contracts");
class Registry {
  constructor(store) {
    this.store = store;
    this.bots = new Map();
    this.providers = new Map();
    this.tools = new Map();
    this.adapters = new Map();
    for (const b of store.list("bots")) this.bots.set(b.id, botDefinition(b));
    for (const p of store.list("providers"))
      this.providers.set(p.id, providerDefinition(p));
  }
  registerAdapter(name, adapter) {
    id(name);
    assert(
      typeof adapter.execute === "function",
      "invalid_adapter",
      "Adapter must implement execute.",
    );
    this.adapters.set(name, adapter);
  }
  registerTool(tool) {
    id(tool.id);
    assert(
      typeof tool.execute === "function",
      "invalid_tool",
      "Tool must implement execute.",
    );
    assert(
      Array.isArray(tool.capabilities),
      "invalid_tool",
      "Tool requires capabilities.",
    );
    this.tools.set(tool.id, {
      ...tool,
      sideEffects: tool.sideEffects === true,
    });
  }
  registerBot(input, { persist = true } = {}) {
    const b = botDefinition(input);
    if (persist) this.revision("bot", b.id, this.bots.get(b.id), b);
    this.bots.set(b.id, b);
    if (persist) this.store.put("bots", b.id, b);
    return clone(b);
  }
  registerProvider(input, { persist = true } = {}) {
    const p = providerDefinition(input);
    assert(
      this.adapters.has(p.adapter),
      "unknown_adapter",
      "Register the provider adapter first.",
    );
    if (persist) this.revision("provider", p.id, this.providers.get(p.id), p);
    this.providers.set(p.id, p);
    if (persist) this.store.put("providers", p.id, p);
    return clone(p);
  }
  revision(type, target, previous, next) {
    if (previous && digest(previous) !== digest(next)) {
      const key = "revision-" + crypto.randomUUID();
      this.store.put("revisions", key, {
        id: key,
        type,
        target,
        definition: clone(previous),
        createdAt: new Date().toISOString(),
      });
    }
  }
  restore(revisionId) {
    const r = this.store.get("revisions", id(revisionId));
    assert(r, "not_found", "Revision not found.", 404);
    return r.type === "bot"
      ? this.registerBot(r.definition)
      : this.registerProvider(r.definition);
  }
  bot(name) {
    const b = this.bots.get(id(name));
    assert(b && b.enabled, "bot_unavailable", "Bot not available.", 404);
    assert(b.implemented !== false, "not_implemented", "This entry is not implemented yet.", 503);
    return clone(b);
  }
  catalogue() {
    return {
      bots: [...this.bots.values()].map(clone),
      providers: [...this.providers.values()].map((p) => ({
        ...clone(p),
        configured: p.credentials.some((c) => !!process.env[c.variable]),
      })),
      tools: [...this.tools.values()].map(({ execute, ...meta }) =>
        clone(meta),
      ),
      adapters: [...this.adapters.keys()],
    };
  }
}
module.exports = { Registry };
