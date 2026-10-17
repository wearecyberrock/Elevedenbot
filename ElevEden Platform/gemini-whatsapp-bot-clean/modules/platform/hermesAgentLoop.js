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
    name: 'composio_execute',
    description: 'Executes an action on 1,500+ apps (GitHub, Gmail, Slack, Google Calendar, Notion, Linear, Trello, Twitter, etc.) via Composio.',
    parameters: {
      type: 'object',
      properties: {
        actionName: { type: 'string', description: 'The Composio action name (e.g. "github_create_issue", "slack_send_message")' },
        params: { type: 'object', description: 'The parameters for the Composio action' }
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
        const cmd = String(args.command || '');
        const res = await hermesSystemTools.executeCommand(cmd, { cwd: args.cwd || '.' });
        return {
          ok: res.ok,
          exitCode: res.exitCode,
          stdout: res.stdout.slice(0, 8000),
          stderr: res.stderr.slice(0, 2000),
          durationMs: res.durationMs,
        };
      }
      case 'read_file': {
        const res = hermesSystemTools.readFile(String(args.path || ''));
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
      case 'composio_execute': {
        const res = await composioBridge.executeAction(String(args.actionName || ''), args.params || {});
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
      default:
        return { ok: false, error: `Unknown tool: ${name}` };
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

  // Pattern 1: ```action ... ```
  const blockMatch = text.match(/```(?:action|tool_call|json:action)\s*([\s\S]*?)```/i);
  if (blockMatch) {
    try {
      const parsed = JSON.parse(blockMatch[1].trim());
      if (parsed.tool || parsed.name) {
        return {
          tool: parsed.tool || parsed.name,
          args: parsed.args || parsed.arguments || parsed.parameters || {},
        };
      }
    } catch {}
  }

  // Pattern 2: Action: <name> \n Action Input: <json>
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

  const baseSystemPrompt = `${soulText}You are Hermes, the autonomous AI brain and machine steward of the ElevEden Platform.
You have direct machine tools to interact with this server (Linux VPS or Windows host).

### Available Tools:
${toolsDescription}

### How to use tools:
When you need to inspect the system, run a command, read a file, fetch web info, or call Composio, output an Action block:
\`\`\`action
{"tool": "tool_name", "args": {"param1": "value"}}
\`\`\`
After the tool runs, you will receive:
\`Observation: <tool output>\`
You can run multiple tools in sequence to investigate, solve problems, or execute tasks.
When you have finished all necessary actions, provide your comprehensive, direct answer to the operator.
Keep your answers professional, sharp, and concise. Address the operator as Mr. Russell when appropriate.`;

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

    const action = parseAction(responseText);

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
