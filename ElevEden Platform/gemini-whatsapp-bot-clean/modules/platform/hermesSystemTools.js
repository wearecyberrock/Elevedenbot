'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * System Telemetry for Hermes Brain UI
 */
function getSystemInfo() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPct = Math.round((usedMem / totalMem) * 100);
  const cpus = os.cpus() || [];
  const loadAvg = os.loadavg ? os.loadavg() : [0, 0, 0];

  return {
    ok: true,
    platform: os.platform(),
    isLinux: os.platform() === 'linux',
    isWindows: os.platform() === 'win32',
    release: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    uptimeSeconds: Math.round(os.uptime()),
    processUptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    pid: process.pid,
    cwd: process.cwd(),
    repoRoot: REPO_ROOT,
    memory: {
      totalMb: Math.round(totalMem / (1024 * 1024)),
      usedMb: Math.round(usedMem / (1024 * 1024)),
      freeMb: Math.round(freeMem / (1024 * 1024)),
      percentUsed: memPct,
    },
    cpu: {
      count: cpus.length,
      model: cpus[0] ? cpus[0].model : 'Unknown',
      loadAvg1m: Math.round(loadAvg[0] * 100) / 100,
      loadAvg5m: Math.round(loadAvg[1] * 100) / 100,
      loadAvg15m: Math.round(loadAvg[2] * 100) / 100,
    },
  };
}

/**
 * Execute system terminal command (Linux bash or Windows powershell/cmd)
 */
function executeCommand(commandStr, { cwd = REPO_ROOT, timeoutMs = 25000 } = {}) {
  return new Promise((resolve) => {
    if (!commandStr || typeof commandStr !== 'string' || !commandStr.trim()) {
      return resolve({
        ok: false,
        exitCode: 1,
        stdout: '',
        stderr: 'Command string is required.',
        error: 'Command string is required.',
        durationMs: 0,
        command: String(commandStr || ''),
        shell: os.platform() === 'win32' ? 'powershell.exe' : '/bin/bash',
      });
    }

    const start = Date.now();
    const isWin = os.platform() === 'win32';
    const shell = isWin ? 'powershell.exe' : '/bin/bash';

    exec(commandStr, {
      cwd: path.resolve(REPO_ROOT, cwd || '.'),
      shell,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, PAGER: 'cat' }
    }, (error, stdout, stderr) => {
      const durationMs = Date.now() - start;
      resolve({
        ok: !error,
        exitCode: error ? (error.code || 1) : 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || (error ? error.message : '')),
        durationMs,
        command: commandStr,
        shell,
      });
    });
  });
}

/**
 * Safe File Reading within repository
 */
function readFile(relativePath, { maxBytes = 250000 } = {}) {
  try {
    const fullPath = path.resolve(REPO_ROOT, relativePath || '.');
    if (!fullPath.startsWith(REPO_ROOT) && !fullPath.startsWith('/var/log')) {
      return { ok: false, error: 'Path traversal forbidden outside repo root.' };
    }
    if (!fs.existsSync(fullPath)) {
      return { ok: false, error: 'File not found: ' + relativePath };
    }
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      return { ok: false, error: 'Target is not a file: ' + relativePath };
    }

    const content = fs.readFileSync(fullPath, 'utf8').slice(0, maxBytes);
    return {
      ok: true,
      path: relativePath,
      size: stat.size,
      mtime: stat.mtime,
      content,
      truncated: stat.size > maxBytes,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * List directory entries
 */
function listDirectory(relativePath = '.') {
  try {
    const fullPath = path.resolve(REPO_ROOT, relativePath || '.');
    if (!fullPath.startsWith(REPO_ROOT)) {
      return { ok: false, error: 'Path traversal forbidden outside repo root.' };
    }
    if (!fs.existsSync(fullPath)) {
      return { ok: false, error: 'Directory not found: ' + relativePath };
    }

    const entries = fs.readdirSync(fullPath, { withFileTypes: true });
    const items = entries.map(ent => ({
      name: ent.name,
      isDirectory: ent.isDirectory(),
      isFile: ent.isFile(),
      path: path.join(relativePath, ent.name).replace(/\\/g, '/'),
    }));

    return {
      ok: true,
      path: relativePath.replace(/\\/g, '/'),
      count: items.length,
      items,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Safe File Writing within repository
 */
function writeFile(relativePath, content = '') {
  try {
    const fullPath = path.resolve(REPO_ROOT, relativePath || '.');
    if (!fullPath.startsWith(REPO_ROOT)) {
      return { ok: false, error: 'Path traversal forbidden outside repo root.' };
    }
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, String(content), 'utf8');
    const stat = fs.statSync(fullPath);
    return {
      ok: true,
      path: relativePath.replace(/\\/g, '/'),
      bytesWritten: stat.size,
      mtime: stat.mtime,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  getSystemInfo,
  executeCommand,
  readFile,
  writeFile,
  listDirectory,
};
