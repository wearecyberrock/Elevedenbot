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
    const fullHistory = history || [];
    // Extract key facts from the client's past conversation so the AI has 100% awareness
    const historyAudit = fullHistory.map((h, i) => {
      const sender = (h.role === 'model' || h.role === 'assistant') ? 'BURMONTE' : 'Customer';
      const text = (h.text || h.parts?.map(p => p.text || '').join(' ') || '').replace(/\s+/g, ' ').trim();
      const timeMs = h.time || h.at || (h.timestamp ? h.timestamp * 1000 : null);
      let timeStr = '';
      if (timeMs) {
        try {
          const d = new Date(timeMs);
          timeStr = ` (${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })})`;
        } catch (_) {}
      }
      return `[${i+1}] ${sender}${timeStr}: ${text}`;
    }).join('\n');

    const firstMsg = fullHistory[0];
    const firstMsgTime = firstMsg ? (firstMsg.time || firstMsg.at || (firstMsg.timestamp ? firstMsg.timestamp * 1000 : null)) : null;
    let firstMsgStr = '';
    if (firstMsgTime) {
      try {
        const fd = new Date(firstMsgTime);
        firstMsgStr = `Oldest message in conversation: "${(firstMsg.text || firstMsg.parts?.[0]?.text || '').replace(/\s+/g, ' ').slice(0, 100)}" sent on ${fd.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${fd.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}.\n`;
      } catch (_) {}
    }

    const historyAuditContext = historyAudit.length
      ? `\n\n=== COMPLETE CONVERSATION AUDIT WITH THIS CLIENT (${fullHistory.length} PRIOR MESSAGES) ===\n` +
        `MANDATORY HISTORY REVIEW: You MUST inspect the conversation log below before writing your response.\n` +
        `- NEVER claim you cannot remember, access, or provide previous messages, dates, times, or context.\n` +
        `- You HAVE access to timestamps and dates for every message listed in the audit log below.\n` +
        (firstMsgStr ? `- ${firstMsgStr}` : '') +
        `- If the client asks what they said earlier, what was said on a specific day/time, what the oldest message was, or when something was said, check this audit and quote the exact words, dates, and times directly.\n` +
        `- NEVER re-introduce yourself or repeat questions that were already answered in the messages below.\n` +
        `CONVERSATION LOG:\n${historyAudit}\n=== END CLIENT CONVERSATION AUDIT ===\n`
      : '';

    const instructions =
      this.getInstructions(chatId) +
      historyAuditContext +
      "\n\nCURRENT CUSTOMER NEED: " +
      getCustomerContext(message).instruction;
    const input = {
      text: message,
      history: fullHistory.slice(-40).map((h) => ({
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
