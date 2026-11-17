// The agent link on the desktop (plan step 2): what a command from another device means, whether it needs your OK,
// and whether it is safe to try at all. No Electron here, so node --test covers it.
const KINDS = ['chat', 'ask', 'open_url', 'open_path', 'notify', 'shell', 'status'];
// Running a program asks, even in Auto. Opening a file or app counts: opening an .app, a .command or an .exe starts
// it (security pass, 2026-11-16). FULL AUTO runs them without asking (Darnell's final answers, 2026-11-17: no prompt
// may break Full Auto).
const RISKY = new Set(['shell', 'open_path']);

function deviceIdFor(hostname, rand) {
  const slug = String(hostname || 'pc').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'pc';
  return ('pc-' + slug + '-' + String(rand || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6)).slice(0, 48);
}

function platformName(p) {
  return p === 'win32' ? 'windows' : p === 'darwin' ? 'mac' : 'linux';
}

// Ask mode (the default): everything waits for OK. Auto: links, messages and status run at once; files, apps and
// commands still ask. Full (FULL AUTO, this computer's switch or the World's): nothing asks.
function needsApproval(kind, mode) {
  if (mode === 'full') return false;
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

// The tray's kill switch for phones (DAOP 6.4): stop the agent on every paired phone with this computer's device
// token. On the phone link a device token can do nothing else, and only the phone turns access back on. The call
// goes to the public bearer route (nginx's /assimilis-link/), or straight to /api on this machine for development.
function phoneStopRequest(origin, token) {
  if (!origin || !/^adlk_[A-Za-z0-9_-]{16,}$/.test(String(token || ''))) return null;
  let local = false;
  try { local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname); } catch (_) { return null; }
  return {
    url: origin + (local ? '' : '/assimilis-link') + '/api/phone-link',
    init: { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({ op: 'kill', phone: 'all' }), cache: 'no-store' }
  };
}

function phoneStopMessage(status, json) {
  if (status === 200) {
    const n = ((json && json.killed) || []).length;
    return 'Stopped the agent on ' + (n === 1 ? 'your phone' : n + ' phones') + '. Only the phone can turn it back on.';
  }
  if (status === 404) return 'No phone is paired, so there was nothing to stop.';
  if (status === 401 || status === 403) return 'Could not stop the phones: this computer is not linked (Tray > Link this PC now).';
  return 'Could not reach the server to stop the phones' + (status ? ' (HTTP ' + status + ')' : '') + '. Stop them in the World or on the phone.';
}

module.exports = { KINDS, RISKY, deviceIdFor, platformName, needsApproval, check, describe, phoneStopRequest, phoneStopMessage };
