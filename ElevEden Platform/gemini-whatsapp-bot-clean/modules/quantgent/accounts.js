'use strict';
/**
 * Self-service trader accounts for Quantgent (separate from ElevEden's admin/client/staff logins).
 * Anyone can sign up, connect their own Deriv account by OAuth, and trade on demo for free.
 * This is how Quantgent earns: free demo for everyone, a paid "pro" plan for live trading, plus
 * Deriv's markup/affiliate on the accounts opened through us.
 *
 * We never hold money. The Deriv OAuth token is encrypted at rest and never returned to the browser.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 64);
function hash(pw) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + scrypt(pw, salt).toString('hex'); }
function verify(pw, digest) { try { const [salt, key] = String(digest).split(':'); const a = Buffer.from(key, 'hex'), b = scrypt(pw, salt); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch { return false; } }

class QuantAccounts {
  constructor({ root, secret } = {}) {
    this.dir = root || path.join(__dirname, '..', '..', 'data', 'quantgent');
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.file = path.join(this.dir, 'traders.json');
    this.users = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
    this.sessions = new Map(); // token -> { email, expires }
    this.key = this._key(secret);
  }
  _key(secret) {
    const s = secret || process.env.QUANT_SECRET;
    if (s) return crypto.createHash('sha256').update(String(s)).digest();
    const kf = path.join(this.dir, 'secret.key');
    if (fs.existsSync(kf)) return fs.readFileSync(kf);
    const k = crypto.randomBytes(32); fs.writeFileSync(kf, k, { mode: 0o600 }); return k;
  }
  _save() { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.users, null, 2), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); }
  _encrypt(text) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', this.key, iv); const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]); return iv.toString('hex') + ':' + c.getAuthTag().toString('hex') + ':' + enc.toString('hex'); }
  _decrypt(blob) { try { const [iv, tag, data] = String(blob).split(':'); const d = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'hex')); d.setAuthTag(Buffer.from(tag, 'hex')); return Buffer.concat([d.update(Buffer.from(data, 'hex')), d.final()]).toString('utf8'); } catch { return null; } }

  signup(email, password) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters');
    if (this.users[email]) throw new Error('That email already has an account');
    this.users[email] = { email, passwordHash: hash(password), plan: 'free', createdAt: Date.now(), deriv: null };
    this._save();
    return this.login(email, password);
  }
  login(email, password) {
    email = String(email || '').trim().toLowerCase();
    const u = this.users[email];
    if (!u || !verify(password, u.passwordHash)) throw new Error('Wrong email or password');
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, { email, expires: Date.now() + 7 * 24 * 3600 * 1000 });
    return { token, user: this.public(u) };
  }
  logout(token) { this.sessions.delete(token); }
  actor(token) { const s = this.sessions.get(token); if (!s || s.expires < Date.now()) { if (s) this.sessions.delete(token); return null; } return this.users[s.email] || null; }

  // Store a Deriv OAuth token (demo or real) for a user. Encrypted; never sent back to the browser.
  connectDeriv(email, { token, loginid, currency, isVirtual }) {
    const u = this.users[email]; if (!u) throw new Error('Unknown account');
    if (!/^[A-Za-z0-9_\-]{8,128}$/.test(String(token || ''))) throw new Error('That Deriv token looks invalid');
    u.deriv = { token: this._encrypt(token), loginid: String(loginid || ''), currency: String(currency || ''), isVirtual: isVirtual !== false, connectedAt: Date.now() };
    this._save();
    return this.public(u);
  }
  disconnectDeriv(email) { const u = this.users[email]; if (u) { u.deriv = null; this._save(); } }
  derivToken(email) { const u = this.users[email]; return u?.deriv ? this._decrypt(u.deriv.token) : null; }
  setPlan(email, plan) { const u = this.users[email]; if (u && ['free', 'pro'].includes(plan)) { u.plan = plan; this._save(); } return u ? this.public(u) : null; }

  public(u) { return { email: u.email, plan: u.plan, createdAt: u.createdAt, deriv: u.deriv ? { loginid: u.deriv.loginid, currency: u.deriv.currency, isVirtual: u.deriv.isVirtual, connectedAt: u.deriv.connectedAt } : null }; }
}
module.exports = { QuantAccounts, hash, verify };
