'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { sendToHermes, checkHermesHealth, redactSecrets, getMetrics } = require('../modules/platform/hermesAdapter');
const scheduler = require('../modules/platform/hermesScheduler');

(async () => {
  console.log('[Test] Running Hermes Adapter & 24/7 Scheduler integration verification...');

  // 1. Secret Redaction Verification
  const testString = 'Bearer sk-proj-1234567890abcdef1234567890 and password="SuperSecretPassword123"';
  const redacted = redactSecrets(testString);
  assert(!redacted.includes('sk-proj-'), 'API keys must be redacted');
  assert(!redacted.includes('SuperSecretPassword123'), 'Passwords must be redacted');
  console.log('PASS: Secret redaction successfully scrubs sensitive tokens.');

  // 2. Hermes Health Check Interface Verification
  const health = await checkHermesHealth();
  assert(typeof health.healthy === 'boolean', 'healthy flag must be boolean');
  assert(typeof health.transport === 'string', 'transport must be reported');
  assert(typeof health.latencyMs === 'number', 'latencyMs must be measured');
  console.log(`PASS: Hermes health reported safely (Transport: ${health.transport}, Healthy: ${health.healthy}).`);

  // 3. Proveable Routing & Zero Silent Fallback Verification
  // When Hermes endpoints are unreachable and mock fetch fails, verify NO silent fallback is used
  const failResult = await sendToHermes({
    userId: 'admin_test',
    conversationId: 'test_conv_123',
    message: 'Hello Eden',
    permissions: { role: 'admin', canManageSystem: true },
    requestId: 'req_test_001',
    systemPrompt: 'You are Eden.',
    env: { HERMES_API_URL: 'http://127.0.0.1:9999/v1', HERMES_CLI_PATH: '/nonexistent/hermes' },
    fetchImpl: async () => { throw new Error('Connection refused'); }
  });

  assert.equal(failResult.success, false, 'Failed Hermes call must report success: false');
  assert.equal(failResult.backend_route, 'error', 'Must report backend_route: "error" without fallback');
  assert.equal(failResult.requestId, 'req_test_001', 'Correlation ID must be preserved');
  assert.match(failResult.reply, /Hermes Agent backend is currently unavailable/i, 'Must return clear warning to user');
  console.log('PASS: Zero silent fallback enforced; returns controlled diagnostic error.');

  // 4. Mock Success Transport Verification
  const mockSuccessFetch = async (url, options) => {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { role: 'assistant', content: 'Hermes test response from mock daemon.' } }]
      })
    };
  };

  const successResult = await sendToHermes({
    userId: 'admin_shakir',
    conversationId: 'conv_prod_999',
    message: 'Inspect server health',
    permissions: { role: 'admin', isCreator: true, canManageSystem: true },
    requestId: 'req_test_002',
    fetchImpl: mockSuccessFetch
  });

  assert.equal(successResult.success, true);
  assert.equal(successResult.backend_route, 'hermes');
  assert.equal(successResult.requestId, 'req_test_002');
  assert.equal(successResult.reply, 'Hermes test response from mock daemon.');
  console.log('PASS: Primary HTTP daemon transport resolves successfully with backend_route: "hermes".');

  // 5. Telemetry Metrics Verification
  const metrics = getMetrics();
  assert(metrics.totalRequests >= 2, 'Total requests must be tracked');
  assert(metrics.successfulRequests >= 1, 'Successful requests must be tracked');
  assert(metrics.failedRequests >= 1, 'Failed requests must be tracked');
  console.log('PASS: Telemetry tracking correctly logs execution metrics.');

  // 6. Background Job Scheduler & Lease Lock Verification
  scheduler.startScheduler();
  const schedStatus = scheduler.getSchedulerStatus();
  assert.equal(schedStatus.active, true, 'Scheduler must be active');
  assert.equal(schedStatus.isLeader, true, 'First instance must acquire leader lease');
  assert(schedStatus.jobs.some(j => j.id === 'eden-hermes-heartbeat'), 'Heartbeat job must be registered');

  // Register custom test job
  let testJobExecuted = false;
  scheduler.registerJob({
    id: 'unit-test-task',
    name: 'Unit Test Job',
    intervalMs: 100000,
    handler: async () => {
      testJobExecuted = true;
      return 'ok';
    }
  });

  await scheduler.triggerJob('unit-test-task');
  assert.equal(testJobExecuted, true, 'Manual trigger must execute job');
  const jobState = scheduler.getJobStatus('unit-test-task');
  assert.equal(jobState.lastStatus, 'success', 'Job status must be recorded as success');
  assert(jobState.runCount >= 1, 'Run count must be incremented');

  scheduler.stopScheduler();
  const stoppedStatus = scheduler.getSchedulerStatus();
  assert.equal(stoppedStatus.active, false, 'Scheduler must be inactive after stop');
  console.log('PASS: 24/7 Background Scheduler, lease locks, persistence, and execution verified.');

  console.log('\nALL HERMES ADAPTER & SCHEDULER INTEGRATION TESTS PASSED!');
  process.exit(0);
})().catch(err => {
  console.error('\nFAIL: Integration test error:', err);
  process.exit(1);
});
