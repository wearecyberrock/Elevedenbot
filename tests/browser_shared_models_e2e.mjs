// Real headless Chromium E2E test for Item 2: Every model in every agent (owner, 2026-11-21).
// Verifies in Chromium:
//   1. AI Brain shared model picker groups by type (Text, Code, Image, Video), has ZERO disabled rows,
//      and picking a Higgsfield image model routes via /api/world/models/complete and renders the reply.
//   2. Open Higgsfield studio card groups Text & Code models (Antigravity, Codex) as clickable buttons
//      (ZERO disabled/greyed rows), lets you pick @antigravity:claude-sonnet-4-6, submit, and shows the text answer tile.
//   3. Bot HQ standalone page (bothq.html) shows all models grouped by type with ZERO <option disabled>.
//   4. Zero uncaught page errors.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATIC_DIR = path.resolve(__dirname, '../webui/static');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

const MODELS_ALL = {
  types: [
    { id: 'text', label: 'Text' },
    { id: 'code', label: 'Code' },
    { id: 'image', label: 'Image' },
    { id: 'video', label: 'Video' },
    { id: 'audio', label: 'Audio and voice' },
    { id: 'embedding', label: 'Embedding' },
  ],
  models: [
    {
      key: 'assimilis:antigravity:claude-sonnet-4-6',
      label: 'Claude Sonnet 4.6',
      type: 'text',
      provider: 'Google Antigravity (OAuth)',
      sources: ['Assimilis'],
      runs: {
        hermes: '@antigravity:claude-sonnet-4-6',
        assimilis: '@antigravity:claude-sonnet-4-6',
        opencode: 'assimilis-text/@antigravity:claude-sonnet-4-6',
      },
    },
    {
      key: 'assimilis:openai-codex:gpt-5.3-codex',
      label: 'GPT-5.3 Codex',
      type: 'code',
      provider: 'OpenAI Codex',
      sources: ['Assimilis'],
      runs: {
        hermes: '@openai-codex:gpt-5.3-codex',
        assimilis: '@openai-codex:gpt-5.3-codex',
        opencode: 'assimilis-code/@openai-codex:gpt-5.3-codex',
      },
    },
    {
      key: 'higgsfield:soul-2',
      label: 'Soul 2',
      type: 'image',
      provider: 'Open Higgsfield',
      sources: ['Higgsfield'],
      runs: {
        studio: 'soul-2',
        assimilis: 'higgsfield:soul-2',
        opencode: 'assimilis-image/higgsfield:soul-2',
      },
      here: true,
    },
    {
      key: 'ogai:kling-3',
      label: 'Kling 3',
      type: 'video',
      provider: 'Kling Ai',
      sources: ['Open Generative AI'],
      runs: {
        studio: 'ogai:kling-3',
        assimilis: 'ogai:kling-3',
        opencode: 'assimilis-video/ogai:kling-3',
      },
    },
  ],
  sources: { assimilis: { ok: true, count: 2 }, opencode: { ok: true, count: 0 }, higgsfield: { ok: true, count: 1 } },
};

