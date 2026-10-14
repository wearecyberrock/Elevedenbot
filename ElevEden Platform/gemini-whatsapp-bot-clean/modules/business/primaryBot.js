"use strict";
const { deriveJourney, journeyContext, turnPlan, continuationViolation, continuationFallback } = require('./customerJourney');
const { buildHistoryContext } = require('../whatsapp/conversationMemory');
const { voiceContext, completeWithoutRepeating } = require('../whatsapp/humanVoice');
const { syncBusiness } = require("../platform/createPlatform");
const { approvedFactualReply } = require("../instances/providerPool");
const { getCustomerContext, SERVICE_GUIDANCE } = require("../../customerService");
// Burmonte is a business module. It knows nothing about HTTP, dashboard layout,
// WhatsApp startup, Eden's private memory, or another bot's credentials.
class PrimaryBusinessBot {
  constructor({
    platform,
    getConfig,
    getInstructions,
    format = (text) => text,
    getJourney = () => ({}),
    saveJourney = () => {},
  }) {
    Object.assign(this, { platform, getConfig, getInstructions, format, getJourney, saveJourney });
  }
  sync() {
    return syncBusiness(this.platform, { ...this.getConfig(), id: "primary" });
  }
  async reply(message, history, chatId) {
    const config = this.getConfig(chatId);
    const factual = approvedFactualReply(config, message);
    if (factual) return this.format(factual.text);
    const bot = this.sync();
    const fullHistory = history || [];
    const journey = deriveJourney(fullHistory, message, this.getJourney(chatId), config.customerProfile);
    this.saveJourney(chatId, journey);
    const progress = journeyContext(journey);
    const business = config.businessFacts ? '\nCURRENT BUSINESS FACTS (placeholder prices are unknown, historical offers do not establish current prices):\n'+String(config.businessFacts).slice(0,6000)+'\n' : '';
    const historyBudget=Math.max(8000,28000-progress.length-business.length-SERVICE_GUIDANCE.length);
    const historyAuditContext = buildHistoryContext(fullHistory, message, config.timeZone || 'America/Jamaica', getCustomerContext(message).intent==='history_recall'?historyBudget:Math.min(historyBudget,6000));

    const priority = voiceContext(fullHistory,{company:config.brand?.company||config.label}) + progress + SERVICE_GUIDANCE + business + historyAuditContext + "\nCURRENT CUSTOMER NEED: " + getCustomerContext(message).instruction + "\n";
    const finalPlan=turnPlan(journey);
    const instructions = priority + String(this.getInstructions(chatId) || "").slice(0, Math.max(0, 40000 - priority.length - finalPlan.length)) + finalPlan;
    const input = {
      text: message,
      history: fullHistory.slice(-40).map((h) => ({
        role:
          h.role === "model" || h.role === "assistant" ? "assistant" : "user",
        text: h.text || h.parts?.map((p) => p.text || "").join(" ") || "",
      })),
    };
    const options = {
      instructions,
      prefer:
        config.provider === "gemini"
          ? "gemini"
          : config.provider === "openai"
            ? "openai"
            : undefined,
      cacheTtlMs: 0,
    };
    let result=await completeWithoutRepeating(extra=>this.platform.complete(bot.id,input,{...options,instructions:extra?instructions.slice(0,40000-extra.length)+extra:instructions,temperature:0.65}),fullHistory,message);
    const violation=continuationViolation(result.text,journey,message);
    if(violation){
      try {
        const repair='\nREPAIR REQUIRED: '+violation+' Answer the current customer question using the saved progress. Do not repeat the prohibited step.\n'+finalPlan;
        result=await this.platform.complete(bot.id,input,{...options,instructions:instructions.slice(0,40000-repair.length)+repair});
      }catch{result={text:continuationFallback(journey,message)};}
      if(continuationViolation(result.text,journey,message))result={text:continuationFallback(journey,message)};
    }
    return this.format(result.text);
  }
}
module.exports = { PrimaryBusinessBot };
