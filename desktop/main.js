// Assimilis Desktop (clean-room, own code; plans/archive/2026-11-14-assimilis-desktop-cleanroom.md).
// Three kinds of window:
//   * the character: a small transparent window that floats above everything (the icon: tentacles > eye > tentacles),
//   * the quick box: type or hold to talk, the answer shows under it,
//   * the World: the owner's Assimilis server in a window (sign-in, memory, reminders, canvases all live there).
// Only the local windows get the preload bridge. The World window is a normal web page with no Node and no bridge;
// this process talks to it through AssimilisWorld.ask / transcribeAudio / stopAsking.
const path = require('path');
const { safeStorage, systemPreferences, app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, shell, nativeImage, Notification, session, dialog, desktopCapturer, clipboard, protocol, net } = require('electron');
const { pathToFileURL } = require('url');
// The wake word's offline speech model is served to its window from this computer only.
protocol.registerSchemesAsPrivileged([{ scheme: 'assimilis-model', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
const core = require('./lib/core');
const updater = require('./lib/update');
const fs = require('fs');
const { spawn, exec, execFile } = require('child_process');
const os = require('os');
const crypto = require('crypto');
const link = require('./lib/link');
const cards = require('./lib/cards');
const voice = require('./lib/voice');
const helper = require('./lib/helper');
const brainLib = require('./lib/brain');
const toolsLib = require('./lib/tools');
const usageLib = require('./lib/usage');
const localServer = require('./lib/localserver');
const hesSensor = require('./lib/hes_sensor');
const duck = require('./lib/duck');
// Mute other sound while Assimilis listens (optional); unmute only what we muted.
let weMuted = false;
async function muteForListening(on) {
  if (!settings.muteWhileTalking) return;
  const run = (what) => { const a = duck.args(process.platform, what); return a ? runFile(a.file, a.args, a.env) : Promise.resolve(''); };
  try {
    if (on) { if (!duck.isMuted(await run('get'))) { await run('mute'); weMuted = true; } }
    else if (weMuted) { weMuted = false; await run('unmute'); }
  } catch (_) { weMuted = false; }
}
const usageFile = () => path.join(app.getPath('userData'), 'usage.jsonl');
function noteUsage(u) { const cfg = localCfg(); if (u) usageLib.record(usageFile(), { model: cfg.model || cfg.provider, provider: cfg.provider, in: u.in, out: u.out }); }
const hands = require('./lib/hands');
const uia = require('./lib/uia');
const ocr = require('./lib/ocr');
const { createTalk, CHORDS } = require('./lib/talk');
const voicetype = require('./lib/voicetype');      // voice typing, OpenWhispr's approach (MIT, lib/OPENWHISPR-LICENSE)
const dictateLib = require('./lib/dictate');       // what voice typing does before it types (Dictation, OpenWhispr · assimilated)

const SMOKE = process.argv.includes('--smoke-test');
const APP_DIR = path.join(__dirname, 'app');
const PARTITION = 'persist:assimilis';
let settingsFile = '';
let settings = core.cleanSettings(null);
let welcomeWin = null;
let buddyWin = null, quickWin = null, worldWin = null, setupWin = null, tray = null, overlayWin = null;
let followTimer = null, quitting = false, asking = false, quickBottom = 0, quickMovedByUs = 0;

const webPrefs = (extra) => Object.assign({
  contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false
}, extra || {});
const localPrefs = () => webPrefs({ preload: path.join(__dirname, 'preload.js') });

function save() { settings = core.saveSettings(settingsFile, settings); }
function iconPath() { return path.join(APP_DIR, 'brand', 'assimilis-app-icon-64.png'); }   // the owner's reference icon
function applyContentProtection() {
  if (process.platform === 'linux') return;
  const protect = !!settings.hideFromCapture;
  for (const w of [buddyWin, overlayWin, quickWin]) {
    if (w && !w.isDestroyed()) w.setContentProtection(protect);
  }
}

// ---------- The character ----------
function createBuddy() {
  const box = core.sizeOf(settings.size);
  const area = screen.getPrimaryDisplay().workArea;
  const start = settings.position || { x: area.x + area.width - box - 40, y: area.y + area.height - box - 40 };
  buddyWin = new BrowserWindow({
    width: box, height: box, x: start.x, y: start.y,
    transparent: true, frame: false, resizable: false, movable: true, hasShadow: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, backgroundColor: '#00000000',
    title: 'Assimilis', webPreferences: localPrefs()
  });
  buddyWin.setAlwaysOnTop(true, 'screen-saver');
  buddyWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  applyContentProtection();
  buddyWin.loadFile(path.join(APP_DIR, 'buddy.html'), { query: { size: String(box), look: settings.look || 'classic' } });
  buddyWin.webContents.on('did-finish-load', () => {
    buddySay('buddy:fullauto', fullAuto());
    buddySay('buddy:thinking', thinkingNow);
    if (moodNow) buddySay('buddy:mood', { name: moodNow, ms: 0 });
  });
  buddyWin.once('ready-to-show', () => { if (settings.visible) buddyWin.showInactive(); applyFollow(); buddySay('buddy:fullauto', fullAuto()); });
  buddyWin.on('closed', () => { buddyWin = null; stopFollow(); });
}

function applyFollow() {
  if (!buddyWin) return;
  buddyWin.setIgnoreMouseEvents(settings.follow, { forward: true });   // following: click-through; resting: clickable
  if (settings.follow && buddyWin.isVisible()) startFollow(); else stopFollow();
}
function startFollow() {
  if (followTimer) return;
  followTimer = setInterval(() => {
    if (!buddyWin || !buddyWin.isVisible()) { stopFollow(); return; }
    if (hopping) return;                                          // it is beside the spot it is working on
    const cursor = screen.getCursorScreenPoint();
    const area = screen.getDisplayNearestPoint(cursor).workArea;
    const [x, y] = buddyWin.getPosition();
    const next = core.followStep({ x, y }, cursor, core.sizeOf(settings.size), area);
    if (next.x !== x || next.y !== y) buddyWin.setPosition(next.x, next.y, false);
  }, 33);
}
function stopFollow() { if (followTimer) { clearInterval(followTimer); followTimer = null; } }
// The eye watches the cursor (a few times a second, only when it moved).
let lookTimer = null, lastLook = '';
function startLooking() {
  if (lookTimer || SMOKE) return;
  lookTimer = setInterval(() => {
    if (!buddyWin || buddyWin.isDestroyed() || !buddyWin.isVisible()) return;
    const c = screen.getCursorScreenPoint(), b = buddyWin.getBounds();
    const v = { dx: Math.round(c.x - (b.x + b.width / 2)), dy: Math.round(c.y - (b.y + b.height / 2)) };
    const key = Math.round(v.dx / 4) + ',' + Math.round(v.dy / 4);
    if (key !== lastLook) { lastLook = key; buddySay('buddy:look', v); }
  }, 70);
}
// Each look has its own voice (like characters with their own voices); the voice can still be changed in Settings.
const LOOK_VOICE = { classic: 'jarvis-uk', orb: 'sonia', pixel: 'jarvis-us' };
function setLook(name) {
  settings.look = ['classic', 'orb', 'pixel'].includes(name) ? name : 'classic';
  if (LOOK_VOICE[settings.look] && settings.voicePersona !== LOOK_VOICE[settings.look]) { settings.voicePersona = LOOK_VOICE[settings.look]; fillerCache = []; }
  save();
  buddySay('buddy:style', settings.look); refreshTray();
  mood('happy', 1500);
  speakOut(settings.look === 'orb' ? 'Hello, this is my orb voice.' : settings.look === 'pixel' ? 'Pixel mode, ready when you are.' : 'Assimilis here. All systems ready.').catch(() => {});
}

function setBuddyVisible(on) {
  settings.visible = !!on; save();
  if (!buddyWin) return;
  if (on) { buddyWin.showInactive(); applyFollow(); } else { buddyWin.hide(); stopFollow(); }
  buddyWin.webContents.send('buddy:visible', !!on);
  refreshTray();
}
function setSize(name) {
  settings.size = core.SIZES[name] ? name : 'medium'; save();
  const box = core.sizeOf(settings.size);
  if (buddyWin) { buddyWin.setSize(box, box); buddyWin.webContents.send('buddy:size', box); }
  refreshTray();
}
function setFollow(on) {
  settings.follow = !!on;
  if (!on && buddyWin) { const [x, y] = buddyWin.getPosition(); settings.position = { x, y }; }
  save(); applyFollow(); refreshTray();
}
function buddySay(channel, value) { if (buddyWin && !buddyWin.isDestroyed()) buddyWin.webContents.send(channel, value); }
// The character's mood: happy, surprised, concerned, determined, listening, speaking, sleepy (ms = how long).
let moodNow = '', thinkingNow = false;
// Hide when idle (optional): Assimilis fades after a minute with nothing to do and comes back when it is needed.
let lastJarvisAt = Date.now();
function jarvisActive() {
  lastJarvisAt = Date.now();
  if (settings.visible && buddyWin && !buddyWin.isDestroyed() && !buddyWin.isVisible()) { buddyWin.showInactive(); applyFollow(); }
}
function setThinking(on) {
  thinkingNow = !!on;
  if (thinkingNow) jarvisActive();
  buddySay('buddy:thinking', thinkingNow);
}
function mood(name, ms) { if (name) jarvisActive(); moodNow = name || ''; buddySay('buddy:mood', name ? { name, ms: ms || 0 } : null); }
// While it works, the character hops beside each spot it clicks, then goes home.
let hopHome = null, hopping = false;
async function hopTo(x, y) {
  if (!buddyWin || !buddyWin.isVisible()) return;
  if (!hopHome) { const [hx, hy] = buddyWin.getPosition(); hopHome = { x: hx, y: hy }; }
  hopping = true;
  const box = core.sizeOf(settings.size);
  const area = screen.getDisplayNearestPoint({ x, y }).workArea;
  const t = core.clampToArea({ x: x + 18, y: y + 18 }, box, area);
  const [sx, sy] = buddyWin.getPosition();
  for (let i = 1; i <= 8; i++) {                                  // a quick arc, not a teleport
    const k = i / 8, lift = Math.sin(Math.PI * k) * 40;
    buddyWin.setPosition(Math.round(sx + (t.x - sx) * k), Math.round(sy + (t.y - sy) * k - lift), false);
    await sleep(22);
  }
}
function hopBack() {
  if (hopHome && buddyWin) { if (!settings.follow) buddyWin.setPosition(hopHome.x, hopHome.y, false); }
  hopHome = null; hopping = false;
}

// ---------- The World window ----------
// ---------- Assimilis on this computer: the full World and agent, bundled (no VPS needed) ----------
let hereOrigin = '', herePort = 0, hereProc = null, hereState = 'off', hereRestarts = 0, hereStarting = null;
let ohfProc = null;      // Open Higgsfield's own app, started beside the World's server when the runtime carries it
const hereDir = () => localServer.runtimeDir(process.resourcesPath, app.isPackaged, process.env);
const hereAvailable = () => localServer.available(hereDir(), process.platform);
// Assimilis V3: local-first by default whenever the bundled runtime is present. Only use a remote VPS as the brain
// when explicitly chosen ('server'); a legacy V1 settings.origin alone never overrides local mode.
const brainIsHere = () => (settings.brain === 'here' || !settings.brain) && hereAvailable();
// The World the desktop works with: the one on this computer, or your VPS.
const worldOrigin = () => (brainIsHere() ? hereOrigin : settings.origin);
function freePort() {
  return new Promise((resolve) => { const srv = require('net').createServer(); srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); }); srv.on('error', () => resolve(18790)); });
}
async function startHere() {
  if (hereStarting) return hereStarting;
  if (hereOrigin || !hereAvailable()) return hereOrigin;
  hereStarting = (async () => {
    hereState = 'starting';
    herePort = await freePort();
    const dir = hereDir();
    const dataDir = path.join(app.getPath('userData'), 'assimilis');
    fs.mkdirSync(path.join(dataDir, 'home', 'webui'), { recursive: true });
    const log = fs.openSync(path.join(dataDir, 'server.log'), 'a');
    const ohfPort = localServer.higgsfieldAvailable(dir) ? await freePort() : 0;
    // Assimilis V2: the one login (accounts service), HES and Wha Gwan, on this computer. First run: the owner password.
    const accountsPort = localServer.accountsAvailable(dir) ? await freePort() : 0;
    if (accountsPort) {
      await ensureOwner(dir, dataDir);
      if (localServer.ownerReady(dataDir)) {
        stopAccounts();
        const withLink = localServer.linkAvailable(dir, process.platform, process.env);
        const aEnv = localServer.accountsEnv(process.env, dataDir, accountsPort, herePort);
        if (withLink) {
          const uid = String(typeof process.getuid === 'function' ? process.getuid() : 0);
          Object.assign(aEnv, { ASSIMILIS_WAHGWAN_LINK: '1', ASSIMILIS_WAHGWAN_LINK_UID: uid, ASSIMILIS_OWNER_UID: uid });
          for (const d of [localServer.linkRun(dataDir), path.join(dataDir, 'wahgwan-link')]) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); try { fs.chmodSync(d, 0o700); } catch (_) {} }
        }
        accountsProc = spawn(localServer.pythonPath(dir, process.platform), ['deployment_app.py'], {
          cwd: path.join(dir, 'controlplane'), env: aEnv, stdio: ['ignore', log, log], windowsHide: true
        });
        const mineA = accountsProc;
        accountsProc.on('exit', () => { if (accountsProc === mineA) accountsProc = null; });
        // Wha Gwan's linked phones: the link process, on this app's own Node.
        if (withLink) {
          stopLink();
          linkProc = spawn(process.execPath, ['link.cjs'], {
            cwd: localServer.linkDir(dir), env: localServer.linkEnv(process.env, dir, dataDir, process.platform),
            stdio: ['ignore', log, log], windowsHide: true
          });
          const mineL = linkProc;
          linkProc.on('exit', () => { if (linkProc === mineL) linkProc = null; });
        }
      }
    }
    prepareHermes(dir, dataDir);
    hereProc = spawn(localServer.pythonPath(dir, process.platform), ['server.py'], {
      cwd: path.join(dir, 'server'), env: localServer.serverEnv(process.env, dir, dataDir, herePort, process.platform, ohfPort, accountsPort, app.getVersion(), process.execPath, !!settings.hesLanAccess),
      stdio: ['ignore', log, log], windowsHide: true
    });
    if (ohfPort) {   // its real screen, on this computer: this app's own Node runs its server (no Node install needed)
      stopHiggsfield();
      ohfProc = spawn(process.execPath, ['server.js'], {
        cwd: localServer.higgsfieldDir(dir), env: localServer.higgsfieldEnv(process.env, ohfPort, herePort),
        stdio: ['ignore', log, log], windowsHide: true
      });
      const mine = ohfProc;
      ohfProc.on('exit', () => { if (ohfProc === mine) ohfProc = null; });
    }
    hereProc.on('exit', (code) => {
      stopHiggsfield();
      hereProc = null; const was = hereOrigin; hereOrigin = '';
      if (quitting) return;
      hereState = 'stopped'; logAction({ localServer: 'stopped', code });
      if (was && hereRestarts++ < 3) setTimeout(() => startHere().then(() => { if (worldWin && brainIsHere()) { worldWin.destroy(); worldWin = null; createWorld(); } }), 2000);
    });
    const origin = 'http://127.0.0.1:' + herePort;
    for (let i = 0; i < 120 && hereProc; i++) {           // up to a minute for the first start
      try { const r = await net.fetch(origin + '/api/health/agent'); if (r.ok) { hereOrigin = origin; hereState = 'running'; break; } } catch (_) {}
      await sleep(500);
    }
    if (!hereOrigin) { hereState = 'failed'; logAction({ localServer: 'did not start' }); }
    else logAction({ localServer: 'running', port: herePort });
    return hereOrigin;
  })().finally(() => { hereStarting = null; });
  return hereStarting;
}
function stopHiggsfield() { if (ohfProc) { try { ohfProc.kill(); } catch (_) {} ohfProc = null; } }
let accountsProc = null, linkProc = null;
function stopLink() { if (linkProc) { try { linkProc.kill(); } catch (_) {} linkProc = null; } }
// Assimilis V2: Hermes's bundled skills (shown on the Core) and the hologram panels tool (hud_display), installed into
// this computer's Hermes home before the engine starts. Same steps as start.sh.
function prepareHermes(dir, dataDir) {
  const home = path.join(dataDir, 'home');
  const env = Object.assign({}, process.env, { HERMES_HOME: home, PYTHONDONTWRITEBYTECODE: '1' });
  for (const k of ['PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV']) delete env[k];
  const py = localServer.pythonPath(dir, process.platform);
  const run = (args) => { try { require('child_process').spawnSync(py, args, { cwd: path.join(dir, 'hermes'), env, timeout: 60000, windowsHide: true }); } catch (_) {} };
  try {
    const pluginsRoot = path.join(dir, 'server', 'hermes-plugins');
    if (fs.existsSync(pluginsRoot)) {
      fs.mkdirSync(path.join(home, 'plugins'), { recursive: true });
      for (const ent of fs.readdirSync(pluginsRoot, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const src = path.join(pluginsRoot, ent.name);
        const dst = path.join(home, 'plugins', ent.name);
        fs.rmSync(dst, { recursive: true, force: true });
        fs.cpSync(src, dst, { recursive: true });
      }
    }
  } catch (_) {}
  run(['-c', 'from tools.skills_sync import sync_skills; sync_skills(quiet=True)']);
  for (const plug of ['hud_display', 'assimilis_canvas', 'assimilis_evolution', 'hes_system', 'agent_delegation', 'texting-style', 'email-drafts', 'remote-cua', 'slack-check', 'slack-connect']) {
    run(['-m', 'hermes_cli.main', 'plugins', 'enable', plug]);
  }
}
function stopAccounts() { if (accountsProc) { try { accountsProc.kill(); } catch (_) {} accountsProc = null; } }
// First run on this computer: ask for the Assimilis owner password in a small window and make the owner account
// (controlplane/accounts_cli.py init-creator --password-stdin; the password never goes on a command line).
function ensureOwner(dir, dataDir) {
  if (localServer.ownerReady(dataDir)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const win = new BrowserWindow({ width: 460, height: 420, resizable: false, title: 'Assimilis: set your password',
      backgroundColor: '#121820', icon: iconPath(), autoHideMenuBar: true, webPreferences: localPrefs() });
    let done = false;
    const finish = (ok) => { if (done) return; done = true; ipcMain.removeHandler('assimilis:owner-password'); try { win.close(); } catch (_) {} resolve(ok); };
    ipcMain.handle('assimilis:owner-password', (e, pw) => new Promise((ok) => {
      if (e.sender !== win.webContents) return ok({ ok: false, error: 'Not this window' });
      const p = spawn(localServer.pythonPath(dir, process.platform),
        ['accounts_cli.py', '--state', localServer.accountsState(dataDir), 'init-creator', '--password-stdin'],
        { cwd: path.join(dir, 'controlplane'), windowsHide: true, env: localServer.accountsEnv(process.env, dataDir, 0, herePort) });
      // Say what actually failed: a password the rules refuse is the owner's to fix, a setup failure is not.
      let errText = '';
      p.stderr.on('data', (d) => { errText = (errText + d).slice(-4000); });
      p.on('error', (err) => { logAction({ ownerPassword: 'could not start', error: String(err && err.message || err) }); ok({ ok: false, error: ownerSetupError('') }); });
      p.stdin.end(String(pw || '') + '\n');
      p.on('exit', (code) => {
        if (code === 0) { ok({ ok: true }); setTimeout(() => finish(true), 600); return; }
        logAction({ ownerPassword: 'failed', code, detail: errText.trim().split('\n').slice(-3).join(' | ') });
        const len = [...String(pw || '')].length;
        ok({ ok: false, error: (len < 12 || len > 128) ? 'Use 12 to 128 characters.' : ownerSetupError(errText) });
      });
    }));
    win.on('closed', () => finish(localServer.ownerReady(dataDir)));
    win.loadFile(path.join(APP_DIR, 'owner.html'));
  });
}
function ownerSetupError(errText) {
  const m = /(\w+(?:Error|Exception)): ([^\n]{1,160})\s*$/.exec(String(errText || '').trim());
  const why = m ? ' (' + m[1] + ': ' + m[2] + ')' : '';
  return 'Your password is fine, but Assimilis could not save it on this computer' + why +
    '. Please update Assimilis and try again; the details are in the Assimilis log.';
}
function stopHere() { stopLink(); stopAccounts(); stopHiggsfield(); if (hereProc) { try { hereProc.kill(); } catch (_) {} hereProc = null; } hereOrigin = ''; }

