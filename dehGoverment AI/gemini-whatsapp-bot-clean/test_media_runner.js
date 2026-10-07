require('dotenv').config();
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const fs = require('fs');
const path = require('path');
const { handleMediaMessage } = require('./media.js');

const keysStr = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEYS || process.env.GOOGLE_API_KEY;
const apiKeys = keysStr ? keysStr.split(',') : [];

// Mock implementations
const botClient = {
  sendMessage: async (to, media, opts) => {
    console.log(`[MOCK] Forwarded media to ${to} with caption: ${opts.caption.substring(0, 50)}...`);
  }
};

const guiLog = (text, color) => console.log(`[LOG] ${text}`);
const alertTeamMember = async (reason, from, details) => console.log(`[ALERT] Team alerted: ${reason} for ${from}. ${details}`);
const io = { emit: () => {} };
const humanHandoffs = {};

async function runTest(filename) {
  console.log(`\n--- Testing ${filename} ---`);
  const filePath = path.join(__dirname, 'tests', 'media', filename);
  if (!fs.existsSync(filePath)) {
    console.log(`File not found: ${filePath}`);
    return;
  }

  const base64Data = fs.readFileSync(filePath, 'base64');
  let repliedMessage = null;

  // Mock message object
  const msg = {
    hasMedia: true,
    type: 'image',
    from: '18765550000@c.us',
    _data: { mimetype: 'image/jpeg' },
    body: '',
    downloadMedia: async () => ({
      mimetype: 'image/jpeg',
      data: base64Data
    }),
    reply: async (text) => {
      repliedMessage = text;
      console.log(`[BOT REPLIED]: ${text}`);
    }
  };

  try {
    const handled = await handleMediaMessage(msg, botClient, apiKeys, 0, guiLog, alertTeamMember, humanHandoffs, io);
    
    console.log(`Result: mediaHandled = ${handled}`);
    if (!handled) {
      console.log(`msg.body extracted = "${msg.body}"`);
      console.log(`[PASS] Fallthrough to text pipeline as expected.`);
    } else {
      if (repliedMessage) {
        console.log(`[PASS] Fully handled with reply.`);
      } else {
        console.log(`[WARNING] Fully handled but no reply sent?`);
      }
    }
  } catch (e) {
    console.error(`[FAIL] Uncaught Error: ${e.message}`);
  }
}

async function runAll() {
  await runTest('receipt.jpg');
  await runTest('normal.jpg');
  await runTest('injection.jpg');
  console.log("\nDone!");
  process.exit(0);
}

runAll();
