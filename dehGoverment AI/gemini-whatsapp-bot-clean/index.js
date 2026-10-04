require('dotenv').config();
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcodeTerminal = require('qrcode-terminal');
const qrcodeWeb = require('qrcode');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { OpenAI } = require('openai');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const errorTracker = require('./error_tracker');

const app = express();

// Basic Auth middleware (unless override)
app.use((req, res, next) => {
  if (process.env.ADMIN_PASSWORD_OVERRIDE === 'true') return next();
  const basicAuth = require('express-basic-auth');
  const user = process.env.DASHBOARD_USER || process.env.ADMIN_USER || 'admin';
  const pass = process.env.DASHBOARD_PASS || process.env.ADMIN_PASSWORD || 'admin';
  return basicAuth({
    users: { [user]: pass },
    challenge: true,
    unauthorizedResponse: () => 'Unauthorized'
  })(req, res, next);
});

// Serve static files from public/
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server);

function guiLog(msg, color = "#a9a9a9") {
  console.log(msg);
  io.emit('log', { msg, color });
}

// Load Evolution Training Data
let evolutionData = null;
const EVOLUTION_FILE = path.join(__dirname, 'evolution.json');
if (fs.existsSync(EVOLUTION_FILE)) {
  try {
    evolutionData = JSON.parse(fs.readFileSync(EVOLUTION_FILE, 'utf8'));
    console.log("📜 Evolution chat records & sales flow loaded successfully!");
  } catch (e) {
    console.error("Error reading evolution.json:", e);
  }
}

// --- API KEYS & PROVIDER SETUP ---
let apiKeys = [];
if (process.env.GEMINI_API_KEY) {
  apiKeys.push(process.env.GEMINI_API_KEY.trim());
}

let currentKeyIndex = 0;
let keyHasError = false;

let openaiKey = process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.trim() : null;
let promptId = process.env.OPENAI_PROMPT_ID ? process.env.OPENAI_PROMPT_ID.trim() : 'pmpt_6ac29dc05a1c8194a19d228a3b71b21e0c6f0d2d70ec5f6b';

// activeProvider options: 'auto', 'bermonte', 'openai', 'gemini'
let activeProvider = process.env.AI_PROVIDER || 'bermonte';

let openaiClient = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null;

// System Prompts
const GENERAL_SYSTEM_PROMPT = "You are 'Jahtara', a helpful, friendly, and engaging assistant in WhatsApp chats.";

const DERIV_LINK = (evolutionData && evolutionData.derivLink) || "https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/";

const BERMONTE_STRICT_PROMPT = `STRICT SALES FLOW ENFORCEMENT PROTOCOL:
You are the official BURMONTE Blueprint Academy WhatsApp Sales Flow Agent.
You MUST strictly follow this exact 8-step sales funnel ONE STEP AT A TIME. Do NOT skip steps or jump ahead.

[Step 1: Greeting & Request Name]
- Warmly greet the client. If their name is not known, ask for their name so you can address them properly. Once name is given, move to Step 2.

[Step 2: Send Deriv Registration Link]
- Send Deriv link: ${DERIV_LINK}
- Explain: "As it’s currently the most user friendly platform and very compatible with Jamaica’s banking infrastructure."
- Tell them: "Once you’ve completed the registration, just let me know here and we’ll continue."

[Step 3: Confirm Identity Verification]
- Ask: "Before we move forward, did you also click 'Try Real Trading' and complete the identity verification? You’ll normally need a valid ID such as your passport, driver’s licence or national ID."

[Step 4: Assess Trading Experience, Schedule & Capital]
- Ask where they are with trading (first time vs. traded before).
- Ask their current schedule (working full-time, studying, running a business).
- Ask planned starting capital ($20, $50 USD, etc.).

[Step 5: Pitch Blueprint Academy Value]
- Explain: "Getting the Deriv account set up was really just the first part. The next thing is making sure you don't go from having access to the market straight into placing random trades without a proper structure behind what you're doing. That’s actually why we built Blueprint Academy—to help traders develop a structured approach around strategy, execution, risk management and trading psychology, while learning alongside experienced traders instead of trying to figure everything out through trial and error."

[Step 6: Gauge Support Level]
- Ask: "Which would fit you better: something more independent, or would you prefer closer guidance while you’re developing?"

[Step 7: Recommend Blueprint Elite ($90,000 JMD)]
- If they prefer closer guidance, recommend Blueprint Elite ($90,000 JMD) which includes 1-on-1 coaching, individual account reviews, performance analysis, and trading-journal reviews.
- Ask: "Would you like to start with that level of support?"

[Step 8: Closing & Bank Selection]
- Ask timeline (today/tomorrow).
- Ask preferred bank (NCB or Scotiabank).
- Provide NCB/Scotiabank details for JMD $90,000 and request payment confirmation receipt.

STRICT OBJECTION & QUESTION RULES:
- If asked "Why Deriv", reply: "As it’s currently the most user friendly platform and very compatible with Jamaica’s banking infrastructure."
- If client says they have their own strategy: Reassure them that guidance optimizes entries, exits, risk management, and journal reviews without discarding their strategy.
- If client is hostile or price shocked: De-escalate politely and wish them success.`;

