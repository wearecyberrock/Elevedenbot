const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const STATIC = path.resolve(__dirname, '..', 'static');
const read = (f) => fs.readFileSync(path.join(STATIC, f), 'utf8');

const jarvis = require(path.join(STATIC, 'assimilis-jarvis.js'));
const core = require(path.join(STATIC, 'assimilis-core.js'));

test('assimilis-jarvis exports EchoFilter, ReplyStream, personas, beats, cue filtering, charts, and typewriter', () => {
  assert.equal(jarvis.JARVIS_DEFAULTS.edgeVoice, 'en-GB-RyanNeural');
  assert.equal(jarvis.JARVIS_DEFAULTS.profileId, 'vp-jarvis');
  assert.equal(jarvis.ROAMIE_DEFAULTS.edgeVoice, 'en-US-AndrewMultilingualNeural');
  assert.equal(jarvis.ROAMIE_DEFAULTS.profileId, 'vp-roamie');
  assert.ok(jarvis.PERSONAS.jarvis && jarvis.PERSONAS.roamie);
  assert.ok(Array.isArray(jarvis.BEATS) && jarvis.BEATS.includes('One sec.'));

  const ef = new jarvis.EchoFilter();
  assert.equal(ef.push('Hello [called read_file]\n') + ef.push('World') + ef.flush(), 'Hello\nWorld');
  const efSplit = new jarvis.EchoFilter();
  assert.equal(efSplit.push('Hello ') + efSplit.push('[called read_file]\n') + efSplit.push('World') + efSplit.flush(), 'HelloWorld');

  const rsEvents = [];
  const rs = new jarvis.ReplyStream((ev) => rsEvents.push(ev));
  rs.push('[hype] Checked system.');
  rs.endTurn();
  rs.push('Checked system.');
  rs.endTurn();
  rs.push('All clear.');
  rs.finish();
  assert.equal(rsEvents[0].type, 'emote');
  assert.equal(rsEvents[0].action, 'hype');
  assert.equal(rsEvents.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'Checked system. All clear.');

  const f = new jarvis.CueFilter();
  const out = f.push('[warm] Good evening, sir. [chuckling] Systems online.') + f.flush();
  assert.equal(out.includes('[warm]'), false);
  assert.equal(out.includes('[chuckling]'), false);
  assert.match(out, /Good evening, sir\. Systems online\./);
  assert.equal(jarvis.cleanDisplayText('[excited] Telemetry active.'), 'Telemetry active.');
  assert.equal(jarvis.stripCues('[excited] Telemetry active.'), 'Telemetry active.');

  const spark = jarvis.renderSparkChart(null, {
    title: 'Telemetry',
    series: [{ label: 'RAM', values: [24, 30, 28, 35], color: '#e61478', unit: '%' }],
  });
  assert.match(spark, /jarvis-live-chart/);
  assert.match(spark, /jarvis-chart-line/);
  assert.match(spark, /Telemetry/);

  const bars = jarvis.renderBarChart(null, {
    title: 'Resources',
    items: [{ label: 'Memory', value: 42, max: 100, display: '42%' }],
  });
  assert.match(bars, /jarvis-bar-fill/);
  assert.match(bars, /42%/);

  const seen = [];
  const tw = jarvis.createTypewriter({ cps: 200, onStep: (t) => seen.push(t) });
  tw.setTarget('Hello JARVIS', true);
  assert.equal(seen[seen.length - 1], 'Hello JARVIS');
});

test('createSpeechEngine sends credentials + X-Hermes-CSRF-Token and preserves cues when preferFish is true', async () => {
  const calls = [];
  const origWin = global.window;
  const origFetch = global.fetch;
  global.window = {
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return { ok: true, json: async () => ({ ok: true, engine: 'fish', voice: 'e13fa398a7f445a685316a3de6089ce7', audio_b64: '' }) };
    },
  };
  global.fetch = global.window.fetch;
  try {
    const eng = jarvis.createSpeechEngine({
      apiRoot: () => '/assimilis/',
      getCsrfToken: () => 'csrf-test-token',
    });
    const st = eng.speakStream({ engine: 'auto', preferFish: true, persona: 'jarvis' });
    st.push('[warm] Online now. ');
    await st.finish();
    assert.ok(calls.length >= 1);
    assert.equal(calls[0].url, '/assimilis/api/world/voice');
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(calls[0].init.headers['X-Hermes-CSRF-Token'], 'csrf-test-token');
    assert.match(calls[0].body.text, /\[warm\] Online now\./);
  } finally {
    global.window = origWin;
    global.fetch = origFetch;
  }
});

