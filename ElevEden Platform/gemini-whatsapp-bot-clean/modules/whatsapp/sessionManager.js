/**
 * ==============================================================================
 * WHATSAPP RESILIENT SESSION MANAGER (Stage 1A Upgrade 1)
 * ==============================================================================
 * Implements bulletproof session persistence, classified disconnect recovery,
 * exponential backoff + jitter, heartbeat watchdog, periodic session backup,
 * and outbound message queueing with anti-ban humanized pacing.
 */

const fs = require('fs');
const path = require('path');

function safeCopyDir(src, dest) {
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (['lockfile', 'DevToolsActivePort', 'SingletonLock', 'Sessions', 'Crashpad', 'BrowserMetrics-spare.pma'].includes(entry.name)) {
      continue;
    }
    if (entry.isDirectory()) {
      safeCopyDir(srcPath, destPath);
    } else {
      try {
        fs.copyFileSync(srcPath, destPath);
      } catch (err) {
        // Skip transient locked files on Windows
      }
    }
  }
}

class WhatsAppSessionManager {
  constructor(options = {}) {
    this.sessionFolder = options.sessionFolder || path.join(__dirname, '..', '..', 'sessions', 'default');
    this.backupBaseDir = options.backupBaseDir || path.join(__dirname, '..', '..', 'sessions_backup');
    this.clientId = options.clientId || 'default';
    this.logger = options.logger || console.log;
    this.guiLog = options.guiLog || console.log;
    this.io = options.io || null;

    // Reconnection state
    this.reconnectAttempts = 0;
    this.maxReconnectBackoff = 60000; // 60s max
    this.baseBackoff = 2000; // 2s base
    this.isReconnecting = false;
    this.status = 'initializing'; // 'connected', 'reconnecting', 'needs_qr', 'banned'

    // Watchdog
    this.heartbeatIntervalMs = 45000; // 45s
    this.watchdogTimer = null;
    this.missedHeartbeats = 0;

    // Outbound message queue (while temporarily disconnected)
    this.messageQueue = [];
    this.queueMaxAgeMs = 5 * 60 * 1000; // 5 mins max age (drop stale replies)

    // Deduplication cache
    this.seenMessageIds = new Set();
    this.maxSeenCache = 1000;

    // Periodic backup daemon (every 4 hours)
    this.backupIntervalMs = 4 * 60 * 60 * 1000;
    this.backupTimer = null;
  }

  /**
   * Classify disconnect reason to determine exact recovery action
   */
  classifyDisconnect(reason) {
    const r = String(reason || '').toUpperCase();

    if (r.includes('LOGOUT') || r.includes('UNPAIRED') || r.includes('DEVICE_REMOVED')) {
      return {
        action: 'STOP',
        status: 'needs_qr',
        alert: true,
        description: 'Session logged out from phone. Manual QR re-scan required.'
      };
    }

    if (r.includes('BANNED') || r.includes('SUSPENDED')) {
      return {
        action: 'STOP',
        status: 'banned',
        alert: true,
        description: 'CRITICAL: Account flagged or banned. Halt reconnect immediately.'
      };
    }

    if (r.includes('STREAM_REPLACED') || r.includes('CONFLICT')) {
      return {
        action: 'ALERT_AND_WAIT',
        status: 'stream_replaced',
        alert: true,
        description: 'Session opened elsewhere or replaced by another active login.'
      };
    }

    // Default network drop / socket timeout / browser navigation crash
    return {
      action: 'RECONNECT',
      status: 'reconnecting',
      alert: false,
      description: 'Temporary connection drop, socket timeout, or sleep/wake cycle.'
    };
  }

  /**
   * Calculate exponential backoff with randomized jitter
   */
  getNextBackoffMs() {
    this.reconnectAttempts++;
    // Exponential: 2s, 4s, 8s, 16s, 32s, capped at 60s
    const exp = Math.min(this.maxReconnectBackoff, this.baseBackoff * Math.pow(2, this.reconnectAttempts - 1));
    // Add 10-25% randomized jitter to avoid thundering herd
    const jitter = Math.floor(Math.random() * (exp * 0.25));
    return exp + jitter;
  }

  resetBackoff() {
    this.reconnectAttempts = 0;
    this.isReconnecting = false;
    this.status = 'connected';
    this.missedHeartbeats = 0;
  }

