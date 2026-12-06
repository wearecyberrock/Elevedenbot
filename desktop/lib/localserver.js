// Assimilis on this computer: the bundled runtime (private Python, the World server, the Hermes agent; built by
// scripts/build-runtime.sh) started on 127.0.0.1 with its own data folder. Pure helpers here; main.js spawns it.
const fs = require('fs');
const path = require('path');

// Where the runtime is: inside the installed app, or (for development and tests) ASSIMILIS_RUNTIME.
function runtimeDir(resourcesPath, isPackaged, env) {
  if (env && env.ASSIMILIS_RUNTIME) return env.ASSIMILIS_RUNTIME;
  return isPackaged ? path.join(resourcesPath, 'runtime') : path.join(__dirname, '..', 'runtime');
}
function pythonPath(dir, platform) {
  if (platform === 'win32') return path.join(dir, 'python', 'python.exe');
  const bin = path.join(dir, 'python', 'bin');
  try { const p = fs.readdirSync(bin).find((f) => /^python3\.\d+$/.test(f)); if (p) return path.join(bin, p); } catch (_) {}
  return path.join(bin, 'python3');
}
function available(dir, platform) {
  return fs.existsSync(pythonPath(dir, platform)) && fs.existsSync(path.join(dir, 'server', 'server.py')) && fs.existsSync(path.join(dir, 'hermes'));
}
// Assimilis V2: the accounts service (the one login, HES, the Wha Gwan hub) runs beside the engine on this computer,
// and the engine's desktop gateway serves their pages and forwards /assimilis-api/ to it (server/api/desktop_gateway.py).
function accountsAvailable(dir) { return fs.existsSync(path.join(dir, 'controlplane', 'deployment_app.py')); }
function accountsState(dataDir) { return path.join(dataDir, 'accounts'); }
function ownerReady(dataDir) { return fs.existsSync(path.join(accountsState(dataDir), 'accounts.sqlite')); }
// Wha Gwan's linked phones (WhatsApp Web through Chrome): the link runs as this computer's user, with this app's own
// Node, its sockets in a private folder. On only when Chrome or Chromium is installed and the link's packages are in
// the runtime (scripts/build-runtime.sh).
// A Unix socket path must stay under about 104 characters (macOS) / 108 (Linux). The data folder can be deep (a long
// user name), so when it is, the sockets go to a short folder of this user's own: /tmp/assimilis-<uid>, made 0700 and
// refused if it is not ours or is a link.
function linkRun(dataDir) {
  const own = path.join(dataDir, 'run');
  if ((own + '/accounts.sock.pid').length <= 96) return own;
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
  const short = path.join('/tmp', 'assimilis-' + uid);
  try { fs.mkdirSync(short, { mode: 0o700 }); } catch (_) {}
  try {
    const st = fs.lstatSync(short);
    if (st.isSymbolicLink() || !st.isDirectory() || (typeof process.getuid === 'function' && st.uid !== uid)) return own;
    fs.chmodSync(short, 0o700);
    return short;
  } catch (_) { return own; }
}
function linkDir(dir) { return path.join(dir, 'organelle', 'channels', 'wahgwan', 'link'); }
function findChrome(platform, env) {
  if (env && env.CHROME && fs.existsSync(env.CHROME)) return env.CHROME;
  const home = (env && (env.HOME || env.USERPROFILE)) || '';
  const list = platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
       path.join(home, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')]
    : platform === 'win32'
      ? [path.join(env.PROGRAMFILES || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe'),
         path.join(env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google/Chrome/Application/chrome.exe')]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/opt/pw-browsers/chromium'];
  return list.find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } }) || '';
}
function linkAvailable(dir, platform, env) {
  return platform !== 'win32' && fs.existsSync(path.join(linkDir(dir), 'node_modules', 'whatsapp-web.js')) && !!findChrome(platform, env);
}
function linkEnv(base, dir, dataDir, platform) {
  const env = Object.assign({}, base, {
    ELECTRON_RUN_AS_NODE: '1',
    LINK_STATE: path.join(dataDir, 'wahgwan-link'),
    LINK_SOCKET: path.join(linkRun(dataDir), 'accounts.sock'),
    CHROME: findChrome(platform, base),
    PUPPETEER_SKIP_DOWNLOAD: '1',
    NODE_PATH: path.join(linkDir(dir), 'node_modules'),
    HERMES_PYTHON: pythonPath(dir, platform),
    HERMES_AGENT: path.join(dir, 'hermes'),
    HOME: dataDir
  });
  for (const k of ['NODE_OPTIONS', 'PYTHONHOME', 'PYTHONPATH']) delete env[k];
  return env;
}
function accountsEnv(base, dataDir, port, worldPort) {
  const env = Object.assign({}, base, {
    ASSIMILIS_ACCOUNTS_STATE: accountsState(dataDir),
    ASSIMILIS_ACCOUNTS_PORT: String(port),
    ASSIMILIS_ORIGIN: 'http://127.0.0.1:' + worldPort,
    ASSIMILIS_HES: '1',
    ASSIMILIS_WAHGWAN_HUB: '1',
    ASSIMILIS_DESKTOP: '1',
    ASSIMILIS_LINK_RUN: linkRun(dataDir),
    HERMES_HOME: path.join(dataDir, 'home'),
    HERMES_WEBUI_STATE_DIR: path.join(dataDir, 'home', 'webui'),
    HOME: dataDir,
    PYTHONUNBUFFERED: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    // UTF-8 everywhere: on Windows the owner password typed in the first-run window would otherwise be read in the
    // local code page, and a non-English password would never match at the (UTF-8) login page.
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8'
  });
  for (const k of ['PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENROUTER_API_KEY']) delete env[k];
  return env;
}
function openmausbotDir(dir) { return path.join(dir, 'components', 'openmausbot'); }
function openmausbotAvailable(dir) {
  const d = openmausbotDir(dir);
  return fs.existsSync(path.join(d, 'dist-server', 'index.js')) && fs.existsSync(path.join(d, 'dist', 'index.html'));
}
function opencodeBin(dir, platform) {
  return path.join(dir, 'components', 'opencode', 'bin', platform === 'win32' ? 'opencode.exe' : 'opencode');
}
function opendesignDir(dir) { return path.join(dir, 'components', 'opendesign'); }
function opendesignAvailable(dir) {
  return fs.existsSync(path.join(opendesignDir(dir), 'apps', 'daemon', 'dist', 'cli.js'));
}
function t3codeEntry(dir) { return path.join(dir, 'components', 't3code', 'apps', 'server', 'dist', 'bin.mjs'); }
function t3codeAvailable(dir) { return fs.existsSync(t3codeEntry(dir)); }
// The server's environment: only on this machine, its own home and state, the bundled agent, the World as home page.
// ohfPort: where Open Higgsfield's own app listens on this computer, when the runtime carries it. The World's server
// then serves it at /higgsfield (it sets the app's key and keeps it behind the World's own address).
function serverEnv(base, dir, dataDir, port, platform, ohfPort, accountsPort, desktopVersion, nodeBin, hesLanAccess) {
  const env = Object.assign({}, base, {
    ASSIMILIS_GATEWAY: '1',
    ASSIMILIS_ACCOUNTS_URL: 'http://127.0.0.1:' + (accountsPort || 8793),
    ASSIMILIS_ACCOUNTS_STATE: accountsState(dataDir),
    ASSIMILIS_HES_DIR: path.join(accountsState(dataDir), 'hes'),
    ASSIMILIS_HUD_URL: 'http://127.0.0.1:' + port + '/api/public/hud/summon',
    ASSIMILIS_HUD_TOKEN_FILE: path.join(dataDir, 'home', 'webui', 'hud_token'),
    HERMES_WEBUI_HOST: hesLanAccess ? '0.0.0.0' : '127.0.0.1',
    HERMES_WEBUI_PORT: String(port),
    HERMES_HOME: path.join(dataDir, 'home'),
    HERMES_WEBUI_STATE_DIR: path.join(dataDir, 'home', 'webui'),
    HERMES_WEBUI_AGENT_DIR: path.join(dir, 'hermes'),
    HERMES_WEBUI_PYTHON: pythonPath(dir, platform),
    HERMES_WEBUI_BOT_NAME: 'Assimilis',
    HERMES_WEBUI_CSP_FRAME_EXTRA: 'https://*.youtube.com https://*.youtube-nocookie.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com',
    ASSIMILIS_HOME: 'world',
    ASSIMILIS_DESKTOP_LOCAL: '1',
    ASSIMILIS_DESKTOP_VERSION: String(desktopVersion || ''),
    PYTHONUNBUFFERED: '1',
    PYTHONDONTWRITEBYTECODE: '1'
  });
  for (const k of ['PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV', 'HERMES_WEBUI_PASSWORD', 'HERMES_CONFIG_PATH',
    'ASSIMILIS_OPEN_HIGGSFIELD_PORT', 'ASSIMILIS_OPEN_HIGGSFIELD_PROXY', 'ASSIMILIS_OPEN_HIGGSFIELD_URL',
    'ASSIMILIS_MAUSBOT_DIR', 'ASSIMILIS_CODE_BIN', 'ASSIMILIS_OPENDESIGN_HOME', 'ASSIMILIS_T3CODE_ENTRY',
    'ASSIMILIS_NODE_BIN', 'ASSIMILIS_NODE_IS_ELECTRON']) delete env[k];
  if (nodeBin) Object.assign(env, { ASSIMILIS_NODE_BIN: String(nodeBin), ASSIMILIS_NODE_IS_ELECTRON: '1' });
  if (openmausbotAvailable(dir)) env.ASSIMILIS_MAUSBOT_DIR = openmausbotDir(dir);
  if (fs.existsSync(opencodeBin(dir, platform))) env.ASSIMILIS_CODE_BIN = opencodeBin(dir, platform);
  if (opendesignAvailable(dir)) env.ASSIMILIS_OPENDESIGN_HOME = opendesignDir(dir);
  if (t3codeAvailable(dir)) env.ASSIMILIS_T3CODE_ENTRY = t3codeEntry(dir);
  if (ohfPort) Object.assign(env, { ASSIMILIS_OPEN_HIGGSFIELD_PORT: String(ohfPort), ASSIMILIS_OPEN_HIGGSFIELD_PROXY: '1', ASSIMILIS_WORLD_PUBLIC_BASE: '/' });
  return env;
}
// Open Higgsfield's own app: a self-contained Next.js server in the runtime (scripts/build-runtime.sh, step 3b).
function higgsfieldDir(dir) { return path.join(dir, 'open-higgsfield'); }
function higgsfieldAvailable(dir) { return fs.existsSync(path.join(higgsfieldDir(dir), 'server.js')); }
// Its environment. It runs on this app's own Node (ELECTRON_RUN_AS_NODE), on this computer only, and sends its runs to
// the World's server here ("the platform" it expects is answered by webui/api/open_higgsfield/platform.py).
function higgsfieldEnv(base, port, worldPort) {
  const env = Object.assign({}, base, {
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    NEXT_TELEMETRY_DISABLED: '1',
    HF_API_BASE_URL: 'http://127.0.0.1:' + worldPort + '/api/public/higgsfield'
  });
  for (const k of ['NODE_OPTIONS', 'OPEN_HIGGSFIELD_READ_WRITE_TOKEN']) delete env[k];
  return env;
}
module.exports = { runtimeDir, pythonPath, available, serverEnv, openmausbotDir, openmausbotAvailable,
  opencodeBin, opendesignDir, opendesignAvailable, t3codeEntry, t3codeAvailable,
  higgsfieldDir, higgsfieldAvailable, higgsfieldEnv,
  accountsAvailable, accountsState, ownerReady, accountsEnv, linkRun, linkDir, findChrome, linkAvailable, linkEnv };
