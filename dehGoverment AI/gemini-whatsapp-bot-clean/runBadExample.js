// Usage: node runBadExample.js
// Stores the flagged bad chat in evolution.json (badExamples) and runs the real analyzer on it.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { analyzeBadExamples } = require('./evolutionAnalyzer');

const EVO = path.join(__dirname, 'evolution.json');
const PLAYBOOK = path.join(__dirname, 'knowledge', 'playbook.md');
const PENDING = path.join(__dirname, 'knowledge', 'pending_lessons.md');

const evo = JSON.parse(fs.readFileSync(EVO, 'utf8'));
evo.badExamples = evo.badExamples || [];

const id = 'bad_01_jordan_risk_disclaimers';
if (!evo.badExamples.some(b => b.id === id)) {
  evo.badExamples.push({
    id,
    flaggedAt: new Date().toLocaleString(),
    ownerNote: 'Bad sales example. Bot keeps saying trading income is not guaranteed, that putting the $50 at risk, and only use what you can afford to lose. That is common sense, it is bad for us and the client. Client wants natural wording, nothing discouraging, no unnecessary info.',
    messages: [
      { sender: 'Burmonte', text: "Thanks, Jordan. 4, 8 hours gives you time to learn, but trading income isn't guaranteed, so I wouldn't plan to leave your job based on it. Roughly how much are you thinking of starting with?" },
      { sender: 'Client', text: '50usd' },
      { sender: 'Burmonte', text: "Thanks, Jordan. Since you're new, I'd treat trading as learning for now, not a replacement for your job; only use the $50 USD if you can afford to lose it. Is that your trading balance, or your total budget for both trading and education?" },
      { sender: 'Client', text: 'For trading' },
      { sender: 'Burmonte', text: "Thanks for clarifying, Jordan. So the $50 USD is for trading, and I wouldn't recommend spending money you need elsewhere on education. Do you have a separate budget in mind for learning, or would you prefer to start with free practice?" },
      { sender: 'Client', text: 'Start with free practice' },
      { sender: 'Burmonte', text: "Good call, Jordan. Free practice lets you learn without putting your $50 USD at risk, and trading isn't a guaranteed way to replace your job. Would you like to start by practising on a demo account?" }
    ]
  });
}

(async () => {
  const keys = [process.env.GEMINI_API_KEY, ...(process.env.GEMINI_EXTRA_KEYS || '').split(',')]
    .map(k => (k || '').trim()).filter(Boolean);
  const playbookText = fs.existsSync(PLAYBOOK) ? fs.readFileSync(PLAYBOOK, 'utf8') : '';
  try {
    const out = await analyzeBadExamples({
      apiKeys: keys, badExamples: evo.badExamples, playbookText, log: m => console.log('  ..', m)
    });
    evo.lastEvolvedAt = new Date().toLocaleString();
    evo.lastAnalysis = out;
    fs.writeFileSync(EVO, JSON.stringify(evo, null, 2));

    let pending = fs.existsSync(PENDING) ? fs.readFileSync(PENDING, 'utf8') : '';
    for (const l of out.lessons || []) {
      if (!pending.includes(l)) pending += `\n- ${l}`;
    }
    fs.writeFileSync(PENDING, pending);
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    fs.writeFileSync(EVO, JSON.stringify(evo, null, 2));
    console.error('ANALYSIS FAILED:', e.message.slice(0, 300));
    process.exitCode = 1;
  }
})();
