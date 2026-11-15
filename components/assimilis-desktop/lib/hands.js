// Assimilis's hands on your computer (plan step 4b; our own design from the owner's description and screenshots).
// The agent looks at a screenshot and answers with steps in ONE <desktop_actions> block; this module checks the
// steps, marks the risky ones (posting, sending, paying, deleting: those always ask), and turns each step into the
// command for this system. No Electron here, so node --test covers it.
//
//   {"goal":"…","done":false,"steps":[
//     {"do":"click","x":0.42,"y":0.18,"why":"the search box"},   x/y = fractions of the screenshot
//     {"do":"double_click","x":…,"y":…}, {"do":"right_click","x":…,"y":…},
//     {"do":"type","text":"black holes"}, {"do":"key","keys":"enter"}  (ctrl+l, alt+tab, cmd+v …),
//     {"do":"scroll","dy":-5}, {"do":"open","target":"https://youtube.com"}, {"do":"wait","ms":1500}],
//    "risky":false}
const ACTIONS = ['click', 'double_click', 'right_click', 'click_text', 'fill', 'select', 'type', 'key', 'scroll', 'open', 'wait'];
const MAX_STEPS = 12;

const HINT = [
  '<desktop_hint>You are Assimilis on the person\'s computer and can use it. The attached image is their screen right now.',
  'If they asked you to DO something there, answer with ONE short sentence and ONE block',
  '<desktop_actions>{"goal":"…","done":false,"risky":false,"steps":[…]}</desktop_actions>.',
  'When a CONTROLS list is given (the front window\'s buttons, fields and links with numbers), use it: {"do":"click","control":N,"why":"…"} and',
  '{"do":"fill","control":N,"text":"…"} (replaces the field\'s text) are exact. Only without a fitting control use',
  '{"do":"click"|"double_click"|"right_click","x":0-1,"y":0-1,"why":"what it is"} (x,y = fractions of the image),',
  '{"do":"type","text":"…"}, {"do":"key","keys":"enter|tab|esc|ctrl+l|alt+tab|…"}, {"do":"scroll","dy":-5..5},',
  '{"do":"open","target":"https://… or an app name"}, {"do":"wait","ms":500-5000},',
  '{"do":"click_text","text":"exact visible words","near":"words next to it (optional)"} (when it is not in the list),',
  '{"do":"select","control":N,"option":"…"} (dropdowns, pickers), {"do":"scroll","dy":5,"to_end":true} (long or endless pages).',
  'Shortcuts: for a site search open the search address directly (e.g. https://www.youtube.com/results?search_query=…);',
  'to visit a site just open it. Cookie or consent pop-ups: choose reject/only essential and say so.',
  'Check the CONTROLS values in the next round to confirm each step worked before saying it is done. At most 6 steps per round; you will',
  'see the screen again after them. Set "risky":true when the next steps post, send, pay, buy, delete or subscribe.',
  'When the task is finished set "done":true with no steps. If you cannot see how, say so instead of guessing.</desktop_hint>'
].join(' ');

const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const frac = (v) => { const n = Number(v); return n >= 0 && n <= 1 ? n : null; };

