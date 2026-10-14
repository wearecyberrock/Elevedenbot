const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const dbPath = process.env.SCORES_DB_PATH || path.join(__dirname, 'scores.sqlite');
let activePath = dbPath;   // normally dbPath; a side file if the original could not be read (never overwrite it)
let db;

// ---- Persistence -----------------------------------------------------------
// The whole database lives in memory (sql.js) and is exported to a single file.
// It used to be rewritten in place on every event. On Windows that failed with
// "EPERM: operation not permitted" whenever antivirus, OneDrive sync or the
// indexer touched the file between writes, and the error was thrown straight into
// the callers (the judge never finished scoring, the dashboard never refreshed).
// Now saves are batched, atomic (temp file + rename), retried, and a failed save
// never throws: the data stays safe in memory and is retried.
const SAVE_DELAY_MS = Number(process.env.SCORES_SAVE_DELAY_MS || 750);
const RETRY_DELAYS_MS = (process.env.SCORES_RETRY_DELAYS_MS || '60,200,600,1500').split(',').map(Number);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let dirty = false, saveTimer = null, saving = false, failedSaves = 0, lastWarnAt = 0, exitHooked = false;

function warnSave(e) {
  if (Date.now() - lastWarnAt < 60000) return;
  lastWarnAt = Date.now();
  console.warn(`[scores.sqlite] save failed (${e.code || e.message}). Data is safe in memory and will be retried. ` +
    `If this keeps happening, check antivirus, OneDrive/sync or Windows "Controlled folder access" for: ${activePath}`);
}

function writeAtomic(buf, direct = false) {
  if (direct) { fs.writeFileSync(activePath, buf); return; }
  const tmp = `${activePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, activePath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* nothing to clean */ }
    throw e;
  }
}

async function persist() {
  if (!db || !dirty || saving) return;
  saving = true;
  try {
    for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
      dirty = false;                       // anything logged from here on marks it dirty again
      const buf = Buffer.from(db.export());
      try {
        // last attempt falls back to a direct write in case rename onto a locked file is what fails
        writeAtomic(buf, i === RETRY_DELAYS_MS.length);
        failedSaves = 0;
        return;
      } catch (e) {
        dirty = true;
        if (i === RETRY_DELAYS_MS.length) { failedSaves++; warnSave(e); break; }
        await sleep(RETRY_DELAYS_MS[i]);
      }
    }
  } finally {
    saving = false;
    if (dirty) scheduleSave();
  }
}

function scheduleSave() {
  dirty = true;
  if (saveTimer || saving) return;
  const delay = failedSaves ? Math.min(30000, 2000 * 2 ** Math.min(failedSaves, 4)) : SAVE_DELAY_MS;
  saveTimer = setTimeout(() => { saveTimer = null; persist(); }, delay);
  if (saveTimer.unref) saveTimer.unref();   // the exit hook below flushes anything still pending
}

// Synchronous flush for shutdown. Returns true when nothing is left unsaved.
function flushSync() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!db || !dirty) return true;
  const buf = Buffer.from(db.export());
  for (const direct of [false, true]) {
    try { writeAtomic(buf, direct); dirty = false; return true; } catch (e) { if (direct) warnSave(e); }
  }
  return false;
}

function saveDB() { scheduleSave(); }

async function initDB() {
  const SQL = await initSqlJs();
  let bytes = null;
  if (fs.existsSync(dbPath)) {
    for (let i = 0; i < 5 && !bytes; i++) {
      try { bytes = fs.readFileSync(dbPath); }
      catch (e) { if (i < 4) await sleep(200); else console.warn(`[scores.sqlite] cannot read ${dbPath} (${e.code || e.message}); starting a fresh side file so the original is not overwritten.`); }
    }
    if (!bytes) activePath = `${dbPath}.session-${Date.now()}`;
  }
  try {
    db = bytes ? new SQL.Database(bytes) : new SQL.Database();
    db.exec('SELECT count(*) FROM sqlite_master');   // fails fast if the file is not a real database
  } catch (e) {
    const bad = `${dbPath}.corrupt-${Date.now()}`;
    try { fs.renameSync(dbPath, bad); console.warn(`[scores.sqlite] file was corrupt; moved to ${bad} and started a new one.`); } catch (_) { /* keep going */ }
    db = new SQL.Database();
  }
  db.run(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id TEXT,
    event_type TEXT,
    points INTEGER,
    time TEXT,
    source TEXT
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS chat_outcomes (
    chat_id TEXT PRIMARY KEY,
    ai_score INTEGER,
    human_score INTEGER,
    effective_score INTEGER,
    veto_flag BOOLEAN,
    blueprint_flag BOOLEAN
  )`);
  // Migrations: extra columns for the judge's detail (safe to re-run)
  for (const col of ['outcome TEXT', 'quality REAL', 'summary TEXT', 'updated_at TEXT', 'judged_msgs INTEGER']) {
    try { db.run(`ALTER TABLE chat_outcomes ADD COLUMN ${col}`); } catch (e) { /* already exists */ }
  }
  if (!exitHooked) { exitHooked = true; process.on('exit', flushSync); }
  saveDB();
}

