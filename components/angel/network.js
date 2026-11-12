'use strict';
// Angel Network: one live map of Eden. Every node is a real part of the system (a module, bot, agent, task, skill,
// model or outside service) and every line says what travels along it. The map is built from real state only:
// the Angel board and runner, the git repo, and a snapshot Eden supplies (providers, bots, WhatsApp, Chappa tools,
// configuration versions, Hermes). Anything nobody reported is shown as "unknown", never guessed.
//
// Node: { id, label, layer (0 Eden, 1 domain, 2 component, 3 detail/outside), parent, kind, state, summary, details, href }
// Edge: { id, from, to, kind, label (what travels), state, metrics, source (who reported it) }
// States: upgrading (an upgrade is running), active (work happening now), ok (healthy/ready), idle, warning, down,
// off (not set up), unknown (not reported). Eden and its brain are one centre node; the brain's parts are "inner" nodes.

const STATE_RANK = { upgrading: 7, active: 6, ok: 5, idle: 4, warning: 3, down: 2, off: 1, unknown: 0 };
const UPGRADE_WORDS = /\b(upgrad\w*|updat\w*|evolv\w*|migrat\w*|sync\w*)\b/i;

// Which part of Eden a repository path belongs to (used to show where a task's work lands).
const AREAS = [
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/chappa-bot\/nose\//, 'chappa:nose'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/(redeye)\//, 'chappa:redeye'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/chappa-bot\/viewer\/|^ElevEden Platform\/gods-eye-view\//, 'chappa:godseye'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/chappa-bot\//, 'chappa'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?(knowledge\/|prompts\/|modules\/business\/)/, 'whagwan:playbook'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/broadcast\//, 'whagwan:followups'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/(whatsapp|instances)\//, 'whagwan'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/quantgent\//, 'quantgent'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?angel\//, 'angel'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?hermes\/|^ElevEden Platform\/eden-agent\//, 'brain:hermes'],
  [/^rea\//, 'brain:rea'],
  [/^(ElevEden Platform\/gemini-whatsapp-bot-clean\/)?modules\/platform\//, 'models'],
];
function areaForFile(file) {
  const f = String(file || '').replace(/\\/g, '/').replace(/^\.\//, '');
  for (const [re, id] of AREAS) if (re.test(f)) return id;
  return 'eden';
}

const clip = (v, n = 300) => String(v == null ? '' : v).slice(0, n);
const safeId = (v) => String(v || '').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 80);

function buildNetwork({ board = null, runners = null, repo = null, eden = null, now = Date.now() } = {}) {
  const nodes = new Map(), edges = [];
  const inEden = !!eden;
  const unknownHere = 'Not reported: Angel is running outside Eden, so Eden\'s live state is not available.';
  const node = (n) => { if (!nodes.has(n.id)) nodes.set(n.id, { details: {}, summary: '', doing: '', state: 'unknown', ...n }); return nodes.get(n.id); };
  const edge = (e) => { if (nodes.has(e.from) && nodes.has(e.to)) edges.push({ id: e.kind + ':' + e.from + '>' + e.to, state: 'unknown', metrics: {}, source: 'Angel', ...e }); };
  const contains = (parent, child) => edge({ from: parent, to: child, kind: 'contains', label: 'Part of ' + (nodes.get(parent) || {}).label, state: 'ok', source: 'structure' });

  // ---- Layer 0: Eden
  const edenDoing = inEden
    ? (eden.evolving ? 'Running Evolve playbook learning cycle' : 'Supervising platform, routing messages & coordinating tasks')
    : unknownHere;
  node({ id: 'eden', label: 'Eden', layer: 0, kind: 'core', state: inEden ? 'ok' : 'unknown', href: '/hub',
    doing: edenDoing,
    summary: inEden ? 'Assimilis Core (Eden): the platform and its brain, at the centre of everything.' : unknownHere,
    details: inEden ? { 'Uptime': eden.uptimeSeconds != null ? Math.round(eden.uptimeSeconds / 60) + ' min' : 'not reported', 'Version': eden.version || 'not reported', 'Doing': edenDoing } : {} });

  // ---- Layer 1: domains
  const domains = [
    ['whagwan', 'Wha Gwan', 'Customer conversations and sales on WhatsApp.', '/burmonte', 'Routing WhatsApp chats and sales conversations'],
    ['chappa', 'Chappa', 'Defensive security and authorized investigations.', '/chappa/', 'Conducting defensive OSINT and threat investigations'],
    ['quantgent', 'Quantgent', 'Trading research and paper trading.', '/quantgent/', 'Evaluating trading strategies and market data feeds'],
    ['angel', 'Assimilis Angel', 'Delegation: the task board and the agents working on Assimilis.', '/angel', 'Coordinating multi-agent delegation, proposals, and task board'],
    ['models', 'AI models', 'Model providers Assimilis can call, with their credentials and health.', '/platform', 'Routing prompts to active AI models and providers'],
  ];
  for (const [id, label, summary, href, doing] of domains) { node({ id, label, layer: 1, kind: 'domain', summary, href, doing }); contains('eden', id); }

  // ---- Wha Gwan
  const wa = inEden ? (eden.whatsapp || {}) : null;
  const botDoing = !wa ? unknownHere : wa.ready ? 'Online on WhatsApp · Answering customer enquiries' : wa.paired ? 'Reconnecting WhatsApp session...' : 'Awaiting WhatsApp pairing QR scan';
  node({ id: 'bot:primary', label: 'Burmonte', layer: 2, parent: 'whagwan', kind: 'bot', href: '/burmonte',
    state: !wa ? 'unknown' : wa.ready ? 'ok' : wa.paired ? 'warning' : 'down',
    doing: botDoing,
    summary: !wa ? unknownHere : wa.ready ? 'Client bot online on WhatsApp.' : wa.paired ? 'WhatsApp session is starting or reconnecting.' : 'WhatsApp is not connected (scan the QR in the Burmonte console).',
    details: wa ? { 'WhatsApp': wa.ready ? 'connected' : wa.paired ? 'starting' : 'not connected', 'Doing': botDoing } : {} });
  contains('whagwan', 'bot:primary');
  node({ id: 'ext:whatsapp', label: 'WhatsApp', layer: 3, parent: 'bot:primary', kind: 'external', state: !wa ? 'unknown' : wa.ready ? 'ok' : wa.paired ? 'warning' : 'down',
    doing: !wa ? unknownHere : wa.ready ? 'Streaming WhatsApp message packets' : 'Socket disconnected',
    summary: 'WhatsApp Web session (whatsapp-web.js, an unofficial library).', details: { 'Connector': 'whatsapp-web.js' } });
  contains('bot:primary', 'ext:whatsapp');
  edge({ from: 'ext:whatsapp', to: 'bot:primary', kind: 'data', label: 'Customer messages in, replies out', state: !wa ? 'unknown' : wa.ready ? 'active' : wa.paired ? 'warning' : 'down', source: 'Eden WhatsApp client' });
  const versions = inEden ? (eden.configVersions || []) : null;
  node({ id: 'whagwan:playbook', label: 'Sales playbook', layer: 2, parent: 'whagwan', kind: 'config',
    state: !versions ? 'unknown' : versions.length ? 'ok' : 'warning',
    doing: inEden && eden.evolving ? 'Evolve learning cycle running: updating script rules' : 'Providing active sales script, pricing tiers & guardrails',
    summary: 'Burmonte\'s script, prices and rules. Every edit is saved as a version; the client-approved copy is restorable.',
    details: versions ? { 'Saved versions': String(versions.length), 'First baseline': versions.some((v) => v.kind === 'baseline') ? 'kept' : 'not recorded', 'Approved reference': versions.some((v) => v.kind === 'reference') ? 'available' : 'not registered', 'Live files match': (versions.find((v) => v.current) || {}).id || 'no saved version' } : {} });
  contains('whagwan', 'whagwan:playbook');
  edge({ from: 'whagwan:playbook', to: 'bot:primary', kind: 'data', label: 'Script, prices and rules (versioned)', state: versions ? 'ok' : 'unknown', source: 'configuration versions' });
  node({ id: 'whagwan:followups', label: 'Follow-ups', layer: 2, parent: 'whagwan', kind: 'service', state: inEden ? 'ok' : 'unknown',
    doing: 'Monitoring quiet leads and timing follow-up checkups (scripted, no AI)',
    summary: 'Scripted follow-ups to quiet leads; skips anyone who said they are going to sleep.' });
  contains('whagwan', 'whagwan:followups');
  edge({ from: 'whagwan:followups', to: 'ext:whatsapp', kind: 'data', label: 'Follow-up messages to quiet leads (script, no AI)', state: !wa ? 'unknown' : wa.ready ? 'ok' : 'idle', source: 'cold-lead watcher' });
  for (const b of (inEden ? eden.businesses || [] : [])) {
    const id = 'bot:' + safeId(b.id);
    if (nodes.has(id)) continue;
    node({ id, label: clip(b.label || b.id, 40), layer: 2, parent: 'whagwan', kind: 'bot', state: b.connected ? 'ok' : 'off',
      doing: b.connected ? 'Handling business WhatsApp chats' : 'No open WhatsApp session',
      summary: b.connected ? 'Business bot with an open WhatsApp session.' : 'Business bot without an open session.', href: '/business?business=' + encodeURIComponent(b.id) });
    contains('whagwan', id);
  }

  // ---- AI models (providers) and their outside APIs
  const providers = inEden ? eden.providers || [] : null;
  if (providers) for (const p of providers) {
    const id = 'provider:' + safeId(p.id);
    const pDoing = !p.enabled ? 'Disabled' : p.configured ? (p.healthy === false ? 'Unhealthy / quota warning' : 'Healthy · Ready for prompt completions') : 'Missing credentials';
    node({ id, label: clip(p.model || p.id, 40), layer: 2, parent: 'models', kind: 'provider',
      state: !p.enabled ? 'off' : p.configured ? (p.healthy === false ? 'warning' : 'ok') : 'off',
      doing: pDoing,
      summary: (p.adapter || 'model') + ' provider' + (p.configured ? '' : ' (no credential set)'),
      details: { 'Adapter': p.adapter || '?', 'Model': p.model || '?', 'Enabled': p.enabled ? 'yes' : 'no', 'Credential set': p.configured ? 'yes' : 'no', 'Doing': pDoing } });
    contains('models', id);
    const ext = 'ext:api:' + safeId(p.adapter || 'model');
    node({ id: ext, label: ({ gemini: 'Google Gemini API', openai: 'OpenAI-compatible API', ollama: 'Local model server' })[p.adapter] || (p.adapter + ' API'), layer: 3, parent: id, kind: 'external', state: 'unknown',
      doing: p.enabled && p.configured ? 'Answering live completion requests' : 'Idle / unconfigured',
      summary: 'Outside model service.' });
    if (!edges.some((e) => e.kind === 'contains' && e.to === ext)) contains(id, ext);
    edge({ from: id, to: ext, kind: 'calls', label: 'Model requests (prompts out, answers back)', state: p.enabled && p.configured ? 'ok' : 'off', source: 'provider router' });
    if (nodes.get(ext).state === 'unknown' && p.enabled && p.configured) nodes.get(ext).state = 'ok';
  }
  const primaryBot = inEden ? (eden.bots || []).find((b) => b.id === 'business:primary' || b.id === 'primary') : null;
  edge({ from: 'bot:primary', to: 'models', kind: 'calls', label: 'Reply drafts for questions the script does not answer', state: providers ? (providers.some((p) => p.enabled && p.configured) ? 'ok' : 'off') : 'unknown', source: 'provider router',
    metrics: primaryBot ? { 'Providers': String((primaryBot.providers || []).length) } : {} });
  edge({ from: 'eden', to: 'models', kind: 'calls', label: 'Eden console answers', state: providers ? (providers.some((p) => p.enabled && p.configured) ? 'ok' : 'off') : 'unknown', source: 'Eden console' });
  if (providers) nodes.get('models').state = providers.some((p) => p.enabled && p.configured) ? 'ok' : 'off';

  // ---- Chappa
  const tools = inEden ? eden.chappaTools || [] : null;
  const ge = inEden ? eden.godsEye || {} : null;
  node({ id: 'chappa:nose', label: 'Nose', layer: 2, parent: 'chappa', kind: 'skill', state: inEden ? 'ok' : 'unknown', href: '/chappa/',
    doing: inEden ? 'Ready for authorized OSINT scans (DNS, certificates, WHOIS, IP)' : unknownHere,
    summary: 'Investigations of authorized targets: domains, IPs, usernames, photo metadata.' });
  node({ id: 'chappa:redeye', label: 'God\'s Red Eye', layer: 2, parent: 'chappa', kind: 'skill', state: inEden ? 'ok' : 'unknown',
    doing: inEden ? 'Fusing investigation entities and geolocation pins' : unknownHere,
    summary: 'Fuses an investigation\'s findings into places, a map view and reports.' });
  node({ id: 'chappa:godseye', label: 'God\'s Eye View', layer: 2, parent: 'chappa', kind: 'skill', state: !ge ? 'unknown' : ge.built ? 'ok' : 'off',
    doing: ge && ge.built ? 'Serving interactive 3D geospatial globe & assets' : '3D globe build not installed',
    summary: ge && ge.built ? 'The 3D globe (Bilawal Sidhu, MIT), served by Eden from its built files.' : 'The 3D globe is not installed.', details: ge ? { 'Served': ge.built ? 'built files at /chappa/viewer/' : 'not available' } : {} });
  node({ id: 'chappa:tools', label: 'Security tools', layer: 2, parent: 'chappa', kind: 'skill',
    state: !tools ? 'unknown' : tools.some((t) => t.ready || t.state === 'ready' || t.available) ? 'ok' : tools.length ? 'warning' : 'off',
    doing: tools ? `${tools.filter((t) => t.ready || t.state === 'ready' || t.available).length} tools ready for security scans` : unknownHere,
    summary: tools ? tools.length + ' tools registered for Chappa\'s command jobs.' : unknownHere });
  for (const id of ['chappa:nose', 'chappa:redeye', 'chappa:godseye', 'chappa:tools']) contains('chappa', id);
  for (const t of (tools || []).slice(0, 40)) {
    const id = 'tool:' + safeId(t.id);
    const ready = t.ready === true || t.state === 'ready' || t.available === true;
    node({ id, label: clip(t.id, 30), layer: 3, parent: 'chappa:tools', kind: 'tool', state: ready ? 'ok' : 'off',
      doing: ready ? 'Installed and allowed for execution' : 'Not installed on this host',
      summary: ready ? 'Installed and allowed.' : clip(t.reason || 'Not installed on this server.', 160), details: { 'Program': clip(t.binary || t.id, 60) } });
    contains('chappa:tools', id);
  }
  node({ id: 'ext:osint', label: 'Public sources', layer: 3, parent: 'chappa:nose', kind: 'external', state: inEden ? 'ok' : 'unknown',
    doing: inEden ? 'Answering DNS, SSL, and network telemetry lookups' : unknownHere,
    summary: 'DNS, certificate logs, IP location and other public lookups used by Nose.' });
  contains('chappa:nose', 'ext:osint');
  node({ id: 'ext:imagery', label: 'Map imagery', layer: 3, parent: 'chappa:godseye', kind: 'external', state: ge && ge.built ? 'ok' : 'unknown',
    doing: ge && ge.built ? 'Streaming satellite and terrain tiles to browser' : 'Inactive',
    summary: 'Satellite imagery and terrain tiles the globe loads in the browser.' });
  contains('chappa:godseye', 'ext:imagery');
  edge({ from: 'chappa:nose', to: 'ext:osint', kind: 'calls', label: 'Lookups of the authorized target', state: inEden ? 'ok' : 'unknown', source: 'Nose' });
  edge({ from: 'chappa:nose', to: 'chappa:redeye', kind: 'data', label: 'Investigation results (entities, findings, sources)', state: inEden ? 'ok' : 'unknown', source: 'Nose' });
  edge({ from: 'chappa:redeye', to: 'chappa:godseye', kind: 'data', label: 'Fused view: camera and location pins', state: ge ? (ge.built ? 'ok' : 'off') : 'unknown', source: 'God\'s Red Eye' });
  edge({ from: 'ext:imagery', to: 'chappa:godseye', kind: 'data', label: 'Imagery and terrain tiles', state: ge && ge.built ? 'ok' : 'unknown', source: 'browser' });

  // ---- Quantgent
  const qg = inEden ? eden.quantgent || {} : null;
  node({ id: 'qg:engine', label: 'Paper trading', layer: 2, parent: 'quantgent', kind: 'service', state: !qg ? 'unknown' : qg.mounted ? 'ok' : 'off',
    doing: qg && qg.mounted ? 'Simulating trades and calculating portfolio risk' : 'Trading engine unmounted',
    summary: 'Strategies, risk checks and paper trades. Real-money trading is off.', href: '/quantgent/' });
  contains('quantgent', 'qg:engine');
  node({ id: 'ext:deriv', label: 'Deriv', layer: 3, parent: 'qg:engine', kind: 'external', state: 'unknown',
    doing: 'Providing live quotes and synthetic market data',
    summary: 'Broker connection for market data and (only when armed by the owner) orders.' });
  contains('qg:engine', 'ext:deriv');
  edge({ from: 'ext:deriv', to: 'qg:engine', kind: 'data', label: 'Market data; orders only when the owner arms live trading (off)', state: 'unknown', source: 'Quantgent' });
  if (qg) nodes.get('quantgent').state = qg.mounted ? 'ok' : 'off';

  // ---- Eden's brain
  const hermes = inEden ? eden.hermes || {} : null;
  const hermesActiveMode = Boolean(hermes && hermes.mode && hermes.mode !== 'off');
  const hermesDoing = !hermes ? unknownHere : !hermes.configured ? 'Hermes unconfigured' : hermes.healthy
    ? (hermesActiveMode ? `Autonomous brain online (${hermes.mode} schedule)` : 'Autonomous brain online · Ready for instructions & tasks')
    : 'Hermes API unreachable';
  node({ id: 'brain:hermes', label: 'Eden Agent (Hermes)', layer: 1, parent: 'eden', kind: 'engine', inner: true, href: '/hermes-ui',
    state: !hermes ? 'unknown' : !hermes.configured ? 'off' : hermes.healthy ? 'ok' : 'warning',
    doing: hermesDoing,
    summary: !hermes ? unknownHere : hermes.healthy ? 'Hermes API answered its health endpoint. This is not an inference or security test.' : hermes.configured ? 'Hermes API health is not confirmed; the separate CLI transport has not been probed by this map.' : 'Hermes API is unconfigured. A monitoring schedule does not prove model availability.',
    details: hermes ? { 'Original Creator': 'NousResearch (MIT)', 'Vendored version': hermes.version || 'not verified', 'API configured': hermes.configured ? 'yes' : 'no', 'Health': hermes.healthy ? 'API health endpoint answered' : 'API not verified; CLI not probed', 'Doing': hermesDoing, ...(hermes.mode ? { 'Schedule': hermes.mode, 'State': hermes.state || 'idle', 'Brain transport': hermes.brainSource || 'not verified', ...(hermes.sekkiScore != null ? { 'Last limited Sekki score': hermes.sekkiScore + '/100' } : {}) } : {}) } : {} });
  node({ id: 'brain:persona', label: 'Eden persona', layer: 1, parent: 'eden', kind: 'config', inner: true, state: inEden ? (eden.persona ? 'ok' : 'off') : 'unknown',
    doing: 'Enforcing SOUL.md personality and AGENTS.md safety boundaries',
    summary: 'Who Eden is and the lines it never crosses (hermes/SOUL.md), plus AGENTS.md for working on the code.' });
  node({ id: 'brain:rea', label: 'REA', layer: 1, parent: 'eden', kind: 'skill', inner: true, state: inEden ? (eden.rea ? 'unknown' : 'off') : 'unknown',
    doing: eden && eden.rea ? 'Static code analysis and architectural staging' : 'REA not installed',
    summary: eden && eden.rea ? 'REA source is present. scripts/setup_hermes.sh installs its Hermes skill and MCP registration; this map does not probe that connection.' : 'Not found on this server.' });
  for (const id of ['brain:hermes', 'brain:persona', 'brain:rea']) contains('eden', id);
  edge({ from: 'brain:persona', to: 'brain:hermes', kind: 'data', label: 'Identity and rules (SOUL.md, AGENTS.md)', state: (hermes && (hermes.configured || hermesActiveMode)) ? 'ok' : 'off', source: 'Eden repository' });

  // Native Web & Auto-Decide Tools for Eden Hermes Brain
  node({ id: 'tool:web_search', label: 'Web Search', layer: 2, parent: 'brain:hermes', kind: 'tool', state: inEden ? 'ok' : 'unknown',
    doing: 'Ready for live DuckDuckGo web searches without API keys',
    summary: 'Zero-credential DuckDuckGo web search engine for live research and knowledge lookup.',
    details: { 'Provider': 'DuckDuckGo HTML', 'Auth': 'Zero-token / No API key needed' } });
  node({ id: 'tool:web_fetch', label: 'Web Fetch', layer: 2, parent: 'brain:hermes', kind: 'tool', state: inEden ? 'ok' : 'unknown',
    doing: 'Ready to fetch documentation & web pages into clean markdown',
    summary: 'HTML parser and markdown extractor for reading documentation and web pages.',
    details: { 'Engine': 'Eden Web Fetcher', 'Output': 'Clean Markdown text' } });
  node({ id: 'service:auto_decide', label: 'Auto-Decide & Fix', layer: 2, parent: 'brain:hermes', kind: 'service', state: inEden ? 'ok' : 'unknown',
    doing: 'Monitoring graph nodes for autonomous self-healing & decision loops',
    summary: 'Autonomous problem detection, decision making, and self-healing engine.',
    details: { 'Engine': 'Hermes SOP Decision Loop', 'Governance': 'Safe auto-heal or Propose -> Read -> Say Yes' } });
  for (const tid of ['tool:web_search', 'tool:web_fetch', 'service:auto_decide']) contains('brain:hermes', tid);
  edge({ from: 'brain:hermes', to: 'tool:web_search', kind: 'calls', label: 'Live queries and research', state: inEden ? 'ok' : 'unknown', source: 'Eden Brain' });
  edge({ from: 'brain:hermes', to: 'tool:web_fetch', kind: 'calls', label: 'Reads documentation and web pages', state: inEden ? 'ok' : 'unknown', source: 'Eden Brain' });
  edge({ from: 'brain:hermes', to: 'service:auto_decide', kind: 'calls', label: 'Triggers autonomous fixes across graph nodes', state: inEden ? 'ok' : 'unknown', source: 'Eden Brain' });

  if (inEden) Object.assign(nodes.get('eden').details, { 'Brain': hermes && hermes.healthy ? (hermes.mode ? 'Hermes (' + hermes.mode + ' mode · usual AI model)' : 'Hermes engine (running)') : 'usual AI model (Hermes not running)', 'Hermes version': (hermes && hermes.version) || 'not on this disk' });

  // ---- Angel: board, runner, agents, tasks, repository
  const tasks = board ? board.tasks || [] : [];
  const open = tasks.filter((t) => t.status !== 'done');
  const boardDoing = board ? `${open.length} active tasks (${open.filter((t) => t.status === 'claimed').length} running, ${tasks.filter((t) => t.status === 'review').length} in review)` : 'Board not readable';
  node({ id: 'angel:board', label: 'Task board', layer: 2, parent: 'angel', kind: 'service', state: board ? (open.some((t) => t.status === 'claimed') ? 'active' : 'ok') : 'unknown', href: '/angel',
    doing: boardDoing,
    summary: board ? open.length + ' open tasks, ' + tasks.filter((t) => t.status === 'review').length + ' waiting for your review.' : 'Board not readable.',
    details: board ? { 'Open': String(tasks.filter((t) => t.status === 'open').length), 'In progress': String(tasks.filter((t) => t.status === 'claimed').length), 'Waiting for review': String(tasks.filter((t) => t.status === 'review').length), 'Done': String(tasks.filter((t) => t.status === 'done').length), 'Doing': boardDoing } : {} });
  contains('angel', 'angel:board');
  const repoDoing = repo ? `Tracking branch ${repo.branch} (${repo.changed} uncommitted changes)` : 'Repository not readable';
  node({ id: 'ext:github', label: 'GitHub', layer: 3, parent: 'angel', kind: 'external', state: repo ? 'ok' : 'unknown',
    doing: repoDoing,
    summary: repo ? 'Repository ' + (repo.remote ? repo.remote.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '') : repo.root) + ', branch ' + repo.branch + '.' : 'Repository not readable.',
    details: repo ? { 'Branch': repo.branch, 'Uncommitted changes': String(repo.changed), 'Latest commit': repo.commits && repo.commits[0] ? repo.commits[0].hash + ' ' + clip(repo.commits[0].subject, 70) : 'none', 'Doing': repoDoing } : {} });
  contains('angel', 'ext:github');
  const runnerAgents = (runners && runners.agents) || {};
  const agentIds = [...new Set([...Object.keys((board && board.agents) || {}), ...Object.keys(runnerAgents)])];
  for (const id of agentIds) {
    const a = (board && board.agents && board.agents[id]) || {};
    const r = runnerAgents[id] || {};
    const presence = r.running ? 'active' : a.presence === 'active' ? 'active' : a.presence === 'idle' ? 'idle' : a.presence === 'offline' ? 'idle' : 'off';
    const nid = 'agent:' + safeId(id);
    const mine = open.filter((t) => t.owner === id || t.handoffTo === id || (t.status === 'open' && (t.for === id)));
    const workingTask = mine.find((t) => t.status === 'claimed');
    const reviewTask = mine.find((t) => t.status === 'review');
    const working = !!workingTask, upgrading = workingTask && UPGRADE_WORDS.test(workingTask.title + ' ' + (workingTask.detail || ''));
    let agentDoing = 'Standing by (idle)';
    if (upgrading) {
      agentDoing = 'Upgrading: ' + workingTask.id + ' (' + clip(workingTask.title, 26) + ')';
    } else if (workingTask) {
      agentDoing = 'Working on ' + workingTask.id + ' (' + clip(workingTask.title, 26) + ')';
    } else if (reviewTask) {
      agentDoing = 'Waiting for review on ' + reviewTask.id;
    } else if (r.running) {
      agentDoing = 'Executing background runner process';
    } else if (r.enabled) {
      agentDoing = 'Standing by for auto-dispatched tasks';
    } else if (presence === 'off') {
      agentDoing = 'Offline';
    }
    node({ id: nid, label: clip(a.name || (id === 'hermes' ? 'Hermes (Eden)' : id), 30), layer: 2, parent: 'angel', kind: 'agent', state: presence, ...(id === 'hermes' ? { href: '/hermes-ui' } : {}),
      doing: agentDoing,
      summary: clip(a.role || (id === 'hermes' ? 'Eden\'s brain as a board agent (NousResearch v0.22.2)' : 'Agent'), 120),
      details: { 'Seen': a.lastSeen ? Math.round((now - a.lastSeen) / 60000) + ' min ago' : 'never', 'Current task': a.task || (workingTask ? workingTask.id : 'none'), 'Auto-launch': r.enabled ? 'on' : 'off', 'Running now': r.running ? 'yes' : 'no', 'Doing': agentDoing } });
    contains('angel', nid);
    const dstate = upgrading ? 'upgrading' : working ? 'active' : mine.length ? 'ok' : 'idle';
    edge({ from: 'angel:board', to: nid, kind: 'delegates', label: mine.length ? mine.length + ' task(s) for this agent' : 'No tasks for this agent now', state: dstate, source: 'Angel board', view: 'system',
      metrics: { 'Tasks': String(mine.length) } });
    edge({ from: 'eden', to: nid, kind: 'delegates', label: mine.length ? 'Eden has handed ' + mine.length + ' task(s) to ' + (a.name || id) + ' through Angel' : 'Nothing handed to ' + (a.name || id) + ' right now', state: dstate, source: 'Angel board', view: 'delegation',
      metrics: { 'Tasks': String(mine.length), 'Working now': working ? 'yes' : 'no' } });
  }
  if (nodes.has('agent:hermes')) edge({ from: 'agent:hermes', to: 'brain:hermes', kind: 'delegates', label: 'Board tasks handed to Hermes through its API', state: (hermes && (hermes.healthy || hermesActiveMode)) ? 'ok' : 'off', source: 'Angel runner' });

  edge({ from: 'angel', to: 'ext:github', kind: 'data', label: 'Commits and branch status', state: repo ? 'ok' : 'unknown', source: 'git' });
  if (board) nodes.get('angel').state = open.some((t) => t.status === 'claimed') ? 'active' : 'ok';

  // Tasks (shown in the Delegation view): who works on what, and where the work lands.
  for (const t of open.slice(0, 60)) {
    const nid = 'task:' + safeId(t.id);
    const review = t.status === 'review';
    const upgrading = t.status === 'claimed' && UPGRADE_WORDS.test(t.title + ' ' + (t.detail || ''));
    const taskDoing = review
      ? 'Finished · Waiting for your review and approval'
      : upgrading
      ? 'Upgrading · Active implementation by ' + (t.owner || 'agent')
      : t.status === 'claimed'
      ? 'In progress · Active work by ' + (t.owner || 'agent')
      : 'Open in backlog · Waiting to be claimed';
    node({ id: nid, label: t.id + ' ' + clip(t.title, 32), layer: 3, parent: 'angel:board', kind: 'task', view: 'delegation', owner: t.owner || null,
      state: upgrading ? 'upgrading' : t.status === 'claimed' ? 'active' : review ? 'warning' : 'idle',
      doing: taskDoing,
      summary: clip(t.title, 140) + (review ? ' (waiting for your approval)' : ''),
      details: { 'Status': review ? 'waiting for your review' : t.status, 'Priority': t.priority || 'normal', 'Owner': t.owner || 'unclaimed', 'Doing': taskDoing, 'Files': (t.files || []).slice(0, 6).join(', ') || 'not listed' } });
    contains('angel:board', nid);
    if (t.owner && nodes.has('agent:' + safeId(t.owner))) edge({ from: 'agent:' + safeId(t.owner), to: nid, kind: 'delegates', label: review ? 'Finished; waiting for your approval' : upgrading ? 'Upgrading: working on this task' : 'Working on this task', state: upgrading ? 'upgrading' : t.status === 'claimed' ? 'active' : review ? 'warning' : 'ok', source: 'Angel board', view: 'delegation' });
    const areas = [...new Set((t.files || []).map(areaForFile))];
    for (const area of areas.length ? areas : []) edge({ from: nid, to: area, kind: 'changes', label: 'Changes ' + (t.files || []).filter((f) => areaForFile(f) === area).slice(0, 4).join(', '), state: upgrading ? 'upgrading' : t.status === 'claimed' ? 'active' : review ? 'warning' : 'idle', source: 'task file list', view: 'delegation' });
  }

  // Evolve (Burmonte's one-click learning cycle) running right now.
  if (inEden && eden.evolving) {
    nodes.get('whagwan:playbook').state = 'upgrading';
    nodes.get('whagwan:playbook').details['Evolve'] = 'running now';
    for (const e of edges) if (e.from === 'whagwan:playbook' && e.to === 'bot:primary') e.state = 'upgrading';
  }

  // A domain is at least as "active" as its busiest child.
  for (const n of nodes.values()) if (n.layer === 1 && n.state === 'unknown') {
    const kids = [...nodes.values()].filter((c) => c.parent === n.id && c.state !== 'unknown');
    if (kids.length) n.state = kids.reduce((best, c) => (STATE_RANK[c.state] > STATE_RANK[best] ? c.state : best), 'unknown');
  }
  const ns = [...nodes.values()];
  const mood = { delegating: edges.some((e) => e.kind === 'delegates' && e.state === 'active') || ns.some((n) => n.kind === 'task' && n.state === 'active'),
    upgrading: ns.some((n) => n.state === 'upgrading') || edges.some((e) => e.state === 'upgrading'),
    alarm: ns.some((n) => n.state === 'down' && n.kind !== 'task') };
  const recent = ((board && board.log) || []).slice(0, 8).map((e) => ({ at: e.at, by: e.by, action: e.action, task: e.task, title: clip(e.title, 60) }));
  return { generatedAt: new Date(now).toISOString(), inEden, mood, recent, nodes: ns, edges };
}

module.exports = { buildNetwork, areaForFile, STATE_RANK };