function cleanStep(s) {
  if (!s || typeof s !== 'object' || !ACTIONS.includes(s.do)) return null;
  const why = clip(s.why, 80);
  if (s.do === 'click' || s.do === 'double_click' || s.do === 'right_click') {
    // Prefer a control from the list (exact); x/y fractions of the screenshot are the fallback.
    const control = Number.isInteger(s.control) && s.control >= 0 && s.control < 400 ? s.control : null;
    if (control != null) return { do: s.do, control, why };
    const x = frac(s.x), y = frac(s.y);
    return x == null || y == null ? null : { do: s.do, x, y, why };
  }
  if (s.do === 'click_text') {                                  // click the visible words (by name, else OCR)
    const text = clip(s.text, 80).trim();
    return text ? { do: 'click_text', text, near: clip(s.near, 80).trim(), why: why || text } : null;
  }
  if (s.do === 'select') {                                      // choose an option in a dropdown/list
    const control = Number.isInteger(s.control) && s.control >= 0 && s.control < 400 ? s.control : null;
    const option = clip(s.option, 120).trim();
    return control != null && option ? { do: 'select', control, option, why } : null;
  }
  if (s.do === 'fill') {
    const control = Number.isInteger(s.control) && s.control >= 0 && s.control < 400 ? s.control : null;
    const text = clip(s.text, 2000);
    return control != null && text ? { do: 'fill', control, text, why } : null;
  }
  if (s.do === 'type') { const text = clip(s.text, 2000); return text ? { do: 'type', text, why } : null; }
  if (s.do === 'key') {
    const keys = String(s.keys || '').toLowerCase().replace(/\s+/g, '');
    return /^((ctrl|alt|shift|cmd|win)\+){0,3}([a-z0-9]|f([1-9]|1[0-2])|enter|tab|esc|escape|space|backspace|delete|up|down|left|right|home|end|pageup|pagedown)$/.test(keys)
      ? { do: 'key', keys, why } : null;
  }
  if (s.do === 'scroll') {
    const dy = Math.max(-10, Math.min(10, Math.round(Number(s.dy) || 0)));
    return dy ? { do: 'scroll', dy, times: s.to_end ? 12 : 1, why } : null;          // to_end: keep going down a long page
  }
  if (s.do === 'open') {
    const target = clip(s.target, 500).trim();
    if (!target) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) && !/^(https?|mailto):/i.test(target)) return null;   // web, mail or an app name only
    return { do: 'open', target, why };
  }
  if (s.do === 'wait') return { do: 'wait', ms: Math.max(200, Math.min(5000, Number(s.ms) || 1000)), why };
  return null;
}

// Money, deleting, installing and account changes always ask. Posting, sending, commenting and replying ask too,
// unless the person's OWN request asked for that (owner, 2026-11-15: "comment 'great track' and send it" should just
// happen). Only their words count, never the model's plan or text on the screen.
const ALWAYS_ASK = /\b(pay|buy|purchase|order|checkout|subscribe|unsubscribe|delete|remove|erase|format|uninstall|install|transfer|withdraw|sign out|log ?out|confirm)\b/i;
const SOCIAL = /\b(post|publish|send|submit|comment|reply|tweet|share|message)\b/i;
// Full Auto (one switch): nothing asks, except spending money the person's own words did not ask for.
const MONEY = /\b(pay|buy|purchase|order|checkout|subscribe|transfer|withdraw)\b/i;
function isRisky(step, plan, userText, allowExplicit, fullAuto) {
  const typed = step.do === 'type' || step.do === 'fill';       // what is typed is content, not an action
  const words = [step.why, typed ? '' : step.text, step.target].filter(Boolean).join(' ');
  if (fullAuto) return MONEY.test(words) && !MONEY.test(String(userText || ''));
  if (ALWAYS_ASK.test(words)) return true;
  const asked = !!allowExplicit && SOCIAL.test(String(userText || ''));
  if (SOCIAL.test(words)) return !asked;
  if (plan && plan.risky) return !asked;
  return false;
}

// The agent's answer -> { text, goal, done, risky, steps }.
function extractActions(answer) {
  const raw = String(answer || '');
  const m = raw.match(/<desktop_actions>([\s\S]*?)<\/desktop_actions>/i);
  const text = raw.replace(/<desktop_actions>[\s\S]*?<\/desktop_actions>/gi, '').replace(/<desktop_actions>[\s\S]*$/i, '').trim();
  if (!m) {
    const cut = /<desktop_actions>/i.test(raw);                 // started but cut off: never act on half a plan
    return { text, goal: '', done: false, risky: false, steps: [], found: cut, broken: cut };
  }
  try {
    const d = JSON.parse(m[1].trim().replace(/^```(?:json)?|```$/g, ''));
    const steps = (Array.isArray(d.steps) ? d.steps : []).map(cleanStep).filter(Boolean).slice(0, MAX_STEPS);
    return { text, goal: clip(d.goal, 200), done: !!d.done, risky: !!d.risky, steps, found: true };
  } catch (_) {
    return { text, goal: '', done: false, risky: false, steps: [], found: true, broken: true };
  }
}