  /**
   * Watchdog Heartbeat
   * Verifies socket is alive and can send presence updates
   */
  startWatchdog(client, onStaleConnection) {
    this.stopWatchdog();

    this.watchdogTimer = setInterval(async () => {
      if (!client || this.status !== 'connected') return;

      try {
        let isAlive = false;
        if (client.pupPage && !client.pupPage.isClosed()) {
          // Fast local browser page responsiveness check
          isAlive = await Promise.race([
            client.pupPage.evaluate(() => typeof window.Store !== 'undefined').catch(() => false),
            new Promise(resolve => setTimeout(() => resolve(false), 8000))
          ]);
        }
        if (!isAlive && typeof client.sendPresenceAvailable === 'function') {
          await Promise.race([
            client.sendPresenceAvailable(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Heartbeat timeout')), 12000))
          ]);
          isAlive = true;
        }
        if (isAlive) {
          this.missedHeartbeats = 0;
        } else {
          throw new Error('Page or Store not responding');
        }
      } catch (err) {
        this.missedHeartbeats++;
        this.logger(`[Watchdog] Heartbeat ping failed (${this.missedHeartbeats}/3): ${err.message}`);

        if (this.missedHeartbeats >= 3) {
          this.guiLog('⚠️ WhatsApp socket unresponsive for 135s. Forcing clean reconnection...', '#ffcc00');
          this.stopWatchdog();
          this.missedHeartbeats = 0;
          this.status = 'reconnecting';
          if (typeof onStaleConnection === 'function') {
            onStaleConnection();
          }
        }
      }
    }, this.heartbeatIntervalMs);
  }

  stopWatchdog() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  /**
   * Periodic Session Backup
   * Copies active session user-data directory to sessions_backup
   */
  startBackupDaemon() {
    this.stopBackupDaemon();
    // Run initial backup after 2 minutes, then every 4 hours
    setTimeout(() => this.createSessionBackup(), 2 * 60 * 1000);
    this.backupTimer = setInterval(() => this.createSessionBackup(), this.backupIntervalMs);
  }

  stopBackupDaemon() {
    if (this.backupTimer) {
      clearInterval(this.backupTimer);
      this.backupTimer = null;
    }
  }

  createSessionBackup() {
    if (!fs.existsSync(this.sessionFolder)) return;

    try {
      const targetDir = path.join(this.backupBaseDir, `${this.clientId}_${Date.now()}`);
      if (!fs.existsSync(this.backupBaseDir)) fs.mkdirSync(this.backupBaseDir, { recursive: true });

      // Copy directory recursively using safeCopyDir to prevent Windows EBUSY/EPIPE
      safeCopyDir(this.sessionFolder, targetDir);
      this.logger(`[Backup] WhatsApp session preserved to: ${path.basename(targetDir)}`);

      // Rotate old backups (keep last 5)
      this.pruneOldBackups();
    } catch (e) {
      this.logger(`[Backup Error] Failed to backup session: ${e.message}`);
    }
  }

  pruneOldBackups() {
    try {
      if (!fs.existsSync(this.backupBaseDir)) return;
      const items = fs.readdirSync(this.backupBaseDir)
        .filter(d => d.startsWith(`${this.clientId}_`))
        .map(d => ({ name: d, time: fs.statSync(path.join(this.backupBaseDir, d)).mtimeMs }))
        .sort((a, b) => b.time - a.time);

      // Remove items beyond 5
      if (items.length > 5) {
        items.slice(5).forEach(old => {
          const p = path.join(this.backupBaseDir, old.name);
          try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {}
        });
      }
    } catch (_) {}
  }

  /**
   * Outbound Message Safety Queue
   * If client disconnects temporarily, hold message for up to 5 minutes
   */
  queueOutboundMessage(chatId, text, options = {}) {
    this.messageQueue.push({
      chatId,
      text,
      options,
      timestamp: Date.now()
    });
    this.logger(`[Message Queue] Queued outbound reply to ${chatId}. Queue size: ${this.messageQueue.length}`);
  }

  async flushOutboundQueue(client) {
    if (!client || this.messageQueue.length === 0) return;

    const now = Date.now();
    const toSend = [...this.messageQueue];
    this.messageQueue = [];

    for (const item of toSend) {
      // Check if message is older than 5 minutes
      if (now - item.timestamp > this.queueMaxAgeMs) {
        this.logger(`[Message Queue] Dropped stale queued message to ${item.chatId} (age: ${Math.round((now - item.timestamp)/1000)}s)`);
        continue;
      }

      try {
        await this.humanizedSend(client, item.chatId, item.text);
        this.logger(`[Message Queue] Flushed queued reply to ${item.chatId}`);
      } catch (err) {
        this.logger(`[Message Queue Error] Failed to send queued message: ${err.message}`);
      }
    }
  }

  /**
   * Anti-Ban Hygiene: Humanized Typing Simulator
   * Simulates typing presence and randomized delays (1.2s - 2.8s) before dispatching
   */
  async humanizedSend(client, chatId, text) {
    if (!client) throw new Error('Client not connected');

    // 1. Simulate typing presence
    try {
      const chat = await client.getChatById(chatId);
      if (chat && typeof chat.sendStateTyping === 'function') {
        await chat.sendStateTyping();
      }
    } catch (_) {}

    // 2. Realistic reading & typing delay: 1200ms + (length * 15ms), capped at 3000ms
    const baseDelay = 1200 + Math.min(1800, (text ? text.length : 10) * 15);
    const jitter = Math.floor(Math.random() * 500);
    await new Promise(r => setTimeout(r, baseDelay + jitter));

    // 3. Send message
    return await client.sendMessage(chatId, text);
  }

  /**
   * Message Deduplication Check
   */
  isDuplicateMessage(msgId) {
    if (!msgId) return false;
    if (this.seenMessageIds.has(msgId)) return true;

    this.seenMessageIds.add(msgId);
    if (this.seenMessageIds.size > this.maxSeenCache) {
      // Prune half
      const arr = Array.from(this.seenMessageIds);
      this.seenMessageIds = new Set(arr.slice(arr.length / 2));
    }
    return false;
  }
}

module.exports = { WhatsAppSessionManager };
