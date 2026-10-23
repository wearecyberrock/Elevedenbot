'use strict';
// Vigil: the risk rating, the safety policy, the Chappa report conversion, WhatsApp alerts and approvals,
// the owner-reply hook in the bridge, and the token-guarded tool endpoint. No network, no real WhatsApp, no real server checks.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { rateFinding, decide, modesFromEnv, tierOf, NEVER_AUTO_KINDS } = require('../modules/vigil/riskRating');
const { findingsFromReport, rateAll, bruteBucket } = require('../modules/vigil/findings');
const { createNotifier, redact, HOURLY_CAP, COOLDOWN_MS, MAX_SENDS_PER_FINDING } = require('../modules/vigil/notifier');
const { build, parseListen, mount } = require('../modules/vigil');
const { createMcpHttp, readJsonBody } = require('../modules/vigil/mcp');
const { createStore } = require('../modules/vigil/store');

const ALL_ON = { autoResponse: true, forceApproval: true, dryRun: true };
const ALL_OFF = { autoResponse: true, forceApproval: false, dryRun: false };
const tmp = () => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'vigil-'));
const REPORT = {
  security_score: 55, scan_complete: true, unavailable: [],
  recommendations: ['[Critical] Port 6379 (Redis): Redis open without perimeter isolation. Bind to 127.0.0.1 or block via UFW.'],
  integrity: { issues: ['[Critical] Secret or customer file tracked by git: .env'] },
  resources: { warnings: ['[Warning] Low available RAM on server: 300MB free of 4000MB.'] },
  brute_force_attacks: { status: 'observed', failed_attempts: 640, top_attacker_ips: [{ ip: '203.0.113.7', count: 300 }, { ip: '198.51.100.2', count: 200 }, { ip: 'not-an-ip; rm -rf', count: 1 }] },
  coverage: { firewall: { status: 'inactive' } },
};

