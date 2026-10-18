'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const { mergeEnv } = require('./setup_hermes');
const { gatewayLaunch } = require('./start_hermes_gateway');

// Provision only the local ElevEden -> Hermes transport. Model/provider secrets,
// accounts, profiles and sessions are never copied or changed here.
function configureLocalHermesUnlocked({ appDir, env }) {
  const file = path.join(appDir, '.env');
  if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw new Error('App .env must be a regular file; existing configuration was preserved.');
  let original = '';
  try { original = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const parsed = dotenv.parse(original);
  const effective = { ...parsed, ...env };
  const key = String(effective.HERMES_API_KEY || '').trim() || crypto.randomBytes(32).toString('hex');
  const url = String(effective.HERMES_API_URL || '').trim() || 'http://127.0.0.1:8642/v1';
  const launch = gatewayLaunch({ ...effective, HERMES_API_KEY: key, HERMES_API_URL: url });
  const values = { HERMES_API_KEY: key, HERMES_API_URL: url, HERMES_CLI_PATH: launch.binary };
  const updates = Object.fromEntries(Object.entries(values).filter(([name]) => !String(parsed[name] || '').trim()));
  // Refuse conflicting shell overrides instead of silently preparing different
  // credentials from those the service's EnvironmentFile will actually load.
  for (const [name, value] of Object.entries(values)) {
    const originalValue = String(parsed[name] || '').trim();
    const comparable = name === 'HERMES_CLI_PATH' && originalValue ? path.resolve(originalValue) : originalValue;
    if (originalValue && comparable !== value) {
      throw new Error(name + ' differs between the shell and app configuration. Existing settings were preserved.');
    }
  }
  if (!Object.keys(updates).length) return { updated: false, apiConfigured: true, runtimeFound: true };
  const content = mergeEnv(original, updates);
  const stat = fs.existsSync(file) ? fs.statSync(file) : fs.statSync(appDir);
  const backup = file + '.before-production-fix';
  if (fs.existsSync(file) && !fs.existsSync(backup)) {
    // Create privately before writing any original content.
    fs.writeFileSync(backup, original, { mode: 0o600, flag: 'wx' });
  }
  const temporary = file + '.production-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
  try {
    fs.writeFileSync(temporary, content, { mode: 0o600, flag: 'wx' });
    fs.chownSync(temporary, stat.uid, stat.gid);
    // Preserve an existing service group's access without granting world access.
    fs.chmodSync(temporary, stat.isFile() ? stat.mode & 0o770 : 0o600);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== original) throw new Error('App configuration changed during setup; retry without overwriting those edits.');
    fs.renameSync(temporary, file);
  } finally {
    try { fs.unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return { updated: true, apiConfigured: true, runtimeFound: true };
}

function configureLocalHermes({ appDir = path.resolve(__dirname, '..'), env = process.env } = {}) {
  const lock = path.join(appDir, '.env.production.lock');
  const fd = fs.openSync(lock, 'wx', 0o600);
  try { return configureLocalHermesUnlocked({ appDir, env }); }
  finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}

if (require.main === module) {
  try {
    const result = configureLocalHermes();
    console.log(result.updated
      ? 'Configured missing local Hermes API settings securely; existing provider credentials preserved.'
      : 'Local Hermes API settings are already configured.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { configureLocalHermes };