// Does this request ask Assimilis to act on the computer (so a screenshot goes with it)?
// "Hey Jarvis, could you…", "All right Assimilis, …": the call words are not the request.
function stripCall(text) {
  return String(text || '').replace(/^\s*((hey|hi|ok|okay|all right|alright|right|so|yo|um|uh)[\s,.!]+)*((jarvis|assimilis|assimilus|assimilate|buddy|computer)[\s,.!:]+)?((all right|alright|ok|okay|so)[\s,.!]+)?/i, '').trim();
}
// Questions where the screen may matter ("what's this animal", "explain this page", "set the width here") or where
// the person asks for something to be done: Assimilis looks at the screen and the model decides to answer or act.
function wantsScreen(text) {
  const t = stripCall(text);
  return looksLikeAction(t)
    || /\b(this|these|those|that one|here|right here|on (my|the) screen|this (page|video|site|tab|window|app|file|picture|image|photo|chart|code|email|document))\b/i.test(t)
    || /\b(can|could|would|will) you\b.{0,40}\b(open|set|scale|resize|change|make|play|find|search|click|type|fill|draft|write|reply|comment|turn|put|move|close|go|pick|choose|select|add|remove|rename|save|download|upload|start|stop|mute|unmute|zoom|crop|rotate|book|order|check)\b/i.test(t)
    || /\b(on|in|from) (youtube|spotify|google|chrome|edge|firefox|gmail|outlook|excel|word|powerpoint|photoshop|canva|figma|notion|slack|discord|whatsapp|netflix|amazon)\b/i.test(t)
    || /\b(i want|i need|put on|play me|find me|show me)\b.{0,60}\b(music|song|video|playlist|mix|podcast)\b/i.test(t);
}
// When a question goes with the screen: answer it, or (if they asked for something to be done) plan the steps.
const BOTH_NOTE = 'If they only asked a question, answer it (cards welcome) and add no desktop_actions block. If they asked you to do, set, change, open, find, play, fill, write or reply to something on the computer, plan the steps.';

function looksLikeAction(text) {
  text = stripCall(text);
  return /^\s*(please\s+)?(open|go to|click|type|search|play|pause|scroll|comment|reply|post|send|fill|log ?in|sign in|download|install|close|find|watch|like|subscribe|write|show me where|navigate|press|select|copy|paste|do)\b/i.test(String(text || ''))
    || /\b(on my (screen|computer|pc|laptop)|for me on|in (chrome|brave|edge|firefox|youtube|excel|word|outlook|access))\b/i.test(String(text || ''));
}

// "Send an agent to…": a background agent works on its own (research, writing, organising) while you carry on.
function agentTask(text) {
  const m = String(text || '').match(/^\s*(?:please\s+)?(?:send|start|launch|get|have)\s+(?:an?\s+|my\s+)?(?:background\s+)?agent\s+(?:to|that|for|and)\s+([\s\S]{3,})$/i);
  return m ? m[1].trim() : '';
}

// "Show me how to…": a walkthrough. You do each step yourself; Assimilis rings the spot and waits for you.
function looksLikeGuide(text) {
  return /^\s*(please\s+)?(show me how|how do i|how can i|how to|teach me|guide me|walk me through|where do i|where is)\b/i.test(String(text || ''));
}
const GUIDE_NOTE = 'GUIDE MODE: the person will do the steps themselves. Give only the NEXT single step (a click on a control or x/y, or a key/typing instruction) with a short "why" that tells them what to do; set "done":true when they have finished.';

// Screenshot fractions -> real screen pixels (the primary display's bounds, in screen points).
function toScreen(step, bounds) {
  return { x: Math.round(bounds.x + step.x * bounds.width), y: Math.round(bounds.y + step.y * bounds.height) };
}

// ---- Commands for each system (no shell string building from model text: arguments are passed separately) ----
const WIN_KEYS = { enter: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', space: ' ', backspace: '{BACKSPACE}', delete: '{DELETE}',
  up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}', home: '{HOME}', end: '{END}', pageup: '{PGUP}', pagedown: '{PGDN}' };
function winKeys(keys) {
  const parts = keys.split('+'); const key = parts.pop();
  const mods = parts.map((p) => ({ ctrl: '^', alt: '%', shift: '+', cmd: '^', win: '^' }[p] || '')).join('');
  const k = WIN_KEYS[key] || (/^f\d+$/.test(key) ? '{' + key.toUpperCase() + '}' : key);
  return mods + k;
}
const WIN_PRELUDE = 'Add-Type -AssemblyName System.Windows.Forms; Add-Type @"\nusing System; using System.Runtime.InteropServices;\npublic class AssimilisHands { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);\n[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e); }\n"@;';

