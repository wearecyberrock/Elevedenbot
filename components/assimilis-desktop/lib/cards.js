// Visual explanations on the desktop (plan step 4; built from the owner's screenshots, our own design and code).
// The agent may add ONE <desktop_cards>{...}</desktop_cards> block to an answer; this turns it into safe cards for
// the overlay: a timeline, a real photo, a short note or analogy, a list, or a pointer at a spot on the screen.
// Everything is checked here: types, lengths, https-only images, coordinates on the screen.
const { cleanRepeat } = require('./helper');

const HINT = [
  '<desktop_hint>You are answering through Assimilis Desktop, on the person\'s screen.',
  'Keep the spoken answer short: one to three sentences, plain words.',
  'When a picture helps, add ONE block <desktop_cards>{"caption":"…","cards":[…]}</desktop_cards> with at most 4 cards:',
  '{"type":"timeline","title":"…","steps":[{"label":"…","note":"…"}]} (2-6 steps),',
  '{"type":"photo","title":"…","image":"https://… (a real image you are sure exists, e.g. upload.wikimedia.org)","caption":"…","source":"…"},',
  '{"type":"note","title":"analogy|tip|fact","text":"…","icon":"one emoji"},',
  '{"type":"list","title":"…","items":["…"]},',
  '{"type":"sources","title":"sources","items":[{"title":"…","url":"https://…"}]} (where facts came from, 1-6),',
  'To remember something about the person for later (a preference, a fact they told you): {"type":"remember","text":"…"} (short, third person).',
  'To set a reminder ON THIS COMPUTER (it pops up here on time): {"type":"remind","text":"…","in":"in 20 minutes" or "at 5pm" or an ISO time,"repeat":"daily|weekdays|weekly|monthly|yearly|every 2 hours|every 30 minutes|every 3 days"} (repeat optional; an interval is every 5 minutes at the most often).',
  '{"type":"buttons","title":"…","text":"a question, optional","items":[{"label":"Yes","ask":"what to say for them"},{"label":"Open it","open":"https://…"},{"label":"Copy","copy":"text"}]} (1-4 buttons: yes/no questions, next steps, follow-ups),',
  '{"type":"table","title":"…","columns":["…"],"rows":[["…"]]} (at most 5 columns, 8 rows),',
  '{"type":"bars","title":"…","unit":"…","items":[{"label":"…","value":12}]} (2-8 bars, numbers),',
  '{"type":"line","title":"…","unit":"…","labels":["Mon","Tue","…"],"series":[{"name":"…","values":[3,5,4]}]} (a trend: 2-24 points, 1-3 lines),',
  '{"type":"flow","title":"…","nodes":[{"id":"a","label":"…","shape":"box|round|diamond"}],"edges":[{"from":"a","to":"b","label":"…"}]} (2-10 nodes),',
  '{"type":"quiz","title":"…","questions":[{"q":"…","options":["…"],"answer":0,"why":"…"}]} (1-5 questions, 2-4 options),',
  '{"type":"maths","title":"…","steps":[{"expr":"2x + 3 = 11","note":"…"}]} (2-10 steps, plain text maths),',
  '{"type":"reminders","title":"…","items":[{"text":"…","due":"today 5pm","done":false}]} (what they asked you to remind them),',
  '{"type":"point","x":0.5,"y":0.3,"label":"…"} (x and y are fractions of the screen; only when you know where something is).',
  'To draw on the screen like a teacher (only when you know where things are), add marks in the order you talk about them:',
  '{"type":"mark","kind":"circle|box|underline|arrow|number|tick|cross|spotlight|label","x":0-1,"y":0-1,"w":0-1,"h":0-1,"x2":0-1,"y2":0-1,"n":1,"text":"…"}',
  '(x,y,w,h = the area as fractions of the screen; arrow goes from x,y to x2,y2; number shows n; label writes text). At most 8 marks.',
  'To change something already on the screen (its id is in the ON SCREEN list): {"type":"edit","target":"k2","color":"red|green|magenta|gold|white|#hex","text":"new words","remove":true} (any of them).',
  'The caption is one sentence shown at the bottom. Never mention the block.</desktop_hint>'
].join(' ');

const MARKS = ['circle', 'box', 'underline', 'arrow', 'number', 'tick', 'cross', 'spotlight', 'label'];
const LIMITS = { cards: 4, title: 40, text: 400, caption: 220, steps: 6, items: 8, label: 40, note: 80 };
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

function safeImage(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : '';
  } catch (_) { return ''; }
}

