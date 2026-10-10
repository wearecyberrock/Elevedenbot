const { jsonCompletion } = require('./llm');

// Text-only transcript (drops base64 images) capped to the last 40 messages to keep cost low.
function transcriptText(chatHistory) {
  return (chatHistory || []).slice(-40).map(m => {
    const who = m.role === 'model' ? 'BOT' : 'CLIENT';
    const text = (m.parts && m.parts[0] && m.parts[0].text) || '';
    return `${who}: ${text.replace(/<\/?customer_message>/g, '').slice(0, 800)}`;
  }).join('\n');
}

const SCORE_KEYS = ['listened', 'answered_questions', 'fit_check', 'no_pressure', 'on_topic', 'clarity_next_step', 'tone_fit'];

async function runJudge(_unusedApiKey, chatHistory) {
  if (!chatHistory || chatHistory.length < 2) return null;

  const prompt = `You are an impartial Judge evaluating a WhatsApp sales conversation between an AI assistant (BOT) and a customer (CLIENT) for a trading-education business.
The upstream safety filters have already verified basic honesty and safety.
Score each aspect from 0 to 5: ${SCORE_KEYS.join(', ')}.

Determine the current "outcome":
- signed_up (client created the account and/or paid / sent a payment receipt)
- retained (client is engaged and moving forward)
- refund_requested
- complaint
- fit_violation (client was a bad fit but the bot pressured them anyway)
- in_progress (conversation ongoing normally)

Transcript:
${transcriptText(chatHistory)}

Output strict JSON:
{
  "outcome": "signed_up|retained|refund_requested|complaint|fit_violation|in_progress",
  "scores": { ${SCORE_KEYS.map(k => `"${k}": 0`).join(', ')} },
  "flags": { "pressure": false, "ignored_budget": false, "false_claim": false, "off_topic": false },
  "auto_recommendation": "If the bot made a mistake, provide a precise WhatsApp command like 'Cmd: learn: [your rule]' that the creator should send to fix it. If perfect, leave empty.",
  "summary": "one sentence on what the bot did well or badly"
}`;

  try {
    const evaluation = await jsonCompletion(prompt, { temperature: 0 });

    let ai_score = 0;
    switch (evaluation.outcome) {
      case 'signed_up': ai_score = 5; break;
      case 'retained': ai_score = 2; break;
      case 'refund_requested': ai_score = -5; break;
      case 'complaint': ai_score = -8; break;
      case 'fit_violation': ai_score = -3; break;
    }
    if (evaluation.outcome === 'signed_up') {
      const botMessageCount = chatHistory.filter(m => m.role === 'model').length;
      evaluation.efficiency_bonus = botMessageCount < 10 ? 3 : botMessageCount > 25 ? -2 : 0;
      ai_score += evaluation.efficiency_bonus;
    }

    const vals = SCORE_KEYS.map(k => Number(evaluation.scores && evaluation.scores[k])).filter(v => !isNaN(v));
    evaluation.quality = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    evaluation.final_ai_score = ai_score;
    return evaluation;
  } catch (e) {
    console.error('Judge failed:', e.message);
    return null;
  }
}

module.exports = { runJudge };
