/**
 * Live Simulation & Self-Learning Test Runner
 * Runs all 5 adversarial personas through the live agent pipeline,
 * extracts what could go wrong, audits the responses, and auto-implements learned rules.
 */

const { LiveSimulator } = require('../modules/simulation/liveSimulator');
require('../systemCA');
const llm = require('../llm');
require('dotenv').config();

// Configure LLM
if (process.env.GEMINI_API_KEY) {
  llm.configure({ gemini: [process.env.GEMINI_API_KEY] });
}

async function testLiveSimulation() {
  console.log('🎮 ==============================================================');
  console.log('🧠 LIVE ADVERSARIAL SIMULATION & AUTONOMOUS LEARNING SUITE');
  console.log('🎮 ==============================================================\n');

  const simulator = new LiveSimulator();
  const scenarios = simulator.getScenarios();

  console.log(`Available Stress Personas: ${scenarios.length}`);
  scenarios.forEach((s, idx) => {
    console.log(`  ${idx + 1}. [${s.id}] - ${s.name}`);
  });

  console.log('\n▶ Running Live Adversarial Test on Persona: "scam_skeptic" (Skeptical Lead)\n');

  // Realistic mock bot response provider if WhatsApp bot isn't initialized in standalone test
  const callBot = async (text, history) => {
    const prompt = `You are the sales assistant for BURMONTE Blueprint Academy on WhatsApp.
Follow these strict SOP rules:
- 1 message at a time, under 2 sentences.
- Never argue or get defensive.
- Offer official verification (Instagram @burmonte, NCB or Scotiabank official accounts).
- Never guarantee profits or force a sale.

Customer says: "${text}"
Reply naturally:`;
    return await llm.textCompletion(prompt, { prefer: 'gemini', temperature: 0.3 });
  };

  const result = await simulator.runLiveSimulation({
    scenarioId: 'scam_skeptic',
    guiLog: (msg, color) => console.log(`[GUI ${color}] ${msg}`),
    callBotFn: callBot,
    maxTurns: 3
  });

  console.log('\n==============================================================');
  console.log('📊 SIMULATION RESULTS & LEARNING SUMMARY:');
  console.log('==============================================================');
  console.log(`- Scenario Tested:      ${result.scenarioName}`);
  console.log(`- Performance Score:    ${result.auditResult.performanceScore}/100 (${result.auditResult.verdict})`);
  console.log(`- What Went Well:       ${result.auditResult.whatWentWell}`);
  console.log(`- Potential Risk Found: ${result.auditResult.potentialFailureMode}`);
  console.log(`- Learned Playbook Rule: ${result.auditResult.learnedRule}`);
  console.log('==============================================================\n');
}

testLiveSimulation().catch(console.error);
