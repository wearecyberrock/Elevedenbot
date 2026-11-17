// The desktop's own brain (no server): requests are built safely and the Claude path goes through the official SDK.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const b = require('../lib/brain');

const IMG = 'data:image/jpeg;base64,/9j/AAAA';

test('provider settings are cleaned: https, or http only on this computer', () => {
  assert.equal(b.cleanBase('https://api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(b.cleanBase('http://localhost:11434/v1'), 'http://localhost:11434/v1');
  assert.equal(b.cleanBase('http://evil.example/v1'), '');
  assert.equal(b.cleanBase('https://user:pw@x.example'), '');
  assert.deepEqual(b.cleanLocal({ provider: 'nope' }), { provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5' });
  assert.equal(b.cleanLocal({ provider: 'ollama', model: 'bad model; rm' }).model, 'qwen2.5vl:7b');
  assert.equal(b.needsKey({ provider: 'ollama' }), false);
  assert.equal(b.needsKey({ provider: 'openai' }), true);
});

test('OpenAI-style requests carry the system prompt, memory and the screenshot', () => {
  const r = b.openaiRequest({ provider: 'openai' }, 'k1', [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }], 'what is this', IMG, 0);
  assert.equal(r.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(r.init.headers.authorization, 'Bearer k1');
  const body = JSON.parse(r.init.body);
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.messages.length, 4);
  assert.deepEqual(body.messages[3].content[1], { type: 'image_url', image_url: { url: IMG } });
  assert.equal(b.openaiText({ choices: [{ message: { content: 'ok' } }] }), 'ok');
  assert.throws(() => b.openaiText({ error: { message: 'bad key' } }), /bad key/);
});

test('Claude requests: image first, adaptive thinking (default), refusal fallbacks on', () => {
  const p = b.anthropicParams({ provider: 'anthropic' }, [], 'explain', IMG, 0);
  assert.equal(p.model, 'claude-opus-5-5');
  assert.deepEqual(p.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AAAA' } });
  assert.equal(p.thinking, undefined);
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']); assert.equal(p.fallbacks, 'default');
  assert.equal(b.anthropicText({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Hi.' }] }), 'Hi.');
  assert.match(b.anthropicText({ stop_reason: 'refusal', content: [] }), /can't help/);
});

test('the Claude path works through the official SDK', async () => {
  let seen = null;
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen = { url: req.url, key: req.headers.authorization || req.headers['x-api-key'], beta: req.headers['anthropic-beta'], body: JSON.parse(body) };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Online.' }], usage: { input_tokens: 1, output_tokens: 1 } }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const Anthropic = require('@anthropic-ai/sdk');
    const client = new (Anthropic.default || Anthropic)({ apiKey: 'test-key', baseURL: 'http://127.0.0.1:' + srv.address().port, maxRetries: 0 });
    const msg = await client.beta.messages.create(b.anthropicParams({ provider: 'anthropic' }, [], 'hello', null, 0));
    assert.equal(b.anthropicText(msg), 'Online.');
    assert.match(seen.url, /^\/v1\/messages/);
    assert.match(seen.key, /test-key$/);
    assert.match(seen.beta, /server-side-fallback-2026-07-01/);
    assert.equal(seen.body.fallbacks, 'default'); assert.equal(seen.body.betas, undefined);
  } finally { srv.close(); }
});

test('voice and hearing from keys: ElevenLabs first, then OpenAI; none without a key', () => {
  assert.equal(b.voiceFor({ provider: 'anthropic' }, {}, 'jarvis-uk', 'hi'), null);
  const el = b.voiceFor({ provider: 'anthropic' }, { elevenlabs: 'e' }, 'jarvis-uk', 'hi');
  assert.match(el.url, /elevenlabs\.io\/v1\/text-to-speech\/JBFqnCBsd6RMkjVDRZzb$/);
  const oa = b.voiceFor({ provider: 'openai' }, { main: 'k' }, 'jarvis-uk', 'hi');
  assert.equal(JSON.parse(oa.init.body).voice, 'fable');
  assert.deepEqual(b.earsFor({ provider: 'groq' }, { main: 'g' }), { base: 'https://api.groq.com/openai/v1', key: 'g', model: 'whisper-large-v3-turbo' });
  assert.equal(b.earsFor({ provider: 'anthropic' }, { main: 'a' }), null);
  assert.equal(b.personaOf('jarvis-uk').neural, 'en-GB-RyanNeural');
  assert.equal(b.personaOf('unknown').neural, 'en-GB-RyanNeural');
});

test('Gemini, Grok and Kimi are offered through their OpenAI-compatible endpoints, with a key', () => {
  for (const [id, host] of [['gemini', 'generativelanguage.googleapis.com'], ['xai', 'api.x.ai'], ['moonshot', 'api.moonshot.ai']]) {
    const p = b.PROVIDERS[id];
    assert.strictEqual(p.kind, 'openai');
    assert.strictEqual(new URL(p.base).protocol, 'https:');
    assert.strictEqual(new URL(p.base).hostname, host);
    assert.ok(p.model && p.key, id);
    assert.deepStrictEqual(b.cleanLocal({ provider: id }), { provider: id, baseUrl: p.base, model: p.model });
    assert.strictEqual(b.needsKey({ provider: id }), true);
  }
});
