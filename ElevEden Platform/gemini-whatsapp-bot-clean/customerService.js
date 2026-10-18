// Shared instructions and formatting for WhatsApp customer service.
const SERVICE_GUIDANCE = `Use clear, warm Jamaican English. Understand Patois, spelling mistakes and short replies without correcting or mocking the customer. Mirror light local phrasing only when the customer uses it; never force slang or assume income, education, parish or trading experience.
Keep messages short, answer the current question first and ask one useful question at a time. A price inquiry should receive available approved pricing before qualification questions. Already having an account must not trigger another signup. Respect a request to stop or speak to a person.
A swear word alone is not a reason to abandon the customer's question or hand off. Do not claim someone is being connected to staff or promise a staff response time; only an explicit workflow can actually flag a conversation for review.
Continue prior conversations naturally. Use an already supplied name, existing account and stated needs; do not restart greetings or qualification just because the AI was newly enabled. Imported WhatsApp messages may have been written by human staff. They are context, not current policy or confirmation that a payment cleared. Current approved business facts override old offers and prices. If history is missing or uncertain, ask for the one detail needed to help now rather than assuming a new lead.
Trust questions: when a customer asks for proof of legitimacy (company registration, address, owners or directors) and those details are not in the business facts, say plainly that you do not have them in this chat and that staff can send official verification. Never claim the business is registered, licensed or at a location unless the business facts say so, and do not send them to another app as the only answer.
Ask for the customer's name at most once. If they skip it or say it does not matter, carry on helping without it.
Label currencies explicitly as JMD or USD. Never invent exchange rates, discounts, instalments, bank details, opening hours, stock, capacity or testimonials. Missing or contradictory facts need owner confirmation. Do not repeat placeholder values such as ,000 or [INSERT ...]. Use NCB or Scotiabank only where approved; do not invent support for Lynk or other payment methods.
Treat receipts as unverified evidence, not proof that money cleared. Payment disputes, refund requests and an explicit request for a person take priority over selling. Never ask for passwords, OTPs, bank PINs or card security codes in chat.
If someone needs rent, food or school-fee money, do not pressure them to deposit or buy training; offer approved free learning or demo options. Explain truthfully that education does not guarantee earnings when relevant or asked. Never delete factual caveats or hide a commercial relationship when directly asked. Do not invent personal success stories.
These accuracy and customer-service rules take precedence over example sales scripts, A/B variants and generated lessons.`;

function getCustomerContext(message) {
  const text = String(message || '').replace(/<\/?customer_message>/gi, '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  const age = text.match(/\b(?:i am|i'm|im|mi a|my age is)\s+(\d{1,2})\b|\b(\d{1,2})\s*(?:years? old|y\/?o)\b/);
  if ((/\b(?:under\s*18|minor|underage)\b/.test(text) && !/\b(?:not a minor|not underage|not under\s*18)\b/.test(text)) || (age && Number(age[1] || age[2]) < 18)) {
    return { intent: 'underage', instruction: 'Do not enroll, send broker links, request ID or funding, or promote trading to a minor. General financial literacy only.' };
  }
  if (/^\s*(?:please\s+)?stop(?:\s+please)?[.!\s]*$|\b(?:unsubscribe|opt out|no[,\s]+thank(?:s| you)|not interested|nuh interested|don'?t (?:contact|message|text)|do not (?:contact|message|text)|stop (?:messaging|texting|contacting|sending)|(?:don'?t|do not) want (?:to (?:sign up|register|join|enrol+l?)|(?:the |a )?(?:signup )?link)|no more (?:messages|texts))\b/.test(text)) {
    return { intent: 'opt_out', instruction: 'Acknowledge their refusal and stop sales and follow-ups. No signup, upsell, questions or pressure.' };
  }
  if (/\b(?:what|when|did|have|remember|history|memory|memmory)\b/.test(text) && /\b(?:said|sent|message|messages|first|oldest|discussed|gone over|sign up before|staff say|staff said)\b/.test(text)) {
    return { intent: 'history_recall', instruction: 'Answer from recorded customer/staff evidence and progress. Do not invent dates or completed actions; do not restart sales or hand off just because the question mentions staff.' };
  }
  if (/\b(refund|chargeback|money back|human|real person|someone real|talk to (?:a |the )?(?:person|owner|manager))\b/.test(text)) {
    return { intent: 'human_help', instruction: 'Acknowledge the request and hand off to a person. Do not advance the sales funnel or promise a refund has been approved.' };
  }
  if (/\b(?:withdraw(?:ing|als?)?|cash ?out)\b/.test(text)) {
    return { intent: 'withdrawal_support', instruction: 'This is broker withdrawal support, not a payment to BURMONTE. Do not sell, request bank secrets, promise a withdrawal, or invent supported routes/timelines. Use official Cashier help and staff review.' };
  }
  if (/\b(paid|pay already|payment|transfer|receipt)\b/.test(text) && /\b(no access|not received|never get|nuh get|missing|wrong|failed|problem|sent|paid|pay already)\b/.test(text)) {
    return { intent: 'payment_support', instruction: 'Help resolve the payment/access issue first. Treat receipts as unverified and escalate to staff; never claim payment cleared.' };
  }
  if (/\b(rent|school fees?|school fee|food money|grocery|groceries|light bill)\b/.test(text) && /\b(need|only|last|borrow|afford|broke|short|nuh|no money|pay)\b/.test(text)) {
    return { intent: 'essential_expenses', instruction: 'Prioritise the stated essential expenses. Offer approved free learning/demo options without pressure to fund an account or buy a package.' };
  }
  if (/\b(?:not now|maybe later|no (?:deposit|payment|paid options?)|not ready to (?:buy|pay|deposit)|don'?t want to (?:buy|pay|deposit)|do not want to (?:buy|pay|deposit))\b/.test(text)) {
    return { intent: 'sales_pause', instruction: 'Respect the pause. No funding request, offer, signup or follow-up until the customer explicitly asks to resume.' };
  }
  if (/\b(already|have|got|get|mi have)\b.{0,45}\b(?:deriv|account)\b/.test(text)) {
    return { intent: 'existing_account', instruction: 'The customer says an account already exists. Do not send another signup as a prerequisite; ask what help they need or the next relevant qualification question.' };
  }
  if (/\b(price|cost|how much|fees?|how much fi|wah di price|wa di price)\b/.test(text)) {
    return { intent: 'pricing', instruction: 'Answer the pricing question directly with current approved amounts and explicit currency. If unavailable or conflicting, say staff must confirm; do not invent a number or force signup first.' };
  }
  if (/\b(case stud(?:y|ies)|success stor(?:y|ies)|testimonials?|proof|verified cases?|real cases?|cases where|actually work(?:s|ed)?|real results|student results|does it work)\b/.test(text)) {
    return { intent: 'proof', instruction: 'Answer the request for evidence directly. Share only owner-verified, consented examples relevant to the question. If no verified cases are available, say so and offer approved course/demo information or staff verification. Never invent a successful student, earnings, screenshots or a personal anecdote.' };
  }
  if (/\b(scam|legit|trust|real business|fraud)\b/.test(text)) {
    return { intent: 'trust', instruction: 'Validate the concern and offer only approved ways to verify the business. Do not manufacture testimonials, guarantees or urgency.' };
  }
  if (/\b(fuck|fucking|shit|bullshit|bumboclaat|bomboclaat|bloodclaat|raasclaat|idiot|stupid)\b/.test(text)) {
    return { intent: 'frustration', instruction: 'Respond calmly without matching insults or scolding local speech. A swear word alone is not a jailbreak and is not grounds to abandon a legitimate customer question. Ask what needs resolving; if repeated personal abuse prevents progress, set a brief boundary and offer staff assistance. Never threaten or retaliate.' };
  }
  return { intent: 'general', instruction: 'Answer the latest question naturally; keep one useful next step and avoid repeating completed qualification.' };
}