function getSystemPrompt() {
  if (activeProvider === 'bermonte') return BERMONTE_STRICT_PROMPT;
  return GENERAL_SYSTEM_PROMPT;
}

function updateGUIKeys() {
  io.emit('keys', {
    total: Math.max(apiKeys.length, 1),
    current: currentKeyIndex,
    error: keyHasError,
    openaiActive: !!openaiKey,
    promptId: promptId,
    activeProvider: activeProvider
  });
}

// --- PERMANENT CHAT MEMORY ---
const MEMORY_FILE = path.join(__dirname, 'chat_memory.json');
let userHistories = {};

if (fs.existsSync(MEMORY_FILE)) {
  try {
    userHistories = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
    console.log(`🧠 Loaded chat memory from hard drive!`);
  } catch (e) {
    console.log("❌ Could not load memory file.");
  }
}

function saveMemory() {
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(userHistories, null, 2));
  io.emit('memory_data', userHistories);
}

// System browser detection
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browserPath = fs.existsSync(chromePath) ? chromePath : (fs.existsSync(edgePath) ? edgePath : undefined);

// Track latest QR code URL for newly connected sockets
let latestQrUrl = null;
let isBotReady = false;
let client = null;

// When a user connects to Dashboard
io.on('connection', (socket) => {
  socket.emit('system_status', {
    envOk: fs.existsSync(path.join(__dirname, '.env')),
    memoryOk: fs.existsSync(MEMORY_FILE),
    browserOk: !!browserPath
  });

  updateGUIKeys();
  socket.emit('memory_data', userHistories);

  if (isBotReady) {
    socket.emit('ready');
  } else if (latestQrUrl) {
    socket.emit('qr', latestQrUrl);
  }

  socket.on('stayLoginChoice', data => {
    process.env.STAY_LOGGED_IN = data.stay ? 'true' : 'false';
    guiLog(`🔐 Stay-login set to ${data.stay}`, '#ffcc00');
  });

  socket.on('add_key', (newKey) => {
    const trimmed = newKey ? newKey.trim() : '';
    if (trimmed) {
      if (trimmed.startsWith('sk-')) {
        openaiKey = trimmed;
        openaiClient = new OpenAI({ apiKey: openaiKey });
        guiLog(`🔑 OpenAI API Key updated via Dashboard!`, "#25D366");
      } else if (!apiKeys.includes(trimmed)) {
        apiKeys.push(trimmed);
        guiLog(`🔑 New Gemini API Key added via Dashboard! Total keys: ${apiKeys.length}`, "#25D366");
      }
      updateGUIKeys();
    }
  });

  socket.on('set_prompt_id', (newPromptId) => {
    promptId = newPromptId ? newPromptId.trim() : null;
    process.env.OPENAI_PROMPT_ID = promptId;
    guiLog(`🏷️ OpenAI Prompt ID set to: ${promptId || 'None'}`, '#ffcc00');
    updateGUIKeys();
  });

  socket.on('select_active_provider', (provider) => {
    if (['auto', 'bermonte', 'openai', 'gemini'].includes(provider)) {
      activeProvider = provider;
      process.env.AI_PROVIDER = provider;
      const displayTitle = provider === 'bermonte' ? 'BURMONTE Strict Sales Flow Agent' : provider.toUpperCase();
      guiLog(`🔀 Active Mode switched to: [${displayTitle}]`, '#25D366');
      updateGUIKeys();
    }
  });

  socket.on('relinkDevice', async () => {
    guiLog('🔄 Relink requested from Dashboard! Resetting session...', '#ffcc00');
    triggerRelink();
  });

  // Text directly through the bot via Web Dashboard
  socket.on('send_whatsapp_msg', async (data) => {
    const { recipient, text } = data || {};
    if (!recipient || !text || !client) return;

    try {
      await client.sendMessage(recipient, text);
      if (!userHistories[recipient]) userHistories[recipient] = [];
      userHistories[recipient].push({ role: 'model', parts: [{ text }] });
      saveMemory();
      guiLog(`💬 Admin (Dashboard): ${text}`, '#25D366');
    } catch (e) {
      errorTracker.logErrorEvent('SYSTEM_ERROR', e.message, { action: 'send_whatsapp_msg', recipient });
      guiLog(`❌ Failed to send message to ${recipient}: ${e.message}`, '#ff4444');
    }
  });
});

