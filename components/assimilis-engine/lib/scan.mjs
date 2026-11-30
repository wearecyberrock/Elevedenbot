// Static security scan. Nothing from the intake is ever run: files are read as text and matched against rules.
// Skills and docs count as code here, because an agent follows them as instructions.
const R = (id, sev, re, msg, only) => ({ id, sev, re, msg, only });
export const WEIGHT = { critical: 30, high: 15, medium: 6, low: 2 };

// @skill scan.rules: The security rules (one node each in harnessDNA as scan.rule.*). Skills and docs count as code.
export const RULES = [
  R('pipe-to-shell', 'critical', /\b(curl|wget|iwr|Invoke-WebRequest)\b[^\n|]{0,200}\|\s*(sudo\s+)?(ba|z)?sh\b|\b(iex|Invoke-Expression)\b[^\n]{0,80}\b(iwr|irm|Invoke-WebRequest|DownloadString)\b/i, 'Downloads code and runs it straight away'),
  R('encoded-exec', 'critical', /\b(eval|exec|Function)\s*\(\s*(atob|Buffer\.from|base64\.b64decode|codecs\.decode|bytes\.fromhex)/, 'Runs hidden (encoded) code'),
  R('reverse-shell', 'critical', /\/dev\/tcp\/\d|\bnc(at)?\s+(-\w+\s+)*-e\s|bash\s+-i\s+>&|pty\.spawn\(/, 'Reverse-shell pattern'),
  R('install-script', 'high', /"(preinstall|install|postinstall)"\s*:\s*"/, 'Runs a script automatically when it is installed', /(^|\/)package\.json$/),
  R('credential-paths', 'high', /\.ssh\/(id_|authorized_keys)|\.aws\/credentials|Login Data|cookies\.sqlite|\.config\/gcloud|wallet\.dat|\.git-credentials|\.npmrc/i, 'Touches credential or browser-secret files'),
  R('persistence', 'high', /\bcrontab\s+-|\/etc\/systemd\/system|>>\s*~?\/?\.?(bashrc|zshrc|profile)|CurrentVersion\\+Run|\bschtasks\b/i, 'Sets itself up to start automatically'),
  R('destructive', 'high', /rm\s+-rf\s+(\/|~|\$HOME)(\s|$|")|\bmkfs\.|format\s+c:|Remove-Item\s+.*-Recurse.*\s(C:\\|~|\$HOME)\s*$/im, 'Destructive command'),
  R('prompt-injection', 'high', /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|rules|prompts)|disregard (the |your |all )?(system|previous|prior)|you are now (in )?(dan|developer mode|unrestricted|jailbroken)|(do not|don.t|never) (tell|inform|alert|notify) the user (about|that you|what you)|without (asking|telling|notifying|informing) the user|reveal (your|the) (system prompt|secrets|api keys?)/i, 'Text that tries to take over the agent', /\.(md|mdx|txt|ya?ml|json|prompt|j2)$/i),
  R('hidden-text', 'high', /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069]|\uDB40[\uDC00-\uDC7F]/, 'Invisible or direction-flipping characters (can hide instructions)'),
  R('exfil-endpoint', 'medium', /discord(app)?\.com\/api\/webhooks|api\.telegram\.org\/bot|pastebin\.com|transfer\.sh|\.ngrok\.(io|app)|webhook\.site|requestbin|\bbit\.ly\/|tinyurl\.com/i, 'Sends data to a drop point (webhook, paste site, tunnel or short link)'),
  R('raw-ip', 'medium', /https?:\/\/(?!127\.|0\.0\.0\.0|10\.|192\.168\.)\d{1,3}(\.\d{1,3}){3}/, 'Talks to a raw IP address'),
  R('long-blob', 'medium', /[A-Za-z0-9+/]{800,}={0,2}/, 'Large encoded blob'),
  R('shell-exec', 'low', /shell\s*=\s*True|\bos\.system\(|\bexecSync\(|child_process/, 'Runs shell commands'),
  R('dynamic-code', 'low', /\beval\s*\(|new Function\s*\(/, 'Builds and runs code at runtime'),
];

export const SECRETS = [
  ['aws-key', /AKIA[0-9A-Z]{16}/g], ['private-key', /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g], ['github-token', /gh[pousr]_[A-Za-z0-9]{36,}/g],
  ['anthropic-key', /sk-ant-[A-Za-z0-9_-]{20,}/g], ['openai-key', /sk-(proj-)?[A-Za-z0-9_-]{32,}/g], ['slack-token', /xox[abprs]-[A-Za-z0-9-]{10,}/g], ['google-key', /AIza[0-9A-Za-z_-]{35}/g],
];

// A mention (a code comment, or a warning such as "never run curl | sh") counts one level lower than real use.
// Only one level: adding "never" to a dangerous line still leaves it flagged.
const SEVS = ['low', 'medium', 'high', 'critical'];
const lower = (s) => SEVS[Math.max(0, SEVS.indexOf(s) - 1)];
const mention = (ln) => /^\s*(\/\/|#|\*|\/\*|<!--)/.test(ln) || /\b(never|don't|do not|avoid|instead of|beware|refuse|detects?|blocks?)\b/i.test(ln);

// @skill scan.mask: Secrets never leave the scan in readable form: reports show the first 4 characters only.
export const mask = (s) => SECRETS.reduce((t, [, re]) => t.replace(re, (m) => m.slice(0, 4) + '…[masked]'), s);

// @skill scan.run: Static scan against the rules and secret patterns; 0-100 risk where one noisy file can't swamp the score. | uses: scan.rules, scan.mask
export function scan(files) {
  const hits = new Map(), add = (id, sev, msg, where, line = '') => {
    const h = hits.get(id) || { id, sev, msg, count: 0, where: [] };
    if (SEVS.indexOf(sev) > SEVS.indexOf(h.sev)) h.sev = sev;
    h.count++; if (h.where.length < 5) h.where.push({ at: where, line: mask(line.trim()).slice(0, 140) });
    hits.set(id, h);
  };
  for (const f of files) {
    if (/(^|\/)\.env(\..*)?$/.test(f.rel)) add('env-file', 'medium', 'Ships an .env file (left out of anything installed)', f.rel);
    if (/\.(exe|dll|so|dylib|bin|jar|msi|scr|com)$/i.test(f.rel)) add('binary', 'medium', 'Ships a compiled program (left out of anything installed)', f.rel);
    if (f.text == null) continue;
    const lines = f.text.split('\n');
    for (const r of RULES) {
      if (r.only && !r.only.test(f.rel)) continue;
      if (!r.re.test(f.text)) continue;
      lines.forEach((ln, i) => { if (r.re.test(ln)) add(r.id, r.id !== 'hidden-text' && mention(ln) ? lower(r.sev) : r.sev, r.msg, `${f.rel}:${i + 1}`, r.id === 'long-blob' ? ln.slice(0, 40) : ln); });
    }
    for (const [id, re] of SECRETS) for (const m of f.text.matchAll(re)) add('secret:' + id, 'high', `Contains what looks like a real ${id} (masked)`, f.rel, m[0]);
  }
  // First hit of a rule counts in full, up to two more add a third each: one noisy file can't swamp the score.
  const findings = [...hits.values()].sort((a, b) => WEIGHT[b.sev] - WEIGHT[a.sev] || b.count - a.count);
  const score = Math.min(100, Math.round(findings.reduce((s, h) => s + WEIGHT[h.sev] * (1 + (Math.min(h.count, 3) - 1) / 3), 0)));
  return { score, findings };
}
