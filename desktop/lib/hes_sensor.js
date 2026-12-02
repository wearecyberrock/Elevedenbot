// Assimilis Desktop HES V2 PC Telemetry Sensor, Reflex Rule Evaluator & HMAC Popup Verifier.
// Runs 100% locally against Assimilis Desktop (127.0.0.1) with zero VPS required, or against an optional VPS.
'use strict';

const crypto = require('crypto');
const os = require('os');
const { execFile } = require('child_process');

const SENSITIVE_APPS = [
  '1password', 'bitwarden', 'keepass', 'keepassxc', 'lastpass', 'dashlane', 'proton pass', 'authy'
];
const SENSITIVE_TITLE_RE = /\b(?:password\s*manager|enter\s+pin|enter\s+passcode|two-?factor|2fa|otp\s+code|bank\s+login|master\s+password|recovery\s+phrase|seed\s+phrase)\b/i;

function isSensitiveWindow(sample) {
  if (!sample || typeof sample !== 'object') return false;
  const app = String(sample.app || '').toLowerCase();
  const title = String(sample.title || '');
  if (SENSITIVE_APPS.some((p) => app.includes(p))) return true;
  if (SENSITIVE_TITLE_RE.test(title)) return true;
  return false;
}

function extractDomainFromTitle(title) {
  const t = String(title || '').toLowerCase();
  const known = [
    ['youtube.com/shorts', /youtube\s+shorts|shorts\s*-\s*youtube/i],
    ['youtube.com', /\byoutube\b/i],
    ['tiktok.com', /\btiktok\b/i],
    ['instagram.com', /\binstagram\b/i],
    ['x.com', /\b(?:twitter|x\.com|\/ x)\b/i],
    ['reddit.com', /\breddit\b/i],
    ['github.com', /\bgithub\b/i],
    ['pornhub.com', /\bpornhub\b/i],
    ['xvideos.com', /\bxvideos\b/i],
    ['xnxx.com', /\bxnxx\b/i],
    ['onlyfans.com', /\bonlyfans\b/i],
    ['netflix.com', /\bnetflix\b/i],
    ['twitch.tv', /\btwitch\b/i]
  ];
  for (const [dom, re] of known) {
    if (re.test(t)) return dom;
  }
  const m = t.match(/\b([a-z0-9-]+\.(?:com|org|net|io|dev|edu|ai|tv|gg))\b/);
  return m ? m[1] : '';
}

function localLanUrls(port) {
  if (!port) return [];
  const urls = [];
  const ifaces = os.networkInterfaces() || {};
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info && info.family === 'IPv4' && !info.internal && info.address) {
        const u = `http://${info.address}:${port}`;
        if (!urls.includes(u)) urls.push(u);
      }
    }
  }
  return urls.slice(0, 6);
}

function canonicalPopupString(popup) {
  return [
    String((popup && popup.id) || ''),
    String((popup && popup.mode) || 'soft'),
    popup && popup.force_exit_app ? '1' : '0',
    String(parseInt((popup && popup.lock_seconds) || 0, 10) || 0),
    String(parseInt((popup && popup.expires_at) || 0, 10) || 0),
    String((popup && popup.html) || ''),
    String((popup && popup.fallback_text) || '')
  ].join('|');
}

function signPopup(popup, hmacSecret) {
  return crypto.createHmac('sha256', String(hmacSecret || '')).update(canonicalPopupString(popup), 'utf8').digest('hex');
}

function verifyPopupSignature(popup, hmacSecret) {
  if (!popup || !popup.hmac_sig || !hmacSecret) return false;
  const expected = signPopup(popup, hmacSecret);
  const actual = String(popup.hmac_sig);
  if (expected.length !== actual.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
  } catch (_) {
    return false;
  }
}