function createWorld() {
  if (worldWin || !worldOrigin()) return worldWin;
  worldWin = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 520, show: false, title: 'Assimilis World',
    backgroundColor: '#121820', icon: iconPath(), autoHideMenuBar: true,
    webPreferences: webPrefs({ partition: PARTITION })
  });
  const wc = worldWin.webContents;
  // Only the owner's Assimilis server loads here; links elsewhere open in the normal browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (core.isExternalLink(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!core.isSameOrigin(url, worldOrigin())) { e.preventDefault(); if (core.isExternalLink(url)) shell.openExternal(url); }
  });
  wc.on('will-redirect', (e, url) => { if (!core.isSameOrigin(url, worldOrigin())) e.preventDefault(); });
  // Voice typing's settings (the translate key) are wanted before the first dictation, not after it.
  wc.on('did-finish-load', () => {
    if (!settings.voiceTyping) return;
    let tries = 0;
    const go = () => dictationCfg(true).then((c) => { if (!c && ++tries < 6) setTimeout(go, 3000); }).catch(() => {});
    setTimeout(go, 1500);
  });
  worldWin.on('close', (e) => { if (!quitting) { e.preventDefault(); worldWin.hide(); } });
  worldWin.on('closed', () => { worldWin = null; });
  worldWin.loadURL(brainIsHere() ? hereOrigin + '/' : core.worldUrl(settings.origin));
  return worldWin;
}
function showWorld() {
  if (!worldOrigin()) { if (brainIsHere() && hereState === 'starting') { notify('Assimilis is starting on this computer…'); startHere().then(() => showWorld()); return; } showSetup(); return; }
  const w = createWorld();
  if (!w) return;
  w.show(); w.focus();
  // Bring in what was made on your other devices since this window last looked.
  w.webContents.executeJavaScript('window.AssimilisWorld && window.AssimilisWorld.syncNow && window.AssimilisWorld.syncNow()', true).catch(() => {});
}

// Waits for the World page to be ready; when it is the sign-in page instead, shows it so the owner can sign in.
async function worldReady(timeoutMs = 30000) {
  if (brainIsHere() && !hereOrigin) await startHere();
  const w = createWorld();
  if (!w) return { ok: false, error: 'Set your Assimilis address first.' };
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const st = await w.webContents.executeJavaScript(
        '({ ready: !!(window.AssimilisWorld && window.AssimilisWorld.ask), path: location.pathname })', true);
      if (st.ready) return { ok: true };
      if (/login|sign/i.test(st.path)) { w.show(); return { ok: false, error: 'Sign in to Assimilis in the window that just opened, then ask again.' }; }
    } catch (_) { /* still loading */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { ok: false, error: 'Assimilis did not answer. Check the address and your connection.' };
}

// ---------- Full Auto: one switch for everything (this computer's, mirrored with the World's) ----------
let worldFullAuto = false;
const fullAuto = () => !!settings.fullAuto || worldFullAuto;
async function setFullAuto(on) {
  settings.fullAuto = !!on; save();
  if (!brainIsLocal() && worldWin) {
    try { await worldWin.webContents.executeJavaScript(`window.AssimilisWorld && window.AssimilisWorld.fullAuto ? window.AssimilisWorld.fullAuto(${on ? 'true' : 'false'}) : null`, true); worldFullAuto = !!on; } catch (_) {}
  }
  buddySay('buddy:fullauto', fullAuto());
  refreshTray();
  logAction({ fullAuto: !!on });
}

// ---------- The brain: your Assimilis server, or a model directly (no server, or the server is down) ----------
const chatHistory = brainLib.createHistory(16);
// The conversation with this computer's brain survives restarts (until "new conversation").
const chatFile = () => path.join(app.getPath('userData'), 'chat.json');
function saveChat() { try { fs.writeFileSync(chatFile(), JSON.stringify(chatHistory.list())); } catch (_) {} }
function loadChat() { try { for (const t of JSON.parse(fs.readFileSync(chatFile(), 'utf8')) || []) if (t && (t.role === 'user' || t.role === 'assistant')) chatHistory.add(t.role, t.text); } catch (_) {} }
let floatingChat = [];
const floatingChatFile = () => path.join(app.getPath('userData'), 'floating-chat.json');
function saveFloatingChat() {
  try {
    fs.writeFileSync(floatingChatFile() + '.tmp', JSON.stringify(floatingChat));
    fs.renameSync(floatingChatFile() + '.tmp', floatingChatFile());
  } catch (_) {}
}
function loadFloatingChat() {
  try {
    const arr = JSON.parse(fs.readFileSync(floatingChatFile(), 'utf8'));
    if (Array.isArray(arr)) floatingChat = arr.filter((m) => m && typeof m.text === 'string').slice(-100);
  } catch (_) { floatingChat = []; }
}
function appendFloatingChat(entry) {
  const item = {
    id: entry.id || ('chat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    role: String(entry.role || 'assistant'),
    label: entry.label ? String(entry.label) : '',
    text: String(entry.text || '').slice(0, 20000),
    at: entry.at || Date.now()
  };
  floatingChat.push(item);
  if (floatingChat.length > 100) floatingChat = floatingChat.slice(-100);
  saveFloatingChat();
  if (quickWin && !quickWin.isDestroyed()) quickWin.webContents.send('chat:append', item);
  return item;
}
function clearFloatingChat() {
  floatingChat = [];
  saveFloatingChat();
  if (quickWin && !quickWin.isDestroyed()) quickWin.webContents.send('chat:cleared');
}
const keysFile = () => path.join(app.getPath('userData'), 'keys.bin');
let keysCache = null;
const KEY_NAMES = ['main', 'openai', 'elevenlabs', 'fish', 'deviceToken'];
// Keys are encrypted with the system's own store (Windows DPAPI, the Mac keychain, the Linux keyring); they never
// reach a web page. With no such store (a Linux desktop with no keyring), keys are kept for this session only and are
// never written in plain text (security pass, 2026-11-16). A plain file left by an older version is encrypted the
// first time it's read on a computer that can.
const keysEncrypted = () => { try { return safeStorage.isEncryptionAvailable(); } catch (_) { return false; } };
function keys() {
  if (keysCache) return keysCache;
  const out = { main: '', openai: '', elevenlabs: '', fish: '', deviceToken: '' };
  let plain = false;
  try {
    const raw = fs.readFileSync(keysFile());
    plain = raw[0] === 0x7b;
    const o = JSON.parse(plain ? raw.toString('utf8') : safeStorage.decryptString(raw));
    for (const k of KEY_NAMES) if (typeof o[k] === 'string') out[k] = o[k].trim().slice(0, 400);
  } catch (_) {}
  keysCache = out;
  if (plain && keysEncrypted()) saveKeys(out);
  return keysCache;
}
// True when the keys are saved (encrypted) on this computer; false when they're kept for this session only.
function saveKeys(next) {
  keysCache = Object.assign({ main: '', openai: '', elevenlabs: '', fish: '', deviceToken: '' }, next);
  if (!keysEncrypted()) {
    try { fs.rmSync(keysFile(), { force: true }); } catch (_) {}       // never leave an older plain copy behind
    return false;
  }
  fs.writeFileSync(keysFile(), safeStorage.encryptString(JSON.stringify(keysCache)), { mode: 0o600 });
  return true;
}
const localCfg = () => brainLib.cleanLocal(settings.local);
const localUsable = () => !brainLib.needsKey(settings.local) || !!keys().main;
const brainIsLocal = () => settings.brain === 'local' || !worldOrigin();
// Who answers this time: the server, or this computer's own brain (chosen, or as the backup when the server is down).
async function brainReady() {
  if (brainIsHere() && !hereOrigin) await startHere();
  if (brainIsLocal()) return localUsable() ? { ok: true, local: true } : { ok: false, error: 'Choose a model and add its key: Tray > Settings > Brain.' };
  const r = await worldReady(localUsable() ? 12000 : 30000);
  if (r.ok) return { ok: true, local: false };
  if (localUsable()) return { ok: true, local: true, backup: true };
  return r;
}
// What Assimilis remembers about the owner on this computer ("remember…" or the model's remember cards).
const memoryFile = () => path.join(app.getPath('userData'), 'memory.json');
function loadMemory() { try { return brainLib.cleanMemory(JSON.parse(fs.readFileSync(memoryFile(), 'utf8'))); } catch (_) { return []; } }
function saveMemory(list) { try { fs.writeFileSync(memoryFile() + '.tmp', JSON.stringify(brainLib.cleanMemory(list))); fs.renameSync(memoryFile() + '.tmp', memoryFile()); } catch (_) {} }
function takeMemoryCards(parsed) {
  const add = parsed.cards.filter((c) => c.type === 'remember');
  if (!add.length) return;
  parsed.cards = parsed.cards.filter((c) => c.type !== 'remember');
  saveMemory(loadMemory().concat(add.map((c) => ({ text: c.text, at: Date.now() }))));
  logAction({ remembered: add.map((c) => c.text) });
}
let localAbort = null;
const hintless = (t) => String(t || '').split('\n<desktop_hint>')[0].split('\nCONTROLS')[0].trim();
// One call to the model with a short past.
async function localOnce(past, text, image, ctl, onText) {
  const cfg = localCfg(), p = brainLib.PROVIDERS[cfg.provider], k = keys();
  if (p.kind === 'anthropic') {
    const Anthropic = require('@anthropic-ai/sdk');
    const Client = Anthropic.default || Anthropic;
    const client = new Client({ apiKey: k.main, authToken: null, baseURL: cfg.baseUrl, maxRetries: 2 });
    const params = brainLib.anthropicParams(cfg, past, text, image, Date.now(), loadMemory());
    const msg = onText ? await (() => { const st = client.beta.messages.stream(params, { signal: ctl.signal }); st.on('text', (_d, snapshot) => { try { onText(snapshot); } catch (_) {} }); return st.finalMessage(); })()
      : await client.beta.messages.create(params, { signal: ctl.signal });
    if (msg && msg.usage) noteUsage({ in: (msg.usage.input_tokens || 0) + (msg.usage.cache_read_input_tokens || 0), out: msg.usage.output_tokens || 0 });
    return brainLib.anthropicText(msg);
  }
  const req = brainLib.openaiRequest(cfg, k.main, past, text, image, Date.now(), loadMemory(), !!onText);
  const res = await net.fetch(req.url, Object.assign({}, req.init, { signal: ctl.signal }));
  if (onText && res.ok && /event-stream/.test(res.headers.get('content-type') || '')) {   // words as they come
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', all = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const got = brainLib.sseTake(buf + dec.decode(value, { stream: true }));
      buf = got.rest;
      if (got.pieces.length) { all += got.pieces.join(''); try { onText(all); } catch (_) {} }
      if (got.usage) noteUsage(got.usage);
    }
    return all;
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + String((json && json.error && (json.error.message || json.error)) || '').slice(0, 200));
  if (json && json.usage) noteUsage({ in: json.usage.prompt_tokens || 0, out: json.usage.completion_tokens || 0 });
  return brainLib.openaiText(json);
}
// This computer's brain. With tools on, the model may ask for a search, a page, a file or a command (one at a time,
// up to 6), and gets each result before it answers.
async function localThink(text, image, remember, opts) {
  opts = opts || {};
  const ctl = new AbortController(); localAbort = ctl;
  let turns = remember ? chatHistory.list() : [];
  let q = text + (opts.tools ? '\n' + toolsLib.HINT : ''), img = image, answer = '';
  try {
    for (let round = 0; ; round++) {
      answer = await localOnce(turns, q, img, ctl, opts.onText ? (snap) => { if (!/^\s*<desktop_tool/.test(snap)) opts.onText(snap); } : null);
      const t = opts.tools ? toolsLib.extractTool(answer) : null;
      if (!t) break;
      if (round >= toolsLib.MAX_ROUNDS) { answer = answer.replace(/<desktop_tool>[\s\S]*?<\/desktop_tool>/gi, '').trim() || 'I could not finish that with the tools I have.'; break; }
      const result = t.error ? 'Error: ' + t.error : await runTool(t).catch((e) => 'Error: ' + String((e && e.message) || e).slice(0, 300));
      turns = turns.concat([{ role: 'user', text: q }, { role: 'assistant', text: answer }]);
      q = 'Result of ' + t.tool + ':\n' + result + '\n\n(Use another tool, or answer the original request now, following the earlier instructions.)';
      img = null;
    }
  } finally { if (localAbort === ctl) localAbort = null; }
  if (remember) { chatHistory.add('user', hintless(text)); chatHistory.add('assistant', cards.extractCards(answer).text); saveChat(); }
  return answer;
}
// Doing what the model asked for, with the guards in lib/tools.js. Shown on the screen as it happens.
async function runTool(t) {
  const tag = { search: 'Searching the web: ' + t.q, fetch: 'Reading ' + t.url, list: 'Looking in ' + t.path, read: 'Reading ' + t.path, write: 'Writing ' + t.path, run: 'Running a command' }[t.tool];
  showOnScreen({ cards: [], caption: '⋯ ' + String(tag).slice(0, 120), text: '' }, false);
  mood('determined', 2000);
  logAction({ tool: t.tool, what: t.q || t.url || t.path || t.command });
  if (t.tool === 'search') {
    const res = await net.fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(t.q), { headers: { 'user-agent': 'Mozilla/5.0 (Assimilis Desktop)' } });
    const found = toolsLib.parseSearch(await res.text());
    return found.length ? found.map((r, i) => (i + 1) + '. ' + r.title + '\n' + r.url + '\n' + r.snippet).join('\n\n') : 'No results.';
  }
  if (t.tool === 'fetch') {
    let u = toolsLib.pageUrl(t.url);
    for (let hop = 0; hop < 6; hop++) {
      if (!u) return 'Error: only public web pages (http or https).';
      const addrs = await require('dns').promises.lookup(u.hostname, { all: true }).catch(() => []);
      if (!addrs.length || addrs.some((a) => toolsLib.isPrivateIp(a.address))) return 'Error: that address is not on the public internet.';
      const res = await net.fetch(u.toString(), { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (Assimilis Desktop)' }, signal: AbortSignal.timeout(20000) });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = toolsLib.pageUrl(new URL(res.headers.get('location'), u).toString()); continue; }
      if (!res.ok) return 'Error: HTTP ' + res.status;
      const type = res.headers.get('content-type') || '';
      if (!/text|json|xml/.test(type)) return 'Error: not a text page (' + type.slice(0, 40) + ').';
      const body = (await res.text()).slice(0, 2000000);
      return /html/.test(type) ? toolsLib.htmlToText(body) : body.slice(0, 15000);
    }
    return 'Error: too many redirects.';
  }
  const where = t.tool === 'run' ? null : toolsLib.homePath(t.path);
  if (where && where.error) return 'Error: ' + where.error;
  if (t.tool === 'list') {
    const items = fs.readdirSync(where.path, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')).slice(0, 200);
    return items.map((d) => (d.isDirectory() ? '[folder] ' : '') + d.name).join('\n') || '(empty)';
  }
  if (t.tool === 'read') {
    const st = fs.statSync(where.path);
    if (st.isDirectory()) return 'Error: that is a folder (use list).';
    if (st.size > 2 * 1024 * 1024) return 'Error: the file is too big to read here.';
    const txt = fs.readFileSync(where.path, 'utf8');
    if (txt.includes('\u0000')) return 'Error: not a text file.';
    return txt.slice(0, 30000);
  }
  if (t.tool === 'write') {
    if (fs.existsSync(where.path) && !fullAuto() && !(await confirmBox('Assimilis wants to replace this file:', where.path, true))) return 'The person said no.';
    fs.mkdirSync(path.dirname(where.path), { recursive: true });
    fs.writeFileSync(where.path, t.text);
    return 'Saved ' + where.path + ' (' + t.text.length + ' characters).';
  }
  if (t.tool === 'run') {
    const no = toolsLib.runRefusal(t.command);
    if (no) return 'Error: ' + no;
    if (!fullAuto() && !(await confirmBox('Assimilis wants to run this command:', t.command, true))) return 'The person said no.';
    const shellCmd = process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', t.command]] : ['/bin/sh', ['-c', t.command]];
    return await new Promise((resolve) => {
      execFile(shellCmd[0], shellCmd[1], { cwd: os.homedir(), timeout: 60000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: Object.assign({}, process.env, { GIT_PAGER: 'cat', PAGER: 'cat' }) }, (err, out, errOut) => {
        const text = (String(out || '') + (errOut ? '\n[stderr]\n' + errOut : '')).slice(0, 12000);
        resolve((err && err.killed ? '[stopped after 60 s]\n' : err ? '[exit ' + (err.code != null ? err.code : 'error') + ']\n' : '') + (text || '(no output)'));
      });
    });
  }
  return 'Error: unknown tool.';
}
// One question to whichever brain is answering.
function think(how, text, image, remember, opts) {
  if (how.local) return localThink(text, image, remember, opts);
  return worldWin.webContents.executeJavaScript(`window.AssimilisWorld.ask(${JSON.stringify(text)}${image ? ', { image: ' + JSON.stringify(image) + ' }' : ''})`, true);
}
const brainName = () => brainLib.PROVIDERS[localCfg().provider].label + (localCfg().model ? ' · ' + localCfg().model : '');

// While an answer streams in: the words go to the quick box and the speech bubble, and each finished sentence is
// spoken straight away (in order), instead of waiting for the whole answer.
function streamer(speak) {
  let said = 0, spokeAny = false, last = 0, chain = Promise.resolve();
  const gen = speakGen;                                  // ask() already hushed the last answer (the filler line plays on)
  const say = (sentence) => {
    spokeAny = true;
    chain = chain.then(async () => {
      if (gen !== speakGen) return;
      let url = ''; try { url = await ttsUrl(sentence); } catch (_) { url = ''; }
      if (gen !== speakGen) return;
      if (url) overlaySend('voice:play', { url, text: sentence }); else overlaySend('voice:say', pcSay(sentence));
    });
  };
  return {
    onText(snapshot) {
      const visible = brainLib.streamVisible(snapshot).trim();
      if (Date.now() - last > 80) {
        last = Date.now();
        if (quickWin && !quickWin.isDestroyed()) quickWin.webContents.send('quick:partial', visible.slice(0, 4000));
        overlaySend('overlay:partial', { text: visible.slice(-160), buddy: buddyRect() });
      }
      if (speak) { const f = brainLib.finishedSentences(snapshot, said); said = f.end; f.sentences.forEach(say); }
    },
    finish(answer) {
      if (!speak) return;
      const rest = brainLib.streamVisible(cards.extractCards(answer).text).slice(said).trim();
      if (rest && spokeAny) say(rest);
    },
    spoke: () => spokeAny
  };
}

async function ask(text, opts) {
  opts = opts || {};
  const q = core.cleanQuestion(text) || (pendingArea ? 'Explain what is in this part of my screen.' : '');
  if (!q) return { ok: false, error: 'Type or say something first.' };
  if (asking) return { ok: false, error: 'Still answering the last one (Esc stops it).' };
  asking = true;
  setThinking(true);
  if (!opts._recorded) appendFloatingChat({ role: 'user', text: q });
  try {
    const ready = await brainReady();
    if (!ready.ok) {
      appendFloatingChat({ role: 'error', text: ready.error });
      return ready;
    }
    if (!handsRunning) clearSteps();
    if (opts.voice || settings.speakAll) { hush(); sayFiller().catch(() => {}); }
    // The hint (hidden in the World's chat) lets the agent add on-screen cards: timeline, photo, note, list, point.
    const image = pendingArea; pendingArea = null;             // "ask about an area": the picked part of the screen
    let qn = quizNote + (image ? pendingNote : ''); quizNote = ''; pendingNote = '';   // quiz score, "circled this" note
    const today = helper.briefingDue(settings.lastBriefing, Date.now());               // first question of the day
    if (today) {
      settings.lastBriefing = today; save();
      const rs = helper.upcomingToday(loadReminders(), Date.now()).map((r) => r.text + ' at ' + new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      qn += '\n<desktop_hint>This is their first question today. Begin with a warm two-sentence briefing (a greeting for the time of day, today\'s date' + (rs.length ? ', and their reminders today: ' + rs.join('; ') : '') + '), then answer.</desktop_hint>';
    }
    // When the screen may matter, look at it and let the model decide to answer or to act.
    const look = !image && settings.seeScreen !== false && hands.wantsScreen(q);
    let shot = null, ui = null, controls = '';
    if (look) { shot = await screenshot().catch(() => null); ui = shot ? await readControls() : null; controls = hands.controlsText(ui); }
    const hint = (shot ? cards.HINT + '\n' + hands.HINT + '\n' + hands.BOTH_NOTE : cards.HINT) + onScreenNote();
    const speakNow = !!(opts.voice || settings.speakAll);
    const live = ready.local && !shot ? streamer(speakNow) : null;      // words as they come (this computer's brain)
    const answer = await think(ready, q + qn + (controls ? '\n' + controls : '') + '\n' + hint, image || (shot && shot.url), true, { tools: !shot, onText: live && live.onText });
    if (live) live.finish(answer);
    if (shot) {
      const plan = hands.extractActions(answer);
      if (plan.found && !plan.broken && !plan.done && plan.steps.length) {
        asking = false;
        return await doTask(q, { first: { answer, shot, ui }, ready, _recorded: true });
      }
    }
    const parsed = cards.extractCards(answer.replace(/<desktop_actions>[\s\S]*?<\/desktop_actions>/gi, ''));
    if (ready.backup) parsed.caption = (parsed.caption ? parsed.caption + ' ' : '') + '(server offline: answered by ' + brainName() + ')';
    takeReminderCards(parsed);
    takeMemoryCards(parsed);
    const out = parsed.text || 'Done.';
    appendFloatingChat({ role: 'assistant', text: out });
    mood(parsed.cards.length ? 'surprised' : 'happy', 1800);
    showOnScreen(parsed, speakNow && !(live && live.spoke()));
    if (opts.voice && settings.autoListen && /\?\s*$/.test(out)) listenAfterSpeaking = Date.now();   // it asked you something: listen again
    if (!opts.quiet && (!quickWin || !quickWin.isVisible())) notify(out);
    return { ok: true, answer: out, cards: parsed.cards.length };
  } catch (e) {
    mood('concerned', 2500);
    const err = core.friendlyError((e && e.message) || e, 'answers');
    appendFloatingChat({ role: 'error', text: err });
    return { ok: false, error: err };
  } finally {
    asking = false;
    setThinking(false);
    buddySay('buddy:react', 'answer');
  }
}

// ---------- Doing things on this computer (plan step 4b) ----------
// Assimilis looks at the screen (a screenshot goes with the request), the agent answers with steps, you approve
// them (Ask mode, the default), and it clicks and types; then it looks again, up to 8 rounds. Posting, sending,
// paying, deleting and subscribing always ask, even in Auto. The stop shortcut or Tray > Stop ends it at once.
let handsRunning = false, handsStop = false, pendingArea = null, quizNote = '', pendingNote = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function screenshot() {
  const d = screen.getPrimaryDisplay();
  const hidden = [];
  // Hide our own windows briefly during Assimilis's capture so content protection stays off by default.
  for (const w of [overlayWin, buddyWin, quickWin]) if (w && w.isVisible()) { w.hide(); hidden.push(w); }
  if (hidden.length) await sleep(150);
  try {
    const width = Math.min(1600, d.size.width);
    const height = Math.round(width * d.size.height / d.size.width);
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
    const src = sources.find((x) => String(x.display_id) === String(d.id)) || sources[0];
    if (!src) throw new Error('could not see the screen (allow screen recording for Assimilis)');
    const sz = src.thumbnail.getSize();
    return { url: 'data:image/jpeg;base64,' + src.thumbnail.toJPEG(72).toString('base64'), bounds: d.bounds, w: sz.width, h: sz.height };
  } finally {
    for (const w of hidden) w.showInactive();
  }
}
function runFile(file, args, env) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { env: Object.assign({}, process.env, env || {}), timeout: 15000, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().slice(0, 300) || 'the step failed')); else resolve(stdout);
    });
  });
}
async function runStep(step, bounds, ui, shot) {
  // Click the visible words: a named control first, then (Windows) the screen's own OCR.
  if (step.do === 'click_text') {
    const ctl = hands.findByText(ui, step.text, step.near);
    if (ctl) return runStep({ do: 'click', control: ctl.i, why: step.why }, bounds, ui, shot);
    if (process.platform === 'win32' && shot && shot.url) {
      const f = path.join(app.getPath('temp'), 'assimilis-ocr-' + Date.now() + '.jpg');
      fs.writeFileSync(f, Buffer.from(shot.url.split(',')[1], 'base64'));
      try {
        const a = ocr.args(f);
        const pt = ocr.find(ocr.parse(await runFile(a.file, a.args, a.env)), step.text);
        if (pt && shot.w && shot.h) return runStep({ do: 'click', x: pt.x / shot.w, y: pt.y / shot.h, why: step.why }, bounds, ui, shot);
      } finally { try { fs.unlinkSync(f); } catch (_) {} }
    }
    throw new Error('I could not find "' + step.text + '" on the screen');
  }
  // Choose an option in a dropdown: through UI Automation (Windows), else open it, type the option, Enter.
  if (step.do === 'select') {
    const ctl = ui && ui.controls.find((c) => c.i === step.control);
    if (process.platform === 'win32' && ctl) {
      const a = uia.selectArgs(ctl, step.option);
      const res = String(await runFile(a.file, a.args, a.env).catch(() => 'nopattern')).trim();
      if (res === 'ok') return;
    }
    await runStep({ do: 'click', control: step.control, why: step.why }, bounds, ui, shot);
    await sleep(300);
    await runStep({ do: 'type', text: step.option }, bounds, ui, shot);
    return runStep({ do: 'key', keys: 'enter' }, bounds, ui, shot);
  }
  if (step.do === 'scroll' && step.times > 1) {                  // to the end of a long or endless page
    for (let i = 0; i < step.times && !handsStop; i++) { await runStep(Object.assign({}, step, { times: 1 }), bounds, ui, shot); await sleep(350); }
    return;
  }
  if (step.do === 'wait') return sleep(step.ms);
  if (step.do === 'open') {
    if (/^(https?|mailto):/i.test(step.target)) return shell.openExternal(step.target);
    if (/[\\/]/.test(step.target)) { const err = await shell.openPath(step.target); if (err) throw new Error(err); return; }
    if (process.platform === 'win32') return runFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:ATARGET'], { ATARGET: step.target });
    if (process.platform === 'darwin') return runFile('open', ['-a', step.target]);
    throw new Error('open an app by its full path on Linux');
  }
  let at;
  if (step.control != null) {
    at = hands.controlPoint(ui, step.control);
    if (!at) throw new Error('that control is no longer on the screen');
    // Background mode (Windows): press the button or set the field through UI Automation; your mouse stays put.
    const ctl = (process.platform === 'win32' || process.platform === 'darwin') && ui && ui.controls.find((c) => c.i === step.control);
    if (ctl && (step.do === 'click' || step.do === 'fill')) {
      const a = process.platform === 'darwin' ? uia.macActArgs(ctl, step.do, step.text) : uia.actArgs(ctl, step.do, step.text);
      const res = String(await runFile(a.file, a.args, a.env).catch(() => 'nopattern')).trim();
      if (res === 'ok') return;
      if (res === 'stale') throw new Error('the window changed before I could do that; I will look again');
    }
    if (process.platform === 'win32' && !step._borrowed) return borrowCursor(() => runStep(Object.assign({}, step, { _borrowed: true }), bounds, ui));
  } else at = hands.toScreen(step, bounds);
  if (step.do === 'fill') {                                     // click the field, select all, paste the text
    await runStep({ do: 'click', x: 0, y: 0, why: step.why, _at: at }, bounds, ui);
    await runStep({ do: 'key', keys: process.platform === 'darwin' ? 'cmd+a' : 'ctrl+a' }, bounds, ui);
    return runStep({ do: 'type', text: step.text }, bounds, ui);
  }
  if (step._at) at = step._at;
  const cmd = hands.command(step, process.platform, at);
  if (!cmd) throw new Error('this step cannot be done on this system');
  if (cmd.clipboard != null) {                                  // typing goes through the clipboard (any language)
    const before = clipboard.readText();
    clipboard.writeText(cmd.clipboard);
    try { await runFile(cmd.then.file, cmd.then.args, cmd.then.env); } finally { setTimeout(() => clipboard.writeText(before), 800); }
    return;
  }
  return runFile(cmd.file, cmd.args, cmd.env);
}
// When a step needs the real mouse: say so, wait until you have paused (about a second, at most 5 s), do it,
// then put your cursor back where it was.
async function borrowCursor(fn) {
  showOnScreen({ cards: [], caption: 'Borrowing your mouse for a moment…', text: '' }, false);
  const until = Date.now() + 5000;
  while (talkHook && Date.now() - lastUserInput < 1000 && Date.now() < until) await sleep(150);
  let back = null;
  try { back = String(await runFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', uia.CURSOR_SCRIPT])).trim().split(','); } catch (_) {}
  try { return await fn(); }
  finally {
    if (back && back.length === 2) {
      await runFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point([int]$env:BX,[int]$env:BY)'],
        { BX: back[0], BY: back[1] }).catch(() => {});
    }
  }
}

// The front window's controls (Windows UI Automation). Null elsewhere or if it fails: the screenshot is enough.
async function readControls() {
  try {
    if (process.platform === 'win32') { const a = uia.args(false); return uia.parse(await runFile(a.file, a.args, a.env)); }
    if (process.platform === 'darwin') { const a = uia.macReadArgs(); return uia.parse(await runFile(a.file, a.args, a.env)); }
  } catch (_) { /* no permission or too slow: the screenshot is enough */ }
  return null;
}
// The app in front, for the never-touch check.
// The front app with what dictation's kind of app needs: { app, bundle, title }.
async function frontAppForTone() {
  try {
    if (process.platform === 'win32') { const a = uia.args(true); const d = uia.parse(await runFile(a.file, a.args, a.env)); return d ? { app: d.app, bundle: '', title: d.title } : { app: '' }; }
    if (process.platform === 'darwin') { const [appName, bundle, ...title] = String(await runFile('osascript', uia.MAC_FRONT_ID)).trim().split('|'); return { app: appName || '', bundle: bundle || '', title: title.join('|') }; }
  } catch (_) { /* unknown */ }
  return { app: '' };
}
async function frontApp() {
  try {
    if (process.platform === 'win32') { const a = uia.args(true); const d = uia.parse(await runFile(a.file, a.args, a.env)); return d ? d.app : ''; }
    if (process.platform === 'darwin') return String(await runFile('osascript', uia.MAC_FRONT)).trim();
  } catch (_) { /* unknown */ }
  return '';
}
// Everything Assimilis does on this computer is written down (Tray > What Assimilis did).
function logAction(entry) {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'actions.log'),
      JSON.stringify(Object.assign({ at: new Date().toISOString() }, entry)) + '\n');
  } catch (_) { /* never let the log stop the work */ }
}
let stepsClearTimer = null;
function clearSteps(afterMs) {
  clearTimeout(stepsClearTimer);
  const go = () => { if (overlayWin && !handsRunning) overlayWin.webContents.send('overlay:steps', null); };
  if (afterMs) stepsClearTimer = setTimeout(go, afterMs); else go();
}
function showSteps(title, items) {
  clearTimeout(stepsClearTimer);
  if (!overlayWin) createOverlay();
  const send = () => overlayWin.webContents.send('overlay:steps', { title, items });
  if (overlayWin.webContents.isLoading()) overlayWin.webContents.once('did-finish-load', send); else send();
}

