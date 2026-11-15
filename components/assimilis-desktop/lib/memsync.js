// Which memories to copy between the World on this computer and the VPS World: anything one has that the other does
// not (matched by its words, ignoring case and spacing), at most `max` each way per run.
const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
function plan(here, there, max = 50) {
  const hereSet = new Set((here || []).map((e) => norm(e && e.text))), thereSet = new Set((there || []).map((e) => norm(e && e.text)));
  const pick = (from, notIn) => {
    const out = [], seen = new Set();
    for (const e of from || []) {
      const k = norm(e && e.text);
      if (!k || notIn.has(k) || seen.has(k) || out.length >= max) continue;
      seen.add(k); out.push(e);
    }
    return out;
  };
  return { toHere: pick(there, hereSet), toThere: pick(here, thereSet) };
}
module.exports = { plan, norm };
