'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, parseListen } = require('../modules/vigil');
const { rateFinding, decide, modesFromEnv } = require('../modules/vigil/riskRating');
const { findingsFromReport } = require('../modules/vigil/findings');
function fixture(t, dryRun = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p021-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let clock = 1800000000000;
  const sent = [];
  const v = build({ repoRoot: path.resolve(__dirname, '..'), dataDir: dir,
    env: { VIGIL_DRY_RUN: String(dryRun), VIGIL_ALERT_PHONES: '15550001111' },
    now: () => clock, send: async (phone, text) => { sent.push({ phone, text }); } });
  return { ...v, dataDir: dir, sent, advance: ms => { clock += ms; }, call: (name, args) => v.tools.find(x => x.name === name).run(args) };
}
test('safety modes reject malformed booleans and preserve explicit valid modes', () => {
  for (const key of ['VIGIL_DRY_RUN', 'VIGIL_FORCE_APPROVAL', 'VIGIL_AUTO_RESPONSE']) {
    for (const value of ['tru', 'falsee', '0 ', {}, 2]) assert.throws(() => modesFromEnv({ [key]: value }), /invalid/i);
  }
  assert.deepEqual(modesFromEnv({}), { autoResponse: true, forceApproval: true, dryRun: true });
  assert.deepEqual(modesFromEnv({ VIGIL_AUTO_RESPONSE: 'off', VIGIL_FORCE_APPROVAL: 'NO', VIGIL_DRY_RUN: '0' }), { autoResponse: false, forceApproval: false, dryRun: false });
});
test('approval scope binds complete immutable semantic payload without truncation or delimiter collisions', async t => {
  const v = fixture(t);
  const first = await v.call('request_approval', base);
  v.approvals.decide(first.approval_id, 'approve');
  assert.equal((await v.call('request_approval', { ...base })).approval_id, first.approval_id);
  for (const change of [{ recommended: 'Disable protections' }, { protected_asset: true }, { asset: 'protected' },
    { summary: 'Other scope' }, { severity: 'critical' }, { confidence: 0.8 }, { exposure: 'public' },
    { action_kind: 'stop_service' }, { reversibility: 'hard' }, { read_only: true }, { title: base.title + '|suffix' }]) {
    const next = await v.call('request_approval', { ...base, ...change });
    assert.notEqual(next.approval_id, first.approval_id, JSON.stringify(change));
    assert.equal(next.proceed, false);
  }
  const long = { ...base, recommended: 'a'.repeat(350) + 'ONE' };
  const a = await v.call('request_approval', long);
  long.recommended = 'a'.repeat(350) + 'TWO';
  const b = await v.call('request_approval', long);
  assert.notEqual(a.approval_id, b.approval_id);
  for (const bad of [{ ...base, recommended: { command: 'x' } }, { ...base, confidence: NaN },
    { ...base, protected_asset: 'false' }, { ...base, unexpected: 'scope' }, { ...base, recommended: 'x'.repeat(5000) }]) {
    await assert.rejects(() => v.call('request_approval', bad), /invalid/i);
  }
});
test('approved and pending authorizations expire at the original exact deadline', async t => {
  for (const approved of [false, true]) {
    const v = fixture(t);
    const a = await v.call('request_approval', base);
    if (approved) v.approvals.decide(a.approval_id, 'approve');
    v.advance(v.approvals.TTL_MS);
    assert.equal(v.approvals.get(a.approval_id).status, 'expired');
    assert.equal(v.approvals.get(a.approval_id).proceed, false);
    assert.equal(v.approvals.decide(a.approval_id, 'approve').ok, false);
  }
});
test('status reads never authorize execution; explicit scope-bound consumption is one-use and durable', async t => {
  const v = fixture(t);
  const a = await v.call('request_approval', base);
  assert.equal(v.approvals.decide(a.approval_id, 'approve').proceed, false);
  const status = await v.call('check_approval', { id: a.approval_id });
  assert.equal(status.proceed, false);
  assert.equal(status.status, 'approved');
  assert.equal(status.scope.recommended, base.recommended);
  status.scope.recommended = 'tampered';
  assert.equal((await v.call('check_approval', { id: a.approval_id })).scope.recommended, base.recommended);
  for (const fingerprint of [undefined, 'wrong']) {
    assert.equal((await v.call('check_approval', { id: a.approval_id, consume: true, fingerprint })).proceed, false);
  }
  const requests = Array.from({ length: 3 }, () => v.call('check_approval', { id: a.approval_id, consume: true, fingerprint: status.fingerprint }));
  assert.equal((await Promise.all(requests)).filter(x => x.proceed).length, 1);
  assert.equal(v.approvals.get(a.approval_id).status, 'consumed');
  assert.equal((await v.call('request_approval', base)).approval_id, a.approval_id);
  assert.equal((await v.call('request_approval', base)).proceed, false);
  const reopened = build({ repoRoot: path.resolve(__dirname, '..'), dataDir: v.dataDir, env: { VIGIL_DRY_RUN: 'false' }, now: () => 1800000000000, send: async () => {} });
  assert.equal(reopened.approvals.get(a.approval_id).status, 'consumed');
  assert.equal(reopened.approvals.consume(a.approval_id, status.fingerprint).proceed, false);
  const dry = fixture(t, true);
  const d = await dry.call('request_approval', base);
  dry.approvals.decide(d.approval_id, 'approve');
  const ds = dry.approvals.get(d.approval_id);
  assert.equal((await dry.call('check_approval', { id: d.approval_id, consume: true, fingerprint: ds.fingerprint })).proceed, false);
  assert.equal(dry.approvals.get(d.approval_id).status, 'approved');
  v.advance(v.approvals.TTL_MS);
  assert.equal(reopened.approvals.get(a.approval_id).proceed, false);
});
test('SSH block recommendations use only actual IPv4 literals', () => {
  const invalid = ['999.999.999.999', '256.1.1.1', '01.2.3.4', '1.2.3.4;whoami', 'example.com', '::1', '', null];
  const top_attacker_ips = [...invalid, '203.0.113.7', '192.0.2.9'].map(ip => ({ ip, count: 50 }));
  const f = findingsFromReport({ brute_force_attacks: { status: 'observed', failed_attempts: 500, top_attacker_ips } })[0];
  assert.deepEqual(f.top.map(x => x.ip), ['203.0.113.7', '192.0.2.9']);
  assert.equal(f.recommended, 'Block 203.0.113.7, 192.0.2.9 in UFW and prefer SSH keys only.');
  const none = findingsFromReport({ brute_force_attacks: { status: 'observed', failed_attempts: 500, top_attacker_ips: top_attacker_ips.slice(0, invalid.length) } })[0];
  assert.equal(none.action.readOnly, true);
  assert.equal(none.top.length, 0);
});
test('generic alerts dedupe concurrent identical messages within a bounded window without suppressing distinct alerts or digest', async t => {
  const v = fixture(t);
  const results = await Promise.all(Array.from({ length: 4 }, () => v.call('notify_owner', { message: 'Fixture alert', level: 'alert' })));
  assert.equal(results.filter(x => x.sent).length, 1);
  assert.equal(v.sent.length, 1);
  assert.equal((await v.call('notify_owner', { message: 'Different fixture alert', level: 'alert' })).sent, true);
  assert.equal((await v.notifier.notifyText('Fixture alert', { kind: 'digest' })).sent, true);
  v.advance(5 * 60e3);
  assert.equal((await v.call('notify_owner', { message: 'Fixture alert', level: 'alert' })).sent, true);
  for (let i = 0; i < 10; i++) await v.call('notify_owner', { message: 'Unique fixture ' + i, level: 'alert' });
  assert.equal(v.sent.length, 8, 'existing hourly cap is retained');
});
test('MCP listener accepts only private or loopback IP literals and valid ports', () => {
  for (const value of ['0.0.0.0:3979','[::]:3979','8.8.8.8:3979','example.com:3979','169.254.1.1:3979','[fe80::1]:3979','[2001:4860:4860::8888]:3979','127.0.0.1:0','127.0.0.1:65536','127.0.0.1:3979junk','172.32.0.1:3979']) assert.equal(parseListen(value),null,value);
  for (const value of ['127.0.0.1:3979','10.0.0.1:3979','172.16.0.1:3979','172.31.255.254:3979','192.168.1.1:3979','[::1]:3979','[fd00::1]:3979']) assert.ok(parseListen(value),value);
});
test('legacy unscoped approval records never grant execution', async t => {
 const v=fixture(t);const a=v.approvals.request({title:'Legacy',fingerprint:'old-fingerprint'});
 v.approvals.decide(a.id,'approve');
 assert.equal(v.approvals.consume(a.id,'old-fingerprint').proceed,false);
});
const base = { title: 'Fixture maintenance', summary: 'Owned fixture', severity: 'high', confidence: 0.9,
  asset: 'normal', exposure: 'internal', action_kind: 'change_firewall', reversibility: 'reversible', recommended: 'Allow owned fixture address' };

test('contradictory or unknown action labels require approval despite readonly claims', () => {
  for (const kind of ['stop_service', 'modify_env', 'unknown_action', 'read-only!', 'STOP_SERVICE']) {
    for (const claim of [{ readOnly: true }, { reversibility: 'readonly' }]) {
      const r = rateFinding({ severity: 'info', confidence: 1, asset: 'protected', action: { kind, ...claim } });
      const d = decide(r);
      assert.equal(d.proceed, false, kind);
      assert.equal(d.needsHuman, true, kind);
      assert.equal(decide(r, { autoResponse: true, forceApproval: false, dryRun: false }).proceed, false, kind);
    }
  }
  for (const action of [{ kind: 'read_only', readOnly: true }, { readOnly: true }, { kind: 'read_only', reversibility: 'readonly' }]) {
    assert.equal(decide(rateFinding({ severity: 'critical', asset: 'protected', action })).proceed, true);
  }
  assert.equal(decide(rateFinding({ action: { kind: 'read_only', readOnly: true, reversibility: 'irreversible' } })).proceed, false);
});