test('assimilis-core preserves geometry exports, audio-reactive ripples, and HUD box/skip traces', () => {
  const coreJs = read('assimilis-core.js');
  assert.equal(core.geom.RINGS.length, 7);
  assert.match(coreJs, /S\.beats/);
  assert.match(coreJs, /S\.state === 'speaking'/);
  assert.match(coreJs, /reduced\(\)/);
  assert.match(coreJs, /function traces\(ctx, v, C\)/);
  assert.match(coreJs, /if \(!a \|\| a\.skip\) return;/);
  assert.match(coreJs, /if \(a\.box && a\.box\.width > 0 && a\.box\.height > 0\)/);
});

test('notes.html, service_worker.js, sw.js load all 14 vendor/roamies modules in order before assimilis-jarvis at 0.49.23 with MIT notices', () => {
  const html = read('notes.html');
  const seoHtmlPage = read('openseo.html');
  const cwootHtmlPage = read('chatwoot.html');
  const spHtmlPage = read('superset.html');
  const btsHtmlPage = read('book-to-skill.html');
  const sw1 = read('service_worker.js');
  const sw2 = read('sw.js');
  const root = path.resolve(STATIC, '..', '..');

  assert.ok(fs.existsSync(path.join(root, 'components', 'roamies', 'LICENSE')));
  assert.ok(fs.existsSync(path.join(STATIC, 'vendor', 'roamies', 'LICENSE')));
  assert.match(fs.readFileSync(path.join(root, 'NOTICE.md'), 'utf8'), /clean-r-2/);

  const roamieMods = [
    'sfx.js', 'voice-out.js', 'markdown.js', 'core.js', 'glass.js', 'jarvis-look.js',
    'pen.js', 'agent-tools.js', 'agent.js', '10-dither.js', 'ink3d.js', 'world.js',
    'ink.js', 'companion-ui.js',
  ];
  let prevHtmlIdx = -1;
  for (const mod of roamieMods) {
    assert.ok(fs.existsSync(path.join(STATIC, 'vendor', 'roamies', mod)), `missing vendor/roamies/${mod}`);
    const needle = `vendor/roamies/${mod}?v=0.49.23`;
    assert.match(html, new RegExp(`vendor/roamies/${mod.replace('.', '\\.')}\\?v=0\\.49\\.23`));
    assert.match(sw1, new RegExp(`vendor/roamies/${mod.replace('.', '\\.')}\\?v=0\\.49\\.23`));
    assert.match(sw2, new RegExp(`vendor/roamies/${mod.replace('.', '\\.')}\\?v=0\\.49\\.23`));
    const idx = html.indexOf(needle);
    assert.ok(idx > prevHtmlIdx, `${mod} out of dependency order in notes.html`);
    prevHtmlIdx = idx;
    assert.ok(idx < html.indexOf('assimilis-jarvis.js?v=0.49.23'));
  }

  assert.match(html, /vendor\/all-agents-in-one\/bothq-scoped\.css\?v=0\.49\.23/);
  assert.match(sw1, /vendor\/all-agents-in-one\/bothq-scoped\.css\?v=0\.49\.23/);
  assert.match(sw2, /vendor\/all-agents-in-one\/bothq-scoped\.css\?v=0\.49\.23/);

  assert.match(html, /vendor\/openseo\/openseo-scoped\.css\?v=0\.49\.23/);
  assert.match(html, /vendor\/openseo\/openseo\.js\?v=0\.49\.23/);
  assert.ok(html.indexOf('vendor/openseo/openseo.js?v=0.49.23') < html.indexOf('assimilis-notes.js?v=0.49.23'));
  assert.match(seoHtmlPage, /vendor\/openseo\/openseo\.css\?v=0\.49\.23/);
  assert.match(seoHtmlPage, /vendor\/openseo\/openseo\.js\?v=0\.49\.23/);
  assert.match(seoHtmlPage, /openseo-app\.js\?v=0\.49\.23/);
  assert.match(sw1, /openseo\.html/);
  assert.match(sw1, /vendor\/openseo\/openseo-scoped\.css\?v=0\.49\.23/);
  assert.match(sw1, /vendor\/openseo\/openseo\.js\?v=0\.49\.23/);
  assert.match(sw1, /openseo-app\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/openseo\.html/);
  assert.match(sw2, /\.\/static\/vendor\/openseo\/openseo-scoped\.css\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/vendor\/openseo\/openseo\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/openseo-app\.js\?v=0\.49\.23/);

  assert.match(html, /vendor\/chatwoot\/chatwoot-scoped\.css\?v=0\.49\.23/);
  assert.match(html, /vendor\/chatwoot\/chatwoot\.js\?v=0\.49\.23/);
  assert.ok(html.indexOf('vendor/chatwoot/chatwoot.js?v=0.49.23') < html.indexOf('assimilis-notes.js?v=0.49.23'));
  assert.match(cwootHtmlPage, /vendor\/chatwoot\/chatwoot\.css\?v=0\.49\.23/);
  assert.match(cwootHtmlPage, /vendor\/chatwoot\/chatwoot\.js\?v=0\.49\.23/);
  assert.match(cwootHtmlPage, /chatwoot-app\.js\?v=0\.49\.23/);
  assert.match(sw1, /chatwoot\.html/);
  assert.match(sw1, /vendor\/chatwoot\/chatwoot-scoped\.css\?v=0\.49\.23/);
  assert.match(sw1, /vendor\/chatwoot\/chatwoot\.js\?v=0\.49\.23/);
  assert.match(sw1, /chatwoot-app\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/chatwoot\.html/);
  assert.match(sw2, /\.\/static\/vendor\/chatwoot\/chatwoot-scoped\.css\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/vendor\/chatwoot\/chatwoot\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/chatwoot-app\.js\?v=0\.49\.23/);

  assert.match(html, /vendor\/superset\/superset-scoped\.css\?v=0\.49\.23/);
  assert.match(html, /vendor\/superset\/superset\.js\?v=0\.49\.23/);
  assert.ok(html.indexOf('vendor/superset/superset.js?v=0.49.23') < html.indexOf('assimilis-notes.js?v=0.49.23'));
  assert.match(spHtmlPage, /vendor\/superset\/superset\.css\?v=0\.49\.23/);
  assert.match(spHtmlPage, /vendor\/superset\/superset\.js\?v=0\.49\.23/);
  assert.match(spHtmlPage, /superset-app\.js\?v=0\.49\.23/);
  assert.match(sw1, /superset\.html/);
  assert.match(sw1, /vendor\/superset\/superset-scoped\.css\?v=0\.49\.23/);
  assert.match(sw1, /vendor\/superset\/superset\.js\?v=0\.49\.23/);
  assert.match(sw1, /superset-app\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/superset\.html/);
  assert.match(sw2, /\.\/static\/vendor\/superset\/superset-scoped\.css\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/vendor\/superset\/superset\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/superset-app\.js\?v=0\.49\.23/);

  assert.match(html, /vendor\/book-to-skill\/book-to-skill-scoped\.css\?v=0\.49\.23/);
  assert.match(html, /vendor\/book-to-skill\/book-to-skill\.js\?v=0\.49\.23/);
  assert.ok(html.indexOf('vendor/book-to-skill/book-to-skill.js?v=0.49.23') < html.indexOf('assimilis-notes.js?v=0.49.23'));
  assert.match(btsHtmlPage, /vendor\/book-to-skill\/book-to-skill\.css\?v=0\.49\.23/);
  assert.match(btsHtmlPage, /vendor\/book-to-skill\/book-to-skill\.js\?v=0\.49\.23/);
  assert.match(btsHtmlPage, /book-to-skill-app\.js\?v=0\.49\.23/);
  assert.match(sw1, /book-to-skill\.html/);
  assert.match(sw1, /vendor\/book-to-skill\/book-to-skill-scoped\.css\?v=0\.49\.23/);
  assert.match(sw1, /vendor\/book-to-skill\/book-to-skill\.js\?v=0\.49\.23/);
  assert.match(sw1, /book-to-skill-app\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/book-to-skill\.html/);
  assert.match(sw2, /\.\/static\/vendor\/book-to-skill\/book-to-skill-scoped\.css\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/vendor\/book-to-skill\/book-to-skill\.js\?v=0\.49\.23/);
  assert.match(sw2, /\.\/static\/book-to-skill-app\.js\?v=0\.49\.23/);

  assert.match(html, /assimilis-core\.js\?v=0\.49\.23/);
  assert.match(html, /assimilis-jarvis\.js\?v=0\.49\.23/);
  assert.match(html, /assimilis-notes\.js\?v=0\.49\.23/);
  assert.ok(html.indexOf('assimilis-core.js?v=0.49.23') < html.indexOf('assimilis-jarvis.js?v=0.49.23'));
  assert.ok(html.indexOf('assimilis-jarvis.js?v=0.49.23') < html.indexOf('assimilis-notes.js?v=0.49.23'));

  assert.match(sw1, /assimilis-jarvis\.js\?v=0\.49\.23/);
  assert.match(sw1, /assimilis-notes\.js\?v=0\.49\.23/);
  assert.match(sw2, /assimilis-jarvis\.js\?v=0\.49\.23/);
  assert.match(sw2, /assimilis-notes\.js\?v=0\.49\.23/);
});