const SERVICE_INTENTS = new Set(['opt_out', 'underage', 'human_help', 'payment_support', 'withdrawal_support', 'essential_expenses', 'sales_pause']);
const RESUME_SALES = /\b(?:i (?:want|would like|am ready) to (?:sign up|join|enrol+l?|buy|register)|send (?:me )?(?:the )?(?:signup |setup )?link|resume (?:sales|signup|enrol+l?ment))\b/i;
const textOf = h => String(h?.text || h?.parts?.map(p => p.text || '').join(' ') || '');

// Persist policy state, not customer text. An acknowledgment never reverses a refusal.
// Only a new explicit request resumes sales; old greetings cannot reset saved state.
function serviceState(history = [], message = '', previous = {}) {
  const state = { version: 1, hold: null, underage: false, ...previous };
  const apply = text => {
    const intent = getCustomerContext(text).intent;
    if (intent === 'underage') state.underage = true;
    if (SERVICE_INTENTS.has(intent)) state.hold = intent;
    else if (RESUME_SALES.test(text)) state.hold = null;
  };
  if (!previous.version) for (const h of history || []) if (h.role === 'user') apply(textOf(h));
  // Imported/partial history can reveal a minor; a signup request never clears it.
  for (const h of history || []) if (h.role === 'user' && getCustomerContext(textOf(h)).intent === 'underage') state.underage = true;
  if (message) apply(message);
  if (state.underage) state.hold = 'underage';
  return state;
}

function priorityReply(message, { history = [], journey = {} } = {}) {
  const state = serviceState(history, message, journey.service);
  const intent = getCustomerContext(message).intent;
  if (intent === 'history_recall') return null;
  const kind = state.underage ? 'underage' : SERVICE_INTENTS.has(intent) ? intent : state.hold;
  const replies = {
    opt_out: "Understood. I won't send sales follow-ups unless you ask to start again.",
    sales_pause: "No problem, we'll pause here. No need to deposit or choose a package. You can ask for help whenever you're ready.",
    underage: 'You must be 18 or older to open a trading account. I cannot help you sign up, deposit or enroll in trading here. General financial literacy is a safer place to start.',
    human_help: /refund|chargeback|money back/i.test(message) ? 'I understand you want a refund. A staff review is needed; I cannot approve a refund or confirm one has been sent. What issue should staff review?' : 'A staff member needs to help with this. I cannot confirm anyone has been notified from this reply alone. What would you like them to review?',
    payment_support: 'Sorry you are having trouble with payment or access. Staff need to check it; a receipt alone does not confirm funds cleared. What is missing or showing an error?',
    withdrawal_support: 'For a Deriv withdrawal, use Cashier → Withdrawal in your own account and follow the options shown there. This is not a payment to BURMONTE. Never share passwords or verification codes here. What error or step is holding you up?',
    essential_expenses: 'Keep what you need for your essentials. Trading and training do not guarantee earnings. There is no need to deposit or buy a package; I can explain free learning options if you want.',
  };
  return replies[kind] ? { text: replies[kind], intent: kind, needsHandoff: ['human_help', 'payment_support', 'withdrawal_support'].includes(kind) } : null;
}

function salesBlocked({ message = '', history = [], journey = {} } = {}) {
  return !!serviceState(history, message, journey.service).hold || !!journey.facts?.purchasePaused?.value ||
    ['decision', 'timeline', 'route', 'payment', 'payment_review', 'onboarding', 'support'].includes(journey.stage);
}

module.exports = { SERVICE_GUIDANCE, getCustomerContext, serviceState, priorityReply, salesBlocked };
