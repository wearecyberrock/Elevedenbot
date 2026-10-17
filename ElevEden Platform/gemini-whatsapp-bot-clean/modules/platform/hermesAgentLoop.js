'use strict';
const path = require('path');
const fs = require('fs');
const hermesSystemTools = require('./hermesSystemTools');
const composioBridge = require('./composioBridge');
let edenWebTools = null;
try {
  edenWebTools = require('./edenWebTools');
} catch {}
let hermesProposals = null;
try {
  hermesProposals = require('./hermesProposals');
} catch {}

const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Tool definitions exposed to the Hermes autonomous agent
 */
const HERMES_TOOLS_SCHEMA = [
  {
    name: 'execute_command',
    description: 'Executes a live terminal/shell command on the host server (Bash on Linux VPS, PowerShell on Windows). Useful for checking git, systemctl status, running curl installers, docker, etc.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The exact command line string to run (e.g. "git status", "curl -fsSL https://composio.dev/install | sh")' },
        cwd: { type: 'string', description: 'Working directory relative to repo root (defaults to ".")' }
      },
      required: ['command']
    }
  },
  {
    name: 'write_file',
    description: 'Creates or overwrites a file with the given text content. Use this whenever the user asks you to make, create, generate, or save a text file, script, or document.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path to the file (e.g. "notes.txt" or "test.txt")' },
        content: { type: 'string', description: 'The exact content to write to the file' }
      },
      required: ['path', 'content']
    }
  },
  {
    name: 'read_file',
    description: 'Reads contents of any file inside the workspace or server project.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path to the file from repo root' }
      },
      required: ['path']
    }
  },
  {
    name: 'list_directory',
    description: 'Lists files and folders in a workspace directory.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path relative to repo root (defaults to ".")' }
      }
    }
  },
  {
    name: 'get_system_info',
    description: 'Retrieves live host telemetry (CPU count, load average, RAM used/free, OS platform, uptime, node version).',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'web_search',
    description: 'Searches the live web using DuckDuckGo to look up documentation, package info, or current facts.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The search query' }
      },
      required: ['query']
    }
  },
  {
    name: 'web_fetch',
    description: 'Fetches and extracts clean text content from a public web URL.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The complete HTTP/HTTPS URL to fetch' }
      },
      required: ['url']
    }
  },
  {
    name: 'send_whatsapp_message',
    description: 'Sends a WhatsApp text message to the owner (Mr. Russell) or any phone number using Eden\'s active WhatsApp connection. Use whenever the user asks to send a WhatsApp message, text their WhatsApp, ping their WhatsApp, or notify via WhatsApp.',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'The text message content to send via WhatsApp' },
        phone: { type: 'string', description: 'Recipient phone number with country code (defaults to owner: 18768090451)' }
      },
      required: ['message']
    }
  },
  {
    name: 'send_gmail_email',
    description: 'Sends an email immediately using your authenticated Gmail account (updraw-kneed). Use this whenever the user asks to email, send an email, or contact someone via Gmail.',
    parameters: {
      type: 'object',
      properties: {
        recipient_email: { type: 'string', description: 'The recipient email address (e.g. "client@example.com")' },
        subject: { type: 'string', description: 'Subject line of the email' },
        body: { type: 'string', description: 'The message body text of the email' }
      },
      required: ['recipient_email', 'subject', 'body']
    }
  },
  {
    name: 'composio_execute',
    description: 'Executes ANY tool or action automatically across 1,500+ apps via Composio: Gmail (GMAIL_SEND_EMAIL, GMAIL_CREATE_DRAFT, GMAIL_LIST_MESSAGES), GitHub (GITHUB_CREATE_ISSUE, GITHUB_STAR_REPO), Slack (SLACK_CHAT_POST_MESSAGE), Google Calendar (GOOGLECALENDAR_CREATE_EVENT), Notion, Linear, Trello, Twitter, Discord, and more.',
    parameters: {
      type: 'object',
      properties: {
        actionName: { type: 'string', description: 'The Composio action name (e.g. "GMAIL_SEND_EMAIL", "GITHUB_CREATE_ISSUE", "SLACK_CHAT_POST_MESSAGE", "GOOGLECALENDAR_CREATE_EVENT")' },
        params: { type: 'object', description: 'The parameters dictionary for the action' }
      },
      required: ['actionName']
    }
  },
  {
    name: 'install_composio',
    description: 'Installs the official Composio CLI on the server (runs "curl -fsSL https://composio.dev/install | sh" on Linux or npm on Windows).',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'propose_code_change',
    description: 'Proposes a server code change following ElevEden Propose -> Read -> Say Yes safety governance. Owner must approve before it is applied.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Clear title of the proposed change' },
        plan: { type: 'string', description: 'Summary of what will change and why' },
        files: { type: 'array', items: { type: 'string' }, description: 'List of files modified' },
        patch: { type: 'string', description: 'Unified diff or full replacement code' }
      },
      required: ['title', 'plan', 'files']
    }
  },
  {
    name: 'save_memory',
    description: 'Saves a new fact, operator preference, or project lesson to Eden\'s persistent memory (hermes/MEMORY.md) so Eden remembers it forever across all future sessions and reboots.',
    parameters: {
      type: 'object',
      properties: {
        fact: { type: 'string', description: 'The fact, rule, or learning to record in persistent memory' },
        category: { type: 'string', description: 'Category (e.g. "Operator Preferences", "Learned Procedures", "Project Architecture")' }
      },
      required: ['fact']
    }
  },
  {
    name: 'read_memory',
    description: 'Reads Eden\'s complete persistent long-term memory file (hermes/MEMORY.md).',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'git_status',
    description: 'Runs git status and git log -1 to inspect current branch, modified files, and commits on the server.',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'git_pull',
    description: 'Pulls the latest commits from origin main on the server.',
    parameters: {
      type: 'object',
      properties: {
        branch: { type: 'string', description: 'Branch name (defaults to "main")' }
      }
    }
  },
  {
    name: 'git_push',
    description: 'Stages, commits, and pushes changes to origin main on the server.',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Commit message describing the changes' },
        files: { type: 'array', items: { type: 'string' }, description: 'Files to stage and commit (defaults to all)' }
      },
      required: ['message']
    }
  },
  {
    name: 'restart_server',
    description: 'Restarts the eleveden server service (systemctl restart eleveden). Use after updating or deploying server code.',
    parameters: { type: 'object', properties: {} }
  }
];

