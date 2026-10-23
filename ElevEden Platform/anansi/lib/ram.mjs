// RAM: working memory that switches pages instantly. When the context fills up, the older messages are frozen into a page
// file word for word (nothing is lost), split into steps by code, and each step gets a one-line digest. The new page keeps
// the goal, the step digests, loose ends and the latest messages verbatim, and can open any old step again (ram read).
// No model call is made, so the switch takes milliseconds instead of a summarising pause. Pages are unlimited.
// Identity RAM: the agent's role switches the same way, by code, and only when the topic changes.
import fs from 'node:fs';
import path from 'node:path';
import { ws, readJson, writeJson } from './util.mjs';
import { tokens, recall } from './anansi.mjs';

const dir = (cfg, session, user) => (user ? ws(cfg, 'anansi', 'users', user, 'ram', session) : ws(cfg, 'anansi', 'ram', session));
const text = (m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((c) => c.text || '').join(' ') : '') + (m.tool_calls ? ' ' + m.tool_calls.map((c) => c.function?.name || '').join(' ') : '');
const FILES = /(?:[\w.-]+[\\/])+[\w.-]+\.\w{1,5}|\b[\w-]+\.(?:js|mjs|ts|py|md|json|ya?ml|html|css|mp4|png|pdf|docx|xlsx|csv)\b/g;
const LOOSE = /\b(TODO|FIXME|next step|not done|still need|remaining|failed|error:|blocked)\b/i;

// @skill ram.steps: Split frozen messages into steps (a new step at each user message) and give each a one-line digest by code: what was asked, which tools ran, ok or error, files touched.
export function steps(msgs) {
  const out = [];
  for (const m of msgs) { if (m.role === 'user' || !out.length) out.push([]); out[out.length - 1].push(m); }
  return out.map((s, i) => {
    const ask = text(s.find((m) => m.role === 'user') || s[0]).replace(/\s+/g, ' ').slice(0, 90);
    const tools = [...new Set(s.flatMap((m) => m.tool_calls?.map((c) => c.function?.name) || []))].filter(Boolean);
    const err = s.some((m) => m.role === 'tool' && /error|traceback|failed/i.test(text(m)));
    const files = [...new Set(s.flatMap((m) => text(m).match(FILES) || []))].slice(0, 4);
    return { id: `s${i + 1}`, digest: `${ask}${tools.length ? ` -> ${tools.join(', ')}` : ''} [${err ? 'error' : 'ok'}]${files.length ? ` files: ${files.join(', ')}` : ''}`, n: s.length };
  });
}

