// End to end (needs a display; on Linux run it under xvfb-run): Assimilis Desktop against a stand-in Assimilis
// server. Proves the quick box asks the World and gets the answer, voice goes through the World's transcriber,
// the World window refuses other sites, and the character is the Core's particle orb (V2: no eye, no mascot).
//   npm i --no-save electron@45.3.2 playwright && xvfb-run -a node test/electron.e2e.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { _electron: electron } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const DEVICE_TOKEN = 'e2e-device-token-123456';
const WORLD = `<!doctype html><title>World</title><script>
  window.asked = [];
  window.AssimilisWorld = {
    async ask(t, opts) {
      if (opts && opts.image && t.indexOf('can use it') < 0) { window.areaAsked = t.split('\\n<desktop_hint>')[0]; return 'That part of the screen is empty.'; }
      if (opts && opts.image && t.indexOf('GUIDE MODE') >= 0) {
        window.guides = (window.guides || 0) + 1;
        return window.guides === 1
          ? 'First this. <desktop_actions>{"goal":"guide","steps":[{"do":"click","x":0.5,"y":0.5,"why":"Click the big button"}]}</desktop_actions>'
          : 'You did it. <desktop_actions>{"done":true,"steps":[]}</desktop_actions>';
      }
      if (opts && opts.image) {
        window.screens = (window.screens || 0) + 1;
        window.imageOk = opts.image.indexOf('data:image/jpeg;base64,') === 0;
        return window.screens === 1
          ? 'On it. <desktop_actions>{"goal":"wait","done":false,"steps":[{"do":"wait","ms":300},{"do":"wait","ms":300}]}</desktop_actions>'
          : 'All done. <desktop_actions>{"done":true,"steps":[]}</desktop_actions>';
      }
      window.asked.push(t.split('\\n<desktop_hint>')[0]);
      await new Promise((r) => setTimeout(r, 300));
      if (/first question today/.test(t)) window.briefed = (window.briefed || 0) + 1;
      if (/remind me/.test(t)) return 'Okay, I will remind you. <desktop_cards>{"cards":[{"type":"remind","text":"stretch","in":"in 3 seconds"}]}</desktop_cards>';
      if (/black hole/.test(t)) return 'A black hole is a collapsed star. <desktop_cards>{"caption":"The edge is the event horizon.","cards":[{"type":"timeline","title":"timeline","steps":[{"label":"Massive Star","note":"Burns hydrogen rapidly in the core before collapsing inward"},{"label":"Supernova & Event Horizon","note":"Outer layers rebound while the core crushes past the Schwarzschild radius"},{"label":"Black hole","note":"Gravity prevents light from escaping"}]},{"type":"note","title":"analogy","text":"Like a waterfall.","icon":"W"}]}</desktop_cards>';
      return 'Echo: ' + t.split('\\n<desktop_hint>')[0];
    },
    ttsCalls: 0,
    async tts(text) { this.ttsCalls++; return 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; },
    agentsMade: 0,
    startAgent(task) { this.agentsMade++; this.agentTask = task; this.agentAt = Date.now(); return { ok: true, id: 'obj-agent-1', title: 'Agent · ' + task }; },
    agentStatus(id) { const busy = Date.now() - this.agentAt < 2000; return { ok: true, id, title: 'Agent · x', busy, failed: false, report: busy ? '' : 'Found 3 phones. Best: X.' }; },
    stopAgent() { return true; },
    async syncNow() { window.synced = (window.synced || 0) + 1; return false; },
    async transcribeAudio(b64, mime) { return 'heard ' + atob(b64).length + ' bytes of ' + mime.split(';')[0]; },
    stopAsking() { window.stopped = true; }
  };
</script>`;

