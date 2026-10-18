'use strict';
/**
 * ============================================================================
 * ElevEden Persistent 24/7 Background Job Scheduler & Lease Lock
 * ============================================================================
 * Responsibilities:
 * - Persistent job scheduling across VPS reboots, restarts, and crashes.
 * - Single-worker concurrency lease locking (`data/scheduler/lease.lock`)
 *   to prevent duplicate workers and duplicate job executions.
 * - Persistent execution telemetry (`data/scheduler/jobs.state.json`).
 * - Built-in harmless heartbeat job testing Eden + Hermes connectivity.
 * - Graceful shutdown and clean lock release.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { checkHermesHealth, redactSecrets } = require('./hermesAdapter');

const DATA_DIR = path.resolve(__dirname, '../../data/scheduler');
const STATE_FILE = path.join(DATA_DIR, 'jobs.state.json');
const LOCK_FILE = path.join(DATA_DIR, 'lease.lock');
const LEASE_TTL_MS = 15000; // 15 seconds lease
const LEASE_REFRESH_MS = 5000; // refresh lease every 5s

// In-memory registry of configured jobs
const jobsRegistry = new Map();
let schedulerInterval = null;
let leaseTimer = null;
let isCurrentLeader = false;
let isStopping = false;

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[HermesScheduler] Warning: Failed to create data dir:', err.message);
  }
}

function loadPersistedState() {
  ensureDataDir();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[HermesScheduler] Could not read persisted state:', e.message);
  }
  return {};
}

function savePersistedState(state) {
  ensureDataDir();
  try {
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) {
    console.warn('[HermesScheduler] Failed to write state file:', e.message);
  }
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/**
 * Attempts to acquire or renew the concurrency lease lock.
 * Prevents multiple workers/threads from running jobs concurrently.
 */
function tryAcquireOrRenewLease() {
  ensureDataDir();
  const now = Date.now();
  const leaseInfo = {
    pid: process.pid,
    hostname: os.hostname(),
    acquiredAt: now,
    heartbeatAt: now,
    ttlMs: LEASE_TTL_MS
  };

  try {
    if (fs.existsSync(LOCK_FILE)) {
      const existing = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
      const isOurs = existing.pid === process.pid && existing.hostname === os.hostname();
      const isSameHost = existing.hostname === os.hostname();
      const isDeadProcess = isSameHost && existing.pid && !isPidAlive(existing.pid);
      const isExpired = (now - Number(existing.heartbeatAt || 0)) > LEASE_TTL_MS;

      // If held by another active running process and not expired, we are not the leader
      if (!isOurs && !isExpired && !isDeadProcess) {
        isCurrentLeader = false;
        return false;
      }
    }

    // Write / renew lock
    fs.writeFileSync(LOCK_FILE, JSON.stringify(leaseInfo, null, 2), 'utf8');
    isCurrentLeader = true;
    return true;
  } catch (err) {
    isCurrentLeader = false;
    return false;
  }
}

function releaseLease() {
  try {
    if (fs.existsSync(LOCK_FILE)) {
      const existing = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
      if (existing.pid === process.pid && existing.hostname === os.hostname()) {
        fs.unlinkSync(LOCK_FILE);
      }
    }
  } catch {}
  isCurrentLeader = false;
}

/**
 * Registers a background job.
 * @param {Object} job
 * @param {string} job.id - Unique identifier
 * @param {string} job.name - Human-readable label
 * @param {number} job.intervalMs - Recurrence interval in milliseconds
 * @param {Function} job.handler - Async function to execute
 * @param {number} [job.timeoutMs=60000] - Execution timeout
 */
function registerJob({ id, name, intervalMs, handler, timeoutMs = 60000 }) {
  if (!id || typeof id !== 'string') throw new Error('Job id must be a unique string');
  if (typeof handler !== 'function') throw new Error('Job handler must be a function');
  if (!intervalMs || intervalMs < 1000) intervalMs = 60000;

  const persisted = loadPersistedState()[id] || {};

  jobsRegistry.set(id, {
    id,
    name: name || id,
    intervalMs,
    handler,
    timeoutMs,
    lastRunAt: persisted.lastRunAt || null,
    lastDurationMs: persisted.lastDurationMs || 0,
    lastStatus: persisted.lastStatus || 'idle',
    lastError: persisted.lastError || null,
    runCount: Number(persisted.runCount || 0),
    running: false
  });
}

/**
 * Executes a single job safely with timeout and error tracking.
 */
