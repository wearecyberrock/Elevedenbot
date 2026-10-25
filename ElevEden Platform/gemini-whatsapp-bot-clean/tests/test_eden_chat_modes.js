'use strict';
const assert = require('assert/strict');
const { EdenWhatsAppBridge, formatOwnerReply } = require('../modules/platform/edenWhatsAppBridge');
assert.equal(formatOwnerReply({reply:'[Eden] [fake-model] [Eden · Antigravity backup] [Hermes CLI] Hello',model:'real-model',provider:'real-provider',route:'hermes-http'}), '[Eden] [real-model] Hello');
assert.equal(formatOwnerReply({reply:'I am configured-model',route:'hermes-cli'}), '[Eden] [model unknown] I am configured-model');
assert.equal(formatOwnerReply({reply:'[Eden] [primary] Plan',model:'backup-model',route:'antigravity-fallback'}), '[Eden] [backup-model] [Antigravity backup] Plan');
const brain = require('../modules/platform/hermesBrain');

async function revisionChecks() {
  const fs = require('fs'), path = require('path'), os = require('os');
  const hp = require('../modules/platform/hermesProposals');
  const lab = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'eden-approval-revision-'));
  const keys = ['HERMES_PROPOSALS_FILE', 'HERMES_PROPOSALS_MD', 'ANGEL_BOARD'];
  const saved = keys.map(k => process.env[k]);
  [process.env.HERMES_PROPOSALS_FILE, process.env.HERMES_PROPOSALS_MD, process.env.ANGEL_BOARD] = ['proposals.json', 'PROPOSALS.md', 'board.json'].map(f => path.join(lab, f));
  try {
    const p = hp.propose({ title: 'Revision fixture', files: ['fixture.js'], plan: 'Fixture plan' });
    await assert.rejects(hp.approve(p.id, { by: 'owner', execute: false, requirePending: true, expectedRevision: 'stale' }), /changed|revision/i);
    assert.equal(hp.get(p.id).status, 'pending', 'stale approval cannot mutate state');
    const result = await hp.approve(p.id, { by: 'owner', execute: false, requirePending: true, expectedRevision: hp.proposalRevision(p) });
    assert.equal(result.status, 'approved');
    await assert.rejects(hp.approve(p.id, { by: 'owner', execute: false, requirePending: true }), /pending/i);
    if (process.platform === 'linux' && process.getuid?.() === 0) {
      fs.chownSync(lab, 65534, 65534);
      hp.propose({ title: 'Ownership fixture', files: ['fixture.js'], plan: 'Fixture ownership' });
      for (const file of [process.env.HERMES_PROPOSALS_FILE, process.env.HERMES_PROPOSALS_FILE + '.bak']) {
        assert.equal(fs.statSync(file).uid, 65534, 'root CLI writes preserve the proposal directory service owner');
        assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'proposal permissions remain private');
      }
    }
    const write = fs.writeFileSync;
    try {
      fs.writeFileSync = (file, ...args) => {
        if (file === process.env.HERMES_PROPOSALS_MD) throw Object.assign(new Error('Fixture read-only Git checkout'), { code: 'EACCES' });
        return write(file, ...args);
      };
      const queued = hp.propose({ title: 'Read-only docs fixture', files: ['fixture.js'], plan: 'Fixture persisted state' });
      const approved = await hp.approve(queued.id, { by: 'owner', execute: false, requirePending: true });
      assert.equal(approved.status, 'approved', 'optional Git documentation permissions cannot block a persisted approval');
      assert.equal(hp.get(queued.id).status, 'approved');
    } finally { fs.writeFileSync = write; }
    console.log('PASS: proposal revision/status checked atomically before approval persistence.');
  } finally {
    keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
    fs.rmSync(lab, { recursive: true, force: true });
  }
}