test('coreSay handles system/account and Clean GUI declutter commands without colliding with Memory node', () => {
  const js = read('assimilis-notes.js');
  const sayStart = js.indexOf('  const CORE_SAY = ');
  const sayEnd = js.indexOf('  // ---- Promises: kept on the server');
  const saySlice = js.slice(sayStart, sayEnd);

  const calls = [];
  const ctx = {
    coreView: {
      nodes: () => [
        { id: 'store:default', label: 'Memory' },
        { id: 'obj:note-1', label: 'Project Notes' },
        { id: 'obj:comp-1', label: 'Assimilis Companion' },
      ],
      pull: (id, cb) => { calls.push(['pull', id]); if (cb) cb(); },
    },
    coreWanted: () => true,
    coreOpenSpecial: (k) => { calls.push(['special', k]); return 'Showing ' + k; },
    coreOpenGroup: (g) => { calls.push(['group', g]); return 'Showing group ' + g.label; },
    coreFindGroup: () => null,
    coreDeclutter: (m) => { calls.push(['declutter', m]); return 'Declutter ' + m; },
    corePick: (n) => { calls.push(['pick', n.id]); },
    coreSysmap: () => ({ id: 'sm1' }),
    smRt: () => ({ byId: new Map([['obj:note-1', { objId: 'note-1' }]]) }),
    AssimilisWorld: { sysmapAct: () => calls.push(['sysmapAct']) },
  };
  vm.runInNewContext(saySlice, ctx);

  // "Show me Memory." MUST route to Memory node, not system telemetry!
  assert.equal(ctx.coreSay('Show me Memory.'), 'There: Memory');
  assert.deepEqual(calls.pop(), ['pick', 'store:default']);

  // Companion commands inside Core MUST NOT be hijacked by coreSay node lookup!
  assert.equal(ctx.coreSay('assimilis companion'), '');
  assert.equal(ctx.coreSay('open assimilis companion'), '');

  assert.equal(ctx.coreSay('clean gui'), 'Declutter tidy');
  assert.deepEqual(calls.pop(), ['declutter', 'tidy']);
  assert.equal(ctx.coreSay('zen mode'), 'Declutter zen');
  assert.deepEqual(calls.pop(), ['declutter', 'zen']);
  assert.equal(ctx.coreSay('clear ink'), 'Declutter clear_ink');
  assert.deepEqual(calls.pop(), ['declutter', 'clear_ink']);

  assert.equal(ctx.coreSay('show system'), 'Showing system');
  assert.deepEqual(calls.pop(), ['special', 'system']);

  assert.equal(ctx.coreSay('show account'), 'Showing account');
  assert.deepEqual(calls.pop(), ['special', 'account']);

  const sub = js.slice(js.indexOf('  async function submitCommand('), js.indexOf('  async function submitCommand(') + 4000);
  assert.ok(sub.indexOf('coreSay(') > 0);
  assert.ok(sub.indexOf('maybeHandleCompanionCommand(') > sub.indexOf('coreSay('));
  assert.ok(sub.indexOf('runLocalCommand(') > sub.indexOf('maybeHandleCompanionCommand('));
  assert.ok(sub.includes('promisesScan('));
  assert.ok(js.includes('coreView.beat(0.7)'));
});

