const { GoogleGenerativeAI } = require('@google/generative-ai');

const MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

// Tries every key x model combination, rotating on 429/404/quota errors.
async function generateWithRotation(apiKeys, prompt, log = () => {}) {
  let lastErr;
  for (const model of MODELS) {
    for (let i = 0; i < apiKeys.length; i++) {
      try {
        const genAI = new GoogleGenerativeAI(apiKeys[i]);
        const m = genAI.getGenerativeModel({
          model,
          generationConfig: { responseMimeType: 'application/json' }
        });
        const result = await m.generateContent(prompt);
        return result.response.text();
      } catch (e) {
        lastErr = e;
        log(`key #${i + 1} / ${model} failed: ${String(e.message).slice(0, 90)}`);
      }
    }
  }
  throw lastErr || new Error('No API keys available');
}

// Analyzes flagged bad examples (+ optional recent chats) against the playbook
// and returns concrete, imperative lessons.
async function analyzeBadExamples({ apiKeys, badExamples, recentChats = [], playbookText = '', log }) {
  // Provider selection (OpenAI first, Gemini fallback) is handled by llm.js

  const prompt = `You are the Evolution Engine for a WhatsApp sales assistant (BURMONTE Blueprint Academy).
The business owner flagged the conversations below as BAD sales examples.
Find exactly what the assistant did wrong and write lessons that would prevent it.

OWNER'S STATED REASONS (highest priority, treat as ground truth):
${badExamples.map((b, n) => `#${n + 1}: ${b.ownerNote}`).join('\n')}

BAD TRANSCRIPTS:
${badExamples.map((b, n) => `--- Example #${n + 1} ---\n${b.messages.map(m => `${m.sender}: ${m.text}`).join('\n')}`).join('\n\n')}

RECENT OTHER CHATS (context only):
${JSON.stringify(recentChats).slice(0, 3000)}

RECENT CHAT TRANSCRIPTS TO SCAN FOR NEW MISTAKES (analyze every recent conversation for hesitation, skipped steps, repetitive phrases):
${JSON.stringify(recentChats || []).slice(0, 4000)}

Timestamp / Run context: ${Date.now()}

CURRENT PLAYBOOK (check for rules that CONTRADICT the owner's feedback):
${playbookText}

Return strictly valid JSON:
{
  "diagnosis": ["short bullet of each distinct mistake, quoting the offending phrase"],
  "conflicting_playbook_rules": ["exact playbook lines that cause or allow the mistake"],
  "lessons": ["imperative one-sentence rule starting with a verb, max 4"],
  "better_replies": [{"bad": "quoted bad reply", "good": "natural rewrite following the owner's wishes"}]
}
Rules for your output: never write a lesson that tells the assistant to state false facts or promise income. "Don't volunteer unnecessary disclaimers" is fine; "lie if asked directly" is not.`;

  return await require('./llm').jsonCompletion(prompt, { temperature: 0.2 });
}

module.exports = { analyzeBadExamples, generateWithRotation };
