/**
 * ==============================================================================
 * ELEVEDEN CENTRAL TASK MANAGER & ROUTER (modules/manager/managerEngine.js)
 * ==============================================================================
 * Classifies tasks, selects appropriate bot and model, executes through
 * provider fallback chains, and logs execution analytics.
 */

const fs = require('fs');
const path = require('path');
const OpenAI = require('openai');
const { GoogleGenerativeAI } = require('@google/generative-ai');

class ManagerEngine {
  constructor(options = {}) {
    this.gateway = options.gateway || null;
    this.providersConfigPath = options.providersPath || path.join(__dirname, '..', '..', 'config', 'providers.yaml');
    this.routingConfigPath = options.routingPath || path.join(__dirname, '..', '..', 'config', 'routing.yaml');

    this.clients = new Map();
    this.initClients();
  }

  initClients() {
    // OpenAI Native or OpenRouter via OpenAI client
    const openaiKey = process.env.BOT_OPENAI_API_KEY || process.env.BOT_OPENAI_API_KE || process.env.OPENAI_API_KEY;
    const orKey = process.env.OPENROUTER_API_KEY || (openaiKey && openaiKey.startsWith('sk-or-') ? openaiKey : null);
    if (orKey) {
      this.clients.set('openrouter', new OpenAI({
        apiKey: orKey.trim(),
        baseURL: 'https://openrouter.ai/api/v1'
      }));
    }

    if (openaiKey && !openaiKey.startsWith('sk-or-')) {
      this.clients.set('openai', new OpenAI({
        apiKey: openaiKey.trim()
      }));
    }

    if (process.env.GEMINI_API_KEY) {
      this.clients.set('gemini', new GoogleGenerativeAI(process.env.GEMINI_API_KEY.trim()));
    }
  }

  /**
   * Fast, low-latency heuristic classifier
   */
  classifyTask(messageText, hasMedia = false) {
    if (hasMedia) {
      return 'receipt_verification';
    }

    const t = String(messageText || '').toLowerCase();

    // Priority 1: Sales / Enrollment / Fees / Onboarding (BURMONTE)
    if (/\b(fee|fees|cost|price|pricing|pay|payment|mentorship|academy|course|package|enroll|register|deposit|setup link|bank)\b/.test(t)) {
      return 'sales_inquiry';
    }

    // Priority 2: Quant / Forex / Technical Market Analysis (QUANTBOT)
    if (/\b(chart|candle|forex|nzdcad|v75|volatility|bullish|bearish|orderflow|timeframe|rsi|indicator|signal)\b/.test(t)) {
      return 'quant_market_analysis';
    }

    // Priority 3: Tech / Tools / Website builder / WSL (CHAPPA)
    if (/\b(code|terminal|wsl|ubuntu|godeye|gods-eye|website|deploy|script|tools|catalog|bash)\b/.test(t)) {
      return 'tech_tools_research';
    }

    // Default to core sales funnel
    return 'sales_inquiry';
  }

  /**
   * Universal provider adapter execution
   */
  async executeProviderCall(providerId, prompt, options = {}) {
    const startTime = Date.now();

    // 1. OpenRouter free models
    if (providerId.startsWith('openrouter-')) {
      const client = this.clients.get('openrouter');
      if (!client) throw new Error('OpenRouter client not configured');

      let modelName = 'meta-llama/llama-3.3-70b-instruct:free';
      if (providerId.includes('deepseek')) modelName = 'deepseek/deepseek-r1:free';
      if (providerId.includes('gemini')) modelName = 'google/gemini-2.0-flash-exp:free';

      const resp = await client.chat.completions.create({
        model: modelName,
        messages: [{ role: 'user', content: prompt }],
        temperature: options.temperature || 0.3
      });

      const text = resp.choices[0].message.content.trim();
      const latency = Date.now() - startTime;
      return { text, provider: providerId, model: modelName, latency, cost: 0.0 };
    }

    // 2. Gemini native
    if (providerId === 'gemini-native-flash') {
      const client = this.clients.get('gemini');
      if (!client) throw new Error('Gemini client not configured');

      const modelName = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
      const model = client.getGenerativeModel({ model: modelName });
      const resp = await model.generateContent(prompt);
      const text = resp.response.text().trim();
      const latency = Date.now() - startTime;
      return { text, provider: providerId, model: modelName, latency, cost: 0.0001 };
    }

    // 3. OpenAI native
    if (providerId === 'openai-native-mini') {
      const client = this.clients.get('openai');
      if (!client) throw new Error('OpenAI client not configured');

      const resp = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: options.temperature || 0.2
      });

