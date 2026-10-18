'use strict';
// Burmonte sells by the client's playbook. Regression for the "Zel" chat (2026-10-15): a lead said "Hiiii how are you",
// got small talk, then recipes, then three AI follow-ups (one asking "Did you sleep well?" five minutes after
// "Me a go sleep") and never received the Deriv setup link. Offline: the AI is a stub that records every call.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { PrimaryBusinessBot } = require('../modules/business/primaryBot');
const { buildContextAwarePrompt } = require('../contextRetriever');
const { MAX_INSTRUCTIONS } = require('../modules/platform/contracts');
const checkup = require('../modules/broadcast/checkupService');

const ROOT = path.join(__dirname, '..');
const playbook = fs.readFileSync(path.join(ROOT, 'knowledge/playbook.md'), 'utf8');
const systemPrompt = fs.readFileSync(path.join(ROOT, 'prompts/system_prompt.txt'), 'utf8');
const businessFacts = fs.readFileSync(path.join(ROOT, 'knowledge/business.md'), 'utf8');
const LINK = 'https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/';
const PLAYBOOK_TAIL = playbook.replace(/\r\n?/g, '\n').trim().split('\n').filter((l) => l.trim().length > 30).slice(-1)[0].trim();

// The real platform (same as production) with a fake AI that records the final prompt it would receive.
const os = require('os');
const { createPlatform } = require('../modules/platform/createPlatform');
const platform = createPlatform({ root: fs.mkdtempSync(path.join(os.tmpdir(), 'burmonte-sales-')), env: { BURMONTE_TEST_KEY: 'synthetic-key' }, initialize: false });
const config = { id: 'primary', label: 'BURMONTE', playbook, businessFacts, credentials: [{ provider: 'openai', variable: 'BURMONTE_TEST_KEY' }], models: { openai: 'gpt-4o-mini' }, provider: 'openai', dailyBudgetUsd: 50 };
let calls = [], nextText = 'ok';
platform.registry.registerAdapter('openai', { execute: async ({ request }) => {
  calls.push({ options: { instructions: request.instructions, temperature: request.temperature } });
  return { text: typeof nextText === 'function' ? nextText(calls.length) : nextText, usage: { inputTokens: 0, outputTokens: 0 } };
} });
const journeys = {};
const bot = new PrimaryBusinessBot({ platform, getConfig: () => config, getInstructions: () => buildContextAwarePrompt(null, {}, systemPrompt, playbook), getJourney: (c) => journeys[c] || {}, saveJourney: (c, s) => { journeys[c] = s; } });
const user = (text, t = 0) => ({ role: 'user', time: Date.now() - t, parts: [{ text }], text });
const model = (text, t = 0) => ({ role: 'model', time: Date.now() - t, parts: [{ text }], text });

