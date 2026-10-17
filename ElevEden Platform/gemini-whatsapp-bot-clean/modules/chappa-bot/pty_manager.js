const { spawn } = require('child_process');
const path = require('path');

class PtyManager {
  constructor(io, { authorizeSocket } = {}) {
    this.io = io;
    // Trusted server identity only; never use client-supplied handshake claims.
    this.authorizeSocket = authorizeSocket || ((socket) => socket.request.actor.role === 'admin');
    this.outputRoom = `chappa-pty:${require('crypto').randomUUID()}`;
    this.outputSockets = new Set();
    this.process = null;
    this.historyBuffer = '';
    this.maxHistoryLength = 100000; // 100KB history buffer
    
    // Dynamically resolve real WSL path to pty_bridge.py
    const localBridge = path.join(__dirname, 'pty_bridge.py');
    let wslBridge = localBridge.replace(/\\/g, '/');
    if (/^[A-Za-z]:\//.test(wslBridge)) {
      wslBridge = `/mnt/${wslBridge[0].toLowerCase()}/${wslBridge.slice(3)}`;
    }
    this.bridgePath = wslBridge;

    this.currentCwd = process.platform==='win32'?'~':require('./runtime').root();
    this.cols = 100;
    this.rows = 28;
    this.isStarting = false;

    // Constructing the UI/server is read-only; start a shell only on explicit input/restart.
    this.bindSocketEvents();
  }

  start(cwd = null) {
    if (this.isStarting || this.closed) return;
    clearTimeout(this.restartTimer);
    this.isStarting = true;

    if (this.process) {
      try {
        this.process.kill('SIGTERM');
      } catch (e) {}
      this.process = null;
    }

    if (cwd) this.currentCwd = cwd;

    // Resolve WSL path if needed
    let wslCwd = this.currentCwd;
    if (/^[a-z]:[\\/]/i.test(wslCwd)) {
      wslCwd = '/mnt/' + wslCwd[0].toLowerCase() + '/' + wslCwd.slice(3).replace(/\\/g, '/');
    }

    const bridgeArgs = [this.bridgePath, wslCwd, String(this.cols), String(this.rows)];
    const command = process.platform === 'win32' ? 'wsl' : 'python3';
    if(process.platform==='win32')bridgeArgs[1]=require('./desktop').toWsl(wslCwd,require('./runtime').wsl());
    const args = process.platform === 'win32' ? ['--distribution',require('./runtime').wsl().distro,'--', 'python3', ...bridgeArgs] : bridgeArgs;

    try {
      const child = spawn(command, args, {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.process = child;
      child.stdout.on('data', (chunk) => {
        const str = chunk.toString('utf8');
        this.historyBuffer += str;
        if (this.historyBuffer.length > this.maxHistoryLength) {
          this.historyBuffer = this.historyBuffer.slice(-this.maxHistoryLength);
        }
        this.emitOutput(str);
      });

      child.stderr.on('data', (chunk) => {
        const str = chunk.toString('utf8');
        this.historyBuffer += str;
        this.emitOutput(str);
      });

      child.on('close', (code) => {
        if(this.process!==child||this.closed)return;
        this.process = null;
        this.isStarting = false;
        this.crashCount = (this.crashCount || 0) + 1;
        if (this.crashCount >= 3) {
          console.warn(`[PtyManager] WSL PTY exited repeatedly (code ${code}). Auto-restart paused to conserve laptop CPU.`);
          return;
        }
        console.log(`[PtyManager] Ubuntu shell session ended (code ${code}). Retrying in 10s...`);
        this.restartTimer=setTimeout(() => this.start(), 10000);
      });

      child.on('error', (err) => {
        if(this.process!==child)return;
        console.error('[PtyManager] Failed to spawn WSL PTY:', err);
        this.process = null;
        this.isStarting = false;
      });

      console.log(`[PtyManager] Real Ubuntu WSL PTY shell started in ${wslCwd}`);
    } catch (err) {
      console.error('[PtyManager] Spawn error:', err);
    } finally {
      this.isStarting = false;
    }
  }

  close() {
    this.closed=true;clearTimeout(this.restartTimer);
    const child=this.process;this.process=null;if(child)try{child.kill('SIGTERM');}catch{}
  }

  isAuthorized(socket) {
    const actor = socket.request && socket.request.actor;
    if (!actor || actor.enabled === false || this.closed) return false;
    try { return this.authorizeSocket(socket) === true; } catch { return false; }
  }

  emitOutput(data) {
    // Recheck before each delivery, so revoked sockets cannot retain shell access.
    for (const socket of this.outputSockets) {
      if (!this.isAuthorized(socket)) {
        socket.leave(this.outputRoom);
        this.outputSockets.delete(socket);
        continue;
      }
      // Target individual authorized members rather than trusting stale room membership.
      socket.emit('pty_output', data);
    }
  }

  write(data) {
    if (typeof data !== 'string' || !data || this.closed) return;
    if (!this.process) this.start();
    if (this.process && this.process.stdin && !this.process.stdin.destroyed) {
      try {
        this.process.stdin.write(data);
      } catch (e) {
        console.error('[PtyManager] Write error:', e);
      }
    }
  }

  resize(cols, rows) {
    this.cols = cols || 100;
    this.rows = rows || 28;
    if (this.process && this.process.stdin && !this.process.stdin.destroyed) {
      try {
        this.process.stdin.write(`\x00RESIZE:${this.cols}:${this.rows}\x00`);
      } catch (e) {}
    }
  }

  restart(cwd = null) {
    this.historyBuffer = '';
    this.start(cwd);
    this.emitOutput('\x1b[2J\x1b[H\x1b[32m[Ubuntu Terminal Session Restarted]\x1b[0m\r\n');
  }

  bindSocketEvents() {
    this.io.on('connection', (socket) => {
      if (!this.isAuthorized(socket)) return;
      socket.join(this.outputRoom);
      this.outputSockets.add(socket);
      socket.on('disconnect', () => this.outputSockets.delete(socket));
      // Send existing history so newly connected / refreshed client sees terminal state immediately
      if (this.historyBuffer) {
        socket.emit('pty_history', this.historyBuffer);
      }

      socket.on('pty_input', (data) => {
        if (!this.isAuthorized(socket)) return;
        this.write(data);
      });

      socket.on('pty_resize', ({ cols, rows } = {}) => {
        if (!this.isAuthorized(socket)) return;
        this.resize(cols, rows);
      });

      socket.on('pty_restart', (data) => {
        if (!this.isAuthorized(socket)) return;
        const cwd = data && data.cwd ? data.cwd : null;
        this.restart(cwd);
      });
    });
  }
}

module.exports = PtyManager;