function cleanCard(c) {
  if (!c || typeof c !== 'object') return null;
  const title = clip(c.title, LIMITS.title);
  if (c.type === 'timeline') {
    const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, LIMITS.steps)
      .map((s) => ({ label: clip(s && s.label, LIMITS.label), note: clip(s && s.note, LIMITS.note) })).filter((s) => s.label);
    return steps.length >= 2 ? { type: 'timeline', title: title || 'timeline', steps } : null;
  }
  if (c.type === 'photo') {
    const image = safeImage(c.image);
    return image ? { type: 'photo', title: title || 'photo', image, caption: clip(c.caption, LIMITS.note), source: clip(c.source, LIMITS.label) } : null;
  }
  if (c.type === 'note') {
    const text = clip(c.text, LIMITS.text);
    return text ? { type: 'note', title: title || 'note', text, icon: clip(c.icon, 4) } : null;
  }
  if (c.type === 'list') {
    const items = (Array.isArray(c.items) ? c.items : []).slice(0, LIMITS.items).map((i) => clip(i, LIMITS.note)).filter(Boolean);
    return items.length ? { type: 'list', title: title || 'list', items } : null;
  }
  if (c.type === 'edit') {
    const target = /^k\d{1,4}$/.test(String(c.target || '')) ? String(c.target) : '';
    const named = { red: '#ff4d6d', green: '#52b58f', magenta: '#e61478', pink: '#ff6fb3', gold: '#d4b483', yellow: '#ffd166', blue: '#5ab0ff', white: '#ffffff', orange: '#ff9f43' };
    const col = String(c.color || '').toLowerCase().trim();
    const color = named[col] || (/^#[0-9a-f]{6}$/i.test(col) ? col : '');
    const e = { type: 'edit', target, color, text: clip(c.text, 80), remove: c.remove === true };
    return target && (e.color || e.text || e.remove) ? e : null;
  }
  if (c.type === 'buttons') {
    const items = (Array.isArray(c.items) ? c.items : []).slice(0, 4).map((b) => {
      const label = clip(b && b.label, 30);
      if (!label) return null;
      if (b.open && safeImage(b.open)) return { label, open: safeImage(b.open) };
      if (typeof b.copy === 'string' && b.copy.trim()) return { label, copy: clip(b.copy, 2000) };
      const ask = clip(b.ask || label, 300);
      return ask ? { label, ask } : null;
    }).filter(Boolean);
    return items.length ? { type: 'buttons', title: title || 'next', text: clip(c.text, 200), items } : null;
  }
  if (c.type === 'remember') {
    const text = clip(c.text, 200);
    return text ? { type: 'remember', text } : null;
  }
  if (c.type === 'remind') {
    const text = clip(c.text, 160);
    const when = clip(c.in || c.at, 40);
    return text && when ? { type: 'remind', text, when, repeat: cleanRepeat(c.repeat) } : null;
  }
  if (c.type === 'sources') {
    const items = (Array.isArray(c.items) ? c.items : []).slice(0, 6).map((i) => ({ title: clip(i && i.title, LIMITS.note), url: safeImage(i && i.url) })).filter((i) => i.title && i.url);
    return items.length ? { type: 'sources', title: title || 'sources', items } : null;
  }
  if (c.type === 'table') {
    const columns = (Array.isArray(c.columns) ? c.columns : []).slice(0, 5).map((x) => clip(x, LIMITS.label));
    const rows = (Array.isArray(c.rows) ? c.rows : []).slice(0, 8).map((r) => (Array.isArray(r) ? r : []).slice(0, columns.length || 5).map((x) => clip(x, LIMITS.note)));
    return columns.length && rows.length ? { type: 'table', title: title || 'table', columns, rows } : null;
  }
  if (c.type === 'bars') {
    const items = (Array.isArray(c.items) ? c.items : []).slice(0, 8)
      .map((i) => ({ label: clip(i && i.label, LIMITS.label), value: Number(i && i.value) }))
      .filter((i) => i.label && Number.isFinite(i.value) && i.value >= 0);
    return items.length >= 2 ? { type: 'bars', title: title || 'chart', unit: clip(c.unit, 12), items } : null;
  }
  if (c.type === 'line') {
    const labels = (Array.isArray(c.labels) ? c.labels : []).slice(0, 24).map((l) => clip(l, 12));
    const series = (Array.isArray(c.series) ? c.series : []).slice(0, 3).map((sr) => ({
      name: clip(sr && sr.name, 24),
      values: (Array.isArray(sr && sr.values) ? sr.values : []).slice(0, 24).map(Number)
    })).filter((sr) => sr.values.length >= 2 && sr.values.every(Number.isFinite));
    return series.length ? { type: 'line', title: title || 'trend', unit: clip(c.unit, 12), labels, series } : null;
  }
  if (c.type === 'flow') {
    const nodes = (Array.isArray(c.nodes) ? c.nodes : []).slice(0, 10).map((n) => ({ id: clip(n && n.id, 20), label: clip(n && n.label, 28), shape: ['box', 'round', 'diamond'].includes(n && n.shape) ? n.shape : 'box' })).filter((n) => n.id && n.label);
    const ids = new Set(nodes.map((n) => n.id));
    const edges = (Array.isArray(c.edges) ? c.edges : []).slice(0, 16).map((e) => ({ from: clip(e && e.from, 20), to: clip(e && e.to, 20), label: clip(e && e.label, 16) })).filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
    return nodes.length >= 2 ? { type: 'flow', title: title || 'flow', nodes, edges } : null;
  }
  if (c.type === 'quiz') {
    const questions = (Array.isArray(c.questions) ? c.questions : []).slice(0, 5).map((q) => {
      const options = (Array.isArray(q && q.options) ? q.options : []).slice(0, 4).map((o) => clip(o, LIMITS.note)).filter(Boolean);
      const answer = Number(q && q.answer);
      return { q: clip(q && q.q, 160), options, answer, why: clip(q && q.why, 160) };
    }).filter((q) => q.q && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
    return questions.length ? { type: 'quiz', title: title || 'quiz', questions } : null;
  }
  if (c.type === 'maths') {
    const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, 10).map((x) => ({ expr: clip(x && x.expr, 80), note: clip(x && x.note, LIMITS.note) })).filter((x) => x.expr);
    return steps.length >= 2 ? { type: 'maths', title: title || 'maths', steps } : null;
  }
  if (c.type === 'reminders') {
    const items = (Array.isArray(c.items) ? c.items : []).slice(0, 8).map((i) => ({ text: clip(i && i.text, LIMITS.note), due: clip(i && i.due, 30), done: !!(i && i.done) })).filter((i) => i.text);
    return items.length ? { type: 'reminders', title: title || 'reminders', items } : null;
  }
  if (c.type === 'mark') {
    const f = (v) => { const n = Number(v); return n >= 0 && n <= 1 ? n : null; };
    const x = f(c.x), y = f(c.y);
    if (!MARKS.includes(c.kind) || x == null || y == null) return null;
    const m = { type: 'mark', kind: c.kind, x, y, w: f(c.w) || 0.06, h: f(c.h) || 0.04, text: clip(c.text, 40), n: Math.max(1, Math.min(99, Math.round(Number(c.n) || 1))) };
    if (c.kind === 'arrow') { m.x2 = f(c.x2); m.y2 = f(c.y2); if (m.x2 == null || m.y2 == null) return null; }
    return m;
  }
  if (c.type === 'point') {
    const x = Number(c.x), y = Number(c.y);
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
    return { type: 'point', x, y, label: clip(c.label, LIMITS.label) };
  }
  return null;
}

