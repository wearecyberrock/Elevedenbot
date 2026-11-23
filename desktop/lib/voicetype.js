// Voice typing (DAOP 6.3, 2026-11-16): hold the talk keys, speak, and the words are typed where your cursor is, in
// any app. No Electron here, so node --test covers it.
//
// The paste-at-the-cursor approach is adapted from OpenWhispr (https://github.com/OpenWhispr/openwhispr,
// src/helpers/clipboard.js at commit e6834b20d429): put the text on the clipboard, send the system's paste keys to
// the app in front, then put the person's own clipboard back, but only if it still holds our text. The key commands
// and the delays below are OpenWhispr's.
// Copyright (c) 2024 OpenWhispr Team. MIT License; the full text is in lib/OPENWHISPR-LICENSE.

// The trailing space after each dictation is OpenWhispr's own rule, run as it is (lib/openwhispr/smartSpacing.js,
// MIT, copied unchanged from src/helpers/smartSpacing.js at commit 1611a290440c): a space so the next dictation
// doesn't run into this one, except after Chinese or Japanese text and where the text already ends in a space.
const { applySmartSpacing } = require('./openwhispr/smartSpacing');

const PASTE_DELAY_MS = { darwin: 120, win32: 40, linux: 50 };       // before the paste keys (PASTE_DELAYS)
const RESTORE_DELAY_MS = { darwin: 450, win32: 500, linux: 800 };   // before the old clipboard comes back (RESTORE_DELAYS)
const PASTE_TIMEOUT_MS = 3000;

// The command that presses "paste" in the app in front.
function pasteCommand(platform, env) {
  if (platform === 'darwin') return { file: 'osascript', args: ['-e', 'tell application "System Events" to key code 9 using command down'] };
  if (platform === 'win32') {
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command',
      "[void][System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms');[System.Windows.Forms.SendKeys]::SendWait('^v')"] };
  }
  const wayland = String((env && (env.XDG_SESSION_TYPE || '')) || '').toLowerCase() === 'wayland' || !!(env && env.WAYLAND_DISPLAY);
  return wayland ? { file: 'wtype', args: ['-M', 'ctrl', '-k', 'v', '-m', 'ctrl'] }
    : { file: 'xdotool', args: ['key', '--clearmodifiers', 'ctrl+v'] };
}

function manualHint(platform) {
  return platform === 'darwin' ? 'Cmd+V' : 'Ctrl+V';
}

// What the speech model heard, ready to type: no edges, single spaces inside each line.
function tidy(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').trim().slice(0, 8000);
}

// Types text where the cursor is. deps: { clipboard: {readText, writeText}, run(file, args, timeoutMs), wait(ms),
// platform, env, raw }. Resolves { ok, typed } or { ok: false, error, copied }; when the paste keys fail, the text
// stays on the clipboard so the person can paste it themselves. What is pasted ends with OpenWhispr's smart space
// unless deps.raw is true (as OpenWhispr's own paste does with its raw flag).
async function typeAtCursor(text, deps) {
  const said = tidy(text);
  if (!said) return { ok: false, error: 'Nothing to type.' };
  const words = deps.raw === true ? said : applySmartSpacing(said);
  const { clipboard, run, wait } = deps;
  const platform = deps.platform || process.platform;
  let before = null;
  try { before = clipboard.readText(); } catch (_) { before = null; }
  clipboard.writeText(words);
  await wait(PASTE_DELAY_MS[platform] || 50);
  const cmd = pasteCommand(platform, deps.env || process.env);
  try {
    await run(cmd.file, cmd.args, PASTE_TIMEOUT_MS);
  } catch (e) {
    return { ok: false, copied: true, error: 'Could not type it here (' + String((e && e.message) || e).slice(0, 120) + '). It is on the clipboard: paste with ' + manualHint(platform) + '.' };
  }
  if (before != null && before !== words) {
    await wait(RESTORE_DELAY_MS[platform] || 800);
    let now = null;
    try { now = clipboard.readText(); } catch (_) {}
    if (now === words) clipboard.writeText(before);               // the person copied something new meanwhile: keep theirs
  }
  return { ok: true, typed: said };
}

module.exports = { PASTE_DELAY_MS, RESTORE_DELAY_MS, pasteCommand, manualHint, tidy, typeAtCursor };
