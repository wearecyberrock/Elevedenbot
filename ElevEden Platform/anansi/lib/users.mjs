// Users and bridges: several people use one agent as if it were their own. Each user has a profile (userid.md),
// a password (scrypt hash in .auth.json, which no model ever reads) and a private memory folder. A bridge lets one
// user share their memory with another: r = the other's recall can use it, rw = they can also record into it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ws, readJson, writeJson, today } from './util.mjs';

const dir = (cfg) => ws(cfg, 'anansi', 'users');
const usersFile = (cfg) => path.join(dir(cfg), 'users.json'), authFile = (cfg) => path.join(dir(cfg), '.auth.json'), bridgeFile = (cfg) => path.join(dir(cfg), 'bridges.json');
const load = (cfg) => readJson(usersFile(cfg), { users: {} });
const loadAuth = (cfg) => readJson(authFile(cfg), { hashes: {}, fails: {}, links: {}, claimFails: {} });
const saveAuth = (cfg, a) => { writeJson(authFile(cfg), a); try { fs.chmodSync(authFile(cfg), 0o600); } catch {} };
const NAME = /^[a-z][a-z0-9_-]{1,31}$/, MIN_PW = 10, MAX_FAILS = 5, LOCK_MIN = 15, CODE_MIN = 10;
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => `scrypt$${salt}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const userDir = (cfg, name) => path.join(dir(cfg), name);
export const listUsers = (cfg) => load(cfg).users;

// @skill users.verify: Check a password (constant-time). 5 wrong tries lock the account for 15 minutes.
export function verify(cfg, name, pw) {
  const a = loadAuth(cfg), f = a.fails[name] || { n: 0 };
  if (!a.hashes[name]) { hash(String(pw)); throw new Error('Unknown user or wrong password.'); } // same work either way: no telling which names exist
  if (f.until && Date.now() < f.until) throw new Error(`Locked after too many wrong passwords. Try again after ${new Date(f.until).toLocaleTimeString()}.`);
  const [, salt, want] = a.hashes[name].split('$'), got = hash(String(pw), salt).split('$')[2];
  if (crypto.timingSafeEqual(Buffer.from(got, 'hex'), Buffer.from(want, 'hex'))) { delete a.fails[name]; saveAuth(cfg, a); return true; }
  f.n++; if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MIN * 60e3; f.n = 0; } a.fails[name] = f; saveAuth(cfg, a);
  throw new Error('Unknown user or wrong password.');
}

// @skill users.add: Add a user with their own memory. The first user becomes the owner; after that only an owner can add people. | uses: users.verify, users.files
export function addUser(cfg, name, pw, { display, owner, actor } = {}) {
  const db = load(cfg), first = !Object.keys(db.users).length;
  if (!NAME.test(name)) throw new Error('Usernames: 2-32 characters, lowercase letters, digits, - or _, starting with a letter.');
  if (db.users[name]) throw new Error(`${name} already exists.`);
  if (String(pw).length < MIN_PW) throw new Error(`Passwords need at least ${MIN_PW} characters.`);
  if (!first) { if (!actor || db.users[actor.name]?.role !== 'owner') throw new Error('Only an owner can add users.'); verify(cfg, actor.name, actor.password); }
  db.users[name] = { display: display || name, role: first || owner ? 'owner' : 'member', channels: [], created: today() };
  writeJson(usersFile(cfg), db);
  const a = loadAuth(cfg); a.hashes[name] = hash(String(pw)); saveAuth(cfg, a);
  fs.mkdirSync(userDir(cfg, name), { recursive: true });
  writeFiles(cfg);
  return db.users[name];
}

export function setPassword(cfg, name, oldPw, newPw) {
  verify(cfg, name, oldPw);
  if (String(newPw).length < MIN_PW) throw new Error(`Passwords need at least ${MIN_PW} characters.`);
  const a = loadAuth(cfg); a.hashes[name] = hash(String(newPw)); saveAuth(cfg, a);
}

// @skill users.link: After the password check, a one-time 6-digit code (10 minutes) the user sends to the bot as "/link 123456". Passwords never go through chat. | uses: users.verify
export function linkCode(cfg, name, pw) {
  verify(cfg, name, pw);
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), a = loadAuth(cfg);
  a.links[name] = { code: sha(code), until: Date.now() + CODE_MIN * 60e3 }; saveAuth(cfg, a);
  return code;
}

// @skill users.claim: Bind a chat identity (platform:sender) to the user whose code it is. 5 wrong codes from one chat block it for 10 minutes. | uses: users.files
export function claim(cfg, code, channel) {
  const a = loadAuth(cfg), cf = a.claimFails[channel] || { n: 0 };
  if (cf.until && Date.now() < cf.until) throw new Error('Too many wrong codes from this chat. Wait 10 minutes.');
  const name = Object.keys(a.links).find((n) => a.links[n].code === sha(code) && Date.now() < a.links[n].until);
  if (!name) { cf.n++; if (cf.n >= 5) { cf.until = Date.now() + CODE_MIN * 60e3; cf.n = 0; } a.claimFails[channel] = cf; saveAuth(cfg, a); throw new Error('That code is wrong or expired.'); }
  delete a.links[name]; delete a.claimFails[channel]; saveAuth(cfg, a);
  const db = load(cfg);
  for (const u of Object.values(db.users)) u.channels = u.channels.filter((c) => c !== channel); // one chat = one user
  db.users[name].channels.push(channel); writeJson(usersFile(cfg), db); writeFiles(cfg);
  return name;
}

export const whois = (cfg, channel) => Object.entries(load(cfg).users).find(([, u]) => u.channels.includes(channel))?.[0] || null;

// @skill users.bridge: Share your memory with another user: r (their recall can use your past cases), rw (they can also record into your memory), optionally only some topic groups. Needs your password. | uses: users.verify, users.files
export function grant(cfg, from, pw, to, perm, groups = ['*']) {
  if (!['r', 'rw'].includes(perm)) throw new Error('Permission is r or rw.');
  const db = load(cfg); if (!db.users[to]) throw new Error(`No user ${to}.`); if (from === to) throw new Error('That is you.');
  verify(cfg, from, pw);
  const b = readJson(bridgeFile(cfg), []).filter((x) => !(x.from === from && x.to === to));
  b.push({ from, to, perm, groups, since: today() }); writeJson(bridgeFile(cfg), b); writeFiles(cfg);
}
export function revoke(cfg, from, pw, to) {
  verify(cfg, from, pw);
  writeJson(bridgeFile(cfg), readJson(bridgeFile(cfg), []).filter((x) => !(x.from === from && x.to === to))); writeFiles(cfg);
}
export const bridgesTo = (cfg, to) => readJson(bridgeFile(cfg), []).filter((b) => b.to === to);
export const canWrite = (cfg, owner, writer) => owner === writer || readJson(bridgeFile(cfg), []).some((b) => b.from === owner && b.to === writer && b.perm === 'rw');

// @skill users.files: userid.md per user (profile only: never a password or hash) and userbridge.md (who shares what with whom).
// Everything below "## About me" in a userid.md is the user's own and survives regeneration.
export function writeFiles(cfg) {
  const db = load(cfg), b = readJson(bridgeFile(cfg), []);
  for (const [name, u] of Object.entries(db.users)) {
    const f = path.join(userDir(cfg, name), 'userid.md'), mine = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/^## About me\s*$/m)[1] : null;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `# ${u.display} (${name})\n\n- **Role:** ${u.role}\n- **Since:** ${u.created}\n- **Linked chats:** ${u.channels.join(', ') || 'none yet (user link ${name}, then send /link <code>)'}\n- **Memory:** anansi/users/${name}/ (private unless bridged)\n- **Shares with:** ${b.filter((x) => x.from === name).map((x) => `${x.to} (${x.perm}${x.groups.includes('*') ? '' : ': ' + x.groups.join(', ')})`).join(', ') || 'nobody'}\n- **Can use memory of:** ${b.filter((x) => x.to === name).map((x) => `${x.from} (${x.perm}${x.groups.includes('*') ? '' : ': ' + x.groups.join(', ')})`).join(', ') || 'nobody'}\n\n## About me\n${mine ?? '\n(Preferences, tone, what the agent should know about you. Yours to edit.)\n'}`);
  }
  fs.writeFileSync(ws(cfg, 'anansi', 'userbridge.md'), `# userbridge (generated; change it with \`consumer.mjs bridge grant|revoke\`, which asks the sharer's password)\n\nr = the other user's recall can use your past cases. rw = they can also record into your memory.\n\n| Shared by | With | Permission | Groups | Since |\n|---|---|---|---|---|\n${b.map((x) => `| ${x.from} | ${x.to} | ${x.perm} | ${x.groups.join(', ')} | ${x.since} |`).join('\n') || '| (nobody shares yet) | | | | |'}\n`);
}
