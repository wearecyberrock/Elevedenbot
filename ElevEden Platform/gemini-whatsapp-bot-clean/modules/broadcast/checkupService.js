const fs = require('fs');
const path = require('path');
const { scriptFrom } = require('../business/salesPlaybook');
const { deriveJourney } = require('../business/customerJourney');
const { salesBlocked } = require('../../customerService');

// Shared by automatic, Hunt, generated and manual follow-ups. Never reset handoffs to sell.
function followupBlocked(history = [], profile = {}) {
  return salesBlocked({ history, journey: deriveJourney(history, '', profile.journey, profile) });
}

// The lead said they are going away for now (sleep, work, later): no automatic chase in this session.
const AWAY = /\b(?:sleep(?:ing|y)?|bed(?:time)?|good ?night|gn|tired|busy|at work|working|driving|later|tomorrow|talk soon|ttyl|brb|gtg|got(?:ta)? go|in class|at church)\b|\b(?:me|mi) a go\b/i;

// The playbook's link step (cached by file time), so follow-ups use the client's own wording.
const PLAYBOOK_FILE = path.join(__dirname, '..', '..', 'knowledge', 'playbook.md');
let playbookCache = { mtime: 0, script: null };
function playbookScript() {
  try {
    const mtime = fs.statSync(PLAYBOOK_FILE).mtimeMs;
    if (mtime !== playbookCache.mtime) playbookCache = { mtime, script: scriptFrom(fs.readFileSync(PLAYBOOK_FILE, 'utf8')) };
    return playbookCache.script;
  } catch { return null; }
}

// Persistent Hunt Mode state (Global & Per-Chat)
const HUNT_MODE_FILE = path.join(__dirname, '..', '..', 'data', 'hunt_mode.json');
let huntState = { global: false, chats: {} };

function loadHuntState() {
  try {
    if (fs.existsSync(HUNT_MODE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(HUNT_MODE_FILE, 'utf8'));
      huntState = {
        global: !!parsed.global,
        chats: (parsed.chats && typeof parsed.chats === 'object') ? parsed.chats : {}
      };
    }
  } catch (e) {
    huntState = { global: false, chats: {} };
  }
}

function saveHuntState() {
  try {
    fs.mkdirSync(path.dirname(HUNT_MODE_FILE), { recursive: true });
    fs.writeFileSync(HUNT_MODE_FILE, JSON.stringify(huntState, null, 2));
  } catch (e) {}
}

loadHuntState();

function isHuntModeActive(chatId) {
  if (huntState.global) return true;
  if (!chatId) return false;
  return !!huntState.chats[chatId];
}

function getHuntState() {
  return huntState;
}

// Backend socket handlers & Automatic Cold-Lead / Hunt Re-Engagement Watcher
let coldLeadWatcherInterval = null;
const coldLeadInFlight = new Set();

