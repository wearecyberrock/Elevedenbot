// Assimilis Desktop: the parts with no Electron in them (settings, which pages may load, how the character moves).
// Kept apart so `node --test` covers them without a display.
const fs = require('fs');
const path = require('path');

const SIZES = { cursor: 44, small: 72, medium: 112, large: 156 };   // cursor: a tiny Jarvis riding with the pointer
const DEFAULTS = Object.freeze({
  origin: '',            // the Assimilis server, e.g. https://assimilis.example.com (asked for on first start)
  size: 'medium',        // the character: small | medium | large
  look: 'classic',       // the eye: classic | orb | pixel
  follow: true,          // drift near the cursor (click-through); off = stays where it is dragged
  visible: true,
  position: null,        // where it was left when follow is off
  quickAnchor: null,     // where the quick box was dragged to: its left edge and its bottom (it grows upwards)
  shortcuts: null,       // the owner's own shortcuts (Settings); null = the defaults below
  deviceId: '',          // this computer's id on the agent link (made once)
  speakAll: true,        // read every answer aloud (voice questions are always answered aloud)
  voiceV: 2,             // settings from before v2 had typed answers silent; they are moved to spoken once
  fullAuto: false,       // ONE switch: everything runs without asking (mirrored with the World's Full Auto)
  updateMode: 'auto',    // updates: auto (as before) | ask (offer each one: update, skip or later) | manual
  skipVersion: '',       // a version the owner chose to skip; background checks don't offer it again
  handsMode: 'auto',     // doing things: 'auto' (Jarvis: just does it; paying/deleting still ask) or 'ask' (approve each round)
  handsV: 2,             // settings from before v2 asked before each round; the owner moved everything to Auto (2026-11-15)
  allowExplicit: true,   // posting, sending, commenting run without asking when YOUR words asked for them
  visualPanels: true,    // picture cards on the screen with answers
  fishVoice: '',          // a Fish Audio voice id (with a Fish Audio key, that voice speaks)
  voicePersona: 'jarvis-uk', // the voice: jarvis-uk | jarvis-us | neutral | ava | sonia (lib/brain.js)
  brain: '',             // 'here' (the full Assimilis on this computer, bundled), 'server' (your VPS) or 'local' (a model directly); '' = here when bundled
  local: null,           // this computer's own model: { provider, baseUrl, model } (keys are kept encrypted, apart)
  talkHold: true,        // hold the talk chord (default Right Ctrl) to talk, tap for hands-free (global key hook)
  talkChord: 'rctrl',    // 'rctrl' | 'ctrl+win' | 'ctrl+alt' | 'rshift'
  hideFromCapture: false,// off by default so the owner can screenshot Assimilis; hide briefly during our own captures
  wakeWord: false,       // "Hey Assimilis" (offline model, downloaded once when switched on)
  welcomed: false,       // the first-run guide was finished
  muteWhileTalking: false, // mute the speakers while Jarvis listens (unmuted after, only if Assimilis muted them)
  autoHide: false,       // hide Jarvis after a minute of nothing to do; it comes back when needed
  openAtLogin: true,     // start with the computer (installed copies)
  autoListen: false,     // after a spoken answer that ends in a question, listen again
  lastBriefing: '',      // the day the morning briefing was given
  offlineSpeech: false,  // offline speech-to-text as the backup when the server cannot transcribe (same model)
  allowApps: []          // apps where rounds run without asking ("Always allow in …"); risky steps still ask
});
// Owner, 2026-11-14: Ctrl+Alt+Space clashed; Ctrl+Shift+Space asks. All of them can be changed in Settings.
const SHORTCUTS = Object.freeze({
  ask: 'CommandOrControl+Shift+Space',      // the quick box
  talk: 'CommandOrControl+Shift+Alt+Space', // the quick box, already listening
  buddy: 'CommandOrControl+Shift+Alt+A',    // show or hide the character
  world: 'CommandOrControl+Shift+Alt+W',    // the Assimilis World window
  stop: 'CommandOrControl+Shift+Alt+X',     // stop what Assimilis is doing on this computer, at once
  area: 'CommandOrControl+Shift+Alt+E',     // drag a box around something on the screen and ask about it
  list: 'CommandOrControl+Shift+Alt+L',     // your reminders
  panel: 'CommandOrControl+Shift+Alt+S',    // Settings (brain, voice, memory, shortcuts)
  help: 'CommandOrControl+Shift+Alt+K'      // this list of shortcuts (K for keys), on the screen
});
// What each shortcut does, in plain words (tray, Settings, the welcome guide, the cheat sheet).
const SHORTCUT_LABELS = Object.freeze({
  ask: 'Ask (type)', talk: 'Talk (the box opens listening)', area: 'Ask about part of the screen', stop: 'Stop what Assimilis is doing',
  buddy: 'Show or hide Assimilis', list: 'Show my reminders', panel: 'Settings', world: 'Open the World', help: 'Show these shortcuts'
});

