// Backend socket handlers & Automatic Cold-Lead Re-Engagement Watcher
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
    const MIN_COLD_MS = 5 * 60 * 1000;   // 5 minutes quiet
    const MAX_COLD_MS = 60 * 60 * 1000;  // Within the last 60 minutes (currently talking)

    for (const [chatId, history] of Object.entries(userHistories || {})) {
      if (!Array.isArray(history) || history.length < 2) continue;
      if (chatId.endsWith('@g.us') || chatId === 'status@broadcast') continue;

      // Skip developer/creator test chat
      const rawNum = chatId.split('@')[0];
      if (rawNum === '109053598531679' || rawNum === '18768090451') continue;

      // Skip chats paused for human handoff or ignored
      if ((humanHandoffs && humanHandoffs[chatId]) || (ignoredChats && ignoredChats[chatId])) continue;

      const lastMsg = history[history.length - 1];
      if (!lastMsg || lastMsg.role !== 'model') continue;

      // Never send more than one automatic cold follow-up after the customer's last reply
      if (lastMsg.autoColdFollowup) continue;

      // Find the customer's last message
      const lastUserMsg = [...history].reverse().find(m => m.role === 'user');
      if (!lastUserMsg) continue;

      // Never send more than one automatic cold follow-up after the customer's last message
      const lastUserIdx = history.lastIndexOf(lastUserMsg);
      const alreadyFollowedUp = history.slice(lastUserIdx + 1).some(m => m.autoColdFollowup);
      if (alreadyFollowedUp) continue;

      // Skip if customer explicitly ended the conversation ("No thank you", "Bye", etc.)
      const lastUserText = String(lastUserMsg.text || lastUserMsg.parts?.[0]?.text || '').trim();
      if (/^(no\.?\s*thank|no thanks|not interested|bye|goodbye|stop|have a (good|great) day)/i.test(lastUserText)) {
        continue;
      }

      const lastTime = Number(lastMsg.time || lastMsg.at || 0);
      if (!lastTime) continue;

      const idleMs = now - lastTime;
      if (idleMs < MIN_COLD_MS || idleMs > MAX_COLD_MS) continue;

      if (coldLeadInFlight.has(chatId)) continue;
      coldLeadInFlight.add(chatId);

      try {
        const idleMins = Math.round(idleMs / 60000);
        const profile = (contactProfiles && contactProfiles[rawNum]) || {};
        const name = profile.name || '';
        const transcript = historyAsText ? historyAsText(history, 10) : '';

        const prompt = `You are the friendly sales assistant for BURMONTE Blueprint Academy (Jamaican trading education & mentorship academy).
You were just actively chatting with ${name || 'this customer'} ${idleMins} minutes ago, and they suddenly went quiet after your last message.

Recent conversation:
${transcript}

Write a short, natural 1-to-2 sentence follow-up WhatsApp message:
1. Start warmly like "Hey, are you still on board?" or "Hey! Just checking if you're still with me—"
2. Mention a specific, relevant extra value we provide that directly connects to what they just asked about (for example: we provide live step-by-step trading sessions, 1-on-1 mentorship, risk management guidance, and a free demo account setup walkthrough so beginners can practice and learn much faster without guessing on their own).
3. End with a friendly, low-pressure question to re-engage them.
4. Output ONLY the message text to send, no quotes.`;

        let followUpText = '';
        try {
          followUpText = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
        } catch (aiErr) {
          followUpText = "Hey, are you still on board? We also provide step-by-step live trading walkthroughs, mentorship, and a free demo setup guide so you don't have to figure it out alone—would you like me to walk you through how we get beginners started?";
        }

        if (!followUpText) continue;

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

        // Ensure chat is not flagged for human handoff after bot follow-up
        if (humanHandoffs && humanHandoffs[chatId]) {
          delete humanHandoffs[chatId];
          try { if (context.savePrimaryHandoffs) context.savePrimaryHandoffs(); } catch (e) {}
          io.emit('handoff_status', humanHandoffs);
        }

        try { saveMemory(); } catch (e) {}
        io.emit('memory_data', userHistories);
        guiLog(`⏰ [Auto Cold-Lead Check-in] ${chatId} went cold (${idleMins}m) — sent: "${followUpText.slice(0, 70)}..."`, '#25D366');
      } catch (err) {
        guiLog(`⚠️ [Auto Cold-Lead Check-in] Failed for ${chatId}: ${err.message}`, '#ffcc00');
      } finally {
        coldLeadInFlight.delete(chatId);
      }
    }
  }

  // Run an initial scan 12 seconds after startup (once WhatsApp finishes restoring session), then every 45 seconds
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

  // Ensure the background 5-10 min cold-lead watcher is running
  startColdLeadWatcher(io, context);

  function resolveClient() {
    return typeof getClient === 'function' ? getClient() : client;
  }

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

        // Clear any stuck human handoff so AI auto-replies when the customer answers back
        if (humanHandoffs && humanHandoffs[recipient]) {
          delete humanHandoffs[recipient];
        }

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
