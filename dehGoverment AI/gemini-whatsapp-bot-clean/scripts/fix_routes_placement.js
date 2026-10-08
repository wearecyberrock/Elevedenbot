const fs = require('fs');
const path = require('path');

const indexJsPath = path.join(__dirname, '..', 'index.js');
let code = fs.readFileSync(indexJsPath, 'utf8');

// 1. Remove the chat routes from lines 271-315
const oldRouteBlock = `// Chat Response Shutdown & Killswitch API
app.get('/api/chats/shutdown-list', (req, res) => {
  res.json({
    ignored: ignoredChats,
    handoffs: humanHandoffs,
    globalPaused: !!globalAiPaused
  });
});

app.post('/api/chats/shutdown', express.json(), (req, res) => {
  let { contactId, reason } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  ignoredChats[target] = true;
  humanHandoffs[target] = { time: Date.now(), reason: reason || 'Manual Admin Shutdown' };
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`🛑 AI Responses SHUT DOWN for \${target} (\${reason || 'Dashboard'})\`, '#ef4444');
  res.json({ success: true, target, ignored: true });
});

app.post('/api/chats/resume', express.json(), (req, res) => {
  let { contactId } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  delete ignoredChats[target];
  delete humanHandoffs[target];
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`▶️ AI Responses RESUMED for \${target}\`, '#25D366');
  res.json({ success: true, target, resumed: true });
});

app.post('/api/chats/global-shutdown', express.json(), (req, res) => {
  const { enabled } = req.body || {};
  globalAiPaused = !!enabled;
  broadcastShutdownStatus();
  guiLog(\`🚨 GLOBAL AI RESPONSES \${globalAiPaused ? 'FROZEN / SHUT DOWN ⛔' : 'RESUMED / ACTIVE 🟢'}\`, globalAiPaused ? '#ef4444' : '#25D366');
  res.json({ success: true, globalPaused: globalAiPaused });
});

`;

if (code.includes(oldRouteBlock)) {
  code = code.replace(oldRouteBlock, '');
  console.log('✓ Removed old chat routes block from top');
}

// 2. Put globalAiPaused and broadcastShutdownStatus right with ignoredChats
const targetIgnoreBlock = `let ignoredChats = {};
const IGNORE_FILE = path.join(__dirname, 'ignored_chats.json');
if (fs.existsSync(IGNORE_FILE)) {
  try { ignoredChats = JSON.parse(fs.readFileSync(IGNORE_FILE, 'utf8')); } catch (e) {}
}

function saveIgnored() {
  fs.writeFileSync(IGNORE_FILE, JSON.stringify(ignoredChats, null, 2));
  if (io) io.emit('ignored_data', ignoredChats);
}`;

const newIgnoreAndRoutesBlock = `let globalAiPaused = false;
let ignoredChats = {};
const IGNORE_FILE = path.join(__dirname, 'ignored_chats.json');
if (fs.existsSync(IGNORE_FILE)) {
  try { ignoredChats = JSON.parse(fs.readFileSync(IGNORE_FILE, 'utf8')); } catch (e) {}
}

function broadcastShutdownStatus() {
  if (io) {
    io.emit('shutdown_status', {
      ignored: ignoredChats,
      handoffs: humanHandoffs,
      globalPaused: !!globalAiPaused
    });
  }
}

function saveIgnored() {
  fs.writeFileSync(IGNORE_FILE, JSON.stringify(ignoredChats, null, 2));
  if (io) io.emit('ignored_data', ignoredChats);
  broadcastShutdownStatus();
}

// Chat Response Shutdown & Killswitch API (placed after all variables are declared)
app.get('/api/chats/shutdown-list', (req, res) => {
  res.json({
    ignored: ignoredChats,
    handoffs: humanHandoffs,
    globalPaused: !!globalAiPaused
  });
});

app.post('/api/chats/shutdown', express.json(), (req, res) => {
  let { contactId, reason } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  ignoredChats[target] = true;
  humanHandoffs[target] = { time: Date.now(), reason: reason || 'Manual Admin Shutdown' };
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`🛑 AI Responses SHUT DOWN for \${target} (\${reason || 'Dashboard'})\`, '#ef4444');
  res.json({ success: true, target, ignored: true });
});

app.post('/api/chats/resume', express.json(), (req, res) => {
  let { contactId } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  delete ignoredChats[target];
  delete humanHandoffs[target];
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`▶️ AI Responses RESUMED for \${target}\`, '#25D366');
  res.json({ success: true, target, resumed: true });
});

app.post('/api/chats/global-shutdown', express.json(), (req, res) => {
  const { enabled } = req.body || {};
  globalAiPaused = !!enabled;
  broadcastShutdownStatus();
  guiLog(\`🚨 GLOBAL AI RESPONSES \${globalAiPaused ? 'FROZEN / SHUT DOWN ⛔' : 'RESUMED / ACTIVE 🟢'}\`, globalAiPaused ? '#ef4444' : '#25D366');
  res.json({ success: true, globalPaused: globalAiPaused });
});`;

if (code.includes(targetIgnoreBlock)) {
  code = code.replace(targetIgnoreBlock, newIgnoreAndRoutesBlock);
  console.log('✓ Successfully moved chat shutdown routes below variable declarations');
} else {
  console.log('Target ignore block not found directly, checking variations...');
}

fs.writeFileSync(indexJsPath, code, 'utf8');
console.log('Updated index.js');
