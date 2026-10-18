'use strict';
// Execute the actual setup script against disposable unit files and command
// doubles. Never touch the host systemd, SSH configuration or production data.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const quote = value => "'" + value.replace(/'/g, "'\\''") + "'";
function executable(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: 0o700 });
}
function run(file, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('/bin/bash', [file], { env });
    let output = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    child.on('error', reject);
    child.on('exit', code => { clearTimeout(timer); resolve({ code, output }); });
  });
}

(async () => {
  const work = path.join(root, 'work');
  fs.mkdirSync(work, { recursive: true });
  const lab = fs.mkdtempSync(path.join(work, 'systemd-'));
  try {
    async function scenario(name, options = {}) {
      const dir = path.join(lab, name);
      const app = path.join(dir, 'app with spaces');
      const units = path.join(dir, 'etc/systemd/system');
      const userUnit = path.join(dir, 'root/.config/systemd/user/hermes-gateway.service');
      const bin = path.join(dir, 'bin');
      for (const p of [units, path.dirname(userUnit), bin, path.join(app, 'scripts'), path.join(app, 'modules/platform')]) fs.mkdirSync(p, { recursive: true });
      fs.symlinkSync(process.execPath, path.join(bin, 'node'));
      for (const file of ['scripts/start_hermes_gateway.js', 'scripts/configure_local_hermes.js', 'scripts/setup_hermes.js', 'modules/platform/hermesAdapter.js']) fs.copyFileSync(path.join(root, file), path.join(app, file));
      const fakeHermes = path.join(dir, 'hermes');
      executable(fakeHermes, '#!/bin/sh\n[ "$1" = --version ] || exit 9\n[ "$SERVICE_CASE" != runtime-failure ] || exit 8\nexit 0\n');
      fs.writeFileSync(path.join(app, '.env'), 'HERMES_API_KEY=fixture-local-api-key-123456\nHERMES_CLI_PATH=' + fakeHermes + '\nPORT=3123\n');
      if (name === 'missing-api-settings') fs.writeFileSync(path.join(app, '.env'), 'HERMES_CLI_PATH=' + fakeHermes + '\nPORT=3123\n');
      const originalGateway = '[Unit]\nDescription=Preserve custom Hermes config\n[Service]\nUser=root\nEnvironment=HERMES_HOME=/custom/profile\nExecStart=/bin/true\nRestart=no\n[Install]\nWantedBy=default.target\n';
      const originalApp = '[Service]\nUser=agent\nEnvironment=CUSTOM_SETTING=preserved\nExecStart=/bin/true\nRestart=no\n[Install]\nWantedBy=default.target\n';
      if (!options.fresh && !options.promote) fs.writeFileSync(path.join(units, 'hermes-gateway.service'), originalGateway);
      if (!options.fresh) fs.writeFileSync(path.join(units, 'eleveden.service'), originalApp);
      if (!options.fresh) fs.writeFileSync(userUnit, originalGateway.replace('User=root\n', ''));
      const userLink = path.join(path.dirname(userUnit), 'default.target.wants/hermes-gateway.service');
      if (name === 'no-user-bus') {
        fs.mkdirSync(path.dirname(userLink), { recursive: true });
        fs.symlinkSync(userUnit, userLink);
      }
      executable(path.join(bin, 'id'), '#!/bin/sh\necho 0\n');
      executable(path.join(bin, 'sleep'), '#!/bin/sh\nexec /bin/sleep 0.1\n');
      const log = path.join(dir, 'commands.jsonl');
      executable(path.join(bin, 'systemctl'), '#!' + process.execPath + '\n' + `
const fs=require('fs'),args=process.argv.slice(2),mode=process.env.SERVICE_CASE;
fs.appendFileSync(process.env.SYSTEMCTL_LOG,JSON.stringify(args)+'\\n');
if(args.includes('--user') && ['no-user-bus','unreachable-user-manager'].includes(mode)) process.exit(1);
if(args[0]==='is-active' && args.includes('user@0.service') && mode==='no-user-bus') process.exit(3);
if(args[0]==='show' && args.includes('--property=Restart')) console.log(mode==='policy-conflict'?'no':'always');
if(args[0]==='is-active' && mode==='inactive') process.exit(3);
if(args[0]==='is-enabled' && mode==='disabled') process.exit(1);
`);
      executable(path.join(bin, 'curl'), '#!' + process.execPath + '\n' + `
const fs=require('fs'),args=process.argv.slice(2),mode=process.env.SERVICE_CASE;
const countFile=process.env.CURL_COUNT;
let count=0;try{count=Number(fs.readFileSync(countFile,'utf8'))}catch{}
fs.writeFileSync(countFile,String(count+1));
if(mode==='unreachable') process.exit(7);
const code=mode==='redirect'?'302':(mode==='degraded'||mode==='recover'&&count===0)?'503':'200';
const data=mode==='html'?'<html>login</html>':mode==='old-ready'?{status:'ready',hermes:{healthy:true}}:{status:code==='200'?'ready':'degraded',checks:{hermes:true,scheduler:true,whatsapp:code==='200'}};
fs.writeFileSync(args[args.indexOf('--output')+1],typeof data==='string'?data:JSON.stringify(data));
if(!args.includes('http://127.0.0.1:3123/ready'))process.exit(12);
if(args.includes('-L')||args.includes('--location'))process.exit(13);
process.stdout.write(code);
`);
      let source = fs.readFileSync(path.join(root, 'scripts/setup_production_systemd.sh'), 'utf8');
      source = source.replace('UNIT_DIR=/etc/systemd/system', 'UNIT_DIR=' + quote(units));
      source = source.replaceAll('/root/', dir + '/root/');
      // Quote the remapped user unit and link paths (the app path already has spaces).
      const script = path.join(app, 'scripts/setup_production_systemd.sh');
      fs.writeFileSync(script, source);
      const env = {
        PATH: bin + path.delimiter + process.env.PATH,
        NODE_PATH: process.env.NODE_PATH || path.join(root, 'node_modules'),
        SERVICE_CASE: name,
        SYSTEMCTL_LOG: log,
        CURL_COUNT: path.join(dir, 'curl-count'),
        READINESS_TIMEOUT_SECONDS: name === 'recover' ? '3' : '1',
      };
      const result = await run(script, env);
      const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
      return { ...result, calls, units, originalGateway, originalApp, userUnit, userLink };
    }

    const existing = await scenario('ready');
    assert.equal(existing.code, 0, existing.output);
    assert.match(existing.output, /Verified: both services enabled and active/);
    assert.match(existing.output, /Model inference and message delivery still require/);
    assert.equal(fs.readFileSync(path.join(existing.units, 'hermes-gateway.service'), 'utf8'), existing.originalGateway, 'system unit wins over stale user unit');
    assert.equal(fs.readFileSync(path.join(existing.units, 'eleveden.service'), 'utf8'), existing.originalApp, 'app user, command and environment preserved');
    for (const name of ['hermes-gateway', 'eleveden']) {
      assert.match(fs.readFileSync(path.join(existing.units, name + '.service.d/zz-eleveden-production.conf'), 'utf8'), /Restart=always\nRestartSec=5/);
    }
    assert(existing.calls.some(call => call.join(' ') === '--user disable --now hermes-gateway.service'));
    assert(existing.calls.some(call => call.join(' ') === 'reenable hermes-gateway.service eleveden.service'));

    const fresh = await scenario('fresh', { fresh: true });
    assert.equal(fresh.code, 0, fresh.output);
    const analysis = spawnSync('systemd-analyze', ['verify', '--man=no', path.join(fresh.units, 'hermes-gateway.service'), path.join(fresh.units, 'eleveden.service')], { encoding: 'utf8' });
    if (!analysis.error) assert.equal(analysis.status, 0, analysis.stderr);
    const promoted = await scenario('promote', { promote: true });
    assert.equal(promoted.code, 0, promoted.output);
    assert.match(fs.readFileSync(path.join(promoted.units, 'hermes-gateway.service'), 'utf8'), /User=root/);
    const noBus = await scenario('no-user-bus');
    assert.equal(noBus.code, 0, noBus.output);
    assert.equal(fs.existsSync(noBus.userLink), false);
    assert(fs.existsSync(noBus.userUnit), 'source user unit remains recoverable');
    const recovered = await scenario('recover');
    assert.equal(recovered.code, 0, recovered.output);
    const missingConfig = await scenario('missing-api-settings');
    assert.equal(missingConfig.code, 0, missingConfig.output);
    assert.match(missingConfig.output, /Configured missing local Hermes API settings securely/);

    for (const name of ['inactive', 'unreachable', 'redirect', 'html', 'old-ready', 'degraded', 'disabled', 'policy-conflict', 'runtime-failure', 'unreachable-user-manager']) {
      const failed = await scenario(name);
      assert.notEqual(failed.code, 0, name + ' must fail');
      assert(!failed.output.includes('You can close SSH'), name + ' must never print success');
      if (['runtime-failure', 'policy-conflict', 'unreachable-user-manager'].includes(name)) assert(!failed.calls.some(call => call[0] === 'restart'), 'preflight failure must not restart services');
    }
    console.log('PASS: setup enforces restart/boot policy, preserves existing services, migrates one gateway, validates real unit syntax, waits for recovery and rejects inactive services/redirects/bad JSON/missing runtime.');
  } finally { fs.rmSync(lab, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