// Command-line flags, for desktops where an app can't take global keys (Linux on Wayland): bind a key in the
// desktop's own settings to the app's command plus the flag, e.g. `~/Applications/Assimilis-<version>.AppImage --talk`.
// A second start passes its flags to the running app.
const CLI_FLAGS = Object.freeze({ '--talk': 'talk', '--summon': 'buddy', '--ask': 'ask', '--list': 'list', '--panel': 'panel', '--world': 'world', '--stop': 'stop' });
function cliAction(argv) {
  for (const a of Array.isArray(argv) ? argv : []) if (Object.prototype.hasOwnProperty.call(CLI_FLAGS, a)) return CLI_FLAGS[a];
  return '';
}

// A global shortcut Electron accepts: one or more modifiers, then exactly one key.
const MODIFIERS = ['CommandOrControl', 'CmdOrCtrl', 'Command', 'Cmd', 'Control', 'Ctrl', 'Alt', 'Option', 'AltGr', 'Shift', 'Super', 'Meta'];
const KEYS = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Return|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|Esc|Plus|[`\-=\[\];',./\\])$/;
function isShortcut(value) {
  const parts = String(value || '').split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return false;
  const key = parts.pop();
  if (!KEYS.test(key.length === 1 ? key.toUpperCase() : key)) return false;
  return parts.every((m) => MODIFIERS.includes(m)) && new Set(parts).size === parts.length;
}
function effectiveShortcuts(settings) {
  const own = (settings && settings.shortcuts) || {};
  const out = {};
  for (const name of Object.keys(SHORTCUTS)) out[name] = isShortcut(own[name]) ? own[name] : SHORTCUTS[name];
  return out;
}
// Where the quick box goes: where it was dragged to (kept on screen), else just under the cursor.
function quickBoxPlace(anchor, cursor, width, height, area) {
  const x = anchor ? anchor.x : cursor.x - Math.round(width / 2);
  const bottom = anchor ? anchor.bottom : cursor.y + 28 + height;
  return {
    x: Math.min(Math.max(x, area.x), area.x + area.width - width),
    y: Math.min(Math.max(bottom - height, area.y), area.y + area.height - height)
  };
}

// Protected apps can never be "always allowed" (the same list the hands use).
function isBlockedAppName(a) { try { return require('./hands').isBlockedApp(a); } catch (_) { return true; } }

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
  const gap = box <= 48 ? 10 : 22;                 // the cursor size rides right beside the pointer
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
  if (['classic', 'orb', 'pixel'].includes(obj.look)) out.look = obj.look;
  if (typeof obj.follow === 'boolean') out.follow = obj.follow;
  if (typeof obj.visible === 'boolean') out.visible = obj.visible;
  if (obj.position && Number.isFinite(obj.position.x) && Number.isFinite(obj.position.y)) out.position = { x: Math.round(obj.position.x), y: Math.round(obj.position.y) };
  if (typeof obj.speakAll === 'boolean' && obj.voiceV === 2) out.speakAll = obj.speakAll;   // older files: spoken from now on
  if ((obj.handsMode === 'auto' || obj.handsMode === 'ask') && obj.handsV === 2) out.handsMode = obj.handsMode;   // older files: Auto from now on
  if (typeof obj.allowExplicit === 'boolean') out.allowExplicit = obj.allowExplicit;
  if (typeof obj.fullAuto === 'boolean') out.fullAuto = obj.fullAuto;
  if (['auto', 'ask', 'manual'].includes(obj.updateMode)) out.updateMode = obj.updateMode;
  if (typeof obj.skipVersion === 'string' && /^\d+(\.\d+){0,3}$/.test(obj.skipVersion)) out.skipVersion = obj.skipVersion;
  if (typeof obj.visualPanels === 'boolean') out.visualPanels = obj.visualPanels;
  if (typeof obj.voicePersona === 'string' && /^[a-z-]{2,20}$/.test(obj.voicePersona)) out.voicePersona = obj.voicePersona;
  if (obj.brain === 'here' || obj.brain === 'local' || obj.brain === 'server') out.brain = obj.brain;
  if (typeof obj.fishVoice === 'string' && /^[a-f0-9]{32}$/.test(obj.fishVoice)) out.fishVoice = obj.fishVoice;
  if (obj.local && typeof obj.local === 'object') { try { out.local = require('./brain').cleanLocal(obj.local); } catch (_) {} }
  if (typeof obj.talkHold === 'boolean') out.talkHold = obj.talkHold;
  if (['rctrl', 'ctrl+win', 'ctrl+alt', 'rshift'].includes(obj.talkChord)) out.talkChord = obj.talkChord;
  if (typeof obj.hideFromCapture === 'boolean') out.hideFromCapture = obj.hideFromCapture;
  if (typeof obj.wakeWord === 'boolean') out.wakeWord = obj.wakeWord;
  if (typeof obj.welcomed === 'boolean') out.welcomed = obj.welcomed;
  if (typeof obj.openAtLogin === 'boolean') out.openAtLogin = obj.openAtLogin;
  if (typeof obj.autoHide === 'boolean') out.autoHide = obj.autoHide;
  if (typeof obj.muteWhileTalking === 'boolean') out.muteWhileTalking = obj.muteWhileTalking;
  if (typeof obj.autoListen === 'boolean') out.autoListen = obj.autoListen;
  if (typeof obj.offlineSpeech === 'boolean') out.offlineSpeech = obj.offlineSpeech;
  if (typeof obj.lastBriefing === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(obj.lastBriefing)) out.lastBriefing = obj.lastBriefing;
  if (Array.isArray(obj.allowApps)) out.allowApps = obj.allowApps.filter((a) => typeof a === 'string' && a && a.length <= 60 && !isBlockedAppName(a)).map((a) => a.toLowerCase()).slice(0, 30);
  if (typeof obj.deviceId === 'string' && /^[a-z0-9][a-z0-9-]{1,47}$/.test(obj.deviceId)) out.deviceId = obj.deviceId;
  if (obj.quickAnchor && Number.isFinite(obj.quickAnchor.x) && Number.isFinite(obj.quickAnchor.bottom)) out.quickAnchor = { x: Math.round(obj.quickAnchor.x), bottom: Math.round(obj.quickAnchor.bottom) };
  if (obj.shortcuts && typeof obj.shortcuts === 'object') {
    const own = {};
    for (const name of Object.keys(SHORTCUTS)) if (isShortcut(obj.shortcuts[name])) own[name] = String(obj.shortcuts[name]);
    if (Object.keys(own).length) out.shortcuts = own;
  }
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

// Provider errors in plain words (owner, 2026-11-14: a raw "Error code: 401 ... expired_secret_key" reached the box).
function friendlyError(raw, what) {
  const text = String(raw || '');
  const job = what || 'that';
  if (/expired/i.test(text) && /key/i.test(text)) return `The AI key used for ${job} has expired. Renew it in World > Settings > Providers.`;
  if (/\b401\b|invalid[_ ]api[_ ]key|incorrect api key|unauthori[sz]ed/i.test(text)) return `The AI key used for ${job} was refused. Check it in World > Settings > Providers.`;
  if (/\b429\b|rate.?limit|quota|insufficient[_ ]quota|billing/i.test(text)) return `The AI provider for ${job} is out of quota or busy. Try again soon, or add a backup model in Settings.`;
  if (/ECONNREFUSED|ENOTFOUND|network|timed? ?out|fetch failed/i.test(text)) return `Could not reach the AI for ${job}. Check the connection (or that your local model is running).`;
  return text.replace(/\s+/g, ' ').slice(0, 220);
}

// Text that goes from the quick box into the World: trimmed and bounded.
function cleanQuestion(text) {
  return String(text == null ? '' : text).replace(/\u0000/g, '').trim().slice(0, 20000);
}

module.exports = {
  SIZES, DEFAULTS, SHORTCUTS, SHORTCUT_LABELS, CLI_FLAGS, cliAction, isShortcut, effectiveShortcuts, quickBoxPlace,
  normaliseOrigin, worldUrl, isSameOrigin, isExternalLink, sizeOf,
  followStep, clampToArea, quickBoxPosition, cleanSettings, friendlyError, loadSettings, saveSettings, cleanQuestion
};
