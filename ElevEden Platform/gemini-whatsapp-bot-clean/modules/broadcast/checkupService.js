// Backend socket handlers for Auto-Send Checkup & Bot Checkup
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
Jamaican trading academy context (BURMONTE Blueprint Academy). Keep it warm, natural, and focused on helping them. Output ONLY the message text.`;

          try {
            textToSend = (await llm.textCompletion(prompt, { prefer: 'gemini' })).trim().replace(/^["']|["']$/g, '');
          } catch (aiErr) {
            textToSend = "Hey! Just checking in to see how everything is going and if you had any questions about what we discussed?";
          }
        }

        if (!textToSend) {
          textToSend = "Hey! Just checking in to see if you had any questions about what we discussed?";
        }

        // Send via active WhatsApp client
        await activeClient.sendMessage(recipient, textToSend);

        // Record in chat memory
        if (!userHistories[recipient]) userHistories[recipient] = [];
        userHistories[recipient].push({
          role: 'model',
          time: Date.now(),
          sender: 'bot',
          parts: [{ text: textToSend }]
        });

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