async function approvalChecks() {
  let now = 1000;
  let proposals = ['P-101', 'P-102'].map(id => ({ id, title: 'Fixture ' + id, files: ['fixture.js'], plan: 'Fixture plan', tests: 'fixture', status: 'pending' }));
  const approvals = [], sent = [];
  let outcome = { status: 'approved', executionResult: 'Queued' };
  const service = {
    list: () => proposals,
    get: id => proposals.find(p => p.id === id),
    approve: async (id, options) => { approvals.push({ id, options }); return { id, ...outcome }; },
    proposalRevision: p => JSON.stringify([p.id, p.title, p.files, p.plan, p.tests]),
  };
  const bridge = new EdenWhatsAppBridge({ guiLog: () => {}, proposals: service, now: () => now });
  bridge.client = { info: { wid: { user: '10000000000' } }, sendMessage: async (to, text) => { sent.push({ to, text }); return {}; } };
  let id = 0, modelCalls = 0;
  const msg = (body, chat = '10000000000@c.us', fromMe = true) => ({ id: { id: 'approval-' + ++id }, from: chat, to: chat, fromMe, body });
  const old = brain.askHermes;
  brain.askHermes = async () => { modelCalls++; return { reply: 'Please approve P-101.', route: 'hermes-http', fallback: false }; };
  try {
    await bridge.handleIncomingMessage(msg('Hey Eden propose the fixture'));
    assert.match(sent.at(-1).text, /\[System\].*P-101[\s\S]*Eden yes/, 'trusted confirmation names the actual proposal');
    bridge.wakeSessions.clear();
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.deepEqual(approvals.map(x => x.id), ['P-101'], 'contextual yes never chooses newest pending proposal');
    assert.equal(approvals[0].options.requirePending, true);
    assert.equal(approvals[0].options.expectedRevision, service.proposalRevision(proposals[0]));
    assert.match(sent.at(-1).text, /approved[\s\S]*queued/i);
    assert.doesNotMatch(sent.at(-1).text, /completed successfully|approved and executed/i);
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'consumed context cannot execute twice');
    assert.match(sent.at(-1).text, /explicit|proposal ID/i);
    await bridge.handleIncomingMessage(msg('Approve did you found it on angel board'));
    assert.equal(modelCalls, 1, 'approval-like prose requests clarification without model invocation');
    assert.equal(approvals.length, 1);
    await bridge.handleIncomingMessage(msg('Hey Eden propose again'));
    now += 11 * 60 * 1000;
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'expired approval needs an explicit id');
    await bridge.handleIncomingMessage(msg('Hey Eden propose again'));
    proposals[0].plan = 'Changed after the owner saw it';
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'changed plan invalidates implicit approval');
    await bridge.handleIncomingMessage(msg('Hey Eden propose again'));
    proposals[0].status = 'executing';
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'nonpending proposals never execute again');
    proposals[0].status = 'pending';
    await bridge.handleIncomingMessage(msg('Hey Eden propose again'));
    await bridge.handleIncomingMessage(msg('Eden yes', 'test-group@g.us'));
    await bridge.handleIncomingMessage(msg('Eden yes', '12222222222@c.us', false));
    assert.equal(approvals.length, 1, 'group and stranger messages cannot approve');
    await bridge.handleIncomingMessage(msg('Eden no'));
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'no invalidates the offered approval');
    for (const text of ['do not approve P-101', '"approve P-101"', 'Eden yes but do not approve']) {
      await bridge.handleIncomingMessage(msg(text));
      assert.equal(approvals.length, 1, 'negated/quoted/qualified text cannot approve');
    }
    brain.askHermes = async () => ({ reply: 'P-101 and P-102 both need approval.', route: 'hermes-http', fallback: false });
    await bridge.handleIncomingMessage(msg('Hey Eden list options'));
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, 1, 'multiple proposals require an explicit id');
    outcome = { status: 'failed', executionResult: 'private backend error' };
    await bridge.handleIncomingMessage(msg('Eden approve P-101'));
    assert.equal(approvals.at(-1).id, 'P-101');
    assert.match(sent.at(-1).text, /\[System\].*failed/i);
    assert.doesNotMatch(sent.at(-1).text, /private backend error|completed successfully/);
    outcome = { status: 'applied' };
    await bridge.handleIncomingMessage(msg('approve P-102'));
    assert.match(sent.at(-1).text, /reported[\s\S]*not independently verified/i);
    brain.askHermes = async () => ({ reply: '[Eden · Antigravity backup] Fixture backup', route: 'antigravity-fallback', fallback: true });
    await bridge.handleIncomingMessage(msg('Hey Eden fallback'));
    assert.match(sent.at(-1).text, /^\[Eden\] \[Fallback: Antigravity\]/);
    assert.equal((sent.at(-1).text.match(/\[Eden/g) || []).length, 1);
    brain.askHermes = async () => { throw Object.assign(new Error('private diagnostic'), { name: 'AbortError' }); };
    await bridge.handleIncomingMessage(msg('Hey Eden timeout'));
    assert.match(sent.at(-1).text, /^\[Eden\] \[System error\][\s\S]*(timed out|cancelled)/i);
    assert.doesNotMatch(sent.at(-1).text, /sign.in|private diagnostic|Hermes is unavailable/i);
    brain.askHermes = async () => { modelCalls++; return { reply: 'An approval expires to avoid stale authorization.', route: 'hermes-http', fallback: false }; };
    const beforeQuestion = modelCalls;
    await bridge.handleIncomingMessage(msg('Hey Eden why does approval expire?'));
    assert.equal(modelCalls, beforeQuestion + 1, 'ordinary approval questions still reach the AI');
    assert.match(sent.at(-1).text, /avoid stale authorization/);
    const list = service.list;
    service.list = () => { throw new Error('Cannot read Hermes proposals; existing file left unchanged.'); };
    brain.askHermes = async () => ({ reply: 'Ordinary AI reply', route: 'hermes-http', fallback: false });
    await bridge.handleIncomingMessage(msg('Hey Eden hello'));
    assert.equal(sent.at(-1).text, '[Eden] [Hermes] Ordinary AI reply', 'ordinary replies must not require proposal-store access');
    brain.askHermes = async () => ({ reply: 'Please approve P-101.', route: 'hermes-http', fallback: false });
    await bridge.handleIncomingMessage(msg('Hey Eden a proposal'));
    assert.match(sent.at(-1).text, /^\[Eden\] \[Hermes\] Please approve P-101\./, 'failed optional approval lookup must preserve the real AI response');
    assert.match(sent.at(-1).text, /\[System\].*(unavailable|could not)/i);
    assert.equal(bridge.approvalContexts.size, 0, 'failed lookup never creates an approval context');
    service.list = list;
    const get = service.get;
    service.get = () => { throw new Error('Fixture private unreadable metadata'); };
    await bridge.handleIncomingMessage(msg('Eden approve P-101'));
    assert.match(sent.at(-1).text, /^\[Eden\] \[System error\] Approval controls could not be accessed/);
    assert.doesNotMatch(sent.at(-1).text, /Fixture private/);
    service.get = get;
    brain.askHermes = async () => ({ reply: 'Please approve P-101.', route: 'hermes-http', fallback: false });
    const send = bridge.client.sendMessage;
    let release;
    bridge.client.sendMessage = async (to, text) => {
      if (text.includes('Approval requested for')) await new Promise(resolve => { release = resolve; });
      return send(to, text);
    };
    const pendingOffer = bridge.handleIncomingMessage(msg('Hey Eden delayed offer'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof release, 'function');
    await bridge.handleIncomingMessage(msg('Eden no'));
    release();
    await pendingOffer;
    const beforeCancelledYes = approvals.length;
    await bridge.handleIncomingMessage(msg('Eden yes'));
    assert.equal(approvals.length, beforeCancelledYes, 'an in-flight send cannot reinstate cancelled approval');
    bridge.client.sendMessage = send;
    bridge.client.getContactById = async id => ({ isMe: id === '99999999999@lid' });
    const alias = body => ({ id: { id: 'approval-alias-' + ++id }, from: '10000000000@c.us', to: '99999999999@lid', fromMe: true, body });
    await bridge.handleIncomingMessage(alias('Hey Eden alias proposal'));
    await bridge.handleIncomingMessage(alias('cmdshut'));
    await bridge.handleIncomingMessage(alias('cmdtalk'));
    const beforeAliasYes = approvals.length;
    await bridge.handleIncomingMessage(alias('Eden yes'));
    assert.equal(approvals.length, beforeAliasYes, 'alias cmdshut clears canonical owner approval context');
    await bridge.stop();
    assert.equal(bridge.approvalContexts.size, 0, 'stop discards stale approval context');
    console.log('PASS: context-bound Eden yes, expiry/revision/isolation, honest outcome and fallback/system labels.');
  } finally { brain.askHermes = old; }
}

