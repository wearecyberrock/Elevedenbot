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
  return fs.existsSync(pythonPath(dir, platform)) && fs.existsSync(path.join(dir, 'webui', 'server.py')) && fs.existsSync(path.join(dir, 'hermes'));
}
// The server's environment: only on this machine, its own home and state, the bundled agent, the World as home page.
function serverEnv(base, dir, dataDir, port, platform) {
  const env = Object.assign({}, base, {
    HERMES_WEBUI_HOST: '127.0.0.1',
    HERMES_WEBUI_PORT: String(port),
    HERMES_HOME: path.join(dataDir, 'home'),
    HERMES_WEBUI_STATE_DIR: path.join(dataDir, 'home', 'webui'),
    HERMES_WEBUI_AGENT_DIR: path.join(dir, 'hermes'),
    HERMES_WEBUI_PYTHON: pythonPath(dir, platform),
    HERMES_WEBUI_BOT_NAME: 'Assimilis',
    ASSIMILIS_HOME: 'world',
    ASSIMILIS_DESKTOP_LOCAL: '1',
    PYTHONUNBUFFERED: '1',
    PYTHONDONTWRITEBYTECODE: '1'
  });
  for (const k of ['PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV', 'HERMES_WEBUI_PASSWORD', 'HERMES_CONFIG_PATH']) delete env[k];
  return env;
}
module.exports = { runtimeDir, pythonPath, available, serverEnv };