function startColdLeadWatcher(io, context) {
  if (coldLeadWatcherInterval) return; // Singleton guard

  const {
    userHistories,
    getClient,
    client,
    isBotReady,
    saveMemory,
    guiLog,
    llm,
    contactProfiles,
    historyAsText,
    humanHandoffs,
    ignoredChats
  } = context;

  function resolveClient() {
    return typeof getClient === 'function' ? getClient() : client;
  }

  async function scanColdLeads() {
    const activeClient = resolveClient();
    if (!activeClient || !isBotReady()) return;

    const now = Date.now();
    const STANDARD_COLD_MS = 5 * 60 * 1000; // 5 minutes quiet for standard chats
    const HUNT_COLD_MS = 3 * 60 * 1000;     // 3 minutes quiet when Hunt Mode is ON
    const MAX_COLD_MS = 90 * 60 * 1000;      // Active conversation window (90 mins)

    for (const [chatId, history] of Object.entries(userHistories || {})) {
      if (!Array.isArray(history) || history.length < 1) continue;
      if (chatId.endsWith('@g.us') || chatId === 'status@broadcast') continue;

      // Skip developer/creator test chat
      const rawNum = chatId.split('@')[0];
      if (rawNum === '109053598531679' || rawNum === '18768090451') continue;

      // Skip chats paused for human handoff or ignored
      if ((humanHandoffs && humanHandoffs[chatId]) || (ignoredChats && ignoredChats[chatId])) continue;
      if (followupBlocked(history, contactProfiles?.[rawNum])) continue;

      const huntActive = isHuntModeActive(chatId);
      const lastMsg = history[history.length - 1];
      if (!lastMsg || lastMsg.role !== 'model') continue;

      // Find the customer's last message
      const lastUserMsg = [...history].reverse().find(m => m.role === 'user');
      if (!lastUserMsg) continue;

      const lastUserIdx = history.lastIndexOf(lastUserMsg);
      const followupsSinceUser = history.slice(lastUserIdx + 1).filter(m => m.autoColdFollowup).length;

      // Standard mode: max 1 auto follow-up per customer reply. Hunt Mode: max 2 spaced follow-ups (3m, then 15m).
      const maxFollowups = huntActive ? 2 : 1;
      if (followupsSinceUser >= maxFollowups) continue;

      // Skip if customer explicitly ended the conversation ("No thank you", "Bye", etc.)
      const lastUserText = String(lastUserMsg.text || lastUserMsg.parts?.[0]?.text || '').trim();
      if (/^(no\.?\s*thank|no thanks|not interested|bye|goodbye|stop|have a (good|great) day)/i.test(lastUserText)) {
        continue;
      }
      // They said they are going to sleep, are busy or will come back later: do not chase them minutes later
      // (a lead was asked "Did you sleep well?" five minutes after saying "Me a go sleep").
      if (AWAY.test(lastUserText)) continue;

      const lastTime = Number(lastMsg.time || lastMsg.at || 0);
      if (!lastTime) continue;

      const idleMs = now - lastTime;
      const requiredWaitMs = !huntActive
        ? STANDARD_COLD_MS
        : (followupsSinceUser === 0 ? HUNT_COLD_MS : 15 * 60 * 1000);

      if (idleMs < requiredWaitMs || idleMs > MAX_COLD_MS) continue;

      if (coldLeadInFlight.has(chatId)) continue;
      coldLeadInFlight.add(chatId);

      try {
        const idleMins = Math.round(idleMs / 60000);
        const profile = (contactProfiles && contactProfiles[rawNum]) || {};
        const name = profile.name || '';
        const transcript = historyAsText ? historyAsText(history, 12) : '';
        const alreadySentLink = history.some(m => (m.role === 'model' || m.role === 'assistant') && String(m.text || m.parts?.[0]?.text || '').includes('track.deriv.com'));

        const prompt = huntActive
          ? `You are in 🔥 HUNT MODE as an Elite WhatsApp Sales Closer for BURMONTE Blueprint Academy (Jamaican trading education & mentorship academy).
You were chatting with ${name || 'this prospect'} ${idleMins} minutes ago and they went quiet.

Recent conversation:
${transcript}

Apply the NEPQ + CLOSER + Micro-Commitment framework to write a punchy 1-to-2 sentence WhatsApp message (under 35 words):
- Drop their guard warmly ("Hey ${name ? name : 'there'}, quick question—" or "Hey, you still on board with me?")
- Bridge to a high-value outcome we provide that matches their last message (e.g. live step-by-step trade walkthroughs, risk management blueprint, 1-on-1 mentorship, or ${alreadySentLink ? 'checking if they finished opening their free Deriv account' : 'getting their free Deriv practice & live account set up: https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/'}).
- End with ONE easy micro-commitment question they can reply to in 5 seconds.
- Output ONLY the message text, no quotes.`
          : `You are the friendly sales assistant for BURMONTE Blueprint Academy (Jamaican trading education & mentorship academy).
You were just actively chatting with ${name || 'this customer'} ${idleMins} minutes ago, and they suddenly went quiet after your last message.

Recent conversation:
${transcript}

Write a short, natural 1-to-2 sentence follow-up WhatsApp message:
1. Start warmly like "Hey, are you still on board?" or "Hey! Just checking if you're still with me—"
2. Bring them back to the next step of the BURMONTE sales process (account setup, their trading goals, choosing a package or payment). Do NOT mention anything unrelated they talked about (food, sleep, personal life). You may mention one relevant thing we provide (live step-by-step trading sessions, 1-on-1 mentorship, risk management guidance).
3. End with a friendly, low-pressure question to re-engage them.
4. Output ONLY the message text to send, no quotes.`;

        let followUpText = '';
        // While the setup step is still open, follow up in the playbook's own words with the link: no AI call,
        // no tokens, no drifting into whatever the lead chatted about.
        const script = playbookScript();
        const hasAccount = profile?.journey?.facts?.account?.value === 'existing';
        if (!huntActive && script && !hasAccount) {
          const first = String(name || profile?.journey?.facts?.name?.value || '').trim().split(/\s+/)[0];
          const hey = first ? `Hey ${first},` : 'Hey,';
          followUpText = alreadySentLink
            ? `${hey} were you able to create your Deriv account with the setup link? ${script.closing}`
            : `${hey} whenever you’re ready, the first step is to create your Deriv account through our setup link:\n\n${script.link}\n\n${script.closing}`;
        }
        if (!followUpText) try {
          followUpText = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
        } catch (aiErr) {
          followUpText = "Hey, are you still on board? We also provide step-by-step live trading walkthroughs, mentorship, and a free demo setup guide so you don't have to figure it out alone—would you like me to walk you through how we get beginners started?";
        }

        if (!followUpText) continue;
        if (humanHandoffs?.[chatId] || ignoredChats?.[chatId] || followupBlocked(userHistories[chatId], contactProfiles?.[rawNum])) continue;

        // Record in chat memory BEFORE sendMessage so message_create recognizes it as a bot message
        lastMsg.autoColdFollowup = true;
        userHistories[chatId].push({
          role: 'model',
          time: Date.now(),
          at: Date.now(),
          sender: 'bot',
          autoColdFollowup: true,
          parts: [{ text: followUpText }],
          text: followUpText
        });

        await activeClient.sendMessage(chatId, followUpText);

        try { saveMemory(); } catch (e) {}
        io.emit('memory_data', userHistories);
        guiLog(`${huntActive ? '🔥 [HUNT MODE Auto-Push]' : '⏰ [Auto Cold-Lead Check-in]'} ${chatId} (${idleMins}m quiet) — sent: "${followUpText.slice(0, 75)}..."`, '#25D366');
      } catch (err) {
        guiLog(`⚠️ [Auto Check-in] Failed for ${chatId}: ${err.message}`, '#ffcc00');
      } finally {
        coldLeadInFlight.delete(chatId);
      }
    }
  }

  setTimeout(scanColdLeads, 12000);
  coldLeadWatcherInterval = setInterval(scanColdLeads, 45000);
}