async function confirmBox(message, detail, risky) {
  const r = await dialog.showMessageBox({ type: risky ? 'warning' : 'question', title: 'Assimilis', noLink: true, message, detail,
    buttons: [risky ? 'Yes, do it' : 'Allow', 'Stop'], defaultId: risky ? 1 : 0, cancelId: 1 });
  return r.response === 0;
}
// Waits for your click (or Enter) during a walkthrough; without the key hook it simply looks again after a while.
function waitForUser(ms) {
  if (!talkHook) startTalkHook(true);
  if (!talkHook) return sleep(Math.min(ms, 8000));
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; userWaiters.delete(w); clearTimeout(t); clearInterval(s); resolve(); };
    const w = () => setTimeout(finish, 700);             // let the page react to the click first
    const t = setTimeout(finish, ms);
    const s = setInterval(() => { if (handsStop) finish(); }, 200);
    userWaiters.add(w);
  });
}

async function doTask(text, opts) {
  opts = opts || {};
  if (handsRunning) return { ok: false, error: 'Already doing something (Tray > Stop to end it).' };
  const ready = opts.ready || await brainReady();
  if (!ready.ok) {
    if (!opts._recorded) appendFloatingChat({ role: 'user', text });
    appendFloatingChat({ role: 'error', text: ready.error });
    return ready;
  }
  let first = opts.first || null;                       // the first round, already planned from the question
  handsRunning = true; handsStop = false; asking = true;
  if (!opts._recorded) appendFloatingChat({ role: 'user', text });
  setThinking(true); mood('determined');
  const guide = hands.looksLikeGuide(text);
  let request = text + (guide ? '\n' + hands.GUIDE_NOTE : ''), said = '', rounds = 0, limit = guide ? 20 : 8;
  logAction({ task: text, guide });
  try {
    for (rounds = 1; !handsStop; rounds++) {
      if (rounds > limit) {
        if (fullAuto() ? rounds > 24 : !(await confirmBox('Assimilis has done ' + limit + ' rounds of steps. Keep going?', 'Task: ' + text, false))) break;
        limit += 8;
      }
      let shot, ui, answer;
      if (first) { ({ shot, ui, answer } = first); first = null; }
      else {
        shot = await screenshot();
        ui = await readControls();
        const controls = hands.controlsText(ui);
        answer = await think(ready, request + (controls ? '\n' + controls : '') + '\n' + hands.HINT, shot.url, false);
      }
      const plan = hands.extractActions(answer);
      said = plan.text || said;
      if (!plan.found || plan.broken) { const out = said || 'I could not work out the steps for that.'; appendFloatingChat({ role: 'assistant', text: out }); return { ok: true, answer: out }; }
      if (plan.done || !plan.steps.length) { const out = said || 'Done.'; showOnScreen({ cards: [], caption: out, text: said }, false); appendFloatingChat({ role: 'assistant', text: out }); return { ok: true, answer: out }; }
      if (guide) {                                      // a walkthrough: show the next step, wait for YOUR click
        const step = plan.steps[0];
        const pt = step.control != null ? hands.controlPoint(ui, step.control) : null;
        const fx = step.x != null ? step.x : pt ? (pt.x - shot.bounds.x) / shot.bounds.width : null;
        const fy = step.y != null ? step.y : pt ? (pt.y - shot.bounds.y) / shot.bounds.height : null;
        const tell = 'Step ' + rounds + ': ' + (step.why || hands.describe(step)) + (step.do === 'type' ? ' Type: "' + step.text + '"' : '') + (step.do === 'key' ? ' (press ' + step.keys + ')' : '');
        showOnScreen({ cards: fx != null && fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1 ? [{ type: 'point', x: fx, y: fy, label: 'here' }] : [], caption: tell, text: tell }, !!settings.speakAll);
        logAction({ guide: tell });
        await waitForUser(step.do === 'type' ? 120000 : 90000);
        request = 'The person did step ' + rounds + ' (' + (step.why || hands.describe(step)) + '). Here is the screen now. Give the next single step of "' + (plan.goal || text) + '", or set "done": true.\n' + hands.GUIDE_NOTE;
        continue;
      }
      const list = plan.steps.map(hands.describe);
      const title = 'round ' + rounds + (plan.goal ? ' · ' + plan.goal.slice(0, 24) : '');
      const states = list.map((t) => ({ text: t, state: 'todo' }));
      showSteps(title, states);
      if (said) showOnScreen({ cards: [], caption: said, text: said }, false);
      const roundApp = (ui && ui.app) || (await frontApp());
      const trusted = roundApp && (settings.allowApps || []).includes(roundApp.toLowerCase());
      if (!fullAuto() && (settings.handsMode || 'auto') !== 'auto' && !trusted) {
        const r = await dialog.showMessageBox({ type: 'question', title: 'Assimilis', noLink: true,
          message: 'Assimilis wants to do this on your computer:', detail: list.map((l, i) => (i + 1) + '. ' + l).join('\n'),
          buttons: ['Allow', roundApp ? 'Always allow in ' + roundApp : 'Allow', 'Stop'], defaultId: 0, cancelId: 2 });
        if (r.response === 2) { const out = 'Stopped: you did not allow the steps.'; appendFloatingChat({ role: 'assistant', text: out }); return { ok: true, answer: out }; }
        if (r.response === 1 && roundApp) {               // remembered (Tray > Forget allowed apps); risky steps still ask
          settings.allowApps = [...new Set([...(settings.allowApps || []), roundApp.toLowerCase()])].slice(0, 30); save();
        }
      }
      for (let n = 0; n < plan.steps.length; n++) {
        const step = plan.steps[n];
        if (handsStop) break;
        states[n].state = 'doing'; showSteps(title, states);
        // Never in terminals, password managers, system settings, the registry, task managers or installers.
        if (step.do !== 'open' && step.do !== 'wait') {
          const front = await frontApp();
          if (hands.isBlockedApp(front)) {
            states[n].state = 'skipped'; showSteps(title, states);
            logAction({ step: list[n], app: front, result: 'refused: protected app' });
            const out = 'I stopped: I never click or type in ' + front + ' (it is protected).';
            appendFloatingChat({ role: 'assistant', text: out });
            return { ok: true, answer: out };
          }
        }
        if (hands.isRisky(step, plan, text, settings.allowExplicit !== false, fullAuto()) && !(await confirmBox('This step may post, send, pay, buy or delete something:', hands.describe(step), true))) {
          states[n].state = 'skipped'; showSteps(title, states);
          logAction({ step: list[n], result: 'declined' });
          const out = 'Stopped before: ' + hands.describe(step);
          appendFloatingChat({ role: 'assistant', text: out });
          return { ok: true, answer: out };
        }
        const pt = step.control != null ? hands.controlPoint(ui, step.control) : null;
        const fx = step.x != null ? step.x : pt ? (pt.x - shot.bounds.x) / shot.bounds.width : null;
        const fy = step.y != null ? step.y : pt ? (pt.y - shot.bounds.y) / shot.bounds.height : null;
        if (fx != null && fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) {
          showOnScreen({ cards: [{ type: 'point', x: fx, y: fy, label: step.why || '' }], caption: list[n], text: '' }, false);
          await hopTo(Math.round(shot.bounds.x + fx * shot.bounds.width), Math.round(shot.bounds.y + fy * shot.bounds.height));
        }
        try {
          await runStep(step, shot.bounds, ui, shot);
          states[n].state = 'done'; logAction({ step: list[n], result: 'done' });
        } catch (e) {
          states[n].state = 'failed'; showSteps(title, states);
          logAction({ step: list[n], result: 'failed: ' + ((e && e.message) || e) });
          throw e;
        }
        showSteps(title, states);
        await sleep(step.do === 'open' ? 1500 : 400);
      }
      request = 'Done so far: ' + list.join('; ') + '. Here is the screen now. Continue the task "' + (plan.goal || text) + '", or set "done": true.';
    }
    const out = handsStop ? 'Stopped.' : (said || 'Stopped after ' + limit + ' rounds, as you chose.');
    appendFloatingChat({ role: 'assistant', text: out });
    return { ok: true, answer: out };
  } catch (e) {
    const err = core.friendlyError((e && e.message) || e, 'doing that');
    appendFloatingChat({ role: 'error', text: err });
    return { ok: false, error: err };
  } finally {
    handsRunning = false; asking = false; hopBack();
    clearSteps(6000);                                   // the checklist stays a moment, then goes
    setThinking(false); buddySay('buddy:react', 'answer');
    mood(handsStop ? '' : 'happy', 1500);
  }
}
function stopHands() { hush(); if (handsRunning) { handsStop = true; notify('Stopped.'); } stopAsking(); }