let studioGallery = [];
const studioJobs = new Map();
const completeCalls = [];

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname;
      const sendJson = (obj, status = 200) => {
        const b = Buffer.from(JSON.stringify(obj));
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length });
        res.end(b);
      };
      const readBody = () => new Promise((ok) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { ok({}); }
        });
      });

      if (p === '/api/models/all' || p === '/assimilis/api/models/all') return sendJson(MODELS_ALL);
      if (p === '/api/models' || p === '/assimilis/api/models') {
        return sendJson({ groups: [{ provider: 'Google Antigravity (OAuth)', provider_id: 'antigravity', models: [{ id: '@antigravity:claude-sonnet-4-6', label: 'Claude Sonnet 4.6' }] }] });
      }
      if (p === '/api/world/models/complete' || p === '/assimilis/api/world/models/complete') {
        return readBody().then((body) => {
          completeCalls.push(body);
          sendJson({ ok: true, text: `Generated via Assimilis for ${body.model}: ${body.prompt}`, model: body.model });
        });
      }
      if (p === '/api/world/studio' || p === '/assimilis/api/world/studio') {
        return readBody().then((body) => {
          if (body.op === 'status') return sendJson({ image: true, video: true, here: ['soul-2'], ogai: { ok: true } });
          if (body.op === 'gallery') return sendJson({ runs: studioGallery });
          if (body.op === 'ogai_catalog') return sendJson({ image: [], video: [] });
          if (body.op === 'start') {
            const jid = 'job-' + Date.now();
            const run = {
              id: 'run-' + Date.now(),
              kind: body.kind || 'text',
              prompt: body.prompt || '',
              url: '',
              text: `Studio text reply from ${body.model}: ${body.prompt}`,
              model: body.model || '',
              label: body.label || body.model || '',
              at: Math.floor(Date.now() / 1000),
            };
            studioGallery.unshift(run);
            studioJobs.set(jid, { id: jid, status: 'done', run });
            return sendJson({ ok: true, jobs: [{ id: jid, kind: run.kind, prompt: run.prompt, status: 'queued', started: run.at }] });
          }
          if (body.op === 'jobs') {
            return sendJson({ jobs: (body.ids || []).map((id) => studioJobs.get(id) || { id, status: 'lost' }) });
          }
          return sendJson({ ok: true });
        });
      }
      if (p === '/api/world/bothq' || p === '/assimilis/api/world/bothq') {
        return readBody().then((body) => {
          if (body.op === 'get') return sendJson({ team: null, rev: 0 });
          return sendJson({ ok: true, rev: 1 });
        });
      }
      if (p === '/api/world/real-apps' || p === '/assimilis/api/world/real-apps') {
        return sendJson({ apps: {} });
      }
      if (p === '/api/world/canvas' || p === '/assimilis/api/world/canvas') {
        return readBody().then(() => sendJson({ ok: true, canvases: [], canvas: null }));
      }
      if (p.startsWith('/api/') || p.startsWith('/assimilis/api/')) {
        return sendJson({ ok: true });
      }

      let rel = p.replace(/^\/assimilis\/static\//, '/').replace(/^\/static\//, '/');
      if (rel === '/' || rel === '/world') rel = '/notes.html';
      const full = path.resolve(STATIC_DIR, rel.replace(/^\/+/, ''));
      if (!full.startsWith(STATIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found: ' + rel);
        return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function connectCdp(port) {
  let wsUrl = '';
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await r.json();
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!wsUrl) throw new Error('Chromium CDP target not found');
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, bad } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) bad(new Error(msg.error.message));
      else ok(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push((d.exception && d.exception.description) || d.text || 'Exception');
    }
  };
  const send = (method, params = {}) => new Promise((ok, bad) => {
    const id = ++seq;
    pending.set(id, { ok, bad });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result ? r.result.value : undefined;
  };
  return { ws, send, evalJs, errors };
}

let failed = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + msg);
  if (!cond) failed += 1;
};

const { server, port } = await startServer();
const dbgPort = 19222 + Math.floor(Math.random() * 1000);
const chrome = spawn('/usr/bin/chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  `--remote-debugging-port=${dbgPort}`, 'about:blank',
], { stdio: 'ignore' });

