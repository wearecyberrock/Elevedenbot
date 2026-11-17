// Dictation (OpenWhispr · assimilated, 2026-11-17): what voice typing does with the words before they are typed.
// The World polishes them (its dictionary, OpenWhispr's cleanup in the tone for the kind of app, translating, editing
// a selection); this file decides the mode, reads the selected text and works out the kind of app with OpenWhispr's
// own classifier (lib/openwhispr/toneAppCategories.js, unchanged, MIT; lib/OPENWHISPR-LICENSE). No Electron here, so
// node --test covers it. The rest is our own code.

const { classifyToneAppCategory } = require('./openwhispr/toneAppCategories');

const COPY_DELAY_MS = { darwin: 80, win32: 40, linux: 50 };       // before the copy keys
const COPY_SETTLE_MS = { darwin: 180, win32: 150, linux: 200 };   // for the app to put its selection on the clipboard
const COPY_TIMEOUT_MS = 3000;
const MAX_SELECTION = 20000;

// The command that presses "copy" in the app in front.
function copyCommand(platform, env) {
  if (platform === 'darwin') return { file: 'osascript', args: ['-e', 'tell application "System Events" to key code 8 using command down'] };
  if (platform === 'win32') {
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command',
      "[void][System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms');[System.Windows.Forms.SendKeys]::SendWait('^c')"] };
  }
  const wayland = String((env && (env.XDG_SESSION_TYPE || '')) || '').toLowerCase() === 'wayland' || !!(env && env.WAYLAND_DISPLAY);
  return wayland ? { file: 'wtype', args: ['-M', 'ctrl', '-k', 'c', '-m', 'ctrl'] }
    : { file: 'xdotool', args: ['key', '--clearmodifiers', 'ctrl+c'] };
}

// The text selected in the app in front, or '' when nothing is. A marker goes on the clipboard first and the copy
// keys are pressed: if the clipboard still holds the marker, nothing was selected. The person's clipboard is always
// put back. deps: { clipboard: {readText, writeText}, run(file, args, timeoutMs), wait(ms), platform, env, mark }.
async function grabSelection(deps) {
  const { clipboard, run, wait } = deps;
  const platform = deps.platform || process.platform;
  let before = null;
  try { before = clipboard.readText(); } catch (_) { before = null; }
  const mark = deps.mark || ('⁣assimilis-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  let got = '';
  try {
    clipboard.writeText(mark);
    await wait(COPY_DELAY_MS[platform] || 50);
    const cmd = copyCommand(platform, deps.env || process.env);
    await run(cmd.file, cmd.args, COPY_TIMEOUT_MS);
    await wait(COPY_SETTLE_MS[platform] || 200);
    got = String(clipboard.readText() || '');
  } catch (_) {
    got = '';
  } finally {
    try { clipboard.writeText(before == null ? '' : before); } catch (_) { /* nothing more to do */ }
  }
  if (!got || got === mark || !got.trim()) return '';
  return got.slice(0, MAX_SELECTION);
}

// translate: Left Shift was held with the talk keys. cfg: the World's answer to dictationSettings().
function modeFor({ translate, selection, cfg }) {
  if (translate && cfg && cfg.translate_to) return 'translate';
  if (selection && cfg && cfg.edit_selection) return 'edit';
  return 'type';
}

// Only an edit needs the selection, and only when the setting is on and this is not a translation.
function wantsSelection({ translate, cfg }) {
  return !!(cfg && cfg.edit_selection && !(translate && cfg.translate_to));
}

// When the World could not polish the words: plain typing still types them as heard; a translation or an edit
// types nothing, so the selection is never replaced by the spoken instruction.
function fallback(mode, said, error) {
  if (mode === 'type') return { text: said, note: 'typed as heard' + (error ? ' (' + String(error).slice(0, 120) + ')' : '') };
  return { text: '', note: (mode === 'edit' ? 'The selection was left as it was' : 'Nothing was typed') + (error ? ': ' + String(error).slice(0, 160) : '.') };
}

// The kind of app the words go into: "personal", "work", "email" or "other". front: { app, bundle, title } as the
// system gives them (a Mac: the name, bundle id and window title; Windows: the process name and window title). Only
// this answer leaves the computer, never the window title.
function toneContext(front) {
  const f = front || {};
  return { appSignature: [f.app, f.bundle].filter(Boolean).map(String).join(' '), windowTitle: String(f.title || '') };
}
function toneCategory(front) {
  try { return classifyToneAppCategory(toneContext(front)); } catch (_) { return 'other'; }
}

function caption(mode, typed) {
  const t = String(typed || '');
  if (mode === 'edit') return 'Edited the selection';
  return (mode === 'translate' ? 'Translated: “' : 'Typed: “') + t.slice(0, 160) + '”';
}

module.exports = { COPY_DELAY_MS, COPY_SETTLE_MS, MAX_SELECTION, copyCommand, grabSelection, modeFor, wantsSelection, fallback, caption, toneContext, toneCategory };
