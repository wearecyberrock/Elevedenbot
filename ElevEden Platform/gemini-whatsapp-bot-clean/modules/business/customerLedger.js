'use strict';
// Customer ledger: one spreadsheet row per customer who messages a business bot.
//  - buildRows(): derived from the instance's saved chats/profiles (never a second source of truth)
//  - toCSV():     Excel/Sheets-safe CSV (formula-injection guarded) for the in-software download
//  - SheetSync:   optional push of each changed row to the owner's own webhook (Google Apps Script,
//                 Zapier, Make, n8n ...). Off until the owner configures it; data goes only there.
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');

const COLUMNS = ['phone', 'name', 'first_contact', 'last_contact', 'status', 'stage', 'need', 'messages_in', 'messages_out', 'staff_messages', 'last_customer_message', 'last_reply'];
const HEADERS = {
  phone: 'Phone', name: 'Name', first_contact: 'First contact', last_contact: 'Last contact', status: 'Status', stage: 'Stage', need: 'Current need',
  messages_in: 'Messages from customer', messages_out: 'Replies sent', staff_messages: 'Human staff messages', last_customer_message: 'Last customer message', last_reply: 'Last reply'
};
const isoDay = ms => (ms ? new Date(ms).toISOString() : '');
const clip = (t, n = 300) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const REDACT = /sk-[A-Za-z0-9_-]{12,}|\b(?:password|pin|otp|verification code)\s*(?:is|:)\s*\S+/gi;
const isOut = h => h.role === 'assistant' || h.role === 'model';

function phoneOf(chat) { return String(chat).split('@')[0].replace(/\D/g, ''); }

// state = an instance's { chats, profiles, attention }
function buildRows(state, { includeMessages = true } = {}) {
  const rows = [];
  for (const [chat, history = []] of Object.entries(state.chats || {})) {
    if (!/^\d{5,20}@(c\.us|lid)$/.test(chat) || !history.length) continue;
    const profile = state.profiles?.[chat] || {};
    const at = h => Number(h.at ?? h.time ?? 0) || 0;
    const incoming = history.filter(h => h.role === 'user');
    const out = history.filter(isOut);
    const staff = out.filter(h => h.staff || h.sender === 'staff');
    const lastIn = incoming.at(-1), lastOut = out.at(-1);
    const times = history.map(at).filter(Boolean);
    const attention = state.attention?.[chat];
    rows.push({
      phone: phoneOf(chat),
      name: clip(profile.fields?.name?.value, 80),
      first_contact: isoDay(Math.min(...(times.length ? times : [0])) || 0),
      last_contact: isoDay(Math.max(...(times.length ? times : [0])) || 0),
      status: attention ? 'Needs staff' : (staff.length && at(staff.at(-1)) >= at(lastOut || {}) ? 'Staff handling' : 'Bot handling'),
      stage: clip(profile.journey?.stage, 40),
      need: clip(profile.currentNeed, 40),
      messages_in: incoming.length,
      messages_out: out.length - staff.length,
      staff_messages: staff.length,
      last_customer_message: includeMessages ? clip((lastIn?.text || lastIn?.parts?.[0]?.text || '').replace(REDACT, '[removed]')) : '',
      last_reply: includeMessages ? clip((lastOut?.text || lastOut?.parts?.[0]?.text || '').replace(REDACT, '[removed]')) : ''
    });
  }
  return rows.sort((a, b) => (b.last_contact || '').localeCompare(a.last_contact || ''));
}
function buildRow(state, chat, opts) { return buildRows({ chats: { [chat]: state.chats?.[chat] || [] }, profiles: state.profiles, attention: state.attention }, opts)[0] || null; }