function logEvent(chatId, eventType, points, source = 'ai') {
  if (!db) return;
  db.run('INSERT INTO events (chat_id, event_type, points, time, source) VALUES (?, ?, ?, ?, ?)',
    [chatId, eventType, points, new Date().toISOString(), source]);
  saveDB();
}

function getRow(chatId) {
  const stmt = db.prepare('SELECT * FROM chat_outcomes WHERE chat_id = ?');
  stmt.bind([chatId]);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return row;
}

// Human score wins when present; otherwise the AI score counts.
function effective(ai, human) { return human !== null && human !== undefined ? human : (ai || 0); }

// AI judge result. Never touches human_score / flags set by a person.
function recordAiScore(chatId, ev, judgedMsgs = 0) {
  if (!db || !ev) return;
  const row = getRow(chatId) || {};
  const human = row.human_score ?? null;
  db.run(`REPLACE INTO chat_outcomes (chat_id, ai_score, human_score, effective_score, veto_flag, blueprint_flag, outcome, quality, summary, updated_at, judged_msgs)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [chatId, ev.final_ai_score, human, effective(ev.final_ai_score, human), row.veto_flag ? 1 : 0, row.blueprint_flag ? 1 : 0,
     ev.outcome || null, ev.quality ?? null, ev.summary || null, new Date().toISOString(), judgedMsgs]);
  saveDB();
}

// Human verdict from the dashboard (receipt confirm / reject).
function recordHumanVerdict(chatId, { humanScore, veto = false, blueprint = false }) {
  if (!db) return;
  const row = getRow(chatId) || {};
  db.run(`REPLACE INTO chat_outcomes (chat_id, ai_score, human_score, effective_score, veto_flag, blueprint_flag, outcome, quality, summary, updated_at, judged_msgs)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [chatId, row.ai_score ?? null, humanScore, effective(row.ai_score, humanScore), veto ? 1 : 0, blueprint ? 1 : 0,
     row.outcome || null, row.quality ?? null, row.summary || null, new Date().toISOString(), row.judged_msgs || 0]);
  saveDB();
}

// Kept for backward compatibility with older call sites.
function setOutcome(chatId, aiScore, humanScore, effectiveScore, vetoFlag, blueprintFlag) {
  recordAiScore(chatId, { final_ai_score: aiScore });
}

function getAllOutcomes(callback) {
  if (!db) return callback(new Error('DB not init'));
  const stmt = db.prepare('SELECT * FROM chat_outcomes ORDER BY updated_at DESC');
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  callback(null, rows);
}

function getEventSummary() {
  if (!db) return { total: 0, bySource: {} };
  const res = db.exec('SELECT source, COUNT(*) FROM events GROUP BY source');
  const bySource = {};
  (res[0] ? res[0].values : []).forEach(([s, c]) => { bySource[s] = c; });
  return { total: Object.values(bySource).reduce((a, b) => a + b, 0), bySource };
}

const ready = initDB().catch(e => console.error('Failed to init sql.js db:', e.message));

function saveStatus() { return { dirty, failedSaves, path: activePath }; }

module.exports = { ready, logEvent, setOutcome, recordAiScore, recordHumanVerdict, getAllOutcomes, getEventSummary, flushSync, saveStatus };
