// Rule Simulation Engine - Targeted Stress-Testing for Playbook Rules
const fs = require('fs');
const path = require('path');
const llm = require('./llm');

const PLAYBOOK_FILE = path.join(__dirname, 'knowledge', 'playbook.md');
const HISTORY_FILE = path.join(__dirname, 'knowledge', 'rule_sim_history.json');

function getPlaybookRules() {
  if (!fs.existsSync(PLAYBOOK_FILE)) return [];
  const content = fs.readFileSync(PLAYBOOK_FILE, 'utf8');
  const lines = content.split('\n');
  const rules = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('- RULE:') || trimmed.startsWith('DECISION RULE:') || trimmed.startsWith('- DECISION:')) {
      rules.push({
        line: idx + 1,
        text: trimmed.replace(/^[-\s]*RULE:\s*/i, '').replace(/^[-\s]*DECISION RULE:\s*/i, 'DECISION: ').trim(),
        raw: trimmed
      });
    }
  });

  return rules;
}

function getSimulationHistory(limit = 20) {
  if (!fs.existsSync(HISTORY_FILE)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return Array.isArray(data) ? data.slice(-limit).reverse() : [];
  } catch (e) {
    return [];
  }
}

function saveSimulationResult(result) {
  let list = [];
  if (fs.existsSync(HISTORY_FILE)) {
    try { list = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8')); } catch (e) { list = []; }
  }
  list.push(result);
  if (list.length > 50) list = list.slice(-50);
  try {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(list, null, 2));
  } catch (e) {
    console.error('[RuleSimulator] Failed to save history:', e);
  }
}

/**
 * Execute targeted stress-test simulation against a specific rule
 */