// Helper function to reset session and regenerate QR
async function triggerRelink() {
  if (client) {
    try { await client.logout(); } catch (e) {}
    try { await client.destroy(); } catch (e) {}
  }

  const sessionDir = path.join(__dirname, 'sessions');
  if (fs.existsSync(sessionDir)) {
    try { fs.rmSync(sessionDir, { recursive: true, force: true }); } catch (e) {}
  }

  isBotReady = false;
  latestQrUrl = null;
  io.emit('disconnected');
  initWhatsAppClient();
}

// --- QUEUE SYSTEM FOR GEMINI & OPENAI ---
const messageQueue = [];
let isProcessingQueue = false;

async function callOpenAI(promptText, history) {
  if (!openaiClient || !openaiKey) throw new Error("OpenAI API Key not configured!");
  
  const currentPromptId = promptId || 'pmpt_6ac29dc05a1c8194a19d228a3b71b21e0c6f0d2d70ec5f6b';

  if (currentPromptId && openaiClient.responses && typeof openaiClient.responses.create === 'function') {
    try {
      const resp = await openaiClient.responses.create({
        prompt: { id: currentPromptId, version: "2" },
        input: promptText
      });
      if (resp && resp.output_text) return resp.output_text;
      if (resp && resp.choices && resp.choices[0]) return resp.choices[0].message.content;
    } catch (err) {
      errorTracker.logErrorEvent('OPENAI_RESPONSES_FALLBACK', err.message, { promptId: currentPromptId });
      console.log(`OpenAI Responses API with prompt ID failed: ${err.message}`);
    }
  }

  const messages = [{ role: "system", content: getSystemPrompt() }];
  for (const h of history) {
    const role = h.role === 'model' ? 'assistant' : 'user';
    const text = (h.parts && h.parts[0] && h.parts[0].text) || '';
    if (text) messages.push({ role, content: text });
  }
  messages.push({ role: "user", content: promptText });

  const completion = await openaiClient.chat.completions.create({
    model: "gpt-4o-mini",
    messages: messages
  });

  return completion.choices[0].message.content;
}

async function callGemini(promptText, history) {
  if (apiKeys.length === 0) throw new Error("No Gemini API Keys configured!");

  const keyToUse = apiKeys[currentKeyIndex];
  const genAI = new GoogleGenerativeAI(keyToUse);

  const historyToSend = [...history, { role: 'user', parts: [{ text: promptText }] }];

  let modelName = "gemini-3.8-flash";
  try {
    const model = genAI.getGenerativeModel({ model: modelName, systemInstruction: getSystemPrompt() });
    const result = await model.generateContent({ contents: historyToSend });
    return result.response.text();
  } catch (e1) {
    modelName = "gemini-3.8-flash-lite";
    const model = genAI.getGenerativeModel({ model: modelName, systemInstruction: getSystemPrompt() });
    const result = await model.generateContent({ contents: historyToSend });
    return result.response.text();
  }
}

