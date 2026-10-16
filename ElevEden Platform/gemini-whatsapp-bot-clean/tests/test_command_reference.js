'use strict';
// Help and Settings use local fixtures. No shell, clipboard, viewer, or external service is invoked.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const puppeteer = require('puppeteer');
const { buildReference, shellQuote, toShellPath } = require('../modules/chappa-bot/commands/reference');

const root = path.resolve(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'modules/chappa-bot/commands/catalog.json'), 'utf8'));
const tools = fs.readdirSync(path.join(root, 'modules/chappa-bot/tools')).filter(file => file.endsWith('.json')).map(file => JSON.parse(fs.readFileSync(path.join(root, 'modules/chappa-bot/tools', file), 'utf8')));

function checkToolReference() {
  const before = JSON.stringify(tools);
  const linux = buildReference(tools, { platform: 'linux', commandWorkspace: '/srv/selected workspace', tools: [{ id: 'nmap', binary: 'nmap', state: 'missing', reason: 'Not installed in fixture.' }] });
  const actual = linux.entries.filter(entry => entry.source === 'tool');
  const expected = tools.filter(tool => !['cd', 'gods_eye_view'].includes(tool.id)).reduce((count, tool) => count + tool.commands.length, 0);
  assert.equal(actual.length, expected, 'every actual command variant is covered');
  assert.equal(new Set(linux.entries.map(entry => entry.id)).size, linux.entries.length);
  assert.equal(JSON.stringify(tools), before, 'reference construction does not mutate tool definitions');
  assert(catalog.entries.every(entry => linux.entries.some(result => result.id === entry.id && result.source === 'intent')), 'curated intent references retained');
  const domain = actual.find(entry => entry.toolId === 'super_osint' && entry.commandId === 'scan_domain');
  assert(domain.examples.linux.includes(shellQuote(path.join(root, 'modules/chappa-bot/scripts/super_osint.py'))), 'bundled script path is absolute, independent of chosen cwd');
  assert(domain.examples.linux.includes("'<domain>'"), 'unfilled field is quoted, not shell redirection');
  assert(!domain.examples.linux.includes('e.g.'), 'placeholder hint is not used as a literal target');
  assert.equal(domain.requiresReplacement, true);
  assert(domain.fields.some(field => field.name === 'domain' && field.needsReplacement && field.placeholder.includes('example.com')));
  const nmap = actual.find(entry => entry.toolId === 'nmap');
  assert.equal(nmap.availability.state, 'missing');assert.equal(nmap.danger, 'medium');
  assert(nmap.flags.includes('-F') && nmap.flags.includes('-Pn'));
  const gps = actual.find(entry => entry.toolId === 'exiftool' && entry.commandId === 'extract_gps');
  assert(gps.examples.linux.includes("'-gps*'"), 'flag glob is quoted rather than expanded by Bash');
  const folder = actual.find(entry => entry.toolId === 'du');
  assert(folder.examples.linux.includes("'/srv/selected workspace'"), 'tilde default expands to the execution workspace');
  assert(actual.every(entry => !entry.examples.powershell && !entry.examples.cmd && !entry.examples.wsl));
  const windows = buildReference(tools, { platform: 'win32', commandWorkspace: '/home/operator' });
  assert(windows.entries.filter(entry => entry.source === 'tool').every(entry => entry.examples.wsl && !entry.examples.linux && !entry.examples.powershell && !entry.examples.cmd));
  assert.equal(toShellPath(String.raw`C:\Program Files\Chappa\scripts\scan.py`, 'win32'), '/mnt/c/Program Files/Chappa/scripts/scan.py');
  assert.equal(toShellPath(String.raw`\\wsl.localhost\Ubuntu\home\operator\scan.py`, 'win32'), '/home/operator/scan.py');
  assert.equal(toShellPath(String.raw`\\wsl$\Ubuntu\home\operator\scan.py`, 'win32'), '/home/operator/scan.py');
  assert.equal(toShellPath(String.raw`\\server\share\scan.py`, 'win32'), null, 'an arbitrary UNC share is not claimed to be mounted in WSL');
  assert.equal(shellQuote("a'b;$(whoami)"), "'a'\\''b;$(whoami)'", 'quotes and substitutions stay inside one literal argument');
  const custom = { id: 'fixture', binary: 'fixture-tool', name: 'Fixture', requires_sudo: true, danger_level: 'high', commands: [{ id: 'format', label: 'Format', args_template: ['--name={name}', '{token}'], fields: [{ name: 'name', default: "a'b;$(whoami)" }, { name: 'token', default: 'never-expose-fixture-secret' }] }] };
  const generated = buildReference([custom, { ...custom, id: 'chain_saved', binary: 'chain', isCustomChain: true }], { platform: 'linux' }).entries.filter(entry => entry.source === 'tool');
  assert.equal(generated.length, 1, 'saved chains belong to Jobs');
  assert(generated[0].examples.linux.startsWith('sudo -n fixture-tool '));
  assert.equal(generated[0].requiresSudo, true);assert.equal(generated[0].danger, 'high');
  assert(!JSON.stringify(generated[0]).includes('never-expose-fixture-secret'), 'secret defaults are replaced with a clear placeholder');
  assert.equal(buildReference([custom], {}).entries.find(entry => entry.source === 'tool').examples.linux, undefined, 'unknown runtime does not advertise a native command example');
}

