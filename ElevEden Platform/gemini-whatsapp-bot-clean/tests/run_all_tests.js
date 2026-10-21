/**
 * ==============================================================================
 * ELEVEDEN UNIFIED MASTER TEST HARNESS
 * ==============================================================================
 * Runs all unit tests, adversarial security tests, learning lifecycle tests,
 * and high-concurrency load simulations.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const testEnv = { ...process.env };
for (const name of ['OPENAI_API_KEY', 'BOT_OPENAI_API_KEY', 'BOT_OPENAI_API_KE', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) delete testEnv[name];

for (const name of Object.keys(testEnv)) if (/API_KEY|API_KE|API_TOKEN/.test(name)) delete testEnv[name];
if (process.platform === 'win32' && !testEnv.PUPPETEER_EXECUTABLE_PATH) {
  const defaultChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (fs.existsSync(defaultChrome)) testEnv.PUPPETEER_EXECUTABLE_PATH = defaultChrome;
}

const requestedTimeout = Number(process.env.ELEVEDEN_TEST_TIMEOUT_MS);
const suiteTimeoutMs = Number.isInteger(requestedTimeout) && requestedTimeout >= 1000 && requestedTimeout <= 900000
  ? requestedTimeout : 180000;

function runSuite(filePath) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [filePath], {
      stdio: 'inherit', env: testEnv, cwd: path.join(__dirname, '..'),
      // Give only this suite and its descendants an owned POSIX process group.
      detached: process.platform !== 'win32'
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform !== 'win32' && child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); return; } catch {}
      }
      // Windows bounds the suite itself; descendants still need their own
      // fixture cleanup. Never kill arbitrary browser or system processes.
      try { child.kill('SIGKILL'); } catch {}
    }, suiteTimeoutMs);
    child.once('error', (err) => {
      clearTimeout(timer);
      resolve({ passed: false, detail: `Could not start: ${err.message}` });
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({
        passed: !timedOut && code === 0,
        detail: timedOut ? `TIMEOUT after ${suiteTimeoutMs} ms`
          : signal ? `Terminated by ${signal}`
          : code === 0 ? '' : `Exit code ${code}`
      });
    });
  });
}

const TEST_SCRIPTS = [
  { name: 'Instant Bots, Human Voice & Customer Ledger', file: 'test_instant_bot_voice_and_ledger.js' },
  { name: 'Scores Database Persistence', file: 'test_database_persistence.js' },
  { name: 'Customer Journey and Staff Continuity', file: 'test_customer_journey.js' },
  { name: 'Burmonte Sales Playbook', file: 'test_burmonte_sales.js' },
  { name: "Hermes as Eden's Brain (API bridge, admin gate, fallback)", file: 'test_hermes_brain.js' },
  { name: 'Production readiness and gateway launch', file: 'test_production_readiness.js' },
  { name: 'Systemd setup failure and recovery', file: 'test_production_systemd.js' },
  { name: 'Hermes credential discovery and native fallback setup', file: 'test_hermes_fallback_setup.js' },
  { name: 'Hermes failure recovery, identity and proposal races', file: 'test_hermes_hardening.js' },
  { name: 'Hermes CLI literal transport and persona', file: 'test_hermes_cli_bridge.js' },
  { name: 'Eden per-chat WhatsApp controls and isolation', file: 'test_eden_chat_modes.js' },
  { name: 'Eden authenticated dashboard clearance', file: 'test_eden_dashboard_clearance.js' },
  { name: 'Eden permission-aware browser navigation', file: 'test_eden_navigation_clearance.js' },
  { name: 'Eden Brain chat and explicit execution boundary', file: 'test_eden_brain_ui.js' },
  { name: 'Chappa authorized terminal and internal completion', file: 'test_chappa_manager_boundaries.js' },
  { name: 'Live guard atomic writes, Git locks and incoming revisions', file: 'test_live_hardening_guard.js' },
  { name: 'VPS deployment preflight and guarded recovery', file: 'test_deploy_safety.js' },
  { name: 'Co-audit exact commit evidence and honest coverage', file: 'test_hermes_coaudit.js' },
  { name: 'Burmonte Configuration Versions (baseline, snapshots, restore)', file: 'test_config_snapshots.js' },
  { name: 'Gods Eye + Nose Fusion (skips unless the viewer is running)', file: 'test_gods_eye_fusion.js' },
  { name: 'Memory Through Production Platform', file: 'test_memory_production_path.js' },
  { name: 'Conversation Memory & Timestamp Recall', file: 'test_conversation_memory.js' },
  {name:"Collective Workflows, Review Gates & Media Delivery",file:"test_collective_workflows.js"},
  {name:"Local Catalog Lifecycle & Download Security",file:"test_catalog_lifecycle.js"},
  { name:'Bot RBAC & Entity Migration', file:'test_bot_rbac.js' },
  { name:'Platform Native Adapter Protocols',file:'test_platform_adapters.js' },
  { name:'Complete Application Cold Start',file:'test_platform_startup.js' },
  { name:'Modular Platform & Cost Controls',file:'test_platform.js' },
  { name: 'Persistent Bot Voice Profiles', file: 'test_voice_profiles.js' },
  { name: 'Eden Local Voice, Navigation Sound and Autoplay Recovery', file: 'test_eden_audio.js' },
  { name: 'WhatsApp Admin Numbers', file: 'test_admin_numbers.js' },
  { name: 'Business Access & Staff Handoff', file: 'test_access_and_staff_handoff.js' },
  { name: 'Existing Customer History & Profiles', file: 'test_existing_history_and_profiles.js' },
  { name: 'Concurrent Instances & Credit Rotation', file: 'test_instances_and_credit_rotation.js' },
  { name: 'Quantgent & Chappa Product Regression', file: 'test_quant_and_chappa_product.js' },
  { name: 'Jamaican Customer Service & Learning Regression', file: 'test_customer_service_and_learning.js' },
  { name: 'Self-Testing & Continuous Learning Cycle', file: 'test_evolution_cycle.js' },
  { name: 'Adversarial Red-Team & Guardrails Suite', file: 'run_red_team.js' },
  { name: 'WhatsApp Session Resilience & Deduplication', file: 'test_session_manager.js' },
  { name: 'Multi-Tenant Client Registry', file: 'test_client_registry.js' },
  { name: 'API Gateway & Fallback Router', file: 'test_gateway_and_manager.js' },
  { name: 'Quantbot Risk & Stop-Loss Engine', file: 'test_quant_engine.js' },
  { name: 'Chappa Local Windows and Cloud Host Compatibility', file:'test_chappa_runtime.js' },
  { name: 'Chappa Deployer & Tool Catalog', file: 'test_chappa_deploy_and_catalog.js' },
  { name: 'High-Concurrency Load Simulation', file: 'test_stage1_5_load_simulation.js' },
  { name: 'Official WhatsApp Business API', file: 'test_whatsapp_cloud_api.js' },
  { name: 'Quantgent Trader', file: 'test_quantgent_trader.js' },
  { name: 'Angel Agent Task Board', file: 'test_angel.js' },
  { name: 'Angel Network (live node map of Eden)', file: 'test_angel_network.js' },
  { name: 'Angel Runner and Eden Mount', file: 'test_angel_runner.js' },
  { name: 'Skills Library', file: 'test_skills.js' },
  { name: 'Eden Speed and Rich Output', file: 'test_eden_speed_and_output.js' },
  { name: 'Eden HUD Layout', file: 'test_eden_hud.js' },
  { name: 'Eden Apps (Betta File Explorer listing, install steps and download)', file: 'test_eden_apps.js' },
  { name: 'Gods Red Eye Fusion Engine', file: 'test_redeye.js' },
  { name: 'Gods Red Eye Production Integration', file: 'test_redeye_integration.js' },
  { name: 'Nose Result Contract', file: 'test_nose_contract.js' },
  { name: 'Nose Scan Jobs', file: 'test_nose_jobs.js' },
  { name: 'Nose Dashboard UI', file: 'test_nose_ui.js' },
  { name: 'Nose Phone Intelligence & Batch Targets', file: 'test_nose_phone.js' },
  { name: 'User Dataset Validation & Red Eye Geo Fusion', file: 'test_user_dataset.js' },
  { name: 'Chappa Command Reference', file: 'test_command_reference.js' },
  { name: 'Gods Eye Viewer Transport', file: 'test_gods_eye_transport.js' },
  { name: 'Chappa Conversation Experience', file: 'test_chappa_experience.js' },
  { name: 'Imported Quant Algorithms and Market Guards', file: 'test_quantgent_imports_and_context.js' },
  { name: 'Quantgent Quantitative Research & Execution Safety', file: 'test_quantgent_research.js' },
  { name: 'Quantgent Trading Workstation', file: 'test_quantgent_workstation.js' },
  { name: 'Chappa Super OSINT & Defense Engine', file: 'test_super_osint_and_defense.js' }
];

async function main() {
console.log('==============================================================================');
console.log('🚀 ELEVEDEN UNIFIED MASTER TEST HARNESS: RUNNING ALL TEST SUITES');
console.log(`Per-suite timeout: ${suiteTimeoutMs} ms`);
console.log('==============================================================================\n');

let totalPassed = 0;
let totalFailed = 0;
const results = [];

for (const t of TEST_SCRIPTS) {
  const filePath = path.join(__dirname, t.file);
  console.log(`▶ Running: ${t.name} (${t.file})...`);
  const result = await runSuite(filePath);
  if (result.passed) {
    totalPassed++;
    results.push({ name: t.name, status: '✅ PASS' });
  } else {
    totalFailed++;
    results.push({ name: t.name, status: '❌ FAIL', detail: result.detail });
    console.error(`❌ ${t.file}: ${result.detail}`);
  }
  console.log('------------------------------------------------------------------------------\n');
}

console.log('==============================================================================');
console.log('📊 MASTER TEST SUMMARY');
console.log('==============================================================================');
results.forEach(r => console.log(`${r.status.padEnd(8)} | ${r.name}${r.detail ? ' — ' + r.detail : ''}`));
console.log(`\nTOTAL: ${totalPassed}/${TEST_SCRIPTS.length} Passed (${Math.round((totalPassed / TEST_SCRIPTS.length) * 100)}%)`);

if (totalFailed > 0) {
  console.error(`\n❌ ${totalFailed} test suite(s) failed.`);
  process.exit(1);
} else {
  console.log('\n🎉 ALL MASTER TEST SUITES PASSED CLEANLY!\n');
  process.exit(0);
}
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
