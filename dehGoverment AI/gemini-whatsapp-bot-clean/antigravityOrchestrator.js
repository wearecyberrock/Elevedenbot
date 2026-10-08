/**
 * ==============================================================================
 * ANTIGRAVITY ORCHESTRATOR SYSTEM (Multi-Model AI Council & Delegation Engine)
 * ==============================================================================
 * Designed to coordinate, delegate, and synthesize intelligence across multiple
 * LLM APIs (Gemini Flash/Pro, OpenAI GPT-4o, OpenRouter / Claude / DeepSeek)
 * to assist in planning, reviewing, stress-testing, and executing complex future changes.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const llm = require('./llm');

class AntigravityOrchestrator {
  constructor(options = {}) {
    this.geminiKey = options.geminiKey || process.env.GEMINI_API_KEY;
    this.openaiKey = options.openaiKey || process.env.OPENAI_API_KEY;
    this.openRouterKey = options.openRouterKey || process.env.OPENROUTER_API_KEY;

    // Configure core LLM engine
    const geminiKeys = this.geminiKey ? [this.geminiKey] : [];
    const OpenAI = require('openai');
    const openaiClient = this.openaiKey ? new OpenAI({ 
      apiKey: this.openaiKey.trim(),
      ...(this.openaiKey.startsWith('sk-or-') ? { baseURL: 'https://openrouter.ai/api/v1' } : {})
    }) : null;
    llm.configure({ gemini: geminiKeys, openai: openaiClient });
  }

  getAvailableRoster() {
    return [
      { id: 'council-architect', roleName: 'Lead Systems Architect', preference: 'openai', focus: 'Structural elegance, non-breaking safety, scalable design, and edge-case handling.' },
      { id: 'council-adversary', roleName: 'Adversarial Critic & Red-Team', preference: 'gemini', focus: 'Identify potential bugs, logic flaws, user friction, amnesia loops, and things that could go south.' },
      { id: 'council-specialist', roleName: 'Trading & Operations Specialist', preference: 'openai', focus: 'Domain compliance, sales psychology, TradingView integration, and conversion optimization.' }
    ];
  }

  /**
   * Run a Multi-Model Council Deliberation
   * Takes a proposed task, architectural problem, or new feature requirement,
   * delegates to multiple distinct roles across available models, and synthesizes a master decision.
   */
  async deliberate({ task, context = '', codeSnippet = '', roles = null }) {
    console.log(`\n=======================================================`);
    console.log(`🏛️  ANTIGRAVITY ORCHESTRATOR: Convening AI Council`);
    console.log(`📋 Task: "${task}"`);
    console.log(`=======================================================\n`);

    const delegationsToRun = roles || this.getAvailableRoster();

    // 1. Dispatch delegations concurrently
    console.log(`⚡ Dispatching assignments to ${delegationsToRun.length} Council Delegates...`);
    const delegatePromises = delegationsToRun.map(async (del) => {
      const promptText = `[ROLE: ${del.roleName} - Antigravity AI Council]
Your specialized domain focus: ${del.focus}

OBJECTIVE / PROPOSED CHANGE:
"${task}"

ADDITIONAL CONTEXT:
${context || 'ElevEden / BURMONTE WhatsApp Sales Funnel & Quantitative Trading Bot'}

${codeSnippet ? `RELEVANT CODE SNIPPET:\n\`\`\`\n${codeSnippet}\n\`\`\`` : ''}

Deliver a focused, high-impact assessment:
1. Feasibility & Architecture Rating (1-10)
2. Hidden Risks, Edge Cases & Potential Breakages
3. Recommended Best Practice Implementation Steps`;

      try {
        const analysis = await llm.textCompletion(promptText, { prefer: del.preference, temperature: 0.2 });
        return {
          roleName: del.roleName,
          preference: del.preference,
          status: 'success',
          analysis
        };
      } catch (err) {
        return {
          roleName: del.roleName,
          preference: del.preference,
          status: 'error',
          error: err.message
        };
      }
    });

    const results = await Promise.all(delegatePromises);

    // 2. Synthesize all perspectives into a unified Master Plan
    console.log(`\n🧠 Synthesizing Council feedback into Unified Master Strategy...`);
    
    let perspectivesSummary = '';
    results.forEach((r, idx) => {
      if (r.status === 'success') {
        perspectivesSummary += `\n--- [Perspective ${idx + 1}: ${r.roleName} (${r.preference.toUpperCase()})] ---\n${r.analysis}\n`;
      } else {
        perspectivesSummary += `\n--- [Perspective ${idx + 1}: ${r.roleName}] Note: ${r.error}\n`;
      }
    });

    const synthesizerPrompt = `You are the Chief Antigravity Synthesizer presiding over an AI Council.
Review the delegate analyses below for the objective: "${task}"

COUNCIL MEMBER PERSPECTIVES:
${perspectivesSummary}

DELIVERABLE:
Produce the definitive synthesized Executive Roadmap:
1. 🏛️ CONSENSUS VERDICT: (APPROVED / PROCEED WITH SAFEGUARDS / REVISE)
2. 🎯 UNIFIED STRATEGY: (The single best architecture combining all strong points)
3. 🛠️ STEP-BY-STEP EXECUTION PLAN: (Chronological, bulleted, non-breaking steps)
4. 🛡️ CRITICAL GUARDRAILS & FAILURE CONTINGENCIES: (Specific tests to verify it works)`;

    let finalSynthesis = '';
    try {
      finalSynthesis = await llm.textCompletion(synthesizerPrompt, { prefer: 'gemini', temperature: 0.1 });
    } catch (e) {
      finalSynthesis = `Synthesis summary:\n${perspectivesSummary}`;
    }

    const report = {
      timestamp: new Date().toISOString(),
      task,
      delegates: results,
      synthesis: finalSynthesis
    };

    console.log(`\n✅ Council Deliberation Complete!`);
    return report;
  }
}

// CLI Execution Helper
if (require.main === module) {
  const args = process.argv.slice(2);
  const task = args.join(' ') || 'Plan safe architecture for upcoming major system changes to avoid breaking existing features.';

  const orchestrator = new AntigravityOrchestrator();

  orchestrator.deliberate({ task })
    .then(report => {
      console.log('\n=======================================================');
      console.log('🏛️  FINAL ORCHESTRATOR SYNTHESIS REPORT');
      console.log('=======================================================\n');
      console.log(report.synthesis);
    })
    .catch(err => {
      console.error('\n❌ Orchestrator error:', err.message);
    });
}

module.exports = { AntigravityOrchestrator };
