const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const STATIC = path.resolve(__dirname, '..', 'static');
const read = (f) => fs.readFileSync(path.join(STATIC, f), 'utf8');

const jarvis = require(path.join(STATIC, 'assimilis-jarvis.js'));
const core = require(path.join(STATIC, 'assimilis-core.js'));

test('assimilis-jarvis exports JARVIS defaults, cue filtering, charts, and typewriter', () => {
  assert.equal(jarvis.JARVIS_DEFAULTS.edgeVoice, 'en-GB-RyanNeural');
  assert.equal(jarvis.JARVIS_DEFAULTS.profileId, 'vp-jarvis');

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

test('assimilis-core preserves geometry exports and audio-reactive ripples', () => {
  const coreJs = read('assimilis-core.js');
  assert.equal(core.geom.RINGS.length, 7);
  assert.match(coreJs, /S\.beats/);
  assert.match(coreJs, /S\.state === 'speaking'/);
  assert.match(coreJs, /reduced\(\)/);
});

test('notes.html, service_worker.js, and sw.js load assimilis-core -> assimilis-jarvis -> assimilis-notes at 0.48.74', () => {
  const html = read('notes.html');
  const sw1 = read('service_worker.js');
  const sw2 = read('sw.js');

  assert.match(html, /assimilis-core\.js\?v=0\.48\.74/);
  assert.match(html, /assimilis-jarvis\.js\?v=0\.48\.74/);
  assert.match(html, /assimilis-notes\.js\?v=0\.48\.74/);
  assert.ok(html.indexOf('assimilis-core.js?v=0.48.74') < html.indexOf('assimilis-jarvis.js?v=0.48.74'));
  assert.ok(html.indexOf('assimilis-jarvis.js?v=0.48.74') < html.indexOf('assimilis-notes.js?v=0.48.74'));

  assert.match(sw1, /assimilis-jarvis\.js\?v=0\.48\.74/);
  assert.match(sw1, /assimilis-notes\.js\?v=0\.48\.74/);
  assert.match(sw2, /assimilis-jarvis\.js\?v=0\.48\.74/);
  assert.match(sw2, /assimilis-notes\.js\?v=0\.48\.74/);
});

test('coreSay handles system/account in Core without colliding with Memory node, and submitCommand keeps ordering', () => {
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
  const aiSendSlice = js.slice(js.indexOf('  async function sendAiBrainMessage('), js.indexOf('  async function sendAiBrainMessage(') + 800);
  assert.match(aiSendSlice, /maybeHandleCompanionCommand\(userText\)/);
});

test('CSS preserves VoiceStudio & core-card invariants and adds high-contrast HUD + companion styles', () => {
  const css = read('assimilis-notes.css');
  const vsBlock = css.slice(css.indexOf('/* The voice studio'), css.indexOf('/* end of the voice studio */'));
  assert.ok(!/#|animation|transition/i.test(vsBlock), 'Voice studio comment block must keep zero color/animation overrides');

  const cardBlock = css.slice(css.indexOf('.core-card {'), css.indexOf('.core-card {') + 400);
  assert.ok(cardBlock.includes('top: min(calc(20% + 184px), calc(100% - 300px)); right: 20px;'));

  assert.match(css, /#awCoreThread\.core-thread/);
  assert.match(css, /\.vs-jarvis-deck/);
  assert.match(css, /\.jarvis-companion/);
  assert.match(css, /\.core-layer\.shrinking-to-companion/);
});
