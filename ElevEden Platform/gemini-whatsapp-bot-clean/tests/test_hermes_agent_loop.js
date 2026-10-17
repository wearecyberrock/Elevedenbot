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

  // 1b. Test user failure case: {"command":"git log -1","cwd":""} without tool field
  const userFailureCase = '```action\n{"command":"git log -1","cwd":""}\n```';
  const parsedUserCase = parseAction(userFailureCase);
  assert(parsedUserCase, 'Command-only action block must be parsed');
  assert.strictEqual(parsedUserCase.tool, 'execute_command');
  assert.strictEqual(parsedUserCase.args.command, 'git log -1');

  // 1c. Test Composio direct action inference
  const composioBlock = '```action\n{"actionName": "GITHUB_CREATE_ISSUE", "params": {"title": "Test"}}\n```';
  const parsedComposio = parseAction(composioBlock);
  assert(parsedComposio, 'Composio action block must be parsed');
  assert.strictEqual(parsedComposio.tool, 'composio_execute');
  assert.strictEqual(parsedComposio.args.actionName, 'GITHUB_CREATE_ISSUE');

  // 1d. Test bash block inference
  const bashBlock = '```bash\ngit status\n```';
  const parsedBash = parseAction(bashBlock);
  assert(parsedBash, 'Bash block must be parsed as execute_command');
  assert.strictEqual(parsedBash.tool, 'execute_command');
  assert.strictEqual(parsedBash.args.command, 'git status');
  console.log('  ✓ parseAction correctly extracts action blocks (including user failure case & composio)');

  // 2. Test executeTool execute_command
  const cmdRes = await executeTool('execute_command', { command: 'node -v' });
  assert(cmdRes.ok, 'execute_command should succeed');
  assert(cmdRes.stdout.includes('v'), 'node -v should return version');
  console.log(`  ✓ execute_command succeeded with output: ${cmdRes.stdout.trim()}`);

  // 2b. Test robustness: empty command args should never crash with slice error
  const emptyRes = await executeTool('execute_command', {});
  assert.strictEqual(emptyRes.ok, false, 'empty command should return ok: false');
  assert.strictEqual(typeof emptyRes.stdout, 'string', 'emptyRes.stdout must be a string');
  assert.strictEqual(typeof emptyRes.stderr, 'string', 'emptyRes.stderr must be a string');

  // 2c. Test robustness: direct string arg
  const strRes = await executeTool('execute_command', 'node -v');
  assert(strRes.ok, 'direct string command should succeed');

  // 2d. Test robustness: cmd alias arg
  const aliasRes = await executeTool('execute_command', { cmd: 'node -v' });
  assert(aliasRes.ok, 'cmd alias should succeed');
  console.log('  ✓ execute_command robust argument handling and undefined slice protection verified');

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

  // 6. Test composio_execute with empty args does not blindly call Gmail
  const emptyComp = await executeTool('composio_execute', {});
  assert.strictEqual(emptyComp.ok, false, 'empty composio action should return false');
  assert(emptyComp.error.includes('actionName is required'), 'should require actionName');
  console.log('  ✓ composio_execute empty action safeguard verified');

  // 8. Test memory tools
  const memRead = await executeTool('read_memory', {});
  assert(memRead.ok, 'read_memory should succeed');
  assert(memRead.content.includes('Operator Profile'), 'memory should contain Operator Profile');
  console.log('  ✓ read_memory tool verified');

  const memSave = await executeTool('save_memory', { fact: 'Autonomous test fact', category: 'Testing' });
  assert(memSave.ok, 'save_memory should succeed');
  console.log('  ✓ save_memory tool verified');

  // 9. Test git_status tool
  const gitRes = await executeTool('git_status', {});
  assert(gitRes.ok, 'git_status should succeed');
  console.log(`  ✓ git_status tool verified: output=${gitRes.stdout.trim().split('\n')[0]}`);

  console.log('✅ ALL HERMES AGENT, MEMORY & GIT TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
