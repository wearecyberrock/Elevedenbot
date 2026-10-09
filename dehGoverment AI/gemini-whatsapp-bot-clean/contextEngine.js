const { jsonCompletion } = require('./llm');

async function extractPersonaAndMove(_unusedApiKey, chatHistory, botReplyText, currentProfile = {}) {
  const recent = (chatHistory || []).slice(-16).map(m => {
    const who = m.role === 'model' ? 'BOT' : 'CLIENT';
    const text = (m.parts && m.parts[0] && m.parts[0].text) || '';
    return `${who}: ${text.replace(/<\/?customer_message>/g, '').slice(0, 500)}`;
  }).join('\n');

  const prompt = `You are the Context Engine. Analyze the conversation and the bot's latest reply.
Update the persona profile based ONLY on the client's explicit statements. Do not invent details or infer wealth, age, address, intelligence, mental health, ethnicity or other personal attributes from language or tone. Budget tier means their explicitly stated course budget, not their financial status. Use unknown when facts are missing. Communication style describes only this conversation and is not a permanent personality judgment.
Label the bot's latest move.

Conversation so far:
${recent}

Bot's latest reply:
"${String(botReplyText || '').slice(0, 800)}"

Previous Profile:
${JSON.stringify(currentProfile)}

Return strictly valid JSON in this format:
{
  "bot_move": "opener|ask_experience|ask_budget|send_link|price_pitch|tier_overview|empathy|objection_handling|close_attempt|follow_up|handoff|other",
  "persona_profile": {
    "experience_level": "beginner|intermediate|advanced|unknown",
    "budget_tier": "low|medium|high|unknown",
    "communication_style": "brief|analytical|emotional|skeptical|unknown"
  }
}`;

  try {
    const out = await jsonCompletion(prompt, { temperature: 0 });
    if (!out || !out.persona_profile) throw new Error('bad shape');
    return out;
  } catch (e) {
    console.error('Context Engine failed:', e.message);
    return { bot_move: 'unknown', persona_profile: currentProfile };
  }
}

module.exports = { extractPersonaAndMove };