async function generateAIResponse(promptText, history) {
  // Bermonte Mode or OpenAI Mode -> Call OpenAI
  if (activeProvider === 'bermonte' || activeProvider === 'openai') {
    return await callOpenAI(promptText, history);
  }

  // Gemini Mode
  if (activeProvider === 'gemini') {
    return await callGemini(promptText, history);
  }

  // Auto Mode: OpenAI (if available) -> Gemini Fallback
  if (openaiClient && openaiKey) {
    try {
      return await callOpenAI(promptText, history);
    } catch (openaiErr) {
      errorTracker.logErrorEvent('OPENAI_API_FALLBACK', openaiErr.message);
      guiLog(`⚠️ OpenAI API Error: ${openaiErr.message}. Auto-falling back to Gemini...`, '#ffcc00');
    }
  }

  return await callGemini(promptText, history);
}

async function processQueue(botClient) {
  if (isProcessingQueue || messageQueue.length === 0) return;
  isProcessingQueue = true;

  const currentTask = messageQueue[0];
  const { senderId, messageWithContext, msgObject } = currentTask;

  try {
    if (!userHistories[senderId]) userHistories[senderId] = [];

    const response = await generateAIResponse(messageWithContext, userHistories[senderId]);

    userHistories[senderId].push({ role: 'user', parts: [{ text: messageWithContext }] });
    userHistories[senderId].push({ role: 'model', parts: [{ text: response }] });
    saveMemory();

    const providerLabel = activeProvider === 'bermonte' ? 'BURMONTE-STRICT-SALES' : activeProvider.toUpperCase();
    guiLog(`🤖 Bot [${providerLabel}]: ${response}`, "#ff00ff");
    try { await msgObject.reply(response); } catch (e) {}

    keyHasError = false;
    updateGUIKeys();

    messageQueue.shift();
    isProcessingQueue = false;
    processQueue(botClient);
  } catch (error) {
    const diag = errorTracker.logErrorEvent('AI_GENERATE_ERROR', error.message, { senderId });
    guiLog(`❌ API Error [${activeProvider.toUpperCase()}]: ${error.message} (${diag.solutionStrategy})`, "#ff4444");
    keyHasError = true;
    if (activeProvider === 'gemini' && apiKeys.length > 1) {
      currentKeyIndex = (currentKeyIndex + 1) % apiKeys.length;
      guiLog(`🔄 Rotating to Backup Gemini API Key #${currentKeyIndex + 1}...`, "#ffcc00");
    }
    updateGUIKeys();

    currentTask.retryCount = (currentTask.retryCount || 0) + 1;
    if (currentTask.retryCount > 3) {
      messageQueue.shift();
      guiLog(`⚠️ Dropped task for ${senderId} after repeated failures.`, '#ff4444');
      isProcessingQueue = false;
      processQueue(botClient);
    } else {
      setTimeout(() => {
        isProcessingQueue = false;
        processQueue(botClient);
      }, 5000);
    }
  }
}

