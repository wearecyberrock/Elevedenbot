'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const dotenv = require('dotenv');
const { resolveHermesBinary } = require('../modules/platform/hermesAdapter');
const { mergeEnv } = require('./setup_hermes');

const KEY_NAME = /^(?:[A-Z0-9]+_)*(OPENAI|GEMINI|GOOGLE)_API_KEYS?(?:_[A-Z0-9]+)*$/;
const URLS = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
  openai: 'https://api.openai.com/v1/models',
};

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

function optional(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw new Error('Cannot read an approved credential source'); }
}

function splitKeys(value) {
  if (typeof value !== 'string') return [];
  let values;
  try { values = value.trim().startsWith('[') ? JSON.parse(value) : value.split(/[\s,;]+/); }
  catch { return []; }
  return Array.isArray(values) ? values.filter(key => typeof key === 'string' && key.length >= 16 &&
    !/^(?:your_|example|placeholder|replace|\$\{|op:\/\/|secret:\/\/)/i.test(key)) : [];
}

function discoverKeys(sources) {
  const keys = { gemini: [], openai: [] };
  const seen = { gemini: new Map(), openai: new Map() };
  for (const { label, values } of sources) {
    // Prefer the profile's existing canonical pool ordering for stable reruns.
    const names = Object.keys(values).filter(name => KEY_NAME.test(name)).sort((a, b) =>
      Number(!/^(?:GOOGLE|OPENAI)_API_KEY(?:_\d+)?$/.test(a)) - Number(!/^(?:GOOGLE|OPENAI)_API_KEY(?:_\d+)?$/.test(b)) ||
      a.localeCompare(b, 'en', { numeric: true }));
    for (const variable of names) {
      const provider = KEY_NAME.exec(variable)[1] === 'OPENAI' ? 'openai' : 'gemini';
      for (const secret of splitKeys(values[variable])) {
        if (seen[provider].has(secret)) {
          seen[provider].get(secret).sources.push({ source: label, variable });
        } else {
          const entry = { secret, sources: [{ source: label, variable }] };
          seen[provider].set(secret, entry);
          keys[provider].push(entry);
        }
      }
    }
  }
  if (keys.gemini.length + keys.openai.length > 32) throw new Error('More than 32 distinct keys found; use a smaller approved source set.');
  return keys;
}

function safeInventory(keys) {
  return Object.fromEntries(Object.entries(keys).map(([provider, entries]) => [provider, {
    distinctKeys: entries.length,
    accountsVerified: false,
    sources: entries.map((entry, index) => ({ key: index + 1, locations: entry.sources })),
  }]));
}

function poolAliases(keys) {
  const updates = {};
  for (const [provider, base] of [['gemini', 'GOOGLE_API_KEY'], ['openai', 'OPENAI_API_KEY']]) {
    keys[provider].forEach((entry, i) => { updates[base + (i ? '_' + (i + 1) : '')] = entry.secret; });
  }
  return updates;
}

async function catalogModels(provider, secret, fetchImpl) {
  try {
    const response = await fetchImpl(URLS[provider], {
      headers: provider === 'gemini' ? { 'x-goog-api-key': secret } : { Authorization: 'Bearer ' + secret },
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { status: response.status, models: [] };
    const json = await response.json();
    const models = provider === 'gemini'
      ? (json.models || []).filter(row => row.supportedGenerationMethods?.includes('generateContent')).map(row => row.name?.replace(/^models\//, ''))
      : (json.data || []).map(row => row.id);
    return { status: 200, models: models.filter(model => typeof model === 'string') };
  } catch { return { status: 0, models: [] }; }
}

function chooseRoutes(catalogs) {
  const gemini = [...new Set(catalogs.gemini.flatMap(row => row.models))]
    .filter(model => /^gemini-\d+(?:\.\d+)?-flash$/.test(model))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).slice(0, 2);
  const openai = new Set(catalogs.openai.flatMap(row => row.models));
  const smallOpenAI = ['gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini'].find(model => openai.has(model));
  return [
    ...gemini.map(model => ({ provider: 'gemini', model })),
    ...(smallOpenAI ? [{ provider: 'openai-api', model: smallOpenAI }] : []),
  ];
}

function hasInlineSecret(value) {
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) =>
    (/^(?:api_key|token|password|secret|access_token)$/i.test(key) && Boolean(child)) || hasInlineSecret(child));
}

function combineRoutes(existing, additions) {
  if (!Array.isArray(existing) || hasInlineSecret(existing)) {
    throw new Error('Existing fallback configuration needs review; inline credentials and non-list settings were preserved.');
  }
  for (const route of existing) {
    if (!route || typeof route.provider !== 'string' || typeof route.model !== 'string') throw new Error('Existing fallback route is invalid; it was preserved.');
    if (route.base_url) {
      const url = new URL(route.base_url);
      if (url.username || url.password || url.search || url.hash) throw new Error('Credential-bearing fallback URLs require the protected configuration workflow.');
    }
    for (const field of ['key_env', 'api_key_env']) {
      if (route[field] && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(route[field])) throw new Error('Existing fallback key references are invalid; configuration was preserved.');
    }
  }
  const result = existing.slice();
  for (const route of additions) {
    if (!result.some(entry => entry.provider === route.provider && entry.model === route.model && !entry.base_url)) result.push(route);
  }
  return result;
}

function nativeConfig(binary, args, { env, appDir }) {
  try {
    return execFileSync(binary, ['config', ...args], {
      cwd: appDir, env, encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    // CLI output can include credentials/configuration. Never forward it.
    throw new Error('Hermes configuration command failed; existing primary/provider settings were not replaced.');
  }
}

function readRoutes(runConfig, binary, options) {
  const output = runConfig(binary, ['get', 'fallback_providers', '--json'], options);
  try { return JSON.parse(output); }
  catch { throw new Error('Hermes returned invalid fallback configuration data; raw output was withheld.'); }
}

function privateBackup(file, suffix) {
  const backup = file + suffix;
  if (fs.existsSync(file) && !fs.existsSync(backup)) fs.writeFileSync(backup, fs.readFileSync(file), { flag: 'wx', mode: 0o600 });
}

function atomicEnvironment(file, content, expected) {
  const current = optional(file);
  if (current !== expected) throw new Error('Provider configuration changed concurrently; no edits were overwritten.');
  if (current === content) return;
  const temporary = file + '.eden-fallback-' + process.pid;
  try {
    fs.writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 });
    if (fs.existsSync(file)) {
      const stat = fs.statSync(file);
      fs.chownSync(temporary, stat.uid, stat.gid);
      fs.chmodSync(temporary, stat.mode & 0o770);
    }
    if (optional(file) !== expected) throw new Error('Provider configuration changed concurrently; no edits were overwritten.');
    fs.renameSync(temporary, file);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}

async function setupFallbacks({
  appDir = path.resolve(__dirname, '..'), home, env = process.env, envFiles = [],
  apply = false, fetchImpl = globalThis.fetch, runConfig = nativeConfig, log = console.log,
} = {}) {
  const appEnv = dotenv.parse(optional(path.join(appDir, '.env')));
  const effective = { ...appEnv, ...env };
  home = path.resolve(home || effective.HERMES_HOME || path.join(os.homedir(), '.hermes'));
  const profileEnvFile = path.join(home, '.env');
  const profileOriginal = optional(profileEnvFile);
  const sources = [
    { label: 'Hermes profile .env', values: dotenv.parse(profileOriginal) },
    { label: 'app .env', values: appEnv },
    { label: 'runtime environment', values: env },
  ];
  const configDir = path.join(appDir, 'config');
  const configFiles = fs.existsSync(configDir) ? fs.readdirSync(configDir).filter(name => name.endsWith('.env')).map(name => path.join(configDir, name)) : [];
  if (envFiles.some(file => !fs.existsSync(path.resolve(file)))) throw new Error('An explicitly selected environment file is missing.');
  for (const file of [...configFiles, ...envFiles.map(file => path.resolve(file))]) {
    sources.push({ label: path.basename(file), values: dotenv.parse(optional(file)) });
  }
  const keys = discoverKeys(sources);
  const inventory = safeInventory(keys);
  log(JSON.stringify({ inventory, inferenceVerified: false }, null, 2));
  if (!apply) {
    log('Inventory only. Apply with node scripts/setup_hermes_fallbacks.js --apply. Key values were not printed.');
    return { inventory, applied: false };
  }
  for (const source of sources) {
    for (const [variable, value] of Object.entries(source.values)) {
      const provider = /^(?:[A-Z0-9]+_)*OPENAI_(?:BASE_URL|API_BASE_URL)$/.test(variable) ? 'openai'
        : /^(?:[A-Z0-9]+_)*(?:GEMINI|GOOGLE)_BASE_URL$/.test(variable) ? 'gemini' : null;
      if (!provider || !keys[provider].length || !String(value || '').trim()) continue;
      const url = new URL(String(value));
      const standard = provider === 'openai' ? url.origin === 'https://api.openai.com' : url.origin === 'https://generativelanguage.googleapis.com';
      if (!standard || url.username || url.password || url.search || url.hash) {
        throw new Error('A custom ' + provider + ' endpoint is configured; automatic key import was refused to preserve credential routing.');
      }
    }
  }
  if (!keys.gemini.length && !keys.openai.length) throw new Error('No usable OpenAI/Gemini key variables found in the approved sources. Use --env-file for another authorized environment file.');
  const binary = resolveHermesBinary(effective);
  if (!binary) throw new Error('Hermes executable is unavailable; run the production service setup first.');
  if (!fs.existsSync(path.join(home, 'config.yaml'))) throw new Error('Hermes profile config.yaml is missing. Select the gateway profile with --home.');
  for (const file of [profileEnvFile, path.join(home, 'config.yaml')]) {
    if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw new Error('Symlinked provider configuration requires its existing protected configuration workflow.');
  }
  const lockFile = path.join(home, '.eden-fallback-setup.lock');
  const lock = fs.openSync(lockFile, 'wx', 0o600);
  try {
    const cliEnv = { ...effective, HERMES_HOME: home };
    const options = { env: cliEnv, appDir };
    const beforeConfig = optional(path.join(home, 'config.yaml'));
    const existing = readRoutes(runConfig, binary, options);
    const catalogs = { gemini: [], openai: [] };
    for (const provider of ['gemini', 'openai']) {
      for (const entry of keys[provider]) {
        const catalog = await catalogModels(provider, entry.secret, fetchImpl);
        catalogs[provider].push(catalog);
        log(JSON.stringify({ provider, key: catalogs[provider].length, catalogHttpStatus: catalog.status, inferenceVerified: false }));
      }
    }
    const additions = chooseRoutes(catalogs);
    if (!additions.length) throw new Error('No supported backup models could be confirmed from provider catalogs. Credentials and primary model were preserved.');
    const chain = combineRoutes(existing, additions);
    const updates = poolAliases(keys);
    const nextEnv = mergeEnv(profileOriginal, updates);
    if (optional(path.join(home, 'config.yaml')) !== beforeConfig) throw new Error('Hermes config changed during discovery; retry without overwriting those edits.');
    privateBackup(profileEnvFile, '.eden-fallback.backup');
    privateBackup(path.join(home, 'config.yaml'), '.eden-fallback.backup');
    atomicEnvironment(profileEnvFile, nextEnv, profileOriginal);
    try {
      if (!same(chain, existing)) runConfig(binary, ['set', 'fallback_providers', JSON.stringify(chain)], options);
      const verified = readRoutes(runConfig, binary, options);
      if (!same(verified, chain)) throw new Error('Fallback configuration readback did not match.');
    } catch (error) {
      let restoreEnv = false;
      try {
        const current = readRoutes(runConfig, binary, options);
        if (same(current, existing)) restoreEnv = true;
        else if (same(current, chain)) {
          runConfig(binary, ['set', 'fallback_providers', JSON.stringify(existing)], options);
          restoreEnv = same(readRoutes(runConfig, binary, options), existing);
        }
      } catch { /* Keep keys available if the config state cannot be established. */ }
      if (restoreEnv && optional(profileEnvFile) === nextEnv) atomicEnvironment(profileEnvFile, profileOriginal, nextEnv);
      throw new Error('Fallback configuration failed verification. Private backups were kept; inspect configuration before restarting.');
    }
    const result = {
      applied: true, inventory, fallbackRoutes: additions, inferenceVerified: false,
      catalogs: Object.fromEntries(Object.entries(catalogs).map(([provider, rows]) => [provider, rows.map((row, i) => ({ key: i + 1, httpStatus: row.status }))])),
    };
    log(JSON.stringify(result, null, 2));
    log('Native credential pools and fallback routes configured. Restart hermes-gateway and eleveden, then test a real reply.');
    return result;
  } finally { fs.closeSync(lock); fs.unlinkSync(lockFile); }
}

if (require.main === module) {
  const args = process.argv.slice(2), options = { envFiles: [] };
  try {
    while (args.length) {
      const arg = args.shift();
      if (arg === '--apply') options.apply = true;
      else if (arg === '--home' && args[0]) options.home = args.shift();
      else if (arg === '--env-file' && args[0]) options.envFiles.push(args.shift());
      else throw new Error('Usage: node scripts/setup_hermes_fallbacks.js [--apply] [--home path] [--env-file path]');
    }
    setupFallbacks(options).catch(error => { console.error(error.message); process.exitCode = 1; });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { setupFallbacks, discoverKeys, safeInventory, poolAliases, chooseRoutes, combineRoutes };
