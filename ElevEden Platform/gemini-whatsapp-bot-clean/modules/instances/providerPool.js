const { deriveJourney, journeyContext, turnPlan, continuationViolation, continuationFallback } = require('../business/customerJourney');
const { buildHistoryContext } = require('../whatsapp/conversationMemory');
const { voiceContext, completeWithoutRepeating } = require('../whatsapp/humanVoice');
const { SERVICE_GUIDANCE, getCustomerContext } = require('../../customerService');
const prices = require('../../usage_prices.json');
function estimate(provider, model, input, output) {
  const table = prices[provider];
  const prefix = Object.keys(table).filter(k => !k.startsWith('_') && model.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  const rate = table[prefix || '_default'];
  return { estimatedCostUsd: (input * rate.in + output * rate.out) / 1e6, costIsEstimate: true, pricingFallback: !prefix };
}

function classifyError(error) {
  const status = error.status || error.statusCode;
  const code = error.code || error.error?.code || '';
  const message = String(error.message || '');
  if (/insufficient_quota|credit_balance_exhausted/i.test(code + ' ' + message)) return 'credit_exhausted';
  if (status === 401 || status === 403) return 'authentication_failed';
  if (status === 429 || /429/.test(message)) return 'rate_limited';
  if (status === 404 || /404/.test(message)) return 'model_unavailable';
  return 'temporarily_unavailable';
}

function approvedFactualReply(config, message) {
  if (config.internalSimulation) return null;
  const intent = getCustomerContext(message).intent;
  let text;
  if (intent === 'essential_expenses') text = 'No one can promise you a fixed income from trading. Keep what you need for your essentials. I can help explain any approved free or demo learning options.';
  if (intent === 'proof' && !config.verifiedEvidence?.length) text = 'I do not have any verified customer case studies to share yet. I can explain the service or help you ask the business team for evidence.';
  return text ? { text, provider: 'approved_factual_reply', tokens: 0, estimatedCostUsd: 0 } : null;
}

class ProviderPool {
  constructor({ request, clock = Date.now, platform } = {}) {
    this.platform = platform;
    this.request = request || this.sdkRequest;
    this.clock = clock;
    this.health = new Map();
    this.next = 0;
  }

  status(config) {
    if(this.platform) {const rows=this.platform.router.status();return config.credentials.map(binding=>{const credential=rows.flatMap(p=>p.credentials).find(c=>c.variable===binding.variable);return {provider:binding.provider,variable:binding.variable,configured:!!process.env[binding.variable],...((credential?.accountHealth?.retryAt||0)>this.clock()?credential.accountHealth:credential?.health||{state:'unknown',retryAt:0})};});}
    return config.credentials.map(binding => ({ provider: binding.provider, variable: binding.variable,
      configured: !!process.env[binding.variable], ...(this.health.get(binding.variable) || { state: 'unknown', retryAt: 0 }) }));
  }

  async complete(config, history, message) {
    const factual = approvedFactualReply(config, message);
    if (factual) return factual;
    if(this.platform) {
      const {syncBusiness}=require('../platform/createPlatform');
      const bot=syncBusiness(this.platform,config);
      const instructions=voiceContext(history,{company:config.brand?.company||config.label})+journeyContext(deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile))+buildHistoryContext(history,message,config.timeZone || 'America/Jamaica',getCustomerContext(message).intent==='history_recall'?18000:6000)+SERVICE_GUIDANCE+'\nPrevious WhatsApp context status: '+(config.priorHistoryStatus||'local history only')+'\nDo not assume a returning customer is new. Verified, consented case summaries: '+JSON.stringify(config.verifiedEvidence||[])+'\nCurrent customer need: '+getCustomerContext(message).instruction+'\nCustomer-stated profile: '+require('../../customerProfile').profileContext(config.customerProfile)+turnPlan(deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile));
      const result=await completeWithoutRepeating(extra=>this.platform.complete(bot.id,{text:message,history:history.slice(-40).map(h=>({role:h.role,text:h.text})),...(config.promptId?{promptId:config.promptId}:{})},{instructions:instructions+extra,prefer:config.provider==='auto'?undefined:config.provider,cacheTtlMs:0,temperature:0.65}),history,message);
      return {text:continuationViolation(result.text,deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile),message)?continuationFallback(deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile),message):result.text,provider:result.provider,tokens:result.tokens,estimatedCostUsd:result.estimatedCostUsd,costIsEstimate:true};
    }
    const candidates = config.credentials.filter(b => process.env[b.variable] &&
      (!this.health.get(b.variable) || this.health.get(b.variable).retryAt <= this.clock()));
    if (!candidates.length) throw Object.assign(new Error('No configured provider is currently available'), { code: 'providers_unavailable' });
    const preferred = candidates.filter(b => config.provider === 'auto' || b.provider === config.provider);
    const ordered = [...preferred, ...candidates.filter(b => !preferred.includes(b))];
    const offset = this.next++ % Math.max(preferred.length, 1);
    const rotated = [...ordered.slice(offset, preferred.length), ...ordered.slice(0, offset), ...ordered.slice(preferred.length)];
    for (const binding of rotated) {
      try {
        const result = await completeWithoutRepeating(extra => this.request(binding, { ...config, repeatNudge: extra }, history, message), history, message);
        if (!result || !String(result.text || '').trim()) throw new Error('Provider returned an empty reply');
        this.health.set(binding.variable, { state: 'available', retryAt: 0, checkedAt: this.clock() });
        const journey=deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile);
        return { ...result, text:continuationViolation(result.text,journey,message)?continuationFallback(journey,message):result.text, provider: binding.provider };
      } catch (error) {
        const state = classifyError(error);
        // Failed credentials are not retried on every customer message.
        const delay = ['credit_exhausted', 'authentication_failed'].includes(state) ? 3600000 : state === 'rate_limited' ? 60000 : 15000;
        this.health.set(binding.variable, { state, retryAt: this.clock() + delay, checkedAt: this.clock() });
      }
    }
    throw Object.assign(new Error('All configured providers failed. Review provider status.'), { code: 'providers_unavailable' });
  }

  async sdkRequest(binding, config, history, message) {
    const instruction = `${voiceContext(history,{company:config.brand?.company||config.label})}${journeyContext(deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile))}${buildHistoryContext(history,message,config.timeZone || 'America/Jamaica',getCustomerContext(message).intent==='history_recall'?18000:6000)}\n${config.playbook}\n\n${SERVICE_GUIDANCE}\nPrevious WhatsApp context status: ${config.priorHistoryStatus || 'local history only'}. If unavailable, do not assume this is a new client; ask only for missing context needed for the current request.\nVerified, consented case summaries: ${JSON.stringify(config.verifiedEvidence || [])}. This is the only approved customer evidence; example names or stories elsewhere are illustrations, not verified cases.\nCurrent customer need: ${getCustomerContext(message).instruction}${config.repeatNudge || ''}`;
    const key = process.env[binding.variable];
    const profileNote = '\nCustomer-stated profile (context only; never invent missing fields): ' + require('../../customerProfile').profileContext(config.customerProfile)+turnPlan(deriveJourney(history,message,config.customerProfile?.journey,config.customerProfile));
    if (binding.provider === 'openai') {
      const OpenAI = require('openai');
      const client = new OpenAI({ apiKey: key, timeout: 30000, maxRetries: 0 });
      if (config.promptId) {
        const response = await client.responses.create({ prompt: { id: config.promptId }, instructions: instruction + profileNote,
          input: [...history.slice(-40).map(h => ({ role: h.role, content: h.text })), { role: 'user', content: message }],
          store: false, max_output_tokens: 1024 });
        const input = response.usage?.input_tokens || 0, output = response.usage?.output_tokens || 0;
        return { text: response.output_text, tokens: input + output,
          ...estimate('openai', response.model || config.models.openai, input, output) };
      }
      const response = await client.chat.completions.create({ model: config.models.openai,
        messages: [{ role: 'system', content: instruction + profileNote }, ...history.slice(-40).map(h => ({ role: h.role, content: h.text })), { role: 'user', content: message }], temperature: 0.65, max_completion_tokens: 1024 });
      const input = response.usage?.prompt_tokens || 0, output = response.usage?.completion_tokens || 0;
      return { text: response.choices[0].message.content, tokens: input + output,
        ...estimate('openai', config.models.openai, input, output) };
    }
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const model = new GoogleGenerativeAI(key).getGenerativeModel({ model: config.models.gemini, systemInstruction: instruction + profileNote, generationConfig: { maxOutputTokens: 1024 } });
    const response = await model.generateContent({ contents: [...history.slice(-40).map(h => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] })), { role: 'user', parts: [{ text: message }] }] }, { timeout: 30000 });
    const u = response.response.usageMetadata || {};
    return { text: response.response.text(), tokens: u.totalTokenCount || 0, ...estimate('gemini', config.models.gemini, u.promptTokenCount || 0, u.candidatesTokenCount || 0) };
  }
}

module.exports = { ProviderPool, classifyError, approvedFactualReply };
