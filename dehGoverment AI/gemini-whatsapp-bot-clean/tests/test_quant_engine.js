const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { QuantEngine } = require('../modules/quantgent/quantEngine');

console.log('🧪 Starting Quantbot Risk & Execution Engine Acceptance Tests...\n');

const tempJournal = path.join(__dirname, 'temp_trade_journal.json');
const engine = new QuantEngine({
  startingBalance: 20.00,
  journalFile: tempJournal
});

// 1. Mandatory Stop-Loss Enforcement
console.log('1️⃣ Testing Mandatory Stop-Loss Enforcement...');
const noStopLoss = engine.validateOrderRisk({ symbol: 'NZDCAD', type: 'BUY', entryPrice: 0.80212, stopLossPrice: 0, units: 10 });
assert.strictEqual(noStopLoss.allowed, false, 'Orders without stop-loss must be rejected');
console.log('   ✅ Orders without stop-loss are rejected!');

// 2. Max 2% Risk Enforcement
console.log('2️⃣ Testing 2% Max Risk Enforcement on $20 Micro Account...');
// Risk on $20 is $0.40. If entry is 0.80212 and SL is 0.79600 (diff 0.00612), 100 units = $0.612 risk (> $0.40 limit)
const excessiveRisk = engine.validateOrderRisk({
  symbol: 'NZDCAD',
  type: 'BUY',
  entryPrice: 0.80212,
  stopLossPrice: 0.79600,
  units: 100
});
assert.strictEqual(excessiveRisk.allowed, false, 'Should reject order that risks > 2% of account');
console.log('   ✅ 2% Risk cap enforcement passed!');

// 3. Valid Order Execution
console.log('3️⃣ Testing Valid Paper Order Execution (NZDCAD 4H SMC)...');
// 60 units * 0.00612 = $0.367 risk (under $0.40 limit)
engine.placePaperOrder({
  symbol: 'NZDCAD',
  side: 'BUY',
  entryPrice: 0.80212,
  stopLossPrice: 0.79600,
  takeProfitPrice: 0.80554,
  units: 60,
  strategyName: 'NZDCAD_4H_SMC'
}).then(pos => {
  assert.strictEqual(pos.symbol, 'NZDCAD');
  assert.strictEqual(pos.status, 'OPEN');
  assert.strictEqual(engine.openPositions.length, 1);
  console.log('   ✅ Paper order opened successfully!');

  // 4. Tick Evaluation & Take Profit Execution
  console.log('4️⃣ Testing Live Price Tick Evaluation (Hit TP @ 0.80554)...');
  const closed = engine.evaluatePriceTick('NZDCAD', 0.80560);
  assert.strictEqual(closed.length, 1);
  assert.strictEqual(closed[0].exitReason, 'TAKE_PROFIT_HIT');
  assert(closed[0].pnl > 0, 'PnL must be positive on Take Profit');
  assert(engine.balance > 20.00, 'Balance must increase after winning trade');
  console.log(`   ✅ Trade closed successfully with profit! New Balance: $${engine.balance.toFixed(2)}`);

  // 5. Emergency Killswitch Test
  console.log('5️⃣ Testing Emergency Kill Switch...');
  engine.setKillSwitch(true);
  const status = engine.getStatus();
  assert.strictEqual(status.killSwitch, true);
  assert.strictEqual(status.isHalted, true);
  console.log('   ✅ Emergency killswitch halts trading immediately!');

  // Cleanup
  try { fs.unlinkSync(tempJournal); fs.unlinkSync(tempJournal + '.state.json'); } catch (_) {}

  console.log('\n🎉 ALL QUANTBOT RISK & EXECUTION ENGINE TESTS PASSED!');
});