function inBedtimeWindow(hhmmStart, hhmmEnd, nowDate) {
  if (!hhmmStart || !hhmmEnd) return false;
  const parse = (s) => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(s));
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : -1;
  };
  const start = parse(hhmmStart);
  const end = parse(hhmmEnd);
  if (start < 0 || end < 0) return false;
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  return start <= end ? (cur >= start && cur <= end) : (cur >= start || cur <= end);
}

function matchRules(sample, rules, nowDate) {
  if (!sample || !Array.isArray(rules) || isSensitiveWindow(sample)) return null;
  const blob = `${sample.app || ''} ${sample.domain || ''} ${sample.title || ''}`.toLowerCase();
  const d = nowDate instanceof Date ? nowDate : new Date();
  for (const r of rules) {
    if (!r || !r.enabled) continue;
    if (r.kind === 'bedtime') {
      if (inBedtimeWindow(r.start_hhmm, r.end_hhmm, d)) {
        return { rule: r, matched: `bedtime (${r.start_hhmm}-${r.end_hhmm})` };
      }
      continue;
    }
    const patterns = Array.isArray(r.patterns) ? r.patterns : [];
    for (const pat of patterns) {
      const p = String(pat || '').toLowerCase().trim();
      if (p && blob.includes(p)) {
        return { rule: r, matched: p };
      }
    }
  }
  return null;
}

function pollActiveWindow(platform) {
  const plat = platform || process.platform;
  return new Promise((resolve) => {
    if (plat === 'win32') {
      const ps = [
        'Add-Type @"',
        'using System; using System.Runtime.InteropServices; using System.Text;',
        'public class HesWin { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
        '[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
        '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }',
        '"@;',
        '$h=[HesWin]::GetForegroundWindow(); $sb=New-Object System.Text.StringBuilder 256; [void][HesWin]::GetWindowText($h,$sb,256);',
        '$pidOut=0; [void][HesWin]::GetWindowThreadProcessId($h,[ref]$pidOut);',
        '$proc=(Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName;',
        'Write-Output ($proc + "|" + $sb.ToString())'
      ].join(' ');
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3000, windowsHide: true }, (err, out) => {
        if (err || !out) return resolve(null);
        const line = String(out).trim().split(/\r?\n/).pop() || '';
        const idx = line.indexOf('|');
        const app = (idx >= 0 ? line.slice(0, idx) : line).trim();
        const title = (idx >= 0 ? line.slice(idx + 1) : '').trim();
        if (!app && !title) return resolve(null);
        resolve({ app, title, domain: extractDomainFromTitle(title) });
      });
      return;
    }
    if (plat === 'darwin') {
      const script = 'tell application "System Events" to get {name of first process whose frontmost is true, name of front window of (first process whose frontmost is true)}';
      execFile('osascript', ['-e', script], { timeout: 2500 }, (err, out) => {
        if (err || !out) return resolve(null);
        const parts = String(out).trim().split(', ');
        const app = (parts[0] || '').trim();
        const title = parts.slice(1).join(', ').trim();
        if (!app && !title) return resolve(null);
        resolve({ app, title, domain: extractDomainFromTitle(title) });
      });
      return;
    }
    execFile('xdotool', ['getactivewindow', 'getwindowname'], { timeout: 2000 }, (err, out) => {
      if (err || !out) return resolve(null);
      const title = String(out).trim();
      if (!title) return resolve(null);
      resolve({ app: 'desktop', title, domain: extractDomainFromTitle(title) });
    });
  });
}

function hesApiUrl(baseOrigin, subPath) {
  const clean = String(baseOrigin || '').replace(/\/+$/, '');
  return `${clean}/assimilis-api/v1/hes/${String(subPath || '').replace(/^\/+/, '')}`;
}

module.exports = {
  isSensitiveWindow,
  extractDomainFromTitle,
  localLanUrls,
  canonicalPopupString,
  signPopup,
  verifyPopupSignature,
  inBedtimeWindow,
  matchRules,
  pollActiveWindow,
  hesApiUrl
};