// ---------- Hold-to-talk (default Right Ctrl; changeable in Settings) ----------
// A global key hook (uiohook-napi, MIT) sees key codes only, to know when the chord is held; nothing typed is kept.
// Listening and the level bars show on the overlay; the words go through your server's transcriber, then to the
// agent (or to "doing things" when you asked it to do something). Tray > Hold to talk turns it off.
const talk = createTalk();
const talkChordLabel = () => (CHORDS[settings.talkChord] || CHORDS.rctrl).label;
let talkHook = null, talkTimer = null;
const userWaiters = new Set();            // walkthroughs waiting for your click or Enter
let lastUserInput = 0;                    // when you last typed or moved the mouse (to borrow the cursor politely)
function userActed(kind, x, y) { for (const w of [...userWaiters]) w(kind, x, y); }
function overlaySend(channel, data) {
  if (!overlayWin) createOverlay();
  const go = () => overlayWin.webContents.send(channel, data);
  if (overlayWin.webContents.isLoading()) overlayWin.webContents.once('did-finish-load', go); else go();
}
function buddyRect() {
  if (!overlayWin || !buddyWin || !buddyWin.isVisible()) return null;
  const a = overlayWin.getBounds(), b = buddyWin.getBounds();
  return { x: b.x - a.x, y: b.y - a.y, width: b.width, height: b.height };
}
// Circle while talking: moving the mouse while the talk keys are physically held draws a glowing line; when you let go,
// the part of the screen you circled goes with your words. Never draws in hands-free or wake-word mode.
let ink = [], inkSent = 0;
function inkPoint(x, y) {
  if (!overlayWin) return;
  const p = process.platform === 'win32' ? screen.screenToDipPoint({ x, y }) : { x, y };
  const o = overlayWin.getBounds();
  ink.push({ x: Math.round(p.x - o.x), y: Math.round(p.y - o.y) });
  if (ink.length > 4000) ink.shift();
  const now = Date.now();
  if (now - inkSent > 30) { inkSent = now; overlaySend('voice:ink', ink.slice(-400)); }
}
async function inkToArea() {
  const pts = ink; ink = [];
  if (pts.length < 12) return;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const rect = { x: Math.min(...xs) - 12, y: Math.min(...ys) - 12, w: Math.max(...xs) - Math.min(...xs) + 24, h: Math.max(...ys) - Math.min(...ys) + 24 };
  if (rect.w < 40 || rect.h < 40) return;
  const closed = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 70;
  overlaySend('voice:ink-done', { closed });
  pendingArea = await cropScreen(rect);
  if (pendingArea) pendingNote = '\n(The person circled this part of their screen while speaking.)';
}
let talkStartedAt = 0, talkSecs = 0, talkTranslate = false;   // for voice typing: how long, and Left Shift held
function talkAction(act) {
  if (!act) return;
  if (act === 'start') { ink = []; lastDictation = ''; talkStartedAt = Date.now(); dictate('start'); muteForListening(true); }
  if (act === 'stop') { talkSecs = talkStartedAt ? (Date.now() - talkStartedAt) / 1000 : 0; talkTranslate = talk.translate; }
  if (act === 'stop' || act === 'cancel') { dictate('stop'); muteForListening(false); }
  if (act === 'stop') inkToArea().catch(() => {});
  if (act === 'cancel') { ink = []; overlaySend('voice:ink', []); }
  if (act === 'start') { overlaySend('voice:start', { free: talk.state === 'free', buddy: buddyRect() }); buddySay('buddy:react', 'listen'); mood('listening'); }
  else {
    if (moodNow === 'listening') mood('');
    overlaySend('voice:stop', { send: act === 'stop' });
  }
}
function startTalkHook(force) {
  if (talkHook || SMOKE || (settings.talkHold === false && !force)) return;
  try {
    const { uIOhook } = require('uiohook-napi');
    uIOhook.on('keydown', (e) => {
      lastUserInput = Date.now();
      if (e.keycode === 1 && (talk.state !== 'idle' || asking || handsRunning)) {
        escPressed();
        return;
      }
      if (talk.state === 'free' && talk.isChordKey(e.keycode)) {
        // a tap of the chord while hands-free ends it
        talkAction(talk.tapWhileFree());
        return;
      }
      talkAction(talk.keyDown(e.keycode, Date.now()));
    });
    uIOhook.on('keyup', (e) => { talkAction(talk.keyUp(e.keycode, Date.now())); if (e.keycode === 28 || e.keycode === 3612) userActed('enter'); });
    uIOhook.on('mousedown', (e) => { lastUserInput = Date.now(); userActed('click', e.x, e.y); });
    uIOhook.on('mousemove', (e) => {
      lastUserInput = Date.now();
      if (moodNow === 'sleepy') mood('');
      if (talk.state === 'hold') inkPoint(e.x, e.y);   // circle only while chord is physically held
    });
    uIOhook.start();
    talkHook = uIOhook;
    talkTimer = setInterval(() => talkAction(talk.tick(Date.now())), 50);
  } catch (e) {
    talkHook = null;                                     // no hook on this system: the talk shortcut still works
  }
}
function stopTalkHook() {
  if (talkTimer) { clearInterval(talkTimer); talkTimer = null; }
  if (talkHook) { try { talkHook.stop(); } catch (_) {} talkHook = null; }
  talk.reset();
}
async function heard(b64, mime) {
  await sleep(150);                                             // let a circled area finish cropping
  let res = await transcribe(b64, mime);
  let rough = false;
  if ((!res || !res.ok) && settings.offlineSpeech) {         // nothing else could: the small offline model (a rough guess)
    const local = await localDictation(2500);
    if (local) { res = { ok: true, text: local }; rough = true; }
  }
  if (!res || !res.ok) { showOnScreen({ cards: [], caption: (res && res.error) || 'Could not hear that.', text: '' }, false); return; }
  const said = String(res.text || '').trim();
  if (!said) { showOnScreen({ cards: [], caption: 'I did not catch any words.', text: '' }, false); return; }
  if (settings.voiceTyping) {                                   // voice typing: type it where the cursor is, ask nothing
    pendingArea = null; pendingNote = '';
    await voiceTypeIt(said, rough);
    return;
  }
  showOnScreen({ cards: [], caption: '“' + said.slice(0, 200) + '”' + (rough ? ' (offline guess)' : ''), text: '' }, false);
  if (rough) { await ask(said, { voice: true }); return; }      // an offline guess never drives the mouse
  const localV = localAnswer(said);
  if (localV) { speakOut(localV.answer).catch(() => {}); return; }
  const job = hands.agentTask(hands.stripCall(said));
  const out = await route(said, { voice: true });
  if (out && out.ok && job) showOnScreen({ cards: [], caption: out.answer, text: out.answer }, true);
  else if (out && out.ok && out.answer && !out.cards && out.cards !== 0) showOnScreen({ cards: [], caption: out.answer, text: out.answer }, true);   // a finished task, said aloud
  if (out && !out.ok) showOnScreen({ cards: [], caption: out.error, text: '' }, false);
}

// Voice typing through the World (Dictation, OpenWhispr · assimilated): the World's dictionary and cleanup in the
// tone of the app in front; Left Shift held with the talk keys translates; with "edit a selection" on, words said
// over selected text are an instruction for it. Without a World (the brain on this computer) the words are typed as
// heard, as before.
let dictCfg = null, dictCfgAt = 0;
async function dictationCfg(force) {
  if (brainIsLocal() || !worldWin || worldWin.isDestroyed()) { dictCfg = null; talk.setTranslateKey(false); return null; }
  if (!force && dictCfg && Date.now() - dictCfgAt < 60000) return dictCfg;
  try {
    const c = await worldWin.webContents.executeJavaScript('window.AssimilisWorld && window.AssimilisWorld.dictationSettings ? window.AssimilisWorld.dictationSettings() : null', true);
    dictCfg = c && c.ok ? c : null;
  } catch (_) { dictCfg = null; }
  dictCfgAt = Date.now();
  talk.setTranslateKey(!!(settings.voiceTyping && dictCfg && dictCfg.translate_to));
  return dictCfg;
}
async function voiceTypeIt(said, rough) {
  const deps = { clipboard, run: (file, args) => runFile(file, args), wait: sleep, platform: process.platform };
  const translate = talkTranslate, secs = Math.round(talkSecs * 10) / 10;
  talkTranslate = false;
  let mode = 'type', text = said, note = '';
  const cfg = rough ? null : await dictationCfg(false);        // an offline guess is typed as heard
  if (cfg) {
    const selection = dictateLib.wantsSelection({ translate, cfg }) ? await dictateLib.grabSelection(deps) : '';
    mode = dictateLib.modeFor({ translate, selection, cfg });
    const front = await frontAppForTone();
    const app = front.app, category = dictateLib.toneCategory(front);      // OpenWhispr's classifier, on this computer
    try {
      const out = await worldWin.webContents.executeJavaScript(
        `window.AssimilisWorld.dictationPolish(${JSON.stringify({ text: said, mode, app, category, selection: mode === 'edit' ? selection : '', secs })})`, true);
      text = String((out && out.text) || '');
      if (!text) throw new Error('Nothing came back');
      note = String((out && out.note) || '');
    } catch (e) {
      ({ text, note } = dictateLib.fallback(mode, said, (e && e.message) || String(e)));
    }
  } else if (translate) {
    ({ text, note } = dictateLib.fallback('translate', said, 'The World is not reachable'));
    mode = 'translate';
  }
  if (!text) {
    showOnScreen({ cards: [], caption: note, text: '' }, false);
    logAction({ voiceTyping: 'failed', mode, chars: said.length });
    return;
  }
  const r = await voicetype.typeAtCursor(text, deps);
  showOnScreen({ cards: [], caption: r.ok ? dictateLib.caption(mode, r.typed) + (rough ? ' (offline guess)' : '') + (note ? ' · ' + note : '') : r.error, text: '' }, false);
  logAction({ voiceTyping: r.ok ? 'typed' : 'failed', mode, chars: said.length });     // the words themselves are not logged
  if (cfg) dictationCfg(true).catch(() => {});                 // a changed setting counts from the next one
}

// ---------- Background agents ("send an agent to…"): up to 3, each in its own conversation on your server ----------
const agents = new Map();                 // id -> { title, state: working|done|failed, started, report }
let agentTimer = null;
function agentRows() {
  overlaySend('overlay:agents', [...agents.entries()].map(([id, a]) => ({ id, title: a.title, state: a.state, mins: Math.round((Date.now() - a.started) / 60000) })));
}
let localAgentN = 0;
async function startAgent(task) {
  const ready = await brainReady();
  if (!ready.ok) return ready;
  if (ready.local) {                       // no server: the agent is one long, careful answer worked out in the background
    if ([...agents.values()].filter((a) => a.state === 'working').length >= 3) return { ok: false, error: 'Three agents are already working. Wait for one to finish.' };
    const id = 'local-' + (++localAgentN);
    const a = { title: task.slice(0, 60), state: 'working', started: Date.now(), report: '', local: true };
    agents.set(id, a); agentRows(); logAction({ agent: a.title, task, brain: 'local' });
    localThink('You are working as a background agent for the owner. Do this task fully and carefully on your own (search and read pages as needed), then end with a short report (what you found, best options, links):\n' + task + '\n' + cards.HINT, null, false, { tools: true })
      .then((r) => { a.state = 'done'; a.report = r || '(no report)'; })
      .catch((e) => { a.state = 'failed'; a.report = core.friendlyError((e && e.message) || e, 'the agent'); })
      .finally(() => { if (agents.get(id) === a) { notify('Agent ' + (a.state === 'done' ? 'finished' : 'stopped') + ': ' + a.title); agentRows(); } });
    return { ok: true, answer: 'An agent is on it: ' + a.title + '. I will tell you when it is done; carry on.' };
  }
  const res = await worldWin.webContents.executeJavaScript(`window.AssimilisWorld.startAgent(${JSON.stringify(task)})`, true);
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'The agent could not start.' };
  agents.set(res.id, { title: res.title.replace(/^Agent · /, ''), state: 'working', started: Date.now(), report: '' });
  logAction({ agent: res.title, task });
  agentRows();
  if (!agentTimer) agentTimer = setInterval(() => pollAgents().catch(() => {}), 5000);
  return { ok: true, answer: 'An agent is on it: ' + res.title.replace(/^Agent · /, '') + '. I will tell you when it is done; carry on.' };
}
async function pollAgents() {
  if (!worldWin) return;
  for (const [id, a] of agents) {
    if (a.state !== 'working' || a.local) continue;
    const st = await worldWin.webContents.executeJavaScript(`window.AssimilisWorld.agentStatus(${JSON.stringify(id)})`, true).catch(() => null);
    if (!st || !st.ok) continue;
    if (!st.busy) {
      a.state = st.failed ? 'failed' : 'done'; a.report = st.report || '(no report)';
      notify('Agent ' + (a.state === 'done' ? 'finished' : 'stopped') + ': ' + a.title);
      logAction({ agent: a.title, result: a.state });
    } else if (Date.now() - a.started > 30 * 60 * 1000) {          // 30 minutes at most
      await worldWin.webContents.executeJavaScript(`window.AssimilisWorld.stopAgent(${JSON.stringify(id)})`, true).catch(() => {});
      a.state = 'failed'; a.report = 'Stopped after 30 minutes.';
    }
  }
  for (const [id, a] of agents) if (a.state !== 'working' && Date.now() - a.started > 2 * 60 * 60 * 1000) agents.delete(id);
  if (![...agents.values()].some((a) => a.state === 'working')) { clearInterval(agentTimer); agentTimer = null; }
  agentRows();
}
ipcMain.on('assimilis:agent-open', (e, id) => {
  if (!fromLocal(e)) return;
  const a = agents.get(String(id));
  if (!a) return;
  if (a.state === 'working' && a.local) return;
  if (a.state === 'working') { worldWin && worldWin.webContents.executeJavaScript(`window.AssimilisWorld.stopAgent(${JSON.stringify(String(id))})`, true).catch(() => {}); return; }
  const parsed = cards.extractCards(a.report);
  showOnScreen({ cards: [{ type: 'note', title: 'agent · ' + a.title.slice(0, 24), text: parsed.text.slice(0, 400), icon: a.state === 'done' ? '✅' : '⚠️' }].concat(parsed.cards), caption: cards.firstSentence(parsed.text), text: parsed.text }, false);
  agents.delete(String(id)); agentRows();
});

