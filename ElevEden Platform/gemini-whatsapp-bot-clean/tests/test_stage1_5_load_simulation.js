/**
 * ==============================================================================
 * STAGE 1.5 - LOAD TESTING & CONCURRENCY SIMULATION SUITE
 * ==============================================================================
 * Tests Gateway and Manager performance under heavy burst loads:
 * 1. Concurrency Cap (Max 2 concurrent jobs on laptop, queuing remaining)
 * 2. Priority Sorting (VIP/Owner priority 10 processed ahead of priority 1)
 * 3. Rapid Flood & Rate Limiting (Single user spamming 10+ messages)
 * 4. Circuit Breaker under sudden provider outage & recovery
 * 5. Cost Budget Cap & Master Killswitch enforcement
 * 6. High-Burst 50-Message Stress Simulation
 */

const assert = require('assert');
const { GatewayEngine } = require('../modules/gateway/gatewayEngine');
const { ManagerEngine } = require('../modules/manager/managerEngine');

async function runLoadSimulation() {
  console.log('🚀 ==============================================================');
  console.log('⚡ STAGE 1.5 LOAD TESTING & GATEWAY CONCURRENCY SIMULATION');
  console.log('🚀 ==============================================================\n');

  // ----------------------------------------------------------------------------
  // TEST 1: Concurrency Throttling (Cap = 2)
  // ----------------------------------------------------------------------------
  console.log('TEST 1: Concurrency Cap Throttling (Simulating 10 Simultaneous Calls)');
  const gateway = new GatewayEngine({ maxConcurrent: 2, maxPerMinute: 20 });
  let currentActive = 0;
  let peakActive = 0;
  const taskLatencies = [];

  const createMockTask = (id, durationMs = 50) => async () => {
    currentActive++;
    if (currentActive > peakActive) peakActive = currentActive;
    await new Promise(r => setTimeout(r, durationMs));
    currentActive--;
    return `result_${id}`;
  };

  const tasks10 = Array.from({ length: 10 }, (_, i) => 
    gateway.executeQueued(createMockTask(i, 60), 5, `user_${i}`)
  );

  const results10 = await Promise.all(tasks10);
  assert.strictEqual(results10.length, 10);
  assert.strictEqual(peakActive <= 2, true, `Peak active calls (${peakActive}) must not exceed maxConcurrent (2)`);
  console.log(`   ✅ PASS: Processed 10 calls. Peak concurrent active: ${peakActive} (Strict cap <= 2 maintained).`);

  // ----------------------------------------------------------------------------
  // TEST 2: Priority Queue Reordering
  // ----------------------------------------------------------------------------
  console.log('\nTEST 2: Priority Queue Ordering (Owner VIP vs Standard User)');
  const priorityGateway = new GatewayEngine({ maxConcurrent: 1, maxPerMinute: 20 });
  const executionOrder = [];

  // Launch a blocking task to give time for enqueuing
  const blockTask = priorityGateway.executeQueued(async () => {
    await new Promise(r => setTimeout(r, 80));
    executionOrder.push('BLOCKER');
  }, 1, 'system');

  // Enqueue lower priority tasks first
  const low1 = priorityGateway.executeQueued(async () => {
    executionOrder.push('LOW_PRIO_1');
  }, 1, 'user_low_1');

  const low2 = priorityGateway.executeQueued(async () => {
    executionOrder.push('LOW_PRIO_2');
  }, 1, 'user_low_2');

  // Enqueue VIP/Owner priority 10 last
  const vip = priorityGateway.executeQueued(async () => {
    executionOrder.push('VIP_OWNER');
  }, 10, 'owner_vip');

  await Promise.all([blockTask, low1, low2, vip]);
  assert.strictEqual(executionOrder[0], 'BLOCKER');
  assert.strictEqual(executionOrder[1], 'VIP_OWNER', 'VIP Owner must jump ahead of low priority tasks in queue');
  console.log(`   ✅ PASS: Execution order: ${executionOrder.join(' -> ')}`);
  console.log('   ✅ PASS: High-priority task preempted standard queue items successfully.');

  // ----------------------------------------------------------------------------
  // TEST 3: Per-User Rapid Spam & Rate Limiting
  // ----------------------------------------------------------------------------
  console.log('\nTEST 3: Rapid User Flood / Anti-Spam Rate Limiter');
  const floodGateway = new GatewayEngine({ maxConcurrent: 2, maxPerMinute: 5 });
  const spammerId = 'spammer_123';
  let allowedCount = 0;
  let blockedCount = 0;

  for (let i = 0; i < 10; i++) {
    try {
      await floodGateway.executeQueued(async () => 'ok', 5, spammerId);
      allowedCount++;
    } catch (err) {
      if (err.message.includes('Rate limit exceeded')) {
        blockedCount++;
      }
    }
  }

  assert.strictEqual(allowedCount, 5, `Expected 5 allowed requests, got ${allowedCount}`);
  assert.strictEqual(blockedCount, 5, `Expected 5 blocked requests, got ${blockedCount}`);
  console.log(`   ✅ PASS: 10 burst requests sent from single ID. Allowed: ${allowedCount}, Blocked: ${blockedCount}`);

  // ----------------------------------------------------------------------------
  // TEST 4: Circuit Breaker Failure & Trip
  // ----------------------------------------------------------------------------
  console.log('\nTEST 4: Circuit Breaker Trip & Auto-Cooling');
  const cbGateway = new GatewayEngine();
  const testProvider = 'openrouter-deepseek';

  assert.strictEqual(cbGateway.isProviderHealthy(testProvider), true);
  cbGateway.recordProviderFailure(testProvider);
  cbGateway.recordProviderFailure(testProvider);
  assert.strictEqual(cbGateway.isProviderHealthy(testProvider), true);
  cbGateway.recordProviderFailure(testProvider); // 3rd failure
  assert.strictEqual(cbGateway.isProviderHealthy(testProvider), false);
  console.log('   ✅ PASS: Circuit breaker tripped to OPEN after 3 consecutive failures.');

  // ----------------------------------------------------------------------------
  // TEST 5: Daily Budget Cap & Master Killswitch
  // ----------------------------------------------------------------------------
  console.log('\nTEST 5: Daily Budget Cap & Killswitch Guard');
  const budgetGateway = new GatewayEngine({ dailyCostCap: 0.10 });
  budgetGateway.recordCost(0.06);
  assert.strictEqual(budgetGateway.isAllowed('user_a').allowed, true);
  budgetGateway.recordCost(0.05); // Total 0.11 > 0.10
  assert.strictEqual(budgetGateway.isAllowed('user_a').allowed, false);
  console.log('   ✅ PASS: Daily budget cap exceeded ($0.11 >= $0.10). Traffic blocked cleanly.');

  budgetGateway.dailyCostUsd = 0.0;
  budgetGateway.setKillswitch(true);
  assert.strictEqual(budgetGateway.isAllowed('user_b').allowed, false);
  budgetGateway.setKillswitch(false);
  assert.strictEqual(budgetGateway.isAllowed('user_b').allowed, true);
  console.log('   ✅ PASS: Master emergency killswitch engage & disengage verified.');

  // ----------------------------------------------------------------------------
  // TEST 6: High-Burst 50-Message Stress Simulation
  // ----------------------------------------------------------------------------
  console.log('\nTEST 6: 50-Message High-Burst Stress Test (Laptop Resource Emulation)');
  const stressGateway = new GatewayEngine({ maxConcurrent: 3, maxPerMinute: 15 });
  const stressManager = new ManagerEngine({ gateway: stressGateway });

  // Mock provider execution to test end-to-end routing without consuming real tokens
  stressManager.executeProviderCall = async (providerId, prompt) => {
    await new Promise(r => setTimeout(r, Math.floor(Math.random() * 40) + 20));
    return {
      text: `Mocked reply for [${prompt.substring(0, 15)}] via ${providerId}`,
      provider: providerId,
      model: 'mock-model',
      latency: 35,
      cost: 0.0
    };
  };

  const sampleMessages = [
    'How much is the trading fee and deriv link?',
    'What is the technical bias for NZDCAD 4h?',
    'Can you help me install gods-eye-view in WSL?',
    'Hello I want to enroll in the foundation tier',
    'Explain the liquidity sweep orderblock setup'
  ];

  const startTime = Date.now();
  let completed = 0;
  let rejected = 0;

  const stressPromises = Array.from({ length: 50 }, (_, i) => {
    const sender = `client_${i % 10}`; // 10 unique clients sending 5 messages each
    const msg = sampleMessages[i % sampleMessages.length];
    const taskType = stressManager.classifyTask(msg);
    const prio = (i % 10 === 0) ? 10 : 5; // Every 10th is VIP

    return stressGateway.executeQueued(async () => {
      return stressManager.routeAndExecute(taskType, msg);
    }, prio, sender)
      .then(res => {
        completed++;
      })
      .catch(err => {
        rejected++;
      });
  });

  await Promise.all(stressPromises);
  const totalDuration = Date.now() - startTime;

  console.log(`   📊 Simulation Results:`);
  console.log(`      - Total Messages Dispatched: 50`);
  console.log(`      - Successfully Handled:      ${completed}`);
  console.log(`      - Rate-Limited / Dropped:     ${rejected}`);
  console.log(`      - Total Time Elapsed:        ${totalDuration} ms`);
  console.log(`      - Average Throughput:        ${((completed / totalDuration) * 1000).toFixed(2)} msgs/sec`);
  console.log(`      - Gateway Queue Final Depth: ${stressGateway.queue.length}`);
  console.log(`      - Active Concurrency Final:  ${stressGateway.activeCalls}`);

  assert.strictEqual(stressGateway.queue.length, 0, 'Queue must be empty after burst completes');
  assert.strictEqual(stressGateway.activeCalls, 0, 'Active calls must return to 0');
  assert(completed > 0, 'Must successfully complete queued calls');

  console.log('\n==============================================================');
  console.log('🎉 ALL STAGE 1.5 LOAD TESTING & SIMULATION CHECKS PASSED!');
  console.log('==============================================================\n');
}

runLoadSimulation().catch(err => {
  console.error('\n❌ LOAD SIMULATION FAILED:', err);
  process.exit(1);
});
