'use strict';
// Real vendored REA setup + stdio MCP, using only isolated test profiles.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { setupHermes } = require('../scripts/setup_hermes');

(async () => {
  const root = path.resolve(__dirname, '..');
  const reaDir = process.env.REA_TEST_ROOT || path.resolve(root, '..', '..', 'rea');
  const scratch = path.join(root, 'work');
  fs.mkdirSync(scratch, { recursive: true });
  const lab = fs.mkdtempSync(path.join(scratch, 'hermes-rea-'));
  let client, transport;
  try {
    const appDir = path.join(lab, 'app');
    const account = path.join(lab, 'account');
    const profileRoot = path.join(account, 'custom hermes');
    const profile = path.join(profileRoot, 'profiles', 'coder');
    fs.mkdirSync(profile, { recursive: true });
    fs.mkdirSync(appDir);
    fs.cpSync(path.join(root, 'hermes'), path.join(appDir, 'hermes'), { recursive: true });
    fs.writeFileSync(path.join(profileRoot, 'active_profile'), 'coder\n');
    const originalYaml = '# Keep my model and other MCP server\nmodel:\n  default: existing-model\nmcp_servers:\n  other:\n    command: other-server\n    enabled: false\n';
    const originalEnv = '# Keep credentials\nOPENAI_API_KEY=test-fixture-only\nOTHER_SETTING=unchanged\n';
    fs.writeFileSync(path.join(profile, 'config.yaml'), originalYaml);
    fs.writeFileSync(path.join(profile, '.env'), originalEnv);
    fs.writeFileSync(path.join(appDir, '.env'), 'HERMES_API_KEY="test-bridge-key-0001"\nAPP_SETTING=keep\n');
    const env = { ...process.env, HOME: account, USERPROFILE: account, HERMES_HOME: profileRoot };
    for (const key of Object.keys(env)) if (/API_KEY|API_KE|API_TOKEN/.test(key)) delete env[key];
    const options = { appDir, reaDir, env, log: () => {} };
    const appEnvironment = fs.readFileSync(path.join(appDir, '.env'), 'utf8');
    fs.writeFileSync(path.join(appDir, '.env'), 'HERMES_API_KEY=short\n');
    await assert.rejects(setupHermes({ ...options, yes: true }), /at least 16/);
    assert.equal(fs.readFileSync(path.join(profile, 'config.yaml'), 'utf8'), originalYaml);
    assert(!fs.existsSync(path.join(profile, 'skills')));
    fs.writeFileSync(path.join(appDir, '.env'), appEnvironment);
    assert.equal((await setupHermes(options)).status, 'planned');
    assert.equal(fs.readFileSync(path.join(profile, 'config.yaml'), 'utf8'), originalYaml);
    assert.equal(fs.readFileSync(path.join(profile, '.env'), 'utf8'), originalEnv);
    assert(!fs.existsSync(path.join(profile, 'skills')), 'preview does not install files');
    const installed = await setupHermes({ ...options, yes: true });
    assert.equal(installed.status, 'ready');
    assert.equal(installed.profile, profile, 'sticky profile owns every change');
    const yaml = fs.readFileSync(path.join(profile, 'config.yaml'), 'utf8');
    assert(yaml.startsWith(originalYaml));
    assert.equal(fs.readFileSync(path.join(profile, 'config.yaml.rea.backup'), 'utf8'), originalYaml);
    const dotenv = require('dotenv');
    const configuredEnv = fs.readFileSync(path.join(profile, '.env'), 'utf8');
    assert(configuredEnv.startsWith(originalEnv));
    assert.equal(dotenv.parse(configuredEnv).API_SERVER_KEY, 'test-bridge-key-0001');
    assert.equal(fs.readFileSync(path.join(profile, '.env.eden.backup'), 'utf8'), originalEnv);
    assert.equal(dotenv.parse(fs.readFileSync(path.join(appDir, '.env'))).APP_SETTING, 'keep');
    const skill = path.join(profile, 'skills', 'reverse-engineer-anything');
    for (const relative of ['SKILL.md', ...fs.readdirSync(path.join(reaDir, 'skills', 'reverse-engineer-anything', 'references')).map(n => 'references/' + n)]) {
      assert.equal(fs.readFileSync(path.join(skill, relative), 'utf8'), fs.readFileSync(path.join(reaDir, 'skills', 'reverse-engineer-anything', relative), 'utf8'));
    }
    await setupHermes({ ...options, yes: true });
    assert.equal(fs.readFileSync(path.join(profile, 'config.yaml'), 'utf8'), yaml);
    assert.equal(fs.readFileSync(path.join(profile, '.env'), 'utf8'), configuredEnv);
    assert(!fs.existsSync(path.join(profileRoot, 'config.yaml')), 'default profile is untouched');

    // Launch the exact registered local REA entry point through its actual SDK.
    const reaRequire = createRequire(path.join(reaDir, 'package.json'));
    const { parse } = reaRequire('yaml');
    const registration = parse(yaml).mcp_servers.rea;
    const { Client } = reaRequire('@modelcontextprotocol/client');
    const { StdioClientTransport } = reaRequire('@modelcontextprotocol/client/stdio');
    client = new Client({ name: 'eden-rea-integration-test', version: '1.0.0' });
    transport = new StdioClientTransport({ ...registration, env: { ...env, ...registration.env, HERMES_HOME: profile }, stderr: 'pipe' });
    await client.connect(transport);
    const catalog = await client.listTools();
    assert(catalog.tools.some(t => t.name === 'analyze_javascript_application'));
    const target = path.join(lab, 'fixture app');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'app.js'), 'export function result() { return { marker: "EDEN_REA_TEST", count: 7 }; }\n');
    const analyzed = await client.callTool({ name: 'analyze_javascript_application', arguments: { input_path: target, format: 'directory' } });
    assert(!analyzed.isError, JSON.stringify(analyzed));
    assert(JSON.stringify(analyzed).includes('EDEN_REA_TEST'), 'real analysis returns fixture evidence');

    console.log('PASS: real REA setup, full skill bundle, sticky profile, backups, preserved credentials, idempotence, MCP discovery/analysis. Catalog tools: ' + catalog.tools.length);
  } finally {
    await client?.close();
    await transport?.close();
    fs.rmSync(lab, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