test('Ctrl+H and saying/texting "assimilis companion" control the floating companion', () => {
  const js = read('assimilis-notes.js');
  const fnStart = js.indexOf('  function maybeHandleCompanionCommand(');
  const fnEnd = js.indexOf('\n  // Every few seconds:', fnStart);
  const fnSlice = js.slice(fnStart, fnEnd);

  const events = [];
  let active = false;
  const ctx = {
    companionMode(on, task) {
      active = on == null ? !active : Boolean(on);
      events.push([active, task || '']);
      return active;
    },
    depthGo(d) { events.push(['depth', d]); },
  };
  vm.runInNewContext(fnSlice, ctx);

  assert.match(ctx.maybeHandleCompanionCommand('assimilis companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.match(ctx.maybeHandleCompanionCommand('/assimilis companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.match(ctx.maybeHandleCompanionCommand('hey assimilis companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.match(ctx.maybeHandleCompanionCommand('floating companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.match(ctx.maybeHandleCompanionCommand('turn on assimilis companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.match(ctx.maybeHandleCompanionCommand('assimilis companion, check my email'), /check my email/);
  assert.deepEqual(events.pop(), [true, 'check my email']);

  assert.equal(ctx.maybeHandleCompanionCommand('turn off assimilis companion'), 'Companion closed');
  assert.deepEqual(events.pop(), [false, '']);

  assert.match(ctx.maybeHandleCompanionCommand('toggle assimilis companion'), /Companion mode/);
  assert.deepEqual(events.pop(), [true, '']);

  assert.equal(ctx.maybeHandleCompanionCommand('How do I build an assimilis companion app?'), '');

  // Verify Ctrl+H shortcut, spoken voice activation, and chat-card texting integration
  assert.match(js, /e\.ctrlKey && !e\.metaKey && !e\.altKey && !e\.shiftKey && \(e\.key === 'h' \|\| e\.key === 'H'\)/);
  const spokenSlice = js.slice(js.indexOf('  function addSpokenText('), js.indexOf('  function addSpokenText(') + 500);
  assert.match(spokenSlice, /maybeHandleCompanionCommand\(said\)/);
  const aiSendSlice = js.slice(js.indexOf('  async function sendAiBrainMessage('), js.indexOf('  async function sendAiBrainMessage(') + 1200);
  assert.match(aiSendSlice, /maybeHandleCompanionCommand\(userText\)/);
});

test('Phase 2 integrates AssimilisHands, drawVisualSpec, OpenWhispr zero-key capture, Bare Companion, and Clean GUI', () => {
  assert.ok(jarvis.AssimilisHands, 'AssimilisHands must be exported');
  assert.equal(typeof jarvis.AssimilisHands.extractActions, 'function');
  assert.equal(typeof jarvis.AssimilisHands.runSteps, 'function');
  assert.equal(typeof jarvis.AssimilisHands.scanControls, 'function');
  assert.equal(typeof jarvis.AssimilisHands.captureScreenSnapshot, 'function');
  assert.equal(typeof jarvis.AssimilisHands.typeInto, 'function');
  assert.equal(typeof jarvis.drawVisualSpec, 'function');
  assert.equal(typeof jarvis.normalizeVisualMark, 'function');
  assert.equal(typeof jarvis.buildAutoVisualFromReply, 'function');

  const extracted = jarvis.AssimilisHands.extractActions(
    'Opening now.\n<desktop_actions>{"goal":"Open System","steps":[{"do":"click_text","text":"System"},{"do":"type","text":"hello"}],"done":true}</desktop_actions>'
  );
  assert.equal(extracted.steps.length, 2);
  assert.equal(extracted.steps[0].do, 'click_text');
  assert.equal(extracted.steps[1].text, 'hello');

  const js = read('assimilis-notes.js');
  assert.match(js, /function openWhisprEnginePref\(/);
  assert.match(js, /function startWebSpeechCapture\(/);
  assert.match(js, /function polishDictation\(/);
  assert.match(js, /function toggleSpeakToType\(/);
  assert.match(js, /dzDictateLive\(objId\)/);
  assert.match(js, /vsOpenWhisprEngine\(objId, eng\)/);
  assert.match(js, /function coreDeclutter\(/);
  assert.match(js, /function corePlaceSmart\(/);
  assert.match(js, /function companionEnsureBareStage\(/);
  assert.match(js, /function companionSwitchForm\(/);
  assert.match(js, /window\.Roamie\.bootDesktop\(/);
  assert.match(js, /case 'hud_control':/);
  assert.match(js, /case 'draw_visual':/);
  assert.match(js, /case 'declutter':/);
  assert.match(js, /mapRoamieTool/);
});

test('CSS preserves VoiceStudio & core-card invariants and adds morphable HUD, Bare Stage & Cursor styles', () => {
  const css = read('assimilis-notes.css');
  const vsBlock = css.slice(css.indexOf('/* The voice studio'), css.indexOf('/* end of the voice studio */'));
  assert.ok(!/#|animation|transition/i.test(vsBlock), 'Voice studio comment block must keep zero color/animation overrides');

  const cardBlock = css.slice(css.indexOf('.core-card {'), css.indexOf('.core-card {') + 400);
  assert.ok(cardBlock.includes('top: min(calc(20% + 184px), calc(100% - 300px)); right: 20px;'));

  assert.match(css, /#awCoreThread\.core-thread/);
  assert.match(css, /#awCoreMsgs\.core-msgs/);
  assert.match(css, /\.core-hud-win/);
  assert.match(css, /\.core-hud-win\.morph-stepped/);
  assert.match(css, /\.core-hud-win\.hud-moved/);
  assert.match(css, /\.vs-jarvis-deck/);
  assert.match(css, /\.jarvis-companion/);
  assert.match(css, /\.jarvis-comp-trail/);
  assert.match(css, /\.core-layer\.shrinking-to-companion/);
  assert.match(css, /#awRoamieStage\.aw-roamie-stage/);
  assert.match(css, /\.aw-roamie-dock/);
  assert.match(css, /#awHandsCursor\.jarvis-hands-cursor/);
});

test('SpeechText and createSpeechEngine read complete structured replies without dropping bullets, headings, lists, or long tails', async () => {
  const spoken = [];
  const st = new jarvis.SpeechText((line) => spoken.push(line));
  const ctf = new jarvis.ControlTagFilter();
  const sample = [
    '<thi', 'nk>internal reasoning should not be spoken</think>',
    'Here is your report:\n',
    '## Core Metrics\n',
    '- CPU load is steady at 14%\n',
    '1. First check memory usage.\n',
    '2. Second verify active workers.\n',
    '> Everything is healthy.\n',
    '| Service | State |\n',
    '| --- | --- |\n',
    '| Web | Online |\n',
    '```js\nconsole.log("skip raw code");\n```\n',
    '<CANVAS_MUTATE>{"op":"declutter"}</CANVAS_MUTATE>\n',
    'Closing summary confirmed.',
  ];
  for (const part of sample) {
    const clean = ctf.push(part);
    if (clean) st.push(clean);
  }
  const rem = ctf.flush();
  if (rem) st.push(rem);
  st.flush();

  const joined = spoken.join(' | ');
  assert.match(joined, /Here is your report:/);
  assert.match(joined, /Core Metrics/);
  assert.match(joined, /CPU load is steady at 14%/);
  assert.match(joined, /1\. First check memory usage\./);
  assert.match(joined, /2\. Second verify active workers\./);
  assert.match(joined, /Everything is healthy\./);
  assert.match(joined, /Web, Online/);
  assert.match(joined, /Closing summary confirmed\./);
  assert.doesNotMatch(joined, /internal reasoning/);
  assert.doesNotMatch(joined, /skip raw code/);
  assert.doesNotMatch(joined, /declutter/);

  // createSpeechEngine exposes both speakStream and createStreamSpeaker and survives a failing chunk
  const origWin = global.window;
  const origFetch = global.fetch;
  const calls = [];
  global.window = {
    fetch: async (_url, init) => {
      const b = JSON.parse(init.body);
      calls.push(b.text);
      if (calls.length === 1) throw new Error('transient');
      return { ok: true, json: async () => ({ ok: true, engine: 'edge', audio_b64: '' }) };
    },
  };
  global.fetch = global.window.fetch;
  try {
    const eng = jarvis.createSpeechEngine({ apiRoot: () => '/' });
    assert.equal(typeof eng.createStreamSpeaker, 'function');
    assert.equal(eng.createStreamSpeaker, eng.speakStream);
    const s = eng.createStreamSpeaker({ engine: 'edge' });
    s.push('First sentence. ## Section\n- Bullet item.\nFinal sentence.');
    const res = await s.finish();
    assert.ok(res.saidCount >= 3, `expected >= 3 sentences spoken, got ${res.saidCount}`);
    assert.ok(calls.some((c) => /Final sentence/.test(c)), 'must keep speaking later sentences after earlier error');
  } finally {
    global.window = origWin;
    global.fetch = origFetch;
  }

  const notesJs = read('assimilis-notes.js');
  const jarvisSpeakSlice = notesJs.slice(notesJs.indexOf('  async function jarvisSpeak('), notesJs.indexOf('  async function speakReply('));
  assert.doesNotMatch(jarvisSpeakSlice, /\.slice\(0,\s*4000\)/, 'jarvisSpeak must not truncate replies at 4000 chars');
});

test('Floating Companion routes #cmdMic, keeps #cmdPanel closed, and stops Push-to-Talk immediately on Space release', () => {
  const js = read('assimilis-notes.js');

  const voiceIdx = js.indexOf('  async function toggleVoiceInput()');
  const voiceSlice = js.slice(voiceIdx, voiceIdx + 220);
  assert.match(voiceSlice, /if \(jarvisCompanionActive\)\s*\{\s*return toggleJustTalk\(\);/, '#cmdMic must route directly to Companion when active');

  const submitIdx = js.indexOf('  async function submitCommand(raw, opts)');
  const submitSlice = js.slice(submitIdx, submitIdx + 1900);
  assert.match(submitSlice, /if \(!jarvisCompanionActive \|\| \(opts && opts\.showPanel\)\) openCommandPanel\(true\);/, 'submitCommand must not pop #cmdPanel over Floating Companion');

  assert.match(js, /function finishJustTalkCapture\(\)/);
  assert.match(js, /function cancelJustTalk\(\)/);
  assert.doesNotMatch(js, /if \(heldMs < 280 && !justTalkState\.lastHeard && justTalkState\.active\)/, 'Space keyup must never leave continuous mic hot after release');
  assert.match(js, /toggleJustTalk\(false, \{ hold: true \}\);/);
  assert.match(js, /if \(e\.key === 'Escape' && justTalkState\.active\) \{\s*e\.preventDefault\(\);\s*cancelJustTalk\(\);/);

  // Verify toggleJustTalk does not block on polishDictation before submitCommand
  const talkIdx = js.indexOf('  async function toggleJustTalk(');
  const talkEnd = js.indexOf('  function announceReply(', talkIdx);
  const talkSlice = js.slice(talkIdx, talkEnd);
  assert.doesNotMatch(talkSlice, /polishDictation/, 'toggleJustTalk must submit transcript immediately without polishDictation delay');
  assert.match(talkSlice, /if \(pref === 'auto' && hasWebSpeech\)/, 'toggleJustTalk must launch WebSpeech immediately without awaiting capability');
});

test('Companion live bubble updates without 140-char truncation, panel opens synchronously, and buildAutoVisualFromReply synthesizes single clean ink diagrams', () => {
  const js = read('assimilis-notes.js');
  const compIdx = js.indexOf('  function companionRender()');
  const compEnd = js.indexOf('  function companionThreadSoon()', compIdx);
  const compSlice = js.slice(compIdx, compEnd);
  assert.doesNotMatch(compSlice, /clean\.slice\(0,\s*140\)/, 'companionRender must not truncate speech bubble text to 140 chars');
  assert.match(compSlice, /roamieSayHandle\.set\(bubbleText\)/, 'companionRender must update speech bubble text non-destructively with roamieSayHandle.set');
  assert.match(compSlice, /maybeAutoIllustrateReply\(conv, last, !last\.streaming\)/, 'companionRender must trigger auto-illustration for explanatory replies');

  const agentJs = read('vendor/roamies/agent.js');
  assert.match(agentJs, /set\(s\)\s*\{\s*bb\.raw = String\(s \?\? ''\);/, 'agent.js handle must expose non-destructive set(s)');
  assert.match(agentJs, /R\.voicePlaying\?\.\(\)/, 'agent.js must keep speech bubble open and paced while voice is playing');

  const compUiJs = read('vendor/roamies/companion-ui.js');
  assert.match(compUiJs, /el\.classList\.add\('busy', 'on'\);/, 'R.panel.open must set .on synchronously so panel.isOpen is true on frame 0');

  // Verify normalizeVisualMark converts friendly diagram/chart schemas to vendor/roamies/ink.js CARDS_DRAW format
  const flowMark = jarvis.normalizeVisualMark({
    type: 'diagram',
    title: 'Black Hole Formation',
    steps: ['Massive Star', 'Core Collapse', 'Supernova', 'Event Horizon'],
  }, 0, 'bh');
  assert.equal(flowMark.kind, 'flow');
  assert.equal(flowMark.nodes.length, 4);
  assert.equal(flowMark.links.length, 3);
  assert.deepEqual(flowMark.links[0], { from: 'n1', to: 'n2', flow: true });

  const chartMark = jarvis.normalizeVisualMark({
    type: 'chart',
    title: 'Mass Distribution',
    items: [{ label: 'Core', value: 85 }, { label: 'Envelope', value: 15 }],
  }, 0, 'ch');
  assert.equal(chartMark.kind, 'bars');
  assert.equal(chartMark.items.length, 2);

  // Verify buildAutoVisualFromReply synthesizes a single non-overlapping flow diagram for multi-stage explanations
  const bhReply = [
    'A black hole forms when a massive star exhausts its nuclear fuel and collapses under its own gravity. While there are a few pathways, stellar-mass black holes follow a clear sequence of stages:\n',
    '1. **Massive Star Fusion** — A star at least 20 times the mass of our Sun fuses hydrogen into heavier elements up to iron.',
    '2. **Gravitational Core Collapse** — Iron fusion absorbs energy instead of releasing it, causing the core to collapse inward in milliseconds.',
    '3. **Supernova Explosion** — The outer layers rebound violently in a Type II supernova while the core crushes past neutron degeneracy.',
    '4. **Singularity & Event Horizon** — Mass concentrates inside its Schwarzschild radius where escape velocity exceeds the speed of light.',
  ].join('\n');
  const autoSpec = jarvis.buildAutoVisualFromReply(bhReply, 'Could you tell me how a black hole is formed?');
  assert.ok(autoSpec, 'buildAutoVisualFromReply must return a visual spec for multi-stage explanations');
  assert.equal(autoSpec.marks.length, 1, 'buildAutoVisualFromReply must emit 1 flow diagram without a second overlapping card');
  assert.equal(autoSpec.marks[0].kind, 'flow');
  assert.equal(autoSpec.marks[0].nodes.length, 4);
  assert.equal(autoSpec.marks[0].links.length, 3);
});

test('createSpeechEngine.playing() stays true during in-flight synthesis, SpeechText/corePlain strip code & regex tokens, and ink/coreAnchors prevent dangling traces', async () => {
  const origWin = global.window;
  const origFetch = global.fetch;
  let resolveFetch = null;
  let fetchCount = 0;
  global.window = {
    fetch: () => {
      fetchCount += 1;
      if (fetchCount === 1) return new Promise((r) => { resolveFetch = r; });
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, engine: 'edge', audio_b64: '' }) });
    },
  };
  global.fetch = global.window.fetch;
  try {
    const eng = jarvis.createSpeechEngine({ apiRoot: () => '/' });
    assert.equal(eng.playing(), false);
    const stream = eng.createStreamSpeaker({ engine: 'edge' });
    // Even before first sentence finishes draining, active streamSpeaker marks engine playing/busy
    assert.equal(eng.playing(), true, 'playing() must be true while streamSpeaker is active');
    assert.equal(eng.busy(), true, 'busy() must be true while streamSpeaker is active');
    stream.push('Testing in-flight synthesis. ');
    const finishPromise = stream.finish();
    assert.equal(eng.playing(), true, 'playing() must remain true while network TTS synthesis is in flight');
    if (resolveFetch) resolveFetch({ ok: true, json: async () => ({ ok: true, engine: 'edge', audio_b64: '' }) });
    await finishPromise;
    assert.equal(eng.playing(), false, 'playing() must return false once synthesis and playback complete');
  } finally {
    global.window = origWin;
    global.fetch = origFetch;
  }

  // SpeechText must strip inline code with regex/shell tokens and mid-line code fences
  const spoken = [];
  const st = new jarvis.SpeechText((line) => spoken.push(line));
  st.push('We updated the parser regex `[\\s\\S]*?` and ran ```bash\ncd /opt/assimilis/webui && python3 -m unittest tests/test_world_voice_orb.py\n``` to verify.\n');
  st.flush();
  const said = spoken.join(' ');
  assert.doesNotMatch(said, /\\s\\S/);
  assert.doesNotMatch(said, /python3 -m unittest/);
  assert.match(said, /We updated the parser regex/);

  // corePlain must also strip unclosed code blocks and [\s\S] regex artifacts
  const notesJs = read('assimilis-notes.js');
  const cpStart = notesJs.indexOf('  function corePlain(text)');
  const cpEnd = notesJs.indexOf('  function coreExtractChart(text)', cpStart);
  const cpCtx = { window: { AssimilisJarvis: jarvis } };
  vm.runInNewContext(notesJs.slice(cpStart, cpEnd), cpCtx);
  const cleaned = cpCtx.corePlain('Status ready `[\\s\\S]*?` ```bash\ncd /opt/assimilis/webui && python3 -m unittest tests/test_world_voice_orb.py');
  assert.doesNotMatch(cleaned, /\\s\\S/);
  assert.doesNotMatch(cleaned, /python3 -m unittest/);
  assert.doesNotMatch(cleaned, /\[code\]/);
  assert.match(cleaned, /Status ready/);

  // Verify startWebSpeechCapture includes silenceMs and idleMs auto-stop watchdogs
  const wsStart = notesJs.indexOf('  function startWebSpeechCapture(opts)');
  const wsEnd = notesJs.indexOf('  async function transcribeBlob(', wsStart);
  const wsSlice = notesJs.slice(wsStart, wsEnd);
  assert.match(wsSlice, /silenceMs/);
  assert.match(wsSlice, /idleMs/);
  assert.match(wsSlice, /armSilence\(\)/);

  // Verify coreDeclutter clears all ink marks (including cards) and R.ink.cards filters out unmaterialized cw/ch < 16 cards
  const declutterStart = notesJs.indexOf('  function coreDeclutter(');
  const declutterEnd = notesJs.indexOf('  function coreHudReset(', declutterStart);
  const declutterSlice = notesJs.slice(declutterStart, declutterEnd);
  assert.doesNotMatch(declutterSlice, /clear\(\{\s*screen:\s*true/, 'coreDeclutter must clear all ink marks, not just screen marks');

  const inkJs = read('vendor/roamies/ink.js');
  assert.match(inkJs, /m\.cw != null && m\.cw < 16/, 'R.ink.cards() must filter out unmaterialized cards');
  assert.match(inkJs, /Math\.max\(S\[1\] \+ 12, 58\)/, 'place() must keep ink cards below the Core top bar');
});