// ---------- On-screen explanations (cards, caption, speech bubble, pointing) ----------
function createOverlay() {
  const area = screen.getPrimaryDisplay().workArea;
  overlayWin = new BrowserWindow({
    x: area.x, y: area.y, width: area.width, height: area.height, transparent: true, frame: false, resizable: false,
    movable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, show: false,
    backgroundColor: '#00000000', title: 'Assimilis overlay',
    webPreferences: Object.assign(localPrefs(), { autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false })
  });
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.setIgnoreMouseEvents(true, { forward: true });           // click-through, except over cards (renderer)
  applyContentProtection();
  overlayWin.loadFile(path.join(APP_DIR, 'overlay.html'));
  overlayWin.once('ready-to-show', () => overlayWin.showInactive());
  overlayWin.on('closed', () => { overlayWin = null; });
}
// The overlay covers the screen you are working on (for answers); "doing things" always uses the main screen.
function overlayOnDisplay(d) {
  if (!overlayWin || !d) return;
  const a = d.workArea, b = overlayWin.getBounds();
  if (a.x !== b.x || a.y !== b.y || a.width !== b.width || a.height !== b.height) overlayWin.setBounds(a);
}
// What is on the screen now, with short ids the agent can use to change it ("make that red").
let onScreen = [], screenN = 0;
function tagForScreen(list) {
  for (const c of (list || [])) {
    if (c.type === 'edit') { if (c.remove) onScreen = onScreen.filter((x) => !x.startsWith(c.target + ' ')); continue; }
    if (c.type === 'point') continue;
    c.k = 'k' + (++screenN);
    onScreen.push(c.k + ' ' + c.type + (c.kind ? ' ' + c.kind : '') + (c.title ? ' "' + String(c.title).slice(0, 30) + '"' : c.text ? ' "' + String(c.text).slice(0, 30) + '"' : ''));
  }
  onScreen = onScreen.slice(-14);
  return list;
}
function onScreenNote() { return onScreen.length ? '\nON SCREEN now: ' + onScreen.join('; ') + '.' : ''; }
function showOnScreen(parsed, speakIt) {
  jarvisActive();
  if (parsed && parsed.cards) tagForScreen(parsed.cards);
  if (settings.visualPanels === false && parsed && parsed.cards) parsed = Object.assign({}, parsed, { cards: parsed.cards.filter((c) => c.type === 'point' || c.type === 'reminders') });
  if (!overlayWin) createOverlay();
  const cursor = screen.getCursorScreenPoint();
  overlayOnDisplay(handsRunning ? screen.getPrimaryDisplay() : screen.getDisplayNearestPoint(cursor));
  const send = () => {
    const area = overlayWin.getBounds();
    let buddy = null;
    if (buddyWin && buddyWin.isVisible()) { const b = buddyWin.getBounds(); buddy = { x: b.x - area.x, y: b.y - area.y, width: b.width, height: b.height }; }
    const ob = overlayWin.getBounds();
    overlayWin.webContents.send('overlay:show', {
      side: cursor.x - ob.x < ob.width / 2 ? 'right' : 'left',
      cards: parsed.cards, caption: parsed.caption, bubble: cards.firstSentence(parsed.text), buddy,
      speak: false
    });
    if (speakIt && parsed.text) speakOut(parsed.text).catch(() => {});
  };
  if (overlayWin.webContents.isLoading()) overlayWin.webContents.once('did-finish-load', send); else send();
}
// ---------- Ask about an area: drag a box on the screen, then ask (or just press Enter: "explain this") ----------
function pickArea() {
  if (!overlayWin) createOverlay();
  const go = () => { overlayWin.setIgnoreMouseEvents(false); overlayWin.webContents.send('overlay:pick'); };
  if (overlayWin.webContents.isLoading()) overlayWin.webContents.once('did-finish-load', go); else go();
}
// A part of the screen as a JPEG data URL. rect is in overlay coordinates (screen points from its top-left).
async function cropScreen(rect) {
  const d = screen.getPrimaryDisplay();
  const o = overlayWin.getBounds();
  const scale = d.scaleFactor || 1;
  const hidden = [];
  for (const w of [overlayWin, buddyWin, quickWin]) if (w && w.isVisible()) { w.hide(); hidden.push(w); }
  if (hidden.length) await sleep(150);
  try {
    const size = { width: Math.round(d.size.width * scale), height: Math.round(d.size.height * scale) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const src = sources.find((x) => String(x.display_id) === String(d.id)) || sources[0];
    if (!src) return null;
    const img = src.thumbnail;
    const k = img.getSize().width / d.size.width;               // screenshot pixels per screen point
    const crop = img.crop({ x: Math.max(0, Math.round((o.x - d.bounds.x + rect.x) * k)), y: Math.max(0, Math.round((o.y - d.bounds.y + rect.y) * k)), width: Math.round(rect.w * k), height: Math.round(rect.h * k) });
    const small = crop.getSize().width > 1400 ? crop.resize({ width: 1400 }) : crop;
    return 'data:image/jpeg;base64,' + small.toJPEG(80).toString('base64');
  } finally { for (const w of hidden) w.showInactive(); }
}
async function areaPicked(rect) {
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  if (!rect || !(rect.w >= 8 && rect.h >= 8)) return;          // cancelled or a stray click
  pendingArea = await cropScreen(rect);
  if (pendingArea) showQuick(false, { area: true });
}

// ---------- Everyday helper: reminders that pop up in character, focus mode, a morning briefing ----------
const remindersFile = () => path.join(app.getPath('userData'), 'reminders.json');
function loadReminders() { try { return (JSON.parse(fs.readFileSync(remindersFile(), 'utf8')) || []).map((r) => helper.cleanReminder(r, Date.now())).filter(Boolean); } catch (_) { return []; } }
function saveReminders(list) { try { fs.writeFileSync(remindersFile() + '.tmp', JSON.stringify(list)); fs.renameSync(remindersFile() + '.tmp', remindersFile()); } catch (_) {} }
function remindersCard(list, title) {
  const fmt = (t) => { const d = new Date(t), now = new Date(); const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? 'today ' + time : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time; };
  const items = list.filter((r) => !r.done).sort((a, b) => a.at - b.at).slice(0, 8).map((r) => ({ text: r.text + (r.repeat ? ' (' + r.repeat + ')' : ''), due: fmt(r.at), done: false }));
  return items.length ? { type: 'reminders', title: title || 'reminders', items } : { type: 'note', title: title || 'reminders', text: 'No reminders. Say "remind me in 20 minutes to…".', icon: '⏰' };
}
// The agent's "remind" cards become reminders on this computer.
function takeReminderCards(parsed) {
  const add = parsed.cards.filter((c) => c.type === 'remind');
  if (!add.length) return;
  parsed.cards = parsed.cards.filter((c) => c.type !== 'remind');
  const list = loadReminders();
  for (const c of add) { const r = helper.cleanReminder({ text: c.text, at: c.when, repeat: c.repeat }, Date.now()); if (r) list.push(r); }
  saveReminders(list);
  parsed.cards.unshift(remindersCard(list, 'reminder set'));
}
let lastFired = null;
async function reminderTick() {
  const { due, list } = helper.takeDue(loadReminders(), Date.now());
  if (!due.length) return;
  saveReminders(list);
  for (const r of due) {
    lastFired = { text: r.text, at: Date.now() };
    mood('surprised', 2500);
    notify('Reminder: ' + r.text);
    logAction({ reminder: r.text });
    showOnScreen({ cards: [remindersCard(list, 'reminder')], caption: '⏰ ' + r.text, text: 'Reminder: ' + r.text }, true);
  }
}
// Focus mode: checks the front window every 20 s; after two distracting checks in a row it nudges (at most every 3 min).
let focus = null;
async function frontWindow() {
  try {
    if (process.platform === 'win32') { const a = uia.args(true); const d = uia.parse(await runFile(a.file, a.args, a.env)); return d ? { app: d.app, title: d.title } : null; }
    if (process.platform === 'darwin') { const [appName, title] = String(await runFile('osascript', uia.MAC_FRONT_TITLE)).trim().split('|'); return { app: appName, title: title || '' }; }
  } catch (_) {}
  return null;
}
function startFocus(f) {
  stopFocus(true);
  focus = { until: Date.now() + f.minutes * 60000, task: f.task, hits: 0, lastNudge: 0 };
  focus.timer = setInterval(async () => {
    if (!focus) return;
    const left = Math.round((focus.until - Date.now()) / 60000);
    if (left <= 0) { const t = focus.task; stopFocus(true); mood('happy', 3000); showOnScreen({ cards: [], caption: 'Focus time is up' + (t ? ' (' + t + ')' : '') + '. Well done!', text: 'Focus time is up. Well done!' }, true); return; }
    const w = await frontWindow();
    if (w && helper.isDistracting(w.app, w.title, focus.task)) focus.hits++; else focus.hits = 0;
    if (focus.hits >= 2 && Date.now() - focus.lastNudge > 180000) {
      focus.lastNudge = Date.now();
      mood('concerned', 4000);
      showOnScreen({ cards: [], caption: 'Back to it? ' + left + ' min left' + (focus.task ? ' on ' + focus.task : '') + '.', text: 'Back to it? ' + left + ' minutes left.' }, true);
    }
  }, 20000);
}
function stopFocus(quiet) { if (focus) { clearInterval(focus.timer); focus = null; if (!quiet) showOnScreen({ cards: [], caption: 'Focus mode is off.', text: '' }, false); } }
// Things the desktop answers itself, without the agent: reminders list, focus mode.
function localAnswer(text) {
  const t = hands.stripCall(text);
  const snooze = helper.parseSnooze(t);
  if (snooze && lastFired && Date.now() - lastFired.at < 60 * 60 * 1000) {
    const list = loadReminders();
    const r = helper.cleanReminder({ text: lastFired.text, at: Date.now() + snooze * 60000 }, Date.now());
    if (r) { list.push(r); saveReminders(list); }
    lastFired = null;
    showOnScreen({ cards: [], caption: 'Snoozed for ' + snooze + ' min: ' + r.text, text: '' }, false);
    return { ok: true, answer: 'Snoozed for ' + snooze + ' minutes.' };
  }
  if (/^(check|test) (my |the )?(setup|set ?up|everything)\b/i.test(t)) { checkSetup().catch(() => {}); return { ok: true, answer: 'Checking your setup now.' }; }
  if (/^(show|what are) (me )?(my |the |your )?(shortcuts|keyboard shortcuts|hotkeys)\b/i.test(t)) { showShortcuts(); return { ok: true, answer: 'Here are your shortcuts.' }; }
  if (/^(new conversation|start over|new chat|clear (the )?(chat|conversation))\b/i.test(t)) { chatHistory.clear(); saveChat(); clearFloatingChat(); showOnScreen({ cards: [], caption: 'New conversation.', text: '' }, false); return { ok: true, answer: 'New conversation.', cleared: true }; }
  if (/^(what do you (remember|know) about me|show (me )?(your|my) memor(y|ies))\b/i.test(t)) {
    const mem = loadMemory();
    showOnScreen({ cards: [mem.length ? { type: 'list', title: 'what I remember', items: mem.slice(-8).map((m) => m.text) } : { type: 'note', title: 'memory', text: 'Nothing yet. Say "remember that…".', icon: '🧠' }], caption: mem.length + ' thing(s) remembered on this computer.', text: '' }, false);
    return { ok: true, answer: mem.length + ' thing(s) remembered.' };
  }
  if (/^forget (everything|all)( you (know|remember))?( about me)?\b/i.test(t)) { saveMemory([]); showOnScreen({ cards: [], caption: 'Forgotten. My memory on this computer is empty.', text: '' }, false); return { ok: true, answer: 'Forgotten.' }; }
  const rem = t.match(/^remember (that )?(.{3,200})$/i);
  if (rem && !/\b(to|me to)\b.*\b(at|in|tomorrow|tonight)\b/i.test(rem[2])) {
    saveMemory(loadMemory().concat([{ text: rem[2].replace(/[.!]+$/, ''), at: Date.now() }]));
    mood('happy', 1500); showOnScreen({ cards: [], caption: 'Noted: ' + rem[2].slice(0, 120), text: 'Noted.' }, false);
    return { ok: true, answer: 'Noted.' };
  }
  if (helper.isRemindersQuestion(text)) { const list = loadReminders(); showOnScreen({ cards: [remindersCard(list)], caption: 'Your reminders.', text: '' }, false); return { ok: true, answer: list.filter((r) => !r.done).length + ' reminder(s).' }; }
  const f = helper.parseFocus(text);
  if (f && f.stop) { stopFocus(false); return { ok: true, answer: 'Focus mode is off.' }; }
  if (f) { startFocus(f); mood('determined', 3000); showOnScreen({ cards: [], caption: 'Focus for ' + f.minutes + ' min' + (f.task ? ' on ' + f.task : '') + '. I will nudge you if you drift.', text: '' }, false); return { ok: true, answer: 'Focus mode on for ' + f.minutes + ' minutes.' }; }
  return null;
}

// ---------- Natural voice: server speech in short pieces, an instant short reply, the PC's voice as backup ----------
let speakGen = 0, lastTtsAt = 0, fillerCache = [], fillerN = 0;
// What happened to the voice last time, in plain words (Tray > Test sound shows it).
const voiceState = { server: '', api: '', played: '', pc: '' };
async function ttsUrl(text) {
  const wait = voice.waitBefore(lastTtsAt, Date.now());
  if (wait) await sleep(wait);
  lastTtsAt = Date.now();
  const persona = brainLib.personaOf(settings.voicePersona);
  const premium = brainLib.premiumVoice(keys(), settings.voicePersona, text, settings.fishVoice);   // a Fish Audio or ElevenLabs key: the owner's chosen voice
  if (premium) {
    try {
      const res = await net.fetch(premium.url, premium.init);
      if (res.ok) { voiceState.api = 'ok'; return 'data:audio/mpeg;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64'); }
      voiceState.api = 'the voice service said HTTP ' + res.status + (res.status === 401 ? ' (check the key)' : res.status === 402 ? ' (out of credit)' : '');
    } catch (e) { voiceState.api = 'the voice service failed: ' + String((e && e.message) || e).slice(0, 100); }
  }
  if (!brainIsLocal() && worldWin) {
    try {
      const url = await worldWin.webContents.executeJavaScript(`window.AssimilisWorld && window.AssimilisWorld.tts ? window.AssimilisWorld.tts(${JSON.stringify(text)}, ${JSON.stringify({ voice: persona.neural, rate: persona.rate || '', pitch: persona.pitch || '' })}) : ''`, true);
      voiceState.server = url ? 'ok' : 'The World page did not give a voice (sign in to the World window).';
      if (url) return url;
    } catch (e) {
      const m = String((e && e.message) || e);
      voiceState.server = /503/.test(m) ? 'The server has no natural voice installed yet (VPS step 13: pip install edge-tts).'
        : /401|403/.test(m) ? 'Not signed in: open the World window (tray) and sign in.' : 'The server voice failed: ' + m.slice(0, 120);
    }
  } else voiceState.server = 'no server (this computer\'s own brain)';
  const req = brainLib.voiceFor(settings.local, keys(), settings.voicePersona, text, '');   // an OpenAI key
  if (!req) { voiceState.api = 'no voice key (add an ElevenLabs or OpenAI key in Settings for a natural voice)'; throw new Error('no natural voice'); }
  const res = await net.fetch(req.url, req.init);
  if (!res.ok) { voiceState.api = 'the voice service said HTTP ' + res.status; throw new Error('voice HTTP ' + res.status); }
  voiceState.api = 'ok';
  return 'data:audio/mpeg;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64');
}
// Tray > Test sound: speaks, then shows what worked and what to fix.
async function testSound() {
  voiceState.played = ''; voiceState.pc = ''; voiceState.server = ''; voiceState.api = '';
  mood('happy', 3000);
  await speakOut('Hello! This is Assimilis. If you can hear me, the sound works.');
  await sleep(6000);
  const items = [];
  items.push('Natural voice from your server: ' + (voiceState.server === 'ok' ? 'working ✓' : (voiceState.server || 'not tried (World window not open)')));
  if (voiceState.api) items.push('Voice from a key (ElevenLabs/OpenAI): ' + (voiceState.api === 'ok' ? 'working ✓' : voiceState.api));
  items.push('Playing on this computer: ' + (voiceState.played === 'ok' ? 'working ✓' : voiceState.played ? voiceState.played : voiceState.pc ? 'used the PC voice instead' : 'nothing played'));
  if (voiceState.pc) items.push('PC backup voice: ' + voiceState.pc);
  items.push('Typed questions are read aloud: ' + (settings.speakAll ? 'yes' : 'no (Tray > Read every answer aloud)'));
  items.push('Still silent? Check the volume mixer: "Assimilis" must not be muted, and the right speakers are chosen.');
  showOnScreen({ cards: [{ type: 'list', title: 'sound check', items }], caption: 'Sound check', text: '' }, false);
}
// The PC's own voice, as close to the chosen persona as this computer has (e.g. Microsoft George for Jarvis UK).
function pcSay(text) { const pc = brainLib.personaOf(settings.voicePersona).pc || {}; return { text, lang: pc.lang || 'en-GB', names: pc.names ? pc.names.source : '' }; }
function hush() { speakGen++; overlaySend('voice:hush', null); }
async function speakOut(text) {
  const parts = voice.chunks(cards.speakable(text));
  if (!parts.length) return;
  const gen = ++speakGen;
  overlaySend('voice:hush', null);
  for (let i = 0; i < parts.length; i++) {
    if (gen !== speakGen) return;                               // a newer answer or Esc
    let url = '';
    try { url = await ttsUrl(parts[i]); } catch (_) { url = ''; }
    if (gen !== speakGen) return;
    if (!url) { overlaySend('voice:say', pcSay(parts.slice(i).join(' '))); return; }   // the PC's own voice for the rest
    overlaySend('voice:play', { url, text: parts[i] });
  }
}
// An instant short reply while Assimilis thinks (cached natural clips, or the PC's voice).
async function sayFiller() {
  const line = voice.filler(fillerN++);
  const hit = fillerCache.find((f) => f.text === line);
  if (hit) overlaySend('voice:play', { url: hit.url, text: line }); else overlaySend('voice:say', pcSay(line));
  if (!hit && fillerCache.length < voice.FILLERS.length) {
    ttsUrl(line).then((url) => { if (url) fillerCache.push({ text: line, url }); }).catch(() => {});
  }
}

function clearScreen() { onScreen = []; if (overlayWin) overlayWin.webContents.send('overlay:clear'); }

async function stopAsking() {
  if (localAbort) { try { localAbort.abort(); } catch (_) {} localAbort = null; }
  if (!worldWin) return false;
  try { await worldWin.webContents.executeJavaScript('window.AssimilisWorld && window.AssimilisWorld.stopAsking && window.AssimilisWorld.stopAsking()', true); } catch (_) {}
  return true;
}

async function transcribe(b64, mime) {
  if (typeof b64 !== 'string' || b64.length > 34 * 1024 * 1024 || !/^[A-Za-z0-9+/=]*$/.test(b64)) return { ok: false, error: 'That recording could not be used.' };
  const type = /^audio\/[a-z0-9.+-]+(;\s*codecs=[a-z0-9.,+-]+)?$/i.test(String(mime || '')) ? String(mime) : 'audio/webm';
  let lastErr = '';
  if (!brainIsLocal()) {
    const ready = await worldReady(localUsable() ? 12000 : 30000);
    if (ready.ok) {
      for (let attempt = 0; attempt < 2; attempt++) {          // one quick retry: a busy server is the usual cause
        try {
          const text = await worldWin.webContents.executeJavaScript(`window.AssimilisWorld.transcribeAudio(${JSON.stringify(b64)}, ${JSON.stringify(type)})`, true);
          return { ok: true, text: String(text || '') };
        } catch (e) { lastErr = (e && e.message) || String(e); await sleep(600); }
      }
    } else lastErr = ready.error;
  }
  const ears = brainLib.earsFor(settings.local, keys());
  if (ears) {
    try {
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(b64, 'base64')], { type }), 'speech.' + (/ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm'));
      form.append('model', ears.model);
      const res = await net.fetch(ears.base + '/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + ears.key }, body: form });
      const json = await res.json().catch(() => null);
      if (res.ok && json) return { ok: true, text: String(json.text || '') };
      lastErr = 'HTTP ' + res.status + ' ' + String((json && json.error && (json.error.message || json.error)) || '');
    } catch (e) { lastErr = (e && e.message) || String(e); }
  }
  return { ok: false, error: core.friendlyError(lastErr || 'No speech-to-text: set your server, or add an OpenAI or Groq key in Settings.', 'voice (speech to text)') };
}

function notify(text, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: 'Assimilis', body: text.replace(/\s+/g, ' ').slice(0, 240), icon: iconPath(), silent: false });
  n.on('click', () => (typeof onClick === 'function' ? onClick() : showQuick(false)));
  n.show();
}

// ---------- The floating chat ----------
function createQuick() {
  quickWin = new BrowserWindow({
    width: 440, height: 420, show: false, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true,
    transparent: true, backgroundColor: '#00000000', hasShadow: true, title: 'Assimilis Chat', webPreferences: localPrefs()
  });
  applyContentProtection();
  quickWin.loadFile(path.join(APP_DIR, 'quick.html'));
  // Dragged by its top bar: remember where (its left edge and bottom, so a long answer grows upwards).
  quickWin.on('moved', () => {
    if (!quickWin || Date.now() - quickMovedByUs < 600) return;     // our own placing is not a drag
    const [x, y] = quickWin.getPosition(); const [, h] = quickWin.getSize();
    quickBottom = y + h;
    settings.quickAnchor = { x, bottom: quickBottom }; save();
  });
  quickWin.on('closed', () => { quickWin = null; });
}
function showQuick(listen, extra) {
  jarvisActive();
  if (!settings.origin && !localUsable() && !brainIsHere()) { showSetup(); return; }
  if (!quickWin) createQuick();
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  const [w, h] = quickWin.getSize();
  const p = core.quickBoxPlace(settings.quickAnchor, cursor, w, h, area);
  quickMovedByUs = Date.now();
  quickWin.setPosition(p.x, p.y, false);
  quickBottom = p.y + h;
  quickWin.show(); quickWin.focus();
  const openPayload = Object.assign({ listen: !!listen }, extra || {});
  if (quickWin.webContents.isLoading()) quickWin.webContents.once('did-finish-load', () => { if (quickWin && !quickWin.isDestroyed()) quickWin.webContents.send('quick:open', openPayload); });
  else quickWin.webContents.send('quick:open', openPayload);
  buddySay('buddy:react', 'listen');
}

// ---------- First start: where is Assimilis? ----------
function showSetup() {
  if (setupWin) { setupWin.show(); setupWin.focus(); return; }
  setupWin = new BrowserWindow({
    width: 560, height: 780, resizable: true, title: 'Assimilis settings', backgroundColor: '#121820', icon: iconPath(),
    autoHideMenuBar: true, webPreferences: localPrefs()
  });
  setupWin.loadFile(path.join(APP_DIR, 'setup.html'));
  setupWin.on('closed', () => { setupWin = null; });
}

// Check my setup: every ability, tested on this computer, with the fix for each one that fails.
async function checkSetup() {
  const rows = [];
  const ok = (what, good, detail, fix) => rows.push([(good ? '✓ ' : '✗ ') + what, good ? (detail || 'working') : (fix || detail || 'not working')]);
  showOnScreen({ cards: [], caption: 'Checking your setup…', text: '' }, false);
  mood('determined', 6000);
  // The brain
  const ready = await brainReady().catch((e) => ({ ok: false, error: String(e) }));
  ok('Brain', ready.ok, brainIsHere() ? 'Assimilis on this computer' : ready.local ? brainName() : 'your server', ready.error || 'Settings > Brain: choose one and add a key');
  if (hereAvailable()) ok('Assimilis here', hereState === 'running', 'running', hereState === 'failed' ? 'did not start: Tray > Save diagnostics and send it' : hereState);
  // Seeing the screen
  const shot = await screenshot().catch(() => null);
  ok('Seeing the screen', !!(shot && shot.url && shot.url.length > 2000), shot ? shot.w + '×' + shot.h : '', process.platform === 'darwin' ? 'System Settings > Privacy > Screen Recording: turn on Assimilis' : 'screen capture failed');
  // Reading buttons in other apps
  if (process.platform === 'win32' || process.platform === 'darwin') {
    const ui = await readControls();
    ok('Reading buttons in apps', !!(ui && ui.controls && ui.controls.length), ui ? ui.controls.length + ' controls in ' + (ui.app || 'the front app') : '', process.platform === 'darwin' ? 'System Settings > Privacy > Accessibility: turn on Assimilis' : 'UI Automation did not answer (PowerShell blocked?)');
  } else ok('Reading buttons in apps', false, '', 'not available on Linux');
  // Reading words on the screen (Windows OCR)
  if (process.platform === 'win32' && shot) {
    const f = path.join(app.getPath('temp'), 'assimilis-check-' + Date.now() + '.jpg');
    fs.writeFileSync(f, Buffer.from(shot.url.split(',')[1], 'base64'));
    let words = null;
    try { const a = ocr.args(f); words = ocr.parse(await runFile(a.file, a.args, a.env)); } catch (_) {} finally { try { fs.unlinkSync(f); } catch (_) {} }
    ok('Reading words on screen (OCR)', !!(words && words.length), words ? words.length + ' words found' : '', 'Windows Settings > Time & language > Language: add the English language pack (it includes OCR)');
  }
  // Hold-to-talk key hook, microphone, shortcuts
  ok('Hold ' + talkChordLabel() + ' to talk', !!talkHook || settings.talkHold === false, settings.talkHold === false ? 'turned off' : 'listening for the keys', 'the key hook could not load: use the talk shortcut instead');
  let mic = '';
  try { mic = (process.platform === 'win32' || process.platform === 'darwin') ? systemPreferences.getMediaAccessStatus('microphone') : 'granted'; } catch (_) { mic = 'unknown'; }
  ok('Microphone', mic === 'granted' || mic === 'unknown', mic, process.platform === 'win32' ? 'Windows Settings > Privacy & security > Microphone: let desktop apps use it' : 'System Settings > Privacy > Microphone: turn on Assimilis');
  const reg = registerShortcuts();
  ok('Shortcuts', !reg.failed.length, Object.keys(reg.keys).length + ' registered', 'taken by another app: ' + reg.failed.join(', ') + ' (change them in Settings)');
  // Voice
  let voiceOk = false, voiceDetail = '';
  try { voiceOk = !!(await ttsUrl('Check.')); voiceDetail = voiceState.server === 'ok' ? 'natural voice from Assimilis' : voiceState.api === 'ok' ? 'voice from your key' : ''; } catch (_) {}
  ok('Natural voice', voiceOk, voiceDetail, (voiceState.server && voiceState.server !== 'ok' ? voiceState.server + '. ' : '') + 'Your PC voice is used meanwhile (Tray > Test sound).');
  // Updates and the link
  ok('Updates', updateState.state !== 'failed' && updateState.state !== 'unreachable', updateState.state === 'idle' ? 'checks after start-up' : updateState.state, 'could not reach the update page');
  ok('Link to your devices', !settings.origin || /linked/.test(linkStatus || ''), linkStatus || 'no server address set', linkStatus || 'add a Device Token in Settings (from World Settings > Devices)');
  ok('Full Auto', true, fullAuto() ? 'ON: everything runs without asking' : 'off (Settings > FULL AUTO)');
  const bad = rows.filter((r) => r[0].startsWith('✗')).length;
  showOnScreen({ cards: [{ type: 'table', title: 'setup check', columns: ['ability', 'result / fix'], rows: rows.slice(0, 8) }].concat(rows.length > 8 ? [{ type: 'table', title: 'setup check (more)', columns: ['ability', 'result / fix'], rows: rows.slice(8) }] : []),
    caption: bad ? bad + ' thing(s) need a fix: see the cards.' : 'Everything works on this computer.', text: bad ? bad + ' things need a fix.' : 'Everything works on this computer.' }, false);
  mood(bad ? 'concerned' : 'happy', 3000);
  logAction({ setupCheck: rows.map((r) => r[0]) });
  return rows;
}

// Open at login (installed copies only).
function applyLogin() { if (app.isPackaged && process.platform !== 'linux') { try { app.setLoginItemSettings({ openAtLogin: settings.openAtLogin !== false }); } catch (_) {} } }
// One scrubbed text file in Downloads for a bug report: versions, settings without keys, recent actions without
// personal paths or emails.
async function saveDiagnostics() {
  const home = os.homedir();
  const scrub = (v) => String(v).split(home).join('~').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>').replace(/\b(sk|xi|fa|gsk|pk)[-_][A-Za-z0-9_-]{10,}/g, '<key>');
  let log = '';
  try { log = fs.readFileSync(path.join(app.getPath('userData'), 'actions.log'), 'utf8').split('\n').slice(-300).join('\n'); } catch (_) {}
  const k = keys();
  const view = Object.assign({}, settings, { keysSet: { main: !!k.main, openai: !!k.openai, elevenlabs: !!k.elevenlabs, fish: !!k.fish, deviceToken: !!k.deviceToken } });
  const text = ['Assimilis Desktop diagnostics', 'version ' + app.getVersion() + ', electron ' + process.versions.electron + ', ' + process.platform + ' ' + os.release() + ' ' + process.arch,
    'brain: ' + (brainIsLocal() ? 'this computer (' + brainName() + ')' : 'server'), 'voice: ' + JSON.stringify(voiceState), 'update: ' + JSON.stringify(updateState),
    'assimilis here: ' + (hereAvailable() ? hereState : 'not bundled'), '', 'settings:', JSON.stringify(view, null, 2), '', 'recent actions:', log,
    '', 'assimilis server log (last lines):', (() => { try { return fs.readFileSync(path.join(app.getPath('userData'), 'assimilis', 'server.log'), 'utf8').split('\n').slice(-120).join('\n'); } catch (_) { return '(none)'; } })()].map(scrub).join('\n');
  const file = path.join(app.getPath('downloads'), 'assimilis-diagnostics-' + new Date().toISOString().slice(0, 10) + '.txt');
  fs.writeFileSync(file, text);
  shell.showItemInFolder(file);
  notify('Diagnostics saved to Downloads (no keys, emails or personal paths).');
  return file;
}