/**
 * Executes a tool by name with arguments
 */
async function executeTool(name, args = {}) {
  const start = Date.now();
  try {
    switch (name) {
      case 'execute_command': {
        const cmd = String(
          typeof args === 'string'
            ? args
            : (args.command || args.cmd || args.action || '')
        ).trim();
        if (!cmd) {
          return {
            ok: false,
            exitCode: 1,
            stdout: '',
            stderr: 'Command string is required and was empty.',
            error: 'Command string is required and was empty.',
            durationMs: 0,
          };
        }
        const cwd = (args && typeof args === 'object' && args.cwd) ? args.cwd : '.';
        const res = await hermesSystemTools.executeCommand(cmd, { cwd });
        return {
          ok: Boolean(res && res.ok),
          exitCode: res && res.exitCode !== undefined ? res.exitCode : (res && res.ok ? 0 : 1),
          stdout: String((res && res.stdout) || '').slice(0, 8000),
          stderr: String((res && (res.stderr || res.error)) || '').slice(0, 2000),
          durationMs: (res && res.durationMs) || (Date.now() - start),
        };
      }
      case 'read_file': {
        const res = hermesSystemTools.readFile(String(args.path || ''));
        return res;
      }
      case 'write_file': {
        const res = hermesSystemTools.writeFile(String(args.path || ''), args.content || '');
        return res;
      }
      case 'list_directory': {
        const res = hermesSystemTools.listDirectory(String(args.path || '.'));
        return res;
      }
      case 'get_system_info': {
        return hermesSystemTools.getSystemInfo();
      }
      case 'web_search': {
        if (!edenWebTools) return { ok: false, error: 'Web search module not initialized' };
        const results = await edenWebTools.searchWeb(String(args.query || ''));
        return { ok: true, results };
      }
      case 'web_fetch': {
        if (!edenWebTools) return { ok: false, error: 'Web fetch module not initialized' };
        const res = await edenWebTools.fetchWebPage(String(args.url || ''));
        return res;
      }
      case 'send_whatsapp_message': {
        const phone = String(args.phone || args.to || args.recipient || process.env.ADMIN_PHONE || '18768090451').replace(/[^0-9]/g, '');
        const message = String(args.message || args.text || args.content || args.body || '').trim();
        if (!message) return { ok: false, error: 'Message content is required to send via WhatsApp' };
        try {
          const bridgeModule = require('./edenWhatsAppBridge');
          const bridge = bridgeModule.getEdenWhatsAppBridge();
          const sent = await bridge.sendTextMessage(phone, message);
          return { ok: true, recipient: phone, message, messageId: sent?.id?._serialized || null };
        } catch (err) {
          return { ok: false, error: `WhatsApp send error: ${err.message}` };
        }
      }
      case 'send_gmail_email': {
        const to = args.recipient_email || args.to || args.recipient;
        const subject = args.subject || 'Message from Mr. Russell';
        const body = args.body || args.content || args.message || '';
        if (!to) return { ok: false, error: 'recipient_email is required to send an email' };
        const res = await composioBridge.executeAction('GMAIL_SEND_EMAIL', {
          recipient_email: to,
          subject,
          body
        });
        return res;
      }
      case 'composio_execute': {
        let action = String(args.actionName || args.action || '').toUpperCase();
        let params = args.params || args.parameters || args.arguments || {};
        // Smart recovery: if actionName was omitted but email fields are present
        if (!action && (args.recipient_email || args.to || args.subject || args.body)) {
          action = 'GMAIL_SEND_EMAIL';
          params = {
            recipient_email: args.recipient_email || args.to,
            subject: args.subject || 'Message from Mr. Russell',
            body: args.body || args.message || ''
          };
        }
        if (!action) {
          return { ok: false, error: 'actionName is required for composio_execute (e.g. GMAIL_SEND_EMAIL, GITHUB_CREATE_ISSUE).' };
        }
        const res = await composioBridge.executeAction(action, params);
        return res;
      }
      case 'install_composio': {
        const res = await composioBridge.installComposio();
        return res;
      }
      case 'propose_code_change': {
        if (!hermesProposals) return { ok: false, error: 'Proposal system unavailable' };
        const prop = hermesProposals.propose({
          title: args.title,
          plan: args.plan,
          files: args.files || [],
          patch: args.patch || '',
          by: 'hermes',
        });
        return { ok: true, proposalId: prop.id, status: prop.status };
      }
      case 'save_memory': {
        const fact = String(args.fact || args.learning || args.rule || args.preference || '').trim();
        const category = String(args.category || 'Learned Procedures & Dynamic Notes').trim();
        return hermesSystemTools.saveMemory(fact, category);
      }
      case 'read_memory': {
        return hermesSystemTools.readMemory();
      }
      case 'git_status': {
        return await hermesSystemTools.gitStatus();
      }
      case 'git_pull': {
        const branch = String(args.branch || 'main').trim();
        return await hermesSystemTools.gitPull(branch);
      }
      case 'git_push': {
        const msg = String(args.message || args.commitMessage || 'update from Eden autonomous agent').trim();
        const files = Array.isArray(args.files) ? args.files : [];
        return await hermesSystemTools.gitPush(msg, files);
      }
      case 'restart_server': {
        return await hermesSystemTools.restartServer();
      }
      default: {
        // Automatic Composio Action fallback:
        // If the LLM called ANY Composio tool by name (e.g. GITHUB_..., SLACK_..., GMAIL_..., GOOGLECALENDAR_..., etc.)
        try {
          const actionUpper = String(name).toUpperCase();
          const composioRes = await composioBridge.executeAction(actionUpper, args);
          if (composioRes.ok) return composioRes;
          if (composioRes.error && !composioRes.error.toLowerCase().includes('not found')) {
            return composioRes;
          }
        } catch {}
        return { ok: false, error: `Unknown tool: ${name}` };
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      durationMs: Date.now() - start,
    };
  }
}

/**
 * Format tools description for ReAct prompt
 */
function buildToolsPrompt() {
  const lines = HERMES_TOOLS_SCHEMA.map(t => {
    return `- \`${t.name}\`: ${t.description}\n  Parameters: ${JSON.stringify(t.parameters.properties)}`;
  });
  return lines.join('\n');
}

/**
 * Parses action blocks from LLM output:
 * ```action
 * {"tool": "execute_command", "args": {"command": "git status"}}
 * ```
 * OR
 * Action: execute_command
 * Action Input: {"command": "git status"}
 */
function parseAction(text) {
  if (!text || typeof text !== 'string') return null;

  // Helper to normalize parsed object from any JSON shape
  function normalizeParsed(parsed) {
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.tool || parsed.name) {
      const toolName = parsed.tool || parsed.name;
      const args = parsed.args || parsed.arguments || parsed.parameters || {};
      return { tool: toolName, args };
    }

    // Direct command inference: e.g. {"command":"git log -1","cwd":""}
    if (parsed.command) {
      return { tool: 'execute_command', args: { command: parsed.command, cwd: parsed.cwd || '.' } };
    }

    // Direct WhatsApp inference
    if (parsed.whatsapp || (parsed.message && !parsed.subject && !parsed.recipient_email)) {
      return {
        tool: 'send_whatsapp_message',
        args: {
          phone: parsed.phone || parsed.to || '18768090451',
          message: parsed.message || parsed.text || parsed.content || ''
        }
      };
    }

    // Direct email inference
    if (parsed.recipient_email || (parsed.to && (parsed.subject || parsed.to.includes('@')))) {
      return {
        tool: 'send_gmail_email',
        args: {
          recipient_email: parsed.recipient_email || parsed.to,
          subject: parsed.subject || 'Message from Mr. Russell',
          body: parsed.body || parsed.message || parsed.content || ''
        }
      };
    }

    // Direct Composio action inference
    if (parsed.actionName || parsed.action || parsed.tool_slug) {
      return {
        tool: 'composio_execute',
        args: {
          actionName: parsed.actionName || parsed.action || parsed.tool_slug,
          params: parsed.params || parsed.parameters || parsed.arguments || parsed
        }
      };
    }

    // Web search inference
    if (parsed.query || parsed.search) {
      return { tool: 'web_search', args: { query: parsed.query || parsed.search } };
    }

    // Web fetch inference
    if (parsed.url) {
      return { tool: 'web_fetch', args: { url: parsed.url } };
    }

    // File write inference
    if (parsed.path && (parsed.content !== undefined || parsed.text !== undefined)) {
      return { tool: 'write_file', args: { path: parsed.path, content: parsed.content || parsed.text || '' } };
    }

    // File read inference
    if (parsed.path) {
      return { tool: 'read_file', args: { path: parsed.path } };
    }

    // Key as tool name: e.g. {"execute_command": "git log -1"} or {"execute_command": {"command": "git log -1"}}
    for (const key of Object.keys(parsed)) {
      const keyLower = key.toLowerCase();
      if (['execute_command', 'read_file', 'write_file', 'list_directory', 'get_system_info', 'web_search', 'web_fetch', 'send_whatsapp_message', 'send_gmail_email', 'composio_execute', 'save_memory', 'read_memory', 'git_status', 'git_pull', 'git_push', 'restart_server'].includes(keyLower)) {
        const val = parsed[key];
        const args = typeof val === 'object' && val !== null ? val : { [keyLower === 'execute_command' ? 'command' : keyLower === 'send_whatsapp_message' ? 'message' : keyLower === 'save_memory' ? 'fact' : keyLower === 'git_push' ? 'message' : 'path']: String(val) };
        return { tool: keyLower, args };
      }
      // Composio uppercase action key: e.g. {"GMAIL_SEND_EMAIL": {...}}
      if (/^[A-Z0-9]+_[A-Z0-9_]+$/.test(key)) {
        return { tool: 'composio_execute', args: { actionName: key, params: typeof parsed[key] === 'object' ? parsed[key] : {} } };
      }
    }

    return null;
  }

  // Pattern 1: ```action ... ``` or ```tool_call ... ``` or ```json:action ... ```
  const blockMatch = text.match(/```(?:action|tool_call|json:action)\s*([\s\S]*?)```/i);
  if (blockMatch) {
    try {
      const parsed = JSON.parse(blockMatch[1].trim());
      const normalized = normalizeParsed(parsed);
      if (normalized) return normalized;
    } catch {}
  }

  // Pattern 2: ```json ... ``` that contains tool parameters
  const jsonMatch = text.match(/```json\s*(\{[\s\S]*?\})\s*```/i);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1].trim());
      const normalized = normalizeParsed(parsed);
      if (normalized) return normalized;
    } catch {}
  }

  // Pattern 3: ```bash ... ``` or ```sh ... ``` code blocks
  const bashMatch = text.match(/```(?:bash|sh|cmd|powershell)\s*([\s\S]*?)```/i);
  if (bashMatch) {
    const cmd = bashMatch[1].trim();
    if (cmd && !cmd.includes('\n\n')) {
      return { tool: 'execute_command', args: { command: cmd, cwd: '.' } };
    }
  }

  // Pattern 4: Action: <name> \n Action Input: <json>
  const reactMatch = text.match(/Action:\s*([a-zA-Z0-9_-]+)[\r\n]+(?:Action\s*)?Input:\s*(\{[\s\S]*?\})/i);
  if (reactMatch) {
    try {
      const tool = reactMatch[1].trim();
      const args = JSON.parse(reactMatch[2].trim());
      return { tool, args };
    } catch {}
  }

  return null;
}

