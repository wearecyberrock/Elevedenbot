'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { createEdenWakeRouter } = require('../modules/platform/edenWakeRouter');

(async () => {
  fs.mkdirSync(path.join(__dirname, '..', 'work'), { recursive: true });
  const lab = fs.mkdtempSync(path.join(__dirname, '..', 'work', 'hermes-hardening-'));
  process.env.ANGEL_BOARD = path.join(lab, 'board.json');
  process.env.HERMES_PROPOSALS_FILE = path.join(lab, 'proposals.json');
  process.env.HERMES_PROPOSALS_MD = path.join(lab, 'PROPOSALS.md');
  process.env.HERMES_CONTROLLER_FILE = path.join(lab, 'controller.json');
  process.env.EDEN_WAKE_ROUTER_FILE = path.join(lab, 'wake.json');
  process.env.HERMES_CONTROLLER_NO_TIMER = '1';
  const hp = require('../modules/platform/hermesProposals');
  const { createHermesController } = require('../modules/platform/hermesController');
  const ctl = createHermesController({ repoRoot: lab });
  try {
    for (const file of ['././data/private.json', 'x/./file.js', '.git/hooks/post-commit', 'bad\0file']) {
      assert.throws(() => hp.validateFiles([file]));
    }
    const p = hp.propose({ title: 'Fix a test bug', files: ['index.js'], plan: 'Guard missing input.' });
    let finish, calls = 0;
    const askHermesImpl = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
    const executing = hp.approve(p.id, { by: 'admin', env: {}, askHermesImpl });
    assert.equal(hp.get(p.id).status, 'executing');
    await assert.rejects(hp.approve(p.id, { by: 'admin', env: {}, askHermesImpl }), /executing/);
    assert.throws(() => hp.reject(p.id, { by: 'admin' }), /executing/);
    const newer = hp.propose({ title: 'Keep concurrent proposal', files: ['other.js'], plan: 'Another change.' });
    const overlapping = hp.propose({ title: 'Overlapping change', files: ['index.js'], plan: 'Wait for the first change.' });
    await assert.rejects(hp.approve(overlapping.id, { by: 'admin', env: {}, askHermesImpl }), /overlapping/);
    finish('Completed fixture execution.');
    assert.equal((await executing).status, 'applied');
    assert.equal(calls, 1);
    assert.equal(hp.get(newer.id).status, 'pending', 'completion cannot overwrite newer proposals');
    const angel = require('../angel/lib');
    const task = angel.apply('add', { title: 'Other agent editing index', files: ['ElevEden Platform/gemini-whatsapp-bot-clean/index.js'], for: 'codex' }, 'you');
    angel.apply('claim', { task: task.id, text: 'Fixture edit' }, 'codex');
    const collision = await hp.approve(overlapping.id, { by: 'admin', env: {}, askHermesImpl });
    assert.equal(collision.status, 'failed');
    assert.equal(calls, 1, 'colliding agent ownership blocks the Hermes request itself');
    const lost = hp.propose({ title: 'Missing completion record', files: ['lost.js'], plan: 'Fixture execution.' });
    const pendingLost = hp.approve(lost.id, { by: 'admin', env: {}, askHermesImpl });
    const external = JSON.parse(fs.readFileSync(process.env.HERMES_PROPOSALS_FILE, 'utf8'));
    external.proposals = external.proposals.filter(item => item.id !== lost.id);
    fs.writeFileSync(process.env.HERMES_PROPOSALS_FILE, JSON.stringify(external));
    finish('Fixture may have completed.');
    assert.equal((await pendingLost).status, 'reconciliation_required');
    assert.equal(hp.get(lost.id).status, 'reconciliation_required');
    await assert.rejects(hp.approve(lost.id, { by: 'admin', env: {}, askHermesImpl }), /reconciliation_required/);

    const pulse = await ctl.runPulse({ skipGit: true, env: {} });
    assert.equal(pulse.ok, false, 'missing scan is not healthy');
    assert.equal(pulse.defense.available, false);
    assert.equal(pulse.defense.security_score, null);
    assert.equal(pulse.defense.posture, 'UNKNOWN');
    assert.equal(pulse.defense.integrityClean, null);
    assert.equal(pulse.brainResult.action, 'unavailable');
    assert.equal(pulse.daemonManaged, false);
    const scanner = path.join(lab, 'modules/chappa-bot/scripts/defense_guard.py');
    fs.mkdirSync(path.dirname(scanner), { recursive: true });
    fs.writeFileSync(scanner, 'import json\nprint(json.dumps({"security_score":100,"status":"unknown","scan_complete":False,"brute_force_attacks":{"failed_attempts":None},"recommendations":["Fixture warning"]}))\n');
    fs.writeFileSync(process.env.HERMES_CONTROLLER_FILE, JSON.stringify({ mode: 'off', useExistingModel: false }));
    let fallbackCalls = 0;
    const disabled = createHermesController({ repoRoot: lab, llm: { textCompletion: async () => { fallbackCalls++; return '{"propose":false,"summary":"fixture"}'; } } });
    try {
      const observation = await disabled.runPulse({ skipGit: true, env: { HERMES_API_URL: ' ' } });
      assert.equal(fallbackCalls, 0, 'disabled fallback must not perform model inference');
      assert.equal(observation.brainResult.action, 'observed');
      assert.equal(observation.defense.posture, 'UNKNOWN', 'partial coverage must not become a high-security claim');
      assert.equal(observation.defense.failedSshAttempts, null, 'missing SSH telemetry is not zero attacks');
      assert.equal(observation.ok, false, 'partial scan is not a clean health sign-off');
    } finally { disabled.stop(); }

    const router = createEdenWakeRouter({ env: { CREATOR_PHONES: '18765550001' } });
    assert.equal(router.matchWakeTrigger('Hey Edenburg how are you?').matched, false);
    router.updateConfig({ tagPrefix: '[Assistant]' });
    assert(router.isEdenTaggedMessage('[Assistant] Hey Eden check status'), 'custom prefix prevents self-replies');
    const rename = fs.renameSync;
    try {
      fs.renameSync = (src, dst) => {
        if ([process.env.EDEN_WAKE_ROUTER_FILE, process.env.HERMES_CONTROLLER_FILE].includes(dst)) throw Object.assign(new Error('Fixture busy state'), { code: 'EBUSY' });
        return rename(src, dst);
      };
      assert.throws(() => router.updateConfig({ enabled: false }), /busy/);
      assert.equal(router.getConfig().enabled, true, 'failed persistence does not change active routing');
      assert.throws(() => ctl.setMode('off'), /busy/);
      assert.equal(ctl.getStatus().mode, 'auto', 'failed persistence does not change active scheduling');
    } finally { fs.renameSync = rename; }
    assert(await router.isOwnerSender({ from: '18765550001@c.us' }));
    assert(!await router.isOwnerSender({ from: '18765550002@c.us', getContact: async () => ({ number: '18765550002', name: 'Shakir Russell' }) }));
    assert(!await router.isOwnerSender({ from: '109053598531679@lid', getContact: async () => ({ number: '18765550002', name: 'Mr. Russell' }) }));
    assert(await router.isOwnerSender({ from: '123456789@lid', getContact: async () => ({ number: '18765550001' }) }));
    fs.writeFileSync(process.env.HERMES_PROPOSALS_FILE, '{damaged');
    assert.throws(() => hp.propose({ title: 'Must not reset the store', files: ['index.js'], plan: 'Test.' }), /damaged/);
    assert.equal(fs.readFileSync(process.env.HERMES_PROPOSALS_FILE, 'utf8'), '{damaged');
    console.log('PASS: verified owner identity, protected proposal paths, single execution, concurrent-store preservation, and unavailable defense stays unknown.');
  } finally {
    ctl.stop();
    fs.rmSync(lab, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
