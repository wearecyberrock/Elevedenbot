'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dotenv = require('dotenv');
const { setupFallbacks, discoverKeys } = require('../scripts/setup_hermes_fallbacks');

(async () => {
  const work = path.resolve(__dirname, '../work'); fs.mkdirSync(work, { recursive: true });
  const lab = fs.mkdtempSync(path.join(work, 'fallback-setup-'));
  try {
    const app = path.join(lab, 'app'), home = path.join(lab, 'profile');
    fs.mkdirSync(path.join(app, 'config'), { recursive: true }); fs.mkdirSync(home);
    const keyA = 'fixture-google-account-one-123456';
    const keyB = 'fixture-google-account-two-123456';
    const keyC = 'fixture-google-account-three-123456';
    const openai = 'fixture-openai-account-1234567890';
    const binary = path.join(lab, 'hermes'); fs.writeFileSync(binary, '#!/bin/sh\nexit 0\n', { mode: 0o700 }); fs.chmodSync(binary, 0o700);
    fs.writeFileSync(path.join(home, '.env'), 'GOOGLE_API_KEY=' + keyA + '\nUNRELATED_SETTING=preserved\n', { mode: 0o600 });
    fs.writeFileSync(path.join(home, 'config.yaml'), 'model:\n  provider: openai-codex\n  default: primary-model\n', { mode: 0o600 });
    fs.writeFileSync(path.join(app, '.env'), 'GEMINI_API_KEY_1=' + keyA + '\nGEMINI_API_KEY_3=' + keyB + '\nBOT_OPENAI_API_KEY=' + openai + '\n');
    fs.writeFileSync(path.join(app, 'config/keys.env'), 'GEMINI_API_KEYS=' + JSON.stringify([keyB, keyC]) + '\n');
    fs.writeFileSync(path.join(app, 'config/keys.env.backup'), 'GEMINI_API_KEY=ignored-backup-key-123456\n');
    const env = { HERMES_CLI_PATH: binary };
    let logs = [], requests = [], config = [{ provider: 'existing-provider', model: 'existing-model' }], configWrites = 0;
    const originalConfig = fs.readFileSync(path.join(home, 'config.yaml'), 'utf8');
    const fakeFetch = async (url, options) => {
      assert(options.signal); assert.equal(options.redirect, 'error');
      assert(!url.includes(keyA) && !url.includes(keyB) && !url.includes(openai), 'keys never enter URLs');
      requests.push({ url, headers: options.headers });
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        assert([keyA, keyB, keyC].includes(options.headers['x-goog-api-key']));
        return { ok: true, status: 200, json: async () => ({ models: [
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-pro-preview', supportedGenerationMethods: ['generateContent'] },
        ] }) };
      }
      assert.equal(url, 'https://api.openai.com/v1/models');
      assert.equal(options.headers.Authorization, 'Bearer ' + openai);
      return { ok: true, status: 200, json: async () => ({ data: [{ id: 'gpt-4.1-mini' }] }) };
    };
    const runConfig = (file, args, options) => {
      assert.equal(file, binary); assert.equal(options.env.HERMES_HOME, home);
      assert.equal(args[1], 'fallback_providers');
      assert(!JSON.stringify(args).includes(keyA) && !JSON.stringify(args).includes(openai), 'secrets never enter process arguments');
      if (args[0] === 'get') return JSON.stringify(config.map(entry => Object.fromEntries(Object.entries(entry).sort())));
      assert.equal(args[0], 'set'); config = JSON.parse(args[2]); configWrites++; return '';
    };
    const options = { appDir: app, home, env, fetchImpl: fakeFetch, runConfig, log: value => logs.push(value) };
    const preview = await setupFallbacks(options);
    assert.equal(preview.inventory.gemini.distinctKeys, 3);
    assert.equal(preview.inventory.openai.distinctKeys, 1);
    assert.equal(preview.inventory.gemini.accountsVerified, false);
    assert.equal(requests.length, 0, 'inventory does not contact providers');
    assert.equal(configWrites, 0);
    const applied = await setupFallbacks({ ...options, apply: true });
    assert.equal(applied.applied, true); assert.equal(applied.inferenceVerified, false);
    assert.equal(requests.length, 4);
    assert.deepEqual(config, [
      { provider: 'existing-provider', model: 'existing-model' },
      { provider: 'gemini', model: 'gemini-3.8-flash' },
      { provider: 'gemini', model: 'gemini-2.5-flash' },
      { provider: 'openai-api', model: 'gpt-4.1-mini' },
    ]);
    const profileText = fs.readFileSync(path.join(home, '.env'), 'utf8');
    const aliases = dotenv.parse(profileText);
    assert.equal(aliases.GOOGLE_API_KEY, keyA);
    assert.equal(aliases.GOOGLE_API_KEY_2, keyB);
    assert.equal(aliases.GOOGLE_API_KEY_3, keyC);
    assert.equal(aliases.OPENAI_API_KEY, openai);
    assert.equal(aliases.UNRELATED_SETTING, 'preserved');
    assert.equal(fs.readFileSync(path.join(home, 'config.yaml'), 'utf8'), originalConfig, 'the setup delegates only the fallback key to the native CLI');
    for (const file of ['.env.eden-fallback.backup', 'config.yaml.eden-fallback.backup']) assert.equal(fs.statSync(path.join(home, file)).mode & 0o777, 0o600);
    const beforeWrites = configWrites;
    await setupFallbacks({ ...options, apply: true });
    assert.equal(configWrites, beforeWrites, 'reruns preserve route order and avoid repeated config writes');
    assert.equal(fs.readFileSync(path.join(home, '.env'), 'utf8'), profileText);
    const printed = logs.join('\n');
    for (const secret of [keyA, keyB, keyC, openai]) assert(!printed.includes(secret), 'no key values in reports');

    const snapshot = fs.readFileSync(path.join(home, '.env'), 'utf8');
    const badCatalog = async () => ({ ok: false, status: 401 });
    await assert.rejects(setupFallbacks({ ...options, apply: true, fetchImpl: badCatalog }), /No supported backup models/);
    assert.equal(fs.readFileSync(path.join(home, '.env'), 'utf8'), snapshot);
    await assert.rejects(setupFallbacks({ ...options, apply: true, env: { ...env, GEMINI_BASE_URL: 'https://unrelated.invalid/v1' } }), /credential routing/);
    assert.equal(fs.readFileSync(path.join(home, '.env'), 'utf8'), snapshot);
    config = [{ provider: 'existing-provider', model: 'existing-model', api_key: 'masked-existing-secret' }];
    await assert.rejects(setupFallbacks({ ...options, apply: true }), /inline credentials/);
    assert.equal(fs.readFileSync(path.join(home, '.env'), 'utf8'), snapshot);
    config = [];
    const rollbackOriginal = 'GOOGLE_API_KEY=' + keyA + '\nUNRELATED_SETTING=preserved\n';
    fs.writeFileSync(path.join(home, '.env'), rollbackOriginal);
    const failWrite = (file, args, childOptions) => { if (args[0] === 'set') throw new Error('fixture failure'); return runConfig(file, args, childOptions); };
    await assert.rejects(setupFallbacks({ ...options, apply: true, runConfig: failWrite }), /failed verification/);
    assert.equal(fs.readFileSync(path.join(home, '.env'), 'utf8'), rollbackOriginal, 'failed config write restores the prior environment when its lease still holds');
    await assert.rejects(setupFallbacks({ ...options, apply: true, runConfig: () => 'unexpected private output ' + keyA }), error => /raw output was withheld/.test(error.message) && !error.message.includes(keyA));
    assert(!fs.existsSync(path.join(home, '.eden-fallback-setup.lock')));
    assert.equal(discoverKeys([{ label: 'placeholder', values: { GEMINI_API_KEY: 'your_gemini_api_key_here' } }]).gemini.length, 0);

    // Execute the real isolated Python runner with fixture modules: configured
    // provider fallback must preserve the participant's no-tools/no-memory mode.
    const runtime = path.join(lab, 'isolated-runtime');
    fs.mkdirSync(path.join(runtime, 'hermes_cli'), { recursive: true });
    for (const file of ['hermes_bootstrap.py', 'hermes_cli/__init__.py']) fs.writeFileSync(path.join(runtime, file), '');
    fs.writeFileSync(path.join(runtime, 'hermes_cli/config.py'), "def load_config():\n return {'fallback_providers':[{'provider':'gemini','model':'gemini-fixture'}]}\n");
    fs.writeFileSync(path.join(runtime, 'hermes_cli/oneshot.py'), "from types import SimpleNamespace\ndef _resolve_model_and_provider(*args):\n return SimpleNamespace(model='primary',provider='openai',base_url=None,api_key=None)\n");
    fs.writeFileSync(path.join(runtime, 'hermes_cli/runtime_provider.py'), "def resolve_runtime_with_fallback(cfg,**kwargs):\n return {'provider':'gemini','api_key':'fixture-key'},cfg['fallback_providers'][0]\n");
    fs.writeFileSync(path.join(runtime, 'hermes_cli/fallback_config.py'), "def get_fallback_chain(cfg):\n return cfg['fallback_providers']\n");
    fs.writeFileSync(path.join(runtime, 'run_agent.py'), `class AIAgent:
 def __init__(self,**kw):
  assert kw['model']=='gemini-fixture' and kw['provider']=='gemini'
  assert kw['fallback_model']==[{'provider':'gemini','model':'gemini-fixture'}]
  assert kw['enabled_toolsets']==[] and kw['disabled_toolsets']==['all']
  assert kw['skip_context_files'] and kw['skip_memory'] and kw['skip_background_review']
  assert kw['session_db'] is None and not kw['save_trajectories']
  self.kw=kw;self.tools=[]
 def run_conversation(self,*args,**kwargs):
  if self.kw['ephemeral_system_prompt']=='regain-tools':self.tools=['forbidden']
  return {'final_response':'isolated fallback fixture reply'}
`);
    const brainSource = fs.readFileSync(path.resolve(__dirname, '../modules/platform/hermesBrain.js'), 'utf8');
    const runner = brainSource.match(/const CONVERSATION_RUNNER = `([\s\S]*?)`;/)[1];
    const payload = { system: 'fixture persona', message: 'hello', history: [] };
    const isolated = JSON.parse(execFileSync('python3', ['-I', '-c', runner, runtime, JSON.stringify(payload)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    assert.equal(isolated.reply, 'isolated fallback fixture reply'); assert.equal(isolated.tool_count, 0);
    assert.throws(() => execFileSync('python3', ['-I', '-c', runner, runtime, JSON.stringify({ ...payload, system: 'regain-tools' })], { stdio: ['ignore', 'pipe', 'pipe'] }), error => error.stderr.toString().includes('isolation unavailable after provider fallback'));

    // Exercise the vendored credential-pool enumeration against our generated
    // aliases. This verifies registration without a provider or model call.
    const nativePool = path.resolve(__dirname, '../../eden-agent/agent/credential_pool.py');
    if (fs.existsSync(nativePool)) {
      const python = `import ast,json,sys\nsource=ast.parse(open(sys.argv[1]).read())\nnode=next(n for n in source.body if isinstance(n,ast.FunctionDef) and n.name=='_env_key_var_candidates')\nvalues=json.loads(sys.argv[2])\nns={'get_env_prefer_dotenv':lambda key:values.get(key,'')}\nexec('from __future__ import annotations\\n'+ast.unparse(node),ns)\nprint(json.dumps(ns['_env_key_var_candidates'](['GOOGLE_API_KEY','GEMINI_API_KEY'],[])))\n`;
      const names = Object.fromEntries(Object.keys(aliases).map(name => [name, 'fixture-present']));
      const found = JSON.parse(execFileSync('python3', ['-c', python, nativePool, JSON.stringify(names)], { encoding: 'utf8' }));
      assert.deepEqual(found, ['GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY_2', 'GOOGLE_API_KEY_3']);
    }
    console.log('PASS: safe provider inventory, three distinct Gemini keys, native pool aliases/catalog-selected fallback routes, idempotence, endpoint guards, private backups and failed-write recovery.');
  } finally { fs.rmSync(lab, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
