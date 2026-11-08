/**
 * Cookie-file / storageState / HTTP Basic parsing for authenticated extraction.
 * File I/O is behind loadAuthSession so tests inject a reader.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
/** Netscape cookies.txt. `#HttpOnly_<domain>` is a real cookie, not a comment. */
export function parseNetscapeCookies(text, targetUrl) {
    const cookies = [];
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line)
            continue;
        if (line.startsWith('#') && !/^#HttpOnly_/i.test(line))
            continue;
        const parts = line.split('\t');
        if (parts.length < 7)
            continue;
        const [domainRaw, , path, secure, expires, name, value] = parts;
        if (!name)
            continue;
        const httpOnly = /^#HttpOnly_/i.test(domainRaw);
        const domain = domainRaw.replace(/^#HttpOnly_/i, '');
        const cookie = {
            name,
            value: value ?? '',
            domain,
            path: path || '/',
            secure: secure === 'TRUE',
            httpOnly,
        };
        const exp = Number(expires);
        if (Number.isFinite(exp) && exp > 0)
            cookie.expires = exp;
        if (!cookie.domain)
            cookie.url = targetUrl;
        cookies.push(cookie);
    }
    return cookies;
}
export function normalizeSessionCookie(raw, targetUrl) {
    if (typeof raw.name !== 'string' || !raw.name)
        return null;
    if (typeof raw.value !== 'string')
        return null;
    const cookie = { name: raw.name, value: raw.value };
    if (typeof raw.url === 'string' && raw.url)
        cookie.url = raw.url;
    if (typeof raw.domain === 'string' && raw.domain)
        cookie.domain = raw.domain;
    if (typeof raw.path === 'string' && raw.path)
        cookie.path = raw.path;
    if (typeof raw.expires === 'number' && Number.isFinite(raw.expires))
        cookie.expires = raw.expires;
    if (typeof raw.httpOnly === 'boolean')
        cookie.httpOnly = raw.httpOnly;
    if (typeof raw.secure === 'boolean')
        cookie.secure = raw.secure;
    if (raw.sameSite === 'Strict' || raw.sameSite === 'Lax' || raw.sameSite === 'None') {
        cookie.sameSite = raw.sameSite;
    }
    if (!cookie.url && !cookie.domain)
        cookie.url = targetUrl;
    if (cookie.domain && !cookie.path)
        cookie.path = '/';
    return cookie;
}
function normalizeCookieList(list, targetUrl) {
    const out = [];
    for (const item of list) {
        if (!item || typeof item !== 'object')
            continue;
        const c = normalizeSessionCookie(item, targetUrl);
        if (c)
            out.push(c);
    }
    return out;
}
function normalizeEntries(list) {
    if (!Array.isArray(list))
        return [];
    const entries = [];
    for (const e of list) {
        if (!e || typeof e !== 'object')
            continue;
        const row = e;
        if (typeof row.name !== 'string' || typeof row.value !== 'string')
            continue;
        entries.push({ name: row.name, value: row.value });
    }
    return entries;
}
function normalizeOriginList(list, key) {
    const out = [];
    for (const item of list) {
        if (!item || typeof item !== 'object')
            continue;
        const o = item;
        if (typeof o.origin !== 'string' || !o.origin)
            continue;
        out.push({ origin: o.origin, [key]: normalizeEntries(o[key]) });
    }
    return out;
}
function normalizeOrigins(list) {
    return normalizeOriginList(list, 'localStorage');
}
/** Cookie array or `{ cookies, origins }` storageState. */
export function parseCookieFileJson(text, targetUrl) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        throw new Error('cookie file: invalid JSON');
    }
    if (Array.isArray(parsed)) {
        return { cookies: normalizeCookieList(parsed, targetUrl), storageState: null, sessionStorage: [] };
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.cookies)) {
        const obj = parsed;
        const cookies = normalizeCookieList(obj.cookies, targetUrl);
        const origins = Array.isArray(obj.origins) ? normalizeOrigins(obj.origins) : [];
        const sessionStorage = Array.isArray(obj.sessionStorage) ? normalizeOriginList(obj.sessionStorage, 'sessionStorage') : [];
        return {
            cookies,
            storageState: { cookies, origins },
            sessionStorage,
        };
    }
    throw new Error('cookie file: JSON must be a cookie array or Playwright storageState');
}
export function parseCookieFileText(text, targetUrl) {
    const trimmed = text.trimStart();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        return parseCookieFileJson(text, targetUrl);
    }
    return { cookies: parseNetscapeCookies(text, targetUrl), storageState: null, sessionStorage: [] };
}
/** Playwright's storageState plus our sessionStorage block, as the file --save-storage-state writes. */
export function serializeStorageState(state, sessionStorage) {
    const kept = sessionStorage.filter((o) => o.sessionStorage.length > 0);
    return JSON.stringify(kept.length ? { ...state, sessionStorage: kept } : state, null, 2) + '\n';
}
/** Runs in the page: the tab's sessionStorage as name/value rows. */
export function readSessionStorage() {
    const out = [];
    for (let i = 0; i < sessionStorage.length; i++) {
        const name = sessionStorage.key(i);
        if (name === null)
            continue;
        out.push({ name, value: sessionStorage.getItem(name) ?? '' });
    }
    return out;
}
/**
 * Init script that seeds a tab's sessionStorage for its origin before any
 * page script runs. Existing keys win, so an app that has already refreshed
 * its tokens is never rolled back to the saved ones.
 */
