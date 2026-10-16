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

  // ---- 4. a real question gets answered, and the link is added if it is still due ----
  calls = []; nextText = 'Blueprint Starter is JMD 40,000.';
  reply = await bot.reply('how much is the course?', [], 'price-first');
  assert.equal(calls.length, 1, 'a real question goes to the AI');
  assert(reply.startsWith('Blueprint Starter is JMD 40,000.') && reply.includes(LINK), 'answer first, then the setup link');
  calls = []; nextText = 'Nice. Have you traded before?';
  reply = await bot.reply('I already have a deriv account', [], 'has-account');
  assert(!reply.includes(LINK), 'someone with an account is never pushed to sign up again');
  console.log('  4. questions answered with the link added; existing accounts not re-sold ✓');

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
  checkup.startColdLeadWatcher({ emit() {} }, {
    userHistories: histories, getClient: () => ({ sendMessage: async (id, text) => { sent.push({ id, text }); } }), isBotReady: () => true,
    saveMemory() {}, guiLog() {}, llm: { textCompletion: async () => { llmCalls.push(1); return 'AI follow-up'; } }, contactProfiles: {},
    historyAsText: () => '', humanHandoffs: {}, ignoredChats: {},
  });
  await new Promise((r) => setTimeout(r, 13500)); // the watcher's first scan runs 12 s after start
  const to = (id) => sent.filter((s) => s.id === id).map((s) => s.text);
  assert.deepEqual(to('sleepy@c.us'), [], 'no follow-up minutes after "Me a go sleep"');
  assert(to('nolink@c.us').length === 1 && to('nolink@c.us')[0].includes(LINK), 'a quiet lead without the link is followed up with the link');
  assert(to('gotlink@c.us').length === 1 && /were you able to create your Deriv account/i.test(to('gotlink@c.us')[0]) && !to('gotlink@c.us')[0].includes(LINK), 'a lead with the link is asked whether they created the account');
  assert.equal(llmCalls.length, 0, 'these follow-ups cost no AI tokens');
  console.log('  7. follow-ups: link in the playbook’s words, respects "going to sleep", zero tokens ✓');

  console.log('PASS: Burmonte sales - link on the first reply (no AI), playbook first and never cut, off-topic rule, low temperature, link guarantee and resend, LINK_AFTER_REPLIES, scripted follow-ups that respect sleep.');
  process.exit(0); // the follow-up watcher keeps an interval running
})().catch((e) => { console.error(e); process.exit(1); });
