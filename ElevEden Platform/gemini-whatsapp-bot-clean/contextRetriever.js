const fs = require('fs');
const path = require('path');
const { getAssignedVariant } = require('./variantSelector');
const { SERVICE_GUIDANCE } = require('./customerService');

const EXAMPLES_FILE = path.join(__dirname, 'knowledge', 'examples.md');

function getContextAwareExamples(currentPersona) {
  if (!fs.existsSync(EXAMPLES_FILE)) return "";
  const content = fs.readFileSync(EXAMPLES_FILE, 'utf8');
  
  const blocks = content.split('### SUCCESSFUL SIGN-UP EXAMPLE').slice(1);
  const scoredBlocks = blocks.map(block => {
    let score = 0;
    if (block.includes(`Budget: ${currentPersona.budget_tier}`)) score += 2;
    if (block.includes(`Experience: ${currentPersona.experience_level}`)) score += 1;
    if (block.includes(`Style: ${currentPersona.communication_style}`)) score += 1;
    return { score, text: `### SUCCESSFUL SIGN-UP EXAMPLE${block}` };
  });

  // Sort descending by score
  scoredBlocks.sort((a, b) => b.score - a.score);

  // Return the top 2 examples most relevant to the current persona
  return scoredBlocks.slice(0, 2).map(b => b.text).join('\n');
}

function buildContextAwarePrompt(chatId, userHistories, systemPromptText, playbookText) {
  const history = userHistories[chatId] || [];
  
  // Find the last known persona profile for this chat
  const lastBotMsg = history.slice().reverse().find(m => m.role === 'model' && m.persona_profile);
  const currentPersona = lastBotMsg ? lastBotMsg.persona_profile : { budget_tier: "unknown", experience_level: "unknown", communication_style: "unknown" };

  // Fetch best examples
  const relevantExamples = getContextAwareExamples(currentPersona);

  // Fetch active A/B testing variants for this cohort
  const pricePitchVariant = getAssignedVariant(chatId, 'price_pitch', currentPersona);

  let fullPrompt = `${systemPromptText || ""}\n\n== PLAYBOOK ==\n${playbookText || ""}\n\n`;

  if (pricePitchVariant) {
    fullPrompt += `== ACTIVE A/B TEST INSTRUCTION ==\nIf you are pitching the price right now, you may use this wording only after checking it against current approved business facts. Never copy unverified prices, currency conversions, availability or payment plans:\n"${pricePitchVariant}"\n\n`;
  }

  fullPrompt += `== BEST EXAMPLES FOR CURRENT PERSONA (Budget: ${currentPersona.budget_tier}, Experience: ${currentPersona.experience_level}) ==\n${relevantExamples || "No exact examples yet."}\n`;

  fullPrompt += `\n== JAMAICAN CUSTOMER SERVICE ==\n${SERVICE_GUIDANCE}\n`;
  return fullPrompt;
}

module.exports = { buildContextAwarePrompt };
