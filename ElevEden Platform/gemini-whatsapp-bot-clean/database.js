const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const dbPath = path.join(__dirname, 'scores.sqlite');
let db;

async function initDB() {
  const SQL = await initSqlJs();
  db = fs.existsSync(dbPath) ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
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
  saveDB();
}

function saveDB() {
  if (!db) return;
  fs.writeFileSync(dbPath, Buffer.from(db.export()));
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

module.exports = { ready, logEvent, setOutcome, recordAiScore, recordHumanVerdict, getAllOutcomes, getEventSummary };