(async () => {
  checkToolReference();
  const app = express(), writes = [];
  let platform = 'linux', catalogFailure = false;
  const runtime = () => ({
    platform, hostname: 'fixture-host', workspace: '/srv/workspace',
    commandWorkspace: platform === 'win32' ? '/home/operator' : '/srv/workspace',
    terminal: true, desktopActions: platform === 'win32',
    tools: [{ id: 'ls', binary: 'ls', state: 'missing', reason: 'Fixture executable missing.' }],
  });
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) { writes.push(req.path); return res.status(400).json({ error: 'Execution disabled in this fixture' }); }
    next();
  });
  app.get('/api/chappa/commands', (req, res) => {
    if (catalogFailure) return res.status(503).json({ error: 'Fixture reference unavailable' });
    const reference = buildReference(tools, runtime());
    res.json({ ...reference, entries: [...reference.entries, {
      id: 'hostile-fixture', title: '<img src=x onerror="window.hacked=1">',
      summary: '<script>window.hacked=1</script>', intents: ['hostile fixture'],
      examples: { linux: 'printf "<svg onload=window.hacked=1>"', wsl: 'printf "literal"' },
      effects: 'Displays literal text.', privilege: 'Normal user', docs: { linux: 'javascript:window.hacked=1' },
    }] });
  });
  app.get('/api/godeye/status', (req, res) => res.json({ state: 'not_configured', reason: 'Fixture viewer absent' }));
  app.get('/api/business', (req, res) => res.json({ actor: { role: 'admin', instances: ['*'] }, businesses: [] }));
  app.get('/api/platform/catalogue', (req, res) => res.json({ bots: [], tools: [] }));
  app.get('/api/catalog/downloads', (req, res) => res.json({ downloads: [] }));
  app.get('/chappa/core-sample', (req, res) => res.type('html').send('<!doctype html><html><body style="margin:0"><p id="sample">Presentation fixture</p></body></html>'));
  app.get('/core-fixture', (req, res) => res.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/eden/app.css"><link rel="stylesheet" href="/eden/conversation.css"></head><body><main class="page"><div id="core" class="jarvis-core"></div></main><script src="/eden/frame.js"></script><script src="/eden/core.js"></script><script src="/eden/workspace.js"></script><script>
    const panel=document.createElement('section');panel.hidden=true;panel.className='edc-panel';panel.innerHTML='<div class="edc-core-slot"></div><textarea aria-label="Fixture conversation"></textarea>';
    const slot=document.createComment('Fixture conversation slot');document.body.append(slot,panel);EdenWorkspace.attachConversation(panel,slot);
  </script></body></html>`));
  app.get('/fixture', (req, res) => res.type('html').send(`<!doctype html>
    <html><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/chappa/chappa-v2.css"><link rel="stylesheet" href="/chappa/help.css"><link rel="stylesheet" href="/chappa/settings.css">
    <style>body{margin:0;background:#100d13;font:15px system-ui}[hidden]{display:none!important}</style></head>
    <body><main class="chappa-shell"><input id="chappa-command-cwd" aria-label="Working folder" value="/srv/edited-folder"><div id="views"></div></main><script>
      window.__drafts=[];window.__copies=[];window.__advanced=[];window.__ptyWrites=[];
      window.__runtime=${JSON.stringify(runtime())};
      const views=new Map(),listeners=new Map();
      let current='help';
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.__copies.push(text)}});
      window.ChappaUI={
        getRuntime:()=>window.__runtime,
        getContext:()=>({cwd:document.getElementById('chappa-command-cwd').value}),
        getCwd:()=>document.getElementById('chappa-command-cwd').value,
        mountView:(id,view)=>{const host=document.createElement('section');host.hidden=id!==current;host.append(view.element);document.getElementById('views').append(host);views.set(id,{...view,host});if(id===current)view.onShow?.();},
        showView:id=>{current=id;for(const [key,view] of views)view.host.hidden=key!==id;views.get(id)?.onShow?.();},
        draftCommand:(command,options)=>window.__drafts.push({command,options}),
        openAdvanced:id=>window.__advanced.push(id),
        on:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);return()=>listeners.get(name)?.delete(fn);}
      };
      window.__emitRuntime=value=>{window.__runtime=value;for(const fn of listeners.get('runtime')||[])fn(value);};
      window.io=()=>({emit:(name,data)=>window.__ptyWrites.push({name,data})});
    </script><script src="/chappa/help.js"></script><script src="/chappa/settings.js"></script></body></html>`));
  app.use('/chappa', express.static(path.join(root, 'modules/chappa-bot/public')));
  app.use(express.static(path.join(root, 'public')));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', request => request.url().startsWith(base) ? request.continue() : request.respond({ status: 200, body: '' }));
    await page.goto(base + '/fixture');
    await page.waitForSelector('.chappa-command-card');
    async function search(value) {
      await page.$eval('[aria-label="Search commands by intent"]', (input, text) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); }, value);
    }
    const titles = () => page.$$eval('.chappa-command-card h2', nodes => nodes.map(node => node.textContent));
    for (const [query, title] of [['clear screen', 'Clear the screen'], ['go into a folder', 'Change folder'], ['background processes', 'Show processes'], ['where am I', 'Current folder']]) {
      await search(query); assert((await titles()).includes(title), query + ' finds its intent');
    }
    await search('clear screen');
    await page.click('.chappa-command-explain summary');
    assert.match(await page.$eval('.chappa-command-explain', details => details.textContent), /\/srv\/edited-folder/, 'Help shows the current composer folder');
    await page.click('.chappa-help-actions button:first-child');
    assert.deepEqual(await page.evaluate(() => window.__copies), ['clear']);
    await page.click('.chappa-help-actions button:nth-child(2)');
    assert.deepEqual(await page.evaluate(() => window.__drafts.map(draft => draft.command)), ['clear']);
    await page.evaluate(() => ChappaUI.showView('help'));
    for (const [environment, query, command] of [['powershell', 'clear screen', 'Clear-Host'], ['cmd', 'clear screen', 'cls']]) {
      await page.select('[aria-label="Command reference environment"]', environment);
      await search(query);
      assert.equal(await page.$eval('.chappa-command-card code', code => code.textContent), command);
      assert.equal(await page.$eval('.chappa-help-actions button:nth-child(2)', button => button.disabled), true);
      assert.match(await page.$eval('.chappa-help-note', note => note.textContent), /reference only/i);
    }
    await page.select('[aria-label="Command reference environment"]', 'cmd');
    await search('shell jobs');
    assert.equal(await page.$$('.chappa-command-card').then(cards => cards.length), 0, 'CMD does not pretend tasklist is shell job control');
    await page.select('[aria-label="Command reference environment"]', 'linux');
    await search('list files');
    assert.match(await page.$eval('.chappa-command-availability', node => node.textContent), /missing/i, 'Help shows actual missing executable state');
    await search('hostile fixture');
    assert.equal(await page.$('.chappa-help img,.chappa-help script'), null);
    assert.equal(await page.$('.chappa-command-explain a'), null, 'unsafe documentation URL is not linked');
    assert.equal(await page.evaluate(() => !!window.hacked), false);
    for (const width of [1280, 800, 390, 320]) {
      await page.setViewport({ width, height: 720 });
      await search('');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Help fits ' + width);
      assert(await page.evaluate(() => ![...document.querySelectorAll('.chappa-help,.chappa-help-results,.chappa-command-card')].some(node => ['auto', 'scroll'].includes(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1)), 'Help uses page scroll');
      await page.evaluate(() => ChappaUI.showView('settings'));
      await page.waitForFunction(() => document.querySelector('.chappa-settings').textContent.includes('Fixture viewer absent'));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Settings fits ' + width);
      await page.evaluate(() => ChappaUI.showView('help'));
    }
    await page.evaluate(() => ChappaUI.showView('settings'));
    await page.$$eval('.chappa-settings .chappa-help-actions button', buttons => buttons.forEach(button => button.click()));
    assert.deepEqual(await page.evaluate(() => window.__advanced), ['jobs', 'tools', 'history', 'presets', 'files']);
    assert.deepEqual(await page.evaluate(() => window.__ptyWrites), []);
    assert.deepEqual(writes, [], 'all Help and Settings navigation/copy/insertion actions avoid execution endpoints');
    await page.evaluate(() => { window.__emitRuntime(null);ChappaUI.showView('help'); });
    await search('clear screen');
    assert.equal(await page.$eval('.chappa-help-actions button:nth-child(2)', button => button.disabled), true, 'unknown runtime is not offered as Linux');
    await page.evaluate(() => ChappaUI.showView('settings'));
    assert.match(await page.$eval('.chappa-runtime-details', list => {
      const label = [...list.querySelectorAll('dt')].find(node => node.textContent === 'Shell');
      return label.nextElementSibling.textContent;
    }), /unavailable/i, 'Settings does not guess an unknown shell');
    platform = 'win32';
    await page.goto(base + '/fixture');await page.waitForSelector('.chappa-command-card');
    assert.equal(await page.$eval('[aria-label="Command reference environment"]', select => select.value), 'wsl', 'Windows host defaults to WSL, independent of browser OS');
    catalogFailure = true;
    await page.goto(base + '/fixture');
    await page.waitForFunction(() => document.querySelector('.chappa-help-note').textContent.includes('Fixture reference unavailable'));
    await page.evaluate(() => { ChappaUI.showView('settings');ChappaUI.showView('help'); });
    assert.match(await page.$eval('.chappa-help-note', note => note.textContent), /Fixture reference unavailable/, 'Help retains its load failure when revisited');
    await page.setViewport({ width: 1280, height: 720 });
    await page.goto(base + '/core-fixture');
    await page.waitForFunction(() => !!window.EdenWorkspace);
    await page.evaluate(() => { window.__originalCanvas = document.querySelector('#core canvas');EdenWorkspace.navigate('/chappa/core-sample'); });
    await page.waitForFunction(() => !document.body.dataset.hudLoading);
    assert(await page.evaluate(() => EdenWorkspace.setPresentation({ workspace: 'chappa', mode: 'hero' })));
    await page.waitForFunction(() => document.querySelector('.hud-app-hero #core').getBoundingClientRect().width >= 200);
    await page.evaluate(() => EdenWorkspace.openConversation(false));
    assert(await page.evaluate(() => EdenWorkspace.setPresentation({ workspace: 'chappa', mode: 'compact' })), 'updates during global conversation are accepted');
    assert(await page.evaluate(() => document.querySelector('.edc-core-slot #core canvas') === window.__originalCanvas), 'presentation update does not steal the conversation canvas');
    await page.evaluate(() => EdenWorkspace.closeConversation(false));
    assert(await page.evaluate(() => !document.querySelector('.hud-presence').hidden && document.querySelector('.hud-presence #core canvas') === window.__originalCanvas), 'latest compact state restored after response');
    await page.evaluate(() => { EdenWorkspace.openConversation(false);EdenWorkspace.setPresentation({ workspace: 'chappa', mode: 'hero' });EdenWorkspace.closeConversation(false); });
    assert(await page.evaluate(() => document.querySelector('.hud-presence').hidden && document.querySelector('.hud-app-hero #core canvas') === window.__originalCanvas), 'latest hero state restored');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluate(() => { EdenWorkspace.setPresentation({ workspace: 'chappa', mode: 'compact' });EdenWorkspace.power(true); });
    assert.equal(await page.$eval('#core canvas', canvas => canvas.hidden), true);
    assert.equal(await page.$eval('#core', node => node.dataset.coreIdentity), 'E.D.E.N.');
    assert.equal(await page.$eval('#core canvas', canvas => canvas.getAttribute('aria-label')), 'E.D.E.N. core', 'Chappa keeps the shared Eden identity');
    assert.equal(await page.$$('canvas.eden-core-canvas').then(nodes => nodes.length), 1, 'one canvas throughout presentation changes');
    assert.deepEqual(errors, []);
    console.log('PASS: intent/shell search, capability/cwd truth, pure drafts, safe content, responsive Help/Settings, failure states, no execution calls and shared-core presentation updates during conversation.');
  } finally {
    await browser.close();server.closeAllConnections();await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error);process.exitCode = 1; });