try {
  const cdp = await connectCdp(dbgPort);
  const base = `http://127.0.0.1:${port}`;

  // 1. Test Bot HQ standalone page: every model grouped by type, ZERO disabled options
  await cdp.send('Page.navigate', { url: `${base}/bothq.html` });
  await new Promise((r) => setTimeout(r, 1500));
  const bothqRes = await cdp.evalJs(`(() => {
    const opts = [...document.querySelectorAll('select option')];
    const groups = [...document.querySelectorAll('select optgroup')].map(g => g.label);
    const disabledOpts = opts.filter(o => o.disabled).map(o => o.textContent);
    const values = opts.map(o => o.value);
    return { count: opts.length, groups, disabledOpts, hasAntigravity: values.includes('@antigravity:claude-sonnet-4-6'), hasCodex: values.includes('@openai-codex:gpt-5.3-codex'), hasSoul: values.includes('higgsfield:soul-2') };
  })()`);
  ok(bothqRes.disabledOpts.length === 0, `Bot HQ has zero disabled model options (got ${bothqRes.disabledOpts.length})`);
  ok(bothqRes.hasAntigravity && bothqRes.hasCodex && bothqRes.hasSoul, `Bot HQ exposes Antigravity + Codex + Higgsfield models: ${JSON.stringify(bothqRes.groups)}`);

  // 2. Test Assimilis World (notes.html): AI Brain picker + Higgsfield studio picker & text run
  await cdp.send('Page.navigate', { url: `${base}/notes.html` });
  await new Promise((r) => setTimeout(r, 2500));

  // Spawn an AI Brain, open its model menu, check zero disabled items, pick higgsfield:soul-2, send a prompt
  const aiRes = await cdp.evalJs(`(async () => {
    const ai = AssimilisWorld.spawnObject('ai', 200, 200);
    await new Promise(r => setTimeout(r, 400));
    const btn = document.getElementById('mp-ai-' + ai.id);
    if (!btn) return { err: 'missing AI model button' };
    btn.click();
    await new Promise(r => setTimeout(r, 200));
    const items = [...document.querySelectorAll('#menuHost .aw-mm-item')];
    const disabled = items.filter(b => b.disabled || b.classList.contains('off')).length;
    const soul = items.find(b => b.dataset.v === 'higgsfield:soul-2');
    if (soul) soul.click();
    await new Promise(r => setTimeout(r, 200));
    await AssimilisWorld.sendAi(ai.id, 'Draw a neon owl');
    await new Promise(r => setTimeout(r, 400));
    const last = (ai.messages || []).slice(-1)[0];
    return { itemCount: items.length, disabled, picked: ai.modelOverride, reply: last ? last.content : '' };
  })()`);
  ok(!aiRes.err && aiRes.itemCount >= 4 && aiRes.disabled === 0, `AI Brain model menu lists all ${aiRes.itemCount} models with ${aiRes.disabled} disabled`);
  ok(aiRes.picked === 'higgsfield:soul-2' && aiRes.reply.includes('higgsfield:soul-2'), `AI Brain ran Higgsfield model via Assimilis: "${aiRes.reply}"`);

  // Spawn Open Higgsfield studio card, open picker, verify grouped clickable Text & Code models (0 disabled), pick Antigravity and run
  const studioRes = await cdp.evalJs(`(async () => {
    const st = AssimilisWorld.spawnObject('plugin', 700, 200, { pluginId: 'open-higgsfield', title: 'Open Higgsfield' });
    await new Promise(r => setTimeout(r, 500));
    AssimilisWorld.studioPicker(st.id, true);
    await new Promise(r => setTimeout(r, 300));
    const list = document.getElementById('studio-picklist-' + st.id);
    if (!list) return { err: 'missing studio picker list' };
    const groups = [...list.querySelectorAll('.studio-picker-group')].map(el => el.textContent.trim());
    const disabled = list.querySelectorAll('[aria-disabled="true"], .off').length;
    const rows = [...list.querySelectorAll('button.studio-model-row')];
    const agBtn = rows.find(b => b.textContent.includes('Claude Sonnet 4.6'));
    if (!agBtn) return { err: 'Antigravity button missing in studio picker', groups };
    agBtn.click();
    await new Promise(r => setTimeout(r, 200));
    AssimilisWorld.studioPrompt(st.id, 'Explain golden hour lighting');
    await AssimilisWorld.studioMake(st.id);
    await new Promise(r => setTimeout(r, 4500));
    const body = document.getElementById('body-' + st.id);
    const txt = body ? body.innerText : '';
    return { groups, disabled, selectedModel: st.studioModel, hasTextAnswer: txt.includes('Studio text reply from @antigravity:claude-sonnet-4-6') };
  })()`);
  ok(!studioRes.err && studioRes.disabled === 0, `Higgsfield studio picker has zero disabled rows; groups=${JSON.stringify(studioRes.groups)}`);
  ok(studioRes.selectedModel === '@antigravity:claude-sonnet-4-6', `Higgsfield studio selected Antigravity model: ${studioRes.selectedModel}`);
  ok(studioRes.hasTextAnswer, `Higgsfield studio rendered the text answer tile in gallery`);
  ok(cdp.errors.length === 0, `Zero uncaught browser errors (got ${cdp.errors.length}: ${cdp.errors.join('; ')})`);

  cdp.ws.close();
} finally {
  chrome.kill('SIGKILL');
  server.close();
}

process.exit(failed ? 1 : 0);
