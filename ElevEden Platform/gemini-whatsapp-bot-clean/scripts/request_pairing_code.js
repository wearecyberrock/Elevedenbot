#!/usr/bin/env node
/**
 * WhatsApp 8-Digit Pairing Code CLI Tool
 * Enables linking WhatsApp accounts in headless cloud environments (Codespaces, Docker, Replit, VPS)
 * without requiring a camera or scanning QR codes.
 *
 * Usage:
 *   node scripts/request_pairing_code.js <phoneNumberWithCountryCode>
 *   npm run pair <phoneNumberWithCountryCode>
 * Example:
 *   node scripts/request_pairing_code.js 18768090451
 */

const http = require('http');

const rawPhone = process.argv[2] || process.env.PAIR_PHONE_NUMBER;

if (!rawPhone) {
  console.log('\n======================================================');
  console.log('❌ Missing phone number argument!');
  console.log('======================================================');
  console.log('Usage:');
  console.log('  node scripts/request_pairing_code.js <phoneNumber>');
  console.log('  npm run pair <phoneNumber>');
  console.log('\nExample:');
  console.log('  node scripts/request_pairing_code.js 18768090451\n');
  process.exit(1);
}

const phone = String(rawPhone).replace(/[^0-9]/g, '');
const port = process.env.PORT || 3000;
const postData = JSON.stringify({ phone });

console.log(`\n⏳ Requesting 8-digit WhatsApp pairing code for +${phone}...`);

const req = http.request(
  {
    hostname: '127.0.0.1',
    port: port,
    path: '/api/pair/code',
    method: 'POST',
    auth: process.env.ADMIN_PASSWORD_OVERRIDE === 'true' ? undefined : `${process.env.DASHBOARD_USER || process.env.ADMIN_USER || 'admin'}:${process.env.DASHBOARD_PASS || process.env.ADMIN_PASSWORD || 'admin'}`,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData)
    },
    timeout: 30000
  },
  (res) => {
    let raw = '';
    res.on('data', (chunk) => { raw += chunk; });
    res.on('end', () => {
      try {
        const data = JSON.parse(raw);
        if (data.success && data.code) {
          console.log('\n======================================================');
          console.log('🎉 WHATSAPP PAIRING CODE GENERATED SUCCESSFULLY!');
          console.log('======================================================');
          console.log(`\n       👉  [  ${data.code}  ]  👈\n`);
          console.log('======================================================');
          console.log('📱 HOW TO ENTER THIS ON YOUR PHONE:');
          console.log('1. Open WhatsApp on your mobile phone');
          console.log('2. Tap Settings (or 3-dots) -> Linked Devices');
          console.log('3. Tap "Link a Device"');
          console.log('4. Tap "Link with phone number instead" at bottom');
          console.log(`5. Enter the 8-character code: ${data.code}`);
          console.log('======================================================\n');
          process.exit(0);
        } else {
          console.error(`\n❌ Failed to generate pairing code: ${data.error || raw}`);
          process.exit(1);
        }
      } catch (e) {
        console.error(`\n❌ Unexpected response from server (${res.statusCode}): ${raw}`);
        process.exit(1);
      }
    });
  }
);

req.on('error', (err) => {
  console.error('\n❌ Could not connect to bot server on port ' + port);
  console.error(`   Error: ${err.message}`);
  console.error('   Make sure the bot is running first (npm start or node index.js) before requesting a code.');
  console.error('   Alternatively, open http://localhost:' + port + '/qr in your browser.\n');
  process.exit(1);
});

req.on('timeout', () => {
  req.destroy();
  console.error('\n❌ Request timed out. The bot browser may be busy starting up. Please try again in 10s.\n');
  process.exit(1);
});

req.write(postData);
req.end();
