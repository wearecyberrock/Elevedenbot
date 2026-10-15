// Persistence tests for database.js (scores.sqlite).
// Covers the Windows "EPERM: operation not permitted" failures seen in boot.log:
// saves must be batched, atomic, retried, and must never throw into the judge.
// Run: node tests/test_database_persistence.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SCORES_SAVE_DELAY_MS = '20';
process.env.SCORES_RETRY_DELAYS_MS = '5,5,5,5';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const modPath = require.resolve('../database.js');
const realWrite = fs.writeFileSync, realRename = fs.renameSync;

function freshDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'scores-test-')); }
function load(dbFile) {
  process.env.SCORES_DB_PATH = dbFile;
  delete require.cache[modPath];
  return require('../database.js');
}
function restoreFs() { fs.writeFileSync = realWrite; fs.renameSync = realRename; }
function eperm() { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; return e; }
async function untilClean(db, ms = 3000) {
  const t0 = Date.now();
  while (db.saveStatus().dirty && Date.now() - t0 < ms) await sleep(10);
}

async function main() {
  const quietWarn = console.warn; console.warn = () => {};

  // 1. Round trip: data survives a restart
  {
    const f = path.join(freshDir(), 'scores.sqlite');
    let db = load(f); await db.ready;
    db.logEvent('chat1', 'greeting', 1, 'ai');
    db.recordAiScore('chat1', { final_ai_score: 5, outcome: 'signed_up', quality: 4.5, summary: 'ok' }, 12);
    assert.strictEqual(db.flushSync(), true);
    db = load(f); await db.ready;
    assert.strictEqual(db.getEventSummary().total, 1);
    let rows; db.getAllOutcomes((e, r) => { rows = r; });
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].ai_score, 5);
    console.log('PASS 1 data survives a restart');
  }

  // 2. Many events are batched into very few file writes
  {
    const f = path.join(freshDir(), 'scores.sqlite');
    const db = load(f); await db.ready; await untilClean(db);
    let writes = 0;
    fs.writeFileSync = (...a) => { writes++; return realWrite(...a); };
    for (let i = 0; i < 200; i++) db.logEvent('c' + (i % 5), 'move', 1, 'ai');
    await untilClean(db); restoreFs();
    assert.ok(writes >= 1 && writes <= 3, `expected 1-3 writes for 200 events, got ${writes}`);
    assert.strictEqual(db.getEventSummary().total, 200);
    console.log(`PASS 2 200 events -> ${writes} file write(s)`);
  }

  // 3. Transient EPERM (the boot.log failure): callers never throw, data still lands on disk
  {
    const f = path.join(freshDir(), 'scores.sqlite');
    const db = load(f); await db.ready; await untilClean(db);
    let fails = 3;
    fs.renameSync = (...a) => { if (fails-- > 0) throw eperm(); return realRename(...a); };
    assert.doesNotThrow(() => db.logEvent('chatX', 'move', 1, 'ai'));
    assert.doesNotThrow(() => db.recordAiScore('chatX', { final_ai_score: 2, outcome: 'retained' }, 4));
    await untilClean(db); restoreFs();
    assert.strictEqual(db.saveStatus().dirty, false, 'should have retried until saved');
    const again = load(f); await again.ready;
    assert.strictEqual(again.getEventSummary().total, 1);
    console.log('PASS 3 transient EPERM is retried and nothing throws');
  }

  // 4. Rename onto a locked file fails forever: the direct-write fallback still saves it
  {
    const f = path.join(freshDir(), 'scores.sqlite');
    const db = load(f); await db.ready; await untilClean(db);
    fs.renameSync = () => { throw eperm(); };
    db.logEvent('chatY', 'move', 1, 'ai');
    await untilClean(db); restoreFs();
    assert.strictEqual(db.saveStatus().dirty, false);
    const again = load(f); await again.ready;
    assert.strictEqual(again.getEventSummary().total, 1);
    console.log('PASS 4 locked-rename falls back to a direct write');
  }

  // 5. Total write failure: never throws, memory keeps working, no leftover temp files
  {
    const dir = freshDir(); const f = path.join(dir, 'scores.sqlite');
    const db = load(f); await db.ready; await untilClean(db);
    fs.writeFileSync = () => { throw eperm(); };
    assert.doesNotThrow(() => db.logEvent('chatZ', 'move', 1, 'ai'));
    assert.doesNotThrow(() => db.recordHumanVerdict('chatZ', { humanScore: 10 }));
    await sleep(150);
    assert.strictEqual(db.getEventSummary().total, 1, 'memory still readable');
    let rows; db.getAllOutcomes((e, r) => { rows = r; });
    assert.strictEqual(rows[0].human_score, 10);
    restoreFs();
    assert.strictEqual(db.flushSync(), true, 'shutdown flush saves once the file is writable again');
    assert.deepStrictEqual(fs.readdirSync(dir).filter(n => n.endsWith('.tmp')), []);
    console.log('PASS 5 total failure never throws; data recovered at flush');
  }

  // 6. Corrupt file: quarantined, new database started, no crash
  {
    const dir = freshDir(); const f = path.join(dir, 'scores.sqlite');
    fs.writeFileSync(f, Buffer.from('this is not a sqlite database at all'));
    const db = load(f); await db.ready;
    assert.doesNotThrow(() => db.logEvent('c', 'move', 1, 'ai'));
    assert.ok(fs.readdirSync(dir).some(n => n.startsWith('scores.sqlite.corrupt-')), 'bad file kept for inspection');
    console.log('PASS 6 corrupt file is quarantined, not fatal');
  }

  // 7. Unreadable (locked) existing file: the original is never overwritten by an empty database
  {
    const dir = freshDir(); const f = path.join(dir, 'scores.sqlite');
    let db = load(f); await db.ready; db.logEvent('keep', 'move', 1, 'ai'); db.flushSync();
    const original = fs.readFileSync(f);
    const realRead = fs.readFileSync;
    fs.readFileSync = (p, ...r) => { if (String(p) === f) throw eperm(); return realRead(p, ...r); };
    db = load(f); await db.ready; db.logEvent('new', 'move', 1, 'ai'); db.flushSync();
    fs.readFileSync = realRead;
    assert.ok(original.equals(fs.readFileSync(f)), 'original file untouched');
    assert.ok(fs.readdirSync(dir).some(n => n.startsWith('scores.sqlite.session-')), 'wrote to a side file instead');
    console.log('PASS 7 unreadable file is never overwritten');
  }

  console.warn = quietWarn;
  console.log('ALL ACCEPTANCE TESTS PASSED!');
}

// Let pending persistence work drain before Node shuts down its WASM runtime.
main().then(() => { process.exitCode = 0; }).catch(e => { restoreFs(); console.error('FAILED:', e); process.exitCode = 1; });
