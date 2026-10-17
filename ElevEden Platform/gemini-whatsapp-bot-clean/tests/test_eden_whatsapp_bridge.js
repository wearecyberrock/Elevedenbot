'use strict';
const assert = require('assert');
const path = require('path');
const { getEdenWhatsAppBridge, formatPairingCode } = require('../modules/platform/edenWhatsAppBridge');

console.log('🧪 Starting Eden WhatsApp Bridge Tests...');

// 1. Test formatPairingCode
assert.strictEqual(formatPairingCode('12345678'), '1234-5678', 'Should format 8 digit code with hyphen');
assert.strictEqual(formatPairingCode('ABCD-EFGH'), 'ABCD-EFGH', 'Should normalize existing hyphen');
assert.strictEqual(formatPairingCode('abcd1234'), 'ABCD-1234', 'Should uppercase code');
assert.strictEqual(formatPairingCode(''), '', 'Empty code should return empty');
console.log('  ✓ formatPairingCode formats correctly');

// 2. Test Bridge singleton initialization
const bridge = getEdenWhatsAppBridge({
  repoRoot: path.resolve(__dirname, '..'),
  guiLog: () => {}
});

assert(bridge, 'Bridge instance should exist');
const status = bridge.getStatus();
assert.strictEqual(typeof status.ready, 'boolean', 'Ready should be boolean');
assert.strictEqual(typeof status.status, 'string', 'Status should be string');
assert.strictEqual(status.ready, false, 'Default should not be ready until connected');
console.log('  ✓ getStatus reports valid lifecycle status:', status.status);

console.log('✅ ALL EDEN WHATSAPP BRIDGE TESTS PASSED!');
