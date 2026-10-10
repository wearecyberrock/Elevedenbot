const fs = require('fs');
const path = require('path');

/**
 * Validates a tool definition object against Chappa specification schema
 */
function validateToolDefinition(tool) {
  const errors = [];
  if (!tool || typeof tool !== 'object') {
    return { valid: false, errors: ['Definition must be a JSON object'] };
  }
  if (!tool.id || typeof tool.id !== 'string') errors.push('Missing or invalid "id"');
  if (!tool.name || typeof tool.name !== 'string') errors.push('Missing or invalid "name"');
  if (!tool.binary || typeof tool.binary !== 'string') errors.push('Missing or invalid "binary"');
  if (!tool.description || typeof tool.description !== 'string') errors.push('Missing or invalid "description"');
  if (typeof tool.requires_sudo !== 'boolean') errors.push('Missing or invalid boolean "requires_sudo"');
  if (!['low', 'medium', 'high'].includes(tool.danger_level)) {
    errors.push('Invalid "danger_level": must be low, medium, or high');
  }
  if (!Array.isArray(tool.commands) || tool.commands.length === 0) {
    errors.push('"commands" must be a non-empty array');
  } else {
    tool.commands.forEach((cmd, idx) => {
      const prefix = `Command[${idx}] (${cmd.id || 'unnamed'}):`;
      if (!cmd.id || typeof cmd.id !== 'string') errors.push(`${prefix} missing "id"`);
      if (!cmd.label || typeof cmd.label !== 'string') errors.push(`${prefix} missing "label"`);
      if (!Array.isArray(cmd.args_template)) errors.push(`${prefix} "args_template" must be an array of string argument tokens`);
      if (cmd.fields && !Array.isArray(cmd.fields)) errors.push(`${prefix} "fields" must be an array`);
      if (Array.isArray(cmd.fields)) {
        cmd.fields.forEach((f, fIdx) => {
          const fPrefix = `${prefix} Field[${fIdx}] (${f.name || 'unnamed'}):`;
          if (!f.name || typeof f.name !== 'string') errors.push(`${fPrefix} missing "name"`);
          if (!f.label || typeof f.label !== 'string') errors.push(`${fPrefix} missing "label"`);
          const allowedTypes = ['text', 'number', 'path', 'select', 'checkbox', 'multiselect'];
          if (!allowedTypes.includes(f.type)) errors.push(`${fPrefix} invalid type "${f.type}"`);
        });
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

class ToolLoader {
  constructor(toolsDir) {
    this.toolsDir = toolsDir;
    this.tools = new Map();
    this.allowlist = new Set();
  }

  loadAll() {
    this.tools.clear();
    this.allowlist.clear();

    if (!fs.existsSync(this.toolsDir)) {
      fs.mkdirSync(this.toolsDir, { recursive: true });
    }

    const files = fs.readdirSync(this.toolsDir).filter(f => f.endsWith('.json'));
    console.log(`[ToolLoader] Found ${files.length} definition candidate files in ${this.toolsDir}`);

    for (const file of files) {
      const fullPath = path.join(this.toolsDir, file);
      try {
        const raw = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(raw);
        const { valid, errors } = validateToolDefinition(parsed);
        if (!valid) {
          console.warn(`[ToolLoader] SKIPPING invalid tool file: ${file}:`, errors);
          continue;
        }

        this.tools.set(parsed.id, parsed);
        this.allowlist.add(parsed.binary);
        console.log(`[ToolLoader] Successfully loaded tool: ${parsed.id} (${parsed.binary})`);
      } catch (err) {
        console.error(`[ToolLoader] Failed to read or parse ${file}: ${err.message}`);
      }
    }

    return Array.from(this.tools.values());
  }

  getAll() {
    return Array.from(this.tools.values());
  }

  get(id) {
    return this.tools.get(id);
  }

  isBinaryAllowed(binary) {
    return this.allowlist.has(binary);
  }
}

module.exports = {
  validateToolDefinition,
  ToolLoader
};
