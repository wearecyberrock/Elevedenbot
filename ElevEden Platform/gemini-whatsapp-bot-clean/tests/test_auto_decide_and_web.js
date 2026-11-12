'use strict';
const assert = require('assert');
const { searchWeb, fetchWebPage } = require('../modules/platform/edenWebTools');
const { runAutoDecideAndFix } = require('../modules/platform/edenAutoDecide');
const { buildNetwork } = require('../../../components/angel/network');

(async () => {
  console.log('Testing buildNetwork web and auto-decide nodes...');
  const net = buildNetwork();
  const webNode = net.nodes.find(n => n.id === 'tool:web_search');
  const fetchNode = net.nodes.find(n => n.id === 'tool:web_fetch');
  const decideNode = net.nodes.find(n => n.id === 'service:auto_decide');

  assert(webNode, 'tool:web_search node must exist in network');
  assert(fetchNode, 'tool:web_fetch node must exist in network');
  assert(decideNode, 'service:auto_decide node must exist in network');
  console.log('  1. Network nodes registered: tool:web_search, tool:web_fetch, service:auto_decide ✓');

  console.log('Testing runAutoDecideAndFix...');
  const res = await runAutoDecideAndFix({ targetNodeId: 'all', dryRun: true });
  assert.strictEqual(res.ok, true, 'runAutoDecideAndFix must succeed');
  assert(res.verdict, 'verdict must be present');
  assert(Array.isArray(res.decisions), 'decisions must be an array');
  assert(res.summary, 'summary object must be present');
  console.log(`  2. Auto-Decide & Fix run: verdict=${res.verdict}, inspected=${res.inspectedCount} ✓`);

  console.log('Testing target single node...');
  const single = await runAutoDecideAndFix({ targetNodeId: 'brain:hermes', dryRun: true });
  assert.strictEqual(single.ok, true);
  assert.strictEqual(single.inspectedCount, 1);
  console.log('  3. Single node targeted Auto-Decide works ✓');

  console.log('Testing edenWebTools exports...');
  assert.strictEqual(typeof fetchWebPage, 'function');
  assert.strictEqual(typeof searchWeb, 'function');
  console.log('  4. edenWebTools exports verified ✓');

  console.log('PASS: All Auto-Decide and Web Tool tests passed cleanly.\n');
})();
