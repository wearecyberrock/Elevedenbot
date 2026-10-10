// Unified Chappa Hub & Interactive Terminal Engine for ElevEden
const express = require('express');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const { ToolLoader } = require('./loader');
const { HistoryDB } = require('./db');
const { CommandRunner } = require('./runner');
const PtyManager = require('./pty_manager');
const llm = require('../../llm');
function binaryAvailability(binary) {
  if (process.platform === 'win32') return 'not_checked_in_wsl';
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    try { fs.accessSync(path.join(dir,binary),fs.constants.X_OK); return 'installed'; } catch {}
  }
  return 'missing';
}

function setupChappa(app, io) {
  const router = express.Router();
  const TOOLS_DIR = path.join(__dirname, 'tools');
  const DB_PATH = path.join(__dirname, '..', '..', 'data', 'chappa.db');

  // Initialize unified components
  const toolLoader = new ToolLoader(TOOLS_DIR);
  const historyDb = new HistoryDB(DB_PATH);
  const commandRunner = new CommandRunner(toolLoader, historyDb, io);
  const ptyManager = new PtyManager(io);

  const loadedTools = toolLoader.loadAll();
  console.log(`[Unified Chappa] Loaded ${loadedTools.length} security tools.`);

  // Serve Chappa unified static GUI
  router.use(express.static(path.join(__dirname, 'public')));

  // GET /chappa (or root of router) -> serve index.html
  router.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  // GET /api/tools
  app.get('/api/tools', (req, res) => {
    try {
      const baseTools = toolLoader.getAll().map(t=>({...t,binaryAvailability:binaryAvailability(t.binary)}));
      const chains = historyDb.getChains ? historyDb.getChains() : [];
      chains.forEach(chain => {
        baseTools.push({
          id: 'chain_' + chain.id,
          chainId: chain.id,
          name: chain.name,
          binary: 'chain',
          category: chain.category || 'Custom',
          description: chain.compiled_command,
          danger_level: 'medium',
          requires_sudo: false,
          isCustomChain: true,
          compiledCommand: chain.compiled_command,
          chainCommands: chain.commands,
          commands: [{
            id: 'execute_chain',
            label: 'Run Chain',
            description: chain.compiled_command,
            args_template: [],
            fields: []
          }]
        });
      });
      res.json({ tools: baseTools, count: baseTools.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // PTY execution
  app.post('/api/pty/run', express.json(), (req, res) => {
    const { command } = req.body || {};
    if (!command) return res.status(400).json({ error: 'Command required' });
    ptyManager.write(command + '\r');
    res.json({ success: true });
  });

  app.post('/api/pty/restart', express.json(), (req, res) => {
    const { cwd } = req.body || {};
    ptyManager.restart(cwd);
    res.json({ success: true });
  });

  // History and audit
  app.get('/api/history', (req, res) => {
    const limit = parseInt(req.query.limit, 10) || 40;
    res.json({ runs: historyDb.getRecentRuns(limit) });
  });

  app.get('/api/audit', (req, res) => {
    const filter = {
      tool_id: req.query.tool_id,
      user_account: req.query.user_account
    };
    res.json({ logs: historyDb.getAuditLogs(filter) });
  });

  // Directories & tree in workspace
  app.get('/api/directories', (req, res) => {
    try {
      let raw = '';
      try {
        raw = execSync(process.platform === 'win32' ? 'wsl --cd ~ -e find . -maxdepth 4 -type d' : "find . -maxdepth 3 -type d -not -path './node_modules*' -not -path './.git*'", { encoding: 'utf8', timeout: 5000 });
      } catch (err) {
        raw = '.';
      }
      const dirs = raw.split('\n')
        .map(d => d.trim().replace(/^\.\/?/, ''))
        .filter(d => d && !d.includes('/.') && !d.startsWith('.'));
      dirs.unshift('~');
      res.json({ directories: Array.from(new Set(dirs)) });
    } catch (e) {
      res.json({ directories: ['~'] });
    }
  });

  app.get('/api/tree', (req, res) => {
    try {
      let raw = '';
      try {
        raw = execSync(process.platform === 'win32' ? 'wsl --cd ~ -e find . -maxdepth 3' : "find . -maxdepth 2 -not -path './node_modules*' -not -path './.git*'", { encoding: 'utf8', timeout: 5000 });
      } catch (err) {
        raw = '.';
      }
      res.json({ files: raw.split('\n').filter(Boolean) });
    } catch (e) {
      res.json({ files: [] });
    }
  });

  // Run structured tool command
  app.post('/api/run', express.json(), (req, res) => {
    const body = req.body || {};
    const toolId = body.toolId || body.tool_id;
    const commandId = body.commandId || body.command_id;
    const fieldValues = body.fieldValues || body.field_values || {};
    const cwd = body.cwd || '~';

    if (!toolId || !commandId) {
      return res.status(400).json({ error: 'toolId and commandId are required' });
    }
    try {
      const result = commandRunner.startCommand({ toolId, commandId, fieldValues, cwd });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // AI Security Review & Assistant using Gemini
  app.post('/api/ai/review', express.json(), async (req, res) => {
    try {
      const { command, output } = req.body || {};
      const prompt = `You are Chappa, an elite cybersecurity defense engineer. Review this command and output:
Command: ${command || 'N/A'}
Output: ${output || 'N/A'}

Provide a direct, technical breakdown:
1. What this did
2. Key security findings or vulnerabilities identified
3. Immediate remediation or hardening actions`;

      const analysis = await llm.textCompletion(prompt, { prefer: 'gemini', temperature: 0.2, botId:'chappa' });
      res.json({ analysis });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // God's Eye View 3D Recon Server Controller
  let godEyeProcess = null;

  async function checkPort4173() {
    return new Promise((resolve) => {
      const net = require('net');
      const socket = new net.Socket();
      socket.setTimeout(800);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });
      socket.connect(4173, '127.0.0.1');
    });
  }

  app.get('/api/godeye/status', async (req, res) => {
    const isRunning = await checkPort4173();
    res.json({ running: isRunning, url: 'http://localhost:4173' });
  });

  app.post('/api/godeye/boot', async (req, res) => {
    const alreadyRunning = await checkPort4173();
    if (alreadyRunning) {
      return res.json({ success: true, running: true, url: 'http://localhost:4173' });
    }

    try {
      godEyeProcess = spawn('wsl', ['--cd', '/home/code/gods-eye-view', './node_modules/.bin/vite', '--host', '0.0.0.0', '--port', '4173'], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      godEyeProcess.stdout.on('data', (d) => console.log('[GodsEye]', d.toString('utf8').trim()));
      godEyeProcess.stderr.on('data', (d) => console.warn('[GodsEye Err]', d.toString('utf8').trim()));
      godEyeProcess.on('close', (code) => {
        console.log(`[GodsEye] Exited with code ${code}`);
        godEyeProcess = null;
      });

      // Poll until port 4173 is open
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (await checkPort4173()) break;
      }

      res.json({ success: true, running: true, url: 'http://localhost:4173' });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/godeye/stop', (req, res) => {
    if (godEyeProcess) {
      try { godEyeProcess.kill('SIGTERM'); } catch (e) {}
      godEyeProcess = null;
    }
    res.json({ success: true, running: false });
  });

  // Mount to app under /chappa
  app.use('/chappa', router);
  return { getAvailability:()=>toolLoader.getAll().map(t=>({id:t.id,binary:t.binary,state:binaryAvailability(t.binary)})) };
}

module.exports = { setupChappa };
