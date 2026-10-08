const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { DeployAdapter } = require('../modules/chappa-bot/deployAdapter');

console.log('🧪 Starting Chappa Deployer & Tool Catalog Acceptance Tests...\n');

// 1. Privacy Sanitization Test
console.log('1️⃣ Testing Privacy Sanitization Engine...');
const deployer = new DeployAdapter();
const leakHtml = `
<html>
  <head>
    <meta name="author" content="Shakir">
  </head>
  <body>
    <h1>My Project</h1>
    <p>Created on C:\\Users\\shaki\\Desktop\\secret_project</p>
    <p>Contact me at 18764094380 or personal@gmail.com</p>
  </body>
</html>`;

const scan = deployer.sanitizeAndVerifyPrivacy(leakHtml, ['Shakir']);
assert.strictEqual(scan.findings.length > 0, true, 'Should detect privacy leaks');
assert(!scan.cleanHtml.includes('C:\\Users\\shaki'), 'Must strip Windows absolute user path');
assert(!scan.cleanHtml.includes('personal@gmail.com'), 'Must strip personal email');
assert(!scan.cleanHtml.includes('18764094380'), 'Must strip personal phone number');
assert(!scan.cleanHtml.includes('Shakir'), 'Must strip blocklist terms');
console.log('   ✅ Privacy sanitization engine passed!\n');

// 2. Publish Site Pipeline
console.log('2️⃣ Testing Publish Site Pipeline...');
deployer.publishSite({
  siteId: 'test_landing_page',
  title: 'Test Launch',
  htmlContent: leakHtml,
  blocklist: ['Shakir']
}).then(record => {
  assert.strictEqual(record.siteId, 'test_landing_page');
  assert.strictEqual(record.status, 'published');
  assert(fs.existsSync(path.join(__dirname, '..', 'public', 'sites', 'test_landing_page', 'index.html')));
  console.log('   ✅ One-click publish site pipeline passed!\n');

  // 3. Tool Catalog Verification
  console.log('3️⃣ Testing Tools Catalog (God\'s Eye View & Popular Tools)...');
  const catalogDir = path.join(__dirname, '..', 'config', 'tools_catalog');
  assert(fs.existsSync(path.join(catalogDir, 'gods_eye_view.yaml')), 'gods_eye_view.yaml must exist');
  assert(fs.existsSync(path.join(catalogDir, 'nmap.yaml')), 'nmap.yaml must exist');
  assert(fs.existsSync(path.join(catalogDir, 'sublist3r.yaml')), 'sublist3r.yaml must exist');

  const gevContent = fs.readFileSync(path.join(catalogDir, 'gods_eye_view.yaml'), 'utf8');
  assert(gevContent.includes('bilawalsidhu/gods-eye-view'), 'Must point to Bilawal Sidhu official repo');
  console.log('   ✅ Tool catalog specifications verified!\n');

  console.log('🎉 ALL CHAPPA DEPLOYER & TOOL CATALOG ACCEPTANCE TESTS PASSED!');
});