// The PowerShell / osascript / xdotool call for one step. Values come in through environment variables, never
// through the script text, so nothing the model writes can become code.
function command(step, platform, at) {
  if (platform === 'win32') {
    const ps = (script, env) => ({ file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WIN_PRELUDE + script], env });
    if (step.do === 'click' || step.do === 'double_click' || step.do === 'right_click') {
      const [down, up] = step.do === 'right_click' ? ['0x0008', '0x0010'] : ['0x0002', '0x0004'];
      const times = step.do === 'double_click' ? 2 : 1;
      return ps(`[AssimilisHands]::SetCursorPos([int]$env:AX,[int]$env:AY); Start-Sleep -Milliseconds 60; for($i=0;$i -lt ${times};$i++){[AssimilisHands]::mouse_event(${down},0,0,0,[UIntPtr]::Zero);[AssimilisHands]::mouse_event(${up},0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 70}`, { AX: String(at.x), AY: String(at.y) });
    }
    if (step.do === 'type') return { clipboard: step.text, then: ps('[System.Windows.Forms.SendKeys]::SendWait("^v")', {}) };
    if (step.do === 'key') return ps('[System.Windows.Forms.SendKeys]::SendWait($env:AKEYS)', { AKEYS: winKeys(step.keys) });
    if (step.do === 'scroll') return ps('[AssimilisHands]::mouse_event(0x0800,0,0,[int]$env:ADY,[UIntPtr]::Zero)', { ADY: String(-step.dy * 120) });
  }
  if (platform === 'darwin') {
    const osa = (script, env) => ({ file: 'osascript', args: ['-e', script], env });
    if (step.do === 'click' || step.do === 'double_click' || step.do === 'right_click') {
      return osa('tell application "System Events" to click at {(system attribute "AX") as integer, (system attribute "AY") as integer}', { AX: String(at.x), AY: String(at.y) });
    }
    if (step.do === 'type') return { clipboard: step.text, then: osa('tell application "System Events" to keystroke "v" using command down', {}) };
    if (step.do === 'key') {
      const parts = step.keys.split('+'); const key = parts.pop();
      const codes = { enter: 36, tab: 48, esc: 53, escape: 53, space: 49, backspace: 51, delete: 117, up: 126, down: 125, left: 123, right: 124, home: 115, end: 119, pageup: 116, pagedown: 121 };
      const using = parts.map((p) => ({ ctrl: 'control down', alt: 'option down', shift: 'shift down', cmd: 'command down', win: 'command down' }[p])).filter(Boolean);
      const press = codes[key] != null ? `key code ${codes[key]}` : 'keystroke (system attribute "AKEY")';
      return osa(`tell application "System Events" to ${press}${using.length ? ' using {' + using.join(', ') + '}' : ''}`, { AKEY: key });
    }
    if (step.do === 'scroll') return osa(`tell application "System Events" to key code ${step.dy > 0 ? 121 : 116}`, {});
  }
  // Linux (xdotool)
  if (step.do === 'click' || step.do === 'double_click' || step.do === 'right_click') {
    const btn = step.do === 'right_click' ? '3' : '1';
    return { file: 'xdotool', args: ['mousemove', String(at.x), String(at.y), 'click', '--repeat', step.do === 'double_click' ? '2' : '1', btn], env: {} };
  }
  if (step.do === 'type') return { file: 'xdotool', args: ['type', '--delay', '12', '--', step.text], env: {} };
  if (step.do === 'key') return { file: 'xdotool', args: ['key', step.keys.replace(/cmd|win/g, 'super').replace('esc', 'Escape').replace('enter', 'Return')], env: {} };
  if (step.do === 'scroll') return { file: 'xdotool', args: ['click', '--repeat', String(Math.abs(step.dy)), step.dy > 0 ? '5' : '4'], env: {} };
  return null;
}