(async () => {
  // P-009: service/safeguarding must beat even the real link-first playbook.
  const protectedCases = [
    ['stop', /stop|won.t.*follow/i], ['no thanks', /understood|no problem/i],
    ['refund please', /refund.*staff|staff.*refund/i],
    ['I need help withdrawing', /Cashier|withdrawal/i], ['I am 15', /under 18|18 or older/i],
    ['Mi nuh interested', /understood|no problem/i], ['Please unsubscribe me', /stop|won.t.*follow/i],
    ['I am 17, send the link', /under 18|18 or older/i],
    ['Mi only have rent money, need help', /essentials/i],
    ['No, thank you', /understood|no problem/i], ['Stop please', /stop|won.t.*follow/i],
    ["I don't want to sign up", /understood|no problem/i], ["I don't want the link", /understood|no problem/i],
  ];
  const { fastReply, ensureLink } = require('../modules/business/salesPlaybook');
  const auditResults = [];
  for (const [message, expected] of protectedCases) {
    calls = [];
    const r = await bot.reply(message, [], 'safety-' + message);
    assert(!r.includes(LINK), 'no signup on priority request: ' + message);
    assert.match(r, expected, message);
    assert.equal(calls.length, 0, 'priority service needs no model: ' + message);
    assert(!fastReply({ message, playbook })?.text.includes(LINK), 'standalone script respects priority');
    assert(!ensureLink('Understood.', { message, playbook }).includes(LINK), 'link interceptor respects priority');
    auditResults.push({ message, reply: r, modelFixtureCalls: calls.length, containsSignup: r.includes(LINK) });
  }
  let protectedHistory = [user('stop'), model('Understood.')];
  calls = [];
  assert(!(await bot.reply('ok', protectedHistory, 'persist-stop')).includes(LINK));
  assert.equal(calls.length, 0, 'acknowledgment cannot reset opt-out');
  assert((await bot.reply('I want to sign up now', protectedHistory, 'resume-stop')).includes(LINK), 'explicit re-engagement can resume');
  protectedHistory = [user('I am 15'), model('You must be 18 or older.')];
  assert(!(await bot.reply('send me the link', protectedHistory, 'persist-age')).includes(LINK), 'signup request cannot erase age protection');
  console.log('  P-009 priority replies, standalone scripts and persistent safeguards ✓');

  // Execute the actual production queue + gateway + send path, not only the bot adapter.
  const vm = require('vm');
  const { GatewayEngine } = require('../modules/gateway/gatewayEngine');
  const source = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const queueSent = [], queueHandoffs = {};
  let tagCalls = 0, judgeCalls = 0;
  const queue = { GatewayEngine, messageQueue: [], legacyReplyGateway: new GatewayEngine({ maxConcurrent: 4, maxPerMinute: 100 }),
    isHandoffActive: () => false, userHistories: {}, humanHandoffs: queueHandoffs, contactProfiles: {},
    generateAIResponse: (m, h, c) => bot.reply(m, h, c), guardrailsEnabled: true,
    guardrails: { classifyCustomerMessage: () => ({}), checkReplyLeaks: () => ({ isBlocked: false }) },
    systemPromptText: systemPrompt, playbookText: playbook, examplesText: '',
    saveMemory() {}, extractPersonaAndMove: async () => { tagCalls++; return {}; }, apiKeys: [], currentKeyIndex: 0,
    customerService: require('../customerService'), openHandoff: require('../modules/handoff/handoff').openHandoff,
    savePrimaryHandoffs() {}, guiLog() {}, db: { logEvent() {} }, activeProvider: 'openai', noteDailyStat() {}, scheduleJudge() { judgeCalls++; },
    sessionManager: null, isBotReady: true, client: { sendMessage: async (chat, text) => queueSent.push({ chat, text }) },
    keyHasError: false, updateGUIKeys() {}, io: { emit() {} }, errorTracker: { logErrorEvent: () => ({}) }, console,
  };
  vm.createContext(queue);
  vm.runInContext(source.slice(source.indexOf('function processQueue('), source.indexOf('// Function to initialize WhatsApp client')), queue);
  calls = [];
  for (const [message] of protectedCases) {
    const senderId = 'queue-' + message;
    queue.messageQueue.push({ senderId, messageWithContext: message, msgObject: { from: senderId, body: message } });
  }
  queue.processQueue(queue.client);
  while (queue.legacyReplyGateway.activeCalls || queue.legacyReplyGateway.queue.length) await new Promise(r => setTimeout(r, 5));
  assert.equal(queueSent.length, protectedCases.length);
  assert(queueSent.every(r => !r.text.includes(LINK)), 'no production queue bypass');
  assert(queueHandoffs['queue-refund please'], 'refund is actually flagged in production');
  assert(queueHandoffs['queue-I need help withdrawing'], 'withdrawal assistance is actually flagged');
  assert.equal(calls.length, 0);
  assert.equal(tagCalls, 0, 'priority path does not run tagging AI');
  assert.equal(judgeCalls, 0, 'priority path does not schedule judging AI');
  queue.generateAIResponse = async () => 'Unsafe signup ' + LINK;
  await queue.processLegacyTask(null, { senderId: 'unsafe-adapter', messageWithContext: 'stop', msgObject: { from: 'unsafe-adapter', body: 'stop' } });
  assert(!queueSent.at(-1).text.includes(LINK), 'last-mile gate replaces unsafe adapter output');
  // Exercise the real WhatsApp intake too: it must not dispatch an instant link
  // before the production queue, and the real customer-message wrapper is retained.
  const inboundSent = [];
  const intake = { ...queue, processQueue() {}, sessionManager: null, ignoredChats: {},
    hydratePrimaryHistory: async () => {}, saveContactProfiles() {}, noteDailyChat() {},
    edenWakeRouter: null, DERIV_LINK: LINK, __dirname: ROOT,
    require: id => id === './media.js' ? { handleMediaMessage: async () => false } : require(path.join(ROOT, id)),
    guardrails: { ...require('../guardrails'), checkRateLimits: () => ({ limited: false }), classifyCustomerMessage: () => ({}) },
    alertTeamMember: async () => { throw new Error('Service intake must not invoke an external alert'); },
  };
  vm.createContext(intake);
  vm.runInContext(source.slice(source.indexOf('async function handleIncomingMessage('), source.indexOf('// ---------- Socket handlers for device management')), intake);
  for (const [message] of protectedCases) {
    const senderId = 'intake-' + message;
    await intake.handleIncomingMessage({ from: senderId, body: message, getContact: async () => ({}), reply: async text => inboundSent.push({ chat: senderId, text }) });
  }
  assert.equal(inboundSent.length, 0, 'all protected intake goes through the canonical service queue, never instant signup');
  for (const task of intake.messageQueue.splice(0)) {
    assert.match(task.messageWithContext, /<customer_message>/, 'real production wrapper');
    const before = queueSent.length;
    queue.generateAIResponse = (m, h, c) => bot.reply(m, h, c);
    await queue.processLegacyTask(null, task);
    assert.equal(queueSent.length, before + 1);
    assert(!queueSent.at(-1).text.includes(LINK), 'wrapped production intake is protected');
  }
  const queueModelCalls = calls.length;
  console.log('  P-009 production queue + gateway + handoff + send path ✓');

  for (const [name, jmd, usd] of [['Starter', '25,000', '165'], ['Pro', '50,000', '330'], ['Elite', '100,000', '650']]) {
    assert(playbook.includes(`JMD ${jmd} / USD ${usd}`), 'current approved playbook price: ' + name);
  }
  assert(!/40,000|60,000|90,000|USD 560|USD 350/.test(playbook), 'old prices cannot leak from examples');
  assert(!/consistently profitable for 3 months|Made my Elite fee back|students like John|Sarah who made/.test(playbook + businessFacts), 'unverified earnings stories disabled');

  // ---- 1. Zel's opening gets the playbook greeting and the link, with no AI call ----
  calls = [];
  let reply = await bot.reply('Hiiii how are you', [], 'zel');
  assert(reply.includes(LINK), 'the first reply carries the Deriv setup link');
  assert(/thank you for reaching out to BURMONTE/i.test(reply) && /name/i.test(reply), 'playbook greeting and the name question');
  assert(/doing well/i.test(reply), 'answers "how are you" in a few words');
  assert.equal(calls.length, 0, 'no AI call (zero tokens) for an opening greeting');
  for (const opener of ['Hi', 'I want to sign up for the deriv thing', 'Interested in the blueprint', 'saw your tiktok', 'Good morning, how r u?']) {
    calls = [];
    assert((await bot.reply(opener, [], 'lead-' + opener)).includes(LINK), 'link on first reply: ' + opener);
    assert.equal(calls.length, 0);
  }
  console.log('  1. opening messages: playbook greeting + Deriv link immediately, no AI tokens ✓');

  // ---- 2. off-topic request after the link: the AI is told to stay on the business, with the full playbook first ----
  calls = []; nextText = 'I can only help with getting set up with BURMONTE here. Were you able to create your Deriv account yet?';
  const afterLink = [user('Hiiii how are you'), model(reply)];
  reply = await bot.reply('No no is there any healthy food I could make right now?', afterLink, 'zel');
  assert.equal(calls.length, 1);
  const ins = calls[0].options.instructions; // the final prompt the AI receives
  assert(ins.startsWith(playbook.slice(0, 60)), 'the playbook is the first thing the model reads');
  assert.equal(ins.split('Stage 2 — Account creation').length - 1, 1, 'the playbook is sent once, not twice (it used to be duplicated)');
  assert(ins.includes("=== THE CLIENT'S PLAYBOOK COMES FIRST ===") && /Stay on BURMONTE's business/.test(ins) && /food or recipes/.test(ins), 'playbook-first and off-topic rules');
  assert(ins.includes(PLAYBOOK_TAIL), 'the whole playbook is included, down to its last line');
  assert(ins.indexOf('Stage 2') < ins.indexOf('STYLE NOTES'), 'style notes come after the playbook');
  assert(!/over any rigid script wording/.test(ins), 'the old "style beats the script" rule is gone');
  assert(calls[0].options.temperature <= 0.25, 'low temperature: follow the script, do not improvise');
  assert(/enrollment closer/.test(ins) && /Every message ends with one clear question or one clear action/.test(ins) && /assume the sale/.test(ins), 'closer character: leads, assumes the sale, always asks for the next step');
  assert(/Never promise profits/.test(ins) && /Never invent prices, discounts, deadlines, spots left, testimonials/.test(ins), 'and closes honestly (client non-negotiables)');
  console.log('  2. AI turns: closer character, playbook first and whole, off-topic rule, style notes last, temperature 0.2 ✓');

  // ---- 3. a very long chat cannot push the playbook out any more ----
  calls = []; nextText = 'Got it.';
  const long = Array.from({ length: 300 }, (_, i) => (i % 2 ? model : user)('Long earlier message number ' + i + ' ' + 'x'.repeat(380), (300 - i) * 60000));
  await bot.reply('what did I say before?', [...long, model(LINK)], 'long-chat');
  const longIns = calls[0].options.instructions;
  assert(longIns.length <= playbook.length + MAX_INSTRUCTIONS + 200, 'within the platform limit');
  assert(longIns.includes(PLAYBOOK_TAIL), 'even with 300 long messages the playbook is complete');
  assert(/CUSTOMER PROGRESS/.test(longIns) && /CURRENT CUSTOMER NEED/.test(longIns), 'and the customer context still fits after it');
  console.log('  3. long chats: playbook never cut (was cut from the end before) ✓');

  // ---- 4. approved pricing is factual, not improvised from stale history/examples ----
  calls = []; nextText = 'Blueprint Starter is JMD 40,000.'; // deliberately unsafe adapter
  reply = await bot.reply('how much is the course?', [], 'price-first');
  assert.equal(calls.length, 0, 'approved pricing does not need a model');
  assert(reply.includes('Starter: JMD 25,000 / USD 165') && reply.includes('Pro: JMD 50,000 / USD 330') && reply.includes('Elite: JMD 100,000 / USD 650'), 'exact existing approved amounts');
  assert(!reply.includes(LINK) && !/40,000/.test(reply), 'price inquiry is not forced into signup');
  const savedFacts = config.businessFacts;
  config.businessFacts = 'Historical price unknown';
  assert.match(await bot.reply('Wah di price?', [], 'price-missing'), /Staff need to confirm/i);
  config.businessFacts = savedFacts;
  calls = []; nextText = 'Nice. Have you traded before?';
  reply = await bot.reply('I already have a deriv account', [], 'has-account');
  assert(!reply.includes(LINK), 'someone with an account is never pushed to sign up again');
  console.log('  4. approved factual prices; existing accounts not re-sold ✓');

  // ---- 5. resending the link, and no vague nudges ----
  calls = [];
  reply = await bot.reply('where do I sign up? send the link again', [user('hi'), model('Here is the link ' + LINK)], 'resend');
  assert(reply.includes(LINK) && calls.length === 0, 'link resent from the script, no AI call');
  calls = []; nextText = 'Here is the link again ' + LINK + ' Once you’ve completed the registration, just let me know here.';
  reply = await bot.reply('ok and then what happens after', [user('hi'), model(nextText)], 'repeat-link');
  assert(reply.includes(LINK) && !/anything in my last message was unclear/.test(reply), 'a repeated link step is allowed, not replaced by a vague nudge');
  console.log('  5. link resend and repeats keep the sales step ✓');

  // ---- 6. LINK_AFTER_REPLIES still lets the owner delay the link ----
  process.env.LINK_AFTER_REPLIES = '2'; calls = []; nextText = 'Hi! What made you reach out today?';
  reply = await bot.reply('Hi', [], 'delayed');
  assert(calls.length === 1 && !reply.includes(LINK), 'with LINK_AFTER_REPLIES=2 the first reply has no link');
  delete process.env.LINK_AFTER_REPLIES;
  console.log('  6. LINK_AFTER_REPLIES delay respected ✓');

  // ---- 7a. the funnel after the link runs on the script too: name, "done", verification, experience ----
  const walk = [];
  const say = async (text) => { calls = []; const r = await bot.reply(text, walk.slice(), 'walk'); walk.push(user(text), model(r)); return r; };
  nextText = 'Got you. What made you decide to start trading in the first place?';
  assert((await say('Hiiii how are you')).includes(LINK));
  reply = await say('Zel');
  assert(/^Nice to meet you, Zel\./.test(reply) && /completed the registration/.test(reply) && calls.length === 0, 'name reply: greeted by name and pushed to finish registration, no AI');
  reply = await say('done');
  assert(/Try Real Trading/.test(reply) && /identity verification/.test(reply) && calls.length === 0, '"done" -> the playbook verification step, no AI');
  reply = await say('no not yet');
  assert(/complete that step first/.test(reply) && calls.length === 0, '"not yet" -> finish verification first, no AI');
  reply = await say('ok done');
  assert(/Have you traded before/.test(reply) && calls.length === 0, 'verified -> the experience question, no AI');
  reply = await say('first time');
  assert.equal(calls.length, 1, 'qualification branches go to the AI with the script');
  assert(!/Try Real Trading|setup link/.test(reply), 'no step repeated');
  for (const notName of ['ok', 'sign up', 'hi there', 'not yet']) {
    const j = require('../modules/business/customerJourney').deriveJourney([user('hi'), model('May I have your name so I can address you properly?')], notName, {}, {});
    assert(!j.facts.name, 'not a name: ' + notName);
  }
  console.log('  7a. after the link: name, "done", verification and experience all in the playbook’s words, zero tokens ✓');

  // ---- 7. automatic follow-ups: playbook wording, no AI, and no chasing someone who went to sleep ----
  checkup.getHuntState().global = false; checkup.getHuntState().chats = {};
  const sent = [], llmCalls = [];
  const six = 6 * 60 * 1000;
  const histories = {
    'sleepy@c.us': [user('Hiiii how are you', six + 60000), model('Hi! How can I help?', six + 30000), user('Me a go sleep', six + 20000), model('Sleep well!', six)],
    'nolink@c.us': [user('hello', six + 60000), model('Hi! How can I help?', six + 30000), user('ok', six + 20000), model('Sure.', six)],
    'gotlink@c.us': [user('hi', six + 60000), model('First step: ' + LINK, six + 30000), user('cool', six + 20000), model('Let me know once it is done.', six)],
  };
  for (const [message] of protectedCases) histories['protected-' + message + '@c.us'] = [user(message, six + 20000), model('Noted.', six), user('ok', six - 100), model('Noted.', six - 200)];
  histories['returning@c.us'] = [user('I choose Pro. I paid already but still waiting for course access.', six + 20000), model('Staff need to review this.', six)];
  checkup.startColdLeadWatcher({ emit() {} }, {
    userHistories: histories, getClient: () => ({ sendMessage: async (id, text) => { sent.push({ id, text }); } }), isBotReady: () => true,
    saveMemory() {}, guiLog() {}, llm: { textCompletion: async () => { llmCalls.push(1); return 'AI follow-up'; } }, contactProfiles: {},
    historyAsText: () => '', humanHandoffs: {}, ignoredChats: {},
  });
  await new Promise((r) => setTimeout(r, 13500)); // the watcher's first scan runs 12 s after start
  const to = (id) => sent.filter((s) => s.id === id).map((s) => s.text);
  assert.deepEqual(to('sleepy@c.us'), [], 'no follow-up minutes after "Me a go sleep"');
  assert(sent.every(s => !s.id.startsWith('protected-') && s.id !== 'returning@c.us'), 'watcher suppresses priority needs after acknowledgment and returning payment/access needs');
  assert(to('nolink@c.us').length === 1 && to('nolink@c.us')[0].includes(LINK), 'a quiet lead without the link is followed up with the link');
  assert(to('gotlink@c.us').length === 1 && /were you able to create your Deriv account/i.test(to('gotlink@c.us')[0]) && !to('gotlink@c.us')[0].includes(LINK), 'a lead with the link is asked whether they created the account');
  assert.equal(llmCalls.length, 0, 'these follow-ups cost no AI tokens');
  // Actual socket handlers, fake transport: no external sends or persisted Hunt changes.
  const handlers = {}, events = [];
  const handoffs = { 'held@c.us': { status: 'open' } };
  histories['held@c.us'] = [user('hi', six + 20000), model('Hello', six)];
  checkup({ emit: (name, payload) => events.push({ name, payload }), on: (name, fn) => { handlers[name] = fn; } }, { emit() {} }, {
    userHistories: histories, getClient: () => ({ sendMessage: async () => { throw new Error('Protected follow-up must never send'); } }),
    isBotReady: () => true, saveMemory() {}, guiLog() {}, llm: { textCompletion: async () => { throw new Error('Protected follow-up must never generate'); } },
    contactProfiles: {}, humanHandoffs: handoffs, ignoredChats: {},
  });
  for (const recipient of ['protected-stop@c.us', 'protected-I am 15@c.us', 'protected-refund please@c.us', 'held@c.us', 'returning@c.us']) {
    await handlers.hunt_initiate({ chatId: recipient });
    assert.equal(events.at(-1).payload.ok, false);
    await handlers.generate_checkup_msg({ recipient });
    assert.equal(events.at(-1).payload.text, '');
    await handlers.broadcast_send({ recipients: [recipient], mode: 'manual', manualText: 'Unsafe signup ' + LINK });
    assert.equal(events.at(-1).payload.sentCount, 0);
    assert.equal(events.at(-1).payload.failCount, 1);
    await handlers.broadcast_send({ recipients: [recipient], mode: 'auto' });
    assert.equal(events.at(-1).payload.sentCount, 0);
  }
  assert(handoffs['held@c.us'], 'follow-up workflows never clear a human handoff');
  if (process.env.BURMONTE_AUDIT_FILE) fs.writeFileSync(process.env.BURMONTE_AUDIT_FILE, JSON.stringify({
    kind: 'Deterministic real PrimaryBusinessBot, platform, production queue/gateway and followup handlers; synthetic provider and transports; no external customer sends',
    at: new Date().toISOString(), reproduce: 'BURMONTE_AUDIT_FILE=/root/.hermes/cache/scratch/burmonte-ship-audit.json node tests/test_burmonte_sales.js',
    results: auditResults, priorityCaseCount: auditResults.length,
    queue: { sent: queueSent, handoffs: Object.keys(queueHandoffs), modelFixtureCalls: queueModelCalls, tagCalls, judgeCalls },
    followups: { sent, protectedRecipientsSuppressed: true, modelFixtureCalls: llmCalls.length },
  }, null, 2));
  console.log('  7. follow-ups: link in the playbook’s words, respects "going to sleep", zero tokens ✓');

  console.log('PASS: Burmonte sales - link on the first reply (no AI), playbook first and never cut, off-topic rule, low temperature, link guarantee and resend, LINK_AFTER_REPLIES, scripted follow-ups that respect sleep.');
  process.exit(0); // the follow-up watcher keeps an interval running
})().catch((e) => { console.error(e); process.exit(1); });
