// Visual explanations on the desktop (plan step 4; built from the owner's screenshots, our own design and code).
// The agent may add ONE <desktop_cards>{...}</desktop_cards> block to an answer; this turns it into safe cards for
// the overlay: a timeline, a real photo, a short note or analogy, a list, or a pointer at a spot on the screen.
// Everything is checked here: types, lengths, https-only images, coordinates on the screen.

const HINT = [
  '<desktop_hint>You are answering through Assimilis Desktop, on the person\'s screen.',
  'Keep the spoken answer short: one to three sentences, plain words.',
  'When a picture helps, add ONE block <desktop_cards>{"caption":"…","cards":[…]}</desktop_cards> with at most 4 cards:',
  '{"type":"timeline","title":"…","steps":[{"label":"…","note":"…"}]} (2-6 steps),',
  '{"type":"photo","title":"…","image":"https://… (a real image you are sure exists, e.g. upload.wikimedia.org)","caption":"…","source":"…"},',
  '{"type":"note","title":"analogy|tip|fact","text":"…","icon":"one emoji"},',
  '{"type":"list","title":"…","items":["…"]},',
  '{"type":"table","title":"…","columns":["…"],"rows":[["…"]]} (at most 5 columns, 8 rows),',
  '{"type":"bars","title":"…","unit":"…","items":[{"label":"…","value":12}]} (2-8 bars, numbers),',
  '{"type":"point","x":0.5,"y":0.3,"label":"…"} (x and y are fractions of the screen; only when you know where something is).',
  'The caption is one sentence shown at the bottom. Never mention the block.</desktop_hint>'
].join(' ');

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
      cards = (Array.isArray(data.cards) ? data.cards : []).map(cleanCard).filter(Boolean).slice(0, LIMITS.cards);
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