async function executeJob(job) {
  if (job.running) return;
  job.running = true;
  job.lastStatus = 'running';

  const startTime = Date.now();
  let errorMsg = null;
  let timeoutTimer;

  try {
    const timeoutPromise = new Promise((_, reject) => 
      timeoutTimer = setTimeout(() => reject(new Error(`Job timed out after ${job.timeoutMs}ms`)), job.timeoutMs)
    );
    await Promise.race([job.handler(), timeoutPromise]);
    job.lastStatus = 'success';
    job.lastError = null;
    job.runCount++;
  } catch (err) {
    job.lastStatus = 'failed';
    errorMsg = redactSecrets(err.message || String(err));
    job.lastError = errorMsg;
    console.warn(`[HermesScheduler] Job '${job.id}' failed:`, errorMsg);
  } finally {
    clearTimeout(timeoutTimer);
    job.running = false;
    job.lastRunAt = new Date().toISOString();
    job.lastDurationMs = Date.now() - startTime;

    // Persist updated execution state
    const allState = loadPersistedState();
    allState[job.id] = {
      lastRunAt: job.lastRunAt,
      lastDurationMs: job.lastDurationMs,
      lastStatus: job.lastStatus,
      lastError: job.lastError,
      runCount: job.runCount
    };
    savePersistedState(allState);
  }
}

/**
 * Main scheduler evaluation tick.
 */
async function schedulerTick() {
  if (isStopping || !isCurrentLeader) return;

  const now = Date.now();
  for (const job of jobsRegistry.values()) {
    if (job.running) continue;

    const lastRun = job.lastRunAt ? new Date(job.lastRunAt).getTime() : 0;
    const elapsed = now - lastRun;

    if (elapsed >= job.intervalMs) {
      executeJob(job).catch(err => {
        console.warn(`[HermesScheduler] Unhandled job tick error in '${job.id}':`, err.message);
      });
    }
  }
}

/**
 * Initializes and starts the 24/7 persistent background scheduler.
 */
function startScheduler({ env = process.env } = {}) {
  if (schedulerInterval) return; // already started
  isStopping = false;

  console.log('[HermesScheduler] Initializing 24/7 background scheduler...');
  ensureDataDir();

  // Register built-in harmless heartbeat job
  registerJob({
    id: 'eden-hermes-heartbeat',
    name: 'Eden & Hermes Runtime Heartbeat',
    intervalMs: Number(env.SCHEDULER_HEARTBEAT_INTERVAL_MS || 60000), // default 60s
    timeoutMs: 15000,
    handler: async () => {
      const health = await checkHermesHealth({ env });
      const statusLine = `[Heartbeat] Hermes API: ${health.httpHealthy ? 'READY' : 'UNAVAILABLE'} (${health.latencyMs}ms), CLI executable: ${health.cliAvailable ? 'PRESENT (not inference-tested)' : 'UNAVAILABLE'}`;
      if (!health.healthy) {
        throw new Error(statusLine);
      }
      return { health, timestamp: new Date().toISOString() };
    }
  });

  // Attempt initial lease acquisition
  tryAcquireOrRenewLease();

  // Lease heartbeat loop
  leaseTimer = setInterval(() => {
    if (!isStopping) tryAcquireOrRenewLease();
  }, LEASE_REFRESH_MS);

  // Main evaluation tick loop (every 2.5s)
  schedulerInterval = setInterval(() => {
    if (isCurrentLeader && !isStopping) {
      schedulerTick().catch(e => console.warn('[HermesScheduler] Tick error:', e.message));
    }
  }, 2500);

  // Run immediate initial tick
  if (isCurrentLeader) {
    schedulerTick().catch(() => {});
  }
}

/**
 * Graceful shutdown of scheduler and lease release.
 */
function stopScheduler() {
  isStopping = true;
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  if (leaseTimer) {
    clearInterval(leaseTimer);
    leaseTimer = null;
  }
  releaseLease();
  console.log('[HermesScheduler] Scheduler stopped cleanly.');
}

/**
 * Manually trigger execution of a registered job.
 */
async function triggerJob(jobId) {
  const job = jobsRegistry.get(jobId);
  if (!job) throw new Error(`Job '${jobId}' not found.`);
  await executeJob(job);
  return getJobStatus(jobId);
}

function getJobStatus(jobId) {
  const job = jobsRegistry.get(jobId);
  if (!job) return null;
  return {
    id: job.id,
    name: job.name,
    intervalMs: job.intervalMs,
    lastRunAt: job.lastRunAt,
    lastDurationMs: job.lastDurationMs,
    lastStatus: job.lastStatus,
    lastError: job.lastError,
    runCount: job.runCount,
    running: job.running
  };
}

function listJobs() {
  return Array.from(jobsRegistry.values()).map(j => getJobStatus(j.id));
}

function getSchedulerStatus() {
  return {
    active: !!schedulerInterval,
    isLeader: isCurrentLeader,
    totalJobs: jobsRegistry.size,
    runningJobs: Array.from(jobsRegistry.values()).filter(j => j.running).map(j => j.id),
    jobs: listJobs(),
    timestamp: new Date().toISOString()
  };
}

module.exports = {
  startScheduler,
  stopScheduler,
  registerJob,
  triggerJob,
  getJobStatus,
  listJobs,
  getSchedulerStatus,
  isLeader: () => isCurrentLeader
};
