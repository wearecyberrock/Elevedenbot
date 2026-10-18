'use strict';

const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { resolveHermesBinary } = require('../modules/platform/hermesAdapter');

function gatewayLaunch(env = process.env) {
  const key = String(env.HERMES_API_KEY || '').trim();
  if (key.length < 16 || /[\r\n]/.test(key)) {
    throw new Error('Configure HERMES_API_KEY (at least 16 characters) in the app environment. Existing credentials were preserved.');
  }
  const url = new URL(env.HERMES_API_URL || 'http://127.0.0.1:8642/v1');
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || !['', '/', '/v1', '/v1/'].includes(url.pathname)) {
    throw new Error('This local gateway setup requires HERMES_API_URL=http://127.0.0.1:<port>/v1. Remote/profile gateways require their own service configuration.');
  }
  const binary = resolveHermesBinary(env);
  if (!binary) throw new Error('Hermes executable not found or not executable. Install the runtime or set HERMES_CLI_PATH.');
  return {
    binary,
    args: ['gateway', 'run', '--replace', '--external-supervisor'],
    env: {
      ...env,
      API_SERVER_ENABLED: 'true',
      API_SERVER_HOST: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname.replace(/[\[\]]/g, ''),
      API_SERVER_PORT: url.port || '80',
      API_SERVER_KEY: key,
      HERMES_WORKING_DIR: path.resolve(__dirname, '..'),
    },
  };
}

if (require.main === module) {
  try {
    require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
    const mode = process.argv[2];
    if (mode === '--readiness-url') {
      const port = Number(process.env.PORT || 3000);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid dashboard PORT');
      console.log('http://127.0.0.1:' + port + '/ready');
    } else {
      if (mode && mode !== '--check') throw new Error('Usage: node scripts/start_hermes_gateway.js [--check | --readiness-url]');
      const launch = gatewayLaunch();
      if (mode === '--check') {
        const version = spawnSync(launch.binary, ['--version'], {
          env: launch.env, cwd: path.resolve(__dirname, '..'), timeout: 10000, stdio: 'ignore',
        });
        if (version.error || version.status !== 0) throw new Error('Hermes --version failed. Repair the installed runtime before starting services.');
        console.log('Hermes runtime launch and local API configuration validated; no inference was run.');
      } else {
        const child = spawn(launch.binary, launch.args, { env: launch.env, cwd: path.resolve(__dirname, '..'), stdio: 'inherit' });
        for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
        child.on('error', () => { console.error('Hermes gateway could not start'); process.exitCode = 1; });
        child.on('exit', code => { process.exitCode = code ?? 1; });
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { gatewayLaunch };
