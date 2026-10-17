'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { runAgentLoop } = require('../modules/platform/hermesAgentLoop');

async function testAutonomy() {
  console.log('🤖 Sending autonomous task to Hermes Agent...');
  const prompt = 'Hermes, inspect the current git status, check system memory and CPU, and write a verification file named hermes_autonomy_verification.txt with a brief confirmation and current timestamp that you executed this autonomously on the ElevEden platform for Mr. Russell. Then give me your final report.';
  
  const result = await runAgentLoop({
    message: prompt,
    history: [],
    onStep: (step) => {
      console.log(`\n⚡ [Tool Step ${step.stepIndex}]: ${step.tool} (${step.durationMs}ms)`);
      console.log('   Args:', JSON.stringify(step.args));
      console.log('   Output status:', step.output && (step.output.ok !== undefined ? step.output.ok : 'done'));
      if (step.output && step.output.stdout) {
        console.log('   Stdout snippet:', step.output.stdout.slice(0, 150).replace(/\r?\n/g, ' '));
      }
    }
  });

  console.log('\n================== HERMES FINAL REPORT ==================');
  console.log(result.reply);
  console.log('========================================================');
  console.log('Total tools executed by Hermes:', result.toolSteps.length);
  
  const testFile = path.resolve(__dirname, '..', 'hermes_autonomy_verification.txt');
  if (fs.existsSync(testFile)) {
    console.log('\n📄 Verified hermes_autonomy_verification.txt exists on disk:');
    console.log('Content:\n' + fs.readFileSync(testFile, 'utf8'));
  } else {
    console.log('\n⚠️ hermes_autonomy_verification.txt was not found.');
  }
}

testAutonomy().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
