// DAOP2 step 5: an agent wired to a communication inbox, and Auto mode, in a real browser.
// The Wha Gwan hub (/assimilis-api/v1/wahgwan/...) is faked here, so the test sees exactly what would be sent; no model
// is called. Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_comms_auto_e2e.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const SHOT = process.env.SHOT || '';
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };

const hub = { sent: [], handoffs: [], assignee: '' };
const chat = () => ({ conversation_id: 'c1', bot_id: 'b1', address: '+18765550100', profile: { name: 'Ana' },
  messages: [{ origin: 'customer', text: 'Do you have size 9?' }],
  handoff: { ai_paused: hub.handoffs.some((h) => h.action === 'open'), assignee_id: hub.assignee || null, version: hub.handoffs.length + 1 } });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/assimilis-api/v1/wahgwan/**', async (route) => {
    const u = new URL(route.request().url()), path = u.pathname.split('/wahgwan/')[1];
    const body = route.request().postDataJSON ? (() => { try { return route.request().postDataJSON(); } catch (_) { return null; } })() : null;
    const json = (d, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
    if (path === 'accounts') return json({ accounts: [{ id: 'acc1', name: 'Shop' }] });
    if (path === 'channels') return json({ channels: [{ id: 'whatsapp', name: 'WhatsApp', status: 'live' }] });
    if (path === 'desk') return json({ desk: { handoffs: [] } });
    if (path.startsWith('chats')) return json({ chats: [{ conversation_id: 'c1', name: 'Ana', address: '+18765550100', last_text: 'Do you have size 9?', stage: 'new', bot_id: 'b1' }] });
    if (path.startsWith('chat')) return json({ chat: chat() });
    if (path === 'handoffs') { hub.handoffs.push(body); return json({ ok: true }); }
    if (path === 'handoff-replies') { hub.sent.push(body); return json({ ok: true }); }
    return json({ error: 'not_found' }, 404);
  });
  await page.goto(BASE + '/world', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const api = (body) => page.evaluate(async (b) => (await fetch('/api/world/autosend', { method: 'POST', headers: { 'Content-Type': 'application/json',
    'X-Hermes-CSRF-Token': (window.__HERMES_CONFIG__ || {}).csrfToken || '' }, body: JSON.stringify(b) })).json(), body);
  await api({ op: 'stop_all', on: false });

  const ids = await page.evaluate(() => {
    const W = window.AssimilisWorld;
    const brain = W.spawnObject('ai', 600, 100), inbox = W.spawnObject('comms', -400, 100, { title: 'Wha Gwan' });
    return { brain: brain.id, inbox: inbox.id, wired: W.connect(inbox.id, brain.id), text: W.describeWiring(brain.id) };
  });
  await page.waitForTimeout(1200);
  check(ids.wired !== false, 'an inbox wires into an AI Brain');
  check(ids.text.includes('"op":"send"') && ids.text.includes('Auto mode'), 'the brain is told how to use the inbox, and that Auto mode decides if it may send');

  let n = 0;
  const turn = async (mut) => {
    mut = Object.assign({}, mut, { n: ++n });                    // the World runs one exact action text once per agent
    await page.evaluate(([b, m]) => window.AssimilisWorld._agentTurnForTest(b, '<CANVAS_MUTATE>' + JSON.stringify(m) + '</CANVAS_MUTATE>'), [ids.brain, mut]);
    await page.waitForTimeout(2500);
    const msgs = await page.evaluate((b) => (window.AssimilisWorld.getState().objects.find((o) => o.id === b).messages || [])
      .filter((m) => m.role === 'user').map((m) => String(m.content)), ids.brain);
    return msgs[msgs.length - 1] || '';
  };
  const send = { action: 'interact_object', id: ids.inbox, op: 'send', conversation_id: 'c1', text: 'Yes, we have size 9 in stock.' };

  const listed = await turn({ action: 'interact_object', id: ids.inbox, op: 'list' });
  check(listed.includes('conversation_id c1') && listed.includes('Auto off'), 'list gives the agent each chat with its id and Auto state');

  let res = await turn(send);
  const draft = await page.evaluate((id) => window.AssimilisWorld.getState().objects.find((o) => o.id === id).commDraft, ids.inbox);
  check(hub.sent.length === 0 && draft === send.text, 'Auto off (the default): nothing is sent; the reply waits as a draft');
  check(res.includes('It was NOT sent'), 'the agent is told it was a draft, not sent');

  await page.evaluate((id) => window.AssimilisWorld.commAutoSet(id, 'chat', true), ids.inbox);
  await page.waitForTimeout(400);
  res = await turn(send);
  check(hub.handoffs.some((h) => h.action === 'open') && hub.sent.length === 1 && hub.sent[0].text === send.text, 'Auto on for the chat: the agent takes the chat over, then sends');
  const log = await page.evaluate((id) => window.AssimilisWorld.getState().objects.find((o) => o.id === id).commAutoLog || [], ids.inbox);
  check(log.length === 1 && log[0].to === 'Ana' && log[0].text === send.text, 'every Auto send is logged on the inbox');
  check(res.includes('Sent in Auto mode'), 'the agent is told it was sent');
  check(hub.handoffs.some((h) => h.action === 'resolve') && res.includes('handed back to the hub AI'), 'after the send the chat is handed back, so the hub AI keeps answering when no one is here');
  const st = await api({ op: 'status', id: ids.inbox });
  check(st.log.length === 1 && st.log[0].state === 'sent' && st.log[0].to === 'Ana' && st.today === 1, 'the server logs the Auto send and counts it for today');
  const left = await page.evaluate((id) => window.AssimilisWorld.getState().objects.find((o) => o.id === id).commDraft || '', ids.inbox);
  check(left === '', 'the sent text is not left in the reply box to be sent twice');
  if (SHOT) {
    await page.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ids.inbox);
    await page.waitForTimeout(600);
    await page.screenshot({ path: SHOT });
    await page.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ids.inbox);
  }

  hub.assignee = 'maria';
  await turn(send);
  check(hub.sent.length === 1, 'a chat a teammate has is never taken from them, even in Auto mode');

  hub.assignee = '';
  await api({ op: 'stop_all', on: true });
  res = await turn(send);
  check(hub.sent.length === 1 && res.includes('Stop all Auto'), 'Stop all Auto: nothing is sent anywhere');
  await api({ op: 'stop_all', on: false });
  await api({ op: 'set_limits', id: ids.inbox, limits: { daily_max: 1 } });
  res = await turn(send);
  check(hub.sent.length === 1 && res.includes("Today's Auto limit"), 'the daily limit holds');
  await api({ op: 'set_limits', id: ids.inbox, limits: { daily_max: 50, blocked: ['+18765550100'] } });
  res = await turn(send);
  check(hub.sent.length === 1 && res.includes('do-not-contact'), 'a contact on the do-not-contact list is never messaged');
  await api({ op: 'set_limits', id: ids.inbox, limits: {} });
  await page.evaluate((id) => window.AssimilisWorld.commAutoSet(id, 'chat', false), ids.inbox);
  await turn(send);
  check(hub.sent.length === 1, 'Auto off again: back to drafts');
  check(errors.length === 0, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
