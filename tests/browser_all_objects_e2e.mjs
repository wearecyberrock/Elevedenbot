#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification:
 *   1. Bot HQ (/bothq.html) — verifies named SSE events (token, done, apperror)
 *      render visible assistant reply bubbles (fixing the "1 step >" blank reply bug).
 *   2. Assimilis Object World (/notes.html) — spawns ALL 50 TYPE_META object types,
 *      wires every single object together upstream -> downstream, tests Comms -> Triage ->
 *      Specialist Brains -> CRM -> Automation, bidirectional AI <-> CRM sync, signal vs
 *      data port rules, AI summarizeObjectForAi coverage, full 50-object propagation,
 *      canvas tab switch persistence, and full browser reload persistence to default.json.
 *
 * Usage:
 *   node tests/browser_all_objects_e2e.mjs --base-url http://127.0.0.1:<port>
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const baseUrlIdx = args.indexOf('--base-url');
if (baseUrlIdx === -1 || !args[baseUrlIdx + 1]) {
  console.error('Missing --base-url http://127.0.0.1:<port>');
  process.exit(2);
}
const BASE_URL = args[baseUrlIdx + 1].replace(/\/$/, '');

function findChrome() {
  for (const bin of ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error('No chromium/chrome binary found');
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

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
  throw new Error('Timed out waiting for Chromium CDP endpoint');
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.consoleErrors = [];
    this.exceptions = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params?.exceptionDetails;
          this.exceptions.push(d?.exception?.description || d?.text || 'Uncaught exception');
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          this.consoleErrors.push(txt);
        }
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await sleep(800);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: true });
    await sleep(1000);
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS eval error');
    }
    return res.result?.value;
  }

  async waitFor(predicateJs, timeoutMs = 15000, label = 'condition') {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await this.eval(predicateJs);
      if (val) return val;
      await sleep(120);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function run() {
  const chromeBin = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-cdp-'));
  const debugPort = 19222 + Math.floor(Math.random() * 1000);
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let cdp = null;
  const report = { bothq: null, canvas: null, persistence: null };

  try {
    const wsUrl = await waitForDebuggerUrl(debugPort);
    cdp = new CDPClient(wsUrl);
    await cdp.connect();

    // =========================================================================
    // TEST 1: Bot HQ (/bothq.html) — Real Browser Named SSE Reply Verification
    // =========================================================================
    await cdp.navigate(`${BASE_URL}/bothq.html`);
    await cdp.waitFor(`Boolean(window.BotHQApp && document.querySelector('#bothq-input'))`, 15000, 'BotHQ boot');

    // Create/select an individual bot named "simple" just like the user's screenshot
    const botSetup = await cdp.eval(`(async () => {
      const raw = localStorage.getItem('assimilis_bothq_team_v1') || localStorage.getItem('assimilis_aaio_team_v1');
      // Use composer directly on the first individual bot or create one
      const bots = Array.from(document.querySelectorAll('.rail-item'));
      const nonRoom = bots.find((el) => !/swarm room/i.test(el.textContent || ''));
      if (nonRoom) nonRoom.click();
      return { railCount: bots.length, selectedText: nonRoom ? nonRoom.textContent.trim() : '' };
    })()`);

    await sleep(250);

    // Send "hey"
    await cdp.eval(`(() => {
      const ta = document.querySelector('#bothq-input');
      ta.value = 'hey';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      window.BotHQApp.sendComposer();
    })()`);

    await cdp.waitFor(`(() => {
      const busy = Boolean(document.querySelector('.thinking.is-open'));
      const bubbles = Array.from(document.querySelectorAll('.msg-group.is-agent:not(.is-streaming) .bubble.is-agent')).map((b) => b.textContent.trim());
      return !busy && bubbles.some((t) => t.includes('Hello from Hermes SSE!'));
    })()`, 12000, 'Bot HQ first visible reply bubble');

    // Send "whats your purpose"
    await cdp.eval(`(() => {
      const ta = document.querySelector('#bothq-input');
      ta.value = 'whats your purpose';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      window.BotHQApp.sendComposer();
    })()`);

    await cdp.waitFor(`(() => {
      const busy = Boolean(document.querySelector('.thinking.is-open'));
      const bubbles = Array.from(document.querySelectorAll('.msg-group.is-agent:not(.is-streaming) .bubble.is-agent')).map((b) => b.textContent.trim());
      return !busy && bubbles.some((t) => t.includes('My purpose is automating your workspace'));
    })()`, 12000, 'Bot HQ second visible reply bubble');

    // Test apperror visibility too
    await cdp.eval(`(() => {
      const ta = document.querySelector('#bothq-input');
      ta.value = 'TRIGGER_APPERROR';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      window.BotHQApp.sendComposer();
    })()`);

    await cdp.waitFor(`(() => {
      const busy = Boolean(document.querySelector('.thinking.is-open'));
      const events = Array.from(document.querySelectorAll('.date-divider')).map((b) => b.textContent.trim());
      return !busy && events.some((t) => t.includes('Simulated provider quota limit'));
    })()`, 12000, 'Bot HQ apperror visibility');

    report.bothq = await cdp.eval(`(() => {
      const userBubbles = Array.from(document.querySelectorAll('.bubble.is-user')).map((b) => b.textContent.trim());
      const agentBubbles = Array.from(document.querySelectorAll('.bubble.is-agent')).map((b) => b.textContent.trim());
      const errorDividers = Array.from(document.querySelectorAll('.date-divider')).map((b) => b.textContent.trim()).filter((t) => t.includes('Error:'));
      return { userCount: userBubbles.length, agentCount: agentBubbles.length, agentBubbles, errorDividers };
    })()`);

    if (report.bothq.agentCount < 2) {
      throw new Error(`Expected >= 2 visible agent bubbles in Bot HQ, got ${report.bothq.agentCount}`);
    }

    // =========================================================================
    // TEST 2: Assimilis Object World (/notes.html) — ALL 50 Object Types Wired
    // =========================================================================
    await cdp.navigate(`${BASE_URL}/notes.html`);
    await cdp.waitFor(`Boolean(window.AssimilisWorld && typeof window.AssimilisWorld.getTypeMeta === 'function')`, 20000, 'AssimilisWorld boot');
    await sleep(600);

    const canvasResult = await cdp.eval(`(async () => {
      const W = window.AssimilisWorld;
      const typeMeta = W.getTypeMeta();
      const allTypes = Object.keys(typeMeta);

      // Start from a clean default canvas so every single object is verified deterministically
      const existing = W.getStateSnapshot().objects.slice();
      existing.forEach((o) => { try { W.deleteObject(o.id); } catch (_) {} });

      // 1. Seed source node carrying a unique live test payload
      const PAYLOAD = 'E2E_LIVE_PAYLOAD_9942::WhaGwan_Inbound_Client_Request';
      const seed = W.spawnObject('port_in', 40, 40, { title: 'Live Seed Input', sample: PAYLOAD });

      // 2. Spawn ALL 50 TYPE_META object types onto the live canvas
      const spawnedByType = {};
      const orderedIds = [seed.id];
      allTypes.forEach((t, idx) => {
        const col = idx % 8;
        const row = Math.floor(idx / 8) + 1;
        const extra = { title: 'AllObj_' + t };
        if (t === 'records') {
          extra.rows = [{ id: 'row-1', name: 'Acme Corp', status: 'Active', notes: PAYLOAD }];
        } else if (t === 'automation') {
          extra.prompt = 'Summarize wired CRM records';
          extra.trigger = 'manual';
        } else if (t === 'app') {
          extra.appId = 'all-agents-in-one';
        } else if (t === 'plugin') {
          extra.pluginId = 'chatwoot';
        }
        const o = W.spawnObject(t, 60 + col * 380, 60 + row * 300, extra);
        spawnedByType[t] = o.id;
        orderedIds.push(o.id);
      });

      // 3. Connect EVERY single one of the 50 object types in a continuous upstream -> downstream chain!
      //    Note: port_in only outputs (no 'in' port by design for subcanvas inputs) and port_out only inputs
      //    (no 'out' port by design for subcanvas outputs), so place port_in at head and port_out at tail of the chain.
      const middleTypes = allTypes.filter((t) => t !== 'port_in' && t !== 'port_out');
      const chainIds = [
        seed.id,
        spawnedByType['port_in'],
        ...middleTypes.map((t) => spawnedByType[t]),
        spawnedByType['port_out'],
      ];

      // Seed the spawned port_in with payload too so both port_in nodes carry live data
      const spawnedPortIn = W.getObject(spawnedByType['port_in']);
      if (spawnedPortIn) spawnedPortIn.sample = PAYLOAD;

      const failedConnections = [];
      // Connect every adjacent pair in the 50-object chain (skipping seed -> port_in since port_in is a source-only boundary)
      for (let i = 1; i < chainIds.length - 1; i++) {
        const fromId = chainIds[i];
        const toId = chainIds[i + 1];
        const ok = W.connectObjects(fromId, toId, 'out', 'in', false);
        if (!ok) {
          failedConnections.push({ from: fromId, to: toId, fit: W.wireCompatibility(fromId, 'out', toId, 'in') });
        }
      }
      // Also connect seed -> first middle object so seed is not isolated
      if (!W.connectObjects(seed.id, spawnedByType[middleTypes[0]], 'out', 'in', false)) {
        failedConnections.push({ from: seed.id, to: spawnedByType[middleTypes[0]] });
      }

      // 4. Build the explicit Communication & CRM topology from the user's canvas audit:
      //    Wha Gwan (comms) -> Inbound Triage (ai) -> Support/Partnerships/Urgent (ai) -> CRM (records)
      //    Main AI Brain <-> CRM (bidirectional: true)
      //    CRM -> Automation
      const whaGwan = W.spawnObject('comms', 40, 2600, { title: 'Wha Gwan Inbound' });
      whaGwan.wiredInput = 'WHAGWAN_MSG::Urgent partnership inquiry from Apex Labs';
      const triage = W.spawnObject('ai', 500, 2600, {
        title: 'Inbound Comms Triage',
        messages: [{ role: 'assistant', content: 'TRIAGE_RESULT::Route to Support, Partnerships, and Urgent teams. Priority=HIGH.' }]
      });
      const supportBrain = W.spawnObject('ai', 1000, 2400, {
        title: 'Support Specialist Brain',
        messages: [{ role: 'assistant', content: 'SUPPORT_REPLY::Ticket #401 opened for Apex Labs.' }]
      });
      const partnerBrain = W.spawnObject('ai', 1000, 2650, {
        title: 'Client Partnerships & Outreach',
        messages: [{ role: 'assistant', content: 'PARTNERSHIP_REPLY::Proposal drafted for Apex Labs.' }]
      });
      const urgentBrain = W.spawnObject('ai', 1000, 2900, {
        title: 'Urgent Escalations Brain',
        messages: [{ role: 'assistant', content: 'URGENT_REPLY::Escalated to on-call lead.' }]
      });
      const crm = W.spawnObject('records', 1550, 2650, {
        title: 'Customer & Conversation CRM',
        rows: [{ id: 'crm-1', customer: 'Apex Labs', stage: 'Partnership', value: 25000 }]
      });
      const mainBrain = W.spawnObject('ai', 2100, 2650, {
        title: 'AI Brain (Assimilis Chat)',
        messages: [{ role: 'assistant', content: 'MAIN_BRAIN_SYNC::Synced CRM pipeline with executive summary.' }]
      });
      const crmAuto = W.spawnObject('automation', 2100, 2950, {
        title: 'CRM Follow-Up Automation',
        prompt: 'Process CRM leads',
        trigger: 'manual'
      });

      const topoWires = [
        [whaGwan.id, triage.id, 'out', 'in', false],
        [triage.id, supportBrain.id, 'out', 'in', false],
        [triage.id, partnerBrain.id, 'out', 'in', false],
        [triage.id, urgentBrain.id, 'out', 'in', false],
        [supportBrain.id, crm.id, 'out', 'in', false],
        [partnerBrain.id, crm.id, 'out', 'in', false], // Return path fixed!
        [urgentBrain.id, crm.id, 'out', 'in', false],
        [mainBrain.id, crm.id, 'out', 'in', true],     // Bidirectional!
        [mainBrain.id, triage.id, 'out', 'in', true],  // Inter-brain link!
        [crm.id, crmAuto.id, 'out', 'in', false],      // CRM -> Automation!
      ];
      topoWires.forEach(([a, b, fp, tp, bidi]) => {
        const ok = W.connectObjects(a, b, fp, tp, bidi);
        if (!ok) failedConnections.push({ from: a, to: b, bidi });
      });

      // 5. Verify Signal vs Data Port Rules
      const codeObj = W.getObject(spawnedByType['code']);
      const noteObj = W.getObject(spawnedByType['note']);
      const signalAsSource = W.wireCompatibility(codeObj.id, 'trig', noteObj.id, 'in');
      const outputToSignal = W.wireCompatibility(noteObj.id, 'out', codeObj.id, 'trig');

      // 6. Trigger live propagation through the ENTIRE 50-object chain AND the Comms->Triage->Specialists->CRM->Automation graph
      W.propagateDownstreamFrom(spawnedByType['port_in']);
      W.propagateDownstreamFrom(seed.id);
      W.propagateDownstreamFrom(whaGwan.id);
      W.propagateDownstreamFrom(triage.id);
      W.propagateDownstreamFrom(mainBrain.id);
      W.propagateDownstreamFrom(crm.id);

      // 7. Verify EVERY SINGLE ONE of the 50 object types received/carries live data downstream!
      const missingDataTypes = [];
      allTypes.forEach((t) => {
        const id = spawnedByType[t];
        const obj = W.getObject(id);
        const out = W.getObjectOutputData(id, 'out');
        const inp = W.getPortInputData(id, 'in');
        const hasWired = Boolean(obj && obj._wiredInput && obj._wiredInput.text && obj._wiredInput.text.length > 0);
        const hasOut = Boolean(out && String(out).trim().length > 0);
        const aiSum = W.summarizeObjectForAi(id);
        const hasAiSum = Boolean(aiSum && aiSum.length > 20);
        if (t === 'port_in') {
          if (!hasOut || !String(out).includes(PAYLOAD)) missingDataTypes.push({ type: t, reason: 'source port_in missing payload' });
        } else if (t === 'port_out') {
          if (!hasWired || !hasOut) missingDataTypes.push({ type: t, reason: 'sink port_out missing propagated data' });
        } else {
          if (!hasWired || !hasOut || !hasAiSum) {
            missingDataTypes.push({ type: t, hasWired, hasOut, hasAiSum, inpLen: (inp || '').length });
          }
        }
      });

      // Check Comms -> Triage -> Specialists -> CRM <-> Main Brain -> Automation payloads
      const partnerReceivesTriage = W.getPortInputData(partnerBrain.id, 'in').includes('TRIAGE_RESULT');
      const crmReceivesPartner = W.getPortInputData(crm.id, 'in').includes('PARTNERSHIP_REPLY');
      const crmReceivesMainBrain = W.getPortInputData(crm.id, 'in').includes('MAIN_BRAIN_SYNC');
      const mainBrainReceivesCrm = W.getPortInputData(mainBrain.id, 'in').includes('Apex Labs');
      const autoReceivesCrm = (crmAuto._wiredInput?.text || '').includes('Apex Labs') && (crmAuto.wiredInput || '').includes('Apex Labs');
      const triageSummary = W.summarizeObjectForAi(triage.id);
      const triageHasChatHistory = triageSummary.includes('TRIAGE_RESULT');

      // Check bidirectional port auto-negotiation
      const mainPorts = W.getObjectPorts(mainBrain.id);
      const crmPorts = W.getObjectPorts(crm.id);
      const bidiNegotiated = mainPorts.out.mode === 'both' && crmPorts.in.mode === 'both';

      // Audit full topology
      const audit = W.auditCanvasTopology();
      W.saveWorld(true);

      const snapBeforeReload = W.getStateSnapshot();
      return {
        totalTypes: allTypes.length,
        objectCount: snapBeforeReload.objects.length,
        wireCount: snapBeforeReload.wires.length,
        failedConnections,
        missingDataTypes,
        signalAsSourceOk: signalAsSource.ok,
        outputToSignalOk: outputToSignal.ok,
        partnerReceivesTriage,
        crmReceivesPartner,
        crmReceivesMainBrain,
        mainBrainReceivesCrm,
        autoReceivesCrm,
        triageHasChatHistory,
        bidiNegotiated,
        audit,
        bidiWireId: snapBeforeReload.wires.find((w) => w.from === mainBrain.id && w.to === crm.id)?.id || null,
        mainBrainId: mainBrain.id,
        crmId: crm.id,
      };
    })()`);

    report.canvas = canvasResult;

    // Wait briefly for urgent server sync (250ms) to write default.json
    await sleep(600);

    // =========================================================================
    // TEST 3: Canvas Tab Switch + Full Browser Reload Persistence
    // =========================================================================
    await cdp.eval(`(() => {
      const W = window.AssimilisWorld;
      const cid2 = W.createCanvas('Secondary Tab');
      const n1 = W.spawnObject('note', 100, 100, { title: 'Tab2 Note' });
      const n2 = W.spawnObject('ai', 520, 100, { title: 'Tab2 Brain' });
      W.connectObjects(n1.id, n2.id, 'out', 'in', false);
      W.switchCanvas('default');
    })()`);
    await sleep(600);

    // Full browser reload!
    await cdp.reload();
    await cdp.waitFor(`Boolean(window.AssimilisWorld && window.AssimilisWorld.getStateSnapshot().objects.length > 0)`, 20000, 'Reload hydration');
    await sleep(500);

    const afterReload = await cdp.eval(`(() => {
      const W = window.AssimilisWorld;
      const snap = W.getStateSnapshot();
      const bidiWire = snap.wires.find((w) => w.from === '${canvasResult.mainBrainId}' && w.to === '${canvasResult.crmId}');
      const mainPorts = W.getObjectPorts('${canvasResult.mainBrainId}');
      const crmPorts = W.getObjectPorts('${canvasResult.crmId}');
      return {
        objectCount: snap.objects.length,
        wireCount: snap.wires.length,
        bidiPersisted: Boolean(bidiWire && bidiWire.bidirectional),
        mainPortMode: mainPorts?.out?.mode,
        crmPortMode: crmPorts?.in?.mode,
        audit: W.auditCanvasTopology(),
      };
    })()`);

    // Verify server copy of default.json also received the exact wires
    const serverCheck = await fetch(`${BASE_URL}/api/world/canvas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'audit', id: 'default' }),
    }).then((r) => r.json());

    report.persistence = { afterReload, serverAudit: serverCheck };

    // Assertions
    const failures = [];
    if (canvasResult.totalTypes < 50) failures.push(`Expected >= 50 object types, got ${canvasResult.totalTypes}`);
    if (canvasResult.failedConnections.length) failures.push(`Failed connections: ${JSON.stringify(canvasResult.failedConnections)}`);
    if (canvasResult.missingDataTypes.length) failures.push(`Object types missing upstream/downstream data: ${JSON.stringify(canvasResult.missingDataTypes)}`);
    if (canvasResult.signalAsSourceOk !== false) failures.push('Signal port was wrongly allowed as wire source');
    if (canvasResult.outputToSignalOk !== true) failures.push('Output port was wrongly rejected for signal trigger input');
    if (!canvasResult.partnerReceivesTriage) failures.push('Partnerships Brain did not receive Inbound Triage output');
    if (!canvasResult.crmReceivesPartner) failures.push('CRM did not receive Partnerships return wire output');
    if (!canvasResult.crmReceivesMainBrain) failures.push('CRM did not receive Main Brain bidirectional output');
    if (!canvasResult.mainBrainReceivesCrm) failures.push('Main Brain did not receive CRM bidirectional output');
    if (!canvasResult.autoReceivesCrm) failures.push('Automation did not receive wired CRM records');
    if (!canvasResult.triageHasChatHistory) failures.push('summarizeObjectForAi missing AI Brain chat history');
    if (!canvasResult.bidiNegotiated) failures.push('Bidirectional port mode did not auto-negotiate to "both"');
    if (!canvasResult.audit.ok || canvasResult.audit.isolated.length !== 0) failures.push(`Canvas audit issues: ${JSON.stringify(canvasResult.audit)}`);
    if (afterReload.wireCount !== canvasResult.wireCount) failures.push(`Wire count dropped on reload: ${canvasResult.wireCount} -> ${afterReload.wireCount}`);
    if (afterReload.objectCount !== canvasResult.objectCount) failures.push(`Object count changed on reload: ${canvasResult.objectCount} -> ${afterReload.objectCount}`);
    if (!afterReload.bidiPersisted || afterReload.mainPortMode !== 'both' || afterReload.crmPortMode !== 'both') {
      failures.push(`Bidirectional wire/port mode lost on reload: ${JSON.stringify(afterReload)}`);
    }
    if (!serverCheck.ok || serverCheck.wire_count !== canvasResult.wireCount) {
      failures.push(`Server default.json wire sync mismatch: expected ${canvasResult.wireCount}, got ${JSON.stringify(serverCheck)}`);
    }
    if (cdp.exceptions.length) failures.push(`Uncaught page exceptions: ${JSON.stringify(cdp.exceptions)}`);

    console.log(JSON.stringify({ ok: failures.length === 0, failures, report }, null, 2));
    if (failures.length) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch((err) => {
  console.error('E2E_FATAL:', err);
  process.exit(1);
});