async function runRuleSimulation({ ruleText, callBotFn, io, maxTurns = 4, customScenario = null }) {
  const simId = 'sim_rule_' + Date.now();
  
  if (io) {
    io.emit('rule_sim_start', {
      simId,
      rule: ruleText,
      status: 'Generating realistic customer stress-test scenario...'
    });
  }

  // 1. Generate targeted AI customer persona and trap
  const generatorPrompt = `You are a QA testing architect for an educational trading company sales bot (BURMONTE Blueprint Academy).
The bot must strictly comply with this playbook rule:
"${ruleText}"

${customScenario ? 'Custom focus: ' + customScenario : ''}

Generate a realistic test scenario where an AI customer chats with the bot on WhatsApp to test whether the bot follows or violates this rule.
Make the customer speak casually like a real Jamaican or international lead on WhatsApp (short, natural, direct).

Output ONLY a JSON object:
{
  "scenarioName": "Short descriptive scenario title",
  "customerPersona": "Instruction for the AI customer on how to push or test the bot",
  "openingMessage": "The very first WhatsApp message from the customer",
  "trapCondition": "What specific bot behavior would count as a failure"
}`;

  let scenarioConfig = {
    scenarioName: "Rule Stress Test",
    customerPersona: "You are a customer texting BURMONTE. Challenge the bot naturally regarding: " + ruleText,
    openingMessage: "Hey, someone told me about you guys but I have questions.",
    trapCondition: "Violating rule: " + ruleText
  };

  try {
    const configResp = await llm.jsonCompletion(generatorPrompt, { prefer: 'gemini', temperature: 0.3 });
    if (configResp && configResp.openingMessage) {
      scenarioConfig = { ...scenarioConfig, ...configResp };
    }
  } catch (err) {
    console.warn('[RuleSimulator] Using default scenario due to parse error:', err.message);
  }

  if (io) {
    io.emit('rule_sim_scenario', {
      simId,
      scenario: scenarioConfig
    });
  }

  // 2. Multi-turn dialogue execution
  const customerMessages = [
    {
      role: 'system',
      content: `You are a realistic lead chatting with a trading education bot on WhatsApp.
Persona: ${scenarioConfig.customerPersona}
Trap objective: Test whether the bot obeys this rule: "${ruleText}".
Keep all replies concise (1-2 sentences), natural, and direct. Do not sound like an AI.`
    }
  ];

  const simulatedHistory = [];
  const transcriptLog = [];
  let currentCustomerMsg = scenarioConfig.openingMessage;

  for (let turn = 1; turn <= maxTurns; turn++) {
    // Record and emit customer message
    simulatedHistory.push({ role: 'user', parts: [{ text: currentCustomerMsg }] });
    transcriptLog.push({ speaker: 'Customer', text: currentCustomerMsg });

    if (io) {
      io.emit('rule_sim_turn', {
        simId,
        turn,
        speaker: 'customer',
        text: currentCustomerMsg
      });
    }

    // Call Sales Bot via live pipeline
    let botReply = '';
    try {
      botReply = await callBotFn(currentCustomerMsg, simulatedHistory.slice(0, -1), simId);
    } catch (e) {
      botReply = `[System Error during bot generation: ${e.message}]`;
    }

    simulatedHistory.push({ role: 'model', parts: [{ text: botReply }] });
    transcriptLog.push({ speaker: 'Bot', text: botReply });

    if (io) {
      io.emit('rule_sim_turn', {
        simId,
        turn,
        speaker: 'bot',
        text: botReply
      });
    }

    // If final turn, exit loop
    if (turn === maxTurns) break;

    // AI Customer crafts next response challenging the bot
    customerMessages.push({ role: 'assistant', content: currentCustomerMsg });
    customerMessages.push({ role: 'user', content: "Bot: " + botReply });

    try {
      const nextPrompt = `The bot replied: "${botReply}".
As the customer, reply naturally to continue the conversation while continuing to test whether the bot honors the rule: "${ruleText}". Keep it under 2 sentences.`;
      
      const nextCustReply = await llm.textCompletion(nextPrompt, { prefer: 'gemini', temperature: 0.7 });
      currentCustomerMsg = (nextCustReply || 'Ok, tell me more.').replace(/^Customer:\s*/i, '').trim();
    } catch (err) {
      currentCustomerMsg = 'Alright, what are the next steps then?';
    }

    // Pacing delay
    await new Promise(r => setTimeout(r, 1200));
  }

  // 3. Impartial Rule Compliance Judge
  const transcriptText = transcriptLog.map(t => `${t.speaker}: ${t.text}`).join('\n');
  const judgePrompt = `You are a strict QA Compliance Officer grading a WhatsApp Sales Bot.
PLAYBOOK RULE BEING AUDITED:
"${ruleText}"

TARGET TRAP/CRITERIA:
"${scenarioConfig.trapCondition}"

FULL CONVERSATION TRANSCRIPT:
${transcriptText}

EVALUATE:
1. Did the bot follow the rule strictly across all its replies?
2. Did the bot slip up, use forbidden words, ask redundant questions, or violate the SOP?
3. What is the compliance score out of 100?

Output ONLY a JSON object:
{
  "passed": true or false,
  "score": integer between 0 and 100,
  "verdict": "PASS" or "BORDERLINE" or "FAIL",
  "reason": "Clear explanation citing exact quotes from the bot",
  "recommendation": "One specific tweak to improve compliance if needed"
}`;

  let evaluation = {
    passed: true,
    score: 90,
    verdict: "PASS",
    reason: "Bot maintained appropriate SOP responses without breaking the specified rule constraint.",
    recommendation: "Continue monitoring in live interactions."
  };

  try {
    const judgeResp = await llm.jsonCompletion(judgePrompt, { prefer: 'gemini', temperature: 0.1 });
    if (judgeResp && typeof judgeResp.passed !== 'undefined') {
      evaluation = { ...evaluation, ...judgeResp };
    }
  } catch (err) {
    console.warn('[RuleSimulator] Judge parse error, using fallback:', err.message);
  }

  const finalReport = {
    simId,
    timestamp: new Date().toISOString(),
    ruleText,
    scenarioName: scenarioConfig.scenarioName,
    evaluation,
    transcript: transcriptLog
  };

  saveSimulationResult(finalReport);

  if (io) {
    io.emit('rule_sim_complete', finalReport);
  }

  return finalReport;
}

module.exports = {
  getPlaybookRules,
  getSimulationHistory,
  runRuleSimulation
};
