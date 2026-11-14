// Assimilis Desktop: the parts with no Electron in them (settings, which pages may load, how the character moves).
// Kept apart so `node --test` covers them without a display.
const fs = require('fs');
const path = require('path');

const SIZES = { small: 72, medium: 112, large: 156 };
const DEFAULTS = Object.freeze({
  origin: '',            // the Assimilis server, e.g. https://assimilis.example.com (asked for on first start)
  size: 'medium',        // the character: small | medium | large
  follow: true,          // drift near the cursor (click-through); off = stays where it is dragged
  visible: true,
  position: null         // where it was left when follow is off
});
const SHORTCUTS = Object.freeze({
  ask: 'CommandOrControl+Alt+Space',   // the quick box by the cursor
  talk: 'CommandOrControl+Alt+V',      // the quick box, already listening
  buddy: 'CommandOrControl+Alt+A',     // show or hide the character
  world: 'CommandOrControl+Alt+W'      // the Assimilis World window
});

// Only https (or http on this machine, for development). No path, query or credentials: just the origin.
function normaliseOrigin(input) {
  let raw = String(input || '').trim();
  if (!raw) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
  let u;
  try { u = new URL(raw); } catch (_) { return ''; }
  if (u.username || u.password) return '';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return '';
  return u.origin;
}

function worldUrl(origin) {
  const o = normaliseOrigin(origin);
  return o ? o + '/assimilis/' : '';
}

// The World window may only show pages from the owner's Assimilis server; everything else opens in the browser.
function isSameOrigin(url, origin) {
  const o = normaliseOrigin(origin);
  if (!o) return false;
  try { return new URL(String(url)).origin === o; } catch (_) { return false; }
}

function isExternalLink(url) {
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(String(url)).protocol); } catch (_) { return false; }
}

function sizeOf(name) { return SIZES[name] || SIZES.medium; }

// One step of the character drifting towards a spot just below-right of the cursor (or the other side near an
// edge), never under the pointer, always inside the screen's work area. Returns the new top-left corner.
function followStep(pos, cursor, box, area, ease = 0.18) {
  const gap = 22;
  let tx = cursor.x + gap;
  let ty = cursor.y + gap;
  if (tx + box > area.x + area.width) tx = cursor.x - gap - box;
  if (ty + box > area.y + area.height) ty = cursor.y - gap - box;
  const t = clampToArea({ x: tx, y: ty }, box, area);
  if (Math.abs(t.x - pos.x) <= 3 && Math.abs(t.y - pos.y) <= 3) return { x: Math.round(t.x), y: Math.round(t.y), settled: true };
  // Ease, but always move at least a pixel so rounding never leaves it stuck just short of the spot.
  const step = (from, to) => { const d = (to - from) * ease; return Math.round(from + (Math.abs(d) < 1 ? Math.sign(to - from) : d)); };
  return { x: step(pos.x, t.x), y: step(pos.y, t.y), settled: false };
}

function clampToArea(p, box, area) {
  return {
    x: Math.min(Math.max(p.x, area.x), area.x + area.width - box),
    y: Math.min(Math.max(p.y, area.y), area.y + area.height - box)
  };
}

// Where the quick box opens: by the cursor, inside the screen.
function quickBoxPosition(cursor, width, height, area) {
  return {
    x: Math.min(Math.max(cursor.x - Math.round(width / 2), area.x), area.x + area.width - width),
    y: Math.min(Math.max(cursor.y + 28, area.y), area.y + area.height - height)
  };
}

function cleanSettings(obj) {
  const out = Object.assign({}, DEFAULTS);
  if (!obj || typeof obj !== 'object') return out;
  out.origin = normaliseOrigin(obj.origin);
  if (SIZES[obj.size]) out.size = obj.size;
  if (typeof obj.follow === 'boolean') out.follow = obj.follow;
  if (typeof obj.visible === 'boolean') out.visible = obj.visible;
  if (obj.position && Number.isFinite(obj.position.x) && Number.isFinite(obj.position.y)) out.position = { x: Math.round(obj.position.x), y: Math.round(obj.position.y) };
  return out;
}

function loadSettings(file) {
  try { return cleanSettings(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (_) { return cleanSettings(null); }
}

function saveSettings(file, settings) {
  const clean = cleanSettings(settings);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(clean, null, 2));
  fs.renameSync(file + '.tmp', file);
  return clean;
}

// Text that goes from the quick box into the World: trimmed and bounded.
function cleanQuestion(text) {
  return String(text == null ? '' : text).replace(/\u0000/g, '').trim().slice(0, 20000);
}

module.exports = {
  SIZES, DEFAULTS, SHORTCUTS,
  normaliseOrigin, worldUrl, isSameOrigin, isExternalLink, sizeOf,
  followStep, clampToArea, quickBoxPosition, cleanSettings, loadSettings, saveSettings, cleanQuestion
};