export function sessionStorageInitScript(origins) {
    const byOrigin = {};
    for (const o of origins) {
        if (o.sessionStorage.length)
            byOrigin[o.origin] = o.sessionStorage;
    }
    return `(() => {
  const saved = ${JSON.stringify(byOrigin)}[location.origin];
  if (!saved) return;
  for (const { name, value } of saved) {
    if (sessionStorage.getItem(name) === null) sessionStorage.setItem(name, value);
  }
})();`;
}
/** A saved session whose dated cookies have all lapsed will only reach the sign-in page again. */
export function expiredSessionWarning(session, now = Date.now()) {
    const dated = session.cookies.filter((c) => typeof c.expires === 'number' && c.expires > 0);
    if (dated.length === 0 || dated.some((c) => c.expires * 1000 > now))
        return null;
    const last = new Date(Math.max(...dated.map((c) => c.expires * 1000)));
    return `every dated cookie in the saved session expired, the last on ${last.toISOString()}; run --login again`;
}
/** A run that carried a session but landed on another host was sent back to sign in. */
export function sessionRedirectWarning(finalUrl, targetUrl, hasSession) {
    if (!hasSession || !isOffTarget(finalUrl, targetUrl))
        return null;
    return `the saved session was not accepted: ${new URL(targetUrl).host} redirected to ${new URL(finalUrl).host}; sign in again with --login`;
}
/** True when the browser has left the host the run was asked for, as it does mid sign-in. */
export function isOffTarget(currentUrl, targetUrl) {
    try {
        return new URL(currentUrl).host !== new URL(targetUrl).host;
    }
    catch {
        return false;
    }
}
export function loadAuthSession(filePath, targetUrl, read = (p) => readFileSync(p, 'utf8')) {
    if (!filePath || !filePath.trim())
        return emptyAuthSession();
    const absolute = resolve(filePath);
    let text;
    try {
        text = read(absolute);
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`cookie file: cannot read ${absolute}: ${msg}`, { cause: err });
    }
    return parseCookieFileText(text, targetUrl);
}
/** Later entries win on name+domain (or name+url). */
export function mergeSessionCookies(earlier, later) {
    const seen = new Map();
    for (const c of [...earlier, ...later]) {
        if (!c?.name)
            continue;
        const key = `${c.name}|${c.domain || c.url || ''}`;
        seen.set(key, c);
    }
    return [...seen.values()];
}
/** First colon splits user from password (password may contain colons). */
export function parseBasicAuth(value) {
    if (value === undefined || value === '')
        return null;
    const colon = value.indexOf(':');
    if (colon < 1) {
        throw new Error('--basic-auth must be user:password');
    }
    return { username: value.slice(0, colon), password: value.slice(colon + 1) };
}
export function waitForEnter(stdin = process.stdin, stderr = process.stderr, message = 'Log in in the browser window, then press Enter to continue extraction…\n') {
    if (!stdin.isTTY) {
        return Promise.reject(new Error('--login needs an interactive terminal (stdin is not a TTY)'));
    }
    stderr.write(message);
    return new Promise((resolvePromise, reject) => {
        const onData = (chunk) => {
            const text = String(chunk);
            if (text.includes('\n') || text.includes('\r')) {
                cleanup();
                resolvePromise();
            }
        };
        const onEnd = () => {
            cleanup();
            reject(new Error('--login: stdin closed before Enter'));
        };
        const cleanup = () => {
            stdin.off('data', onData);
            stdin.off('end', onEnd);
            if (typeof stdin.setRawMode === 'function'
                && stdin.isRaw) {
                try {
                    stdin.setRawMode(false);
                }
                catch { /* ignore */ }
            }
            stdin.pause();
        };
        stdin.resume();
        stdin.on('data', onData);
        stdin.on('end', onEnd);
    });
}
export function emptyAuthSession() {
    return { cookies: [], storageState: null, sessionStorage: [] };
}
//# sourceMappingURL=auth-session.js.map