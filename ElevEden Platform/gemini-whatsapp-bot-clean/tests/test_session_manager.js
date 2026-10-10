/**
 * ==============================================================================
 * TEST SUITE: WhatsApp Session Manager Hardening (Stage 1A Acceptance Tests)
 * ==============================================================================
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { WhatsAppSessionManager } = require('../modules/whatsapp/sessionManager');

console.log('🧪 Starting WhatsApp Session Manager Acceptance Tests...\n');

const testDir = path.join(__dirname, 'temp_test_session');
const backupDir = path.join(__dirname, 'temp_test_backups');
if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

const manager = new WhatsAppSessionManager({
  sessionFolder: testDir,
  backupBaseDir: backupDir,
  clientId: 'test_client'
});

// Test 1: Classify Disconnect Reasons
console.log('1️⃣ Testing Disconnect Classification...');
const logoutCase = manager.classifyDisconnect('NAVIGATION_LOGOUT');
assert.strictEqual(logoutCase.action, 'STOP');
assert.strictEqual(logoutCase.status, 'needs_qr');

const banCase = manager.classifyDisconnect('ACCOUNT_BANNED');
assert.strictEqual(banCase.action, 'STOP');
assert.strictEqual(banCase.status, 'banned');

const replacedCase = manager.classifyDisconnect('STREAM_REPLACED');
assert.strictEqual(replacedCase.action, 'ALERT_AND_WAIT');

const netCase = manager.classifyDisconnect('EHOSTUNREACH_TIMEOUT');
assert.strictEqual(netCase.action, 'RECONNECT');
assert.strictEqual(netCase.status, 'reconnecting');
console.log('   ✅ Disconnect classification passed!\n');

// Test 2: Exponential Backoff & Jitter
console.log('2️⃣ Testing Exponential Backoff & Jitter calculation...');
const b1 = manager.getNextBackoffMs();
assert(b1 >= 2000 && b1 <= 3000, `Expected b1 between 2000 and 3000, got ${b1}`);

const b2 = manager.getNextBackoffMs();
assert(b2 >= 4000 && b2 <= 6000, `Expected b2 between 4000 and 6000, got ${b2}`);

// Test reset
manager.resetBackoff();
assert.strictEqual(manager.reconnectAttempts, 0);
assert.strictEqual(manager.status, 'connected');
console.log('   ✅ Backoff calculations & resets passed!\n');

// Test 3: Message Deduplication
console.log('3️⃣ Testing Inbound Message Deduplication...');
const msgId = 'true_18764094380@c.us_3EB0ABC123';
assert.strictEqual(manager.isDuplicateMessage(msgId), false, 'First occurrence should not be duplicate');
assert.strictEqual(manager.isDuplicateMessage(msgId), true, 'Second occurrence MUST be flagged as duplicate');
console.log('   ✅ Deduplication passed!\n');

// Test 4: Outbound Message Safety Queue & TTL
console.log('4️⃣ Testing Outbound Message Safety Queue...');
manager.queueOutboundMessage('18765551234@c.us', 'Hello from queue test');
assert.strictEqual(manager.messageQueue.length, 1);
assert.strictEqual(manager.messageQueue[0].chatId, '18765551234@c.us');
console.log('   ✅ Queueing safety passed!\n');

// Test 5: Session Backup Rotation
console.log('5️⃣ Testing Session Backup Rotation...');
fs.writeFileSync(path.join(testDir, 'dummy_auth.json'), '{"auth": true}');

// Create 7 mock backup directories to verify rotation down to 5
for (let i = 1; i <= 7; i++) {
  const bPath = path.join(backupDir, `test_client_${Date.now() + i * 10}`);
  fs.mkdirSync(bPath, { recursive: true });
}
manager.pruneOldBackups();
const remaining = fs.readdirSync(backupDir).filter(d => d.startsWith('test_client_'));
assert.strictEqual(remaining.length, 5, `Expected 5 remaining backups, found ${remaining.length}`);
console.log('   ✅ Backup pruning passed (pruned to 5 backups)!\n');

// Cleanup
try {
  fs.rmSync(testDir, { recursive: true, force: true });
  fs.rmSync(backupDir, { recursive: true, force: true });
} catch (_) {}

console.log('🎉 ALL WHATSAPP SESSION MANAGER ACCEPTANCE TESTS PASSED!');