(async () => {
  const bridge = new EdenWhatsAppBridge({ guiLog: () => {} });
  const sent = [];
  bridge.client = { info: { wid: { user: '10000000000' } }, sendMessage: async (to, text) => { sent.push({ to, text }); return {}; } };
  let id = 0;
  const message = (body, from = 'test-group@g.us', fromMe = true, author = '10000000000@c.us') => ({ id: { id: 'mode-' + ++id }, body, from, to: fromMe ? from : '10000000000@c.us', fromMe, author });
  const original = brain.askHermes;
  const originalChat = brain.askHermesConversation;
  const calls = [];
  brain.askHermes = async input => { calls.push({ privileged: true, ...input }); return 'Owner response'; };
  brain.askHermesConversation = async input => { calls.push({ privileged: false, ...input }); return 'Chat response'; };
  try {
    await bridge.handleIncomingMessage(message('cmdtalk'));
    assert.match(sent.pop()?.text || '', /automatic replies.*on/i, 'owner cmdtalk enables the current group');
    await bridge.handleIncomingMessage(message('hello', 'test-group@g.us', false, '12222222222@c.us'));
    assert.equal(sent.pop()?.text, '[Eden] Chat response');
    assert.equal(calls.at(-1).privileged, false, 'participants never reach the owner agent');
    assert.match(calls.at(-1).system, /Eden/);
    console.log('PASS: owner enables per-chat conversational replies without participant tools.');
    const count = calls.length;
    await bridge.handleIncomingMessage(message('hello', 'other-group@g.us', false, '12222222222@c.us'));
    assert.equal(calls.length, count, 'other chats remain disabled');
    await bridge.handleIncomingMessage(message('cmdshut', 'test-group@g.us', false, '12222222222@c.us'));
    await bridge.handleIncomingMessage(message('still here', 'test-group@g.us', false, '12222222222@c.us'));
    assert.equal(sent.pop()?.text, '[Eden] Chat response', 'participants cannot disable a chat');
    await bridge.handleIncomingMessage(message('cmdtalk please', 'other-group@g.us'));
    assert.equal(bridge.chatModes.get('other-group@g.us'), undefined, 'commands require an exact match');
    await bridge.handleIncomingMessage(message('cmdtalk', 'another-group@g.us', false, '12222222222@c.us'));
    assert.equal(bridge.chatModes.get('another-group@g.us'), undefined, 'strangers cannot enable chats');
    const duplicate = message('once', 'test-group@g.us', false, '12222222222@c.us');
    await bridge.handleIncomingMessage(duplicate);
    const once = calls.length;
    await bridge.handleIncomingMessage(duplicate);
    await bridge.handleIncomingMessage(message('[Eden] loop', 'test-group@g.us', false, '12222222222@c.us'));
    await bridge.handleIncomingMessage(message('own normal message'));
    assert.equal(calls.length, once, 'duplicates, bot tags and own normal messages never loop');
    sent.length = 0;
    let finish;
    brain.askHermesConversation = async () => new Promise(resolve => { finish = resolve; });
    const pending = bridge.handleIncomingMessage(message('slow reply', 'test-group@g.us', false, '12222222222@c.us'));
    await new Promise(resolve => setImmediate(resolve));
    const queued = bridge.handleIncomingMessage(message('queued reply', 'test-group@g.us', false, '12222222222@c.us'));
    await bridge.handleIncomingMessage(message('cmdshut'));
    assert.match(sent.pop().text, /replies are OFF/);
    finish('Must never be sent');
    await Promise.all([pending, queued]);
    assert.equal(sent.length, 0, 'cmdshut cancels both running and queued replies');
    await bridge.handleIncomingMessage(message('cmdtalk', '12222222222@c.us'));
    brain.askHermesConversation = async input => { calls.push(input); return 'DM response'; };
    await bridge.handleIncomingMessage(message('hello privately', '12222222222@c.us', false));
    assert.equal(sent.pop().text, '[Eden] DM response');
    assert.deepEqual(calls.at(-1).history, [], 'DM history does not contain group messages');
    await bridge.handleIncomingMessage(message('cmdshut', '10000000000@c.us'));
    sent.length = 0;
    await bridge.handleIncomingMessage(message('stay quiet', '10000000000@c.us'));
    assert.equal(sent.length, 0, 'an explicit cmdshut also silences Message Yourself');
    await bridge.handleIncomingMessage(message('cmdtalk', '10000000000@c.us'));
    sent.length = 0;
    await bridge.handleIncomingMessage(message('owner task', '10000000000@c.us'));
    assert.equal(sent.length, 0, 'cmdtalk does not bypass the private owner wake-word budget');
    await bridge.handleIncomingMessage(message('Hey Eden owner task', '10000000000@c.us'));
    assert.equal(sent.pop().text, '[Eden] [AI reply: route unverified] Owner response', 'cmdtalk restores the private owner channel');
    bridge.client.getContactById = async id => ({ isMe: id === '99999999999@lid' });
    await bridge.handleIncomingMessage({ id: { id: 'self-lid' }, fromMe: true, from: '10000000000@c.us', to: '99999999999@lid', body: 'owner via lid' });
    assert.equal(sent.pop()?.text, '[Eden] [AI reply: route unverified] Owner response', 'trusted WhatsApp self aliases retain owner routing');
    await bridge.stop();
    assert.equal(bridge.chatModes.size, 0, 'stop resets all chat modes');
    console.log('PASS: chat isolation, exact owner controls, loop suppression, cancellation and restart defaults.');
    await revisionChecks();
    await approvalChecks();
  } finally {
    brain.askHermes = original;
    if (originalChat) brain.askHermesConversation = originalChat;
    else delete brain.askHermesConversation;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
