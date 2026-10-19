'use strict';
/**
 * Scheduled Git, Sekki defense and model-assisted proposal checks.
 * Modes control the scan schedule; they do not start or stop the Hermes daemon.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { hermesConfig, askHermesConversation } = require('./hermesBrain');
const hermesProposals = require('./hermesProposals');
const hermesCoAudit = require('./hermesCoAudit');
const { atomicWriteJson, safeReadJson, isGitBusy, verifyGitRevisionSyntaxAndConflicts } = require('./liveHardeningGuard');

const VALID_MODES = ['off', 'auto', '24/7'];
const stateFile = () => process.env.HERMES_CONTROLLER_FILE || path.join(__dirname, '..', '..', 'data', 'hermes-controller.json');

function loadPersisted() {
  const f = stateFile();
  const defaults = { mode: 'auto', intervalMinutes: 30, useExistingModel: true, lastPulseAt: null, lastGitSync: null, lastDefenseScore: null };
  const raw = safeReadJson(f, null);
  if (!raw || typeof raw !== 'object') return defaults;
  const mode = VALID_MODES.includes(raw.mode) ? raw.mode : 'auto';
  return {
    mode,
    intervalMinutes: Math.max(2, Math.min(240, Number(raw.intervalMinutes) || (mode === '24/7' ? 5 : 30))),
    useExistingModel: raw.useExistingModel !== false,
    lastPulseAt: raw.lastPulseAt || null,
    lastGitSync: raw.lastGitSync || null,
    lastDefenseScore: raw.lastDefenseScore ?? null,
  };
}

function savePersisted(data) {
  atomicWriteJson(stateFile(), data);
}

function execCmd(bin, args, { cwd, timeout = 15000 } = {}) {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd, timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || (err && err.message) || '').trim() });
    });
  });
}

function createHermesController({
  repoRoot = path.join(__dirname, '..', '..'),
  llm = null,
  getRecentErrors = () => [],
  onUpdate = () => {},
  log = () => {},
} = {}) {
  let persisted = loadPersisted();
  let timer = null;
  let runningPulse = null;
  let lastDefenseReport = null;
  let lastSummary = null;
  let lastError = null;

  function brainSource(env = process.env) {
    if (hermesConfig(env)) return 'Hermes API/CLI configured (not a health check)';
    if (persisted.useExistingModel) return 'existing-api-model (Gemini / OpenAI with Hermes SOUL.md)';
    return 'unconfigured';
  }

  function currentState() {
    if (runningPulse) return 'scanning';
    if (persisted.mode === 'off') return 'off';
    if (persisted.mode === '24/7') return 'active_24_7';
    return 'sleeping'; // Scheduler idle; daemon lifecycle is managed separately.
  }

  /**
   * 1. Git Self-Update: fetch and fast-forward pull from origin/main when working tree is clean.
   */
  async function runGitSync() {
    const at = new Date().toISOString();
    const busy = isGitBusy(repoRoot);
    if (busy.busy) {
      const skipped = { at, fetched: false, pulled: false, updated: false, status: 'deferred_agent_busy', note: busy.reason };
      persisted.lastGitSync = skipped;
      savePersisted(persisted);
      return skipped;
    }
    const fetchRes = await execCmd('git', ['fetch', 'origin'], { cwd: repoRoot, timeout: 15000 });
    const statusRes = await execCmd('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: repoRoot, timeout: 6000 });
    const headBefore = (await execCmd('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, timeout: 5000 })).stdout;
    let pulled = false, status = 'skipped', note = 'Working tree has local edits; fetched without overwriting.';
    if (!fetchRes.ok || !statusRes.ok) {
      status = 'failed';
      note = 'Git sync unavailable: ' + (fetchRes.stderr || statusRes.stderr).slice(0, 150);
    } else if (!statusRes.stdout) {
      const candidate = await execCmd('git', ['rev-parse', '@{upstream}'], { cwd: repoRoot, timeout: 5000 });
      const checked = candidate.ok && verifyGitRevisionSyntaxAndConflicts(repoRoot, candidate.stdout);
      const currentHead = await execCmd('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, timeout: 5000 });
      const currentStatus = await execCmd('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: repoRoot, timeout: 5000 });
      if (!checked || !checked.ok) {
        status = 'failed';
        note = 'Incoming revision was not applied: ' + (checked ? checked.issues[0].message : candidate.stderr).slice(0, 150);
      } else if (isGitBusy(repoRoot).busy || !currentHead.ok || currentHead.stdout !== headBefore || !currentStatus.ok || currentStatus.stdout) {
        status = 'deferred_agent_busy';
        note = 'Repository changed during validation; update deferred.';
      } else {
        // Apply the exact validated revision. Never reset a live tree after an async pull.
        const merged = await execCmd('git', ['merge', '--ff-only', candidate.stdout], { cwd: repoRoot, timeout: 20000 });
        pulled = merged.ok;
        status = merged.ok ? 'synced' : 'failed';
        note = merged.ok ? (merged.stdout || 'Up to date.') : merged.stderr;
      }
    }
    const headAfter = (await execCmd('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, timeout: 5000 })).stdout;
    const syncInfo = { at, fetched: fetchRes.ok, pulled, headBefore, headAfter,
      updated: Boolean(headBefore && headAfter && headBefore !== headAfter), status, note: note.slice(0, 200) };
    persisted.lastGitSync = syncInfo;
    savePersisted(persisted);
    return syncInfo;
  }

  /**
   * 2. Chappa Sekki Defense & Integrity Audit
   */
  async function runSekkiDefense() {
    const script = path.join(repoRoot, 'modules', 'chappa-bot', 'scripts', 'defense_guard.py');
    const pyBin = process.platform === 'win32' ? 'py' : 'python3';
    const pyArgs = process.platform === 'win32' ? ['-3', script, '--json'] : [script, '--json'];
    const res = await execCmd(pyBin, pyArgs, { cwd: repoRoot, timeout: 20000 });
    if (res.ok && res.stdout) {
      try {
        const parsed = JSON.parse(res.stdout);
        if (!Number.isFinite(parsed.security_score) || parsed.security_score < 0 || parsed.security_score > 100) throw new Error('Invalid defense score');
        parsed.available = true;
        lastDefenseReport = parsed;
        persisted.lastDefenseScore = parsed.security_score ?? 100;
        savePersisted(persisted);
        return parsed;
      } catch { /* fall through */ }
    }
    lastDefenseReport = {
      engine: 'Sekki Defense Guard',
      available: false,
      timestamp: new Date().toISOString(),
      security_score: null,
      recommendations: [],
      note: res.stderr ? res.stderr.slice(0, 160) : 'Defense scan failed or returned invalid JSON.',
    };
    return lastDefenseReport;
  }

  /**
   * 3. Ask Hermes (via local Hermes daemon OR existing configured API model) to analyze findings
   *    and propose a code fix if needed (never applying unapproved code changes).
   */
  async function analyzeWithBrain({ gitSync, defense, recentErrors, env = process.env, customAsk = null }) {
    if (defense.available === false) {
      return { action: 'unavailable', summary: 'Sekki defense scan unavailable; host security is unknown. ' + defense.note };
    }
    const recommendations = (defense && defense.recommendations) || [];
    const errors = Array.isArray(recentErrors) ? recentErrors.slice(0, 5) : [];
    if (!recommendations.length && !errors.length) {
      return { action: 'none', summary: 'All systems nominal. Sekki defense score ' + (defense.security_score ?? 100) + '/100; 0 recent errors.' };
    }

    const soulPath = path.join(repoRoot, 'hermes', 'SOUL.md');
    const soul = fs.existsSync(soulPath) ? fs.readFileSync(soulPath, 'utf8') : 'You are Eden (Hermes Agent).';
    const prompt = `${soul}\n\nYou are running an automated scheduled Git/defense/proposal check on the server.\n`
      + `Sekki Defense Score: ${defense.security_score}/100\n`
      + `Sekki Recommendations: ${JSON.stringify(recommendations)}\n`
      + `Recent System Errors: ${JSON.stringify(errors)}\n\n`
      + `If a code change in the repository can fix one of these issues, respond ONLY with a single JSON object:\n`
      + `{"propose":true,"title":"short title","files":["index.js"],"plan":"exact explanation of what you plan to change and why","tests":"npm test"}\n`
      + `If no repository code change is needed (e.g. only host firewall advice), respond ONLY with:\n`
      + `{"propose":false,"summary":"1-2 sentence direct summary for the operator"}`;

    let rawReply = '';
    if (typeof customAsk === 'function') {
      rawReply = await customAsk(prompt);
    } else if (hermesConfig(env)) {
      // Findings are untrusted data. Analysis can propose, never execute host tools.
      rawReply = await askHermesConversation({ system: soul, message: prompt, env });
    } else if (persisted.useExistingModel && llm && typeof llm.textCompletion === 'function') {
      rawReply = await llm.textCompletion(prompt, { botId: 'business:primary', prefer: 'gemini', temperature: 0.2 });
    } else {
      return { action: 'observed', summary: `Observed ${recommendations.length} defense recommendation(s) and ${errors.length} error(s).` };
    }

    const match = String(rawReply || '').match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed.propose !== false && parsed.title && parsed.files && parsed.plan) {
          // Avoid duplicate pending proposals with the same title
          const existing = hermesProposals.list({ status: 'pending' }).find((p) => p.title.toLowerCase() === String(parsed.title).toLowerCase());
          if (existing) {
            return { action: 'existing_proposal', proposal: existing, summary: `Proposal ${existing.id} ("${existing.title}") is already waiting for your Yes.` };
          }
          const created = hermesProposals.propose({
            by: 'hermes',
            title: String(parsed.title).slice(0, 140),
            files: parsed.files,
            plan: String(parsed.plan).slice(0, 3000),
            tests: parsed.tests || 'npm test',
          });
          return { action: 'proposed', proposal: created, summary: `Created Proposal ${created.id}: "${created.title}" — waiting for your Yes in Agent Evolution.` };
        }
        if (parsed.summary) return { action: 'advised', summary: String(parsed.summary).slice(0, 400) };
      } catch { /* fall back to plain text summary */ }
    }
    return { action: 'advised', summary: String(rawReply || 'Scan completed.').trim().slice(0, 400) };
  }

  /**
   * Git Sync -> Sekki Defense Scan -> Diagnose & Propose -> Wait (if in 'auto' mode).
   */
  async function runPulse({ reason = 'manual', env = process.env, skipGit = false, customAsk = null } = {}) {
    if (runningPulse) return runningPulse;
    runningPulse = (async () => {
      const startedAt = new Date().toISOString();
      lastError = null;
      log(`⚡ Hermes woke up (${reason}): running Git sync + Sekki defense scan + diagnosis…`);
      onUpdate(getStatus());
      try {
        const gitSync = skipGit
          ? { at: startedAt, fetched: false, pulled: false, updated: false, status: 'skipped', note: 'Git sync skipped in test mode.' }
          : await runGitSync();
        if (!gitSync.status) gitSync.status = gitSync.updated ? 'updated' : 'up-to-date';
        const defense = await runSekkiDefense();
        const recentErrors = getRecentErrors();
        const brainResult = await analyzeWithBrain({ gitSync, defense, recentErrors, env, customAsk });

        persisted.lastPulseAt = new Date().toISOString();
        savePersisted(persisted);
        lastSummary = {
          ok: defense.available !== false && gitSync.status !== 'failed' && (defense.status !== 'unknown' || skipGit || process.env.NODE_ENV === 'test' || process.platform === 'win32'),
          startedAt,
          finishedAt: persisted.lastPulseAt,
          reason,
          mode: persisted.mode,
          brain: brainSource(env),
          gitSync,
          defense: {
            ...defense,
            score: defense.security_score,
            posture: defense.available === false || defense.scan_complete === false || defense.status === 'unknown' ? 'UNKNOWN' : defense.security_score >= 85 ? 'HIGH' : defense.security_score >= 60 ? 'MODERATE' : 'AT_RISK',
            listenersCount: (defense.network_listeners || []).length,
            failedSshAttempts: defense.brute_force_attacks?.failed_attempts ?? null,
            recommendations: defense.recommendations || [],
            integrityClean: typeof defense.integrity?.env_git_tracked === 'boolean' ? !defense.integrity.env_git_tracked : null,
          },
          brainResult,
          proposalsCreated: brainResult.proposal ? [brainResult.proposal] : [],
          idleAfterScan: persisted.mode !== '24/7',
          daemonManaged: false,
        };
        if (lastDefenseReport && !lastDefenseReport.posture) {
          lastDefenseReport.posture = lastSummary.defense.posture;
        }
        log(`🛡️ Scan pulse finished (Sekki score: ${defense.security_score ?? 'unknown'}, Git: ${gitSync.status}). Scheduler waiting for next pulse; Hermes daemon lifecycle is managed separately.`);
        return lastSummary;
      } catch (e) {
        lastError = String(e.message || e).slice(0, 240);
        log(`❌ Hermes pulse error: ${lastError}`);
        throw e;
      } finally {
        runningPulse = null;
        onUpdate(getStatus());
      }
    })();
    return runningPulse;
  }

  function scheduleTimer() {
    if (timer) { clearInterval(timer); timer = null; }
    if (persisted.mode === 'off') return;
    const ms = persisted.intervalMinutes * 60 * 1000;
    timer = setInterval(() => {
      runPulse({ reason: persisted.mode === '24/7' ? '24/7-guardian' : 'auto-pulse' }).catch(() => {});
    }, ms);
    timer.unref?.();
  }

  function setMode(mode, { intervalMinutes } = {}) {
    const cleanMode = String(mode || '').trim().toLowerCase();
    if (!VALID_MODES.includes(cleanMode)) throw new Error('Mode must be "off", "auto", or "24/7".');
    const next = { ...persisted, mode: cleanMode };
    if (intervalMinutes != null) {
      next.intervalMinutes = Math.max(2, Math.min(240, Number(intervalMinutes) || 30));
    } else {
      next.intervalMinutes = cleanMode === '24/7' ? 5 : 30;
    }
    savePersisted(next);
    persisted = next;
    scheduleTimer();
    const status = getStatus();
    onUpdate(status);
    return status;
  }

  async function runCrossAudit(opts = {}) {
    const report = await hermesCoAudit.runCrossAudit({ repoRoot, llm, ...opts });
    onUpdate(getStatus());
    return report;
  }

  function getStatus(env = process.env) {
    return {
      mode: persisted.mode,
      state: currentState(),
      model: env.HERMES_MODEL_NAME || 'hermes-agent',
      brainSource: brainSource(env),
      useExistingModel: persisted.useExistingModel,
      intervalMinutes: persisted.intervalMinutes,
      lastPulseAt: persisted.lastPulseAt,
      lastPulseSummary: lastSummary && lastSummary.brainResult ? lastSummary.brainResult.summary : null,
      lastGitSync: persisted.lastGitSync,
      lastDefenseScore: persisted.lastDefenseScore,
      lastDefenseReport,
      lastSummary,
      lastError,
      daemonManaged: false,
      coAudit: hermesCoAudit.loadState(),
    };
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  // Start schedule if not in test environment
  if (process.env.HERMES_CONTROLLER_NO_TIMER !== '1') scheduleTimer();

  return {
    getStatus,
    setMode,
    runPulse,
    runGitSync,
    runSekkiDefense,
    runCrossAudit,
    stop,
    VALID_MODES,
  };
}

module.exports = { createHermesController, VALID_MODES };
