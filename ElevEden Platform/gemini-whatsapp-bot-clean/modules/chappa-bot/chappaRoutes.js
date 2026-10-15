// Unified Chappa Hub & Interactive Terminal Engine for ElevEden
const express = require('express');
const path = require('path');
const fs = require('fs');
const { execFileSync, spawn } = require('child_process');
const runtime = require('./runtime');
const { ToolLoader } = require('./loader');
const { HistoryDB } = require('./db');
const { CommandRunner } = require('./runner');
const PtyManager = require('./pty_manager');
const llm = require('../../llm');

function setupChappa(app, io, options = {}) {
  const router = express.Router();
  const TOOLS_DIR = path.join(__dirname, 'tools');
  const DB_PATH = path.join(__dirname, '..', '..', 'data', 'chappa.db');

  // Initialize unified components
  const toolLoader = new ToolLoader(TOOLS_DIR);
  const historyDb = options.historyDb || new HistoryDB(DB_PATH);
  const commandRunner = new CommandRunner(toolLoader, historyDb, io);
  const ptyManager = options.ptyManager || new PtyManager(io);

  const loadedTools = toolLoader.loadAll();
  require('./operationsRoutes').registerOperations(app,{loader:toolLoader,db:historyDb,runner:commandRunner,root:options.operationsRoot});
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
      const baseTools = toolLoader.getAll().map(t=>({...t,binaryAvailability:runtime.toolState(t).state,availability:runtime.toolState(t)}));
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

  app.get('/api/chappa/runtime', (req,res)=>res.json({...runtime.info(),tools:toolLoader.getAll().map(t=>({id:t.id,binary:t.binary,...runtime.toolState(t)}))}));
  app.get('/api/ls', (req,res)=>{try{const dir=runtime.resolveWorkspace(req.query.path||'~');const entries=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>!e.name.startsWith('.')&&!['sessions','sessions_backup','data'].includes(e.name)).slice(0,1000).map(e=>({name:e.name,dir:e.isDirectory(),symlink:e.isSymbolicLink()}));res.json({path:dir,entries});}catch(e){res.status(400).json({error:e.message});}});
  app.get('/api/inspect',(req,res)=>{try{const file=runtime.resolveWorkspace(req.query.path);const stat=fs.statSync(file);if(!stat.isFile()||stat.size>256000)throw new Error('Choose a text file smaller than 256 KB.');const content=fs.readFileSync(file);const binary=content.includes(0);res.json({path:file,binary,text:binary?'':content.toString('utf8')});}catch(e){res.status(400).json({error:e.message});}});
  app.post('/api/open-external',express.json(),async(req,res)=>{
    if(process.platform!=='win32')return res.status(501).json({error:'This Linux server cannot open desktop apps on your laptop. Use Files here or your editor over SSH. Local Windows actions remain supported when Chappa runs on your laptop.'});
    try{
      const selected=String(req.body?.path||'~'),target=req.body?.target;
      const location=require('./desktop').location(selected,{...runtime.wsl(),workspace:runtime.root()});
      if(!['vscode','explorer'].includes(target))throw new Error('Choose VS Code or File Explorer.');
      const candidates=target==='explorer'?[path.join(process.env.WINDIR||String.raw`C:\Windows`,'explorer.exe')]:[process.env.CHAPPA_VSCODE_EXE,path.join(process.env.LOCALAPPDATA||'','Programs','Microsoft VS Code','Code.exe'),path.join(process.env.ProgramFiles||'','Microsoft VS Code','Code.exe')].filter(Boolean);
      const executable=candidates.find(file=>fs.existsSync(file));if(!executable)throw new Error('Desktop application not found. Set CHAPPA_VSCODE_EXE to the installed Code.exe path.');
      const child=spawn(executable,[location],{shell:false,detached:true,stdio:'ignore',windowsHide:false});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();res.json({success:true,path:location});
    }catch(e){res.status(400).json({error:e.message});}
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

  // Directory values match the execution host. The browser never guesses laptop folders.
  function directoryList(depth=3){
    if(process.platform==='win32'){
      const raw=execFileSync('wsl',['--distribution',runtime.wsl().distro,'--cd','~','-e','find','.','-maxdepth',String(depth),'-type','d','-not','-path','*/.*','-not','-path','*/node_modules*'],{encoding:'utf8',timeout:5000,windowsHide:true});
      return [{value:'~',label:'WSL home (~)'},...raw.split('\n').map(v=>v.trim().replace(/^\.\//,'')).filter(v=>v&&v!=='.').slice(0,300).map(v=>({value:runtime.wsl().home+'/'+v,label:v}))];
    }
    const entries=[{value:runtime.root(),label:'Workspace · '+runtime.root()}];
    function walk(dir,level){if(!level||entries.length>=300)return;for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(!e.isDirectory()||e.name.startsWith('.')||['data','node_modules','sessions','sessions_backup'].includes(e.name))continue;const file=path.join(dir,e.name);entries.push({value:file,label:path.relative(runtime.root(),file)});if(entries.length>=300)return;try{walk(file,level-1);}catch{}}}
    walk(runtime.root(),depth);return entries;
  }
  app.get('/api/directories',(req,res)=>{try{res.json({directories:directoryList()});}catch(e){res.json({directories:[{value:process.platform==='win32'?'~':runtime.root(),label:'Workspace'}],warning:e.message});}});
  app.get('/api/tree',(req,res)=>{try{const directories=directoryList(2);res.json({files:directories.map(d=>d.value),tree:directories.map(d=>({name:d.label,path:d.value,isDir:true,children:[]}))});}catch(e){res.status(400).json({error:e.message});}});
  app.get('/api/dir-files',(req,res)=>{try{
    if(process.platform==='win32'){const directory=require('./desktop').toWsl(req.query.dir||'~',runtime.wsl());const raw=execFileSync('wsl',['--distribution',runtime.wsl().distro,'--cd',directory,'-e','find','.','-maxdepth','1','-type','f','-not','-name','.*','-printf','%f\n'],{encoding:'utf8',timeout:5000,windowsHide:true});return res.json({files:raw.split('\n').filter(Boolean).slice(0,1000)});}
    const dir=runtime.resolveWorkspace(req.query.dir||'~');res.json({files:fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&!e.name.startsWith('.')).map(e=>e.name).slice(0,1000)});
  }catch(e){res.status(400).json({error:e.message,files:[]});}});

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
      const result = commandRunner.startCommand({ toolId, commandId, fieldValues, cwd, userAccount:req.actor?.username||'local-operator' });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // AI Security Review & Assistant using Gemini
  app.post('/api/ai/review', express.json(), async (req, res) => {
    try {
      const { command, output, stdout } = req.body || {};
      const prompt = `You are Chappa, an elite cybersecurity defense engineer. Review this command and output:
Command: ${command || 'N/A'}
Output: ${output || stdout || 'N/A'}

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

  function getGodEyeConfig(req) {
    let directory = process.env.CHAPPA_GODEYE_DIR;
    let url = process.env.CHAPPA_GODEYE_URL;

    if (!directory) {
      const candidates = [];
      if (process.platform === 'win32') {
        candidates.push('\\\\wsl$\\Ubuntu\\home\\code\\gods-eye-view');
        candidates.push('\\\\wsl.localhost\\Ubuntu\\home\\code\\gods-eye-view');
      }
      candidates.push('/home/code/gods-eye-view');
      if (process.env.HOME) candidates.push(path.join(process.env.HOME, 'gods-eye-view'));
      candidates.push(path.resolve(process.cwd(), 'gods-eye-view'));
      candidates.push(path.resolve(__dirname, '../../../gods-eye-view'));
      for (const cand of candidates) {
        try {
          if (fs.existsSync(cand)) {
            directory = cand;
            break;
          }
        } catch (e) {}
      }
    }

    if (!url) {
      if (req && req.headers && req.headers.host) {
        const hostOnly = req.headers.host.split(':')[0];
        url = `http://${hostOnly}:4173`;
      } else {
        url = 'http://localhost:4173';
      }
    }

    const isConfigured = !!directory || process.platform === 'win32' || fs.existsSync('/home/code/gods-eye-view');
    return { directory: directory || '/home/code/gods-eye-view', url, configured: isConfigured };
  }

  app.get('/api/godeye/status', async (req, res) => {
    const isRunning = await checkPort4173();
    const cfg = getGodEyeConfig(req);
    res.json({ running: isRunning, url: cfg.url, configured: cfg.configured, directory: cfg.directory });
  });

  app.post('/api/godeye/boot', async (req, res) => {
    const cfg = getGodEyeConfig(req);
    const alreadyRunning = await checkPort4173();
    if (alreadyRunning) {
      return res.json({ success: true, running: true, url: cfg.url });
    }

    try {
      if (process.platform === 'win32') {
        const distro = runtime.wsl()?.distro || 'Ubuntu';
        godEyeProcess = spawn('wsl', [
          '--distribution', distro,
          '--cd', '/home/code/gods-eye-view',
          '-e', './node_modules/.bin/vite',
          '--host', '127.0.0.1',
          '--port', '4173'
        ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } else {
        const directory = cfg.directory;
        const viteBin = path.join(directory, 'node_modules', '.bin', 'vite');
        const viteJs = path.join(directory, 'node_modules', 'vite', 'bin', 'vite.js');
        if (fs.existsSync(viteBin)) {
          godEyeProcess = spawn(viteBin, ['--host', '127.0.0.1', '--port', '4173'], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
        } else if (fs.existsSync(viteJs)) {
          godEyeProcess = spawn(process.execPath, [viteJs, '--host', '127.0.0.1', '--port', '4173'], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
        } else {
          godEyeProcess = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', '4173'], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
        }
      }

      godEyeProcess.on('error', e => {
        console.warn('[GodsEye] ' + e.message);
        godEyeProcess = null;
      });

      godEyeProcess.stdout?.on('data', (d) => console.log('[GodsEye]', d.toString('utf8').trim()));
      godEyeProcess.stderr?.on('data', (d) => console.warn('[GodsEye Err]', d.toString('utf8').trim()));
      godEyeProcess.on('close', (code) => {
        console.log(`[GodsEye] Exited with code ${code}`);
        godEyeProcess = null;
      });

      // Poll until port 4173 is open
      for (let i = 0; i < 25; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (await checkPort4173()) break;
      }

      const running = await checkPort4173();
      res.status(running ? 200 : 503).json({
        success: running,
        running,
        url: running ? cfg.url : null,
        error: running ? undefined : 'Viewer did not become ready in time.'
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/godeye/stop', (req, res) => {
    if (godEyeProcess) {
      try { godEyeProcess.kill('SIGTERM'); } catch (e) {}
      godEyeProcess = null;
    }
    if (process.platform === 'win32') {
      try {
        const { execFile } = require('child_process');
        execFile('wsl', ['--cd', '~', '-e', 'pkill', '-f', 'vite.*4173'], { windowsHide: true }, () => {});
      } catch (e) {}
    }
    res.json({ success: true, running: false });
  });

  // Super OSINT & Defense Endpoints
  app.post('/api/osint/scan', express.json(), (req, res) => {
    try {
      const target = String(req.body?.target || '').trim();
      const type = String(req.body?.type || 'auto').trim();
      if (!target) return res.status(400).json({ error: 'Target is required' });
      const scriptPath = path.join(__dirname, 'scripts', 'super_osint.py');
      const pyBin = process.platform === 'win32' ? 'py' : 'python3';
      const pyArgs = process.platform === 'win32' ? ['-3', scriptPath, target, '--type', type, '--json'] : [scriptPath, target, '--type', type, '--json'];
      const child = spawn(pyBin, pyArgs, { windowsHide: true });
      let stdout = '', stderr = '';
      child.stdout.on('data', d => stdout += d.toString('utf8'));
      child.stderr.on('data', d => stderr += d.toString('utf8'));
      child.on('close', code => {
        try {
          const parsed = JSON.parse(stdout);
          res.json({ success: true, data: parsed });
        } catch (e) {
          res.json({ success: code === 0, raw: stdout || stderr });
        }
      });
      child.on('error', err => res.status(500).json({ error: err.message }));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/defense/audit', (req, res) => {
    try {
      const scriptPath = path.join(__dirname, 'scripts', 'defense_guard.py');
      const pyBin = process.platform === 'win32' ? 'py' : 'python3';
      const pyArgs = process.platform === 'win32' ? ['-3', scriptPath, '--json'] : [scriptPath, '--json'];
      const child = spawn(pyBin, pyArgs, { windowsHide: true });
      let stdout = '', stderr = '';
      child.stdout.on('data', d => stdout += d.toString('utf8'));
      child.stderr.on('data', d => stderr += d.toString('utf8'));
      child.on('close', code => {
        try {
          const parsed = JSON.parse(stdout);
          res.json({ success: true, report: parsed });
        } catch (e) {
          res.json({ success: code === 0, raw: stdout || stderr });
        }
      });
      child.on('error', err => res.status(500).json({ error: err.message }));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Mount to app under /chappa
  app.use('/chappa', router);
  return { getAvailability:()=>toolLoader.getAll().map(t=>({id:t.id,binary:t.binary,...runtime.toolState(t)})),close:()=>{ptyManager.close?.();if(godEyeProcess)godEyeProcess.kill('SIGTERM');} };
}

module.exports = { setupChappa };
