"use strict";
const { syncBusiness } = require("../platform/createPlatform");
const { approvedFactualReply } = require("../instances/providerPool");
const { getCustomerContext } = require("../../customerService");
// Burmonte is a business module. It knows nothing about HTTP, dashboard layout,
// WhatsApp startup, Eden's private memory, or another bot's credentials.
class PrimaryBusinessBot {
  constructor({
    platform,
    getConfig,
    getInstructions,
    format = (text) => text,
  }) {
    Object.assign(this, { platform, getConfig, getInstructions, format });
  }
  sync() {
    return syncBusiness(this.platform, { ...this.getConfig(), id: "primary" });
  }
  async reply(message, history, chatId) {
    const config = this.getConfig();
    const factual = approvedFactualReply(config, message);
    if (factual) return this.format(factual.text);
    const bot = this.sync();
    const instructions =
      this.getInstructions(chatId) +
      "\n\nCURRENT CUSTOMER NEED: " +
      getCustomerContext(message).instruction;
    const input = {
      text: message,
      history: history.slice(-40).map((h) => ({
        role:
          h.role === "model" || h.role === "assistant" ? "assistant" : "user",
        text: h.text || h.parts?.map((p) => p.text || "").join(" ") || "",
      })),
    };
    const result = await this.platform.complete(bot.id, input, {
      instructions,
      prefer:
        config.provider === "gemini"
          ? "gemini"
          : config.provider === "openai"
            ? "openai"
            : undefined,
      cacheTtlMs: 0,
    });
    return this.format(result.text);
  }
}
module.exports = { PrimaryBusinessBot };
