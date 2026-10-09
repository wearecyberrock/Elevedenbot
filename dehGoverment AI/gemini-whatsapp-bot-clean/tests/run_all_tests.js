/**
 * ==============================================================================
 * ELEVEDEN UNIFIED MASTER TEST HARNESS
 * ==============================================================================
 * Runs all unit tests, adversarial security tests, learning lifecycle tests,
 * and high-concurrency load simulations.
 */

const { execSync } = require('child_process');
const path = require('path');

const TEST_SCRIPTS = [
  { name: 'Self-Testing & Continuous Learning Cycle', file: 'test_evolution_cycle.js' },
  { name: 'Adversarial Red-Team & Guardrails Suite', file: 'run_red_team.js' },
  { name: 'WhatsApp Session Resilience & Deduplication', file: 'test_session_manager.js' },
  { name: 'Multi-Tenant Client Registry', file: 'test_client_registry.js' },
  { name: 'API Gateway & Fallback Router', file: 'test_gateway_and_manager.js' },
  { name: 'Quantbot Risk & Stop-Loss Engine', file: 'test_quant_engine.js' },
  { name: 'Chappa Deployer & Tool Catalog', file: 'test_chappa_deploy_and_catalog.js' },
  { name: 'High-Concurrency Load Simulation', file: 'test_stage1_5_load_simulation.js' }
];

console.log('==============================================================================');
console.log('🚀 ELEVEDEN UNIFIED MASTER TEST HARNESS: RUNNING ALL TEST SUITES');
console.log('==============================================================================\n');

let totalPassed = 0;
let totalFailed = 0;
const results = [];

for (const t of TEST_SCRIPTS) {
  const filePath = path.join(__dirname, t.file);
  console.log(`▶ Running: ${t.name} (${t.file})...`);
  try {
    execSync(`node "${filePath}"`, { stdio: 'inherit' });
    totalPassed++;
    results.push({ name: t.name, status: '✅ PASS' });
  } catch (err) {
    totalFailed++;
    results.push({ name: t.name, status: '❌ FAIL' });
  }
  console.log('------------------------------------------------------------------------------\n');
}

console.log('==============================================================================');
console.log('📊 MASTER TEST SUMMARY');
console.log('==============================================================================');
results.forEach(r => console.log(`${r.status.padEnd(8)} | ${r.name}`));
console.log(`\nTOTAL: ${totalPassed}/${TEST_SCRIPTS.length} Passed (${Math.round((totalPassed / TEST_SCRIPTS.length) * 100)}%)`);

if (totalFailed > 0) {
  console.error(`\n❌ ${totalFailed} test suite(s) failed.`);
  process.exit(1);
} else {
  console.log('\n🎉 ALL MASTER TEST SUITES PASSED CLEANLY!\n');
  process.exit(0);
}
