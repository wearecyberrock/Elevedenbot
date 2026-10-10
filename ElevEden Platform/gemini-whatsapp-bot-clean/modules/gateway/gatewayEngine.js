/**
 * ==============================================================================
 * ELEVEDEN API GATEWAY ENGINE (modules/gateway/gatewayEngine.js)
 * ==============================================================================
 * Overload protection, concurrency throttling, priority queuing, circuit breaking,
 * and cost guardrails.
 */

const fs = require('fs');
const path = require('path');

class GatewayEngine {
  constructor(options = {}) {
    this.maxConcurrent = options.maxConcurrent ?? 2;
    if (!Number.isInteger(this.maxConcurrent) || this.maxConcurrent < 1) throw new Error('Concurrency must be a positive integer');
    this.maxQueue = options.maxQueue ?? 200;
    this.queueTimeoutMs = options.queueTimeoutMs ?? 120000;
    if (!Number.isInteger(this.maxQueue) || this.maxQueue < 1 || !Number.isFinite(this.queueTimeoutMs) || this.queueTimeoutMs < 1) throw new Error('Queue size and wait deadline must be positive');
    this.activeSenders = new Set();
    this.completed = 0;
    this.failed = 0;
    this.budgetDay = new Date().toISOString().slice(0, 10);
    this.activeCalls = 0;
    this.queue = []; // Priority queue entries: { id, priority, taskFn, resolve, reject, timestamp }

    // Rate Limiting: senderId -> [timestamps]
    this.userRequests = new Map();
    this.maxPerMinute = options.maxPerMinute || 8;

    // Circuit Breakers: providerId -> { failures: 0, trippedUntil: 0 }
    this.circuitBreakers = new Map();
    this.failureThreshold = 3;
    this.cooldownMs = 60000; // 60s cooldown

    // Budget Cap Guard
    this.dailyCostUsd = 0.0;
    this.dailyCostCap = options.dailyCostCap ?? 0.50;
    this.isKillswitchEngaged = false;
  }

  isAllowed(senderId) {
    this.resetDailyBudget();
    if (this.isKillswitchEngaged) {
      return { allowed: false, reason: 'System emergency killswitch is currently engaged.' };
    }

    if (this.dailyCostUsd >= this.dailyCostCap) {
      return { allowed: false, reason: 'Daily cost budget reached. Switching to free/offline tier.' };
    }

    const now = Date.now();
    const timestamps = (this.userRequests.get(senderId) || []).filter(t => now - t < 60000);
    if (timestamps.length >= this.maxPerMinute) {
      return { allowed: false, reason: 'Rate limit exceeded: Please wait a moment before texting again.' };
    }

    timestamps.push(now);
    this.userRequests.set(senderId, timestamps);
    return { allowed: true };
  }

  /**
   * Enqueue a task with priority (owner=10, student/customer=5, general=1)
   */
  async executeQueued(taskFn, priority = 5, senderId = 'anonymous') {
    if (this.queue.length >= this.maxQueue) throw new Error('Queue is full. Try again shortly.');
    const check = this.isAllowed(senderId);
    if (!check.allowed) {
      throw new Error(check.reason);
    }

    return new Promise((resolve, reject) => {
      const item = {
        senderId,
        priority,
        taskFn,
        resolve,
        reject,
        timestamp: Date.now()
      };
      item.timer = setTimeout(() => {
        const index = this.queue.indexOf(item);
        if (index !== -1) { this.queue.splice(index, 1); reject(new Error('Queue wait expired')); }
      }, this.queueTimeoutMs);
      this.queue.push(item);

      // Sort queue descending by priority, then ascending by timestamp (FIFO)
      this.queue.sort((a, b) => b.priority - a.priority || a.timestamp - b.timestamp);
      this.processQueue();
    });
  }

  async processQueue() {
    if (this.activeCalls >= this.maxConcurrent || this.queue.length === 0) {
      return;
    }

    this.resetDailyBudget();
    if (this.isKillswitchEngaged || this.dailyCostUsd >= this.dailyCostCap) {
      for (const item of this.queue.splice(0)) { clearTimeout(item.timer); item.reject(new Error('Queue paused by budget or killswitch')); }
      return;
    }
    const next = this.queue.findIndex(item => !this.activeSenders.has(item.senderId));
    if (next === -1) return;
    const item = this.queue.splice(next, 1)[0];
    clearTimeout(item.timer);
    this.activeSenders.add(item.senderId);
    this.activeCalls++;
    // Fill free slots even if preceding queued messages belong to one customer.
    this.processQueue();

    try {
      const result = await item.taskFn();
      item.resolve(result);
      this.completed++;
    } catch (err) {
      item.reject(err);
      this.failed++;
    } finally {
      this.activeCalls--;
      this.activeSenders.delete(item.senderId);
      this.processQueue();
    }
  }

  // Circuit Breaker Methods
  isProviderHealthy(providerId) {
    const cb = this.circuitBreakers.get(providerId);
    if (!cb) return true;
    if (cb.trippedUntil > Date.now()) return false;
    return true;
  }

  recordProviderFailure(providerId) {
    const cb = this.circuitBreakers.get(providerId) || { failures: 0, trippedUntil: 0 };
    cb.failures++;
    if (cb.failures >= this.failureThreshold) {
      cb.trippedUntil = Date.now() + this.cooldownMs;
      console.warn(`[Gateway Circuit Breaker] Provider "${providerId}" tripped! In cooldown for ${this.cooldownMs / 1000}s.`);
    }
    this.circuitBreakers.set(providerId, cb);
  }

  recordProviderSuccess(providerId) {
    this.circuitBreakers.set(providerId, { failures: 0, trippedUntil: 0 });
  }

  recordCost(costUsd) {
    this.resetDailyBudget();
    const cost = Number(costUsd);
    if (Number.isFinite(cost) && cost > 0) this.dailyCostUsd += cost;
  }

  resetDailyBudget() {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== this.budgetDay) { this.dailyCostUsd = 0; this.budgetDay = day; }
  }

  getStatus() {
    this.resetDailyBudget();
    return { active: this.activeCalls, waiting: this.queue.length, maxConcurrent: this.maxConcurrent, maxQueue: this.maxQueue,
      completed: this.completed, failed: this.failed, estimatedCostUsd: this.dailyCostUsd, dailyCostCap: this.dailyCostCap, paused: this.isKillswitchEngaged };
  }

  setKillswitch(engaged) {
    this.isKillswitchEngaged = !!engaged;
  }
}

module.exports = { GatewayEngine };