module.exports = function registerCheckupAndBroadcast(socket, io, context) {
  const {
    userHistories,
    client,
    getClient,
    isBotReady,
    saveMemory,
    guiLog,
    llm,
    primaryBusinessBot,
    contactProfiles,
    historyAsText,
    humanHandoffs,
    savePrimaryHandoffs
  } = context;

  // Ensure the background cold-lead & hunt watcher is running
  startColdLeadWatcher(io, context);

  function resolveClient() {
    return typeof getClient === 'function' ? getClient() : client;
  }

  // Send current Hunt Mode state on connect
  socket.emit('hunt_mode_state', huntState);

  socket.on('get_hunt_mode', () => {
    socket.emit('hunt_mode_state', huntState);
  });

  // Toggle Hunt Mode (Global or Per-Chat)
  socket.on('toggle_hunt_mode', ({ scope, chatId, enabled }) => {
    if (scope === 'global') {
      huntState.global = typeof enabled === 'boolean' ? enabled : !huntState.global;
      saveHuntState();
      io.emit('hunt_mode_state', huntState);
      guiLog(
        huntState.global
          ? '🔥 [HUNT MODE: GLOBAL ON] AI is now an aggressive NEPQ/CLOSER Sales Expert across ALL chats!'
          : '🎯 [HUNT MODE: GLOBAL OFF] Returned to standard conversational mode (per-chat Hunt settings still apply).',
        huntState.global ? '#ff6d00' : '#ffcc00'
      );
      return;
    }

    if (scope === 'chat' && chatId) {
      const next = typeof enabled === 'boolean' ? enabled : !huntState.chats[chatId];
      if (next) {
        huntState.chats[chatId] = true;
      } else {
        delete huntState.chats[chatId];
      }
      saveHuntState();
      io.emit('hunt_mode_state', huntState);
      guiLog(
        next
          ? `🔥 [HUNT MODE ON] AI is now actively hunting & closing ${chatId}!`
          : `🎯 [HUNT MODE OFF] Standard mode restored for ${chatId}.`,
        next ? '#ff6d00' : '#ffcc00'
      );
    }
  });

  // Proactive Initiative: "Text First" (New Number or Cold Lead) or "Push Funnel Now" on Selected Chat
  socket.on('hunt_initiate', async ({ chatId, phone, customGoal }) => {
    const activeClient = resolveClient();
    if (!activeClient || !isBotReady()) {
      guiLog('❌ WhatsApp phone is not connected. Link your phone first.', '#ff4444');
      socket.emit('hunt_initiate_result', { ok: false, error: 'WhatsApp phone is not connected yet.' });
      return;
    }

    let targetId = chatId || '';
    if (!targetId && phone) {
      const cleanDigits = String(phone).replace(/[^0-9]/g, '');
      if (!cleanDigits) {
        socket.emit('hunt_initiate_result', { ok: false, error: 'Please enter a valid phone number.' });
        return;
      }
      targetId = cleanDigits + '@c.us';
    }

    if (!targetId) {
      socket.emit('hunt_initiate_result', { ok: false, error: 'Select a chat or enter a phone number first.' });
      return;
    }

    if (humanHandoffs?.[targetId] || context.ignoredChats?.[targetId] || followupBlocked(userHistories[targetId], contactProfiles?.[targetId.split('@')[0]])) {
      socket.emit('hunt_initiate_result', { ok: false, error: 'Sales follow-up is paused for this conversation.' });
      return;
    }
    // Automatically enable Hunt Mode for this target chat
    huntState.chats[targetId] = true;
    saveHuntState();
    io.emit('hunt_mode_state', huntState);

    guiLog(`🔥 [HUNT INITIATIVE] Crafting proactive closer message for ${targetId}...`, '#ff6d00');

    try {
      const history = userHistories[targetId] || [];
      const rawNum = targetId.split('@')[0];
      const profile = (contactProfiles && contactProfiles[rawNum]) || {};
      const name = profile.name || '';
      const transcript = historyAsText ? historyAsText(history, 15) : '';
      const alreadySentLink = history.some(m => (m.role === 'model' || m.role === 'assistant') && String(m.text || m.parts?.[0]?.text || '').includes('track.deriv.com'));

      const isBrandNew = history.length === 0;
      const prompt = isBrandNew
        ? `You are in 🔥 HUNT MODE as an Elite WhatsApp Sales Closer for BURMONTE Blueprint Academy (Jamaica's premier trading education & mentorship academy).
You are TEXTING THIS PROSPECT FIRST to initiate a warm, high-converting sales conversation.
Prospect Name: ${name || 'there'}
${customGoal ? `Special Context/Note: ${customGoal}` : ''}

Write a short, magnetic 2-sentence permission-based WhatsApp opener (NEPQ style, max 35 words):
- Greet them warmly like a real Jamaican mentor reaching out ("Hey${name ? ' ' + name : ''}! Reaching out from BURMONTE Blueprint Academy.")
- Ask ONE low-friction curiosity question to get them talking (e.g. asking if they're already trading the markets or looking to learn how to build a second income stream from scratch with our step-by-step blueprint).
- Output ONLY the message text to send, no quotes.`
        : `You are in 🔥 HUNT MODE as an Elite WhatsApp Sales Closer for BURMONTE Blueprint Academy (Jamaican trading education & mentorship academy).
Review the conversation history below with ${name || 'this prospect'} and take the initiative to move them to the VERY NEXT stage of the sales funnel right now.
${customGoal ? `Admin Directive: ${customGoal}` : ''}

Recent conversation:
${transcript}

Our Funnel Stages & Offers:
1. Uncover their goal (side income vs full-time) & experience level.
2. Get them to open their free practice/live broker account via our official Deriv signup link: https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/ (${alreadySentLink ? 'Link was ALREADY sent earlier—ask if they finished opening it or need help!' : 'Link has NOT been sent yet—if they showed interest in starting/learning, include the link now!'}).
3. Recommend the right package:
   - Blueprint Starter ($25,000 JMD): Full course, weekly mentorship, risk management, community.
   - Blueprint Pro ($50,000 JMD): Adds live trading sessions, real-time execution walkthroughs, account reviews.
   - Blueprint Elite ($100,000 JMD): Adds 1-on-1 coaching, personal journal review, custom plan.
4. Close payment via NCB, Scotiabank, or international payment link.

Write a punchy, confident 1-to-3 sentence WhatsApp message (max 45 words) that bridges from where the chat left off and ends with ONE clear micro-commitment question. Output ONLY the message text, no quotes.`;

      let textToSend = '';
      try {
        textToSend = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
      } catch (aiErr) {
        textToSend = isBrandNew
          ? "Hey! Reaching out from BURMONTE Blueprint Academy—quick question, are you currently trading the markets yet, or looking to learn how to build a consistent side income from scratch?"
          : "Hey! Just following up on our chat—are you still looking to get your trading blueprint and free practice account set up with us this week?";
      }

      if (humanHandoffs?.[targetId] || context.ignoredChats?.[targetId] || followupBlocked(userHistories[targetId], contactProfiles?.[rawNum])) {
        socket.emit('hunt_initiate_result', { ok: false, error: 'Sales follow-up is paused for this conversation.' });
        return;
      }
      // Record in chat memory BEFORE sendMessage so message_create recognizes it as a bot message
      if (!userHistories[targetId]) userHistories[targetId] = [];
      userHistories[targetId].push({
        role: 'model',
        time: Date.now(),
        at: Date.now(),
        sender: 'bot',
        autoColdFollowup: true,
        parts: [{ text: textToSend }],
        text: textToSend
      });

      await activeClient.sendMessage(targetId, textToSend);

      try { saveMemory(); } catch (e) {}
      io.emit('memory_data', userHistories);
      guiLog(`🔥 [HUNT SENT] Proactive message dispatched to ${targetId}: "${textToSend}"`, '#25D366');
      socket.emit('hunt_initiate_result', { ok: true, chatId: targetId, text: textToSend });
    } catch (err) {
      guiLog(`❌ [HUNT ERROR] Could not send to ${targetId}: ${err.message}`, '#ff4444');
      socket.emit('hunt_initiate_result', { ok: false, error: err.message });
    }
  });

  // 1. Single Bot Check-up (Audit or Check-in directly from UI)
  socket.on('bot_checkup', async ({ recipient }) => {
    if (!recipient) {
      guiLog('⚠️ Please select a conversation first for Bot Check-up.', '#ffcc00');
      socket.emit('bot_checkup_result', { recipient: null, error: 'Please select a conversation first.' });
      return;
    }
    guiLog(`🔍 Running AI Check-up on conversation: ${recipient}...`, '#2f7cf6');

    try {
      const history = userHistories[recipient] || [];
      const transcript = historyAsText ? historyAsText(history, 20) : '';
      const prompt = `You are an expert sales manager auditing an active WhatsApp sales conversation for BURMONTE Blueprint Academy.
Review this recent conversation:
${transcript || 'No messages yet.'}

Provide a concise 3-sentence summary:
1. Current Customer Status & Stage.
2. What objection, question, or need remains open.
3. Recommended exact next move for the bot/staff.`;

      const analysis = await llm.textCompletion(prompt, { prefer: 'gemini' });
      guiLog(`✅ Bot Check-up complete for ${recipient}:\n${analysis.trim()}`, '#25D366');
      socket.emit('bot_checkup_result', { recipient, analysis: analysis.trim() });
    } catch(err) {
      guiLog(`❌ Bot Check-up failed: ${err.message}`, '#ff4444');
      socket.emit('bot_checkup_result', { recipient, error: err.message });
    }
  });

  // 2. Generate Contextual Check-up Message for a specific contact
  socket.on('generate_checkup_msg', async ({ recipient }) => {
    if (!recipient) return;
    if (humanHandoffs?.[recipient] || context.ignoredChats?.[recipient] || followupBlocked(userHistories[recipient], contactProfiles?.[recipient.split('@')[0]])) {
      socket.emit('generated_checkup_msg', { recipient, text: '', error: 'Sales follow-up is paused for this conversation.' });
      return;
    }
    try {
      const history = userHistories[recipient] || [];
      const number = recipient.split('@')[0];
      const profile = (contactProfiles && contactProfiles[number]) || {};
      const name = profile.name || '';
      const transcript = historyAsText ? historyAsText(history, 15) : '';

      const prompt = `You are the friendly, helpful sales assistant for BURMONTE Blueprint Academy (Jamaican trading academy).
Draft a short, natural 1-to-2 sentence follow-up check-in WhatsApp message for this lead:
Lead name: ${name || 'friend'}
Recent chat context:
${transcript || 'Quiet lead, no recent messages.'}

Guidelines:
- Warm, polite Jamaican customer service tone.
- Friendly check-in based on their last topic (e.g. trading account setup, package inquiry, or checking in).
- Do NOT be pushy or aggressive.
- Output ONLY the text to send, nothing else.`;

      const generated = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
      socket.emit('generated_checkup_msg', { recipient, text: generated });
    } catch(err) {
      socket.emit('generated_checkup_msg', { recipient, text: "Hey! Just checking in to see if you had any questions about the trading blueprint we discussed?" });
    }
  });

  // 3. Auto-Send / Broadcast to multiple contacts (Manual text or Auto-Generated per contact)
  socket.on('broadcast_send', async ({ recipients, mode, manualText }) => {
    const activeClient = resolveClient();

    if (!recipients || !recipients.length) {
      guiLog('⚠️ No recipients selected for broadcast.', '#ffcc00');
      socket.emit('broadcast_complete', { sentCount: 0, failCount: 0, error: 'No recipients selected.' });
      return;
    }
    if (!activeClient || !isBotReady()) {
      guiLog('❌ WhatsApp phone is not connected. Link your phone first.', '#ff4444');
      socket.emit('broadcast_complete', { sentCount: 0, failCount: 0, error: 'WhatsApp phone is not connected yet. Please connect your phone first.' });
      return;
    }

    guiLog(`🚀 Starting follow-up broadcast to ${recipients.length} contact(s) [Mode: ${mode}]...`, '#2f7cf6');

    let sentCount = 0;
    let failCount = 0;

    for (const recipient of recipients) {
      try {
        if (humanHandoffs?.[recipient] || context.ignoredChats?.[recipient] || followupBlocked(userHistories[recipient], contactProfiles?.[recipient.split('@')[0]])) {
          failCount++;
          continue;
        }
        let textToSend = manualText;

        if (mode === 'auto') {
          const history = userHistories[recipient] || [];
          const number = recipient.split('@')[0];
          const profile = (contactProfiles && contactProfiles[number]) || {};
          const name = profile.name || '';
          const transcript = historyAsText ? historyAsText(history, 12) : '';

          const prompt = `Draft a personalized 1-2 sentence follow-up WhatsApp message for ${name || 'this customer'} based on their conversation history:
${transcript || 'Customer inquired earlier.'}
Jamaican trading academy context (BURMONTE Blueprint Academy). Start warmly like "Hey, are you still on board?" and mention a relevant benefit we provide. Output ONLY the message text.`;

          try {
            textToSend = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
          } catch (aiErr) {
            textToSend = "Hey! Just checking in to see how everything is going and if you had any questions about what we discussed?";
          }
        }

        if (!textToSend) {
          textToSend = "Hey! Just checking in to see if you had any questions about what we discussed?";
        }

        if (humanHandoffs?.[recipient] || context.ignoredChats?.[recipient] || followupBlocked(userHistories[recipient], contactProfiles?.[recipient.split('@')[0]])) {
          failCount++;
          continue;
        }
        // Record in chat memory BEFORE sendMessage so message_create recognizes it as a bot message
        if (!userHistories[recipient]) userHistories[recipient] = [];
        userHistories[recipient].push({
          role: 'model',
          time: Date.now(),
          at: Date.now(),
          sender: 'bot',
          autoColdFollowup: true,
          parts: [{ text: textToSend }],
          text: textToSend
        });

        // Send via active WhatsApp client
        await activeClient.sendMessage(recipient, textToSend);

        sentCount++;
        guiLog(`📤 Follow-up sent to ${recipient}: "${textToSend.slice(0, 50)}..."`, '#25D366');

        // Stagger sends by 2.5 seconds to avoid spam triggers
        if (recipients.length > 1) {
          await new Promise(r => setTimeout(r, 2500));
        }
      } catch(err) {
        failCount++;
        guiLog(`⚠️ Could not send to ${recipient}: ${err.message}`, '#ffcc00');
      }
    }

    try { saveMemory(); } catch(e) {}
    try { if (savePrimaryHandoffs) savePrimaryHandoffs(); } catch(e) {}
    io.emit('memory_data', userHistories);
    if (humanHandoffs) io.emit('handoff_list', humanHandoffs);
    guiLog(`🎉 Broadcast finished: ${sentCount} sent, ${failCount} failed.`, '#25D366');
    socket.emit('broadcast_complete', { sentCount, failCount });
  });
};

module.exports.startColdLeadWatcher = startColdLeadWatcher;
module.exports.isHuntModeActive = isHuntModeActive;
module.exports.getHuntState = getHuntState;
module.exports.followupBlocked = followupBlocked;