function describe(step) {
  const where = step.why ? ' (' + step.why + ')' : '';
  switch (step.do) {
    case 'click_text': return 'Click "' + step.text + '"' + (step.near ? ' near "' + step.near + '"' : '');
    case 'select': return 'Choose "' + step.option + '"' + where;
    case 'fill': return 'Fill' + where + ' with "' + step.text.slice(0, 40) + (step.text.length > 40 ? '…' : '') + '"';
    case 'click': return 'Click' + where;
    case 'double_click': return 'Double-click' + where;
    case 'right_click': return 'Right-click' + where;
    case 'type': return 'Type "' + step.text.slice(0, 60) + (step.text.length > 60 ? '…' : '') + '"';
    case 'key': return 'Press ' + step.keys;
    case 'scroll': return 'Scroll ' + (step.dy > 0 ? 'down' : 'up');
    case 'open': return 'Open ' + step.target;
    case 'wait': return 'Wait ' + (step.ms / 1000).toFixed(1) + ' s';
    default: return step.do;
  }
}

// Apps Assimilis never clicks or types in: terminals, password managers, system settings, the registry, task
// managers and installers. Matching is on the process/app name, case-insensitive.
const NEVER_APPS = /^(cmd|powershell|pwsh|windowsterminal|wt|conhost|openconsole|bash|wsl|terminal|iterm2?|warp|alacritty|kitty|regedit|taskmgr|mmc|systemsettings|control|system ?settings|system ?preferences|keychain ?access|1password|bitwarden|lastpass|keepass(xc)?|dashlane|msiexec|installer|setup|script ?editor|activity ?monitor|resmon|perfmon|gpedit|secpol|diskmgmt|services)(\.exe)?$/i;
function isBlockedApp(name) { return NEVER_APPS.test(String(name || '').trim()); }

// The controls list (from UI Automation) as short numbered lines for the agent.
function controlsText(ui) {
  if (!ui || !Array.isArray(ui.controls) || !ui.controls.length) return '';
  const lines = ui.controls.slice(0, 160).map((c) => `${c.i}: ${c.type}${c.name ? ' "' + String(c.name).slice(0, 60) + '"' : ''}${c.value ? ' = "' + String(c.value).slice(0, 40) + '"' : ''}`);
  return `CONTROLS in the front window "${String(ui.title || '').slice(0, 80)}" (${ui.app || '?'}):\n` + lines.join('\n');
}
// Finds visible words among the controls (exact name first, then "contains"); with `near`, the match closest to a
// control whose name contains those words.
function findByText(ui, text, near) {
  if (!ui || !Array.isArray(ui.controls)) return null;
  const want = String(text || '').trim().toLowerCase();
  if (!want) return null;
  const named = ui.controls.filter((c) => c.w > 0 && c.h > 0 && c.name);
  let hits = named.filter((c) => c.name.trim().toLowerCase() === want);
  if (!hits.length) hits = named.filter((c) => c.name.toLowerCase().includes(want));
  if (!hits.length) return null;
  if (near && hits.length > 1) {
    const anchor = named.find((c) => c.name.toLowerCase().includes(String(near).toLowerCase()));
    if (anchor) {
      const ax = anchor.x + anchor.w / 2, ay = anchor.y + anchor.h / 2;
      hits.sort((a, b) => Math.hypot(a.x + a.w / 2 - ax, a.y + a.h / 2 - ay) - Math.hypot(b.x + b.w / 2 - ax, b.y + b.h / 2 - ay));
    }
  }
  return hits[0];
}

// A control's centre in real screen pixels; null when it is not in the list or has no size.
function controlPoint(ui, index) {
  const c = ui && Array.isArray(ui.controls) ? ui.controls.find((x) => x.i === index) : null;
  if (!c || !(c.w > 0 && c.h > 0)) return null;
  return { x: Math.round(c.x + c.w / 2), y: Math.round(c.y + c.h / 2) };
}

module.exports = { stripCall, wantsScreen, BOTH_NOTE, ALWAYS_ASK, SOCIAL, findByText, agentTask, looksLikeGuide, GUIDE_NOTE, NEVER_APPS, isBlockedApp, controlsText, controlPoint, ACTIONS, MAX_STEPS, HINT, cleanStep, isRisky, extractActions, looksLikeAction, toScreen, command, describe, winKeys };