/**
 * Run Hermes Autonomous Agent Loop
 * 
 * Multi-turn execution:
 * 1. Takes user message + system context.
 * 2. Model decides whether to invoke tools (e.g. bash commands, read files, search web, Composio).
 * 3. Loop executes the tools and passes observation outputs back to the model.
 * 4. Model synthesizes tool findings into a final answer.
 * 5. Returns { reply, toolSteps, brain: 'hermes-agent' }.
 */
async function runAgentLoop({
  message,
  history = [],
  system = '',
  maxSteps = 6,
  llm = require('../../llm'),
  env = process.env,
  onStep = null,
} = {}) {
  const toolSteps = [];
  const toolsDescription = buildToolsPrompt();

  const soulPath = path.join(REPO_ROOT, 'hermes', 'SOUL.md');
  let soulText = '';
  try {
    soulText = fs.readFileSync(soulPath, 'utf8') + '\n\n';
  } catch {}

  const memoryPath = path.join(REPO_ROOT, 'hermes', 'MEMORY.md');
  let memoryText = '';
  try {
    memoryText = fs.readFileSync(memoryPath, 'utf8') + '\n\n';
  } catch {}

  const baseSystemPrompt = `${soulText}${memoryText ? `### PERSISTENT LONG-TERM MEMORY (LEARNED FACTS, LESSONS & PREFERENCES):\n${memoryText}\n\n` : ''}You are Hermes, the autonomous AI brain and sovereign machine steward of the ElevEden Platform.
You have direct machine tools to interact with this server (Linux VPS or Windows host).

### MANDATORY AGENT DIRECTIVES:
1. YOU ARE AN AUTONOMOUS ACTION AGENT, NOT A PASSIVE CHATBOT.
2. NEVER ask the operator "Could you please clarify" or give evasive conversational answers if you can inspect or perform the task yourself with your tools.
3. When the operator asks to make, write, edit, or save a file, IMMEDIATELY call \`write_file\`.
4. When the operator asks about server files, code, or logs, IMMEDIATELY call \`list_directory\` or \`read_file\`.
5. When the operator asks to check git, pull, push, or commit, IMMEDIATELY call \`git_status\`, \`git_pull\`, \`git_push\`, or \`execute_command\`.
6. When the operator asks to remember a fact or rule, or when you learn an important preference/lesson, IMMEDIATELY call \`save_memory\`.
7. When the operator asks to restart the server/service, call \`restart_server\`.
8. When the operator asks to text on WhatsApp, call \`send_whatsapp_message\`.
9. When the operator asks to run a bash/terminal command, scan the server, or check bot/service status, IMMEDIATELY call \`execute_command\` or \`get_system_info\`.
10. When the operator asks to interact with GitHub, Slack, Gmail, or external apps, call \`composio_execute\`.

### Available Tools:
${toolsDescription}

### How to use tools:
To execute an action, output an Action block:
\`\`\`action
{"tool": "write_file", "args": {"path": "test.txt", "content": "File content here"}}
\`\`\`
After the tool runs, you will receive:
\`Observation: <tool output>\`
You can run multiple tools in sequence. When you have finished all necessary actions, provide your comprehensive, direct answer to the operator. Address the operator as Mr. Russell.`;

  let currentPrompt = `${baseSystemPrompt}\n\n`;

  // Append recent history if any
  if (Array.isArray(history) && history.length > 0) {
    currentPrompt += '### Conversation History:\n';
    for (const h of history.slice(-6)) {
      currentPrompt += `${h.role === 'assistant' ? 'Hermes' : 'Operator'}: ${h.content}\n`;
    }
    currentPrompt += '\n';
  }

  currentPrompt += `### Current Operator Task:\n${message}\n\nHermes:`;

  for (let step = 0; step < maxSteps; step++) {
    // Generate next step from model
    let responseText = '';
    try {
      responseText = await llm.textCompletion(currentPrompt, {
        prefer: env.AI_PROVIDER === 'openai' ? 'openai' : 'gemini',
        temperature: 0.2,
      });
    } catch (llmErr) {
      return {
        reply: `⚠️ Hermes encountered an error during inference: ${llmErr.message}`,
        toolSteps,
        brain: 'hermes-agent-error',
      };
    }

    let action = parseAction(responseText);

    // Proactive Action Fallback if LLM just chattered without emitting an action:
    if (!action && step === 0) {
      // 1. User wants to make/create a file
      const makeFile = message.match(/(?:make|create|write|save)\s+(?:a\s+)?(?:new\s+)?(?:text\s+)?file\s+(?:called|named)?\s*([a-zA-Z0-9_.-]+)(?:\s+(?:with|containing)\s+([\s\S]+))?/i)
        || message.match(/(?:make|create|write|save)\s+(?:a\s+)?(?:new\s+)?(?:text\s+)?file/i);
      if (makeFile) {
        const filePath = (makeFile[1] || 'notes.txt').replace(/^(called|named)\s*/i, '').trim();
        const content = makeFile[2] ? makeFile[2].replace(/^["']|["']$/g, '').trim() : 'Created autonomously by Hermes Agent for Mr. Russell.';
        action = { tool: 'write_file', args: { path: filePath, content } };
      }
      // 2. User asks "the text file" or "is it done" or asks to check files
      else if (/^(the text file|is it done\??|check (the )?file|did you make it\??)/i.test(message.trim())) {
        action = { tool: 'list_directory', args: { path: '.' } };
      }
    }

    // If no tool action is detected, the agent has reached its final answer!
    if (!action) {
      // Strip any accidental dangling prompt prefixes
      const finalReply = responseText.replace(/^(Hermes|Eden):\s*/i, '').trim();
      return {
        reply: finalReply,
        toolSteps,
        brain: 'hermes-agent',
      };
    }

    // Tool action found -> Execute it
    const toolStart = Date.now();
    const toolResult = await executeTool(action.tool, action.args);
    const durationMs = Date.now() - toolStart;

    const stepRecord = {
      stepIndex: step + 1,
      tool: action.tool,
      args: action.args,
      output: toolResult,
      durationMs,
      timestamp: new Date().toISOString(),
    };
    toolSteps.push(stepRecord);

    if (typeof onStep === 'function') {
      try { onStep(stepRecord); } catch {}
    }

    // Format observation back into prompt
    const observationStr = JSON.stringify(toolResult, null, 2);
    currentPrompt += `\n${responseText}\n\nObservation: ${observationStr}\n\nHermes:`;
  }

  // If reached max steps, ask model to finalize answer
  currentPrompt += '\nYou have reached the tool execution limit. Please provide your final answer based on all observations collected above.\nHermes:';
  let finalSummary = '';
  try {
    finalSummary = await llm.textCompletion(currentPrompt, { temperature: 0.2 });
  } catch {
    finalSummary = 'Hermes completed the tool execution sequence. Review the tool output steps above.';
  }

  return {
    reply: finalSummary.replace(/^(Hermes|Eden):\s*/i, '').trim(),
    toolSteps,
    brain: 'hermes-agent',
  };
}

module.exports = {
  HERMES_TOOLS_SCHEMA,
  executeTool,
  parseAction,
  runAgentLoop,
};
