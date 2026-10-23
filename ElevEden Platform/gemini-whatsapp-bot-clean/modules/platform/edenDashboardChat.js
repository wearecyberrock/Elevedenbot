'use strict';
const { canAccessTenant } = require('../access/policy');
const { edenSoul } = require('./hermesBrain');
const { sendToHermes, checkHermesHealth } = require('./hermesAdapter');

/**
 * Creates the production Eden Dashboard Chat handler.
 * Routes user messages to the real Hermes Agent engine with tool execution
 * for admins/creator, while preserving tenant isolation for staff/owners.
 */
function createEdenDashboardChat({ getBots = () => [], getManagerStatus = () => null, ask = null, repoRoot, env = process.env, ownerService } = {}) {
  return async (req, res) => {
    const actor = req.actor;
    if (!actor || actor.enabled === false || !['admin', 'owner', 'staff'].includes(actor.role)) {
      return res.status(401).json({ error: 'Login required', backend_route: 'error' });
    }

    const { ownerForDashboard, ownerConversation: defaultOwnerService } = require('./ownerConversation');
    const owner = ownerForDashboard(actor, env);

    if (req.body?.action === 'owner-transcript') {
      if (!owner) {
        return res.status(403).json({ error: 'Private owner access required', backend_route: 'error' });
      }
      const service = ownerService || defaultOwnerService;
      try {
        const result = await service.transcript(owner, req.body || {});
        return res.json(result);
      } catch (err) {
        return res.status(err.code === 'OWNER_BUSY' ? 423 : 503).json({ error: err.message, code: err.code, backend_route: 'error' });
      }
    }

    const message = String(req.body?.message || '').trim();
    if (!message || message.length > 8000) {
      return res.status(400).json({ error: 'Use a message between 1 and 8,000 characters.', backend_route: 'error' });
    }

    if (owner) {
      const service = ownerService || defaultOwnerService;
      try {
        const requestId = req.headers['x-request-id'] || req.body?.requestId || null;
        // Strict owner binding: never trust client history, client conversationId or client ownerSession
        const result = await service.turn(owner, {
          message,
          ...(requestId ? { requestId } : {}),
        });
        return res.json({
          reply: result.reply,
          backend_route: result.route || 'hermes-http',
          model: result.model || 'hermes-agent',
          provider: result.provider || 'unknown',
          requestId,
          clearance: { role: actor.role, isCreator: false, canManageSystem: true }
        });
      } catch (err) {
        const status = err.code === 'OWNER_BUSY' ? 423 : (err.code === 'OWNER_REQUEST_CONFLICT' ? 409 : 503);
        return res.status(status).json({
          error: err.message,
          code: err.code,
          backend_route: 'error',
          clearance: { role: actor.role, isCreator: false, canManageSystem: true }
        });
      }
    }

    const history = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-8)
      .filter(h => h && ['user', 'assistant'].includes(h.role) && typeof h.content === 'string')
      .map(h => ({ role: h.role, content: h.content.slice(0, 1000) }));

    const conversationId = String(req.body?.conversationId || actor.username || 'dashboard_default');
    const isCreator = actor.username === 'shakiradmin' || 
                      (process.env.CREATOR_PHONE && actor.phone === process.env.CREATOR_PHONE) || 
                      actor.isCreator === true;
    const isAdmin = actor.role === 'admin' || isCreator;

    // Test-only route inspection command (Proveability requirement)
    if (message.toLowerCase() === '/route' || message.toLowerCase() === '/inspect') {
      const health = await checkHermesHealth();
      return res.json({
        reply: `[Eden Diagnostics] Active backend route: **hermes**\n- Transport: ${health.transport.toUpperCase()}\n- Latency: ${health.latencyMs}ms\n- CLI Ready: ${health.cliReady ? 'YES' : 'NO'}\n- HTTP Daemon: ${health.httpEndpoint} (${health.httpHealthy ? 'ONLINE' : 'STANDBY'})\n- Conversation ID: ${conversationId}\n- User: ${actor.username} (Role: ${actor.role}, Creator Override: ${isCreator ? 'ACTIVE' : 'STANDARD'})`,
        backend_route: 'hermes',
        provenance: 'hermes_adapter_route_inspection',
        clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
      });
    }

    // High-Level Decision Verification Gate ("Yes" / "Approve")
    if (isAdmin && /^(?:yes(?:\s+(?:do\s+it|please|approve))?|approve|approved|proceed|confirm|yep|sure(?:\s+do\s+it)?)(?:\s+(p-[0-9a-z_-]+))?$/i.test(message)) {
      const match = message.match(/^(?:yes(?:\s+(?:do\s+it|please|approve))?|approve|approved|proceed|confirm|yep|sure(?:\s+do\s+it)?)(?:\s+(p-[0-9a-z_-]+))?$/i);
      const hermesProposals = require('./hermesProposals');
      const specificId = match?.[1];
      const pending = hermesProposals.list().filter(p => p.status === 'pending');
      const target = specificId ? pending.find(p => p.id.toLowerCase() === specificId.toLowerCase()) : pending[0];
      if (target) {
        try {
          const outcome = await hermesProposals.approve(target.id, { by: actor.username || 'owner', execute: true });
          return res.json({
            reply: `[Eden] ✅ High-level proposal ${target.id} ("${target.title}") approved and executed. ${outcome?.message || 'Completed successfully.'}`,
            backend_route: 'hermes',
            clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
          });
        } catch (err) {
          return res.status(500).json({
            error: `Failed to execute approved proposal ${target.id}: ${err.message}`,
            backend_route: 'hermes',
            clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
          });
        }
      } else {
        return res.json({
          reply: `[Eden] Full system control active. There are currently no pending high-level proposals requiring your approval.`,
          backend_route: 'hermes',
          clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
        });
      }
    }

    // Build navigation options
    const navigation = [
      { name: 'Home', url: '/hub', command: 'go home' },
      { name: 'Wahgwan Bot', url: '/studio', command: 'open my whatsapp bots' },
    ];
    for (const bot of getBots()) {
      if (!bot.enabled || !canAccessTenant(actor, bot.tenant)) continue;
      const url = actor.role === 'staff' ? bot.staff_view : bot.owner_view;
      if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) {
        navigation.push({ name: bot.name, url, command: 'open ' + bot.name });
      }
    }
    if (isAdmin) {
      navigation.push(
        { name: 'System', url: '/system', command: 'open system' },
        { name: 'Eden Brain', url: '/hermes-ui', command: 'open hermes ui' },
        { name: 'Angel work board', url: '/angel', command: 'open angel' },
      );
    }

    const clearance = {
      role: actor.role,
      isCreator,
      canManageSystem: isAdmin,
      canExecuteTools: isAdmin,
      navigation
    };
    if (isAdmin) clearance.managerStatus = getManagerStatus();

    // Context & Persona instruction
    const systemPrompt = edenSoul(repoRoot, { conversation: !isAdmin }) + '\n\n'
      + `You are Eden, backed by NousResearch Hermes Agent. You are communicating with user '${actor.username}' under clearance: ${actor.role}.\n`
      + (isAdmin
          ? 'You have FULL TOOL EXECUTION capability. You are the real Hermes Agent on the server. You can use workspace tools (terminal, bash, read_file, patch, web search, memory) to inspect the server, manage code, and assist the administrator. Creator override is enabled.'
          : 'You are in client/staff conversational mode. Tool execution is not permitted for non-administrators. Guide the user using their permitted navigation.')
      + '\nSERVER_VERIFIED_CLEARANCE=' + JSON.stringify(clearance);

    if (typeof ask === 'function') {
      try {
        const reply = await ask({ system: systemPrompt, history, message });
        return res.json({
          reply,
          brain: 'hermes-conversation',
          backend_route: 'hermes',
          toolSteps: [],
          clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
        });
      } catch (error) {
        const messages = {
          PROVIDER_QUOTA: 'Eden provider quota is exhausted or rate-limited. Try again after the provider limit resets.',
          PROVIDER_AUTH: 'Eden provider sign-in needs attention on the server.',
          RUNTIME_TIMEOUT: 'Eden took too long to respond. Please try again.',
        };
        const code = Object.hasOwn(messages, error?.code) ? error.code : 'RUNTIME_UNAVAILABLE';
        return res.status(503).json({
          code,
          error: messages[code] || error.message || 'Eden is unavailable right now. Your permitted workspace navigation still works.',
          backend_route: 'error',
          clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
        });
      }
    }

    try {
      const result = await sendToHermes({
        userId: actor.username || actor.id,
        conversationId,
        message,
        history,
        permissions: clearance,
        requestId: req.headers['x-request-id'] || null,
        systemPrompt
      });

      if (!result.success) {
        return res.status(503).json({
          error: result.reply,
          backend_route: result.backend_route,
          model: result.model || 'none',
          requestId: result.requestId,
          clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
        });
      }

      return res.json({
        reply: result.reply,
        backend_route: result.backend_route,
        model: result.model || (result.backend_route === 'antigravity' ? 'gemini-3.8-flash-low' : (process.env.HERMES_MODEL_NAME || 'hermes-agent')),
        requestId: result.requestId,
        toolSteps: result.toolSteps || [],
        clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
      });
    } catch (error) {
      return res.status(503).json({
        error: `[Eden Backend Error] Hermes execution failed: ${error.message}. No silent fallback used.`,
        backend_route: 'error',
        model: 'none',
        clearance: { role: actor.role, isCreator, canManageSystem: isAdmin }
      });
    }
  };
}

module.exports = { createEdenDashboardChat };