// ---------- The first-run guide ----------
function showWelcome() {
  if (welcomeWin) { welcomeWin.show(); welcomeWin.focus(); return; }
  welcomeWin = new BrowserWindow({
    width: 500, height: 640, resizable: true, title: 'Welcome to Assimilis', backgroundColor: '#121820', icon: iconPath(),
    autoHideMenuBar: true, webPreferences: localPrefs()
  });
  welcomeWin.loadFile(path.join(APP_DIR, 'welcome.html'));
  welcomeWin.on('closed', () => { welcomeWin = null; if (!settings.welcomed) { settings.welcomed = true; save(); } });
}
function macPerms() {
  if (process.platform !== 'darwin') return {};
  const st = (k) => { try { return systemPreferences.getMediaAccessStatus(k); } catch (_) { return ''; } };
  let ax = ''; try { ax = systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied'; } catch (_) {}
  return { screen: st('screen'), microphone: st('microphone'), accessibility: ax };
}
const MAC_PANES = {
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
};
// The demo answer the guide draws on the screen: the same cards a real answer uses.
function tourPayload() {
  return {
    caption: 'This is how I explain things: short words, and pictures right on your screen.',
    text: 'This is how I explain things. Short words, and pictures right on your screen.',
    cards: [
      { type: 'timeline', title: 'how a question goes', steps: [{ label: 'You ask', note: 'type, talk, or circle' }, { label: 'I look', note: 'at your screen if it helps' }, { label: 'I explain', note: 'words and cards' }, { label: 'I do it', note: 'with your OK' }] },
      { type: 'note', title: 'tip', text: 'Hold ' + talkChordLabel() + ' and draw a circle round anything while you talk: I will know what you mean.', icon: '✍️' },
      { type: 'list', title: 'try saying', items: ['explain this chart', 'remind me at 5pm to call Sam', 'focus for 45 minutes on my essay', 'open Spotify and play my liked songs'] },
      { type: 'mark', kind: 'spotlight', x: 0.35, y: 0.35, w: 0.3, h: 0.3, text: 'I can draw here' }
    ]
  };
}

// The phone kill switch (DAOP 6.4): one click stops the agent on every paired phone; only the phone undoes it.
async function stopPhones() {
  const req = link.phoneStopRequest(core.normaliseOrigin(settings.origin), keys().deviceToken);
  if (!req) { notify('Link this computer first: add a Device Token in Settings, then Tray > Link this PC now.'); return; }
  let status = 0, json = null;
  try { const res = await net.fetch(req.url, req.init); status = res.status; json = await res.json().catch(() => null); } catch (_) {}
  notify(link.phoneStopMessage(status, json));
}

// ---------- Tray ----------
function refreshTray() {
  if (!tray) return;
  const sizes = Object.keys(core.SIZES).map((name) => ({
    label: name[0].toUpperCase() + name.slice(1), type: 'radio', checked: settings.size === name, click: () => setSize(name)
  }));
  const keys = core.effectiveShortcuts(settings);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Assimilis World', accelerator: keys.world, click: showWorld },
    { label: 'Chat…', accelerator: keys.ask, click: () => showQuick(false) },
    { label: 'Talk…', accelerator: keys.talk, click: () => showQuick(true) },
    { label: 'Assimilis here: ' + (brainIsHere() ? hereState : 'off'), enabled: false, visible: hereAvailable() },
    { label: 'Settings (brain, voice, shortcuts)…', accelerator: keys.panel, click: showSetup },
    { type: 'separator' },
    {
      label: 'Character & screen',
      submenu: [
        { label: 'Show the character', type: 'checkbox', checked: settings.visible, accelerator: keys.buddy, click: (i) => setBuddyVisible(i.checked) },
        { label: 'Follow the cursor', type: 'checkbox', checked: settings.follow, click: (i) => setFollow(i.checked) },
        { label: 'Size', submenu: sizes },
        { label: 'Look (and voice)', submenu: [['classic', 'Classic eye · Assimilis UK'], ['orb', 'Glowing orb · Sonia'], ['pixel', 'Pixel eye · Assimilis US']].map(([id, label]) => ({ label, type: 'radio', checked: (settings.look || 'classic') === id, click: () => setLook(id) })) },
        { type: 'separator' },
        { label: 'Ask about an area of the screen…', accelerator: keys.area, click: pickArea },
        { label: 'Clear the screen (cards and caption)', click: clearScreen },
        { label: 'Hide Assimilis when idle', type: 'checkbox', checked: !!settings.autoHide, click: (i) => { settings.autoHide = i.checked; save(); if (!i.checked) jarvisActive(); } }
      ]
    },
    {
      label: 'Hands & safety',
      submenu: [
        { label: 'FULL AUTO (everything runs without asking)', type: 'checkbox', checked: fullAuto(), click: (i) => setFullAuto(i.checked).catch(() => {}) },
        { label: 'Stop what Assimilis is doing', accelerator: keys.stop, click: stopHands },
        { label: 'Stop the agent on my phones', click: () => stopPhones().catch(() => {}) },
        { type: 'separator' },
        { label: 'Doing things: ask before each round', type: 'radio', checked: settings.handsMode === 'ask', click: () => { settings.handsMode = 'ask'; save(); refreshTray(); } },
        { label: 'Doing things: Auto (risky steps still ask)', type: 'radio', checked: settings.handsMode !== 'ask', click: () => { settings.handsMode = 'auto'; save(); refreshTray(); } },
        { label: 'Forget allowed apps' + ((settings.allowApps || []).length ? ' (' + settings.allowApps.join(', ') + ')' : ''), enabled: !!(settings.allowApps || []).length, click: () => { settings.allowApps = []; save(); refreshTray(); } },
        { label: 'What Assimilis did on this computer', click: () => { const f = path.join(app.getPath('userData'), 'actions.log'); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); shell.openPath(f); } }
      ]
    },
    {
      label: 'Voice & hearing',
      submenu: [
        { label: 'Hold ' + talkChordLabel() + ' to talk (tap for hands-free)', type: 'checkbox', checked: settings.talkHold !== false, click: (i) => { settings.talkHold = i.checked; save(); if (i.checked) startTalkHook(); else stopTalkHook(); refreshTray(); } },
        { label: 'Voice typing: what you say is typed where your cursor is', type: 'checkbox', checked: !!settings.voiceTyping, click: (i) => { settings.voiceTyping = i.checked; save(); refreshTray(); dictationCfg(true).catch(() => {}); } },
        { label: 'Wake word: "Hey Assimilis" (offline, downloads 41 MB once)', type: 'checkbox', checked: !!settings.wakeWord, click: (i) => { settings.wakeWord = i.checked; save(); stopWake(); startWake(); refreshTray(); } },
        { label: 'Offline speech-to-text when the server cannot hear (41 MB once)', type: 'checkbox', checked: !!settings.offlineSpeech, click: (i) => { settings.offlineSpeech = i.checked; save(); stopWake(); startWake(); refreshTray(); } },
        { type: 'separator' },
        { label: 'Speak every answer', type: 'checkbox', checked: !!settings.speakAll, click: (i) => { settings.speakAll = i.checked; save(); refreshTray(); } },
        { label: 'Listen again after a question', type: 'checkbox', checked: !!settings.autoListen, click: (i) => { settings.autoListen = i.checked; save(); } },
        ...(process.platform === 'win32' || process.platform === 'darwin' ? [{ label: 'Mute other sound while I talk', type: 'checkbox', checked: !!settings.muteWhileTalking, click: (i) => { settings.muteWhileTalking = i.checked; save(); } }] : []),
        { label: 'Test sound', click: () => testSound().catch(() => {}) }
      ]
    },
    {
      label: 'Focus & help',
      submenu: [
        { label: 'Show my reminders', click: () => localAnswer('show my reminders') },
        { label: focus ? 'Stop focus mode' : 'Focus for 45 minutes', click: () => { if (focus) stopFocus(false); else localAnswer('focus for 45 minutes'); refreshTray(); } },
        { type: 'separator' },
        { label: 'Shortcuts…', accelerator: core.effectiveShortcuts(settings).help, click: () => showShortcuts() },
        { label: 'Welcome guide…', click: showWelcome }
      ]
    },
    {
      label: 'VPS & devices',
      submenu: [
        { label: linkStatus, enabled: false },
        { label: 'Link this PC now', click: () => { linkRegistered = false; linkTick().catch(() => {}); } }
      ]
    },
    { type: 'separator' },
    { label: 'Open at login', type: 'checkbox', checked: settings.openAtLogin !== false, click: (i) => { settings.openAtLogin = i.checked; save(); applyLogin(); } },
    {
      label: 'Diagnostics',
      submenu: [
        { label: 'Check my setup', click: () => checkSetup().catch(() => {}) },
        { label: 'Save diagnostics…', click: () => saveDiagnostics().catch(() => {}) }
      ]
    },
    { label: 'Updates (version ' + app.getVersion() + ')', submenu: updateMenu() },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(APP_DIR, 'brand', 'assimilis-app-icon-64.png')).resize({ width: 32, height: 32, quality: 'best' });
  tray = new Tray(img);
  tray.setToolTip('Assimilis');
  tray.on('click', showWorld);
  refreshTray();
}

// ---------- Updates: GitHub releases first, the owner's server as backup ----------
// The owner chooses how (the tray's Updates menu, lib/update.js): install automatically (as before), ask first
// (Update now, Skip this version, or Later), or only when checking by hand. Every download's SHA-512 is checked
// before it runs; on Windows it installs silently and the app restarts itself, never in the middle of an answer.
let updateState = { state: 'idle' }, updateTimer = null, updateOffered = '', updateDialog = false;
function updateFetch() {
  const ses = session.fromPartition(PARTITION);
  // GitHub needs nothing; the server mirror uses the signed-in session.
  const get = (url, via) => (via === 'server' ? ses.fetch(url, { cache: 'no-store' }) : net.fetch(url, { cache: 'no-store' }));
  const fetchJson = async (url, via) => {
    const res = await get(url, via);
    if (res.status === 401) throw new Error('signed out');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
  return { get, fetchJson };
}
function setUpdateState(st) { updateState = st; refreshTray(); }
async function checkForUpdates(byHand) {
  if (updateState.state === 'downloading' || updateState.state === 'installing') {
    if (byHand) notify(updater.statusText(updateState, app.getVersion()) + '.');
    return updateState;
  }
  if (!updater.shouldCheck(settings.updateMode, byHand)) return updateState;   // "Only when I check"
  const { fetchJson } = updateFetch();
  const found = await updater.check({ origin: settings.origin, current: app.getVersion(), platform: process.platform, arch: process.arch, fetchJson });
  setUpdateState(found);
  const action = updater.decide(found, { mode: settings.updateMode, skipped: settings.skipVersion, byHand });
  if (action === 'install') return downloadUpdate(found, byHand);
  if (action === 'offer') {
    if (byHand) return offerUpdate(found);
    if (updateOffered !== found.version) {                                     // once per version, not every 6 hours
      updateOffered = found.version;
      notify('Assimilis ' + found.version + ' is ready. Click to update or skip it, or use Updates in the tray menu.', () => offerUpdate(found).catch(() => {}));
    }
    return found;
  }
  if (byHand) {
    notify(found.state === 'current' ? 'Assimilis is up to date (' + app.getVersion() + ').'
      : found.state === 'no-file' ? 'Assimilis ' + found.version + ' is out, but there is no installer for this computer yet.'
        : 'Could not check for updates now.');
  }
  return found;
}
// Update now, Skip this version, or Later. The box also sets whether future updates install by themselves.
async function offerUpdate(found) {
  if (updateDialog || !found || found.state !== 'available') return updateState;
  if (updateState.state === 'downloading' || updateState.state === 'installing') return updateState;
  updateDialog = true;
  let r;
  try {
    r = await dialog.showMessageBox({
      type: 'info', title: 'Assimilis', noLink: true,
      message: 'Assimilis ' + found.version + ' is ready',
      detail: 'You have version ' + app.getVersion() + '. ' + (process.platform === 'win32'
        ? 'Updating installs it and restarts Assimilis by itself, after any answer in progress.'
        : 'Updating downloads it and opens the installer.'),
      buttons: ['Update now', 'Skip this version', 'Later'], defaultId: 0, cancelId: 2,
      checkboxLabel: 'Install future updates automatically', checkboxChecked: settings.updateMode === 'auto'
    });
  } finally { updateDialog = false; }
  if (r.checkboxChecked) settings.updateMode = 'auto';
  else if (settings.updateMode === 'auto') settings.updateMode = 'ask';
  if (r.response === 0) { settings.skipVersion = ''; save(); return downloadUpdate(found, true); }
  if (r.response === 1) { settings.skipVersion = found.version; save(); refreshTray(); notify('Version ' + found.version + ' is skipped. Assimilis offers the next one.'); return updateState; }
  save(); refreshTray();
  return updateState;
}
async function downloadUpdate(found, byHand) {
  const { get } = updateFetch();
  try {
    setUpdateState({ state: 'downloading', version: found.version });
    const res = await get(found.url, found.via);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if ((found.file.size && buf.length !== found.file.size) || updater.sha512Base64(buf) !== found.file.sha512) throw new Error('the download did not match its checksum');
    const dir = path.join(app.getPath('temp'), 'assimilis-update');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, found.file.name);
    fs.writeFileSync(file, buf);
    logAction({ update: found.version, via: found.via });
    installUpdate(file, found.version);
  } catch (e) {
    setUpdateState({ state: 'failed', error: String((e && e.message) || e) });
    if (byHand) notify('The update could not be downloaded: ' + updateState.error);
  }
  return updateState;
}
function installUpdate(file, version) {
  if (asking) { setTimeout(() => installUpdate(file, version), 30000); return; }   // never in the middle of an answer
  setUpdateState({ state: 'installing', version });
  if (process.platform === 'win32') {
    notify('Assimilis is updating to ' + version + '. It restarts by itself in a moment.');
    spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();   // silent install, then start again
    setTimeout(() => { quitting = true; app.quit(); }, 1500);
  } else {
    notify('Assimilis ' + version + ' is downloaded. Open it to install.');
    shell.openPath(file);
  }
}
function setUpdateMode(mode) {
  settings.updateMode = updater.cleanMode(mode); save(); refreshTray();
  if (settings.updateMode !== 'manual') checkForUpdates(false).catch(() => {});
}
// The tray's Updates submenu.
function updateMenu() {
  const st = updateState, busy = st.state === 'downloading' || st.state === 'installing';
  const items = [{ label: updater.statusText(st, app.getVersion()), enabled: false }];
  if (st.state === 'available' && !busy) {
    items.push({ label: 'Update to ' + st.version + ' now', click: () => { settings.skipVersion = ''; save(); downloadUpdate(st, true).catch(() => {}); } });
    if (settings.skipVersion !== st.version) items.push({ label: 'Skip version ' + st.version, click: () => { settings.skipVersion = st.version; save(); refreshTray(); } });
  }
  items.push({ label: 'Check for updates now', enabled: !busy, click: () => checkForUpdates(true).catch(() => {}) });
  items.push({ type: 'separator' });
  items.push({ label: 'Install updates automatically', type: 'radio', checked: settings.updateMode === 'auto', click: () => setUpdateMode('auto') });
  items.push({ label: 'Ask me before updating', type: 'radio', checked: settings.updateMode === 'ask', click: () => setUpdateMode('ask') });
  items.push({ label: 'Only when I check', type: 'radio', checked: settings.updateMode === 'manual', click: () => setUpdateMode('manual') });
  if (settings.skipVersion) {
    items.push({ type: 'separator' });
    items.push({ label: 'Offer version ' + settings.skipVersion + ' again', click: () => { settings.skipVersion = ''; save(); refreshTray(); checkForUpdates(true).catch(() => {}); } });
  }
  return items;
}
function startUpdateChecks() {
  if (updateTimer || SMOKE) return;
  // The timers always run; checkForUpdates itself skips background checks when the owner chose "Only when I check".
  setTimeout(() => checkForUpdates(false).catch(() => {}), 60 * 1000);
  updateTimer = setInterval(() => checkForUpdates(false).catch(() => {}), 6 * 60 * 60 * 1000);
}

// ---------- The agent link: plain HTTPS with a device token (no hidden browser windows) ----------
// Every 5 s, using the device token stored via safeStorage, this computer polls /api/device-link for messages or
// commands from your VPS, shows each command for your OK (Ask), or delivers plain text messages directly to the
// floating chat as "from VPS".
let linkTimer = null, linkBusy = false, linkRegistered = false, linkStatus = 'Devices: starting…';
function setLinkStatus(text) { if (text !== linkStatus) { linkStatus = text; refreshTray(); } }
function deviceId() {
  if (!settings.deviceId) { settings.deviceId = link.deviceIdFor(os.hostname(), crypto.randomBytes(3).toString('hex')); save(); }
  return settings.deviceId;
}
async function linkCall(op, body) {
  const origin = core.normaliseOrigin(settings.origin);
  const token = keys().deviceToken;
  if (!origin || !token) throw new Error('missing server address or device token');
  const res = await net.fetch(origin + '/api/device-link', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify(Object.assign({}, body || {}, { op })),
    cache: 'no-store'
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json && json.error) || ('HTTP ' + res.status));
  return json || { ok: true };
}
function linkRegister() {
  return linkCall('register', { device: deviceId(), name: os.hostname() + ' (Assimilis Desktop)', platform: link.platformName(process.platform),
    can: ['chat', 'open_url', 'open_path', 'notify', 'shell', 'status', 'ask'], version: app.getVersion() });
}
// This computer's own-brain usage goes into the World's ledger when the World window is open.
async function sendUsageToWorld() {
  if (brainIsHere() || brainIsLocal() || !worldWin || worldWin.isDestroyed()) return;
  const all = usageLib.rows(usageFile());
  const sentFile = path.join(app.getPath('userData'), 'usage-sent.json');
  let sent = 0; try { sent = Number(JSON.parse(fs.readFileSync(sentFile, 'utf8')).count) || 0; } catch (_) {}
  if (all.length <= sent) return;
  const batch = all.slice(sent, sent + 500);
  await worldWin.webContents.executeJavaScript(`window.AssimilisWorld.reportUsage(${JSON.stringify(batch)})`, true);
  fs.writeFileSync(sentFile, JSON.stringify({ count: sent + batch.length }));
}
async function linkTick() {
  if (linkBusy || asking) return;
  const origin = core.normaliseOrigin(settings.origin);
  const token = keys().deviceToken;
  if (!origin || !token) {
    setLinkStatus(origin ? 'Devices: add a Device Token in Settings' : 'Devices: set your server address in Settings');
    return;
  }
  linkBusy = true;
  try {
    if (!linkRegistered) { await linkRegister(); linkRegistered = true; }
    let res;
    try { res = await linkCall('poll', { device: deviceId() }); }
    catch (e) {
      const m = String((e && e.message) || e);
      if (/register/i.test(m)) linkRegistered = false;
      setLinkStatus('Devices: not linked (' + m.slice(0, 60) + ')');
      return;
    }
    setLinkStatus('Devices: linked as ' + os.hostname() + (res.mode === 'auto' ? ' (Auto)' : ' (Ask)'));
    sendUsageToWorld().catch(() => {});
    if (typeof res.full_auto === 'boolean' && res.full_auto !== worldFullAuto) { worldFullAuto = res.full_auto; buddySay('buddy:fullauto', fullAuto()); refreshTray(); }
    for (const msg of (res && res.messages) || []) await linkHandle(msg, fullAuto() ? 'full' : res.mode);
  } catch (e) {
    const m = String((e && e.message) || e);
    if (/register/i.test(m)) linkRegistered = false;
    setLinkStatus('Devices: not linked (' + m.slice(0, 60) + ')');
  }
  finally { linkBusy = false; }
}
async function linkHandle(msg, mode) {
  const report = (state, output) => linkCall('result', { id: msg.id, state, output: String(output || '').slice(0, 20000) }).catch(() => {});
  const c = link.check(msg);
  if (!c.ok) return report('failed', c.error);
  if (msg.kind === 'chat') {
    appendFloatingChat({ role: 'vps-in', label: 'from VPS', text: c.value, at: msg.at || Date.now() });
    if (!quickWin || quickWin.isDestroyed() || !quickWin.isVisible()) notify('from VPS: ' + c.value);
    return report('done', 'Received.');
  }
  if (link.needsApproval(msg.kind, mode)) {                            // FULL AUTO ('full') never asks
    const r = await dialog.showMessageBox({
      type: msg.kind === 'shell' ? 'warning' : 'question', title: 'Assimilis', noLink: true,
      message: link.describe(msg, c.value), detail: mode === 'auto' ? 'Opening files and apps and running commands ask in Auto. FULL AUTO runs them without asking.' : 'Ask mode: nothing runs without your OK.',
      buttons: ['Allow', 'Decline'], defaultId: 1, cancelId: 1
    });
    if (r.response !== 0) return report('declined', 'Declined on ' + os.hostname() + '.');
  }
  try { return report('done', await linkRun(msg.kind, c.value)); }
  catch (e) { return report('failed', (e && e.message) || String(e)); }
}
async function sendToVps(text) {
  const clean = String(text || '').trim().slice(0, 4000);
  if (!clean) return { ok: false, error: 'Type a message first.' };
  const origin = core.normaliseOrigin(settings.origin);
  const token = keys().deviceToken;
  if (!origin) return { ok: false, error: 'Set your Assimilis server address in Settings first.' };
  if (!token) return { ok: false, error: 'Add your Device Token in Settings first (create it in World Settings > Devices).' };
  try {
    if (!linkRegistered) { await linkRegister(); linkRegistered = true; }
    await linkCall('send', { from: deviceId(), to: 'server', kind: 'chat', payload: { text: clean } });
    appendFloatingChat({ role: 'vps-out', label: 'to VPS', text: clean });
    return { ok: true };
  } catch (e) {
    const m = String((e && e.message) || e);
    if (/register/i.test(m)) linkRegistered = false;
    return { ok: false, error: core.friendlyError(m, 'sending to VPS') };
  }
}
function linkRun(kind, value) {
  if (kind === 'open_url') return shell.openExternal(value).then(() => 'Opened ' + value);
  if (kind === 'open_path') return shell.openPath(value).then((err) => { if (err) throw new Error(err); return 'Opened ' + value; });
  if (kind === 'notify') { notify(value); return Promise.resolve('Shown.'); }
  if (kind === 'ask') return ask(value, { quiet: true }).then((r) => (r.ok ? r.answer : Promise.reject(new Error(r.error))));
  if (kind === 'status') return Promise.resolve(`${os.hostname()} · ${process.platform} ${os.release()} · Assimilis Desktop ${app.getVersion()} · up ${Math.round(os.uptime() / 3600)} h`);
  if (kind === 'shell') return new Promise((resolve) => {
    exec(value, { timeout: 60000, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const out = (String(stdout || '') + (stderr ? '\n' + stderr : '')).trim();
      resolve((err ? `exit ${err.code != null ? err.code : 'error'}: ` : '') + (out || (err ? err.message : '(no output)')));
    });
  });
  return Promise.reject(new Error('unknown command'));
}
function startLink() {
  if (linkTimer || SMOKE) return;
  setTimeout(() => { linkTick().catch(() => {}); }, 1500);
  linkTimer = setInterval(() => { linkTick().catch(() => {}); }, 5000);
}

