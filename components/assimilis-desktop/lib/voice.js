// Assimilis's voice on the desktop: natural speech from the server (the owner's engine, or a free neural voice),
// spoken in short pieces so it starts quickly, with an instant short reply while it thinks. Falls back to the
// computer's own voice, then to text. Nothing here needs Electron, so node --test covers it.
const FILLERS = ['On it.', 'One moment.', 'Let me look.', 'Sure, one sec.', 'Looking now.'];

// Splits text into pieces of whole sentences, each at most `max` characters (the first piece short, so the voice
// starts fast).
function chunks(text, max = 280) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]+["')\]]*|[^.!?…]+$/g) || [clean];
  const out = [];
  let cur = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    const limit = out.length === 0 ? Math.min(max, 140) : max;
    if (s.length > limit) {                                    // a very long sentence: split at commas or spaces
      if (cur) { out.push(cur); cur = ''; }
      let rest = s;
      while (rest.length > limit) {
        let cut = rest.lastIndexOf(', ', limit); if (cut < limit * 0.4) cut = rest.lastIndexOf(' ', limit); if (cut <= 0) cut = limit;
        out.push(rest.slice(0, cut + 1).trim()); rest = rest.slice(cut + 1).trim();
      }
      cur = rest;
    } else if ((cur + ' ' + s).trim().length > limit) { out.push(cur); cur = s; }
    else cur = (cur + ' ' + s).trim();
  }
  if (cur) out.push(cur);
  return out.slice(0, 12);
}

function filler(n) { return FILLERS[Math.abs(Number(n) || 0) % FILLERS.length]; }

// The server allows one voice request every 2 seconds per client: how long to wait before the next one.
function waitBefore(lastAt, now, gap = 2100) { return Math.max(0, lastAt + gap - now); }

module.exports = { FILLERS, chunks, filler, waitBefore };
