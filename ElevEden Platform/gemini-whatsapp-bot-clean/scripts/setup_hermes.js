'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { execFileSync } = require('child_process');

function readOptional(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}

function writeBackedUp(file, content, mode = 0o600) {
  const original = readOptional(file);
  if (original === content && fs.existsSync(file)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file) && !fs.existsSync(file + '.eden.backup')) {
    fs.copyFileSync(file, file + '.eden.backup', fs.constants.COPYFILE_EXCL);
    fs.chmodSync(file + '.eden.backup', mode);
  }
  const temporary = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  fs.writeFileSync(temporary, content, { mode });
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(temporary, file);
      return;
    } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        try { fs.unlinkSync(temporary); } catch {}
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 * (i + 1));
    }
  }
}

function mergeEnv(original, updates) {
  const pending = new Map(Object.entries(updates));
  const lines = original.split(/\r?\n/).map(line => {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!match || !Object.hasOwn(updates, match[1])) return line;
    pending.delete(match[1]);
    return match[1] + '=' + JSON.stringify(updates[match[1]]);
  });
  while (lines.at(-1) === '') lines.pop();
  for (const [key, value] of pending) lines.push(key + '=' + JSON.stringify(value));
  return lines.join('\n') + '\n';
}

async function setupHermes({
  appDir = path.resolve(__dirname, '..'),
  reaDir = path.resolve(appDir, '..', '..', 'rea'),
  env = process.env,
  yes = false,
  log = console.log,
} = {}) {
  const cli = path.join(reaDir, 'scripts', 'rea.mjs');
  const resolver = path.join(reaDir, 'dist', 'application', 'HermesClientHome.js');
  if (!fs.existsSync(resolver) || !fs.existsSync(path.join(reaDir, 'skills', 'reverse-engineer-anything', 'SKILL.md'))) {
    throw new Error('Build the vendored REA first: in ' + reaDir + ', run npm ci && npm run build:cached.');
  }
  const dotenv = require('dotenv');
  const appEnvPath = path.join(appDir, '.env');
  const original = readOptional(appEnvPath);
  const parsed = dotenv.parse(original);
  const key = env.HERMES_API_KEY || parsed.HERMES_API_KEY || crypto.randomBytes(24).toString('hex');
  const url = env.HERMES_API_URL || parsed.HERMES_API_URL || 'http://127.0.0.1:8642/v1';
  if (key.length < 16 || /[\r\n]/.test(key)) throw new Error('HERMES_API_KEY must contain at least 16 characters and no newlines. Existing credentials were not changed.');
  const endpoint = new URL(url);
  if (!['http:', 'https:'].includes(endpoint.protocol)) throw new Error('HERMES_API_URL must use HTTP or HTTPS.');
  const { resolveHermesClientHome } = await import(pathToFileURL(resolver).href);
  const profile = resolveHermesClientHome(env.HOME || os.homedir(), process.platform, env);
  // Bind each child to the resolved profile, including sticky profiles.
  const childEnv = { ...env, HERMES_HOME: profile };
  delete childEnv.npm_command;
  const runRea = args => JSON.parse(execFileSync(process.execPath, [cli, ...args, '--json'], {
    cwd: appDir, env: childEnv, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024,
  }));
  const plan = runRea(['setup', '--client', 'hermes', '--dry-run']);
  if (plan.status !== 'planned') throw new Error('REA setup could not produce a plan.');
  log(JSON.stringify({ profile, rea: plan, eden: {
    persona: path.join(profile, 'SOUL.md'),
    bridge: path.join(profile, 'skills', 'eden-whatsapp-bridge', 'SKILL.md'),
    environment: [path.join(appDir, '.env'), path.join(profile, '.env')],
    backups: 'REA uses .rea.backup; Eden uses .eden.backup for existing changed files.',
  } }, null, 2));
  if (!yes) {
    log('Preview only. Apply with: bash scripts/setup_hermes.sh --yes');
    return { profile, status: 'planned' };
  }

  // REA owns additive YAML registration, the entire skill bundle, backups,
  // rollback and readback. A lone SKILL.md cannot provide working MCP tools.
  const result = runRea(['setup', '--client', 'hermes', '--yes']);
  if (result.status !== 'ready') throw new Error('REA setup did not finish ready.');
  writeBackedUp(appEnvPath, mergeEnv(original, { HERMES_API_KEY: key, HERMES_API_URL: url }));
  const profileEnv = path.join(profile, '.env');
  writeBackedUp(profileEnv, mergeEnv(readOptional(profileEnv), {
    API_SERVER_ENABLED: 'true', API_SERVER_HOST: '127.0.0.1', API_SERVER_PORT: '8642',
    API_SERVER_KEY: key, HERMES_WORKING_DIR: appDir,
  }));
  writeBackedUp(path.join(profile, 'SOUL.md'), fs.readFileSync(path.join(appDir, 'hermes', 'SOUL.md'), 'utf8'));
  writeBackedUp(path.join(profile, 'skills', 'eden-whatsapp-bridge', 'SKILL.md'),
    fs.readFileSync(path.join(appDir, 'hermes', 'skills', 'eden-whatsapp-bridge', 'SKILL.md'), 'utf8'));
  const doctor = runRea(['doctor', '--client', 'hermes', '--skill']);
  if (!doctor.healthy) throw new Error('REA registration/skill verification failed; run scoped REA doctor for details.');
  log('Installed REA MCP and its full skill bundle in ' + profile + '. Existing model credentials preserved.');
  log('Hermes needs its MCP dependency extra: hermes pm install --extra mcp.');
  log('Restart Hermes with this HERMES_HOME and restart Eden to load the bridge settings. No services were started.');
  return { profile, status: 'ready', doctor };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some(a => !['--yes', '--dry-run'].includes(a)) || (args.includes('--yes') && args.includes('--dry-run'))) {
    console.error('Usage: node scripts/setup_hermes.js [--dry-run | --yes]');
    process.exitCode = 1;
  } else setupHermes({ yes: args.includes('--yes') }).catch(e => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { setupHermes, mergeEnv };