// ---------- Wake word ("Hey Assimilis"): off by default; an offline model (41 MB, downloaded once) ----------
const WAKE_MODEL_URL = 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz';
let wakeWin = null, wakePaused = false;
const wakeModelFile = () => path.join(app.getPath('userData'), 'wake', 'model.tar.gz');
async function ensureWakeModel() {
  const f = wakeModelFile();
  if (fs.existsSync(f) && fs.statSync(f).size > 30e6) return true;
  notify('Getting the wake-word model (41 MB, once)…');
  const res = await net.fetch(WAKE_MODEL_URL);
  if (!res.ok) throw new Error('download failed (HTTP ' + res.status + ')');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 30e6 || buf[0] !== 0x1f || buf[1] !== 0x8b) throw new Error('the download was not the model');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.part', buf); fs.renameSync(f + '.part', f);
  return true;
}
async function startWake() {
  if (wakeWin || SMOKE || !(settings.wakeWord || settings.offlineSpeech)) return;
  try { await ensureWakeModel(); } catch (e) { notify('The wake word could not start: ' + ((e && e.message) || e)); return; }
  wakeWin = new BrowserWindow({ show: false, width: 200, height: 100, webPreferences: Object.assign(localPrefs(), { backgroundThrottling: false }) });
  wakeWin.loadFile(path.join(APP_DIR, 'wake.html'), { query: { wake: settings.wakeWord ? '1' : '0' } });
  wakeWin.on('closed', () => { wakeWin = null; });
}
function stopWake() { if (wakeWin) { wakeWin.destroy(); wakeWin = null; } }
function wakePause(p) { if (wakeWin && p !== wakePaused) { wakePaused = p; wakeWin.webContents.send('wake:pause', p); } }
// Offline speech-to-text (the same small model): listens along while you talk; used when the server cannot.
let dictWaiter = null, lastDictation = '';
function dictate(cmd) { if (wakeWin) wakeWin.webContents.send('wake:dictate', cmd); }
function localDictation(ms) {
  if (!wakeWin) return Promise.resolve('');
  if (lastDictation) { const t = lastDictation; lastDictation = ''; return Promise.resolve(t); }
  return new Promise((resolve) => { dictWaiter = resolve; setTimeout(() => { if (dictWaiter === resolve) { dictWaiter = null; resolve(''); } }, ms); });
}
ipcMain.on('assimilis:dictated', (e, text) => {
  if (!fromLocal(e)) return;
  const t = String(text || '').slice(0, 2000);
  if (dictWaiter) { const w = dictWaiter; dictWaiter = null; w(t); } else lastDictation = t;
});
ipcMain.on('assimilis:wake-heard', (e) => {
  if (!fromLocal(e) || asking || handsRunning) return;
  talkAction(talk.startFree(Date.now()));
});
ipcMain.on('assimilis:wake-ready', (e, ok, err) => {
  if (!fromLocal(e)) return;
  if (!ok) notify(err ? 'The wake word could not start: ' + String(err).slice(0, 120) : 'The wake word needs the microphone. Allow it for Assimilis.');
});

// ---------- Esc stops things, but only while Assimilis is busy (Esc is yours the rest of the time) ----------
// Order: listening first, then doing things, then an answer being written.
let escOn = false;
function escPressed() {
  hush();
  if (talk.state !== 'idle') { talk.reset(); talkAction('cancel'); overlaySend('voice:stop', { send: false }); return; }
  if (handsRunning) { stopHands(); return; }
  if (asking) stopAsking();
}
function updateEsc() {
  const busy = asking || handsRunning || talk.state === 'hold' || talk.state === 'free';
  wakePause(busy);                                              // the wake word rests while Assimilis is busy
  if (busy && !escOn) { try { escOn = globalShortcut.register('Escape', escPressed); } catch (_) { escOn = false; } }
  else if (!busy && escOn) { try { globalShortcut.unregister('Escape'); } catch (_) {} escOn = false; }
}

// ---------- Shortcuts (Settings can change them) ----------
const SHORTCUT_ACTIONS = {
  ask: () => { if (quickWin && !quickWin.isDestroyed() && quickWin.isVisible()) quickWin.hide(); else showQuick(false); },
  talk: () => showQuick(true), buddy: () => setBuddyVisible(!settings.visible), world: () => showWorld(),
  stop: () => stopHands(), area: () => pickArea(), list: () => localAnswer('show my reminders'), panel: () => showSetup(), help: () => showShortcuts()
};
// The cheat sheet: every shortcut on the screen, plus hold-to-talk.
const showKey = (a) => String(a || '').replace(/CommandOrControl/g, process.platform === 'darwin' ? 'Cmd' : 'Ctrl');
function shortcutRows() {
  const keys = core.effectiveShortcuts(settings);
  const rows = Object.keys(core.SHORTCUT_LABELS).map((n) => [core.SHORTCUT_LABELS[n], showKey(keys[n])]);
  rows.splice(2, 0, ['Hold to talk / tap for hands-free', talkChordLabel()], ['Stop while busy', 'Esc']);
  return rows;
}
function showShortcuts() {
  showOnScreen({ cards: [{ type: 'table', title: 'shortcuts', columns: ['what', 'keys'], rows: shortcutRows().slice(0, 8) }, { type: 'table', title: 'more shortcuts', columns: ['what', 'keys'], rows: shortcutRows().slice(8) }], caption: 'Your Assimilis shortcuts (change them in Settings).', text: '' }, false);
}
function registerShortcuts() {
  globalShortcut.unregisterAll(); escOn = false;
  const keys = core.effectiveShortcuts(settings);
  const failed = [];
  for (const [name, accel] of Object.entries(keys)) {
    let ok = false;
    try { ok = globalShortcut.register(accel, SHORTCUT_ACTIONS[name]); } catch (_) { ok = false; }
    if (!ok) failed.push(name);
  }
  refreshTray();
  return { keys, failed };
}

