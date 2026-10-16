"use strict";
const { deriveJourney, journeyContext, turnPlan, continuationViolation, continuationFallback } = require('./customerJourney');
const { buildHistoryContext } = require('../whatsapp/conversationMemory');
const { voiceContext, completeWithoutRepeating } = require('../whatsapp/humanVoice');
const { syncBusiness } = require("../platform/createPlatform");
const { approvedFactualReply } = require("../instances/providerPool");
const { getCustomerContext, SERVICE_GUIDANCE } = require("../../customerService");
const { fastReply, ensureLink } = require('./salesPlaybook');
const { MAX_INSTRUCTIONS } = require('../platform/contracts');

const LINK = /https?:\/\/track\.deriv\.com\/\S+/i;
const SALES_TEMPERATURE = 0.2;
const PLAYBOOK_FIRST = '=== THE CLIENT\'S PLAYBOOK COMES FIRST ===\n' +
  'Follow the client\'s playbook as the sales script: its stages in order, its SEND wording, its offers and links. ' +
  'Adapt only to use the customer\'s name or to answer their question in one short line before continuing the script. ' +
  'Every reply moves the customer to the next unfinished stage; closing in fewer messages is the goal. ' +
  'Stay on BURMONTE\'s business: if the customer asks for something unrelated (food or recipes, homework, general chat, ' +
  'other people\'s problems), say in one short friendly line that you can only help with getting set up with BURMONTE here, ' +
  'then continue the script (send the setup link if it has not been sent). Never give unrelated advice. ' +
  'Style notes further down never override this.\n\n';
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

    // Client rule #1: a new lead gets the Deriv setup link on the first reply, in the playbook's own words.
    // Greetings, sign-up requests and "send the link" are answered here with no AI call (zero tokens).
    const scripted = fastReply({ message, history: fullHistory, journey, playbook: config.playbook });
    if (scripted) return this.format(scripted.text);

    // Order matters: the platform keeps the first MAX_INSTRUCTIONS characters, so the playbook goes first and is
    // never cut; context follows; the style notes and this turn's plan come last. (Before, a long chat history
    // and the style layer went first and the end of the playbook - closing and payment - was cut off.)
    const progress = journeyContext(journey);
    const business = config.businessFacts ? '\nCURRENT BUSINESS FACTS (placeholder prices are unknown, historical offers do not establish current prices):\n'+String(config.businessFacts).slice(0,4000)+'\n' : '';
    // The platform registers this bot with the playbook as its own instructions and puts them first in every
    // request, so the copy inside the full instructions is replaced by a pointer: the playbook is sent once,
    // not twice (about 7,500 tokens saved per AI reply for Burmonte's playbook).
    const full = String(this.getInstructions(chatId) || "");
    const once = config.playbook && config.playbook.length > 200 && full.includes(config.playbook) ? full.split(config.playbook).join('[The full playbook is at the top of these instructions. Follow it.]') : full;
    const playbook = PLAYBOOK_FIRST + once;
    const need = "\nCURRENT CUSTOMER NEED: " + getCustomerContext(message).instruction + "\n";
    const voice = voiceContext(fullHistory,{company:config.brand?.company||config.label});
    const finalPlan=turnPlan(journey);
    const context = progress.length + business.length + SERVICE_GUIDANCE.length + need.length + voice.length + finalPlan.length;
    // The saved-history summary has a fixed size, so an oversized playbook can never squeeze out what the customer
    // said earlier (follow-ups like "what day and time was that?" need it). It grows only when they ask about the past.
    const recall = getCustomerContext(message).intent==='history_recall';
    const historyBudget = recall ? Math.max(8000, Math.min(20000, MAX_INSTRUCTIONS - playbook.length - context - 200)) : 6000;
    const historyAuditContext = buildHistoryContext(fullHistory, message, config.timeZone || 'America/Jamaica', historyBudget);
    // A playbook that fits (Burmonte's does) goes in whole; only one too large for the limit loses its tail.
    const playbookRoom = Math.max(0, MAX_INSTRUCTIONS - context - historyAuditContext.length - 100);
    const instructions = (playbook.slice(0, playbookRoom) + progress + business + SERVICE_GUIDANCE + historyAuditContext + need + voice).slice(0, MAX_INSTRUCTIONS - finalPlan.length) + finalPlan;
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
    // Low temperature: the client wants the script followed, not improvised (0.65 made it drift and get sidetracked).
    // Resending the setup link is never treated as an unwanted repeat, and a suppressed duplicate becomes the
    // playbook's next step instead of a vague "let me know if anything was unclear".
    let result=await completeWithoutRepeating(extra=>this.platform.complete(bot.id,input,{...options,instructions:extra?instructions.slice(0,MAX_INSTRUCTIONS-extra.length)+extra:instructions,temperature:SALES_TEMPERATURE}),fullHistory,message,{allowRepeat:text=>LINK.test(text),fallback:()=>continuationFallback(journey,message)});
    const violation=continuationViolation(result.text,journey,message);
    if(violation){
      try {
        const repair='\nREPAIR REQUIRED: '+violation+' Answer the current customer question using the saved progress. Do not repeat the prohibited step.\n'+finalPlan;
        result=await this.platform.complete(bot.id,input,{...options,instructions:instructions.slice(0,MAX_INSTRUCTIONS-repair.length)+repair,temperature:SALES_TEMPERATURE});
      }catch{result={text:continuationFallback(journey,message)};}
      if(continuationViolation(result.text,journey,message))result={text:continuationFallback(journey,message)};
    }
    // If the AI answered a question on an early turn but forgot the link the playbook requires now, add it.
    return this.format(ensureLink(result.text, { history: fullHistory, journey, playbook: config.playbook, message }));
  }
}
module.exports = { PrimaryBusinessBot };