// @skill ram.rollover: The instant page switch. Freezes everything but the latest messages into page N (verbatim), never splits a tool call from its result, and returns the new message list: system prompt, the RAM header (goal, step digests, loose ends, how to read a page) and the recent messages. | uses: ram.steps
export function rollover(cfg, session, messages, { keep = 6, user } = {}) {
  const t0 = Date.now(), d = dir(cfg, session, user), meta = readJson(path.join(d, 'meta.json'), { pages: [], goal: null });
  const sys = messages.filter((m) => m.role === 'system'), rest = messages.filter((m) => m.role !== 'system');
  let cut = Math.max(0, rest.length - keep); while (cut > 0 && rest[cut].role !== 'user') cut--; // the kept part starts at a user message
  if (cut === 0) return { messages, rolled: false, ms: Date.now() - t0 };
  const frozen = rest.slice(0, cut), tail = rest.slice(cut), n = meta.pages.length + 1;
  meta.goal ||= text(frozen.find((m) => m.role === 'user') || frozen[0]).replace(/\s+/g, ' ').slice(0, 200);
  const st = steps(frozen), loose = frozen.flatMap((m) => text(m).split('\n')).filter((l) => LOOSE.test(l)).map((l) => l.trim().slice(0, 120)).slice(-5);
  fs.mkdirSync(d, { recursive: true });
  writeJson(path.join(d, `p${n}.json`), { page: n, messages: frozen, steps: st });
  meta.pages.push({ page: n, messages: frozen.length, tokens: tokens(frozen.map(text).join('\n')), steps: st.map((s) => `${s.id}: ${s.digest}`), loose });
  writeJson(path.join(d, 'meta.json'), meta);
  const lines = meta.pages.length > 6 // a tree: old pages shrink to one line each, the last pages keep their steps
    ? [...meta.pages.slice(0, -3).map((p) => `- p${p.page} (${p.steps.length} steps): ${p.steps[0]?.split(': ').slice(1).join(': ').slice(0, 70)} ... ${p.steps.at(-1)?.split(': ').slice(1).join(': ').slice(0, 50)}`), ...meta.pages.slice(-3).flatMap((p) => [`- p${p.page}:`, ...p.steps.map((s) => `  - ${s}`)])]
    : meta.pages.flatMap((p) => [`- p${p.page}:`, ...p.steps.map((s) => `  - ${s}`)]);
  const header = `[ANANSI RAM, page ${n + 1}] Goal: ${meta.goal}\nEarlier pages are kept word for word. Open one step with: consumer.mjs ram read ${session} p<N>#s<M>${user ? ` --user ${user}` : ''}\n${lines.join('\n')}${loose.length ? `\nLoose ends:\n${loose.map((l) => `- ${l}`).join('\n')}` : ''}`;
  const first = tail[0], out = [...sys, typeof first.content === 'string' ? { ...first, content: `${header}\n\n---\n${first.content}` } : { role: 'user', content: header }, ...(typeof first.content === 'string' ? tail.slice(1) : tail)];
  writeIndex(d, session, meta);
  return { messages: out, rolled: true, page: n, ms: Date.now() - t0, tokensBefore: tokens(messages.map(text).join('\n')), tokensAfter: tokens(out.map(text).join('\n')) };
}

// @skill ram.read: Open a frozen page or one of its steps word for word (p2 or p2#s3).
export function read(cfg, session, ref, { user } = {}) {
  const [p, s] = ref.replace(/^p/, '').split('#'), pg = readJson(path.join(dir(cfg, session, user), `p${p}.json`));
  if (!pg) throw new Error(`No page ${ref} in RAM ${session}.`);
  if (!s) return pg.messages;
  const idx = Number(s.replace(/^s/, '')) - 1; let k = -1;
  return pg.messages.reduce((acc, m) => { if (m.role === 'user' || k < 0) k++; if (k === idx) acc.push(m); return acc; }, []);
}

function writeIndex(d, session, meta) {
  fs.writeFileSync(path.join(d, 'ram.md'), `# ram: ${session}\n\nGoal: ${meta.goal}\n\n${meta.pages.map((p) => `## p${p.page} (${p.messages} messages, ~${p.tokens} tokens)\n${p.steps.map((s) => `- ${s}`).join('\n')}${p.loose.length ? `\n\nLoose ends: ${p.loose.join(' | ')}` : ''}`).join('\n\n')}\n`);
}

// @skill ram.identity: Identity RAM: the role for this input (from its topic group), switched by code. Same topic as before = nothing sent; new topic = only the new identity block (role, rules, tools). Edit anansi/identities/<group>.md to change one. | uses: anansi.recall
export function identity(ctx, input, prev) {
  const r = recall(ctx, input), g = r.group;
  if (g === prev) return { group: g, changed: false, block: '' };
  const f = path.join(ctx.root || ctx.dir, 'identities', `${g}.md`), lo = r.loadout;
  if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `Role: ${lo.role || `assistant for ${g}`}\nTools: ${lo.toolsets.join(', ')}\nRules: ask the owner before anything outward (sending, posting, paying, deleting).\n`); }
  return { group: g, changed: true, block: `[Identity switch -> ${g}]\n${fs.readFileSync(f, 'utf8').trim()}` };
}