// ---------- Messages from the local windows (preload.js) ----------
function fromLocal(e) {
  const url = e.senderFrame && e.senderFrame.url;
  return typeof url === 'string' && url.startsWith('file://');
}
// One way in for typed and spoken requests: things answered here, background agents, walkthroughs, clear commands,
// and everything else to ask(), which looks at the screen when it may matter and acts when the model plans steps.
function route(text, opts) {
  const local = localAnswer(text);
  if (local) {
    if (!local.cleared) {
      const q = core.cleanQuestion(text);
      if (q) appendFloatingChat({ role: 'user', text: q });
      if (local.answer) appendFloatingChat({ role: 'assistant', text: local.answer });
    }
    return local;
  }
  const agentJob = hands.agentTask(hands.stripCall(text));
  if (agentJob) {
    const q = core.cleanQuestion(text);
    if (q) appendFloatingChat({ role: 'user', text: q });
    return startAgent(core.cleanQuestion(agentJob)).then((r) => {
      if (r && r.answer) appendFloatingChat({ role: 'assistant', text: r.answer });
      else if (r && r.error) appendFloatingChat({ role: 'error', text: r.error });
      return r;
    });
  }
  if (!pendingArea && (hands.looksLikeAction(text) || hands.looksLikeGuide(hands.stripCall(text)))) return doTask(core.cleanQuestion(text));
  return ask(text, opts || {});
}
ipcMain.handle('assimilis:ask', (e, text, opts) => fromLocal(e) ? route(text, { voice: !!(opts && opts.voice) }) : null);
let listenAfterSpeaking = 0;
ipcMain.on('assimilis:speaking', (e, on) => {
  if (!fromLocal(e)) return;
  buddySay('buddy:speaking', !!on);
  if (on) mood('speaking');
  else if (moodNow === 'speaking') mood('');
  wakePause(!!on || asking || handsRunning);
  if (!on && listenAfterSpeaking && Date.now() - listenAfterSpeaking < 120000 && !asking && !handsRunning) {
    listenAfterSpeaking = 0;
    setTimeout(() => talkAction(talk.startFree(Date.now())), 400);
  }
});
ipcMain.on('assimilis:open-link', (e, url) => { if (fromLocal(e) && core.isExternalLink(url) && /^https:/i.test(url)) shell.openExternal(url); });
ipcMain.on('assimilis:quiz', (e, title, right, total) => {
  if (!fromLocal(e)) return;
  quizNote = `\n(Quiz "${String(title).slice(0, 40)}": the person scored ${Math.max(0, Math.min(99, Number(right) || 0))} of ${Math.max(1, Math.min(99, Number(total) || 1))}.)`;
});
ipcMain.on('assimilis:voice-audio', (e, b64, mime) => { if (fromLocal(e)) heard(String(b64 || ''), String(mime || '')).catch(() => {}); });
ipcMain.on('assimilis:voice-result', (e, kind, result) => {
  if (!fromLocal(e)) return;
  const r = String(result || '').slice(0, 160);
  if (kind === 'clip') voiceState.played = r; else if (kind === 'pc') voiceState.pc = r;
  if (r !== 'ok') logAction({ voice: kind, problem: r });
});
ipcMain.on('assimilis:voice-silence', (e) => { if (fromLocal(e)) talkAction(talk.silence()); });
ipcMain.on('assimilis:area', (e, rect) => {
  if (!fromLocal(e)) return;
  const r = rect && typeof rect === 'object' ? { x: Number(rect.x) || 0, y: Number(rect.y) || 0, w: Number(rect.w) || 0, h: Number(rect.h) || 0 } : null;
  areaPicked(r).catch(() => {});
});
ipcMain.on('assimilis:overlay-interactive', (e, on) => {
  if (!fromLocal(e) || !overlayWin) return;
  overlayWin.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.handle('assimilis:stop', (e) => { if (!fromLocal(e)) return null; stopHands(); return true; });
ipcMain.handle('assimilis:transcribe', (e, b64, mime) => fromLocal(e) ? transcribe(b64, mime) : null);
function settingsView() {
  const k = keys();
  return {
    origin: settings.origin, size: settings.size, follow: settings.follow, shortcuts: core.effectiveShortcuts(settings), defaults: core.SHORTCUTS,
    brain: brainIsHere() ? 'here' : brainIsLocal() ? 'local' : 'server', hereAvailable: hereAvailable(), hereState, local: localCfg(), providers: brainLib.PROVIDERS,
    keysSet: { main: !!k.main, openai: !!k.openai, elevenlabs: !!k.elevenlabs, fish: !!k.fish, deviceToken: !!k.deviceToken, hesDeviceToken: !!k.hesDeviceToken, hesHmacSecret: !!k.hesHmacSecret },
    keysSaved: keysEncrypted(), fishVoice: settings.fishVoice || '',
    hes: {
      localUrl: hereOrigin || (herePort ? 'http://127.0.0.1:' + herePort : ''),
      lanUrls: settings.hesLanAccess && herePort ? hesSensor.localLanUrls(herePort) : [],
      lanAccess: !!settings.hesLanAccess,
      sensorEnabled: settings.hesSensorEnabled !== false
    },
    fullAuto: fullAuto(), handsMode: settings.handsMode, allowExplicit: settings.allowExplicit !== false, speakAll: !!settings.speakAll, visualPanels: settings.visualPanels !== false,
    talkHold: settings.talkHold !== false, talkChord: settings.talkChord || 'rctrl', voiceTyping: !!settings.voiceTyping,
    talkChords: Object.entries(CHORDS).map(([id, c]) => ({ id, label: c.label })),
    hideFromCapture: !!settings.hideFromCapture,
    wakeWord: !!settings.wakeWord, voicePersona: settings.voicePersona, personas: brainLib.PERSONAS
  };
}
// ---- HES V2 Desktop PC Sensor & Local Live-Coded System Popup Overlay (100% local-first, zero VPS required) ----
let hesSensorTimer = null, hesPopupTimer = null, hesPopupWin = null, hesRulesCache = [], hesBatch = [], hesLastTriggerAt = {}, hesShownPopups = new Set();
function hesBaseOrigin() { return hereOrigin || core.normaliseOrigin(settings.origin) || ''; }
async function hesFetchJson(subPath, method, body) {
  const base = hesBaseOrigin();
  const tok = keys().hesDeviceToken;
  if (!base || !tok) return null;
  const url = hesSensor.hesApiUrl(base, subPath);
  const opts = { method: method || 'GET', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await net.fetch(url, opts);
  if (!r.ok) return null;
  try { return await r.json(); } catch (_) { return null; }
}
function syncDesktopFishKeyToLocalVault() {
  try {
    const fk = (keys().fish || '').trim();
    const dir = path.join(app.getPath('userData'), 'local-server', 'home', 'webui', 'assimilis-voice');
    const file = path.join(dir, '.fish-key');
    if (!fk) return;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, fk + '\n', { mode: 0o600 });
  } catch (_) {}
}
function showHesPopupWindow(popup) {
  if (!popup || !popup.html) return false;
  syncDesktopFishKeyToLocalVault();
  const secret = keys().hesHmacSecret;
  if (popup.hmac_sig && secret && !hesSensor.verifyPopupSignature(popup, secret)) {
    logAction({ hesPopupRejected: 'invalid_hmac', id: popup.id });
    return false;
  }
  if (hesPopupWin && !hesPopupWin.isDestroyed()) { try { hesPopupWin.close(); } catch (_) {} }
  const area = screen.getPrimaryDisplay().workArea;
  hesPopupWin = new BrowserWindow({
    width: Math.min(540, area.width - 40), height: Math.min(580, area.height - 40),
    x: Math.round(area.x + (area.width - Math.min(540, area.width - 40)) / 2),
    y: Math.round(area.y + (area.height - Math.min(580, area.height - 40)) / 2),
    frame: false, transparent: true, alwaysOnTop: true, resizable: false, skipTaskbar: false,
    title: popup.title || 'HES System Intervention',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  hesPopupWin.setAlwaysOnTop(true, 'screen-saver');
  const htmlWithBridge = String(popup.html).replace('</body>', `<script>
    window.__hesPlayAudio = function(b64, mime, fallbackText) {
      try {
        if (b64) {
          const a = new Audio('data:' + (mime || 'audio/mpeg') + ';base64,' + b64);
          a.play().catch(() => {});
          return;
        }
        if (fallbackText && window.speechSynthesis) {
          const u = new SpeechSynthesisUtterance(fallbackText);
          u.lang = 'en-GB'; u.rate = 0.96;
          window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
        }
      } catch (_) {}
    };
    window.HES = {
      sendAction: function(action, payload) {
        try {
          const p = typeof payload === 'string' ? JSON.parse(payload || '{}') : (payload || {});
          window.location.hash = 'hes-action:' + encodeURIComponent(JSON.stringify({action: action, payload: p}));
        } catch (_) {}
      },
      speak: function(text) {
        try { window.location.hash = 'hes-speak:' + encodeURIComponent(String(text || '').slice(0, 600)); } catch (_) {}
      },
      sendVoiceReply: function(text) {
        try { window.location.hash = 'hes-reply:' + encodeURIComponent(String(text || '').slice(0, 1200)); } catch (_) {}
      },
      dismiss: function() { window.HES.sendAction('dismiss', {}); }
    };
  </script></body>`);
  hesPopupWin.webContents.on('did-navigate-in-page', async (_ev, navUrl) => {
    const winRef = hesPopupWin;
    const spIdx = navUrl.indexOf('#hes-speak:');
    if (spIdx >= 0) {
      const sayText = decodeURIComponent(navUrl.slice(spIdx + 11));
      const res = await hesFetchJson('voice/speak', 'POST', { text: sayText, persona: 'jarvis' });
      const b64 = (res && res.audio_b64) || '';
      const mime = (res && res.mime) || 'audio/mpeg';
      if (winRef && !winRef.isDestroyed()) {
        winRef.webContents.executeJavaScript(`window.__hesPlayAudio(${JSON.stringify(b64)}, ${JSON.stringify(mime)}, ${JSON.stringify(sayText)})`).catch(() => {});
      }
      return;
    }
    const rpIdx = navUrl.indexOf('#hes-reply:');
    if (rpIdx >= 0) {
      const userSaid = decodeURIComponent(navUrl.slice(rpIdx + 11));
      const res = await hesFetchJson('voice/reply', 'POST', {
        text: userSaid, popup_id: popup.id || '', popup_title: popup.title || '', mode: popup.mode || 'soft', speak: true, persona: 'jarvis'
      });
      const replyText = (res && res.reply) || 'Noted, sir. Logged locally to your HES journal.';
      const b64 = (res && res.voice && res.voice.audio_b64) || '';
      const mime = (res && res.voice && res.voice.mime) || 'audio/mpeg';
      if (winRef && !winRef.isDestroyed()) {
        winRef.webContents.executeJavaScript(
          `window.__hesJarvisReply && window.__hesJarvisReply(${JSON.stringify(replyText)}, ${JSON.stringify(userSaid)}); window.__hesPlayAudio(${JSON.stringify(b64)}, ${JSON.stringify(mime)}, ${JSON.stringify(replyText)});`
        ).catch(() => {});
      }
      return;
    }
    const idx = navUrl.indexOf('#hes-action:');
    if (idx < 0) return;
    try {
      const msg = JSON.parse(decodeURIComponent(navUrl.slice(idx + 12)));
      if (popup.id && !String(popup.id).startsWith('local-test-')) {
        hesFetchJson('popups/' + encodeURIComponent(popup.id) + '/action', 'POST', { action: msg.action || 'dismiss', payload: msg.payload || {} }).catch(() => {});
      }
      if (winRef && !winRef.isDestroyed()) winRef.close();
    } catch (_) {}
  });
  hesPopupWin.on('closed', () => { hesPopupWin = null; });
  hesPopupWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlWithBridge));
  return true;
}
function stopHesSensorLoop() {
  if (hesSensorTimer) { clearInterval(hesSensorTimer); hesSensorTimer = null; }
  if (hesPopupTimer) { clearInterval(hesPopupTimer); hesPopupTimer = null; }
}
function startHesSensorLoop() {
  stopHesSensorLoop();
  if (settings.hesSensorEnabled === false) return;
  hesSensorTimer = setInterval(async () => {
    if (quitting || settings.hesSensorEnabled === false) return;
    const sample = await hesSensor.pollActiveWindow(process.platform);
    if (!sample || hesSensor.isSensitiveWindow(sample)) return;
    hesBatch.push({ kind: 'window_focus', app: sample.app, title: sample.title, domain: sample.domain, minutes: 0.25, at: Date.now() / 1000 });
    const hit = hesSensor.matchRules(sample, hesRulesCache, new Date());
    if (hit) {
      const now = Date.now();
      const cool = (Number(hit.rule.cooldown_sec) || 300) * 1000;
      if (now - (hesLastTriggerAt[hit.rule.id] || 0) >= cool) {
        hesLastTriggerAt[hit.rule.id] = now;
        const trig = await hesFetchJson('trigger', 'POST', { rule_id: hit.rule.id, matched: hit.matched, app: sample.app, domain: sample.domain, platform: 'desktop' });
        if (trig && trig.popup) showHesPopupWindow(trig.popup);
      }
    }
    if (hesBatch.length >= 12) {
      const send = hesBatch.splice(0, hesBatch.length);
      hesFetchJson('telemetry', 'POST', { platform: 'desktop', items: send }).catch(() => {});
    }
  }, 15000);
  hesPopupTimer = setInterval(async () => {
    if (quitting || settings.hesSensorEnabled === false || !keys().hesDeviceToken) return;
    const rulesRes = await hesFetchJson('rules', 'GET');
    if (rulesRes && Array.isArray(rulesRes.rules)) hesRulesCache = rulesRes.rules;
    const popRes = await hesFetchJson('popups?status=pending', 'GET');
    if (popRes && Array.isArray(popRes.popups)) {
      for (const p of popRes.popups) {
        if (!p || !p.id || hesShownPopups.has(p.id)) continue;
        if (p.target_platform && p.target_platform !== 'all' && p.target_platform !== 'desktop') continue;
        hesShownPopups.add(p.id);
        showHesPopupWindow(p);
        break;
      }
    }
  }, 20000);
}
ipcMain.handle('assimilis:settings', (e) => fromLocal(e) ? settingsView() : null);
ipcMain.handle('assimilis:save-hes', async (e, v) => {
  if (!fromLocal(e) || !v || typeof v !== 'object') return null;
  const lanChanged = typeof v.lanAccess === 'boolean' && v.lanAccess !== !!settings.hesLanAccess;
  if (typeof v.lanAccess === 'boolean') settings.hesLanAccess = v.lanAccess;
  if (typeof v.sensorEnabled === 'boolean') settings.hesSensorEnabled = v.sensorEnabled;
  save();
  const k = Object.assign({}, keys());
  if (typeof v.hesDeviceToken === 'string' && v.hesDeviceToken.trim()) k.hesDeviceToken = v.hesDeviceToken.trim();
  if (typeof v.hesHmacSecret === 'string' && v.hesHmacSecret.trim()) k.hesHmacSecret = v.hesHmacSecret.trim();
  saveKeys(k);
  if (settings.hesSensorEnabled !== false) startHesSensorLoop(); else stopHesSensorLoop();
  let restarted = false;
  if (lanChanged && brainIsHere()) {
    stopHere();
    await startHere();
    restarted = true;
  }
  return { ok: true, restarted, settings: settingsView() };
});
ipcMain.on('assimilis:open-hes', (e, tab) => {
  if (!fromLocal(e)) return;
  const base = hesBaseOrigin();
  if (!base) return;
  const hash = tab && tab !== 'status' ? ('#' + String(tab).replace(/[^a-z0-9_-]/gi, '')) : '';
  const url = base + '/hes' + hash;
  if (worldWin && !worldWin.isDestroyed()) { worldWin.show(); worldWin.focus(); worldWin.loadURL(url); }
  else shell.openExternal(url);
});
ipcMain.handle('assimilis:test-hes-popup', (e, mode) => {
  if (!fromLocal(e)) return null;
  const isHard = mode === 'hard';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(3,6,13,.88);font-family:system-ui,sans-serif;color:#eaf6ff}
    .p{width:100%;border-radius:16px;padding:22px;background:linear-gradient(180deg,rgba(13,25,48,.96),rgba(5,10,22,.98));border:1px solid #38d6ff;box-shadow:0 0 32px rgba(56,214,255,.3)}
    .b{font-size:11px;letter-spacing:.18em;color:#38d6ff;font-weight:700;margin-bottom:8px}h1{font-size:21px;margin-bottom:8px}p{font-size:14px;color:#cfe2f5;line-height:1.5;margin-bottom:16px}
    button{width:100%;padding:11px;border-radius:10px;border:0;background:#38d6ff;color:#03060d;font-weight:700;font-size:14px;cursor:pointer}
  </style></head><body><div class="p"><div class="b">HES // LOCAL DESKTOP SYSTEM POPUP</div><h1>Local-First System Ready</h1>
  <p>This live-coded HES overlay is running directly on your PC with zero VPS required. Assimilis can render custom HTML/CSS/JS screens here and on HES Mobile.</p>
  <button onclick="window.HES && window.HES.dismiss()">Acknowledge &amp; Close</button></div></body></html>`;
  const ok = showHesPopupWindow({ id: 'local-test-' + Date.now(), title: 'HES Local Popup Test', mode: isHard ? 'hard' : 'soft', html });
  return { ok };
});
ipcMain.handle('assimilis:save-brain', (e, v) => {
  if (!fromLocal(e) || !v || typeof v !== 'object') return null;
  if (v.clearKeys) { saveKeys({ deviceToken: keys().deviceToken }); return { ok: true, settings: settingsView() }; }
  const brainBefore = brainIsHere() ? 'here' : settings.brain;
  if (v.brain === 'here' || v.brain === 'local' || v.brain === 'server') settings.brain = v.brain;
  if (v.local && typeof v.local === 'object') {
    if (v.local.baseUrl && !brainLib.cleanBase(v.local.baseUrl)) return { ok: false, error: 'Use an https address (or http://localhost for a model on this computer).' };
    settings.local = brainLib.cleanLocal(v.local);
  }
  if (settings.brain === 'server' && !settings.origin) settings.brain = hereAvailable() ? 'here' : 'local';
  if (settings.brain === 'here' && !hereAvailable()) settings.brain = settings.origin ? 'server' : 'local';
  if ((brainIsHere() ? 'here' : settings.brain) !== brainBefore && worldWin) { quitting = true; worldWin.destroy(); quitting = false; worldWin = null; }
  if (brainIsHere()) startHere().then(() => createWorld()).catch(() => {});
  if (typeof v.fishVoice === 'string') {
    const id = v.fishVoice.trim().replace(/^.*\/m\//, '').replace(/[/?#].*$/, '');      // a fish.audio voice link or its id
    if (id && !brainLib.FISH_ID.test(id)) return { ok: false, error: 'The Fish Audio voice id is the 32-letter code from the voice\'s page.' };
    settings.fishVoice = id;
  }
  save();
  const k = Object.assign({}, keys());
  for (const name of KEY_NAMES) { const val = v.keys && typeof v.keys[name] === 'string' ? v.keys[name].trim() : ''; if (val) { if (!/^[\x21-\x7e]{8,400}$/.test(val)) return { ok: false, error: 'That key does not look right.' }; k[name] = val; } }
  saveKeys(k);
  syncDesktopFishKeyToLocalVault();
  chatHistory.clear();
  if (!brainIsLocal()) createWorld();
  if (!settings.welcomed && localUsable() && !welcomeWin) setTimeout(showWelcome, 800);
  return { ok: true, settings: settingsView() };
});
ipcMain.handle('assimilis:test-brain', async (e) => {
  if (!fromLocal(e)) return null;
  if (!localUsable()) return { ok: false, error: 'Add the API key first.' };
  try { const a = await localThink('Reply with exactly: Assimilis is online.', null, false); return { ok: true, answer: String(a).trim().slice(0, 120) }; }
  catch (err) { return { ok: false, error: core.friendlyError((err && err.message) || err, 'the model') }; }
});
ipcMain.handle('assimilis:save-jarvis', (e, v) => {
  if (!fromLocal(e) || !v || typeof v !== 'object') return null;
  if (typeof v.fullAuto === 'boolean' && v.fullAuto !== fullAuto()) setFullAuto(v.fullAuto).catch(() => {});
  if (v.handsMode === 'auto' || v.handsMode === 'ask') settings.handsMode = v.handsMode;
  for (const k of ['allowExplicit', 'speakAll', 'visualPanels']) if (typeof v[k] === 'boolean') settings[k] = v[k];
  if (brainLib.PERSONAS[v.voicePersona]) { if (settings.voicePersona !== v.voicePersona) fillerCache = []; settings.voicePersona = v.voicePersona; }
  const wake = typeof v.wakeWord === 'boolean' && v.wakeWord !== !!settings.wakeWord;
  const hold = typeof v.talkHold === 'boolean' && v.talkHold !== (settings.talkHold !== false);
  if (typeof v.wakeWord === 'boolean') settings.wakeWord = v.wakeWord;
  if (typeof v.talkHold === 'boolean') settings.talkHold = v.talkHold;
  if (typeof v.voiceTyping === 'boolean') { settings.voiceTyping = v.voiceTyping; dictationCfg(true).catch(() => {}); }
  if (typeof v.talkChord === 'string' && CHORDS[v.talkChord]) {
    settings.talkChord = v.talkChord;
    talk.setChord(settings.talkChord);
  }
  if (typeof v.hideFromCapture === 'boolean') {
    settings.hideFromCapture = v.hideFromCapture;
    applyContentProtection();
  }
  save();
  if (wake) { stopWake(); startWake(); }
  if (hold) { if (settings.talkHold) startTalkHook(); else stopTalkHook(); }
  refreshTray();
  return { ok: true };
});
ipcMain.handle('assimilis:save-device-token', (e, token) => {
  if (!fromLocal(e)) return null;
  const t = String(token || '').trim();
  if (t && !/^[\x21-\x7e]{8,400}$/.test(t)) return { ok: false, error: 'That device token does not look right.' };
  const k = Object.assign({}, keys());
  k.deviceToken = t;
  saveKeys(k);
  linkRegistered = false;
  if (t && core.normaliseOrigin(settings.origin)) linkTick().catch(() => {});
  else setLinkStatus(core.normaliseOrigin(settings.origin) ? 'Devices: add a Device Token in Settings' : 'Devices: set your server address in Settings');
  return { ok: true, settings: settingsView() };
});
ipcMain.handle('assimilis:chat-history', (e) => fromLocal(e) ? floatingChat.slice() : null);
ipcMain.handle('assimilis:clear-chat', (e) => {
  if (!fromLocal(e)) return null;
  clearFloatingChat();
  chatHistory.clear();
  saveChat();
  return true;
});
ipcMain.handle('assimilis:send-vps', (e, text) => fromLocal(e) ? sendToVps(text) : null);
ipcMain.handle('assimilis:memory', (e, v) => {
  if (!fromLocal(e)) return null;
  let list = loadMemory();
  if (v && v.clear) list = [];
  else if (v && Number.isInteger(v.forget) && list[v.forget] && list[v.forget].text === v.text) list.splice(v.forget, 1);
  if (v && (v.clear || Number.isInteger(v.forget))) saveMemory(list);
  return list.map((m) => ({ text: m.text }));
});
ipcMain.handle('assimilis:usage', async (e) => {
  if (!fromLocal(e)) return null;
  let u = null;
  if (!brainIsLocal() && worldWin) u = await worldWin.webContents.executeJavaScript('window.AssimilisWorld && window.AssimilisWorld.usage ? window.AssimilisWorld.usage() : null', true).catch(() => null);
  if (!u) u = usageLib.summary(usageLib.rows(usageFile()));
  return { today: u.today, month: u.month, level: u.level, notes: u.notes || [], model: u.last_model || '', fullAuto: fullAuto() };
});
ipcMain.on('assimilis:test-check', (e, done) => { if (fromLocal(e)) checkSetup().then((rows) => typeof done === 'function' && done(rows)).catch(() => typeof done === 'function' && done([])); });
ipcMain.on('assimilis:test-sound', (e) => { if (fromLocal(e)) testSound().catch(() => {}); });
ipcMain.handle('assimilis:do', (e, text) => fromLocal(e) ? doTask(core.cleanQuestion(text)) : null);
ipcMain.handle('assimilis:set-shortcuts', (e, wanted) => {
  if (!fromLocal(e) || !wanted || typeof wanted !== 'object') return null;
  const bad = Object.keys(core.SHORTCUTS).filter((n) => wanted[n] && !core.isShortcut(wanted[n]));
  if (bad.length) return { ok: false, error: 'Not a shortcut: ' + bad.join(', ') + '. Use modifiers and one key, e.g. Ctrl+Shift+Space.' };
  const before = settings.shortcuts;
  settings.shortcuts = Object.assign({}, wanted); save();
  const res = registerShortcuts();
  if (res.failed.length) {                       // taken by another app: put the old ones back
    settings.shortcuts = before; save(); registerShortcuts();
    return { ok: false, error: 'Another app already uses: ' + res.failed.join(', ') + '. Pick different keys.' };
  }
  return { ok: true, shortcuts: res.keys };
});
ipcMain.handle('assimilis:set-origin', (e, value) => {
  if (!fromLocal(e)) return null;
  const raw = String(value || '').trim();
  const origin = raw ? core.normaliseOrigin(raw) : '';
  if (raw && !origin) return { ok: false, error: 'Use the https address of your Assimilis server.' };
  const changed = origin !== settings.origin;
  settings.origin = origin; save();
  linkRegistered = false;
  if (!brainIsHere()) {
    if (changed && worldWin) { quitting = true; worldWin.destroy(); quitting = false; worldWin = null; }
    if (origin) showWorld();
  }
  if (origin && keys().deviceToken) linkTick().catch(() => {});
  if (!settings.welcomed) setTimeout(showWelcome, 1500);
  return { ok: true, origin };
});
ipcMain.handle('assimilis:welcome-state', (e) => fromLocal(e) ? {
  platform: process.platform, handsMode: settings.handsMode, speakAll: !!settings.speakAll, talkHold: settings.talkHold !== false,
  talkChord: settings.talkChord || 'rctrl', talkChordLabel: talkChordLabel(),
  wakeWord: !!settings.wakeWord, shortcuts: core.effectiveShortcuts(settings), perms: macPerms()
} : null);
ipcMain.on('assimilis:welcome-set', (e, patch) => {
  if (patch && typeof patch === 'object' && (patch.handsMode === 'ask' || patch.handsMode === 'auto')) settings.handsV = 2;
  if (!fromLocal(e) || !patch || typeof patch !== 'object') return;
  const p = {};
  if (patch.handsMode === 'ask' || patch.handsMode === 'auto') p.handsMode = patch.handsMode;
  for (const k of ['speakAll', 'talkHold', 'wakeWord']) if (typeof patch[k] === 'boolean') p[k] = patch[k];
  const wakeChanged = 'wakeWord' in p && p.wakeWord !== !!settings.wakeWord;
  const holdChanged = 'talkHold' in p && p.talkHold !== (settings.talkHold !== false);
  Object.assign(settings, p); save();
  if (wakeChanged) { stopWake(); startWake(); }
  if (holdChanged) { if (settings.talkHold) startTalkHook(); else stopTalkHook(); }
  refreshTray();
});
ipcMain.on('assimilis:welcome-pane', (e, name) => { if (fromLocal(e) && process.platform === 'darwin' && MAC_PANES[name]) shell.openExternal(MAC_PANES[name]); });
ipcMain.on('assimilis:welcome-hear', (e) => { if (fromLocal(e)) testSound().catch(() => {}); });
ipcMain.handle('assimilis:welcome-tour', (e) => { if (!fromLocal(e)) return null; mood('happy', 4000); showOnScreen(tourPayload(), true); return true; });
ipcMain.on('assimilis:welcome-done', (e) => { if (!fromLocal(e)) return; settings.welcomed = true; save(); if (welcomeWin) welcomeWin.close(); mood('happy', 3000); });
ipcMain.on('assimilis:open-world', (e) => { if (fromLocal(e)) showWorld(); });
ipcMain.on('assimilis:quick', (e, listen) => { if (fromLocal(e)) showQuick(!!listen); });
ipcMain.on('assimilis:hide-quick', (e) => { if (fromLocal(e) && quickWin) quickWin.hide(); });
ipcMain.on('assimilis:quick-height', (e, h) => {
  if (!fromLocal(e) || !quickWin) return;
  const height = Math.min(640, Math.max(180, Math.round(Number(h) || 420)));
  const [x, y] = quickWin.getPosition(); const [w, oldH] = quickWin.getSize();
  if (height === oldH) return;
  const bottom = quickBottom || (y + oldH);
  const area = screen.getDisplayMatching({ x, y, width: w, height: oldH }).workArea;
  // Keep the input where it is: the box grows upwards, so the answer appears above it.
  quickMovedByUs = Date.now();
  quickWin.setBounds({ x, y: Math.max(area.y, bottom - height), width: w, height });
});
ipcMain.on('assimilis:drag', (e, dx, dy) => {   // dragging the resting character
  if (!fromLocal(e) || !buddyWin || settings.follow) return;
  const [x, y] = buddyWin.getPosition();
  const nx = Math.round(x + (Number(dx) || 0)), ny = Math.round(y + (Number(dy) || 0));
  buddyWin.setPosition(nx, ny, false);
  settings.position = { x: nx, y: ny };
});
ipcMain.on('assimilis:drag-end', (e) => { if (fromLocal(e)) save(); });

// ---------- Start ----------
if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();
// A second start brings the app forward. With a flag (`--talk`, `--summon`, `--ask`, `--list`, `--panel`, `--world`,
// `--stop`) it does that instead, so a desktop that can't give an app global keys (Linux on Wayland) can bind them.
function runCliFlag(argv) {
  const act = core.cliAction(argv);
  if (!act) return false;
  if (act === 'talk') {
    if (talk.state === 'free') talkAction(talk.tapWhileFree());           // pressed again: send
    else if (!asking && !handsRunning) talkAction(talk.startFree(Date.now()));
    return true;
  }
  if (SHORTCUT_ACTIONS[act]) SHORTCUT_ACTIONS[act]();
  return true;
}
app.on('second-instance', (e, argv) => { if (!runCliFlag(argv)) showQuick(false); });
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-transparent-visuals');

app.whenReady().then(() => {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  settings = core.loadSettings(settingsFile);
  talk.setChord(settings.talkChord);
  if (process.platform === 'darwin' && app.dock) app.dock.hide();   // no taskbar button: it lives in the tray

  // Microphone only for the quick box and the owner's own server; nothing else asks for anything.
  const allow = (wc, permission, origin) => {
    if (!['media', 'clipboard-sanitized-write', 'notifications'].includes(permission)) return false;
    const url = origin || (wc && wc.getURL()) || '';
    return url.startsWith('file://') || core.isSameOrigin(url, settings.origin) || (hereOrigin && core.isSameOrigin(url, hereOrigin));
  };
  for (const s of [session.defaultSession, session.fromPartition(PARTITION)]) {
    s.setPermissionRequestHandler((wc, permission, cb, details) => cb(allow(wc, permission, details && details.requestingUrl)));
    s.setPermissionCheckHandler((wc, permission, origin) => allow(wc, permission, origin));
  }

  loadChat();
  loadFloatingChat();
  applyLogin();
  createBuddy();
  startLooking();
  createTray();
  registerShortcuts();
  startUpdateChecks();
  startLink();
  startTalkHook();
  if (!SMOKE) setInterval(updateEsc, 250);
  if (!SMOKE) setInterval(() => reminderTick().catch(() => {}), 15000);
  if (!SMOKE) setInterval(() => {
    if (settings.autoHide && buddyWin && buddyWin.isVisible() && !asking && !handsRunning && Date.now() - lastJarvisAt > 60000) { buddyWin.hide(); stopFollow(); }
  }, 5000);
  if (!SMOKE) setInterval(() => { if (talkHook && !asking && !handsRunning && lastUserInput && Date.now() - lastUserInput > 10 * 60 * 1000 && moodNow !== 'sleepy') mood('sleepy'); }, 30000);
  // Only the one model file, readable by the wake window's speech worker (which runs from a blob: origin).
  protocol.handle('assimilis-model', async () => {
    const r = await net.fetch(pathToFileURL(wakeModelFile()).toString());
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/gzip', 'access-control-allow-origin': '*' } });
  });
  startWake();
  if (!SMOKE) startHesSensorLoop();
  if (brainIsHere()) startHere().then(() => { if (hereOrigin) createWorld(); });
  if (!settings.origin && !localUsable() && !brainIsHere()) showSetup();
  else { if (!brainIsLocal()) createWorld(); if (!settings.welcomed && !SMOKE) showWelcome(); }
  // Started with a flag (`Assimilis-<version>.AppImage --talk`): do it once the windows are up.
  if (!SMOKE && core.cliAction(process.argv)) setTimeout(() => runCliFlag(process.argv), 800);

  if (SMOKE) {   // `npm run smoke`: start, show the character, prove the windows load, then quit.
    setTimeout(async () => {
      const mode = buddyWin ? await buddyWin.webContents.executeJavaScript('window.__buddyMode && window.__buddyMode()', true).catch(() => '') : '';
      console.log(JSON.stringify({ smoke: 'ok', buddy: !!buddyWin, mode, tray: !!tray, setup: !!setupWin }));
      quitting = true; app.quit();
    }, 4000);
  }
});

app.on('will-quit', () => { stopHesSensorLoop(); stopHere(); if (weMuted) muteForListening(false); globalShortcut.unregisterAll(); stopFollow(); stopTalkHook(); stopWake(); if (linkTimer) clearInterval(linkTimer); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => { if (!quitting) e.preventDefault(); });