(async () => {
  // ---------- 1. the rating ----------
  assert.deepEqual(modesFromEnv({}), ALL_ON, 'all three safety modes default to ON');
  assert.deepEqual(modesFromEnv({ VIGIL_DRY_RUN: 'false', VIGIL_FORCE_APPROVAL: 'no', VIGIL_AUTO_RESPONSE: '0' }), { autoResponse: false, forceApproval: false, dryRun: false });
  assert.equal(tierOf(0), 'INFO'); assert.equal(tierOf(24), 'INFO'); assert.equal(tierOf(25), 'LOW'); assert.equal(tierOf(45), 'MEDIUM');
  assert.equal(tierOf(65), 'HIGH'); assert.equal(tierOf(79), 'HIGH'); assert.equal(tierOf(80), 'CRITICAL'); assert.equal(tierOf(100), 'CRITICAL');
  const worst = rateFinding({ severity: 'critical', confidence: 1, asset: 'protected', exposure: 'public', action: { kind: 'x', reversibility: 'irreversible' } });
  assert.equal(worst.score, 100); const best = rateFinding({ severity: 'info', confidence: 0, asset: 'low', exposure: 'none', action: { readOnly: true } });
  assert.equal(best.score, 0, 'the scale runs 0 to 100');
  const junk = rateFinding({ severity: 'banana', confidence: 'lots', asset: 7, exposure: null, action: { reversibility: 'sure' } });
  assert.equal(junk.severity, 'medium'); assert.equal(junk.confidence, 0.5); assert.equal(junk.normalized.action.reversibility, 'hard', 'junk input is rated cautiously, not leniently');
  const ladder = ['info', 'low', 'medium', 'high', 'critical'].map((severity) => rateFinding({ severity, confidence: 0.8, action: { readOnly: true } }).score);
  assert.deepEqual([...ladder].sort((a, b) => a - b), ladder, 'higher severity never scores lower');
  assert(rateFinding({ severity: 'critical', confidence: 0.9, asset: 'low', exposure: 'none', action: { readOnly: true } }).tier !== 'LOW', 'a confident critical finding is never rated below HIGH');
  assert.equal(rateFinding({ severity: 'critical', confidence: 0.9, asset: 'low', exposure: 'none', action: { readOnly: true } }).tier, 'HIGH');

  // ---------- 2. the policy: when a person must approve ----------
  const risky = rateFinding({ severity: 'high', confidence: 0.9, asset: 'high', exposure: 'public', action: { kind: 'block_ip', reversibility: 'reversible' } });
  const readOnly = rateFinding({ severity: 'critical', confidence: 1, asset: 'protected', exposure: 'public', action: { kind: 'read_only', readOnly: true } });
  assert.deepEqual([decide(readOnly, ALL_ON).needsHuman, decide(readOnly, ALL_ON).proceed], [false, true], 'read-only checks never wait for approval, even when critical');
  assert.equal(decide(risky, ALL_ON).needsHuman, true); assert.equal(decide(risky, ALL_ON).proceed, false);
  const lowSafe = rateFinding({ severity: 'low', confidence: 0.9, asset: 'normal', exposure: 'internal', action: { kind: 'block_ip', reversibility: 'reversible' } });
  assert.equal(lowSafe.tier, 'LOW');
  assert.equal(decide(lowSafe, ALL_ON).needsHuman, true, 'force-approval makes even a low-risk change wait');
  assert.equal(decide(lowSafe, { ...ALL_ON, forceApproval: false }).proceed, false, 'dry-run means nothing proceeds even when approval is not needed');
  assert.equal(decide(lowSafe, { ...ALL_ON, forceApproval: false }).needsHuman, false);
  assert.deepEqual([decide(lowSafe, ALL_OFF).needsHuman, decide(lowSafe, ALL_OFF).proceed], [false, true], 'only a low-risk, reversible, confident change may proceed alone, and only with every mode off');
  assert.equal(decide(lowSafe, { autoResponse: false, forceApproval: false, dryRun: false }).needsHuman, true, 'auto-response off = always ask');
  assert.equal(decide(risky, ALL_OFF).needsHuman, true, 'a MEDIUM or higher rating always needs a person');
  for (const protectedCase of [{ kind: 'block_ip', reversibility: 'reversible', protectedAsset: true }, { kind: 'block_ip', reversibility: 'hard' }, { kind: 'block_ip', reversibility: 'irreversible' }]) {
    assert.equal(decide(rateFinding({ severity: 'low', confidence: 0.9, asset: 'normal', exposure: 'internal', action: protectedCase }), ALL_OFF).needsHuman, true, 'protected or hard-to-undo needs a person');
  }
  assert.equal(decide(rateFinding({ severity: 'low', confidence: 0.4, asset: 'normal', exposure: 'internal', action: { kind: 'block_ip', reversibility: 'reversible' } }), ALL_OFF).needsHuman, true, 'a guess needs a person');
  assert.equal(decide(rateFinding({ severity: 'low', confidence: 0.9, asset: 'normal', exposure: 'internal', action: { reversibility: 'reversible' } }), ALL_OFF).needsHuman, true, 'an unspecified action needs a person');
  for (const kind of NEVER_AUTO_KINDS) assert.equal(decide(rateFinding({ severity: 'info', confidence: 1, asset: 'low', exposure: 'none', action: { kind, reversibility: 'reversible' } }), ALL_OFF).needsHuman, true, `${kind} always needs a person`);

  // ---------- 3. Chappa's report becomes rated findings ----------
  const found = rateAll(findingsFromReport(REPORT), ALL_ON);
  const by = Object.fromEntries(found.map((f) => [f.kind, f]));
  assert.deepEqual(Object.keys(by).sort(), ['exposed_port', 'firewall_inactive', 'low_memory', 'secret_tracked', 'ssh_bruteforce']);
  assert.equal(by.exposed_port.rating.tier, 'CRITICAL'); assert.equal(by.secret_tracked.rating.tier, 'CRITICAL');
  assert.equal(by.firewall_inactive.rating.tier, 'HIGH'); assert.equal(by.low_memory.decision.needsHuman, false, 'a read-only finding needs no approval');
  assert.equal(by.exposed_port.decision.needsHuman, true);
  assert.deepEqual(by.ssh_bruteforce.top.map((t) => t.ip), ['203.0.113.7', '198.51.100.2'], 'only real IPv4 addresses are ever suggested for blocking');
  assert(!JSON.stringify(by.ssh_bruteforce).includes('rm -rf'), 'attacker-controlled text never reaches a recommendation');
  assert.equal(new Set(found.map((f) => f.fingerprint)).size, found.length, 'every finding has its own fingerprint');
  assert.equal(findingsFromReport(REPORT)[0].fingerprint, findingsFromReport(REPORT)[0].fingerprint, 'fingerprints are stable');
  assert.deepEqual([0, 10, 49, 50, 499, 500, 4999, 5000].map(bruteBucket), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.deepEqual(findingsFromReport({ brute_force_attacks: { status: 'observed', failed_attempts: 20 } }), [], 'a few failed logins are not worth a message');
  assert.equal(rateAll(findingsFromReport({ unavailable: ['firewall'] }), ALL_ON)[0].rating.tier, 'INFO', 'a missing data source is information, not an alarm');
  assert.deepEqual(findingsFromReport({}), []); assert.deepEqual(findingsFromReport(null), []);

  // ---------- 4. WhatsApp messages: cooldown, caps, redaction ----------
  assert.equal(redact('key ' + 'sk-' + 'a'.repeat(24) + ' ok'), 'key [hidden] ok');
  assert.equal(redact('Authorization: Bearer ' + 'Z'.repeat(20)), 'Authorization: [hidden]');
  assert.equal(redact('hash ' + 'a'.repeat(40)), 'hash [hidden]');
  let clock = 1_800_000_000_000; const now = () => clock;
  const mk = (extra = {}) => {
    const sent = []; const store = createStore(tmp(), { now });
    const notifier = createNotifier({ send: async (p, t) => { sent.push({ p, t }); }, recipients: () => ['15550001111'], store, modes: ALL_ON, now, ...extra });
    return { sent, store, notifier };
  };
  const view = (kind) => found.find((f) => f.kind === kind);
  {
    const { sent, notifier } = mk();
    const r = await notifier.notifyFinding(view('exposed_port'), { id: 'V-1' });
    assert.equal(r.sent, true); assert(sent[0].t.startsWith('[Eden] [Vigil] '), 'every message carries the self-loop-safe prefix');
    assert(/CRITICAL \d+\/100/.test(sent[0].t) && /approve V-1/.test(sent[0].t) && /DRY RUN/.test(sent[0].t), 'the message shows the rating, how to approve and the dry-run mode');
    assert.equal((await notifier.notifyFinding(view('exposed_port'), { id: 'V-1' })).why, 'cooldown', 'the same finding is not repeated inside its cooldown');
    clock += COOLDOWN_MS.CRITICAL + 1; assert.equal((await notifier.notifyFinding(view('exposed_port'), { id: 'V-1' })).sent, true, 'it is repeated after the cooldown');
    for (let i = 0; i < 5; i++) { clock += COOLDOWN_MS.CRITICAL + 1; await notifier.notifyFinding(view('exposed_port'), { id: 'V-1' }); }
    assert.equal(sent.length, MAX_SENDS_PER_FINDING, 'after a few reminders it stays quiet until the finding is resolved');
    notifier.clearResolved([]); clock += 1; assert.equal((await notifier.notifyFinding(view('exposed_port'), { id: 'V-1' })).sent, true, 'a finding that returns is announced again');
    assert.equal((await notifier.notifyFinding({ ...view('ssh_bruteforce'), rating: { ...view('ssh_bruteforce').rating, tier: 'LOW' } })).why, 'digest-only', 'LOW and INFO wait for the daily report');
  }
  {
    const { sent, notifier } = mk();
    for (let i = 0; i < HOURLY_CAP + 4; i++) await notifier.notifyText('note ' + i);
    assert.equal(sent.length, HOURLY_CAP, 'a noisy hour cannot flood the phone');
    assert.equal((await notifier.notifyText('urgent', { critical: true })).sent, true, 'a critical message still gets through the normal cap');
    clock += 3600e3 + 1; assert.equal((await notifier.notifyText('later')).sent, true, 'the cap resets after an hour');
  }
  {
    const none = mk({ recipients: () => [] }); assert.equal((await none.notifier.notifyText('hi')).why, 'no-recipient', 'with no owner phone nothing is sent, and it says so in the log');
    assert(none.store.recentAudit().some((e) => e.type === 'notify_skipped'));
    const bad = mk({ send: async () => { throw new Error('whatsapp offline'); } }); assert.equal((await bad.notifier.notifyText('hi')).sent, false, 'a failed send is recorded, never thrown');
    const leak = mk(); await leak.notifier.notifyText('found ' + 'ghp_' + 'A'.repeat(36) + ' in logs'); assert(!leak.sent[0].t.includes('ghp_'), 'secrets are redacted before sending');
    const long = mk(); await long.notifier.notifyText('x'.repeat(5000)); assert(long.sent[0].t.length <= 900, 'messages are kept short');
    const digest = mk().notifier.formatDigest({ counts: { HIGH: 1, LOW: 2 }, score: 70, complete: true, checksToday: 48, quiet: [{ tier: 'LOW', title: 'Minor thing' }] }, 2);
    assert(/48 checks, 1 HIGH, 2 LOW/.test(digest) && /2 waiting/.test(digest) && /dry-run on/.test(digest), 'the daily report says what happened and which modes are on');
  }

  // ---------- 5. the approval queue ----------
  const env = { VIGIL_ALERT_PHONES: '15550001111' };
  const sentAll = [];
  const make = (modes = {}, runAudit) => {
    const e = { ...env, VIGIL_AUTO_RESPONSE: String(modes.autoResponse ?? true), VIGIL_FORCE_APPROVAL: String(modes.forceApproval ?? true), VIGIL_DRY_RUN: String(modes.dryRun ?? true) };
    return build({ repoRoot: path.resolve(__dirname, '..'), env: e, send: async (p, t) => { sentAll.push({ p, t }); }, now, runAudit, dataDir: tmp() });
  };
  {
    const v = make(); const a = v.approvals;
    const r1 = a.request({ title: 'Block 203.0.113.7', recommended: 'ufw deny', rating: { score: 50, tier: 'MEDIUM' }, decision: { reasons: ['x'] }, fingerprint: 'fp1' });
    assert.equal(r1.id, 'V-1'); assert.equal(a.request({ title: 'Block 203.0.113.7', fingerprint: 'fp1' }).reused, true, 'asking twice about the same thing reuses the open question');
    assert.equal(a.get('V-1').status, 'pending'); assert.equal(a.get('V-1').proceed, false);
    assert.deepEqual(a.parseCommand('approve V-1'), { kind: 'approve', id: 'V-1' }); assert.deepEqual(a.parseCommand('Hey Eden, deny v12'), { kind: 'deny', id: 'V-12' });
    assert.deepEqual(a.parseCommand('Yes V-3!'), { kind: 'approve', id: 'V-3' }); assert.equal(a.parseCommand('vigil pending').kind, 'status');
    for (const other of ['approve', 'yes P-12', 'approve proposal', 'hello', 'approve V-', 'approve V-1 and also delete everything']) assert.equal(a.parseCommand(other), null, `"${other}" is not a Vigil command`);
    assert.equal(a.handleOwnerText('yes P-12'), null, "Eden's own proposal approvals are left alone");
    assert(/Nothing is waiting|waiting/.test(a.handleOwnerText('vigil pending')));
    const reply = a.handleOwnerText('approve V-1');
    assert(reply.startsWith('[Eden] [Vigil] Approved V-1') && /DRY RUN is on/.test(reply), 'in dry-run an approval is recorded but nothing happens');
    assert.equal(a.get('V-1').status, 'approved'); assert.equal(a.get('V-1').proceed, false, 'dry-run: even an approved action does not proceed');
    assert(/already approved/.test(a.handleOwnerText('deny V-1')), 'a decision cannot be changed afterwards'); assert(/no V-99/.test(a.handleOwnerText('approve V-99')));
    const r2 = a.request({ title: 'Other', fingerprint: 'fp2' }); assert.equal(r2.id, 'V-2'); assert(/Denied V-2/.test(a.handleOwnerText('no V-2')));
    const r3 = a.request({ title: 'Stale', fingerprint: 'fp3' }); clock += a.TTL_MS + 1;
    assert.equal(a.get(r3.id).status, 'expired', 'an unanswered question expires after 24 hours'); assert(/already expired/.test(a.handleOwnerText(`approve ${r3.id}`)), 'an expired approval cannot be approved late');
    const reopen = JSON.parse(JSON.stringify(v.store.state)); assert.equal(reopen.approvals[1].status, 'expired', 'approved decisions expire at the original deadline too');
  }
  {
    const live = make({ dryRun: false, forceApproval: false }); const a = live.approvals;
    const r = a.request({ title: 'Live one', fingerprint: 'live' }); a.handleOwnerText(`approve ${r.id}`);
    assert.equal(a.get(r.id).proceed, false, 'status reads never grant execution');
    assert.equal(a.consume(r.id, 'live').proceed, false, 'legacy unscoped records cannot grant execution');
  }

  // ---------- 6. the defence cycle ----------
  {
    const v = make({}, async () => ({ ok: true, report: REPORT })); sentAll.length = 0;
    const s = await v.service.runCycle({ source: 'test' });
    assert.equal(s.ok, true); assert.equal(s.score, 55); assert.equal(s.counts.CRITICAL, 2);
    const asked = v.approvals.list('pending').map((p) => p.title);
    const firstRound = sentAll.length;
    assert(asked.some((t) => /Port 6379/.test(t)) && asked.some((t) => /secret or customer file/i.test(t)) && asked.some((t) => /SSH/.test(t)), 'state-changing MEDIUM+ findings become approval questions');
    assert(!asked.some((t) => /memory/i.test(t)), 'a read-only finding needs no approval');
    assert(sentAll.length >= 4 && sentAll.every((m) => m.p === '15550001111' && m.t.startsWith('[Eden] [Vigil] ')), 'each loud finding is texted to the owner');
    assert(sentAll.every((m) => !/rm -rf/.test(m.t)));
    assert((await v.service.runCycle({ source: 'vigil' })).cached === true, 'asking again within a minute returns the last result instead of re-running');
    const before = sentAll.length; clock += 120e3; await v.service.runCycle({ source: 'schedule' }); assert.equal(sentAll.length, before, 'a second run inside the cooldown does not text again');
    const portAsk = v.approvals.list('pending').find((p) => /Port 6379/.test(p.title)); v.approvals.handleOwnerText(`approve ${portAsk.id}`);
    clock += 7 * 3600e3; const beforeAnswered = sentAll.length; await v.service.runCycle({ source: 'schedule' });
    assert(!sentAll.slice(beforeAnswered).some((m) => /Port 6379/.test(m.t)), 'a finding the owner already approved is not raised again for 24 hours'); assert(firstRound >= 4);
    const digestResult = await v.service.sendDigest(); assert.equal(digestResult.sent, true);
    const bad = make({}, async () => ({ ok: false, error: 'python3: not found' })); sentAll.length = 0;
    const sb = await bad.service.runCycle({ source: 'test' }); assert.equal(sb.ok, false); assert(/could not run/.test(sentAll[0].t), 'if the check cannot run, the owner is told (protection is blind)');
  }

  // ---------- 7. the tool endpoint ----------
  {
    const v = make({}, async () => ({ ok: true, report: REPORT })); sentAll.length = 0;
    const token = 'T'.repeat(40);
    const server = http.createServer(createMcpHttp({ token, handle: v.handle, now }).serve);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/mcp`;
    const rpc = (body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers }, body: JSON.stringify(body) });
    const call = async (name, args = {}) => JSON.parse((await (await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).json()).result.content[0].text);
    assert.equal((await fetch(url, { method: 'POST', body: '{}' })).status, 401, 'no token, no entry');
    assert.equal((await rpc({}, { Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await rpc({}, { 'X-Forwarded-For': '1.2.3.4' })).status, 403, 'a proxied (public) request is refused even with the token');
    assert.equal((await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${token}` } })).status, 405);
    assert.equal((await fetch(url.replace('/mcp', '/other'), { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' })).status, 404);
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: 'x'.repeat(70000) }).catch(() => ({ status: 413 }))).status, 413, 'an oversized body is refused');
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{not json' })).status, 400);
    const init = await (await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })).json();
    assert.equal(init.result.serverInfo.name, 'eden-defense'); assert.equal((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    const list = (await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()).result.tools.map((t) => t.name).sort();
    assert.deepEqual(list, ['check_approval', 'defense_audit', 'defense_status', 'notify_owner', 'rate_finding', 'request_approval'], 'the tool belt has no tool that changes the server');
    assert.equal((await (await rpc({ jsonrpc: '2.0', id: 3, method: 'nope' })).json()).error.code, -32601);
    assert.equal((await (await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'rm_rf' } })).json()).error.code, -32602);
    assert.equal((await (await rpc([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 2, method: 'ping' }])).json()).length, 2, 'batches work');

    const rated = await call('rate_finding', { title: 'Block an IP', severity: 'low', confidence: 0.9, asset: 'normal', exposure: 'internal', action_kind: 'block_ip', reversibility: 'reversible' });
    assert.equal(rated.tier, 'LOW'); assert.equal(rated.needs_human, true, 'default modes: a person decides'); assert.equal(rated.proceed, false);
    const ask = await call('request_approval', { title: 'Stop the Eden service', severity: 'high', confidence: 0.9, recommended: 'Stop it', action_kind: 'stop_service', reversibility: 'reversible' });
    assert.equal(ask.status, 'pending'); assert.equal(ask.proceed, false); assert.equal(ask.owner_notified, true); assert(/approve V-\d+/.test(sentAll.at(-1).t), 'the owner is asked on WhatsApp');
    assert.equal((await call('request_approval', { title: 'Stop the Eden service', severity: 'high', confidence: 0.9, recommended: 'Stop it', action_kind: 'stop_service', reversibility: 'reversible' })).owner_notified, false, 'the owner is not asked twice');
    assert.equal((await call('check_approval', { id: ask.approval_id })).status, 'pending');
    v.approvals.handleOwnerText(`approve ${ask.approval_id}`);
    assert.deepEqual([(await call('check_approval', { id: ask.approval_id })).status, (await call('check_approval', { id: ask.approval_id })).proceed], ['approved', false], 'approved, but dry-run is on so it still does not proceed');
    const again = await call('request_approval', { title: 'Stop the Eden service', severity: 'high', confidence: 0.9, recommended: 'Stop it', action_kind: 'stop_service', reversibility: 'reversible' });
    const textsBefore = sentAll.length;
    assert.deepEqual([again.status, again.owner_notified, again.proceed, sentAll.length - textsBefore], ['approved', false, false, 0], 'after an answer, the same question is not asked again for 24 hours');
    assert.equal((await call('check_approval', { id: 'V-404' })).status, 'not-found');
    const readOnlyAsk = await call('request_approval', { title: 'Look at memory', severity: 'medium', confidence: 0.9, recommended: 'Check ps', read_only: true });
    assert.deepEqual([readOnlyAsk.status, readOnlyAsk.needs_human, readOnlyAsk.proceed], ['not-needed', false, true]);
    assert.equal((await call('notify_owner', { message: 'Checked logs, all quiet', level: 'info' })).why, 'queued-for-daily-report');
    assert.equal((await call('notify_owner', { message: 'Looked at it', level: 'alert' })).sent, true);
    const audit = await call('defense_audit'); assert.equal(audit.counts.CRITICAL, 2); assert((await call('defense_status')).modes.dryRun === true);
    server.close();
    // the 60 requests-a-minute limit
    const limited = createMcpHttp({ token, handle: async () => ({ jsonrpc: '2.0', id: 1, result: {} }), now });
    let last; for (let i = 0; i < 61; i++) last = await limited.respond({ method: 'POST', headers: { authorization: `Bearer ${token}` }, body: {} });
    assert.equal(last.status, 429, 'more than 60 calls a minute are refused');
  }

  // ---------- 8. mounting and the bridge hook ----------
  assert.deepEqual(parseListen('172.18.0.1:3979'), { host: '172.18.0.1', port: 3979 }); assert.equal(parseListen('nonsense'), null); assert.deepEqual(parseListen(''), { host: '127.0.0.1', port: 3979 });
  const logs = []; const fakeApp = { routes: [], get(p, ...h) { this.routes.push(['GET', p]); }, post(p, ...h) { this.routes.push(['POST', p]); } };
  assert.equal(mount(fakeApp, { bridge: {}, repoRoot: tmp(), env: {}, log: (m) => logs.push(m) }), null, 'off unless VIGIL_ENABLED=true'); assert.equal(fakeApp.routes.length, 0, 'nothing is mounted when it is off');
  const root = tmp(); const bridge = {};
  for (const [badEnv, why] of [[{ VIGIL_ENABLED: 'true' }, /VIGIL_MCP_TOKEN/], [{ VIGIL_ENABLED: 'true', VIGIL_MCP_TOKEN: 'short' }, /VIGIL_MCP_TOKEN/], [{ VIGIL_ENABLED: 'true', VIGIL_MCP_TOKEN: 'k'.repeat(40), VIGIL_MCP_LISTEN: '0.0.0.0:3979' }, /not 0\.0\.0\.0/]]) {
    logs.length = 0; const m = mount({ routes: [], get() {}, post() {} }, { bridge, repoRoot: root, env: badEnv, log: (x) => logs.push(x) });
    assert(m && logs.some((l) => why.test(l)), 'the tool endpoint refuses to start without a strong token or on a wildcard address'); m.close();
  }
  const app2 = { routes: [], get(p) { this.routes.push(['GET', p]); }, post(p) { this.routes.push(['POST', p]); } };
  const m2 = mount(app2, { bridge, repoRoot: root, env: { VIGIL_ENABLED: 'true' }, log: () => {} });
  assert.deepEqual(app2.routes.map((r) => r.join(' ')).sort(), ['GET /api/vigil/approvals', 'GET /api/vigil/status', 'POST /api/vigil/approvals/:id/decision', 'POST /api/vigil/audit/run']);
  assert.equal(typeof bridge.vigilHook, 'function', 'the bridge gets the owner-reply hook'); m2.close();
  assert(fs.existsSync(path.join(root, 'data', 'vigil')), 'its memory lives under data/ (not in git)');
  const { Readable } = require('stream'); const body = (text) => Object.assign(Readable.from([Buffer.from(text)]), {});
  assert.deepEqual(await readJsonBody(body('{"a":1}')), { a: 1 }, 'json bodies are read'); assert.deepEqual(await readJsonBody(body('')), {});
  await assert.rejects(() => readJsonBody(body('{nope')), /bad json/); await assert.rejects(() => readJsonBody(body('x'.repeat(100)), 10), /too large/);

  // The bridge loads the QR library at start-up; message handling does not use it. Stub it only where it is not installed (a slim checkout).
  const Module = require('module'); const realLoad = Module._load; let EdenWhatsAppBridge;
  Module._load = function (request, ...rest) { try { return realLoad.call(this, request, ...rest); } catch (e) { if (request === 'qrcode' && e.code === 'MODULE_NOT_FOUND') return { toBuffer: async () => Buffer.alloc(0), toDataURL: async () => '' }; throw e; } };
  try { ({ EdenWhatsAppBridge } = require('../modules/platform/edenWhatsAppBridge')); } finally { Module._load = realLoad; }
  const wa = []; const owner = '15550001111@c.us';
  const hooked = new EdenWhatsAppBridge({ repoRoot: path.resolve(__dirname, '..'), guiLog: () => {} });
  hooked.client = { info: { wid: { user: '15550001111' } }, sendMessage: async (to, text) => { wa.push({ to, text }); return { id: { _serialized: 'm' + wa.length } }; } };
  const v = make(); v.approvals.request({ title: 'Block an IP', fingerprint: 'wa1' }); hooked.vigilHook = (t) => v.approvals.handleOwnerText(t);
  await hooked.handleOwnerMessage({ from: '15559998888@c.us', to: owner, fromMe: false, body: 'approve V-1' });
  assert.equal(wa.length, 0, 'a stranger cannot approve anything'); assert.equal(v.approvals.get('V-1').status, 'pending');
  await hooked.handleOwnerMessage({ from: owner, to: owner, fromMe: true, body: 'approve V-1' });
  assert(wa.length === 1 && wa[0].text.startsWith('[Eden] [Vigil] Approved V-1'), 'the verified owner approves from WhatsApp'); assert.equal(v.approvals.get('V-1').status, 'approved');
  await hooked.handleOwnerMessage({ from: owner, to: owner, fromMe: true, body: '[Eden] [Vigil] Approved V-1: Block an IP' });
  assert.equal(wa.length, 1, "Vigil's own messages are never read back as commands");
  await hooked.handleOwnerMessage({ from: owner, to: owner, fromMe: true, body: 'vigil pending' });
  assert(/Nothing is waiting/.test(wa[1].text), 'the owner can ask what is waiting');

  // Only administrators may reach /api/vigil/ (the access layer needs express-basic-auth; skip only where that is not installed).
  try { const { isSystemPath } = require('../modules/access/accessService'); assert(isSystemPath('/api/vigil/status') && isSystemPath('/api/vigil/approvals/V-1/decision') && isSystemPath('/api/vigil/audit/run'), '/api/vigil/ is administrator-only'); }
  catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; console.log('SKIP: the /api/vigil/ access check needs express-basic-auth (it runs where dependencies are installed).'); }

  console.log('PASS: Vigil rates findings 0-100, asks a person where it must, texts the owner, and cannot change the server.');
})().catch((e) => { console.error(e); process.exit(1); });
