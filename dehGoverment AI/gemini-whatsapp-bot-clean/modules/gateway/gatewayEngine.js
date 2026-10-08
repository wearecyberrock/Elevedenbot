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
    this.maxConcurrent = options.maxConcurrent || 2; // Laptop default: 2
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
    this.dailyCostCap = options.dailyCostCap || 0.50; // $0.50 failsafe cap
    this.isKillswitchEngaged = false;
  }

  isAllowed(senderId) {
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
    const check = this.isAllowed(senderId);
    if (!check.allowed) {
      throw new Error(check.reason);
    }

    return new Promise((resolve, reject) => {
      this.queue.push({
        priority,
        taskFn,
        resolve,
        reject,
        timestamp: Date.now()
      });

      // Sort queue descending by priority, then ascending by timestamp (FIFO)
      this.queue.sort((a, b) => b.priority - a.priority || a.timestamp - b.timestamp);
      this.processQueue();
    });
  }

  async processQueue() {
    if (this.activeCalls >= this.maxConcurrent || this.queue.length === 0) {
      return;
    }

    const item = this.queue.shift();
    this.activeCalls++;

    try {
      const result = await item.taskFn();
      item.resolve(result);
    } catch (err) {
      item.reject(err);
    } finally {
      this.activeCalls--;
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
    this.dailyCostUsd += Number(costUsd) || 0;
  }

  setKillswitch(engaged) {
    this.isKillswitchEngaged = !!engaged;
  }
}

module.exports = { GatewayEngine };
