'use strict';
const assert = require('assert');
const { executeTool, parseAction } = require('../modules/platform/hermesAgentLoop');
const composio = require('../modules/platform/composioBridge');

async function runTests() {
  console.log('🧪 Starting Hermes Agent Loop & Composio Bridge Tests...');

  // 1. Test parseAction
  const sampleBlock = 'Let me inspect the directory.\n```action\n{"tool": "execute_command", "args": {"command": "node -v"}}\n```';
  const parsed = parseAction(sampleBlock);
  assert(parsed, 'Action should be parsed');
  assert.strictEqual(parsed.tool, 'execute_command');
  assert.strictEqual(parsed.args.command, 'node -v');
  console.log('  ✓ parseAction correctly extracts action blocks');

  // 2. Test executeTool execute_command
  const cmdRes = await executeTool('execute_command', { command: 'node -v' });
  assert(cmdRes.ok, 'execute_command should succeed');
  assert(cmdRes.stdout.includes('v'), 'node -v should return version');
  console.log(`  ✓ execute_command succeeded with output: ${cmdRes.stdout.trim()}`);

  // 3. Test executeTool get_system_info
  const sysRes = await executeTool('get_system_info', {});
  assert(sysRes.ok, 'get_system_info should succeed');
  assert(sysRes.platform, 'platform should be present');
  console.log(`  ✓ get_system_info succeeded: platform=${sysRes.platform}, RAM=${sysRes.memory.usedMb}/${sysRes.memory.totalMb}MB`);

  // 4. Test executeTool write_file
  const writeRes = await executeTool('write_file', { path: 'tmp_hermes_test.txt', content: 'Hermes test successful' });
  assert(writeRes.ok, 'write_file should succeed');
  assert(writeRes.bytesWritten > 0, 'write_file should write bytes');
  console.log(`  ✓ write_file succeeded: wrote ${writeRes.bytesWritten} bytes to ${writeRes.path}`);
  // Clean up
  try { require('fs').unlinkSync(require('path').resolve(__dirname, '..', 'tmp_hermes_test.txt')); } catch {}

  // 5. Test Composio status
  const compStatus = await composio.getComposioStatus();
  assert(compStatus.ok, 'Composio status should succeed');
  assert(compStatus.configured === true, 'Composio should be configured with user key');
  assert(Array.isArray(compStatus.curatedApps), 'curatedApps should be an array');
  console.log(`  ✓ Composio bridge status checked: hasCli=${compStatus.hasCli}, configured=${compStatus.configured}, keyMasked=${compStatus.apiKeyMasked}, apps=${compStatus.curatedApps.length}`);

  console.log('✅ ALL HERMES AGENT & COMPOSIO TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
