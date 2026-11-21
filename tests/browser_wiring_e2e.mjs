// DAOP2 step 4: real wiring, in a real browser (no model is called).
// Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_wiring_e2e.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/world', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const r = await page.evaluate(() => {
    const W = window.AssimilisWorld;
    const brain = W.spawnObject('ai', 100, 100), note = W.spawnObject('note', -400, 100);
    const table = W.spawnObject('table', 700, 100), frame = W.spawnObject('frame', 100, 700);
    return {
      brain: brain.id, note: note.id, table: table.id,
      intoBrain: W.connect(note.id, brain.id), outOfBrain: W.connect(brain.id, table.id), frame: W.connect(frame.id, brain.id),
      text: W.describeWiring(brain.id)
    };
  });
  check(r.intoBrain !== false && r.outOfBrain !== false, 'a note wired into a brain and a table wired from it connect');
  check(r.frame === false, 'a frame wired to a brain is refused');
  check(r.text.includes(`(${r.note}) — a note`) && r.text.includes('It gives you the text of its open page'), 'the brain is told what the note is and what it gives');
  check(r.text.includes(`(${r.table}) — a table`) && r.text.includes('your replies flow into it'), 'the brain is told its replies flow into the table');
  check(r.text.includes(`"id":"${r.note}"`) && r.text.includes('"action":"interact_object"'), 'the brain gets ready calls with the real ids');

  await page.evaluate(([b, n]) => window.AssimilisWorld._agentTurnForTest(b,
    `<CANVAS_MUTATE>{"action":"interact_object","id":"${n}","prompt":"Agent wrote this line","append":true}</CANVAS_MUTATE>`), [r.brain, r.note]);
  await page.waitForTimeout(3000);
  const msgs = await page.evaluate((b) => (window.AssimilisWorld.getState().objects.find((o) => o.id === b).messages || [])
    .filter((m) => m.role === 'user').map((m) => String(m.content)), r.brain);
  check(msgs.some((m) => m.startsWith('[Tool results]') && m.includes('Agent wrote this line')), 'the result of the tool it ran comes back to the brain');
  // The owner sees what the agent is told (the Wired panel), and a wire it cannot use is marked.
  const panel = await page.evaluate(async ([b, n]) => {
    const W = window.AssimilisWorld;
    const st = W.getState();
    const frame = st.objects.find((o) => o.type === 'frame');
    st.wires.push({ id: 'conn-old', from: frame.id, to: b, fromPort: 'out', toPort: 'in' });   // saved before the rule
    W.toggleWired(b);
    W.connect(n, b);
    W.toggleWired(b); W.toggleWired(b);                       // redraw the panel with the old wire in it
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const el = document.getElementById('ai-wired-' + b);
    return { text: el ? el.textContent : '', marked: !!document.querySelector('[data-wire="conn-old"] .aw-wire.unusable') };
  }, [r.brain, r.note]);
  check(panel.text.includes('Note Document') && panel.text.includes('Gives it the text of its open page'), 'the Wired panel shows the owner what the brain knows about each wire');
  check(panel.text.includes('can do nothing with this'), 'the Wired panel says which wire the agent cannot use, and what to do');
  check(panel.marked, 'that wire is marked on the canvas');
  // Bot HQ uses its wired tools: only on objects wired to it, results for the room.
  const team = await page.evaluate(async () => {
    const W = window.AssimilisWorld;
    const hq = W.addApp('all-agents-in-one'), note = W.spawnObject('note', -900, 900), loose = W.spawnObject('note', 900, 900);
    W.connect(note.id, hq.id);
    const call = (id, text) => `<CANVAS_MUTATE>{"action":"interact_object","id":"${id}","prompt":"${text}","append":true}</CANVAS_MUTATE>`;
    const out = await W._teamToolsForTest(hq.id, 'Plan.' + call(note.id, 'Team wrote this') + call(loose.id, 'Should not run'));
    const looseText = JSON.stringify(W.getState().objects.find((o) => o.id === loose.id).books);
    return { out, looseText };
  });
  check(team.out.startsWith('[Tool results after Manager]') && team.out.includes('Team wrote this'), 'a Bot HQ bot runs a wired tool and its result goes to the room');
  check(team.out.includes('only calls on objects wired to this team run') && !team.looseText.includes('Should not run'), 'a call on an object not wired to the team is skipped');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  check(errors.length === 0, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
