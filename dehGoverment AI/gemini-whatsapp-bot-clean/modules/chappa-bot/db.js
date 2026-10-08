let Database;
try {
  Database = require('better-sqlite3');
} catch (e) {
  try {
    Database = require('C:/Users/shaki/Desktop/chappa-app/node_modules/better-sqlite3');
  } catch (e2) {
    console.warn('[Chappa DB] SQLite not available, running in memory mock mode.');
    Database = class { exec() {} prepare() { return { all: () => [], get: () => null, run: () => ({ changes: 0 }) }; } };
  }
}
const path = require('path');

class HistoryDB {
  constructor(dbPath) {
    this.db = new Database(dbPath || path.join(__dirname, 'chappa.db'));
    this.init();
  }

  init() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        tool_id TEXT NOT NULL,
        command_id TEXT NOT NULL,
        command_label TEXT,
        binary TEXT NOT NULL,
        args_json TEXT NOT NULL,
        field_values_json TEXT NOT NULL,
        full_command_str TEXT NOT NULL,
        danger_level TEXT NOT NULL,
        requires_sudo INTEGER NOT NULL,
        exit_code INTEGER,
        stdout TEXT,
        stderr TEXT,
        start_time INTEGER NOT NULL,
        end_time INTEGER,
        duration_ms INTEGER,
        user_account TEXT DEFAULT 'local-operator'
      );

      CREATE INDEX IF NOT EXISTS idx_runs_start_time ON runs(start_time DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_tool_id ON runs(tool_id);

      CREATE TABLE IF NOT EXISTS saved_actions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        tool_id TEXT NOT NULL,
        command_id TEXT NOT NULL,
        field_values_json TEXT NOT NULL,
        cwd TEXT DEFAULT '~',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS custom_chains (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        commands_json TEXT NOT NULL,
        compiled_command TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  insertRun(run) {
    const stmt = this.db.prepare(`
      INSERT INTO runs (
        id, tool_id, command_id, command_label, binary, args_json,
        field_values_json, full_command_str, danger_level, requires_sudo,
        exit_code, stdout, stderr, start_time, end_time, duration_ms, user_account
      ) VALUES (
        @id, @tool_id, @command_id, @command_label, @binary, @args_json,
        @field_values_json, @full_command_str, @danger_level, @requires_sudo,
        @exit_code, @stdout, @stderr, @start_time, @end_time, @duration_ms, @user_account
      )
    `);

    stmt.run({
      id: run.id,
      tool_id: run.tool_id,
      command_id: run.command_id,
      command_label: run.command_label || '',
      binary: run.binary,
      args_json: JSON.stringify(run.args || []),
      field_values_json: JSON.stringify(run.field_values || {}),
      full_command_str: run.full_command_str || '',
      danger_level: run.danger_level || 'low',
      requires_sudo: run.requires_sudo ? 1 : 0,
      exit_code: run.exit_code !== undefined ? run.exit_code : null,
      stdout: run.stdout || '',
      stderr: run.stderr || '',
      start_time: run.start_time,
      end_time: run.end_time || null,
      duration_ms: run.duration_ms || null,
      user_account: run.user_account || 'local-operator'
    });
  }

  updateRun(id, updateData) {
    const stmt = this.db.prepare(`
      UPDATE runs SET
        exit_code = @exit_code,
        stdout = @stdout,
        stderr = @stderr,
        end_time = @end_time,
        duration_ms = @duration_ms
      WHERE id = @id
    `);

    stmt.run({
      id,
      exit_code: updateData.exit_code,
      stdout: updateData.stdout || '',
      stderr: updateData.stderr || '',
      end_time: updateData.end_time,
      duration_ms: updateData.duration_ms
    });
  }

  getRecentRuns(limit = 50) {
    const stmt = this.db.prepare(`SELECT * FROM runs ORDER BY start_time DESC LIMIT ?`);
    const rows = stmt.all(limit);
    return rows.map(r => ({
      ...r,
      args: JSON.parse(r.args_json || '[]'),
      field_values: JSON.parse(r.field_values_json || '{}'),
      requires_sudo: Boolean(r.requires_sudo)
    }));
  }

  getAuditLogs(filter = {}) {
    let query = `SELECT id, tool_id, command_id, command_label, binary, full_command_str, danger_level, requires_sudo, exit_code, start_time, duration_ms, user_account FROM runs WHERE 1=1`;
    const params = [];

    if (filter.tool_id) {
      query += ` AND tool_id = ?`;
      params.push(filter.tool_id);
    }
    if (filter.user_account) {
      query += ` AND user_account = ?`;
      params.push(filter.user_account);
    }
    if (filter.since) {
      query += ` AND start_time >= ?`;
      params.push(filter.since);
    }

    query += ` ORDER BY start_time DESC LIMIT 200`;
    return this.db.prepare(query).all(...params);
  }

  saveAction(action) {
    const stmt = this.db.prepare(`
      INSERT INTO saved_actions (id, name, tool_id, command_id, field_values_json, cwd, created_at)
      VALUES (@id, @name, @tool_id, @command_id, @field_values_json, @cwd, @created_at)
    `);
    stmt.run({
      id: action.id,
      name: action.name,
      tool_id: action.tool_id,
      command_id: action.command_id,
      field_values_json: JSON.stringify(action.field_values || {}),
      cwd: action.cwd || '~',
      created_at: action.created_at || Date.now()
    });
  }

  getSavedActions() {
    const rows = this.db.prepare(`SELECT * FROM saved_actions ORDER BY created_at DESC`).all();
    return rows.map(r => ({
      ...r,
      field_values: JSON.parse(r.field_values_json || '{}')
    }));
  }

  deleteSavedAction(id) {
    this.db.prepare(`DELETE FROM saved_actions WHERE id = ?`).run(id);
  }

  saveChain(chain) {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO custom_chains (id, name, category, commands_json, compiled_command, created_at)
      VALUES (@id, @name, @category, @commands_json, @compiled_command, @created_at)
    `);
    stmt.run({
      id: chain.id,
      name: chain.name,
      category: chain.category || 'Custom',
      commands_json: JSON.stringify(chain.commands || []),
      compiled_command: chain.compiled_command,
      created_at: chain.created_at || Date.now()
    });
  }

  getChains() {
    const rows = this.db.prepare(`SELECT * FROM custom_chains ORDER BY created_at DESC`).all();
    return rows.map(r => ({
      ...r,
      commands: JSON.parse(r.commands_json || '[]')
    }));
  }

  deleteChain(id) {
    this.db.prepare(`DELETE FROM custom_chains WHERE id = ?`).run(id);
  }
}

module.exports = { HistoryDB };