// Splits an answer into the words to show and say, and the cards.
function extractCards(answer) {
  const raw = String(answer || '');
  const m = raw.match(/<desktop_cards>([\s\S]*?)<\/desktop_cards>/i);
  const text = raw.replace(/<desktop_cards>[\s\S]*?<\/desktop_cards>/gi, '').replace(/<desktop_cards>[\s\S]*$/i, '')
    .replace(/<desktop_hint>[\s\S]*?<\/desktop_hint>/gi, '').trim();
  let cards = [], caption = '';
  if (m) {
    try {
      const data = JSON.parse(m[1].trim().replace(/^```(?:json)?|```$/g, ''));
      const all = (Array.isArray(data.cards) ? data.cards : []).map(cleanCard).filter(Boolean);
      cards = all.filter((x) => x.type !== 'mark' && x.type !== 'edit').slice(0, LIMITS.cards).concat(all.filter((x) => x.type === 'mark').slice(0, 8), all.filter((x) => x.type === 'edit').slice(0, 8));
      caption = clip(data.caption, LIMITS.caption);
    } catch (_) { /* a broken block: just the words */ }
  }
  return { text, cards, caption: caption || firstSentence(text) };
}

function firstSentence(text) {
  const t = String(text || '').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^.{1,220}?[.!?](\s|$)/);
  return clip(m ? m[0] : t, LIMITS.caption);
}

// What is read aloud: the words without markdown, links or code.
function speakable(text) {
  return String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '').replace(/[#*_`>|~]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200);
}

module.exports = { HINT, LIMITS, extractCards, cleanCard, safeImage, speakable, firstSentence };