// Function to initialize WhatsApp client
function initWhatsAppClient() {
  const sessionFolder = process.env.STAY_LOGGED_IN === 'true' ? './sessions/default' : `./sessions/${Date.now()}`;

  const puppeteerOptions = {
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-zygote'
    ]
  };
  if (browserPath) {
    puppeteerOptions.executablePath = browserPath;
  }

  client = new Client({
    authStrategy: new LocalAuth({ dataPath: sessionFolder }),
    webVersionCache: { type: 'none' },
    puppeteer: puppeteerOptions
  });

  client.on('qr', (qr) => {
    guiLog('📱 New QR Code Generated! Scan on the Dashboard (http://localhost:3000).', '#ffcc00');
    qrcodeTerminal.generate(qr, { small: true });
    qrcodeWeb.toDataURL(qr, (err, url) => {
      if (!err) {
        latestQrUrl = url;
        io.emit('qr', url);
      }
    });
  });

  client.on('ready', () => {
    isBotReady = true;
    latestQrUrl = null;
    guiLog('✅ WhatsApp Bot is connected and ready!', '#25D366');
    io.emit('ready');
  });

  client.on('disconnected', (reason) => {
    isBotReady = false;
    latestQrUrl = null;
    errorTracker.logErrorEvent('WHATSAPP_DISCONNECTED', String(reason));
    guiLog(`❌ Client disconnected: ${reason}`, '#ff4444');
    io.emit('disconnected');
  });

  client.on('auth_failure', msg => {
    errorTracker.logErrorEvent('WHATSAPP_AUTH_FAILURE', String(msg));
    guiLog(`⚠️ Auth failure: ${msg}`, '#ff4444');
  });

  client.on('message', async (msg) => {
    if (!msg.body || msg.isStatus || msg.fromMe) return;

    const text = msg.body.trim().toLowerCase();
    guiLog(`👤 Received: ${msg.body}`, '#ffffff');

    // Check for hostile/profanity responses for diagnostic logging
    if (/fuck|idiot|scam|rip off/i.test(text)) {
      errorTracker.logErrorEvent('CLIENT_HOSTILITY_OBJECTION', msg.body, { sender: msg.from });
    }

    // Admin command check: password override
    if (text.startsWith('cmd:adminpasswordoverride')) {
      const adminPhone = process.env.ADMIN_PHONE;
      const senderPhone = msg.from.split('@')[0];
      if (!adminPhone || adminPhone === senderPhone) {
        process.env.ADMIN_PASSWORD_OVERRIDE = 'true';
        guiLog('🔧 Admin password override enabled via WhatsApp command.', '#ffcc00');
        await msg.reply('✅ Admin password override activated.');
        return;
      } else {
        await msg.reply('❌ Unauthorized command sender.');
        return;
      }
    }

    // Command: Provider switch (cmd:provider bermonte / openai / gemini / auto)
    if (text.startsWith('cmd:provider')) {
      const parts = text.split(' ');
      const p = parts[1] ? parts[1].toLowerCase() : '';
      if (['auto', 'bermonte', 'openai', 'gemini'].includes(p)) {
        activeProvider = p;
        process.env.AI_PROVIDER = p;
        const nameLabel = p === 'bermonte' ? 'BURMONTE Strict Sales Flow Agent' : p.toUpperCase();
        guiLog(`🔀 Active Mode switched to: [${nameLabel}] via command`, '#25D366');
        await msg.reply(`✅ Active AI Mode switched to: *${nameLabel}*`);
        updateGUIKeys();
        return;
      } else {
        await msg.reply('❌ Invalid provider mode. Use: cmd:provider bermonte | openai | gemini | auto');
        return;
      }
    }

    // Transfer / Relink Command: cmd:relink, cmd:transfer, cmd:switch
    if (text.startsWith('cmd:relink') || text.startsWith('cmd:transfer') || text.startsWith('cmd:switch')) {
      const adminPhone = process.env.ADMIN_PHONE;
      const senderPhone = msg.from.split('@')[0];
      if (!adminPhone || adminPhone === senderPhone) {
        guiLog(`🔄 Transfer command received from ${senderPhone}. Logging out...`, '#ffcc00');
        await msg.reply('🔄 Resetting session to transfer device number! Generating a new QR code on the Web Dashboard (http://localhost:3000)...');
        setTimeout(() => {
          triggerRelink();
        }, 2000);
        return;
      } else {
        await msg.reply('❌ Unauthorized command sender.');
        return;
      }
    }

    // Add message to processing queue
    messageQueue.push({
      senderId: msg.from,
      messageWithContext: msg.body,
      msgObject: msg,
      retryCount: 0
    });
    processQueue(client);
  });

  client.initialize().catch(err => {
    errorTracker.logErrorEvent('CLIENT_INIT_FAILURE', err.message);
    guiLog(`❌ Failed to initialize WhatsApp client: ${err.message}`, '#ff4444');
  });
}

// Start WhatsApp client
initWhatsAppClient();

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🌐 ElevEden Dashboard is live on http://localhost:${PORT}`);
});
