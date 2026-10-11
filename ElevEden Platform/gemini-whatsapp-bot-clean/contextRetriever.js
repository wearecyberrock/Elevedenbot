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

  // Scan history for key customer facts (name, experience, package interest, prior questions)
  let knownCustomerName = "";
  let alreadyOfferedLink = false;
  let alreadyPitchedPrices = false;
  let customerBackground = [];

  for (const m of history) {
    const raw = (m.parts?.map(p => p.text).join(' ') || m.text || '').trim();
    if (m.role === 'model' || m.role === 'assistant') {
      if (raw.includes('track.deriv.com')) alreadyOfferedLink = true;
      if (raw.includes('40,000') || raw.includes('60,000') || raw.includes('Blueprint Starter')) alreadyPitchedPrices = true;
      const nameMatch = raw.match(/(?:Nice|Great) to meet you, ([A-Za-z]+)/);
      if (nameMatch && !knownCustomerName) knownCustomerName = nameMatch[1];
    } else {
      // Customer statements
      if (raw.length > 2 && raw.length < 120 && !raw.includes('<customer_message>')) {
        customerBackground.push(raw.replace(/\n/g, ' '));
      }
    }
  }

  let fullPrompt = `${systemPromptText || ""}\n\n== PLAYBOOK ==\n${playbookText || ""}\n\n`;

  if (knownCustomerName) {
    fullPrompt += `== CUSTOMER IDENTITY ==\nCustomer's Name: ${knownCustomerName}. Always address them by their name and NEVER ask for their name again.\n\n`;
  }

  if (customerBackground.length) {
    fullPrompt += `== CUSTOMER'S PREVIOUS STATEMENTS (MEMORY SCAN) ==\n${customerBackground.slice(-10).map((s, i) => `${i+1}. "${s}"`).join('\n')}\n` +
      `CRITICAL: You ALREADY KNOW these facts. Do not ask questions they already answered above!\n\n`;
  }

  if (alreadyOfferedLink) {
    fullPrompt += `== STAGE STATUS ==\nDeriv setup link has ALREADY been sent. Do NOT resend the link or say "first step is to create an account" unless the customer explicitly asks for the link again.\n\n`;
  }

  if (alreadyPitchedPrices) {
    fullPrompt += `== PRICING STATUS ==\nPackage prices (Starter 40k, Pro 60k, Elite 100k) have ALREADY been explained. Answer their specific follow-up questions instead of dumping the package list again.\n\n`;
  }

  // Fetch active A/B testing variants for this cohort
  const pricePitchVariant = getAssignedVariant(chatId, 'price_pitch', currentPersona);

  if (pricePitchVariant) {
    fullPrompt += `== ACTIVE A/B TEST INSTRUCTION ==\nIf you are pitching the price right now, you may use this wording only after checking it against current approved business facts. Never copy unverified prices, currency conversions, availability or payment plans:\n"${pricePitchVariant}"\n\n`;
  }

  fullPrompt += `== BEST EXAMPLES FOR CURRENT PERSONA (Budget: ${currentPersona.budget_tier}, Experience: ${currentPersona.experience_level}) ==\n${relevantExamples || "No exact examples yet."}\n`;

  fullPrompt += `\n== JAMAICAN CUSTOMER SERVICE ==\n${SERVICE_GUIDANCE}\n`;
  return fullPrompt;
}

module.exports = { buildContextAwarePrompt };
