// HES V2 Desktop PC sensor, HMAC popup verification, LAN local-first serverEnv, and setup.html HES Connection tests.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const hesSensor = require('../lib/hes_sensor');
const localServer = require('../lib/localserver');

test('hes_sensor excludes password managers and banking login screens', () => {
  assert.equal(hesSensor.isSensitiveWindow({ app: 'Bitwarden', title: 'Vault' }), true);
  assert.equal(hesSensor.isSensitiveWindow({ app: '1Password', title: 'Unlock' }), true);
  assert.equal(hesSensor.isSensitiveWindow({ app: 'chrome', title: 'NCB Bank Login - Enter PIN' }), true);
  assert.equal(hesSensor.isSensitiveWindow({ app: 'Code', title: 'Elevedenbot - Visual Studio Code' }), false);
});

test('hes_sensor extracts domains and matches reflex rules locally in <1s', () => {
  assert.equal(hesSensor.extractDomainFromTitle('Funny clip - YouTube Shorts - Google Chrome'), 'youtube.com/shorts');
  assert.equal(hesSensor.extractDomainFromTitle('Pull Requests · github.com'), 'github.com');

  const rules = [
    { id: 'r1', name: 'Clean Focus', kind: 'domain_watch', enabled: true, mode: 'hard', patterns: ['pornhub', 'xvideos'] },
    { id: 'r2', name: 'Bedtime', kind: 'bedtime', enabled: true, mode: 'soft', start_hhmm: '23:00', end_hhmm: '05:00' }
  ];
  const hit = hesSensor.matchRules({ app: 'chrome', title: 'xvideos video', domain: 'xvideos.com' }, rules, new Date(2026, 5, 1, 14, 0));
  assert.ok(hit);
  assert.equal(hit.rule.id, 'r1');

  const bedHit = hesSensor.matchRules({ app: 'Code', title: 'Coding late', domain: '' }, rules, new Date(2026, 5, 1, 23, 45));
  assert.ok(bedHit);
  assert.equal(bedHit.rule.id, 'r2');

  const noHit = hesSensor.matchRules({ app: 'Bitwarden', title: 'xvideos password' }, rules, new Date(2026, 5, 1, 14, 0));
  assert.equal(noHit, null, 'sensitive apps are never inspected by reflex rules');
});

test('hes_sensor HMAC-SHA256 popup verification accepts valid signatures and rejects tampering', () => {
  const secret = 'test-hmac-secret-12345';
  const popup = {
    id: 'pop-123',
    mode: 'hard',
    force_exit_app: true,
    lock_seconds: 30,
    expires_at: 1800000000,
    html: '<html><body>Lock in</body></html>',
    fallback_text: 'Lock in'
  };
  popup.hmac_sig = hesSensor.signPopup(popup, secret);
  assert.equal(hesSensor.verifyPopupSignature(popup, secret), true);

  const tampered = Object.assign({}, popup, { html: '<html><body>Evil</body></html>' });
  assert.equal(hesSensor.verifyPopupSignature(tampered, secret), false);
});

test('localserver.serverEnv wires ASSIMILIS_HES_DIR and toggles LAN bind host cleanly', () => {
  const envLocal = localServer.serverEnv({}, '/rt', '/data', 8765, 'linux', 0, 8793, '3.0.0', '/node', false);
  assert.equal(envLocal.HERMES_WEBUI_HOST, '127.0.0.1');
  assert.equal(envLocal.ASSIMILIS_HES_DIR, path.join('/data', 'accounts', 'hes'));

  const envLan = localServer.serverEnv({}, '/rt', '/data', 8765, 'linux', 0, 8793, '3.0.0', '/node', true);
  assert.equal(envLan.HERMES_WEBUI_HOST, '0.0.0.0');
});

test('setup.html includes dedicated HES Connection & PC Sensor section', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'setup.html'), 'utf8');
  assert.match(html, /id="hesForm"/);
  assert.match(html, /id="hesSensorEnabled"/);
  assert.match(html, /id="hesLanAccess"/);
  assert.match(html, /id="hes-test-popup"/);
});
