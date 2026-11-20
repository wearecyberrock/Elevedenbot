#!/usr/bin/env node
/**
 * Real Headless Chromium E2E for Assimilis Business OS:
 *   - Opens /notes.html -> clicks Business OS toggle
 *   - Creates a Full Enterprise Business with all 8 Built-In Departments
 *   - Opens Research & Learning (UWI) dashboard -> sets agent model override -> saves Dept Shared memory
 *   - Executes a 0-token handoff from Research & Learning -> Personal & HES
 *   - Opens Personal & HES -> verifies handoff landed in Dept Shared memory -> sends live SSE chat -> verifies visible reply
 *   - Toggles cleanly to Visual Output Canvas and reloads Chromium to verify persistence
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const baseUrlIdx = args.indexOf('--base-url');
if (baseUrlIdx === -1 || !args[baseUrlIdx + 1]) {
  console.error('Missing --base-url');
  process.exit(2);
}
const BASE_URL = args[baseUrlIdx + 1].replace(/\/$/, '');

function findChrome() {
  for (const bin of ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error('No chromium binary found');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDebuggerUrl(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch (_) {}
    await sleep(150);
  }
  throw new Error('Timed out waiting for Chromium CDP');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.exceptions = [];
  }
  async connect() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        this.exceptions.push(d?.exception?.description || d?.text || 'Uncaught exception');
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result?.value;
  }
  async waitFor(js, timeoutMs = 15000, label = 'condition') {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const v = await this.eval(js);
      if (v) return v;
      await sleep(120);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function run() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-bos-'));
  const port = 19400 + Math.floor(Math.random() * 800);
  const chrome = spawn(findChrome(), [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let cdp = null;
  try {
    cdp = new CDP(await waitForDebuggerUrl(port));
    await cdp.connect();

    await cdp.send('Page.navigate', { url: `${BASE_URL}/notes.html` });
    await cdp.waitFor(`Boolean(window.AssimilisBusinessOS && document.querySelector('#businessOsToggleBtn'))`, 18000, 'Business OS boot');

    // Open Business OS dashboard via top-bar button
    await cdp.eval(`document.querySelector('#businessOsToggleBtn').click()`);
    await cdp.waitFor(`document.querySelectorAll('.bos-dept-card').length >= 2`, 12000, 'Default workspace dept cards');

    // Create a Full Enterprise business with all 8 Built-In Departments
    await cdp.eval(`(async () => {
      window.AssimilisBusinessOS.openModal('new-business');
    })()`);
    await cdp.waitFor(`Boolean(document.querySelector('.bos-modal input[name="name"]'))`, 8000, 'New Business modal');
    await cdp.eval(`(async () => {
      const form = document.querySelector('.bos-modal');
      form.querySelector('input[name="name"]').value = 'CyberRock Enterprise';
      form.querySelector('select[name="preset"]').value = 'full_enterprise';
      await window.AssimilisBusinessOS.createBusiness(form);
    })()`);
    await cdp.waitFor(`document.querySelectorAll('.bos-dept-card').length === 8`, 12000, 'All 8 built-in departments rendered');

    const deptTemplates = await cdp.eval(`Array.from(document.querySelectorAll('.bos-dept-card')).map((el) => el.dataset.deptTemplate)`);

    // Enter Research & Learning (UWI) dashboard
    await cdp.eval(`document.querySelector('.bos-dept-card[data-dept-template="research_learning"]').click()`);
    await cdp.waitFor(`Boolean(document.querySelector('#bosChatInput'))`, 10000, 'Research & Learning dashboard');

    // Override model for STEM & Math Solver and save a shared UWI Calculus memory
    await cdp.eval(`(async () => {
      const st = window.AssimilisBusinessOS.getState();
      const dept = st.activeBusiness.departments.find((d) => d.template_id === 'research_learning');
      const solver = dept.workers[0];
      await window.AssimilisBusinessOS.updateAgentSetting(solver.id, { model_override: 'claude-sonnet-4' });
      window.AssimilisBusinessOS.selectTab('memory');
    })()`);
    await cdp.waitFor(`Boolean(document.querySelector('form input[name="text"]'))`, 8000, '4-tier memory tab');
    await cdp.eval(`(async () => {
      const f = document.querySelector('.bos-panel-body form');
      f.querySelector('select[name="scope"]').value = 'department';
      f.querySelector('input[name="text"]').value = 'UWI MATH2401: Integration by parts formula memorized';
      await window.AssimilisBusinessOS.saveMemory(f);
    })()`);
    await cdp.waitFor(`(document.querySelector('.bos-panel-body')?.textContent || '').includes('UWI MATH2401')`, 10000, 'Shared dept memory rendered');

    // Execute 0-token handoff from Research & Learning -> Personal & HES
    await cdp.eval(`(async () => {
      window.AssimilisBusinessOS.selectTab('handoffs');
    })()`);
    await cdp.waitFor(`Boolean(document.querySelector('#bosHandoffNote'))`, 8000, 'Handoffs tab');
    await cdp.eval(`(async () => {
      document.querySelector('#bosHandoffNote').value = 'Completed UWI Calculus Quiz #3 (+50 HES XP)';
      await window.AssimilisBusinessOS.runHandoff('personal_hes', 'hes_xp');
    })()`);
    await sleep(300);

    // Go back to overview, enter Personal & HES, verify handoff memory + live SSE chat reply
    await cdp.eval(`window.AssimilisBusinessOS.backToOverview()`);
    await cdp.waitFor(`(document.querySelector('.bos-handoff-strip')?.textContent || '').includes('Completed UWI Calculus Quiz #3')`, 10000, 'Overview handoff strip');
    await cdp.eval(`document.querySelector('.bos-dept-card[data-dept-template="personal_hes"]').click()`);
    await cdp.waitFor(`Boolean(document.querySelector('#bosChatInput'))`, 10000, 'Personal & HES dashboard');

    // Send live SSE chat message in Personal & HES
    await cdp.eval(`(() => {
      const ta = document.querySelector('#bosChatInput');
      ta.value = 'whats my study quest?';
      window.AssimilisBusinessOS.sendChat();
    })()`);
    await cdp.waitFor(`Array.from(document.querySelectorAll('.bos-msg.assistant')).some((m) => m.textContent.includes('Personal & HES live reply'))`, 12000, 'Personal & HES SSE reply');

    // Check Personal & HES memory tab contains the 0-token handoff
    await cdp.eval(`window.AssimilisBusinessOS.selectTab('memory')`);
    await cdp.waitFor(`(document.querySelector('.bos-panel-body')?.textContent || '').includes('Completed UWI Calculus Quiz #3')`, 10000, 'Personal & HES received handoff memory');

    // Phase 2A: Multi-Input Batch Broadcast -> spawns all 8 Department Chat Portals side-by-side on Canvas
    const broadcastRes = await cdp.eval(`(async () => {
      return await window.AssimilisBusinessOS.batchBroadcastToDepartments('Prepare Q4 launch readiness summary', null, { dispatch: true });
    })()`);
    await cdp.waitFor(`(() => {
      const objs = window.AssimilisWorld.getStateSnapshot().objects;
      const deptsWithReplies = objs.filter((o) => o.type === 'ai' && o.departmentId && (o.messages || []).some((m) => m.role === 'assistant' && m.content && !m.streaming));
      return deptsWithReplies.length === 8;
    })()`, 15000, 'All 8 Canvas Department Chat Portals replied to parallel Batch Broadcast');

    // Phase 2B: Batch Output Gallery (30 generated images) + Live Whole-System Visual Map
    const batchOut = await cdp.eval(`(() => {
      const imgs = Array.from({ length: 30 }, (_, i) => ({ type: 'image', title: 'Campaign Ad #' + (i + 1), prompt: 'CyberRock Poster Variant ' + (i + 1) }));
      return window.AssimilisBusinessOS.sendBatchOutputsToCanvas(imgs, 'Q4 Campaign Ads');
    })()`);

    const sysMap = await cdp.eval(`(() => {
      return window.AssimilisBusinessOS.renderLiveSystemMapOnCanvas();
    })()`);

    // Phase 2C: Multi-User & Multi-Assimilis Collaboration modal -> create invite & connect Peer Assimilis
    await cdp.eval(`(async () => { window.AssimilisBusinessOS.backToOverview(); await window.AssimilisBusinessOS.open(); })()`);
    await cdp.waitFor(`document.querySelectorAll('.bos-dept-card').length === 8`, 10000, 'Reopen Business OS');
    await cdp.eval(`window.AssimilisBusinessOS.openCollabModal()`);
    await cdp.waitFor(`Boolean(document.querySelector('.bos-modal input[name="label"]'))`, 8000, 'Collab modal');
    await cdp.eval(`(async () => {
      const f = document.querySelectorAll('.bos-modal form')[0];
      f.querySelector('input[name="label"]').value = 'Peer Assimilis Studio';
      await window.AssimilisBusinessOS.createCollabInvite(f);
    })()`);
    await cdp.waitFor(`Boolean(window.AssimilisBusinessOS.getState().lastInviteCode)`, 8000, 'Invite code generated');
    await cdp.eval(`(async () => {
      const code = window.AssimilisBusinessOS.getState().lastInviteCode;
      const f = document.querySelectorAll('.bos-modal form')[1];
      f.querySelector('input[name="code"]').value = code;
      f.querySelector('input[name="actor_name"]').value = 'Darnell Assimilis';
      await window.AssimilisBusinessOS.joinCollabCode(f);
    })()`);
    const collabConnected = await cdp.waitFor(`(document.querySelector('.bos-modal')?.textContent || '').includes('Darnell Assimilis')`, 8000, 'Peer Assimilis connected');

    // Switch cleanly to Visual Output Canvas and reload to verify persistence
    await cdp.eval(`window.AssimilisBusinessOS.close()`);
    const canvasVisible = await cdp.eval(`document.querySelector('#bizOsShell').classList.contains('hidden')`);

    await cdp.send('Page.reload', { ignoreCache: true });
    await sleep(900);
    await cdp.waitFor(`Boolean(window.AssimilisBusinessOS && document.querySelector('#businessOsToggleBtn'))`, 18000, 'Reload hydration');
    await cdp.eval(`document.querySelector('#businessOsToggleBtn').click()`);
    await cdp.waitFor(`document.querySelectorAll('.bos-dept-card').length === 8`, 12000, 'Persisted 8 departments after reload');

    const persistedBiz = await cdp.eval(`window.AssimilisBusinessOS.getState().activeBusiness.name`);

    const phase2 = {
      broadcastSent: broadcastRes?.sent || 0,
      batchOutputCount: batchOut?.count || 0,
      systemMap: sysMap,
      collabConnected: Boolean(collabConnected),
    };
    const ok =
      deptTemplates.length === 8 &&
      canvasVisible &&
      persistedBiz === 'CyberRock Enterprise' &&
      phase2.broadcastSent === 8 &&
      phase2.batchOutputCount === 30 &&
      phase2.systemMap?.departmentNodes === 8 &&
      phase2.collabConnected &&
      cdp.exceptions.length === 0;
    console.log(JSON.stringify({ ok, deptTemplates, canvasVisible, persistedBiz, phase2, exceptions: cdp.exceptions }, null, 2));
    if (!ok) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch((e) => { console.error('BOS_E2E_FATAL:', e); process.exit(1); });