// Spreadsheet apps execute cells beginning with = + - @ (and tab/CR). Prefix an apostrophe.
function safeCell(v) {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
function toCSV(rows) {
  const esc = v => { const s = safeCell(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [COLUMNS.map(c => HEADERS[c]).join(','), ...rows.map(r => COLUMNS.map(c => esc(r[c])).join(','))].join('\r\n') + '\r\n';
}

// ---- webhook target validation (SSRF guard) -------------------------------------------------
function privateAddress(ip) {
  if (net.isIPv6(ip)) return ip === '::1' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || /^::ffff:(10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./i.test(ip);
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}
async function validateWebhookUrl(raw, { allowPrivate = false } = {}) {
  let u; try { u = new URL(String(raw)); } catch { throw new Error('Enter the full https:// web address of your sheet script'); }
  if (u.protocol !== 'https:' && !(allowPrivate && u.protocol === 'http:')) throw new Error('The sheet address must start with https://');
  if (u.username || u.password) throw new Error('Do not put a username or password in the address');
  if (!allowPrivate) {
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw new Error('That address could not be found'); })).map(a => a.address);
    if (addrs.some(privateAddress)) throw new Error('That address points to a private network and cannot be used');
  }
  return u.toString();
}

class SheetSync {
  constructor({ fetchImpl = globalThis.fetch, allowPrivate = false, delayMs = 2500, timeoutMs = 10000, retryDelaysMs = [5000, 30000, 120000, 600000] } = {}) {
    Object.assign(this, { fetchImpl, allowPrivate, delayMs, timeoutMs, retryDelaysMs });
    this.timers = new Map();
  }
  settings(entry) { return entry.config.sheet || {}; }
  enabled(entry) { const s = this.settings(entry); return !!(s.enabled && s.webhookUrl); }
  // Mark a customer as changed; the row is sent once things settle (burst of messages -> one update).
  touch(entry, chat) {
    if (!this.enabled(entry)) return;
    const key = entry.config.id + '\0' + chat;
    clearTimeout(this.timers.get(key));
    const timer = setTimeout(() => { this.timers.delete(key); this.send(entry, chat).catch(() => {}); }, this.delayMs);
    timer.unref?.();
    this.timers.set(key, timer);
  }
  async send(entry, chat, attempt = 0) {
    if (!this.enabled(entry)) return { skipped: true };
    const s = this.settings(entry);
    const row = buildRow(entry.state, chat, { includeMessages: s.includeMessages !== false });
    if (!row) return { skipped: true };
    const status = entry.state.sheetStatus ||= {};
    try {
      const url = await validateWebhookUrl(s.webhookUrl, { allowPrivate: this.allowPrivate });
      const res = await this.fetchImpl(url, {
        method: 'POST', redirect: 'follow', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({ event: 'upsert_customer', business: entry.config.label, businessId: entry.config.id, secret: s.secret || undefined, columns: COLUMNS.map(c => HEADERS[c]), key: row.phone, row: COLUMNS.map(c => row[c]), record: row, sentAt: new Date().toISOString() })
      });
      if (!res.ok) throw new Error('Sheet script answered ' + res.status);
      status.lastSyncAt = Date.now(); status.lastError = null; status.count = (status.count || 0) + 1;
      return { ok: true };
    } catch (error) {
      status.lastError = clip(error.message, 200); status.lastErrorAt = Date.now();
      const wait = this.retryDelaysMs[attempt];
      if (wait != null) { const t = setTimeout(() => this.send(entry, chat, attempt + 1).catch(() => {}), wait); t.unref?.(); }
      return { ok: false, error: status.lastError };
    }
  }
  // Push every customer (first connection of a sheet, or manual "Sync all").
  async syncAll(entry, { pauseMs = 150 } = {}) {
    let sent = 0, failed = 0;
    for (const chat of Object.keys(entry.state.chats || {})) {
      if (!buildRow(entry.state, chat)) continue;
      const r = await this.send(entry, chat, this.retryDelaysMs.length); // no background retries during a bulk run
      r.ok ? sent++ : failed++;
      if (pauseMs) await new Promise(r2 => setTimeout(r2, pauseMs));
    }
    return { sent, failed };
  }
  stop() { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }
}

// Keep a plain CSV on disk beside the instance so it can be opened in Excel at any time.
function writeCsvFile(dir, rows) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'customers.csv');
  fs.writeFileSync(file + '.tmp', toCSV(rows), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
  return file;
}

const APPS_SCRIPT = `// Paste into Extensions > Apps Script of your Google Sheet, then Deploy > New deployment > Web app
// (Execute as: Me, Who has access: Anyone). Paste the web app URL into the bot's "Customer sheet" box.
const SECRET = 'PUT-THE-SAME-SECRET-YOU-TYPE-IN-THE-DASHBOARD';
function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  if (SECRET && d.secret !== SECRET) return ContentService.createTextOutput('forbidden');
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(d.business) || SpreadsheetApp.getActiveSpreadsheet().insertSheet(d.business);
  if (sh.getLastRow() === 0) sh.appendRow(d.columns);
  const keys = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().flat().map(String) : [];
  const at = keys.indexOf(String(d.key));
  if (at === -1) sh.appendRow(d.row); else sh.getRange(at + 2, 1, 1, d.row.length).setValues([d.row]);
  return ContentService.createTextOutput('ok');
}`;

module.exports = { COLUMNS, HEADERS, buildRows, buildRow, toCSV, safeCell, SheetSync, validateWebhookUrl, writeCsvFile, APPS_SCRIPT };