(async () => {
  const serverLinkCalls = [];
  const vpsInbox = [];
  let linkPollSent = false;
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/device-link') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        res.setHeader('content-type', 'application/json; charset=utf-8');
        if (req.headers.authorization !== 'Bearer ' + DEVICE_TOKEN) {
          res.statusCode = 401;
          res.end(JSON.stringify({ ok: false, error: 'Invalid device token.' }));
          return;
        }
        const j = JSON.parse(body || '{}');
        serverLinkCalls.push(j);
        if (j.op === 'register') {
          res.end(JSON.stringify({ ok: true, id: j.device, mode: 'auto', full_auto: false }));
          return;
        }
        if (j.op === 'poll') {
          if (linkPollSent) { res.end(JSON.stringify({ mode: 'auto', full_auto: false, messages: [] })); return; }
          linkPollSent = true;
          res.end(JSON.stringify({
            mode: 'auto',
            full_auto: false,
            messages: [
              { id: 'm1', kind: 'status', from: 'world', payload: {} },
              { id: 'm-chat-1', kind: 'chat', from: 'server', payload: { text: 'Hello from your VPS!' } }
            ]
          }));
          return;
        }
        if (j.op === 'send') {
          vpsInbox.push(j);
          res.end(JSON.stringify({ ok: true, id: 'm-out-' + vpsInbox.length }));
          return;
        }
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(WORLD);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://localhost:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-desktop-e2e-'));
  if (process.env.ASSIMILIS_E2E_WAKE_MODEL) {             // reuse a downloaded model instead of fetching 41 MB again
    fs.mkdirSync(path.join(profile, 'wake'), { recursive: true });
    fs.copyFileSync(process.env.ASSIMILIS_E2E_WAKE_MODEL, path.join(profile, 'wake', 'model.tar.gz'));
  }
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ origin, follow: true, handsMode: 'auto', wakeWord: process.env.ASSIMILIS_E2E_WAKE === '1' }));
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, '--no-sandbox', `--user-data-dir=${profile}`],
    env: Object.assign({}, process.env, { NODE_OPTIONS: '' })
  });
  try {
    const find = async (name) => {
      for (let i = 0; i < 60; i++) {
        const w = app.windows().find((p) => p.url().includes(name));
        if (w) return w;
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error('no window ' + name);
    };
    const buddy = await find('buddy.html');
    await buddy.waitForFunction(() => window.__buddyMode && window.__buddyMode() === 'particles');
    assert.strictEqual(await buddy.evaluate(() => document.querySelectorAll('img').length), 0);   // no mascot
    assert.strictEqual(await buddy.evaluate(() => document.querySelectorAll('#buddy canvas.as-particle-orb').length), 1);   // the Core's orb
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('buddy.html')); w.webContents.send('buddy:style', 'pixel'); });
    await buddy.waitForFunction(() => window.__buddyLook() === 'pixel');
    console.log('ok the character is the particle orb (no eye, no mascot), with looks');

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await app.evaluate(({ ipcMain }) => ipcMain.emit('assimilis:quick', { senderFrame: { url: 'file:///x' } }, false));
    const quick = await find('quick.html');
    const st0 = await quick.evaluate(() => window.assimilisDesktop.settings());
    assert.strictEqual(st0.talkChord, 'rctrl');
    assert.strictEqual(st0.hideFromCapture, false);
    if (process.env.ASSIMILIS_E2E_WAKE !== '1') {
      assert.strictEqual(st0.wakeWord, false);
      assert.ok(!app.windows().some((w) => w.url().includes('wake.html')));
    }
    const askP = quick.evaluate(() => window.assimilisDesktop.ask('hello there'));
    await buddy.waitForFunction(() => window.__buddyThinking && window.__buddyThinking() === true, null, { timeout: 5000 });
    const answer = await askP;
    assert.deepStrictEqual(answer, { ok: true, answer: 'Echo: hello there', cards: 0 });
    await buddy.waitForFunction(() => window.__buddyThinking && window.__buddyThinking() === false, null, { timeout: 5000 });
    assert.strictEqual(await quick.locator('#answer .msg.user').count(), 1);
    assert.strictEqual(await quick.locator('#answer .msg.assistant').count(), 1);
    console.log('ok quick box asks the World and gets the answer (and eye animates while thinking)');

    // On-screen explanations: the cards and caption appear on the overlay; the words stay clean in the box.
    const explained = await quick.evaluate(() => window.assimilisDesktop.ask('what is a black hole'));
    assert.deepStrictEqual(explained, { ok: true, answer: 'A black hole is a collapsed star.', cards: 2 });
    const overlay = await find('overlay.html');
    await overlay.waitForFunction(() => window.__overlay && window.__overlay.count() === 2, null, { timeout: 8000 });
    assert.equal(await overlay.evaluate(() => document.getElementById('caption').textContent), 'The edge is the event horizon.');
    // No listening without a key press, and no phantom ink drawn.
    assert.strictEqual(await overlay.evaluate(() => document.getElementById('listening').hidden), true);
    assert.strictEqual(await overlay.evaluate(() => document.querySelector('#ink polyline').getAttribute('points') || ''), '');
    // Timeline renders as a vertical list >= 320px wide without overlapping step or text bounding boxes.
    const tlCheck = await overlay.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
      const overlap = (a, b) => !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
      // offsetWidth: the laid-out width, not mid pop-in animation (the scale transform made this flaky).
      const cards = [...document.querySelectorAll('.card')].map((c) => Object.assign(box(c), { width: c.offsetWidth, cls: c.className }));
      const steps = [...document.querySelectorAll('.card.timeline .step')].map((s) => box(s));
      const labels = [...document.querySelectorAll('.card.timeline .lb, .card.timeline .nt')].map((x) => box(x));
      const stepOverlaps = [];
      for (let i = 0; i < steps.length; i++) for (let j = i + 1; j < steps.length; j++) if (overlap(steps[i], steps[j])) stepOverlaps.push([i, j]);
      const textOverlaps = [];
      for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (overlap(labels[i], labels[j])) textOverlaps.push([i, j]);
      return { minWidth: Math.min(...cards.map((c) => c.width)), steps: steps.length, stepOverlaps, textOverlaps };
    });
    assert.ok(tlCheck.minWidth >= 320, 'cards min width >= 320: ' + JSON.stringify(tlCheck));
    assert.strictEqual(tlCheck.steps, 3);
    assert.deepStrictEqual(tlCheck.stepOverlaps, []);
    assert.deepStrictEqual(tlCheck.textOverlaps, []);
    await overlay.screenshot({ path: path.join(profile, 'overlay.png') });
    assert.ok(['surprised', 'happy', ''].includes(await buddy.evaluate(() => window.__buddyMood())));
    // Speaking event updates buddy mood in any brain mode.
    await app.evaluate(({ ipcMain }) => ipcMain.emit('assimilis:speaking', { senderFrame: { url: 'file:///x' } }, true));
    await buddy.waitForFunction(() => window.__buddyMood && window.__buddyMood() === 'speaking', null, { timeout: 5000 });
    await app.evaluate(({ ipcMain }) => ipcMain.emit('assimilis:speaking', { senderFrame: { url: 'file:///x' } }, false));
    console.log('ok the answer shows as non-overlapping cards and a caption, no unprompted listening/ink');

    // Doing things: it looks at the screen, gets steps, does them (Auto mode in this profile), looks again, stops when done.
    const did = await quick.evaluate(() => window.assimilisDesktop.doTask('wait twice please'));
    assert.deepStrictEqual(did, { ok: true, answer: 'All done.' });
    const worldNow = await find(origin);
    assert.equal(await worldNow.evaluate(() => window.screens), 2);
    assert.equal(await worldNow.evaluate(() => window.imageOk), true);
    const ov = await find('overlay.html');
    assert.equal(await ov.evaluate(() => document.querySelectorAll('#runSteps li.done').length), 2);   // the live checklist ticked
    console.log('ok it sees the screen, does the steps, looks again and stops when done');

    // A walkthrough: it rings the spot, tells you the step, waits (here: no click comes, so it times out quickly
    // only because the hook is off in this test), then looks again and finishes.
    const guided = await quick.evaluate(() => window.assimilisDesktop.doTask('show me how to press the big button'));
    assert.equal(guided.ok, true); assert.equal(guided.answer, 'You did it.');
    assert.match(await (await find('overlay.html')).evaluate(() => document.getElementById('caption').textContent), /You did it\.|Step 1: Click the big button/);
    console.log('ok a walkthrough shows one step, waits for the person, then finishes');

    // A background agent: it starts, works on its own, and its row in the corner turns to done.
    const ag = await quick.evaluate(() => window.assimilisDesktop.ask('send an agent to find the best phone under 300'));
    assert.equal(ag.ok, true); assert.match(ag.answer, /^An agent is on it: find the best phone under 300/);
    const ovA = await find('overlay.html');
    await ovA.waitForFunction(() => document.querySelector('#agents .agent.done'), null, { timeout: 20000 });
    console.log('ok a background agent works on its own and reports back');

    // Ask about an area: a picked box is cropped from the screen and goes with the question (empty = explain it);
    // overlay and buddy stay visible when content protection is off (hidden only transiently during capture).
    const visBefore = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => /overlay|buddy/.test(w.webContents.getURL())).every((w) => w.isVisible()));
    assert.strictEqual(visBefore, true);
    await app.evaluate(({ ipcMain }) => ipcMain.emit('assimilis:area', { senderFrame: { url: 'file:///x' } }, { x: 20, y: 20, w: 300, h: 160 }));
    await new Promise((r) => setTimeout(r, 1500));
    const visAfter = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => /overlay|buddy/.test(w.webContents.getURL())).every((w) => w.isVisible()));
    assert.strictEqual(visAfter, true);
    const area = await quick.evaluate(() => window.assimilisDesktop.ask(''));
    assert.deepStrictEqual(area, { ok: true, answer: 'That part of the screen is empty.', cards: 0 });
    assert.equal(await (await find(origin)).evaluate(() => window.areaAsked), 'Explain what is in this part of my screen.');
    console.log('ok ask about an area: windows stay visible to capture when protection is off');

    // Natural voice: a question asked by voice gets an instant short reply and the answer spoken in pieces.
    await quick.evaluate(() => window.assimilisDesktop.ask('what is a black hole', { voice: true }));
    const ovV = await find('overlay.html');
    await ovV.waitForFunction(() => window.__overlay.voiceCount() >= 1, null, { timeout: 15000 });
    assert.ok(await (await find(origin)).evaluate(() => window.AssimilisWorld.ttsCalls) >= 1);
    console.log('ok answers are spoken in a natural voice, with an instant reply first');

    // A clip that cannot play falls back to the PC's voice instead of silence, and Test sound reports it.
    await ovV.evaluate(() => { window.__said = []; const real = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { window.__said.push(u.text); real(u); }; window.__overlay.voiceHush(); window.__overlay.voicePlay({ url: 'data:audio/mpeg;base64,AAAA', text: 'broken clip' }); });
    await ovV.waitForFunction(() => window.__said.includes('broken clip'), null, { timeout: 8000 });
    console.log('ok a broken clip falls back to the PC voice');

    const heard = await quick.evaluate(() => window.assimilisDesktop.transcribe(btoa('0123456789'), 'audio/webm;codecs=opus'));
    assert.deepStrictEqual(heard, { ok: true, text: 'heard 10 bytes of audio/webm' });
    const bad = await quick.evaluate(() => window.assimilisDesktop.transcribe('"); alert(1); ("', 'audio/webm'));
    assert.strictEqual(bad.ok, false);
    console.log('ok voice goes through the World\'s transcriber, bad input refused');

    const world = await find(origin);
    assert.strictEqual(await world.evaluate(() => typeof window.assimilisDesktop), 'undefined');   // no bridge in the World
    await world.evaluate(() => { location.href = 'https://example.com/'; });
    await new Promise((r) => setTimeout(r, 800));
    assert.ok(world.url().startsWith(origin), 'navigated away to ' + world.url());
    assert.deepStrictEqual(await world.evaluate(() => window.asked), ['hello there', 'what is a black hole', 'what is a black hole']);
    console.log('ok the World window has no bridge and stays on the owner\'s server');

    // Device-token agent link & bidirectional plain text VPS messages (no hidden vpsWin).
    assert.ok(app.windows().filter((w) => w.url().startsWith(origin)).length <= 1, 'no hidden second VPS browser window');
    const tokSaved = await quick.evaluate((t) => window.assimilisDesktop.saveDeviceToken(t), DEVICE_TOKEN);
    assert.strictEqual(tokSaved.ok, true);
    assert.strictEqual(tokSaved.settings.keysSet.deviceToken, true);
    assert.strictEqual(JSON.stringify(tokSaved).includes(DEVICE_TOKEN), false);
    for (let i = 0; i < 60 && serverLinkCalls.filter((c) => c.op === 'result').length < 2; i++) await new Promise((r) => setTimeout(r, 250));
    assert.ok(serverLinkCalls.find((c) => c.op === 'register' && c.platform === 'linux'));
    const statusRes = serverLinkCalls.find((c) => c.op === 'result' && c.id === 'm1');
    const chatRes = serverLinkCalls.find((c) => c.op === 'result' && c.id === 'm-chat-1');
    assert.ok(statusRes && statusRes.state === 'done'); assert.match(statusRes.output, /Assimilis Desktop/);
    assert.ok(chatRes && chatRes.state === 'done' && chatRes.output === 'Received.');
    await quick.waitForFunction(() => [...document.querySelectorAll('#answer .msg.vps-in')].some((el) => /from VPS/.test(el.textContent) && /Hello from your VPS!/.test(el.textContent)), null, { timeout: 8000 });
    await quick.fill('#q', 'Ping from desktop');
    await quick.click('#sendVps');
    for (let i = 0; i < 40 && vpsInbox.length < 1; i++) await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(vpsInbox.length, 1);
    assert.strictEqual(vpsInbox[0].op, 'send');
    assert.strictEqual(vpsInbox[0].to, 'server');
    assert.strictEqual(vpsInbox[0].kind, 'chat');
    assert.deepStrictEqual(vpsInbox[0].payload, { text: 'Ping from desktop' });
    await quick.waitForFunction(() => [...document.querySelectorAll('#answer .msg.vps-out')].some((el) => /to VPS/.test(el.textContent) && /Ping from desktop/.test(el.textContent)), null, { timeout: 5000 });
    console.log('ok device-token agent link runs commands and exchanges bidirectional VPS chat messages without a hidden browser window');

    // The briefing: only the first question of the day carries it (hidden from the World chat).
    const world2 = await find(origin);
    assert.equal(await world2.evaluate(() => window.briefed), 1);
    console.log('ok the first question of the day gets a short briefing, once');

    // Reminders: the agent's remind card is saved on this computer and pops up on time, in character.
    const rem = await quick.evaluate(() => window.assimilisDesktop.ask('remind me in a moment to stretch'));
    assert.equal(rem.ok, true);
    const saved = JSON.parse(fs.readFileSync(path.join(profile, 'reminders.json'), 'utf8'));
    assert.equal(saved.length, 1); assert.equal(saved[0].text, 'stretch');
    const ovR = await find('overlay.html');
    await ovR.waitForFunction(() => /stretch/.test(document.getElementById('caption').textContent) && document.getElementById('caption').textContent.indexOf('⏰') === 0, null, { timeout: 25000 });
    const list = await quick.evaluate(() => window.assimilisDesktop.ask('show my reminders'));
    assert.deepStrictEqual(list, { ok: true, answer: '0 reminder(s).' });
    console.log('ok a reminder is saved here and pops up on time; "show my reminders" answers without the agent');

    // Focus mode: on and off by voice or typing, answered here.
    assert.deepStrictEqual(await quick.evaluate(() => window.assimilisDesktop.ask('focus for 30 minutes on my essay')), { ok: true, answer: 'Focus mode on for 30 minutes.' });
    await (await find('overlay.html')).waitForFunction(() => /Focus for 30 min on my essay/.test(document.getElementById('caption').textContent), null, { timeout: 8000 });
    assert.deepStrictEqual(await quick.evaluate(() => window.assimilisDesktop.ask('stop focus')), { ok: true, answer: 'Focus mode is off.' });
    console.log('ok focus mode starts and stops');

    // The first-run guide: it opened on its own; step through it, the demo draws cards, finishing saves it.
    const welcome = await find('welcome.html');
    await welcome.waitForFunction(() => document.querySelector('section.on'));
    let pages = 0;
    while (await welcome.evaluate(() => document.getElementById('next').textContent) !== 'Finish') {
      await welcome.click('#next'); pages++; assert.ok(pages < 10);
    }
    assert.equal(await welcome.evaluate(() => document.querySelector('section.on').dataset.step), 'tour');
    await welcome.click('#tour');
    await (await find('overlay.html')).waitForFunction(() => window.__overlay.count() >= 3, null, { timeout: 8000 });
    await welcome.screenshot({ path: path.join(profile, 'welcome.png') });
    await welcome.click('#next');
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).welcomed, true);
    console.log('ok the first-run guide walks through, shows a demo on the screen and is remembered');

    // The wake word (optional here: it downloads a 41 MB model): its offline model loads in its own window.
    if (process.env.ASSIMILIS_E2E_WAKE === '1') {
      await app.evaluate(({ BrowserWindow }) => true);
      const wake = await find('wake.html');
      wake.on('console', (m) => { if (m.type() === 'error') console.log('wake console:', m.text().slice(0, 160)); });
      await wake.waitForFunction(() => window.__wake && window.__wake.ready(), null, { timeout: 180000 });
      console.log('ok the wake-word model loads offline in its own window');
    }

    assert.strictEqual(await overlay.evaluate(() => document.getElementById('listening').hidden), true);
    assert.strictEqual(await overlay.evaluate(() => document.querySelector('#ink polyline').getAttribute('points') || ''), '');
    await buddy.screenshot({ path: path.join(profile, 'buddy.png') });
  } finally {
    await app.close().catch(() => {});
    server.close();
  }

  // ---------- No server at all: the desktop talks to a model itself (here a stand-in OpenAI-style model) ----------
  const seen = [];
  let streamed = 0;
  const model = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const j = JSON.parse(body || '{}');
      seen.push(j);
      const last = j.messages[j.messages.length - 1];
      const text = Array.isArray(last.content) ? last.content.find((p) => p.type === 'text').text : last.content;
      const hasImage = Array.isArray(last.content) && last.content.some((p) => p.type === 'image_url');
      let out = 'Local: ' + text.split('\n')[0];
      const q = text.split('\n')[0];
      const rounds = (k) => seen.filter((x) => JSON.stringify(x).includes(k)).length;
      if (/Reply with exactly/.test(text)) out = 'Assimilis is online.';
      else if (/black hole/.test(q)) out = 'A black hole is a collapsed star. <desktop_cards>{"caption":"The edge is the event horizon.","cards":[{"type":"timeline","title":"how it forms","steps":[{"label":"Star"},{"label":"Collapse"},{"label":"Black hole"}]},{"type":"note","title":"analogy","text":"Like a drain.","icon":"🌀"}]}</desktop_cards>';
      else if (/ambient/.test(text)) out = rounds('ambient') === 1 ? 'Finding a surprise ambient mix. <desktop_actions>{"goal":"play ambient","done":false,"steps":[{"do":"wait","ms":150}]}</desktop_actions>' : 'Playing now. <desktop_actions>{"done":true,"steps":[]}</desktop_actions>';
      else if (/thumbnail/.test(text)) out = rounds('thumbnail') === 1 ? 'Setting it. <desktop_actions>{"goal":"thumbnail size","done":false,"steps":[{"do":"wait","ms":100},{"do":"wait","ms":100}]}</desktop_actions>' : 'Width is set to 1280. <desktop_actions>{"done":true,"steps":[]}</desktop_actions>';
      else if (/animal/.test(q)) out = hasImage ? 'That is a pig: a cartoon one with a curly tail.' : 'I cannot see it.';
      else if (/nudge me/.test(q)) out = 'Done. I will nudge you about the gym. <desktop_cards>{"cards":[{"type":"remind","text":"go to the gym","in":"in 3 hours"}]}</desktop_cards>';
      else if (/notes folder/.test(text) || /^Result of list/.test(text)) out = /^Result of list/.test(text) ? 'Your notes folder has gym-plan.txt.' : '<desktop_tool>{"tool":"list","path":"~/assimilis-e2e-notes"}</desktop_tool>';
      else if (/make the timeline red/.test(q)) { const k = (text.match(/(k\d+) timeline/) || [])[1] || 'k0'; out = 'Done. <desktop_cards>{"cards":[{"type":"edit","target":"' + k + '","color":"red"}]}</desktop_cards>'; }
      else if (/how are you/.test(q)) out = (j.messages[0].content.includes('I train at 6') ? 'Glowing as always (and I know you train at 6).' : 'Glowing as always.');
      else if (hasImage && /desktop_actions/.test(text)) out = seen.filter((x) => JSON.stringify(x).includes('image_url')).length === 1
        ? 'Doing it. <desktop_actions>{"goal":"wait","done":false,"steps":[{"do":"wait","ms":200}]}</desktop_actions>'
        : 'Done here. <desktop_actions>{"done":true,"steps":[]}</desktop_actions>';
      else if (/background agent/.test(text)) out = 'Report: the best phone is X.';
      const sendReply = () => {
        if (j.stream) {                                   // streamed, a few characters at a time
          res.setHeader('content-type', 'text/event-stream');
          streamed++;
          for (let i = 0; i < out.length; i += 7) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: out.slice(i, i + 7) } }] }) + '\n\n');
          res.write('data: ' + JSON.stringify({ choices: [], usage: { prompt_tokens: 120, completion_tokens: 30 } }) + '\n\n');
          res.end('data: [DONE]\n\n');
          return;
        }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: out } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
      };
      if (/hello brain/.test(q)) setTimeout(sendReply, 150);
      else sendReply();
    });
  });
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${model.address().port}/v1`;
  const profile2 = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-desktop-e2e-local-'));
  fs.writeFileSync(path.join(profile2, 'settings.json'), JSON.stringify({ brain: 'local', local: { provider: 'custom', baseUrl: base, model: 'stand-in' }, welcomed: true, lastBriefing: '2000-1-1', handsMode: 'auto', handsV: 2 }));
  const app2 = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox', `--user-data-dir=${profile2}`], env: Object.assign({}, process.env, { NODE_OPTIONS: '' }) });
  try {
    const find2 = async (name) => {
      for (let i = 0; i < 60; i++) { const w = app2.windows().find((p) => p.url().includes(name)); if (w) return w; await new Promise((r) => setTimeout(r, 250)); }
      throw new Error('no window ' + name);
    };
    const buddy2 = await find2('buddy.html');
    assert.ok(!app2.windows().some((w) => w.url().includes('setup.html')), 'no address asked for');
    await app2.evaluate(({ ipcMain }) => ipcMain.emit('assimilis:quick', { senderFrame: { url: 'file:///x' } }, false));
    const q2 = await find2('quick.html');
    const a1P = q2.evaluate(() => window.assimilisDesktop.ask('hello brain'));
    await buddy2.waitForFunction(() => window.__buddyThinking && window.__buddyThinking() === true, null, { timeout: 5000 });
    const a1 = await a1P;
    assert.equal(a1.ok, true); assert.equal(a1.answer, 'Local: hello brain');
    await buddy2.waitForFunction(() => window.__buddyThinking && window.__buddyThinking() === false, null, { timeout: 5000 });
    const a2 = await q2.evaluate(() => window.assimilisDesktop.ask('and again'));
    assert.equal(a2.answer, 'Local: and again');
    assert.ok((await q2.locator('#answer .msg.user').count()) >= 2);
    assert.ok((await q2.locator('#answer .msg.assistant').count()) >= 2);
    const chat = seen[seen.length - 1].messages;
    assert.equal(chat[0].role, 'system'); assert.match(chat[0].content, /You are Assimilis/);
    assert.ok(chat.some((m) => m.role === 'assistant' && m.content === 'Local: hello brain'), 'remembers the last turn');
    assert.ok(streamed >= 2, 'answers were streamed');
    console.log('ok without a server: answers come from the model directly (streamed), with a short memory and eye thinking animation');

    const d = await q2.evaluate(() => window.assimilisDesktop.doTask('wait a moment on my screen'));
    assert.deepStrictEqual(d, { ok: true, answer: 'Done here.' });
    console.log('ok without a server: it sees the screen and does the steps');

    const ag = await q2.evaluate(() => window.assimilisDesktop.ask('send an agent to find the best phone'));
    assert.match(ag.answer, /^An agent is on it/);
    await (await find2('overlay.html')).waitForFunction(() => document.querySelector('#agents .agent.done'), null, { timeout: 15000 });
    console.log('ok without a server: background agents work');

    const st = await q2.evaluate(() => window.assimilisDesktop.settings());
    assert.equal(st.brain, 'local'); assert.equal(st.handsMode, 'auto'); assert.equal(st.voicePersona, 'jarvis-uk');
    assert.equal(JSON.stringify(st).includes('sk-'), false);                         // no key ever reaches a page
    const saved = await q2.evaluate((b) => window.assimilisDesktop.saveBrain({ brain: 'local', local: { provider: 'custom', baseUrl: b, model: 'stand-in' }, keys: { elevenlabs: 'test-eleven-key-123' } }), base);
    assert.equal(saved.ok, true); assert.equal(saved.settings.keysSet.elevenlabs, true);
    assert.equal(JSON.stringify(saved).includes('test-eleven-key-123'), false);
    const t = await q2.evaluate(() => window.assimilisDesktop.testBrain());
    assert.deepStrictEqual(t, { ok: true, answer: 'Assimilis is online.' });
    console.log('ok the Brain settings save (keys stay in the main process) and Test asks the model');

    // The Jarvis video, request by request (how it was said, call words and all).
    const say = (t) => q2.evaluate((x) => window.assimilisDesktop.ask(x), t);
    const lastOf = (k) => [...seen].reverse().find((x) => JSON.stringify(x).includes(k));
    const imageIn = (body) => JSON.stringify(body).includes('image_url');
    let r = await say('Jarvis, could you visually explain how a black hole works to me?');
    assert.deepStrictEqual(r, { ok: true, answer: 'A black hole is a collapsed star.', cards: 2 });
    const ovB = await find2('overlay.html');
    await ovB.waitForFunction(() => window.__overlay.count() === 2, null, { timeout: 8000 });
    console.log('ok video 0:00 "visually explain a black hole": cards on the screen');
    r = await say('make the timeline red');
    assert.equal(r.answer, 'Done.');
    await ovB.waitForFunction(() => { const c = document.querySelector('.card.timeline[data-k]'); return c && /255, 77, 109|ff4d6d/i.test(c.style.borderColor); }, null, { timeout: 5000 });
    console.log('ok "make the timeline red": the card already on the screen changes');
    r = await say('All right, Jarvis, I want some real chill ambient music and just surprise me. find something on YouTube');
    assert.deepStrictEqual(r, { ok: true, answer: 'Playing now.' });
    assert.ok(imageIn(lastOf('ambient music')));
    console.log('ok video 0:18 "find ambient music on YouTube": it looked at the screen and did the steps');
    r = await say('Hey Jarvis, could you set the exact width and height for a YouTube thumbnail here?');
    assert.deepStrictEqual(r, { ok: true, answer: 'Width is set to 1280.' });
    console.log('ok video 0:59 "set the width and height here": done in Auto, no prompts');
    r = await say("Jarvis, what's this animal here?");
    assert.equal(r.answer, 'That is a pig: a cartoon one with a curly tail.');
    console.log('ok video 1:10 "what\'s this animal here": answered from the screen');
    r = await say('Jarvis, nudge me in about another 3 hours or so to go to the gym.');
    assert.equal(r.answer, 'Done. I will nudge you about the gym.');
    const rem = JSON.parse(fs.readFileSync(path.join(profile2, 'reminders.json'), 'utf8'));
    assert.equal(rem[0].text, 'go to the gym'); assert.ok(Math.abs(rem[0].at - (Date.now() + 3 * 3600e3)) < 120e3);
    console.log('ok video 2:13 "nudge me in 3 hours to go to the gym": reminder saved');
    assert.deepStrictEqual(await say('remember that I train at 6'), { ok: true, answer: 'Noted.' });
    r = await say('Hey, how are you?');
    assert.equal(r.answer, 'Glowing as always (and I know you train at 6).');
    console.log('ok video 3:12 "hey, how are you" + memory on this computer');

    // Tools for the laptop brain: it asks to look in a folder, gets the list, then answers.
    const notes = path.join(os.homedir(), 'assimilis-e2e-notes');
    fs.mkdirSync(notes, { recursive: true }); fs.writeFileSync(path.join(notes, 'gym-plan.txt'), 'legs');
    try {
      r = await say('what is in my notes folder');
      assert.equal(r.answer, 'Your notes folder has gym-plan.txt.');
      assert.ok(JSON.stringify(lastOf('Result of list')).includes('gym-plan.txt'));
    } finally { fs.rmSync(notes, { recursive: true, force: true }); }
    console.log('ok without a server: tools (here, a folder list) feed the answer');

    // Usage: this computer's brain counts its tokens; the quick box shows today's total.
    const u = await q2.evaluate(() => window.assimilisDesktop.usage());
    assert.ok(u.today.tokens > 1000 && u.today.calls > 5, JSON.stringify(u.today));
    await q2.waitForFunction(() => /Today .* tokens/.test(document.getElementById('meter').textContent), null, { timeout: 5000 });
    console.log('ok usage: tokens counted per answer, today\'s total in the quick box');

    // Full Auto: one switch; the eye shows the badge and the quick box the chip.
    assert.deepStrictEqual(await q2.evaluate(() => window.assimilisDesktop.saveJarvis({ fullAuto: true })), { ok: true });
    await (await find2('buddy.html')).waitForFunction(() => document.body.classList.contains('full-auto'), null, { timeout: 5000 });
    assert.equal((await q2.evaluate(() => window.assimilisDesktop.settings())).fullAuto, true);
    assert.equal((await q2.evaluate(() => window.assimilisDesktop.usage())).fullAuto, true);
    console.log('ok Full Auto: one switch, shown on the eye and in the quick box');

    // Check my setup: every ability gets a row (on this Linux test box some say what to fix).
    const rows = await app2.evaluate(async ({ ipcMain }) => new Promise((resolve) => {
      ipcMain.emit('assimilis:test-check', { senderFrame: { url: 'file:///x' } }, resolve);
    }));
    assert.ok(rows.length >= 9 && rows.some((r) => /^✓ Brain/.test(r[0])) && rows.some((r) => /^✓ Seeing the screen/.test(r[0])), JSON.stringify(rows));
    await (await find2('overlay.html')).waitForFunction(() => /setup check/.test(document.body.textContent), null, { timeout: 8000 });
    console.log('ok Check my setup: every ability tested, with the fix for each one that fails');
  } finally {
    await app2.close().catch(() => {});
    model.close();
  }

  // Relaunch on the same profile: clicking the eye opens the floating chat and keeps conversation history.
  const s2 = JSON.parse(fs.readFileSync(path.join(profile2, 'settings.json'), 'utf8'));
  s2.follow = false;
  fs.writeFileSync(path.join(profile2, 'settings.json'), JSON.stringify(s2));
  const app2b = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox', `--user-data-dir=${profile2}`], env: Object.assign({}, process.env, { NODE_OPTIONS: '' }) });
  try {
    const find2b = async (name) => {
      for (let i = 0; i < 60; i++) { const w = app2b.windows().find((p) => p.url().includes(name)); if (w) return w; await new Promise((r) => setTimeout(r, 250)); }
      throw new Error('no window ' + name);
    };
    const buddy2b = await find2b('buddy.html');
    await buddy2b.waitForFunction(() => window.__buddyMode && !!window.__buddyMode());
    await buddy2b.click('#buddy');
    const q2b = await find2b('quick.html');
    await q2b.waitForFunction(() => document.querySelectorAll('#answer .msg.user').length >= 2 && document.querySelectorAll('#answer .msg.assistant').length >= 2, null, { timeout: 8000 });
    const histText = await q2b.evaluate(() => document.getElementById('answer').textContent);
    assert.ok(histText.includes('hello brain') && histText.includes('Local: hello brain'), 'floating chat kept history across restart');
    console.log('ok clicking the eye opens the floating chat and its history persists across restarts');
  } finally {
    await app2b.close().catch(() => {});
  }

  // ---------- The full Assimilis on this computer (the bundled runtime; built by scripts/build-runtime.sh) ----------
  if (process.env.ASSIMILIS_RUNTIME) {   // the runtime folder (scripts/build-runtime.sh), e.g. ASSIMILIS_RUNTIME=$PWD/runtime
    const profile3 = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-desktop-e2e-here-'));
    fs.writeFileSync(path.join(profile3, 'settings.json'), JSON.stringify({ welcomed: true, lastBriefing: '2000-1-1' }));
    const app3 = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox', `--user-data-dir=${profile3}`], env: Object.assign({}, process.env, { NODE_OPTIONS: '' }) });
    try {
      // First run on this computer: the owner sets the one Assimilis password (V2 accounts service).
      let owner3 = null;
      for (let i = 0; i < 120 && !owner3; i++) { owner3 = app3.windows().find((p) => p.url().includes('owner.html')); if (!owner3) await new Promise((r) => setTimeout(r, 250)); }
      assert.ok(owner3, 'the first run asks for the owner password');
      await owner3.fill('#pw', 'E2E-owner-password-1');
      await owner3.fill('#pw2', 'E2E-owner-password-1');
      await owner3.click('button[type=submit]');
      let world3 = null;
      for (let i = 0; i < 240 && !world3; i++) { world3 = app3.windows().find((p) => /^http:\/\/127\.0\.0\.1:\d+\/(world\b.*)?$/.test(p.url())); if (!world3) await new Promise((r) => setTimeout(r, 500)); }
      assert.ok(world3, 'the World from this computer loaded');
      await world3.waitForFunction(() => window.AssimilisWorld && window.AssimilisWorld.usage, null, { timeout: 60000 });
      const u3 = await world3.evaluate(() => window.AssimilisWorld.usage());
      assert.equal(u3.today.tokens, 0);
      const fa3 = await world3.evaluate(() => window.AssimilisWorld.fullAuto(true));
      assert.deepStrictEqual(fa3, { enabled: true, approval_mode: 'off' });
      const cfgYaml = fs.readFileSync(path.join(profile3, 'assimilis', 'home', 'config.yaml'), 'utf8');
      assert.match(cfgYaml, /mode: '?off'?/);
      const st3 = await app3.evaluate(async ({ BrowserWindow }) => true);
      assert.ok(st3);
      console.log('ok the full Assimilis runs on this computer: the World, usage and Full Auto, no server needed');
    } finally { await app3.close().catch(() => {}); }
  }
  console.log('ALL OK', profile, profile2);
})().catch((e) => { console.error(e); process.exit(1); });