      const text = resp.choices[0].message.content.trim();
      const latency = Date.now() - startTime;
      return { text, provider: providerId, model: 'gpt-4o-mini', latency, cost: 0.0002 };
    }

    // 4. Ollama Local Adapter (Offline backup)
    if (providerId === 'ollama-local-tiny') {
      const http = require('http');
      return new Promise((resolve, reject) => {
        const postData = JSON.stringify({ model: 'llama3.2:1b', prompt, stream: false });
        const req = http.request('http://localhost:11434/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
          timeout: 10000
        }, (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              resolve({ text: parsed.response, provider: providerId, model: 'llama3.2:1b', latency: Date.now() - startTime, cost: 0.0 });
            } catch (e) { reject(new Error('Invalid Ollama response')); }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Ollama connection timed out')); });
        req.write(postData);
        req.end();
      });
    }

    throw new Error(`Unsupported provider id: ${providerId}`);
  }

  /**
   * Route task through configured fallback chain
   */
  async routeAndExecute(taskType, prompt, options = {}) {
    if(this.platform){const botId=taskType==='tech_tools_research'?'chappa':taskType==='quant_market_analysis'?'quantgent':'business:primary';try{const result=await this.platform.complete(botId,{text:prompt,...(options.attachments?{attachments:options.attachments}:{})},{capability:options.attachments?'vision':'text',...options});return {success:true,...result,cost:result.estimatedCostUsd,taskType};}catch(error){return {success:false,text:'The configured providers could not complete this task. Review provider health and budget.',provider:'canned_fallback',errors:[error.code||'unavailable'],taskType};}}

    const fallbackChains = {
      sales_inquiry: ['openrouter-free-llama', 'openrouter-free-gemini', 'gemini-native-flash', 'openai-native-mini', 'ollama-local-tiny'],
      receipt_verification: ['openai-native-mini', 'gemini-native-flash', 'openrouter-free-gemini'],
      tech_tools_research: ['openrouter-free-deepseek', 'openrouter-free-llama', 'gemini-native-flash', 'ollama-local-tiny'],
      quant_market_analysis: ['openrouter-free-deepseek', 'gemini-native-flash', 'openrouter-free-llama', 'ollama-local-tiny']
    };

    const chain = fallbackChains[taskType] || fallbackChains.sales_inquiry;
    const errors = [];

    for (const providerId of chain) {
      if (this.gateway && !this.gateway.isProviderHealthy(providerId)) {
        continue; // Skip tripped circuit breaker
      }

      try {
        const result = await this.executeProviderCall(providerId, prompt, options);
        if (this.gateway) {
          this.gateway.recordProviderSuccess(providerId);
          this.gateway.recordCost(result.cost);
        }
        return { success: true, ...result, taskType };
      } catch (err) {
        errors.push(`${providerId}: ${err.message}`);
        if (this.gateway) {
          this.gateway.recordProviderFailure(providerId);
        }
      }
    }

    // Safe canned fallback
    return {
      success: false,
      text: "Hey! We're experiencing high volume right now. I cannot complete that request right now. Please contact the business team directly for help.",
      provider: 'canned_fallback',
      errors,
      taskType
    };
  }
}

module.exports = { ManagerEngine };
