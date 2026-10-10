const assert = require('assert');
const { GatewayEngine } = require('../modules/gateway/gatewayEngine');
const { ManagerEngine } = require('../modules/manager/managerEngine');

console.log('🧪 Starting Gateway & Manager Acceptance Tests...\n');

// 1. Gateway Tests
console.log('1️⃣ Testing Gateway Concurrency & Rate Limiting...');
const gateway = new GatewayEngine({ maxConcurrent: 2, maxPerMinute: 3, dailyCostCap: 1.0 });

// Rate limit test
assert.strictEqual(gateway.isAllowed('user_1').allowed, true);
assert.strictEqual(gateway.isAllowed('user_1').allowed, true);
assert.strictEqual(gateway.isAllowed('user_1').allowed, true);
assert.strictEqual(gateway.isAllowed('user_1').allowed, false, '4th message in 1 minute should be blocked');
console.log('   ✅ Rate limit blocking passed!');

// Circuit breaker test
console.log('2️⃣ Testing Gateway Circuit Breaker...');
assert.strictEqual(gateway.isProviderHealthy('test_provider'), true);
gateway.recordProviderFailure('test_provider');
gateway.recordProviderFailure('test_provider');
gateway.recordProviderFailure('test_provider'); // 3rd failure
assert.strictEqual(gateway.isProviderHealthy('test_provider'), false, 'Should be tripped after 3 failures');
console.log('   ✅ Circuit breaker tripping passed!');

// 2. Manager Classification Tests
console.log('3️⃣ Testing Manager Task Classifier...');
const manager = new ManagerEngine({ gateway });

const t1 = manager.classifyTask('How much is the trading mentorship fee and deriv link?');
assert.strictEqual(t1, 'sales_inquiry', `Expected sales_inquiry, got ${t1}`);

const t2 = manager.classifyTask('What is the current technical bias for NZDCAD 4h chart?');
assert.strictEqual(t2, 'quant_market_analysis', `Expected quant_market_analysis, got ${t2}`);

const t3 = manager.classifyTask('Can you help me install gods-eye-view in my WSL terminal?');
assert.strictEqual(t3, 'tech_tools_research', `Expected tech_tools_research, got ${t3}`);

const t4 = manager.classifyTask('', true); // Image media
assert.strictEqual(t4, 'receipt_verification', `Expected receipt_verification, got ${t4}`);
console.log('   ✅ Task classification passed!');

// 3. Fallback Chain Test
console.log('4️⃣ Testing Graceful Fallback on Offline Providers...');
manager.routeAndExecute('sales_inquiry', 'Hello')
  .then(res => {
    assert(res.text && res.text.length > 0);
    console.log(`   ✅ Fallback execution produced response (Provider: ${res.provider})!`);
    console.log('\n🎉 ALL GATEWAY & MANAGER ACCEPTANCE TESTS PASSED!');
  })
  .catch(err => {
    console.error('❌ Test failed:', err);
    process.exit(1);
  });
