// The agent link on the desktop (plan step 2): what a command from another device means, whether it needs your OK,
// and whether it is safe to try at all. No Electron here, so node --test covers it.
const KINDS = ['chat', 'ask', 'open_url', 'open_path', 'notify', 'shell', 'status'];
const RISKY = new Set(['shell']);            // running a program always asks, even in Auto

function deviceIdFor(hostname, rand) {
  const slug = String(hostname || 'pc').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'pc';
  return ('pc-' + slug + '-' + String(rand || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)).slice(0, 48);
}

function platformName(p) {
  return p === 'win32' ? 'windows' : p === 'darwin' ? 'mac' : 'linux';
}

// Ask mode (the default): everything waits for OK. Auto: safe kinds run at once, risky ones still ask.
function needsApproval(kind, mode) {
  if (mode !== 'auto') return true;
  return RISKY.has(kind);
}

function check(msg) {
  if (!msg || !KINDS.includes(msg.kind)) return { ok: false, error: 'unknown command' };
  const p = msg.payload || {};
  if (msg.kind === 'open_url') {
    let u;
    try { u = new URL(String(p.url || p.text || '')); } catch (_) { return { ok: false, error: 'not a link' }; }
    if (!['https:', 'http:', 'mailto:'].includes(u.protocol)) return { ok: false, error: 'only web and mail links can be opened' };
    return { ok: true, value: u.toString() };
  }
  if (msg.kind === 'open_path') {
    const v = String(p.path || p.text || '').trim();
    return v ? { ok: true, value: v } : { ok: false, error: 'no file or app given' };
  }
  if (msg.kind === 'shell') {
    const v = String(p.command || p.text || '').trim();
    return v && v.length <= 4000 ? { ok: true, value: v } : { ok: false, error: 'no command given' };
  }
  if (msg.kind === 'notify' || msg.kind === 'ask' || msg.kind === 'chat') {
    const v = String(p.text || '').trim();
    return v ? { ok: true, value: v.slice(0, 4000) } : { ok: false, error: 'nothing to say' };
  }
  return { ok: true, value: '' };
}

function describe(msg, value) {
  const who = msg.from === 'world' ? 'Your Assimilis World' : msg.from === 'server' ? 'Your Assimilis server' : 'Your device "' + msg.from + '"';
  const what = {
    chat: 'send a message:\n' + value,
    open_url: 'open this link:\n' + value,
    open_path: 'open this file or app:\n' + value,
    shell: 'RUN THIS COMMAND on this computer:\n' + value,
    notify: 'show this message:\n' + value,
    ask: 'ask Assimilis here:\n' + value,
    status: 'see this computer\'s status (name, system, Assimilis version)'
  }[msg.kind] || msg.kind;
  return who + ' wants to ' + what;
}

module.exports = { KINDS, RISKY, deviceIdFor, platformName, needsApproval, check, describe };
