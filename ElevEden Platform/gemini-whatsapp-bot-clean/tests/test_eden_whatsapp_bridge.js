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

// 3. Test Token-Controlled Wake Word & Communication Reset Session
(async () => {
  const sentMessages = [];
  const mockClient = {
    info: { wid: { user: '18768090451', _serialized: '18768090451@c.us' } },
    sendMessage: async (target, content) => {
      sentMessages.push({ target, content });
      return { id: { _serialized: 'mock_msg_' + Date.now() + '_' + Math.random() } };
    }
  };

  const testBridge = new (require('../modules/platform/edenWhatsAppBridge').EdenWhatsAppBridge)({
    repoRoot: path.resolve(__dirname, '..'),
    guiLog: () => {}
  });
  testBridge.client = mockClient;

  const ownerChat = '18768090451@c.us';

  // A. Dormant state: regular message without "Hey Eden" should be strictly ignored
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'Hello anyone there?'
  });
  assert.strictEqual(sentMessages.length, 0, 'Dormant message without wake word must be ignored');
  console.log('  ✓ Dormant message without wake word is strictly ignored (0 tokens used)');

  // B. Wake with "Hey Eden": enters 10-message active session
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'Hey Eden'
  });
  assert.strictEqual(sentMessages.length, 1, 'Eden must acknowledge wake with 10-message session');
  assert.match(sentMessages[0].content, /Active listening engaged \(10 messages/);
  assert.strictEqual(testBridge.wakeSessions.get(ownerChat).remaining, 10);
  console.log('  ✓ "Hey Eden" activates 10-message token-controlled window');

  // C. Send 9 subsequent messages (1 through 9)
  for (let i = 1; i <= 9; i++) {
    await testBridge.handleOwnerMessage({
      from: ownerChat,
      to: ownerChat,
      fromMe: true,
      body: `Message ${i}`
    });
    assert.strictEqual(testBridge.wakeSessions.get(ownerChat).remaining, 10 - i);
  }
  console.log('  ✓ Messages 1-9 processed and remaining counter decremented');

  // D. Message 10: final message must trigger communication reset
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'Message 10 final'
  });
  const finalMsg = sentMessages[sentMessages.length - 1].content;
  assert.match(finalMsg, /Communication reset/i, 'Final message must announce communication reset');
  assert.strictEqual(testBridge.wakeSessions.has(ownerChat), false, 'Session must be deleted on final message');
  console.log('  ✓ 10th message triggers communication reset and resets session to dormant');

  // E. Message 11: should now be ignored because communication reset
  const preLen = sentMessages.length;
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'Message 11 after reset'
  });
  assert.strictEqual(sentMessages.length, preLen, 'Message after reset must be ignored');
  console.log('  ✓ Message after reset is ignored');

  // F. "Hey Eden talk": enters 20-message active session
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'Hey Eden talk'
  });
  assert.match(sentMessages[sentMessages.length - 1].content, /Talk session activated \(20 messages/);
  assert.strictEqual(testBridge.wakeSessions.get(ownerChat).remaining, 20);
  console.log('  ✓ "Hey Eden talk" activates 20-message token-controlled window');

  // G. Manual "communication reset" command
  await testBridge.handleOwnerMessage({
    from: ownerChat,
    to: ownerChat,
    fromMe: true,
    body: 'communication reset'
  });
  assert.strictEqual(testBridge.wakeSessions.has(ownerChat), false, 'Manual communication reset clears session');
  assert.match(sentMessages[sentMessages.length - 1].content, /Communication reset\. Entering dormant mode/);
  console.log('  ✓ Manual "communication reset" command immediately returns Eden to sleep');

  console.log('✅ ALL EDEN WHATSAPP BRIDGE TESTS PASSED!');
})();
